import { expect, it } from "vitest";
import { sample } from "../fixtures/events";
import { openSession } from "../fixtures/sqlite-session";

it("abandons two missing slots at the virtual deadline and rejects a copy four seconds after abandonment", async () => {
  let now=500, alarm=0;
  const runtime=openSession(":memory:",ms=>{alarm=ms;});
  const submit = (e: ReturnType<typeof sample>) => runtime.coordinator.submit(e,undefined,now);
  try {
    const start=sample("SESSION_START");
    expect(submit({...start,config:{...start.config,gap_timeout_ms:1500}})).toMatchObject({status:200});
    const last=sample("BILL_PAY","sample",4);
    const result=submit(last);
    if (!("reply" in result)) throw Error("Later payment did not wait");
    expect(alarm).toBe(2000);
    now=1999; runtime.coordinator.advance(now);
    expect(runtime.db.prepare("SELECT count(*) AS n FROM ledger_entries").get()?.n).toBe(0);
    now=2000; runtime.coordinator.advance(now);
    expect(JSON.parse((await result.reply).body)).toMatchObject({decision:"APPROVE",balance_after:850});
    expect(runtime.db.prepare("SELECT first_seq,last_seq FROM abandoned").all()).toEqual([{first_seq:2,last_seq:3}]);
    now+=4000;
    expect(submit(sample("SALARY_CREDIT","sample",2))).toEqual({status:409,body:'{"error":"STALE_SEQ"}'});
    expect(submit(last)).toEqual(await result.reply);
    expect(runtime.db.prepare("SELECT available FROM account_ledger WHERE account_id='A-1'").get()?.available).toBe("850");
  } finally {runtime.db.close();}
});

it("fills a gap one millisecond before expiry while an identical pending request and a conflicting copy race", async () => {
  let now=0;
  const runtime=openSession(":memory:",()=>{});
  try {
    const send=(event: ReturnType<typeof sample>)=>runtime.coordinator.submit(event,undefined,now);
    const start=sample("SESSION_START");
    send({...start,config:{...start.config,gap_timeout_ms:1500}});
    const pay={...sample("BILL_PAY","sample",3),amount:1100};
    const first=send(pay), copy=send(pay);
    expect(send({...pay,amount:1099})).toMatchObject({status:409,body:'{"error":"PAYLOAD_MISMATCH"}'});
    if (!("reply" in first && "reply" in copy)) throw Error("Pending copies should wait for the preceding credit");
    now=1499;
    expect(send(sample("REMITTANCE_IN","sample",2))).toMatchObject({status:200});
    expect(await copy.reply).toEqual(await first.reply);
    expect(JSON.parse((await first.reply).body)).toMatchObject({decision:"APPROVE",balance_after:50});
    expect(runtime.db.prepare("SELECT * FROM abandoned").all()).toEqual([]);
  } finally {runtime.db.close();}
});
