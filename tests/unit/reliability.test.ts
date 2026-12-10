import { afterEach, expect, it, vi } from "vitest";
import { validateFields } from "../../src/schemas/events";
import { handleRequest } from "../../src/router/gateway";
import { maxBodyBytes, maxJsonDepth } from "../../src/validation/request-body";
import * as wire from "../../src/validation/wire-json";
import { openSession } from "../fixtures/sqlite-session";
import { sample } from "../fixtures/events";
import { canonicalPayload } from "../../src/sessions/payload";
import { prepareRuleset } from "../../src/sessions/start";
import { ackBody } from "../../src/api/responses";

afterEach(() => {vi.restoreAllMocks(); vi.useRealTimers();});
const url = "https://local.test/decide";
function send(body: BodyInit, headers?: HeadersInit) {
  const route = vi.fn(() => ({decide: async () => new Response(ackBody)}));
  const request = new Request(url,{method:"POST",body,...(headers ? {headers} : {}),duplex:"half"} as RequestInit);
  return {route,response:handleRequest(request,{SESSIONS:{getByName:route}})};
}
it("bounds declared and observed bytes independently and cancels the input stream", async () => {
  const early = send("{}",{"content-length":String(maxBodyBytes+1)});
  expect((await early.response).status).toBe(413);
  expect(early.route).not.toHaveBeenCalled();
  const cancel=vi.fn();
  const stream=new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(400_000));},cancel});
  const chunked=send(stream,{"content-length":"2"});
  expect(await (await chunked.response).json()).toEqual({error:"PAYLOAD_TOO_LARGE"});
  expect(cancel).toHaveBeenCalled();
  expect(chunked.route).not.toHaveBeenCalled();
});
it("accepts the byte limit, counts UTF-8 bytes and distinguishes quoted brackets from nesting", async () => {
  const input={...sample("LOGIN"),extension:""};
  const size=Buffer.byteLength(JSON.stringify(input));
  input.extension="[".repeat(maxBodyBytes-size-3)+"ঢ";
  expect((await send(JSON.stringify(input)).response).status).toBe(200);
  input.extension+="a";
  expect((await send(JSON.stringify(input)).response).status).toBe(413);
  expect((await send("[".repeat(maxJsonDepth+1)+"0"+"]".repeat(maxJsonDepth+1)).response).status).toBe(413);
  expect((await send("1e"+"9".repeat(4100)).response).status).toBe(413);
  expect((await send(JSON.stringify(Array(32770).fill(0))).response).status).toBe(413);
  expect(await (await send(new Uint8Array([255])).response).json()).toEqual({error:"MALFORMED_JSON"});
});
it("cancels a stalled upload without forwarding it after the cutoff",async()=>{
  vi.useFakeTimers();
  const cancel=vi.fn();
  const {response,route}=send(new ReadableStream({pull(){},cancel}));
  await vi.advanceTimersByTimeAsync(7800);
  expect((await response).status).toBe(504);
  expect(cancel).toHaveBeenCalled();
  expect(route).not.toHaveBeenCalled();
});
it("keeps an unexpected decoder failure out of response and logs",async()=>{
  const log=vi.spyOn(console,"log").mockImplementation(()=>{});
  vi.spyOn(wire,"decodeBody").mockImplementationOnce(()=>{throw Error("sensitive decoder detail");});
  const {response,route}=send("{}");
  const r=await response;
  expect(r.status).toBe(500);
  expect(await r.json()).toEqual({error:"INTERNAL_ERROR"});
  expect(route).not.toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toContain("sensitive");
});
it("emits bounded diagnostic fields without wire data or raw identifiers",async()=>{
  const log=vi.spyOn(console,"log").mockImplementation(()=>{});
  const e={...sample("TRANSFER","private-night"),memo:"private memo"};
  const r=await send(JSON.stringify(e)).response;
  expect(await r.text()).toBe(ackBody);
  expect(log).toHaveBeenCalledExactlyOnceWith({
    message:"night_watch_request",route:"/decide",session_id:expect.stringMatching(/^[a-f0-9]{64}$/),
    seq:2,event_type:"TRANSFER",stage:"session",decision:"ACK",error_category:null,status:200,duration_ms:expect.any(Number),
  });
  expect(JSON.stringify(log.mock.calls)).not.toContain("private");
});
it("preserves named extension keys as inert own data in canonical replay identity",()=>{
  const extension=Object.fromEntries([["__proto__", "ordinary text"],["constructor","label"]]);
  const decoded=wire.decodeBody(JSON.stringify({...sample("LOGIN"),extension})).input;
  const nested=JSON.parse(canonicalPayload(decoded)).extension;
  expect(Object.hasOwn(nested,"__proto__")).toBe(true);
  expect(Object.getPrototypeOf(nested)).toBe(Object.prototype);
  expect(nested.constructor).toBe("label");
});
it("removes internal processing annotations from the public response",async()=>{
  const log=vi.spyOn(console,"log").mockImplementation(()=>{});
  const controls={SESSIONS:{getByName:()=>({decide:async()=>new Response(ackBody,{headers:{"x-night-stage":"replay"}})})}};
  const r=await handleRequest(new Request(url,{method:"POST",body:JSON.stringify(sample("LOGIN"))}),controls);
  expect(r.headers.has("x-night-stage")).toBe(false);
  expect(await r.text()).toBe(ackBody);
  expect(log).toHaveBeenCalledWith(expect.objectContaining({stage:"replay",decision:"ACK"}));
});
it("preserves documented failure behavior when an enabled text exceeds the compiler resource envelope",()=>{
  const input=sample("RULES_UPDATE").rules;
  const compiled=prepareRuleset({...input,default:{decision:"APPROVE",reason:"NONE"},rules:[{id:"long",priority:1,enabled:true,text:"word ".repeat(2050)}]});
  expect(compiled.reply).toEqual({status:422,body:'{"error":"COMPILATION_FAILED"}'});
});
it("rolls back a debit that crosses its cutoff inside the posting transaction",()=>{
  let now=0;
  const {coordinator,db}=openSession(":memory:",()=>{},()=>now);
  try {
    coordinator.submit(sample("SESSION_START"),undefined,0,7500);
    db.function("simulate_processing",()=>{now=7500;return 0;});
    db.exec("CREATE TRIGGER slow BEFORE INSERT ON ledger_entries BEGIN SELECT simulate_processing(); END");
    const result=coordinator.submit(sample("BILL_PAY"),undefined,0,7500);
    expect(result).toEqual({status:504,body:'{"error":"GATEWAY_TIMEOUT"}'});
    expect(db.prepare("SELECT next_seq FROM session").get()?.next_seq).toBe(2);
    expect(db.prepare("SELECT available FROM account_ledger WHERE account_id='A-1'").get()?.available).toBe("1000");
    expect(db.prepare("SELECT seq FROM events").all()).toEqual([{seq:1}]);
    expect(coordinator.submit(sample("BILL_PAY"),undefined,now,now+7500)).toMatchObject({status:200});
  } finally {db.close();}
});

it("bounds the durable pending inbox while allowing retries and the missing predecessor through",async()=>{
  const {coordinator,db}=openSession(":memory:",()=>{});
  const pay=(seq:number)=>{
    const ts=new Date(Date.UTC(2026,11,10,23,0,seq)).toISOString().slice(0,19)+"+06:00";
    return {...sample("SALARY_CREDIT","sample",seq),ts,received_at:ts,amount:1};
  };
  try {
    coordinator.submit(sample("SESSION_START"),undefined,0);
    const pending=Array.from({length:128},(_,i)=>coordinator.submit(pay(i+3),undefined,0));
    const retry=coordinator.submit(pay(3),undefined,0);
    expect(retry).toEqual(pending[0]);
    const overflow=coordinator.submit(pay(131),undefined,0);
    expect(overflow).toEqual({status:503,body:'{"error":"SESSION_BUSY"}'});
    expect(db.prepare("SELECT count(*) AS n FROM inbox").get()?.n).toBe(128);
    expect(coordinator.submit(pay(2),undefined,1)).toMatchObject({status:200});
    expect(db.prepare("SELECT count(*) AS n FROM inbox").get()?.n).toBe(0);
    expect(coordinator.submit(pay(131),undefined,2)).toMatchObject({status:200});
  } finally {db.close();}
});

it("admits Unicode names that round-trip through UTF-8 for routing and native ledger keys",async()=>{
  expect((await send(JSON.stringify(sample("LOGIN","রাত-🌙"))).response).status).toBe(200);
  const invalid=String.fromCharCode(0xd800);
  const rejected=send(JSON.stringify(sample("LOGIN",invalid)));
  expect(await (await rejected.response).json()).toEqual({error:"INVALID_FIELD"});
  expect(rejected.route).not.toHaveBeenCalled();
  const start=sample("SESSION_START");
  const account={account_id:"A-"+invalid,customer_id:"C-1",balance:1};
  expect(validateFields({...start,config:{...start.config,accounts:[account]}})).toEqual({error:"INVALID_FIELD"});
  const transfer=sample("TRANSFER");
  expect(validateFields({...transfer,counterparty:{...transfer.counterparty,account_id:"A-"+invalid}})).toEqual({error:"INVALID_FIELD"});
});
