import { expect, it } from "vitest";
import { compare } from "../replay/compare";
import { readFixture, schedule, type Delivery } from "../replay/fixture";
import { differences, parseJson } from "../replay/json";
import { nightReport } from "../replay/reports";
import { replay } from "../replay/run";
import { normalize, paymentKey, takaReport } from "../replay/taka";

const ack = {decision:"ACK",reason_codes:["NONE"],matched_rules:[],actions:[]};
const body = {decision:"HOLD",reason_codes:["CARD_TESTING","MULE_ACTIVITY"],matched_rules:["a","b"],actions:[],
  balance_after:90,facts:{"f.last_memo":null},explanation:"Reference explanation."};
function delivery(seq: number, type = "BILL_PAY", amount = 10): Delivery {
  return {event:{seq,session_id:"independent",type,amount},status:200,body:type === "SESSION_START" ? ack : body,wave:"seq"};
}
function fixture(ds: Delivery[]) {
  return readFixture(JSON.stringify({night:"unrelated",path:"branch",night_taka:null,saved_reference:-15,saved_if_answered:-15,
    waves:[],deliveries:ds}));
}
it("compares JSON types, arrays and arbitrary-precision numbers independently of object key order", () => {
  const check = (a: string,b: string) => differences(parseJson(a),parseJson(b),"/body");
  expect(check('{"z":1,"a":[2,true]}','{"a":[2.0,true],"z":10e-1}')).toEqual([]);
  expect(check("9007199254740993","9.007199254740993e15")).toEqual([]);
  for (const [a,b] of [['"1"',"1"],["9007199254740993","9007199254740992"],["1.00000000000000001","1"],
    ["1e9999","1e9998"],["true","1"],["[0,1]","[1,0]"]]) {
    expect(check(a!,b!)).not.toHaveLength(0);
  }
  expect(check('{"a/b~c":null}',"{}")[0]?.path).toBe("/body/a~1b~0c");
});
it("names each missing or incorrect graded field, preserving the order of array elements", () => {
  const d = delivery(2);
  const actual = {...body,reason_codes:[...body.reason_codes].reverse(),matched_rules:["b"],
    actions:[{type:"FREEZE",account_id:"A-1"}],balance_after:"90",facts:{"event.amount":10},explanation:null};
  expect(compare(d,201,actual).map(x=>x.path)).toEqual(["/status","/body/reason_codes/0","/body/reason_codes/1",
    "/body/matched_rules/0","/body/matched_rules/1","/body/actions/0","/body/balance_after","/body/explanation",
    "/body/facts/event.amount","/body/facts/f.last_memo"]);
  expect(compare(d,200,{...body,explanation:"Another explanation.",extra:5,facts:{...body.facts,"f.unpublished":null}})).toEqual([]);
  expect(compare(d,200,{...body,facts:{...body.facts,"txn.hour":null}})).toHaveLength(1);
  expect(compare({...d,status:409,body:{error:"STALE_SEQ"}},409,{error:"PAYLOAD_MISMATCH"})[0]?.path).toBe("/body/error");
});
it("matches each wave order to delivery occurrences and rejects incomplete instructions", () => {
  const f = fixture([delivery(1,"SESSION_START"),delivery(9),delivery(6),delivery(6),delivery(12)]);
  for (const d of f.deliveries.slice(1,4)) { d.wave="ooo"; d.block=0; }
  f.waves = [{kind:"ooo",order:[6,9,6]}];
  expect(schedule(f)).toEqual([[0],[2,1,3],[4]]);
  f.waves[0]!.order.pop();
  expect(() => schedule(f)).toThrow("omits");
  f.waves[0]!.order.push(30);
  expect(() => schedule(f)).toThrow("no remaining");
});
it("overlaps an instructed wave and reports every failed delivery with evidence after the first divergence", async () => {
  const f=fixture([delivery(1,"SESSION_START"),delivery(2),delivery(3),delivery(4)]);
  for (const d of f.deliveries.slice(1,3)) {d.wave="ooo"; d.block=0;}
  f.waves=[{kind:"ooo",order:[3,2]}];
  let ms=0;
  const clock = {now:()=>ms,async delay(n:number) {ms+=n;}};
  const trace: number[] = [];
  const lower = Promise.withResolvers<void>();
  const result = await replay(f,async wire => {
    const seq = JSON.parse(wire).seq;
    trace.push(seq);
    if (seq === 1) return Response.json(ack);
    if (seq === 3) {await lower.promise; return Response.json({...body,facts:{},matched_rules:[]});}
    if (seq === 2) {lower.resolve(); return new Response("broken",{status:503});}
    throw Error("synthetic transport failure");
  },clock);
  expect(trace).toEqual([1,3,2,4]);
  expect(result.map(r=>r.startedMs)).toEqual([0,0,20,20]);
  const {report,md}=nightReport(f,result,"synthetic",index=>({priorTurn:index}));
  expect(report.failed).toBe(3);
  expect(report.firstFailingDispatch).toBe(2);
  expect(report.deliveries[1]).toMatchObject({seq:3,firstEarlierFailingSeq:2,precedingState:{priorTurn:2},
    firstMismatch:{path:"/body/matched_rules/0"}});
  expect(report.deliveries[2]!.differences.map(d=>d.path)).toEqual(["/status","/body"]);
  expect(md).toContain("/body/facts/f.last_memo");
});
it("scores labeled principal once per session and sequence using exact half Taka, including false holds", async () => {
  const f=fixture([delivery(1,"SESSION_START"),delivery(2,"TRANSFER",80),delivery(2,"TRANSFER",80),
    delivery(3,"BILL_PAY",5),delivery(4,"CARD_TXN",50)]);
  f.saved_reference=100; f.saved_if_answered=72.5; f.night_taka=0.725;
  const results=await replay(f,async wire => {
    const {seq}=JSON.parse(wire);
    return Response.json(seq===1 ? ack : {...body,decision:seq===4?"APPROVE":seq===2?"DECLINE":"HOLD"});
  });
  const labels=new Map([[paymentKey("independent",2),"FRAUD"],[paymentKey("independent",3),"LEGIT"],
    [paymentKey("independent",4),"FRAUD"]] as const);
  expect(takaReport(f,results,labels)).toMatchObject({saved:"72.5",fraudStopped:"80",legitimateStopped:"5",
    matchesReference:false,matchesIfAnswered:true,normalized:0.725});
  expect(takaReport(f,results)).toMatchObject({saved:null,matchesReference:null});
  expect([normalize(-2n,10n,true),normalize(12n,10n,true),normalize(0n,0n,true),normalize(10n,10n,false)]).toEqual([0,1,null,null]);
});

it("accepts both permitted empty bypass fact forms and still requires facts at the rule step", () => {
  const d=delivery(2,"SALARY_CREDIT");
  const incoming={decision:"APPROVE",reason_codes:["NONE"],matched_rules:[],actions:[],balance_after:110,explanation:"Credited."};
  expect(compare({...d,body:{...incoming,facts:{}}},200,incoming)).toEqual([]);
  expect(compare({...d,body:incoming},200,{...incoming,facts:{}})).toEqual([]);
  expect(compare({...delivery(3),body:{...incoming,facts:{}}},200,incoming)[0]?.path).toBe("/body/facts");
});

it("recomputes Saved when the actual service approves a reference hold, and assigns no money effect to a timeout", async () => {
  const f=fixture([delivery(1,"SESSION_START"),delivery(2)]);
  const observed=await replay(f,async wire=>Response.json(JSON.parse(wire).seq===1 ? ack : {...body,decision:"APPROVE"}));
  expect(takaReport(f,observed)).toMatchObject({saved:"0",matchesReference:false,normalized:null});
  const late=observed.map(r=>({...r,body:r.index===1?body:ack,completedMs:r.startedMs+8001}));
  expect(takaReport(f,late)).toMatchObject({saved:"0",matchesReference:false});
});

it("flags a higher-sequence success that arrived before its lower turn was dispatched", async () => {
  const f=fixture([delivery(1,"SESSION_START"),delivery(2),delivery(3)]);
  for (const d of f.deliveries.slice(1)) {d.wave="ooo";d.block=0;}
  f.waves=[{kind:"ooo",order:[3,2]}];
  let ms=0;
  // Yield a turn so the deliberately broken transport answers ahead of the second dispatch.
  const rows=await replay(f,async wire=>Response.json(JSON.parse(wire).seq===1 ? ack:body),{
    now:()=>ms,async delay(n) {await new Promise<void>(resolve=>setTimeout(resolve,0));ms+=n;},
  });
  expect(rows[1]!.diffs).toEqual([expect.objectContaining({path:"/dispatch",actual:3,expected:2})]);
});
