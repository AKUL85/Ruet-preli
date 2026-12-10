import { afterAll, beforeAll, expect, it } from "vitest";
import { auditRuntime } from "../fixtures/audit-runtime";
import { sample } from "../fixtures/events";

let runtime: Awaited<ReturnType<typeof auditRuntime>>;
beforeAll(async () => { runtime = await auditRuntime(); });
afterAll(async () => { await runtime?.close(); });

it("rehydrates the same ledger and byte-exact duplicate across forced eviction and a changed build", async () => {
  const id = "reliability-roll";
  expect(await (await runtime.post(sample("SESSION_START", id))).json()).toMatchObject({decision: "ACK"});
  const pay = sample("BILL_PAY", id, 2);
  const original = await (await runtime.post(pay)).text();
  expect(JSON.parse(original)).toMatchObject({ decision: "APPROVE", balance_after: 850 });
  await runtime.evict(id);
  expect(await runtime.snapshot(id)).toMatchObject({ build: "A" });
  expect(await (await runtime.post(pay)).text()).toBe(original);
  await runtime.roll();
  expect(await runtime.snapshot(id)).toMatchObject({ build: "B" });
  expect(await (await runtime.post(pay)).text()).toBe(original);
  expect(await (await runtime.post(sample("BILL_PAY", id, 3))).json()).toMatchObject({ balance_after: 700 });
});

it("recovers an admitted event after the HTTP client disconnects and replays one debit", async () => {
  const id = "client-disconnected";
  const start = sample("SESSION_START", id);
  expect((await runtime.post({ ...start, config: { ...start.config, gap_timeout_ms: 1500 } })).status).toBe(200);
  const sql = await runtime.storage(id);
  const event = sample("BILL_PAY", id, 3);
  const controller = new AbortController();
  const original = runtime.post(event, controller.signal).then(r => r.text()).catch((e: Error) => e.name);
  await expect.poll(async () => (await sql.exec("SELECT seq FROM inbox")).length, { interval: 10, timeout: 1200 }).toBe(1);
  controller.abort();
  expect(await original).toBe("AbortError");
  const replay = runtime.post(event);
  expect(await (await runtime.post(sample("BILL_PAY", id, 2))).json()).toMatchObject({ balance_after: 850 });
  expect(await (await replay).json()).toMatchObject({ balance_after: 700 });
  expect(await sql.exec("SELECT COUNT(*) AS n FROM ledger_entries WHERE event_seq=3")).toEqual([{ n: 1 }]);
});

it("keeps invalid floods out of storage and serializes a duplicate flood", async () => {
  const id = "invalid-wave";
  const start = sample("SESSION_START", id);
  const unknown = await Promise.all(Array.from({ length: 30 }, () => runtime.post(sample("BILL_PAY", id))));
  for (const r of unknown) {
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "UNKNOWN_SESSION" });
  }
  const sql = await runtime.storage(id);
  expect(await sql.exec("SELECT name FROM sqlite_master WHERE name='session'")).toEqual([]);
  await runtime.post(start);
  const invalid = await Promise.all(Array.from({ length: 30 }, () => runtime.post({ ...sample("BILL_PAY", id), amount: 0 })));
  for (const r of invalid) {
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "INVALID_FIELD" });
  }
  const duplicates = await Promise.all(Array.from({ length: 30 }, async () => (await runtime.post(sample("BILL_PAY", id))).text()));
  expect(new Set(duplicates).size).toBe(1);
  expect(JSON.parse(duplicates[0]!)).toMatchObject({ decision: "APPROVE", balance_after: 850 });
  expect(await sql.exec("SELECT count(*) AS n FROM events")).toEqual([{ n: 2 }]);
});

it("rolls back a native storage failure and accepts the same sequence after repair", async () => {
  const id = "storage-fault";
  await (await runtime.post(sample("SESSION_START",id))).text();
  const sql = await runtime.storage(id);
  await sql.exec("CREATE TRIGGER posting_failure BEFORE INSERT ON ledger_entries BEGIN SELECT RAISE(ABORT,'test fault'); END");
  const pay = sample("TRANSFER",id,2);
  const failed = await runtime.post(pay);
  expect(failed.status).toBe(500);
  expect(await failed.json()).toEqual({error:"INTERNAL_ERROR"});
  expect(await sql.exec("SELECT account_id,available FROM account_ledger ORDER BY account_id")).toEqual([
    {account_id:"A-1",available:"1000"},{account_id:"A-2",available:"50"},
  ]);
  expect(await sql.exec("SELECT seq FROM events")).toEqual([{seq:1}]);
  await sql.exec("DROP TRIGGER posting_failure");
  const first = await (await runtime.post(pay)).text();
  expect(JSON.parse(first)).toMatchObject({decision:"APPROVE",balance_after:850});
  expect(await (await runtime.post(pay)).text()).toBe(first);
});

it("fails closed before 8 seconds when the configured gap cannot fit and permits a correct retry",async()=>{
  const id="oversized-gap";
  const init=sample("SESSION_START",id);
  expect((await runtime.post({...init,config:{...init.config,gap_timeout_ms:15_000}})).status).toBe(200);
  const payment=sample("BILL_PAY",id,3);
  const start=performance.now();
  const reply=await runtime.post(payment,AbortSignal.timeout(8000));
  expect(reply.status).toBe(504);
  expect(await reply.json()).toEqual({error:"GATEWAY_TIMEOUT"});
  expect(performance.now()-start).toBeLessThan(8000);
  expect(await (await runtime.post(sample("BILL_PAY",id,2))).json()).toMatchObject({balance_after:850});
  expect(await (await runtime.post(payment)).json()).toMatchObject({balance_after:700});
});

it("compiles a 128-rule start and replacement inside each deciding request",async()=>{
  const id="compiler-load";
  const init=sample("SESSION_START",id);
  const rules={...init.config.rules,rules:Array.from({length:128},(_,i)=>({id:"policy-"+i,priority:i,enabled:true,
    text:"If the amount is less than 0, hold it as card testing and keep checking the rest."}))};
  for(const e of [{...init,config:{...init.config,rules}},{...sample("RULES_UPDATE",id,2),rules:{...rules,version:"v2"}}]){
    const begin=performance.now();
    const r=await runtime.post(e,AbortSignal.timeout(8000));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({decision:"ACK"});
    expect(performance.now()-begin).toBeLessThan(8000);
  }
});
