import { globSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
import { launchLocal, findSessionFile } from "../fixtures/local-service";
import { afterAll, beforeAll, expect, it } from "vitest";

import { restoreV4Layout } from "../fixtures/sqlite-session";
import { inputs, sample } from "../fixtures/events";
import { fields, historySubjects } from "../fixtures/rules/keywords";

const time = "2026-12-10T23:00:00+06:00";
function start(session_id: string, balance = 12000, enabled = false) {
  return {
    session_id, seq: 1, type: "SESSION_START", ts: time, received_at: time,
    config: {
      night_start: time, night_end: "2026-12-11T04:00:00+06:00",
      gap_timeout_ms: 1500, hold_capacity_per_hour: 5,
      accounts: [{ account_id: "A-1", customer_id: "C-1", balance }],
      rules: { version: "initial", default: { decision: "APPROVE", reason: "NONE" },
        rules: [{ id: "demo", priority: 1, enabled, text: "If the amount is at least 1000 Taka, hold it as card testing and keep checking the rest." }] },
    },
  };
}

const directory = mkdtempSync(join(tmpdir(), "night-watch-test-"));
const launch = () => launchLocal(directory);

let worker: Awaited<ReturnType<typeof launch>>;
const post = (input: unknown) => worker.fetch("/decide", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
});

beforeAll(async () => { worker = await launch(); });
afterAll(async () => {
  try { await worker?.stop(); } finally { rmSync(directory, { recursive: true, force: true }); }
});

it("starts the configured public Worker and serves health", async () => {
  const response = await worker.fetch("/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  expect((await worker.fetch("/decide")).status).toBe(405);
  expect((await worker.fetch("/unknown")).status).toBe(404);
});

it("validates the HTTP request and discriminant", async () => {
  for (const [body, code] of [
    ["{", "MALFORMED_JSON"], ["null", "MALFORMED_JSON"], ["[]", "MALFORMED_JSON"],
    ["{}", "MISSING_FIELD"], [JSON.stringify({ ...start("bad"), type: "NEW" }), "UNKNOWN_TYPE"],
  ] as const) {
    const response = await worker.fetch("/decide", { method: "POST", body });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: code });
  }
});

it("rejects invalid initialization without consuming the start slot", async () => {
  const event = start("correction");
  const invalid = [
    { config: null, error: "MISSING_FIELD" },
    { config: { ...event.config, accounts: [{}] }, error: "MISSING_FIELD" },
    { config: start("correction", 2 ** 53).config, error: "INVALID_FIELD" },
  ];
  for (const { config, error } of invalid) {
    const reply = await post({ ...event, config });
    expect(reply.status).toBe(400);
    expect(await reply.json()).toEqual({ error });
  }
  const login = sample("LOGIN", "correction");
  expect(await (await post(login)).json()).toEqual({ error: "UNKNOWN_SESSION" });
  expect((await post(event)).status).toBe(200);
  expect((await post(login)).status).toBe(200);
});

it("preserves isolated databases and original replies across a runtime restart", async () => {
  const left = start("night-left", 9007199254740991);
  const right = start("night-right", 789, true);
  right.config.rules.rules[0]!.text = "The desk omitted the condition and stop instruction.";
  const first = await Promise.all([post(left), post(right), post(left)]);
  expect(first.map((response) => response.status)).toEqual([200, 422, 200]);
  const bodies = await Promise.all(first.map((response) => response.text()));
  expect(JSON.parse(bodies[0]!)).toEqual({
    decision: "ACK", reason_codes: ["NONE"], matched_rules: [], actions: [],
  });
  expect(JSON.parse(bodies[1]!)).toEqual({ error: "COMPILATION_FAILED" });
  expect(bodies[2]).toBe(bodies[0]);

  const profileSession = "persisted-profile";
  expect((await post(sample("SESSION_START", profileSession))).status).toBe(200);
  expect((await post(sample("LOGIN", profileSession))).status).toBe(200);
  await worker.stop();
  // Inspect only the disposable, stopped runtime's files. Production storage
  // access goes exclusively through the owning Durable Object.
  const sessions = new Set<string>();
  for (const path of globSync("**/*.sqlite", { cwd: directory })) {
    const db = new DatabaseSync(join(directory, path), { readOnly: true });
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
        .map((row) => row.name);
      if (!tables.includes("session")) continue;
      expect(tables).toEqual(expect.arrayContaining([
        "schema_version", "accounts", "holds", "events", "rulesets",
      ]));
      const meta = db.prepare("SELECT session_id, next_seq FROM session").get();
      if (!meta || (meta.session_id !== left.session_id && meta.session_id !== right.session_id)) continue;
      sessions.add(meta.session_id);
      expect(meta.next_seq).toBe(2);
      const isLeft = meta.session_id === left.session_id;
      expect(db.prepare("SELECT available, reserved, frozen_at_seq FROM accounts JOIN account_ledger USING(account_id)").all())
        .toEqual([{ available: String(isLeft ? Number.MAX_SAFE_INTEGER : 789), reserved: "0", frozen_at_seq: null }]);
      expect(db.prepare("SELECT seq, response_json FROM events").all())
        .toEqual([{ seq: 1, response_json: bodies[isLeft ? 0 : 1] }]);
      const rules = db.prepare("SELECT active_json FROM rulesets").get();
      expect(JSON.parse(String(rules?.active_json))).toMatchObject({ format: 1, rules: [], requiredFacts: [] });
    } finally { db.close(); }
  }
  expect(sessions).toEqual(new Set([left.session_id, right.session_id]));

  worker = await launch();
  const nextLogin = sample("LOGIN", profileSession, 3);
  await expectError({ ...nextLogin, customer: { ...nextLogin.customer, home_geo: "changed" } }, 400, "INVALID_FIELD");
  expect((await post(nextLogin)).status).toBe(200);
  for (const [i, event] of [left, right].entries()) {
    // Probe before replay: an empty database would accept this as its first start.
    const changed = await post({ ...event, extra: "different" });
    expect(changed.status).toBe(409);
    expect(await changed.json()).toEqual({ error: "PAYLOAD_MISMATCH" });
    const replay = await post(Object.fromEntries(Object.entries(event).reverse()));
    expect(replay.status).toBe(first[i]?.status);
    expect(await replay.text()).toBe(bodies[i]);
  }
});


// Read-only inspection of disposable Wrangler databases gives a state barrier
// for concurrent HTTP requests without adding a test-only Worker endpoint.
function sessionFile(id: string) {
  const file = findSessionFile(directory, id);
  if (file) return file;
  throw Error("Session storage not found: " + id);
}

async function waitForSlot(file: string, seq: number, status: "processed" | "pending", limit = 4000) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const until = performance.now() + limit;
    const query = db.prepare("SELECT status FROM sequence_status WHERE first_seq = ?");
    while (query.get(seq)?.status !== status) {
      if (performance.now() >= until) throw Error("Timed out waiting for " + seq + " to become " + status);
      await delay(5);
    }
  } finally { db.close(); }
}

async function expectError(input: unknown, status: number, code: string) {
  const response = await post(input);
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error: code });
}

it("processes all fifteen variants over HTTP with their success response shapes", async () => {
  const id = "http-all";
  const ack = { decision: "ACK", reason_codes: ["NONE"], matched_rules: [], actions: [] };
  const order = ["SESSION_START", "LOGIN", "DEVICE_CHANGE", "SIM_SWAP", "PASSWORD_RESET",
    "BENEFICIARY_ADD", "RULES_UPDATE", "TRANSFER", "BILL_PAY", "CARD_TXN", "MFS_CASHOUT",
    "ANALYST_VERDICT", "REMITTANCE_IN", "SALARY_CREDIT", "SESSION_END"] as const;
  let balance = 1000;
  for (const [index, type] of order.entries()) {
    const event = sample(type, id, index + 1);
    const response = await post(event);
    expect(response.status, type).toBe(200);
    const body = await response.json();
    if ("amount" in event) {
      const incoming = type === "SALARY_CREDIT" || type === "REMITTANCE_IN";
      balance += incoming ? event.amount : -event.amount;
      expect(body).toEqual({ decision: "APPROVE", reason_codes: ["NONE"], matched_rules: [],
        actions: [], balance_after: balance, ...(incoming ? {} : { facts: {} }), explanation: expect.any(String) });
    } else expect(body).toEqual(ack);
  }
});

it("rejects bad sessions, accounts, ownership and changed profiles without occupying a slot", async () => {
  const id = "state-check";
  const transfer = sample("TRANSFER", id);
  await expectError(transfer, 400, "UNKNOWN_SESSION");
  expect((await post(sample("SESSION_START", id))).status).toBe(200);
  await expectError({ ...transfer, account_id: "A-unknown" }, 400, "UNKNOWN_ACCOUNT");
  await expectError({ ...transfer, counterparty: { ...transfer.counterparty, account_id: "A-missing" } },
    400, "UNKNOWN_ACCOUNT");
  await expectError({ ...transfer, customer: { ...transfer.customer, id: "C-2" } }, 400, "INVALID_FIELD");
  await expectError({ ...transfer, amount: -1 }, 400, "INVALID_FIELD");
  const first = await post({ ...transfer, customer: { ...transfer.customer, extension: "ignored" } });
  expect(await first.json()).toMatchObject({ balance_after: 850 });
  const login = sample("LOGIN", id, 3);
  await expectError({ ...login, customer: { ...login.customer, home_geo: "changed" } }, 400, "INVALID_FIELD");
  expect((await post({ ...login, customer: { ...login.customer, extension: "also ignored" } })).status).toBe(200);
});

it("handles pending duplicates, mismatches and a permanently skipped slot", async () => {
  const id = "out-of-order";
  await post(sample("SESSION_START", id));
  const later = sample("BILL_PAY", id, 3);
  const earlier = sample("BILL_PAY", id, 2);
  const pending = post(later);
  const duplicate = post(later);
  await waitForSlot(sessionFile(id), 3, "pending");
  await expectError({ ...later, amount: 300 }, 409, "PAYLOAD_MISMATCH");
  const first = await post({ ...earlier, received_at: later.ts });
  expect(await first.json()).toMatchObject({ balance_after: 850 });
  expect(await (await pending).json()).toMatchObject({ balance_after: 700 });
  expect(await (await duplicate).json()).toMatchObject({ balance_after: 700 });
  await expectError({ ...sample("LOGIN", id, 4), success: null }, 400, "MISSING_FIELD");
  expect((await post(sample("SESSION_END", id, 5))).status).toBe(200);
  await expectError(sample("LOGIN", id, 4), 409, "STALE_SEQ");
  await expectError({ ...later, amount: 1 }, 409, "PAYLOAD_MISMATCH");
});

it("separates invalid rules from failed compilation and preserves the previous default", async () => {
  const id = "update";
  const startEvent = sample("SESSION_START", id);
  const config = structuredClone(startEvent.config);
  config.rules.default = { decision: "HOLD", reason: "CARD_TESTING" };
  await post({ ...startEvent, config });
  const update = sample("RULES_UPDATE", id);
  await expectError({ ...update, rules: { ...update.rules, default: null } }, 400, "MISSING_FIELD");
  const enabled = { ...update, rules: { ...update.rules, rules: [{ ...update.rules.rules[0], enabled: true }] } };
  await expectError(enabled, 422, "COMPILATION_FAILED");
  await expectError(enabled, 422, "COMPILATION_FAILED");
  await expectError(update, 409, "PAYLOAD_MISMATCH");
  expect(await (await post(sample("TRANSFER", id, 3))).json()).toMatchObject({
    decision: "HOLD", balance_after: 850, facts: {},
  });
  expect((await post({ ...sample("ANALYST_VERDICT", id, 4), ref_seq: 3 })).status).toBe(200);
  expect(await (await post(sample("SALARY_CREDIT", id, 5))).json()).toMatchObject({ balance_after: 1150 });
});

it("credits an INTERNAL receiver exactly past the safe wire-integer limit and exposes its pre-payment balance", async () => {
  const id = "large-receiver";
  const config = structuredClone(inputs.SESSION_START.config);
  config.accounts[1]!.balance = Number.MAX_SAFE_INTEGER;
  config.rules.rules = [{ id:"high",priority:1,enabled:true,
    text:"If the available balance is more than 9007199254740992, decline it as mule activity and don't check any further rules." }];
  await post({ ...sample("SESSION_START", id), config });
  const payment = sample("TRANSFER", id);
  expect(await (await post(payment)).json()).toMatchObject({ decision:"APPROVE", balance_after:850 });
  const receiver = sample("BILL_PAY",id,3);
  const request = {...receiver,account_id:"A-2",customer:{...receiver.customer,id:"C-2"}};
  const reply = await post(request);
  const body = await reply.text();
  expect(reply.status).toBe(200);
  expect(JSON.parse(body)).toMatchObject({decision:"DECLINE",matched_rules:["high"]});
  expect(body).toContain('"balance_after":9007199254741141');
  expect(body).toContain('"account.balance":9007199254741141');
  expect(await (await post(request)).text()).toBe(body);
});

it("rejects fractional wire amounts even when JavaScript would round them to integers", async () => {
  const id = "wire-amounts";
  await post(sample("SESSION_START", id));
  const transfer = sample("TRANSFER", id);
  const wire = JSON.stringify(transfer);
  for (const literal of ["1.00000000000000001", "9007199254740990.5"]) {
    const result = await worker.fetch("/decide", {
      method: "POST", body: wire.replace('"amount":150', '"amount":' + literal),
    });
    expect(result.status).toBe(400);
    expect(await result.json()).toEqual({ error: "INVALID_FIELD" });
  }
  const valid = await worker.fetch("/decide", { method: "POST", body: wire.replace('"amount":150', '"amount":1.50e2') });
  expect(valid.status).toBe(200);
  expect(await valid.json()).toMatchObject({ balance_after: 850 });
});

it("checks a buffered profile against earlier committed history and permits a corrected retry", async () => {
  const id = "buffered-profile";
  await post(sample("SESSION_START", id));
  const later = sample("SIM_SWAP", id, 3);
  const waiting = post({ ...later, customer: { ...later.customer, home_geo: "different" } });
  await waitForSlot(sessionFile(id), 3, "pending");
  expect((await post(sample("LOGIN", id))).status).toBe(200);
  const rejected = await waiting;
  expect(rejected.status).toBe(400);
  expect(await rejected.json()).toEqual({ error: "INVALID_FIELD" });
  expect((await post(later)).status).toBe(200);
});

it("prevents overspending when two withdrawals reach one account concurrently", async () => {
  const id = "simultaneous-debits";
  await post(sample("SESSION_START", id));
  const requests = [3, 2].map((seq) => ({ ...sample("MFS_CASHOUT", id, seq), amount: 700 }));
  const [later, earlier] = await Promise.all(requests.map(async (event) => (await post(event)).json()));
  expect(earlier).toMatchObject({ decision: "APPROVE", balance_after: 300 });
  expect(later).toMatchObject({ decision: "DECLINE", balance_after: 300, reason_codes: ["INSUFFICIENT_FUNDS"] });
});

it("answers a simultaneous 30-request rush across two sessions and both accounts within 8 seconds", async () => {
  const ids = ["rush-left", "rush-right"];
  for (const [i, id] of ids.entries()) {
    const event = sample("SESSION_START", id);
    const config = structuredClone(event.config);
    config.gap_timeout_ms = 1500;
    config.accounts.forEach((a) => { a.balance = 1000 * (i + 1); });
    expect((await post({ ...event, config })).status).toBe(200);
  }
  const tasks = [];
  for (let seq = 16; seq >= 2; seq--) {
    for (const [i, id] of ids.entries()) {
      const event = sample("BILL_PAY", id, seq);
      const account = seq % 2 === 0 ? 1 : 2;
      const startMs = performance.now();
      const expected = 1000 * (i + 1) - 20 * Math.floor((seq + (account === 1 ? 0 : -1)) / 2);
      tasks.push(post({ ...event, amount: 20, account_id: "A-" + account,
        customer: { ...event.customer, id: "C-" + account } }).then(async (reply) => {
        expect(reply.status).toBe(200);
        expect(await reply.json()).toMatchObject({ decision: "APPROVE", balance_after: expected });
        expect(performance.now() - startMs).toBeLessThan(8000);
      }));
    }
  }
  await Promise.all(tasks);
});

it("keeps another night live while waiting the official 1500 ms for a permanent gap", async () => {
  const a = start("isolated-gap"), b = start("independent-post");
  await Promise.all([post(a), post(b)]);
  const high = sample("BILL_PAY", a.session_id, 3);
  const begin = performance.now();
  const pending = post(high);
  await waitForSlot(sessionFile(a.session_id), 3, "pending");
  const other = await post(sample("BILL_PAY", b.session_id, 2));
  expect(await other.json()).toMatchObject({ balance_after: 11850 });
  await waitForSlot(sessionFile(a.session_id), 3, "pending");
  const answer = await pending;
  expect(answer.status).toBe(200);
  expect(await answer.json()).toMatchObject({ balance_after: 11850 });
  expect(performance.now() - begin).toBeLessThan(8000);
  await expectError(sample("LOGIN", a.session_id, 2), 409, "STALE_SEQ");
});

it("recovers a received payment and its alarm across a real runtime restart", async () => {
  const id = "restart-inbox";
  expect((await post(start(id))).status).toBe(200);
  const file = sessionFile(id);
  const event = sample("BILL_PAY", id, 3);
  // The original HTTP connection may break when the entire process is killed.
  const original = post(event).then((r) => r.text()).catch(() => undefined);
  await waitForSlot(file, 3, "pending");
  await worker.stop();
  const stopped = new DatabaseSync(file, { readOnly: true });
  try {
    expect(stopped.prepare("SELECT seq FROM inbox").all()).toEqual([{ seq: 3 }]);
  } finally { stopped.close(); }
  worker = await launch();
  // No call to /decide for this session until the alarm has journaled the payment.
  await waitForSlot(file, 3, "processed", 6000);
  const replay = await post(event);
  expect(replay.status).toBe(200);
  expect(await replay.json()).toMatchObject({ balance_after: 11850 });
  await expectError(sample("BILL_PAY", id, 2), 409, "STALE_SEQ");
  await original;
});

it("round-trips exact canonical identity from HTTP through the durable inbox and journal", async () => {
  const id = "precision-replay";
  await post(start(id));
  const template = JSON.stringify({ ...sample("BILL_PAY", id, 3), extra: "decimal-marker" });
  const deliver = (literal: string) => worker.fetch("/decide", {
    method: "POST", body: template.replace('"decimal-marker"', literal),
  });
  const first = deliver("9007199254740993");
  await waitForSlot(sessionFile(id), 3, "pending");
  const copy = deliver("9007199254740993.000");
  const mismatch = await deliver("9007199254740992");
  expect(mismatch.status).toBe(409);
  expect(await mismatch.json()).toEqual({ error: "PAYLOAD_MISMATCH" });
  expect((await post(sample("BILL_PAY", id, 2))).status).toBe(200);
  const original = await first;
  expect(original.status).toBe(200);
  const bytes = await original.text();
  expect(await (await copy).text()).toBe(bytes);
  const replay = await deliver("90071992547409930e-1");
  expect(replay.status).toBe(200);
  expect(await replay.text()).toBe(bytes);
});

it("installs a complete replacement, retains it after a 422, and freezes the source once", async () => {
  const id = "compiler-freeze";
  await post(sample("SESSION_START", id));
  const rule = { id: "freeze", enabled: true, priority: 10, text:
    "If the amount is more than 40 Taka, decline it as mule activity, freeze the account, and don't check any further rules." };
  const update = sample("RULES_UPDATE", id, 2);
  expect((await post({ ...update, rules: { ...update.rules, rules: [rule] } })).status).toBe(200);
  const bad = sample("RULES_UPDATE", id, 3);
  await expectError({ ...bad, rules: { ...bad.rules, rules: [{ ...rule, text: "Flag it" }] } }, 422, "COMPILATION_FAILED");
  const event = sample("BILL_PAY", id, 4);
  const original = await (await post(event)).text();
  expect(JSON.parse(original)).toMatchObject({ decision: "DECLINE", matched_rules: ["freeze"],
    actions: [{ type: "FREEZE", account_id: event.account_id }], balance_after: 1000 });
  expect(await (await post(event)).text()).toBe(original);
  expect(await (await post(sample("BILL_PAY", id, 5))).json()).toMatchObject({ decision: "DECLINE",
    reason_codes: ["ACCOUNT_FROZEN"], matched_rules: [], actions: [] });
});

it("reads all eight built-ins from pre-payment state, including payee evidence and Dhaka calendar days", async () => {
  const id = "builtin-projection";
  const start = sample("SESSION_START",id);
  await post(start);
  await post(sample("BENEFICIARY_ADD",id,2));
  await post(sample("TRANSFER",id,3));
  await post({ ...sample("ANALYST_VERDICT",id,4), ref_seq:3, verdict:"FRAUD" });
  const update = sample("RULES_UPDATE",id,5);
  const names = ["available balance", "Dhaka clock hour", "whether the location matches the customer's home",
    "amount as a percentage of the customer's average monthly outgoing amount", "whether the payee is new",
    "days since the customer first paid this payee", "whether the analysts have confirmed this payee as a fraudster",
    "full minutes since this customer last added this payee as a beneficiary"];
  const rules = names.map((name,i) => ({ id:"r"+i, priority:i, enabled:true,
    text:"If the "+name+" is missing or null, hold it as card testing and keep checking the rest." }));
  expect((await post({ ...update, rules:{ ...update.rules,rules } })).status).toBe(200);
  const event = sample("TRANSFER",id,6);
  const nextDay = "2026-12-11T00:01:01+06:00";
  const result = await post({ ...event, ts:nextDay, received_at:nextDay,
    counterparty:{ ...event.counterparty,first_seen:"2026-12-10" } });
  expect(await result.json()).toMatchObject({decision:"APPROVE",matched_rules:[],facts:{
    "account.balance":850, "txn.hour":0, "txn.geo_is_home":true, "txn.amount_pct_of_monthly_avg":15000,
    "counterparty.is_new":false, "counterparty.first_seen_days":1, "counterparty.confirmed_fraud":true,
    "counterparty.mins_since_beneficiary_add":60,
  }});
});

it("replaces an enabled rule and its fact set, preserving the first payment's response across restart", async () => {
  const id = "replace-compiled";
  const start = sample("SESSION_START",id);
  const cap = 0;
  const firstRule = {id:"r", priority:1, enabled:true,
    text:"If the available balance is more than 0, hold it as card testing and keep checking the rest."};
  await post({...start, config:{...start.config, hold_capacity_per_hour:cap, rules:{...start.config.rules,rules:[firstRule]}}});
  const pay = sample("BILL_PAY",id,2);
  const firstBytes = await (await post(pay)).text();
  expect(JSON.parse(firstBytes)).toMatchObject({decision:"APPROVE",reason_codes:["HOLD_CAPACITY_EXCEEDED"],
    matched_rules:["r"],facts:{"account.balance":1000}});
  const update = sample("RULES_UPDATE",id,3);
  const next = {...firstRule,id:"new",text:"If the Dhaka clock hour is 23, decline it as card testing and keep checking the rest."};
  expect((await post({...update,rules:{...update.rules,rules:[next]}})).status).toBe(200);
  await worker.stop();
  worker = await launch();
  expect(await (await post(pay)).text()).toBe(firstBytes);
  expect(await (await post(sample("BILL_PAY",id,4))).json()).toMatchObject({decision:"DECLINE",
    matched_rules:["new"],facts:{"txn.hour":23},balance_after:850});
});

it("returns a large computed percentage as an exact JSON number", async () => {
  const id = "large-rule-integer";
  const init = start(id, Number.MAX_SAFE_INTEGER);
  init.config.rules.rules = [{id:"large", enabled:true, priority:1, text:
    "If the amount as a percentage of the customer's average monthly outgoing amount is more than 900719925474099099, decline it as mule activity and don't check any further rules."}];
  expect((await post(init)).status).toBe(200);
  const payment = {...sample("BILL_PAY",id),amount:Number.MAX_SAFE_INTEGER};
  const reply = await post(payment);
  expect(reply.status).toBe(200);
  const body = await reply.text();
  expect(body).toContain('"txn.amount_pct_of_monthly_avg":900719925474099100');
  expect(JSON.parse(body).decision).toBe("DECLINE");
  expect(await (await post(payment)).text()).toBe(body);
});

it("projects only enabled dependencies from earlier sequenced events, independently for simultaneous nights", async () => {
  const a = "features-ordered", b = "features-isolated";
  await Promise.all([a,b].map(id => {
    const init = sample("SESSION_START",id);
    return post({...init,config:{...init.config,gap_timeout_ms:1500}});
  }));
  const first = {...sample("BILL_PAY",a,2),amount:30};
  const login = {...sample("LOGIN",a,3),success:false,received_at:"2026-12-11T01:00:00+06:00"};
  expect((await post(first)).status).toBe(200);
  expect((await post(first)).status).toBe(200);
  await expectError({...login,success:null},400,"MISSING_FIELD");
  expect((await post(login)).status).toBe(200);
  const bypass = await post({...sample("MFS_CASHOUT",a,4),amount:50_000,memo:"declined"});
  expect(await bypass.json()).toMatchObject({decision:"DECLINE",reason_codes:["INSUFFICIENT_FUNDS"]});

  const uninstalledPayment = {...sample("TRANSFER",a,6),
    counterparty:{...sample("TRANSFER").counterparty, first_seen:null}};
  const pending = post(uninstalledPayment);
  await waitForSlot(sessionFile(a),6,"pending");
  const duplicate = post(uninstalledPayment);
  const reads = [
    "number of earlier failed logins of the same customer in the 45 minutes before this event",
    "number of outgoing payments (transfers, MFS cash-outs, card payments or bill payments) from the same account in the 10 minutes before this one",
    "memo of the latest earlier transfer or MFS cash-out of the same account","whether the payee is new",
    "minutes since the customer's latest SIM swap",
  ];
  const rules = [
    {id:"early-stop",priority:0,enabled:true,text:"If the amount is at least 1, approve it with no fraud reason and don't check any further rules."},
    ...reads.map((subject,i) => ({id:"read"+i, priority:i+1, enabled:true,
      text:"If the "+subject+" is missing or null, approve it with no fraud reason and keep checking the rest."})),
    {id:"off",priority:0,enabled:false,text:"If the available balance is at least 1, approve it with no fraud reason and keep checking the rest."},
  ];
  const update = (id: string, seq: number) => {
    const input = sample("RULES_UPDATE",id,seq);
    return {...input,rules:{...input.rules,rules}};
  };
  const installs = await Promise.all([post(update(a,5)),post(update(b,2))]);
  expect(installs.map(reply => reply.status)).toEqual([200,200]);
  const replies = await Promise.all([pending,duplicate]);
  const bytes = await Promise.all(replies.map(reply => reply.text()));
  expect(bytes[0]).toBe(bytes[1]);
  const aFacts = {"f.failed_logins_45m":1, "f.out_count_10m":2, "f.last_out_memo":"declined",
    "counterparty.is_new":true, "f.mins_since_sim_swap":null};
  expect(JSON.parse(bytes[0]!).facts).toEqual(aFacts);
  expect(JSON.parse(bytes[0]!).matched_rules).toEqual(["early-stop"]);
  const other = await post({...sample("TRANSFER",b,3),counterparty:uninstalledPayment.counterparty});
  expect((await other.json() as {facts: unknown}).facts).toEqual({...aFacts,
    "f.failed_logins_45m":0,"f.out_count_10m":0,"f.last_out_memo":null});
  const following = await post(sample("CARD_TXN",a,7));
  expect((await following.json() as {facts: unknown}).facts).toEqual({...aFacts,
    "f.out_count_10m":3,"counterparty.is_new":null,"f.last_out_memo":""});
});

it("serves the full 57-key projection and exact historical sums through native Durable Object SQLite", async () => {
  const id = "features-full-vocabulary";
  await post(sample("SESSION_START",id));
  await post({...sample("BILL_PAY",id,2),amount:Number.MAX_SAFE_INTEGER});
  await post({...sample("MFS_CASHOUT",id,3),amount:2});
  const subjects = [...fields, ...historySubjects.map(([key,words]) => ["f."+key,words] as const)];
  const update = sample("RULES_UPDATE",id,4);
  const rules = subjects.map(([,words],i) => ({
    id:"read"+i, priority:i, enabled:true,
    text:"If the "+words+" is missing or null, approve it with no fraud reason and keep checking the rest.",
  }));
  expect((await post({...update,rules:{...update.rules,rules}})).status).toBe(200);
  const event = {...sample("TRANSFER",id,5),amount:10};
  const response = await post(event);
  expect(response.status).toBe(200);
  const bytes = await response.text();
  const facts = JSON.parse(bytes).facts;
  expect(Object.keys(facts).sort()).toEqual(subjects.map(([key]) => key).filter(key => !key.startsWith("event.")).sort());
  expect(facts).toMatchObject({"account.balance":998,"f.out_count_10m":2,"f.agents_90m":1,
    "f.last_out_memo":"৳","f.card_max_120m":null,"f.payers_60m":0,"f.senders_15m":1});
  expect(bytes).toContain('"f.out_sum_30m":9007199254740993');
  expect(bytes).toContain('"f.out_sum_30m_inc":9007199254741003');
  expect(await (await post(event)).text()).toBe(bytes);
});

it("serializes simultaneous withdrawals for the last HOLD slot per night and posts INTERNAL credits once", async () => {
  const ids = ["ledger-capacity-left","ledger-capacity-right"];
  await Promise.all(ids.map(async id => {
    const init = sample("SESSION_START",id);
    const cfg = {...init.config,hold_capacity_per_hour:1,gap_timeout_ms:1500,
      rules:{...init.config.rules,default:{decision:"HOLD",reason:"NONE"}}};
    expect((await post({...init,config:cfg})).status).toBe(200);
  }));
  await Promise.all(ids.map(async id => {
    const first = {...sample("TRANSFER",id,2),amount:300};
    const second = {...sample("TRANSFER",id,3),amount:500};
    const pending = post(second);
    await waitForSlot(sessionFile(id),3,"pending");
    const copy = post(second);
    const replies = await Promise.all([post(first),pending,copy]);
    const bytes = await Promise.all(replies.map(response => response.text()));
    expect(JSON.parse(bytes[0]!)).toMatchObject({decision:"HOLD",balance_after:700});
    expect(JSON.parse(bytes[1]!)).toMatchObject({decision:"APPROVE",reason_codes:["HOLD_CAPACITY_EXCEEDED"],balance_after:200});
    expect(bytes[2]).toBe(bytes[1]);
    expect(await (await post({...sample("ANALYST_VERDICT",id,4),ref_seq:2,verdict:"LEGIT"})).json())
      .toEqual({decision:"ACK",reason_codes:["NONE"],matched_rules:[],actions:[]});
    const receiver = sample("BILL_PAY",id,5);
    const body = await (await post({...receiver,account_id:"A-2",customer:{...receiver.customer,id:"C-2"},amount:850})).json();
    expect(body).toMatchObject({decision:"APPROVE",reason_codes:["HOLD_CAPACITY_EXCEEDED"],balance_after:0});
    const db = new DatabaseSync(sessionFile(id),{readOnly:true});
    try {
      expect(db.prepare("SELECT account_id,available,reserved,approved_debits,credits,captured,released FROM account_ledger ORDER BY account_id").all()).toEqual([
        {account_id:"A-1",available:"200",reserved:"0",approved_debits:"500",credits:"0",captured:"300",released:"0"},
        {account_id:"A-2",available:"0",reserved:"0",approved_debits:"850",credits:"800",captured:"0",released:"0"},
      ]);
      expect(db.prepare("SELECT used FROM hold_hours").get()?.used).toBe(1);
      expect(db.prepare("SELECT COUNT(*) AS n FROM ledger_entries").get()?.n).toBe(6);
    } finally {db.close();}
  }));
});

it("upgrades an existing night in workerd and captures its pre-upgrade INTERNAL hold", async () => {
  const id = "ledger-upgrade-http";
  const init = sample("SESSION_START",id);
  const config = {...init.config,rules:{...init.config.rules,default:{decision:"HOLD",reason:"NONE"}}};
  expect((await post({...init,config})).status).toBe(200);
  const held = sample("TRANSFER",id,2);
  const bytes = await (await post(held)).text();
  expect(JSON.parse(bytes)).toMatchObject({decision:"HOLD",balance_after:850});
  const path = sessionFile(id);
  await worker.stop();
  const db = new DatabaseSync(path);
  try { restoreV4Layout(db); } finally { db.close(); }
  worker = await launch();
  expect(await (await post(held)).text()).toBe(bytes);
  const verdict = {...sample("ANALYST_VERDICT",id,3),ref_seq:2,verdict:"LEGIT"};
  const response = await post(verdict);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({decision:"ACK",reason_codes:["NONE"],matched_rules:[],actions:[]});
  expect((await post(verdict)).status).toBe(200);
  const migrated = new DatabaseSync(path,{readOnly:true});
  try {
    expect(migrated.prepare("SELECT version FROM schema_version").get()?.version).toBe(5);
    expect(migrated.prepare("SELECT state,resolved_seq FROM holds").get()).toEqual({state:"CAPTURED",resolved_seq:3});
    expect(migrated.prepare("SELECT account_id,available,reserved,captured,credits FROM account_ledger ORDER BY account_id").all()).toEqual([
      {account_id:"A-1",available:"850",reserved:"0",captured:"150",credits:"0"},
      {account_id:"A-2",available:"200",reserved:"0",captured:"0",credits:"150"}]);
    expect(migrated.prepare("SELECT used FROM hold_hours").get()?.used).toBe(1);
    expect(migrated.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {migrated.close();}
});

it("installs reworded policies over HTTP and keeps the same failed-login threshold and history", async () => {
  const id = "paraphrased-updates";
  const config = start(id).config;
  const texts = [
    "If the number of earlier failed logins of the same customer in the 45 minutes before this event is at least 2, hold it as card testing and keep checking the rest.",
    "Hold it as card testing and keep checking the rest. Do that if this customer has had 2 or more failed logins during the past 45 minutes.",
    "Hold it as card testing, when the count of prior failed logins in the last 45 minutes by this customer is at least 2. Then keep checking the rest.",
  ] as const;
  function policy(version: number, text: string) {
    return { ...config.rules, version: "v" + version, rules: [{ id: "review", enabled: true, priority: 1, text }] };
  }
  async function acknowledge(event: unknown) {
    const response = await post(event);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ decision: "ACK", reason_codes: ["NONE"], matched_rules: [], actions: [] });
  }
  async function pay(seq: number, decision: "APPROVE" | "HOLD", count: number, balance: number) {
    const response = await post(sample("BILL_PAY", id, seq));
    const bytes = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(bytes)).toEqual({
      decision, reason_codes: [decision === "HOLD" ? "CARD_TESTING" : "NONE"],
      matched_rules: decision === "HOLD" ? ["review"] : [], actions: [], balance_after: balance,
      facts: { "f.failed_logins_45m": count }, explanation: expect.stringMatching(/\S/),
    });
    return bytes;
  }
  await acknowledge({ ...start(id), config: { ...config, rules: policy(1, texts[0]) } });
  await acknowledge({ ...sample("LOGIN", id, 2), success: false });
  const first = await pay(3, "APPROVE", 1, 11850);
  await acknowledge({ ...sample("RULES_UPDATE", id, 4), rules: policy(2, texts[1]) });
  await pay(5, "APPROVE", 1, 11700);
  await acknowledge({ ...sample("LOGIN", id, 6), success: false });
  await pay(7, "HOLD", 2, 11550);
  await acknowledge({ ...sample("RULES_UPDATE", id, 8), rules: policy(3, texts[2]) });
  await pay(9, "HOLD", 2, 11400);
  expect(await pay(3, "APPROVE", 1, 11850)).toBe(first);
});
