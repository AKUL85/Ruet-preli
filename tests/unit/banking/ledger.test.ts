import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { Decision, WireRuleset } from "../../../src/rule-compiler/types";
import type { EventEnvelope, EventType } from "../../../src/types/events";
import { sample, customer } from "../../fixtures/events";
import { openSession, restoreV4Layout } from "../../fixtures/sqlite-session";

const clean: (() => void)[] = [];
afterEach(() => { while (clean.length) clean.pop()!(); });
const ack = {decision:"ACK", reason_codes:["NONE"], matched_rules:[], actions:[]};
const outgoing = ["TRANSFER","MFS_CASHOUT","CARD_TXN","BILL_PAY"] as const;
const incoming = ["SALARY_CREDIT","REMITTANCE_IN"] as const;
const b = {account_id:"A-2", customer:{...customer,id:"C-2"}};
function rules(decision: Decision, entries: WireRuleset["rules"] = []): WireRuleset {
  return {version:"desk", default:{decision,reason:"NONE"}, rules:entries};
}
function rule(id: string, priority: number, sentence: string) {
  return {id, priority, enabled:true, text:sentence};
}
function night(initial = rules("APPROVE"), capacity = 5, opening = 1000) {
  const dir = mkdtempSync(join(tmpdir(),"night-ledger-"));
  const open = () => openSession(join(dir,"session.sqlite"),() => {});
  let runtime = open();
  clean.push(() => {runtime.db.close(); rmSync(dir,{recursive:true,force:true});});
  const init = sample("SESSION_START");
  init.config = structuredClone(init.config);
  init.config.accounts[0]!.balance = opening;
  const start = {...init, config:{...init.config,rules:initial,hold_capacity_per_hour:capacity}};
  function send(input: EventEnvelope) {
    const reply = runtime.coordinator.submit(input,undefined,0);
    if ("reply" in reply) throw Error("Unexpected pending request");
    expect(reply.status).toBe(200);
    return reply.body;
  }
  expect(JSON.parse(send(start))).toEqual(ack);
  let seq = 1;
  function next(type: EventType, fields: Record<string,unknown> = {}) {
    const input = {...sample(type,"sample",++seq),...fields};
    return JSON.parse(send(input)) as Record<string,unknown>;
  }
  function totals(id = "A-1") {
    return runtime.db.prepare("SELECT opening,available,reserved,approved_debits,credits,captured,released FROM account_ledger WHERE account_id=?").get(id);
  }
  function entries() {
    return runtime.db.prepare("SELECT event_seq,account_id,kind,amount,hold_seq FROM ledger_entries ORDER BY event_seq,account_id").all();
  }
  return {send,next,totals,entries, get db() {return runtime.db;}, restart() {runtime.db.close(); runtime=open();}};
}

it.each(outgoing)("debits, reserves or declines %s with exact source availability", type => {
  const n = night();
  expect(n.next(type,{amount:400})).toEqual({decision:"APPROVE",reason_codes:["NONE"],matched_rules:[],actions:[],
    balance_after:600,facts:{},explanation:expect.any(String)});
  expect(n.next("RULES_UPDATE",{rules:rules("HOLD")})).toEqual(ack);
  expect(n.next(type,{amount:600})).toMatchObject({decision:"HOLD",balance_after:0});
  expect(n.next(type,{amount:1})).toEqual({decision:"DECLINE",reason_codes:["INSUFFICIENT_FUNDS"],matched_rules:[],
    actions:[],balance_after:0,explanation:expect.any(String)});
  expect(n.totals()).toEqual({opening:1000,available:"0",approved_debits:"400",reserved:"600",credits:"0",captured:"0",released:"0"});
  expect(n.totals("A-2")?.available).toBe(type === "TRANSFER" ? "450" : "50");
});

it("freezes once on the final DECLINE, preserves ordered reasons, and allows credits throughout the night", () => {
  const first = "If the amount is at least 10, decline it as card testing and keep checking the rest.";
  const freezer = "If the amount is at least 10, decline it as mule activity, freeze the account, and don't check any further rules.";
  const n = night(rules("APPROVE",[rule("b",2,freezer),rule("c",4,first),rule("a",2,first)]));
  expect(n.next("BILL_PAY")).toMatchObject({decision:"DECLINE",reason_codes:["CARD_TESTING","MULE_ACTIVITY"],
    matched_rules:["a","b"],actions:[{type:"FREEZE",account_id:"A-1"}],balance_after:1000,facts:{}});
  const original = n.send(sample("BILL_PAY"));
  expect(n.next("RULES_UPDATE",{rules:rules("APPROVE")})).toEqual(ack);
  for (const type of outgoing) {
    expect(n.next(type,{amount:2000})).toEqual({decision:"DECLINE",reason_codes:["ACCOUNT_FROZEN"],matched_rules:[],actions:[],
      balance_after:1000,explanation:expect.any(String)});
  }
  // Neither kind of incoming payment reads the live rules.
  n.next("RULES_UPDATE",{rules:rules("DECLINE")});
  for (const [i,type] of incoming.entries()) expect(n.next(type)).toEqual({decision:"APPROVE",reason_codes:["NONE"],
    matched_rules:[],actions:[],balance_after:1150+150*i,explanation:expect.any(String)});
  n.next("RULES_UPDATE",{rules:rules("APPROVE")});
  const toFrozen = {...sample("TRANSFER").counterparty,account_id:"A-1"};
  expect(n.next("TRANSFER",{...b,amount:50,counterparty:toFrozen})).toMatchObject({decision:"APPROVE",balance_after:0});
  n.restart();
  const midnight = "2026-12-11T00:00:00+06:00";
  expect(n.next("CARD_TXN",{ts:midnight,received_at:midnight})).toMatchObject({reason_codes:["ACCOUNT_FROZEN"],balance_after:1350});
  expect(n.next("SESSION_END",{ts:"2026-12-11T00:00:01+06:00",received_at:"2026-12-11T00:00:01+06:00"})).toEqual(ack);
  expect(n.send(sample("BILL_PAY"))).toBe(original);
  expect(n.totals()).toMatchObject({credits:"350",approved_debits:"0",available:"1350"});
  expect(n.db.prepare("SELECT frozen_at_seq FROM accounts WHERE account_id='A-1'").get()?.frozen_at_seq).toBe(2);
});

it.each(["FRAUD","LEGIT"] as const)("settles an INTERNAL hold once on %s, even after restart and an opposing verdict", verdict => {
  const n = night(rules("HOLD"));
  const original = n.send(sample("TRANSFER"));
  expect(n.next("TRANSFER")).toMatchObject({decision:"HOLD",balance_after:850});
  expect(n.totals("A-2")?.available).toBe("50");
  const resolution = sample("ANALYST_VERDICT","sample",3);
  expect(n.next("ANALYST_VERDICT",{verdict, ref_seq:2})).toEqual(ack);
  const firstBytes = n.send({...resolution,verdict});
  n.restart();
  expect(n.send({...resolution,verdict})).toBe(firstBytes);
  expect(n.next("ANALYST_VERDICT",{verdict,ref_seq:2})).toEqual(ack);
  expect(n.next("ANALYST_VERDICT",{verdict:verdict === "FRAUD" ? "LEGIT" : "FRAUD",ref_seq:2})).toEqual(ack);
  const capture = verdict === "LEGIT";
  expect(n.totals()).toEqual({opening:1000,available:capture?"850":"1000",reserved:"0",approved_debits:"0",
    credits:"0",captured:capture?"150":"0",released:capture?"0":"150"});
  expect(n.totals("A-2")).toMatchObject({credits:capture?"150":"0",available:capture?"200":"50"});
  expect(n.send(sample("TRANSFER"))).toBe(original);
  expect(n.db.prepare("SELECT * FROM holds").get()).toMatchObject({event_seq:2,source_id:"A-1",amount:150,
    internal_destination:"A-2",counterparty_key:'"A-2"',dhaka_hour:"2026-12-10T23",resolution:verdict,resolved_seq:3});
  expect(n.entries().map(row => [row.event_seq,row.account_id,row.kind,row.hold_seq])).toEqual(capture
    ? [[2,"A-1","RESERVE",2],[3,"A-1","CAPTURE",2],[3,"A-2","CREDIT",2]]
    : [[2,"A-1","RESERVE",2],[3,"A-1","RELEASE",2]]);
});

it("shares final HOLD capacity across accounts, preserves matches and facts, and resets at Dhaka midnight", () => {
  const desk = rules("APPROVE",[rule("review",1,
    "If the available balance is more than 0, hold it as card testing and keep checking the rest.")]);
  const n = night(desk,1);
  const midnight = "2026-12-11T00:00:00+06:00";
  const late = "2026-12-11T00:30:00+06:00";
  expect(n.next("TRANSFER",{ts:"2026-12-10T23:59:57+06:00",received_at:late})).toMatchObject({decision:"HOLD",facts:{"account.balance":1000}});
  expect(n.next("ANALYST_VERDICT",{ts:"2026-12-10T23:59:58+06:00",received_at:late,ref_seq:2})).toEqual(ack);
  expect(n.next("TRANSFER",{...b,amount:20,counterparty:{...sample("TRANSFER").counterparty,account_id:"A-1"},
    ts:"2026-12-10T23:59:59+06:00",received_at:late})).toMatchObject({decision:"APPROVE",
    reason_codes:["HOLD_CAPACITY_EXCEEDED"],matched_rules:["review"],actions:[],facts:{"account.balance":50},balance_after:30});
  expect(n.totals()?.credits).toBe("20");
  expect(n.next("TRANSFER",{ts:midnight,received_at:midnight})).toMatchObject({decision:"HOLD",balance_after:870});
  expect(n.db.prepare("SELECT dhaka_hour,used FROM hold_hours ORDER BY dhaka_hour").all()).toEqual([
    {dhaka_hour:"2026-12-10T23",used:1},{dhaka_hour:"2026-12-11T00",used:1}]);
  expect(n.db.prepare("SELECT event_seq FROM holds ORDER BY event_seq").all()).toEqual([{event_seq:2},{event_seq:5}]);
});

it.each(["APPROVE","DECLINE","HOLD"] as const)("records FRAUD evidence on an earlier %s transfer for other senders", decision => {
  const n = night(rules(decision));
  const payee = {...sample("TRANSFER").counterparty,account_id:"X-known"};
  expect(n.next("TRANSFER",{rail:"RTGS",counterparty:payee})).toMatchObject({decision});
  expect(n.next("ANALYST_VERDICT",{ref_seq:2})).toEqual(ack);
  n.next("RULES_UPDATE",{rules:rules("APPROVE",[rule("fraud",1,
    "If whether the analysts have confirmed this payee as a fraudster is true, decline it as mule activity and don't check any further rules.")])});
  expect(n.next("TRANSFER",{...b,amount:5,rail:"NPSB",counterparty:payee})).toMatchObject({decision:"DECLINE",
    matched_rules:["fraud"],balance_after:50,facts:{"counterparty.confirmed_fraud":true}});
  expect(n.totals("A-2")?.credits).toBe("0");
  if (decision === "HOLD") {
    expect(n.db.prepare("SELECT internal_destination,counterparty_key FROM holds").get()).toEqual({internal_destination:null,counterparty_key:'"X-known"'});
  }
});

it("acknowledges missing, future, non-money and unheld references without creating ledger entries", () => {
  const n = night();
  n.next("LOGIN");
  for (const ref_seq of [1,2,9,999]) expect(n.next("ANALYST_VERDICT",{ref_seq})).toEqual(ack);
  n.next("BILL_PAY");
  expect(n.next("ANALYST_VERDICT",{ref_seq:7})).toEqual(ack);
  n.next("TRANSFER");
  expect(n.entries().map(r=>[r.event_seq,r.kind])).toEqual([[7,"DEBIT"],[9,"DEBIT"],[9,"CREDIT"]]);
  expect(n.db.prepare("SELECT * FROM fraud_payees").all()).toEqual([]);
});

it("reconstructs every posting type from a v4 night, preserves open holds and resumes across restart", () => {
  const n = night();
  n.next("SALARY_CREDIT",{amount:300});
  n.next("TRANSFER",{amount:80});
  n.next("RULES_UPDATE",{rules:rules("HOLD")});
  n.next("TRANSFER",{amount:100}); // 5, captured
  n.next("ANALYST_VERDICT",{verdict:"LEGIT",ref_seq:5});
  const ext = {rail:"BEFTN",counterparty:{...sample("TRANSFER").counterparty,account_id:"X-2"}};
  n.next("TRANSFER",{...ext,amount:45}); // 7, released
  n.next("ANALYST_VERDICT",{ref_seq:7});
  n.next("BILL_PAY",{amount:130}); // 9, still open
  n.next("CARD_TXN",{amount:9999}); // no posting
  const payment = {...sample("TRANSFER","sample",5),amount:100};
  const bytes = n.send(payment);
  const movements = n.entries();
  const balances = [n.totals(),n.totals("A-2")];
  expect(balances[0]).toEqual({opening:1000,available:"990",credits:"300",approved_debits:"80",reserved:"130",captured:"100",released:"45"});
  restoreV4Layout(n.db);
  n.restart();
  expect(n.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(n.entries()).toEqual(movements);
  expect([n.totals(),n.totals("A-2")]).toEqual(balances);
  expect(n.send(payment)).toBe(bytes);
  expect(n.db.prepare("SELECT used FROM hold_hours").get()?.used).toBe(3);
  expect(n.db.prepare("SELECT counterparty_key FROM holds WHERE event_seq=7").get()?.counterparty_key).toBe('"X-2"');
  expect(n.next("ANALYST_VERDICT",{ref_seq:9})).toEqual(ack);
  n.restart();
  expect(n.totals()).toMatchObject({available:"1120",reserved:"0",released:"175",captured:"100"});
});

it.each(["FRAUD","LEGIT"] as const)("rolls back a failed %s settlement, including the hold, payee evidence and receiving leg", verdict => {
  const n = night(rules("HOLD"));
  n.next("TRANSFER");
  const request = {...sample("ANALYST_VERDICT","sample",3),verdict};
  n.db.exec(`CREATE TRIGGER ledger_fault BEFORE INSERT ON ledger_entries
    WHEN NEW.event_seq=3 AND NEW.kind IN ('RELEASE','CREDIT')
    BEGIN SELECT RAISE(ABORT,'injected settlement failure'); END`);
  expect(() => n.send(request)).toThrow("injected settlement failure");
  expect(n.db.prepare("SELECT state,resolved_seq FROM holds").get()).toEqual({state:"OPEN",resolved_seq:null});
  expect(n.db.prepare("SELECT seq FROM events WHERE seq=3").all()).toEqual([]);
  expect(n.db.prepare("SELECT * FROM fraud_payees").all()).toEqual([]);
  expect(n.entries().map(r=>r.kind)).toEqual(["RESERVE"]);
  expect(n.totals()).toMatchObject({available:"850",reserved:"150",captured:"0",released:"0"});
  expect(n.totals("A-2")?.available).toBe("50");
  n.db.exec("DROP TRIGGER ledger_fault");
  n.restart();
  expect(JSON.parse(n.send(request))).toEqual(ack);
  expect(n.db.prepare("SELECT state,resolved_seq FROM holds").get()).toEqual({
    state:verdict === "LEGIT" ? "CAPTURED":"RELEASED",resolved_seq:3});
  expect(n.db.prepare("SELECT used FROM hold_hours").get()?.used).toBe(1);
});

it("emits exact balances and keeps lifetime credit totals beyond signed SQLite INTEGER", () => {
  const n = night(rules("APPROVE"),5,-1);
  const amount = Number.MAX_SAFE_INTEGER;
  let body = "";
  for (let i=1; i<=1025; i++) {
    const ts = new Date(Date.UTC(2026,11,10,23,0,i+1)).toISOString().slice(0,19) + "+06:00";
    body = n.send({...sample("SALARY_CREDIT","sample",i+1),amount,ts,received_at:ts});
  }
  const credits = 1025n * 9007199254740991n;
  expect(n.totals()).toEqual({opening:-1,available:String(credits-1n),credits:String(credits),
    approved_debits:"0",reserved:"0",captured:"0",released:"0"});
  expect(body).toContain('"balance_after":'+String(credits-1n)+",");
  n.restart();
  expect(n.totals()?.available).toBe(String(credits-1n));
});

it.each(["APPROVE","DECLINE"] as const)("uses the first priority's %s when continuing decisions disagree", firstDecision => {
  const approve = "If the amount is at least 1, approve it with no fraud reason and keep checking the rest.";
  const decline = "If the amount is at least 1, decline it as mule activity, freeze the account, and keep checking the rest.";
  const approveFirst = firstDecision === "APPROVE";
  const n = night(rules("HOLD",[rule("low",20,approveFirst?decline:approve),rule("high",10,approveFirst?approve:decline)]));
  expect(n.next("CARD_TXN")).toMatchObject({decision:firstDecision,matched_rules:["high","low"],
    reason_codes:approveFirst?["NONE","MULE_ACTIVITY"]:["MULE_ACTIVITY","NONE"],balance_after:approveFirst?850:1000,
    actions:approveFirst?[]:[{type:"FREEZE",account_id:"A-1"}]});
});
