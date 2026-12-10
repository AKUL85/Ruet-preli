import { afterAll, beforeAll, expect, it } from "vitest";
import { localService } from "../fixtures/local-service";
import { customer, sample } from "../fixtures/events";
import type { EventEnvelope } from "../../src/types/events";

let service: Awaited<ReturnType<typeof localService>>;
beforeAll(async ()=>{service=await localService();});
afterAll(async ()=>{await service?.close();});

async function call(event: EventEnvelope, status = 200) {
  const response=await service.post(JSON.stringify(event),AbortSignal.timeout(8000));
  const wire=await response.text();
  expect(response.status,event.session_id+" seq "+event.seq+" "+wire).toBe(status);
  return {wire,body:JSON.parse(wire)};
}
const ack={decision:"ACK",reason_codes:["NONE"],matched_rules:[],actions:[]};
function rule(id: string,priority: number,text: string, enabled=true) {return {id,priority,text,enabled};}

it("differentially replays a 30-request reverse-order burst across 24 account balances and two opposite defaults", async () => {
  const tasks: (()=>Promise<void>)[]=[];
  for (const [index,id] of ["burst-credit","burst-decline"].entries()) {
    const init=sample("SESSION_START",id);
    const accounts=Array.from({length:12},(_,i)=>({account_id:"A-"+i,customer_id:"C-"+i,balance:300+index*200+i}));
    const balances=accounts.map(a=>a.balance);
    const desk={...init.config.rules,default:{decision:index?"DECLINE":"APPROVE",reason:index?"CARD_TESTING":"NONE"}};
    expect((await call({...init,config:{...init.config,accounts,rules:desk,gap_timeout_ms:1500}})).body).toEqual(ack);
    // The oracle is a forward pass over logical time. Reverse dispatch later
    // forces each local service to reconstruct that ordering for itself.
    for (let n=0;n<15;n++) {
      const acct=n%12, credit=n%3===0 || n===14, amount=37+n;
      const type=credit ? "SALARY_CREDIT" : "BILL_PAY";
      const event={...sample(type,id,n+2),account_id:accounts[acct]!.account_id,
        customer:{...customer,id:accounts[acct]!.customer_id},amount};
      if (credit) balances[acct]=balances[acct]!+amount;
      else if (!index) balances[acct]=balances[acct]!-amount;
      const deny=!credit && index===1;
      const expected={decision:deny?"DECLINE":"APPROVE",balance_after:balances[acct],reason_codes:[deny?"CARD_TESTING":"NONE"],
        matched_rules:[],actions:[],...(credit?{}:{facts:{}}),explanation:expect.any(String)};
      tasks.push(async()=>{expect((await call(event)).body).toEqual(expected);});
    }
  }
  await Promise.all(tasks.reverse().map(task=>task()));
});

it("orders joint withdrawals after concurrent credits and spends the same funds only once", async () => {
  const id="joint-withdrawals";
  await call(sample("SESSION_START",id));
  const batch=[{...sample("REMITTANCE_IN",id,2),amount:123},{...sample("SALARY_CREDIT",id,3),amount:77},
    {...sample("BILL_PAY",id,4),amount:1100},{...sample("BILL_PAY",id,5),amount:1100}];
  const answers=await Promise.all([...batch].reverse().map(e=>call(e)));
  expect(answers.reverse().map(r=>[r.body.decision,r.body.balance_after,r.body.reason_codes])).toEqual([
    ["APPROVE",1123,["NONE"]],["APPROVE",1200,["NONE"]],["APPROVE",100,["NONE"]],["DECLINE",100,["INSUFFICIENT_FUNDS"]]]);
});

it("installs replacement rules over older history, honors priority and stop, and retains them after a failed compilation", async () => {
  const id="history-replacement";
  const init=sample("SESSION_START",id);
  const old=rule("old",5,"If the amount is at least 1, decline it as mule activity and keep checking the rest.");
  await call({...init,config:{...init.config,rules:{...init.config.rules,rules:[old]}}});
  await call({...sample("LOGIN",id,2),success:false});
  const original=await call(sample("BILL_PAY",id,3));
  expect(original.body).toMatchObject({decision:"DECLINE",matched_rules:["old"],balance_after:1000});
  const update=sample("RULES_UPDATE",id,4);
  const newRules=[
    rule("last",9,"If the amount is at least 1, hold it as mule activity and keep checking the rest."),
    rule("history",5,"If the number of earlier failed logins of the same customer in the 45 minutes before this event is at least 1, hold it as an account takeover and don't check any further rules."),
    rule("first",1,"If the amount is more than 1, hold it as card testing and keep checking the rest."),
    rule("ignored",0,"If the available balance is at least 1, decline it as mule activity and keep checking the rest.",false)];
  expect((await call({...update,rules:{...update.rules,rules:newRules}})).body).toEqual(ack);
  const bad={...sample("RULES_UPDATE",id,5),rules:{...update.rules,rules:[rule("unresolved",1,"Send it to Neptune.")]}};
  expect((await call(bad,422)).body).toEqual({error:"COMPILATION_FAILED"});
  const result=await call(sample("BILL_PAY",id,6));
  expect(result.body).toMatchObject({decision:"HOLD",reason_codes:["CARD_TESTING","ACCOUNT_TAKEOVER"],matched_rules:["first","history"],
    balance_after:850,facts:{"f.failed_logins_45m":1}});
  expect((await call(sample("BILL_PAY",id,3))).wire).toBe(original.wire);
  expect((await call({...sample("RULES_UPDATE",id,7),rules:{...update.rules,rules:[]}})).body).toEqual(ack);
  expect((await call(sample("BILL_PAY",id,8))).body).toMatchObject({decision:"APPROVE",matched_rules:[],facts:{},balance_after:700});
});

it("captures and releases INTERNAL holds once, exhausts capacity, labels the payee and persists a sender freeze across restart", async () => {
  const id="verdict-night";
  const init=sample("SESSION_START",id);
  const desk={...init.config.rules,default:{decision:"HOLD",reason:"CARD_TESTING"},rules:[
    rule("confirmed",1,"If whether the analysts have confirmed this payee as a fraudster is true, decline it as mule activity, freeze the account, and don't check any further rules.")]};
  await call({...init,config:{...init.config,hold_capacity_per_hour:2,rules:desk}});
  const p=sample("TRANSFER",id,2);
  const first=await call(p);
  expect(first.body).toMatchObject({decision:"HOLD",balance_after:850,facts:{"counterparty.confirmed_fraud":false}});
  expect((await call({...sample("ANALYST_VERDICT",id,3),ref_seq:2,verdict:"LEGIT"})).body).toEqual(ack);
  expect((await call({...sample("TRANSFER",id,4),amount:20})).body).toMatchObject({decision:"HOLD",balance_after:830});
  const fraud={...sample("ANALYST_VERDICT",id,5),ref_seq:4,verdict:"FRAUD"};
  expect((await call(fraud)).body).toEqual(ack);
  expect((await call(sample("TRANSFER",id,6))).body).toMatchObject({decision:"DECLINE",matched_rules:["confirmed"],balance_after:850,
    facts:{"counterparty.confirmed_fraud":true},actions:[{type:"FREEZE",account_id:"A-1"}]});
  await service.restart();
  expect((await call(fraud)).body).toEqual(ack);
  expect((await call(p)).wire).toBe(first.wire);
  expect((await call(sample("SALARY_CREDIT",id,7))).body).toMatchObject({decision:"APPROVE",balance_after:1000});
  expect((await call(sample("CARD_TXN",id,8))).body).toMatchObject({decision:"DECLINE",reason_codes:["ACCOUNT_FROZEN"],balance_after:1000});
  expect((await call({...sample("BILL_PAY",id,9),account_id:"A-2",customer:{...customer,id:"C-2"},amount:200})).body)
    .toMatchObject({decision:"APPROVE",reason_codes:["HOLD_CAPACITY_EXCEEDED"],balance_after:0});
});

it("keeps rejected requests out of history and enforces replay identity after correction", async () => {
  const id="invalid-retry";
  const bill=sample("BILL_PAY",id,2);
  expect((await call(bill,400)).body).toEqual({error:"UNKNOWN_SESSION"});
  await call(sample("SESSION_START",id));
  for (const [event,error] of [[{...bill,account_id:"A-absent"},"UNKNOWN_ACCOUNT"],[{...bill,amount:0},"INVALID_FIELD"],
    [{...bill,customer:null},"MISSING_FIELD"]] as const) expect((await call(event,400)).body).toEqual({error});
  const first=await call({...bill,extension:{b:2,a:1}});
  expect(first.body.balance_after).toBe(850);
  expect((await call({...bill,extension:{a:1,b:2}})).wire).toBe(first.wire);
  expect((await call({...bill,extension:{a:1,b:3}},409)).body).toEqual({error:"PAYLOAD_MISMATCH"});
  expect((await call(sample("BILL_PAY",id,3))).body.balance_after).toBe(700);
});

it("rejects a real HTTP late copy four seconds after a confirmed abandonment and keeps the other slot missing", async () => {
  const id="late-copy-clock";
  const init=sample("SESSION_START",id);
  await call({...init,config:{...init.config,gap_timeout_ms:1500}});
  const later=await call(sample("BILL_PAY",id,4));
  expect(later.body).toMatchObject({decision:"APPROVE",balance_after:850});
  // This HTTP acknowledgement is downstream of the commit that abandons
  // both slots. Deadlines measured from dispatch could send the copy too soon.
  const lateAt=performance.now()+4000;
  while (performance.now()<lateAt) await new Promise(resolve=>setTimeout(resolve,Math.ceil(lateAt-performance.now())));
  expect((await call(sample("REMITTANCE_IN",id,2),409)).body).toEqual({error:"STALE_SEQ"});
  expect((await call(sample("BILL_PAY",id,4))).wire).toBe(later.wire);
  expect((await call(sample("BILL_PAY",id,5))).body.balance_after).toBe(700);
});

it("recovers a night from a failed initial compilation using its supplied default and then a valid replacement", async () => {
  const id="failed-start-recovery";
  const init=sample("SESSION_START",id);
  const bad={...init,config:{...init.config,rules:{version:"broken",default:{decision:"DECLINE",reason:"CARD_TESTING"},
    rules:[rule("incomplete",1,"All transfers please.")]}}};
  const failure=await call(bad,422);
  expect(failure.body).toEqual({error:"COMPILATION_FAILED"});
  expect((await call(sample("BILL_PAY",id,2))).body).toMatchObject({decision:"DECLINE",balance_after:1000,matched_rules:[]});
  expect((await call(sample("RULES_UPDATE",id,3))).body).toEqual(ack);
  expect((await call(bad,422)).wire).toBe(failure.wire);
  expect((await call(sample("BILL_PAY",id,4))).body).toMatchObject({decision:"APPROVE",balance_after:850});
});
