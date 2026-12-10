import { afterAll, beforeAll, expect, it } from "vitest";
import type { EventEnvelope, EventType } from "../../src/types/events";
import { customer, sample } from "../fixtures/events";
import { localService } from "../fixtures/local-service";
import { differences, object, parseJson, type ObjectJson } from "../replay/json";

let service: Awaited<ReturnType<typeof localService>>;
beforeAll(async () => { service = await localService(); });
afterAll(async () => { await service?.close(); });

const ack = { decision: "ACK", reason_codes: ["NONE"], matched_rules: [], actions: [] };
const secondAccount = { account_id: "A-2", customer: { ...customer, id: "C-2" } };
const thirdAccount = { account_id: "A-3", customer: { ...customer, id: "C-3" } };

interface ExpectedPayment {
  reasons?: string[];
  matches?: string[];
  facts?: ObjectJson;
  freeze?: string;
}

function payment(decision: "APPROVE" | "HOLD" | "DECLINE", balance: number | bigint,
  { reasons = ["NONE"], matches = [], facts, freeze }: ExpectedPayment = {}): ObjectJson {
  return {
    decision, balance_after: parseJson(balance.toString()), reason_codes: reasons, matched_rules: matches,
    actions: freeze ? [{ type: "FREEZE", account_id: freeze }] : [],
    ...(facts === undefined ? {} : { facts }),
  };
}

async function check(event: EventEnvelope, expected: ObjectJson, status = 200, wire = JSON.stringify(event)) {
  const label = event.session_id + " seq " + event.seq + " " + event.type;
  const started = performance.now();
  const response = await service.post(wire, AbortSignal.timeout(8000));
  const bytes = await response.text();
  expect(performance.now() - started, label + " response deadline").toBeLessThan(8000);
  expect(response.status, label + " " + bytes).toBe(status);
  expect(response.headers.get("content-type"), label + " response type").toMatch(/^application\/json(?:\s*;|$)/i);
  const actual = parseJson(bytes);
  if (Object.hasOwn(expected, "balance_after") && object(actual)) {
    expect(actual.explanation, label + " explanation").toEqual(expect.stringMatching(/\S/));
    delete actual.explanation; // The official contract leaves the wording free.
    if (!Object.hasOwn(expected, "facts") && object(actual.facts) && !Object.keys(actual.facts).length) {
      delete actual.facts; // Early pipeline exits may omit facts or return {}.
    }
  }
  expect(differences(expected, actual, "/body"), label).toEqual([]);
  return bytes;
}

function rule(id: string, priority: number, text: string, enabled = true) {
  return { id, priority, text, enabled };
}

it("reconciles a midnight hold, an inclusive payee window and a cross-sender freeze through replacement and restart", async () => {
  const id = "midnight-investigation";
  function event(type: EventType, seq: number, clock: string, fields: Record<string, unknown> = {}): EventEnvelope {
    const ts = (clock.startsWith("23") ? "2026-12-10T" : "2026-12-11T") + clock + "+06:00";
    return { ...sample(type, id, seq), ts, received_at: "2026-12-11T01:30:00+06:00", ...fields };
  }
  const init = sample("SESSION_START", id).config;
  const accounts = [
    { account_id: "A-1", customer_id: "C-1", balance: 1000 },
    { account_id: "A-2", customer_id: "C-2", balance: 150 },
    { account_id: "A-3", customer_id: "C-3", balance: 0 },
  ];
  await check(event("SESSION_START", 1, "23:30:00", { config: { ...init, accounts, hold_capacity_per_hour: 1, gap_timeout_ms: 1500 } }), ack);

  const payee = { account_id: "A-3", bank: "Byte City", name: "Chattogram" };
  const transfer = { counterparty: { ...payee, first_seen: null }, memo: "CAFE\u0301 fee" };
  const rules = { ...init.rules, version: "investigation", rules: [
    rule("z-note", 8, 'If the memo contains any of these, ignoring case: "café", hold it as an account takeover and keep checking the rest.'),
    rule("freeze", 1, "If whether the analysts have confirmed this payee as a fraudster is true, decline it as mule activity, freeze the account, and don't check any further rules."),
    rule("a-review", 8, "If the number of different sending accounts among transfers of the same payee account in the 15 minutes before this one, including this event if it qualifies is at least 2, hold it as card testing and keep checking the rest."),
    rule("age", 20, "If the full minutes since this customer last added this payee as a beneficiary is more than 100, hold it as card testing and keep checking the rest."),
    rule("logins", 21, "If the number of earlier failed logins of the same customer in the 20 minutes before this event is more than 100, hold it as card testing and keep checking the rest."),
    rule("disabled", 0, "If the Dhaka clock hour is at least 0, hold it as card testing and keep checking the rest.", false),
  ] };
  function facts(senders: number | null, age: number | null, confirmed: boolean | null, logins: number) {
    return { "f.senders_15m": senders, "counterparty.mins_since_beneficiary_add": age,
      "counterparty.confirmed_fraud": confirmed, "f.failed_logins_20m": logins };
  }
  const matches = ["a-review", "z-note"];
  const reasons = ["CARD_TESTING", "ACCOUNT_TAKEOVER"];
  const insufficient = { reasons: ["INSUFFICIENT_FUNDS"] };
  const frozen = { reasons: ["ACCOUNT_FROZEN"] };
  type Turn = [EventEnvelope, ObjectJson];
  const opening: Turn[] = [
    [event("TRANSFER", 2, "23:45:00", { ...transfer, ...secondAccount, amount: 151 }), payment("DECLINE", 150, insufficient)],
    [event("LOGIN", 3, "23:46:00", { success: false }), ack],
    [event("DEVICE_CHANGE", 4, "23:47:00"), ack],
    [event("PASSWORD_RESET", 5, "23:48:00"), ack],
    [event("SIM_SWAP", 6, "23:49:00"), ack],
    [event("BENEFICIARY_ADD", 7, "23:50:00", { beneficiary: payee }), ack],
    [event("RULES_UPDATE", 8, "23:56:00", { rules }), ack],
  ];
  await Promise.all(opening.toReversed().map(([e, body]) => check(e, body)));

  // The insufficient-funds transfer at 23:45:00 still counts at 00:00:00, then leaves the window.
  const held = event("TRANSFER", 12, "00:00:00", { ...transfer, amount: 60 });
  const heldBody = payment("HOLD", 800, { reasons, matches, facts: facts(2, 10, false, 1) });
  const holds: Turn[] = [
    [event("TRANSFER", 9, "23:58:59", { ...transfer, amount: 100 }), payment("HOLD", 900, { reasons, matches, facts: facts(2, 8, false, 1) })],
    [event("TRANSFER", 10, "23:59:00", { ...transfer, amount: 40 }), payment("APPROVE", 860, { reasons: ["HOLD_CAPACITY_EXCEEDED"], matches, facts: facts(2, 9, false, 1) })],
    [event("ANALYST_VERDICT", 11, "23:59:50", { ref_seq: 9, verdict: "LEGIT" }), ack],
    [held, heldBody],
    [event("TRANSFER", 13, "00:00:01", { ...transfer, amount: 20, memo: null }), payment("APPROVE", 780, { facts: facts(1, 10, false, 1) })],
  ];
  const replies = new Map(await Promise.all(holds.toReversed().map(async ([e, body]) =>
    [e.seq, await check(e, body)] as const)));
  const originalHold = replies.get(held.seq);
  await service.restart(); // seq 12 still owns an open reservation in SQLite.
  expect(await check(held, heldBody)).toBe(originalHold);
  await check({ ...held, amount: 61 }, { error: "PAYLOAD_MISMATCH" }, 409);

  const invalid = event("TRANSFER", 14, "00:00:02", { ...transfer, counterparty: { ...transfer.counterparty, account_id: "A-404" } });
  await check(invalid, { error: "UNKNOWN_ACCOUNT" }, 400);
  const settlement: Turn[] = [
    [event("ANALYST_VERDICT", 14, "00:00:02", { ref_seq: 12, verdict: "FRAUD" }), ack],
    [event("TRANSFER", 15, "00:00:03", { ...transfer, ...secondAccount, amount: 12 }), payment("DECLINE", 150, {
      reasons: ["MULE_ACTIVITY"], matches: ["freeze"], freeze: "A-2", facts: facts(2, null, true, 0) })],
    [event("SALARY_CREDIT", 16, "00:00:04", { ...secondAccount, amount: 25 }), payment("APPROVE", 175)],
    [event("MFS_CASHOUT", 17, "00:00:05", { ...secondAccount, amount: 1000 }), payment("DECLINE", 175, frozen)],
    [event("TRANSFER", 18, "00:00:06", { ...transfer, amount: 10 }), payment("DECLINE", 840, {
      reasons: ["MULE_ACTIVITY"], matches: ["freeze"], freeze: "A-1", facts: facts(2, 10, true, 1) })],
    // The receiver owns 40 from capacity overflow, 100 from capture, and 20 from approval.
    [event("BILL_PAY", 19, "00:00:07", { ...thirdAccount, amount: 160 }), payment("APPROVE", 0, { facts: facts(null, null, null, 0) })],
    [event("CARD_TXN", 20, "00:00:08", { ...thirdAccount, amount: 1 }), payment("DECLINE", 0, insufficient)],
    [event("REMITTANCE_IN", 21, "00:00:09", { ...thirdAccount, amount: 1 }), payment("APPROVE", 1)],
    [event("ANALYST_VERDICT", 22, "00:00:10", { ref_seq: 12, verdict: "LEGIT" }), ack],
    [event("BILL_PAY", 23, "00:00:11", { ...thirdAccount, amount: 1 }), payment("APPROVE", 0, { facts: facts(null, null, null, 0) })],
    [event("SESSION_END", 24, "00:00:12"), ack],
  ];
  await Promise.all(settlement.toReversed().map(([e, body]) => check(e, body)));
  expect(await check(held, heldBody)).toBe(originalHold);
});

it("reconciles two simultaneous nights to the exact Taka through reversed waves, duplicate transfers and alternating verdicts", async () => {
  const nights = [
    { id: "taka-held", holds: true, opening: BigInt(Number.MAX_SAFE_INTEGER), destination: 100n },
    { id: "taka-approved", holds: false, opening: BigInt(Number.MAX_SAFE_INTEGER) - 8n, destination: 230n },
  ];
  type Night = (typeof nights)[number];
  function turn(night: Night, type: EventType, seq: number, fields: Record<string, unknown> = {}): EventEnvelope {
    const ts = "2026-12-10T23:" + String(Math.floor(seq / 60)).padStart(2, "0") + ":" + String(seq % 60).padStart(2, "0") + "+06:00";
    return { ...sample(type, night.id, seq), ts, received_at: "2026-12-11T01:00:00+06:00", ...fields };
  }
  function approvedFrom(before: bigint, amount: bigint) {
    return payment("APPROVE", before - amount, { facts: { "account.balance": parseJson(before.toString()) } });
  }
  await Promise.all(nights.map(night => {
    const config = sample("SESSION_START").config;
    const accounts = [
      { account_id: "A-1", customer_id: "C-1", balance: Number(night.opening) },
      { account_id: "A-2", customer_id: "C-2", balance: Number(night.destination) },
    ];
    const rules = { ...config.rules, rules: [
      rule("review", 1, "If the event type is transfer, hold it as card testing and don't check any further rules.", night.holds),
      rule("balance", 2, "If the available balance is less than 0, decline it as mule activity and keep checking the rest."),
    ] };
    return check(turn(night, "SESSION_START", 1, { config: { ...config, accounts, rules, gap_timeout_ms: 1500, hold_capacity_per_hour: 50 } }), ack);
  }));

  // A cycle adds (31+i) salary and charges 7 on the source. The receiver gets
  // 3 remittance and spends 1. Money moves between accounts only on settlement.
  // These cash-flow identities do not depend on arrival order or service replies.
  const balances = nights.map(n => ({ source: n.opening, destination: n.destination }));
  for (let i = 0; i < 12; i++) {
    await Promise.all(nights.map(async (night, index) => {
      const balance = balances[index]!;
      const seq = 2 + i * 6;
      const salary = 31n + BigInt(i);
      const amount = 9n + BigInt(i);
      const legit = i % 2 === 1;
      const afterSalary = balance.source + salary;
      const settled = !night.holds || legit;
      const availableToRecipient = balance.destination + (night.holds ? 0n : amount);
      const finalDestination = balance.destination + 2n + (settled ? amount : 0n);
      const beforeCard = afterSalary - (settled ? amount : 0n);
      const transfer = turn(night, "TRANSFER", seq + 1, { amount: Number(amount), memo: "নগদ / café" });
      const transferBody = night.holds
        ? payment("HOLD", afterSalary - amount, { matches: ["review"], reasons: ["CARD_TESTING"], facts: { "account.balance": parseJson(afterSalary.toString()) } })
        : approvedFrom(afterSalary, amount);
      const reordered = { ...transfer, counterparty: Object.fromEntries(Object.entries(sample("TRANSFER").counterparty).reverse()) };
      const copy = JSON.stringify(Object.fromEntries(Object.entries(reordered).reverse()));

      const [, , , , duplicate, original] = await Promise.all([
        check(turn(night, "CARD_TXN", seq + 5, { amount: 7 }), approvedFrom(beforeCard, 7n)),
        check(turn(night, "REMITTANCE_IN", seq + 4, { ...secondAccount, amount: 3 }), payment("APPROVE", finalDestination)),
        check(turn(night, "ANALYST_VERDICT", seq + 3, { ref_seq: seq + 1, verdict: legit ? "LEGIT" : "FRAUD" }), ack),
        check(turn(night, "MFS_CASHOUT", seq + 2, { ...secondAccount, amount: 1 }), approvedFrom(availableToRecipient, 1n)),
        check(transfer, transferBody, 200, copy),
        check(transfer, transferBody),
        check(turn(night, "SALARY_CREDIT", seq, { amount: Number(salary) }), payment("APPROVE", afterSalary)),
      ]);
      expect(duplicate, night.id + " duplicate transfer at seq " + (seq + 1)).toBe(original);
      balance.source = beforeCard - 7n;
      balance.destination = finalDestination;
    }));
    if (i === 5) await service.restart();
  }
  await Promise.all(nights.map(async (night, index) => {
    const { source, destination } = balances[index]!;
    // Over both accounts, all internal movements cancel. Only external income and spending remain.
    const netIncome = 12n * (31n - 7n + 3n - 1n) + (11n * 12n) / 2n;
    expect(source + destination).toBe(night.opening + night.destination + netIncome);
    // Remove a maximum-sized legal debit to expose a small, independently observable remainder.
    const maxDebit = BigInt(Number.MAX_SAFE_INTEGER);
    await check(turn(night, "BILL_PAY", 74, { amount: Number(maxDebit) }), approvedFrom(source, maxDebit));
    await check(turn(night, "BILL_PAY", 75, { ...secondAccount, amount: Number(destination) }), approvedFrom(destination, destination));
    await check(turn(night, "SESSION_END", 76), ack);
  }));
});

it("distinguishes invalid, pending, failed and permanently abandoned slots across a policy replacement and cold restart", async () => {
  const id = "abandoned-policy-update";
  const init = sample("SESSION_START", id);
  const seed = sample("BILL_PAY", id, 2);
  const holding = { version: "hold", default: { decision: "HOLD", reason: "CARD_TESTING" }, rules: [] };
  await check(seed, { error: "UNKNOWN_SESSION" }, 400);
  await check(init, { error: "MALFORMED_JSON" }, 400, "{");
  await check(init, { error: "UNKNOWN_TYPE" }, 400, JSON.stringify({ ...init, type: "TYPO" }));
  await check({ ...init, config: null }, { error: "MISSING_FIELD" }, 400);
  await check({ ...init, ts: "2026-02-30T23:00:01+06:00" }, { error: "INVALID_FIELD" }, 400);
  await check({ ...init, config: { ...init.config, rules: holding, gap_timeout_ms: 1500 } }, ack);
  await check({ ...seed, amount: 0 }, { error: "INVALID_FIELD" }, 400);
  await check({ ...seed, account_id: "A-404" }, { error: "UNKNOWN_ACCOUNT" }, 400);
  await check({ ...sample("ANALYST_VERDICT", id, 2), ref_seq: 1, verdict: "FRAUD" }, ack);

  const failedUpdate = { ...sample("RULES_UPDATE", id, 5), rules: { ...holding, version: "bad", rules: [
    rule("broken", 1, "Send this transfer to Neptune."),
  ] } };
  const transfer = { ...sample("TRANSFER", id, 6), amount: 300 };
  const held = payment("HOLD", 700, { reasons: ["CARD_TESTING"], facts: {} });
  const bad = { error: "COMPILATION_FAILED" };
  const [settleReply, transferReply, failedReply, duplicateFailure] = await Promise.all([
    check({ ...sample("ANALYST_VERDICT", id, 7), ref_seq: 6, verdict: "LEGIT" }, ack),
    check(transfer, held),
    check(failedUpdate, bad, 422),
    check(failedUpdate, bad, 422),
  ]);
  expect(duplicateFailure).toBe(failedReply);
  const afterAbandonment = performance.now();
  await check(sample("RULES_UPDATE", id, 8), ack); // Replaces the HOLD default with APPROVE.
  await service.restart();
  expect(await check(failedUpdate, bad, 422)).toBe(failedReply);
  expect(await check(transfer, held)).toBe(transferReply);
  await check({ ...failedUpdate, rules: holding }, { error: "PAYLOAD_MISMATCH" }, 409);

  // Send both late copies at least four seconds after the requests behind the gap completed.
  const wait = 4000 - (performance.now() - afterAbandonment);
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, Math.ceil(wait)));
  await Promise.all([
    check(sample("SALARY_CREDIT", id, 3), { error: "STALE_SEQ" }, 409),
    check(sample("RULES_UPDATE", id, 4), { error: "STALE_SEQ" }, 409),
  ]);
  expect(await check({ ...sample("ANALYST_VERDICT", id, 7), ref_seq: 6, verdict: "LEGIT" }, ack)).toBe(settleReply);
  await check({ ...sample("BILL_PAY", id, 9), ...secondAccount, amount: 350 }, payment("APPROVE", 0, { facts: {} }));
  await check({ ...sample("BILL_PAY", id, 10), amount: 700 }, payment("APPROVE", 0, { facts: {} }));
  await check(sample("SESSION_END", id, 11), ack);
});
