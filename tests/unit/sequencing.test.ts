import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { decisionBudgetMs, requestBudgetMs } from "../../src/sequencing/deadline";
import { payloadHash } from "../../src/sequencing/digest";
import type { StoredReply } from "../../src/api/responses";
import type { PendingReply } from "../../src/sequencing/coordinator";
import type { EventEnvelope } from "../../src/types/events";
import { decodeBody } from "../../src/validation/wire-json";
import { canonicalPayload } from "../../src/sessions/payload";
import { sample } from "../fixtures/events";
import { openSession, restoreV4Layout } from "../fixtures/sqlite-session";

const resources: (() => void)[] = [];
afterEach(() => { while (resources.length) resources.pop()!(); });

function night(gap = 1500, id = "test") {
  const directory = mkdtempSync(join(tmpdir(), "nw-sequencer-"));
  const path = join(directory, "session.sqlite");
  let now = 10_000;
  let alarm: number | undefined;
  const open = () => openSession(path, (time) => { alarm = time; });
  let runtime = open();
  resources.push(() => { runtime.db.close(); rmSync(directory, { recursive: true }); });
  function send(event: EventEnvelope, exact?: string, replyBy?: number) {
    return runtime.coordinator.submit(event, exact, now, replyBy);
  }
  const start = sample("SESSION_START", id);
  start.config = { ...start.config, gap_timeout_ms: gap };
  const first = send(start);
  expect(first).toMatchObject({ status: 200 });
  return {
    start, first, send, pay: (seq: number, amount = 150) => ({ ...sample("BILL_PAY", id, seq), amount }),
    get db() { return runtime.db; },
    get now() { return now; },
    get alarm() { return alarm; },
    advance(ms: number, deliverAlarm = true) {
      now += ms;
      if (deliverAlarm) runtime.coordinator.advance(now);
    },
    restart() { runtime.db.close(); runtime = open(); },
    states() {
      return runtime.db.prepare("SELECT * FROM sequence_status ORDER BY first_seq").all()
        .map(({ first_seq, last_seq, status }) => [first_seq, last_seq, status]);
    },
  };
}

function waiting(result: StoredReply | PendingReply): PendingReply {
  if (!("reply" in result)) throw Error("Expected waiting request, received " + JSON.stringify(result));
  return result;
}

function done(result: StoredReply | PendingReply): StoredReply {
  if ("reply" in result) throw Error("Expected an immediate response");
  return result;
}

function balance(reply: StoredReply) {
  expect(reply.status).toBe(200);
  return JSON.parse(reply.body).balance_after as number;
}

function error(code: string, status = 409) { return { status, body: JSON.stringify({ error: code }) }; }

describe("durable sequence admission, expiry and replay", () => {
  it.each([[2, 3], [3, 2], [4, 3, 2]])("posts a wave in logical order (%j)", async (...order: number[]) => {
    const n = night();
    const replies = new Map<number, Promise<StoredReply>>();
    for (const seq of order) {
      const event = n.pay(seq);
      // ts increases with sequence. received_at decreases with sequence.
      event.received_at = sample("LOGIN", "test", 59 - seq).ts;
      const result = n.send(event);
      if (seq > 2) expect(n.states().at(-1)?.[2]).toBe(order[0] === 2 ? "processed" : "pending");
      replies.set(seq, "reply" in result ? result.reply : Promise.resolve(result));
      n.advance(40);
    }
    for (const [seq, reply] of replies) expect(balance(await reply)).toBe(1000 - (seq - 1) * 150);
  });

  it("fills a missing slot one millisecond before expiry", async () => {
    const n = night();
    const high = waiting(n.send(n.pay(3)));
    expect(n.alarm).toBe(n.now + 1500);
    n.advance(1499);
    expect(n.states()).toEqual([[1,1,"processed"], [3,3,"pending"]]);
    expect(balance(done(n.send(n.pay(2))))).toBe(850);
    expect(balance(await high.reply)).toBe(700);
    n.advance(1);
    expect(n.states()).toHaveLength(3);
  });

  it("abandons only missing ranges at expiry, even if the alarm callback was delayed", async () => {
    const n = night();
    const six = waiting(n.send(n.pay(6)));
    n.advance(100);
    const four = waiting(n.send(n.pay(4)));
    n.advance(1400, false);
    expect(n.send(n.pay(2))).toEqual(error("STALE_SEQ"));
    expect(balance(await four.reply)).toBe(850);
    expect(balance(await six.reply)).toBe(700);
    n.advance(4000);
    n.restart();
    for (const seq of [2, 3, 5]) expect(n.send(n.pay(seq))).toEqual(error("STALE_SEQ"));
    expect(n.states()).toEqual([[1,1,"processed"],[2,3,"abandoned"],[4,4,"processed"],[5,5,"abandoned"],[6,6,"processed"]]);
  });

  it("uses each later event's own gap evidence without restarting its timer", async () => {
    const n = night(375);
    const three = waiting(n.send(n.pay(3)));
    n.advance(125);
    const five = waiting(n.send(n.pay(5)));
    n.advance(250);
    expect(balance(await three.reply)).toBe(850);
    expect(n.states().at(-1)).toEqual([5,5,"pending"]);
    n.advance(125);
    expect(balance(await five.reply)).toBe(700);
  });

  it("stores a sparse abandoned prefix in one interval", async () => {
    const n = night(0);
    const high = { ...n.pay(2), seq: 8_000_000_000 };
    expect(balance(await waiting(n.send(high)).reply)).toBe(850);
    expect(n.states()[1]).toEqual([2, high.seq - 1, "abandoned"]);
    expect(n.send(n.pay(42))).toEqual(error("STALE_SEQ"));
  });

  it("shares pending replies, rejects conflicts without mutation, and replays after rules change", async () => {
    const n = night();
    const later = { ...n.pay(3), detail: { b: [2, 1], a: true } };
    const a = waiting(n.send(later));
    const snapshot = () => n.db.prepare("SELECT * FROM inbox").all();
    const original = snapshot();
    n.advance(100);
    const b = waiting(n.send({ ...later, detail: { a: true, b: [2, 1] } }));
    expect(b.wakeAt).toBe(a.wakeAt);
    for (const change of [{ detail: { a: true, b: [1, 2] } }, { amount: 151 }, { received_at: n.pay(4).ts }]) {
      expect(n.send({ ...later, ...change })).toEqual(error("PAYLOAD_MISMATCH"));
    }
    expect(snapshot()).toEqual(original);
    expect(n.send(n.start)).toEqual(n.first);
    done(n.send(n.pay(2)));
    const originalReply = await a.reply;
    expect(await b.reply).toEqual(originalReply);
    const update = sample("RULES_UPDATE", "test", 4);
    done(n.send({ ...update, rules: { ...update.rules, default: { decision: "DECLINE", reason: "NONE" } } }));
    expect(n.send(later)).toEqual(originalReply);
    expect(n.send({ ...later, amount: 1 })).toEqual(error("PAYLOAD_MISMATCH"));
    expect(n.db.prepare("SELECT available FROM account_ledger WHERE account_id='A-1'").get()?.available).toBe("700");
  });

  it("recovers pending payloads and the original deadline from disk without redelivery", () => {
    const n = night();
    const event = n.pay(4);
    const submitted = waiting(n.send(event));
    const expires = n.alarm;
    n.advance(900);
    n.restart();
    const persisted = n.db.prepare("SELECT * FROM inbox").get();
    expect(persisted).toMatchObject({ seq: 4, expires_ms: expires, payload_hash: payloadHash(canonicalPayload(event)) });
    n.advance(599);
    expect(n.states().at(-1)?.[2]).toBe("pending");
    expect(n.alarm).toBe(submitted.wakeAt);
    n.advance(1);
    expect(n.states()).toEqual([[1,1,"processed"],[2,3,"abandoned"],[4,4,"processed"]]);
    const reply = done(n.send(event));
    expect(balance(reply)).toBe(850);
    n.restart();
    expect(n.send(event)).toEqual(reply);
    expect(n.send({ ...event, amount: 10 })).toEqual(error("PAYLOAD_MISMATCH"));
  });

  it("reattaches a duplicate after instance loss and drains on the missing event", async () => {
    const n = night();
    waiting(n.send(n.pay(3)));
    n.advance(100);
    n.restart();
    expect(n.send({ ...n.pay(3), memo: null })).toEqual(error("PAYLOAD_MISMATCH"));
    const retry = waiting(n.send(n.pay(3)));
    done(n.send(n.pay(2)));
    expect(balance(await retry.reply)).toBe(700);
    n.advance(1500);
    expect(n.send(n.pay(3))).toEqual(await retry.reply);
  });

  it("a state-dependent 400 releases its inbox slot without abandoning the preceding gap", async () => {
    const n = night();
    const invalidated = waiting(n.send({ ...n.pay(4), ts: n.pay(2).ts }));
    done(n.send(n.pay(2)));
    n.advance(1500);
    expect(await invalidated.reply).toEqual(error("INVALID_FIELD", 400));
    expect(n.states()).toEqual([[1,1,"processed"],[2,2,"processed"]]);
    done(n.send(n.pay(3)));
    expect(balance(done(n.send(n.pay(4))))).toBe(550);
  });

  it("replays a processed 422 after restart and closes the night in sequence", async () => {
    const n = night();
    const update = sample("RULES_UPDATE", "test", 3);
    update.rules = { ...update.rules, rules: [{ id: "x", priority: 1, enabled: true, text: "untranslatable" }] };
    const end = sample("SESSION_END", "test", 4);
    const ended = waiting(n.send(end));
    const failed = waiting(n.send(update));
    done(n.send(n.pay(2)));
    expect(await failed.reply).toEqual(error("COMPILATION_FAILED", 422));
    expect((await ended.reply).status).toBe(200);
    n.restart();
    expect(n.send(update)).toEqual(await failed.reply);
    expect(n.send(end)).toEqual(await ended.reply);
    expect(n.send(n.pay(5))).toEqual(error("INVALID_FIELD", 400));
  });

  it("reserves and resolves an INTERNAL hold once across duplicates and restart", async () => {
    const n = night();
    const update = sample("RULES_UPDATE", "test", 2);
    done(n.send({ ...update, rules: { ...update.rules, default: { decision: "HOLD", reason: "NONE" } } }));
    const tx = sample("TRANSFER", "test", 3);
    const verdict = { ...sample("ANALYST_VERDICT", "test", 4), ref_seq: 3, verdict: "LEGIT" };
    const resolve = waiting(n.send(verdict));
    const again = waiting(n.send(verdict));
    const held = done(n.send(tx));
    expect(JSON.parse(held.body).decision).toBe("HOLD");
    expect(await resolve.reply).toEqual(await again.reply);
    n.restart();
    expect(n.send(tx)).toEqual(held);
    expect(n.send(verdict)).toEqual(await resolve.reply);
    expect(n.db.prepare("SELECT available, reserved FROM account_ledger ORDER BY account_id").all())
      .toEqual([{ available: "850", reserved: "0" }, { available: "200", reserved: "0" }]);
    expect(n.db.prepare("SELECT count(*) AS n FROM holds").get()?.n).toBe(1);
    expect(n.states()).toHaveLength(4);
  });

  it("uses the remaining ingress budget and releases an unresolved timed-out request without posting", async () => {
    const n = night(20_000);
    const r = waiting(n.send(n.pay(3), undefined, n.now + 300));
    const retry = waiting(n.send(n.pay(3)));
    n.advance(299);
    expect(n.states().at(-1)?.[2]).toBe("pending");
    n.advance(1);
    expect(await r.reply).toEqual(error("GATEWAY_TIMEOUT", 504));
    expect(await retry.reply).toEqual(await r.reply);
    expect(n.states()).toEqual([[1,1,"processed"]]);
    expect(n.send(n.pay(2), undefined, n.now)).toEqual(error("GATEWAY_TIMEOUT", 504));
    done(n.send(n.pay(2)));
    expect(balance(done(n.send(n.pay(3))))).toBe(700);
    expect(decisionBudgetMs).toBeLessThan(requestBudgetMs);
  });

  it("uses the exact numeric value, nested object keys and array order in replay identity", async () => {
    const n = night();
    const event = { ...n.pay(3), extension: "literal" };
    const sendLiteral = (number: string) => {
      const raw = JSON.stringify(event).replace('"literal"', number);
      const decoded = decodeBody(raw);
      return n.send(decoded.input as EventEnvelope, decoded.payload);
    };
    const original = waiting(sendLiteral("9007199254740993"));
    const equivalent = waiting(sendLiteral("90071992547409930e-1"));
    expect(sendLiteral("9007199254740992")).toEqual(error("PAYLOAD_MISMATCH"));
    n.advance(1500);
    expect(await equivalent.reply).toEqual(await original.reply);
    n.restart();
    expect(sendLiteral("9007199254740993.00")).toEqual(await original.reply);
  });
});

it("recovers the inbox after a failed posting transaction and performs each leg exactly once on retry", async () => {
  const n = night();
  const event = sample("TRANSFER", "test", 3);
  const waiter = waiting(n.send(event));
  n.db.exec(`CREATE TRIGGER fault BEFORE UPDATE OF available ON account_ledger WHEN NEW.account_id = 'A-2'
    BEGIN SELECT RAISE(ABORT, 'injected failure'); END`);
  expect(() => n.advance(1500)).toThrow("injected failure");
  expect(n.states()).toEqual([[1,1,"processed"],[3,3,"pending"]]);
  expect(n.db.prepare("SELECT seq FROM feature_history").all()).toEqual([]);
  expect(n.db.prepare("SELECT available FROM account_ledger ORDER BY account_id").all())
    .toEqual([{ available: "1000" }, { available: "50" }]);
  n.db.exec("DROP TRIGGER fault");
  n.advance(1);
  expect(balance(await waiter.reply)).toBe(850);
  expect(n.send(event)).toEqual(await waiter.reply);
  expect(n.db.prepare("SELECT seq FROM feature_history").all()).toEqual([{ seq: 3 }]);
  expect(n.db.prepare("SELECT available FROM account_ledger ORDER BY account_id").all())
    .toEqual([{ available: "850" }, { available: "200" }]);
});

it("migrates an existing version-2 journal with a skipped interval and retains original response bytes", async () => {
  const n = night(0);
  const event = n.pay(5);
  const processed = await waiting(n.send(event)).reply;
  // Recreate the exact pre-inbox journal layout and version in this disposable database.
  restoreV4Layout(n.db);
  n.db.exec(`DROP TABLE feature_history; DROP VIEW sequence_status; DROP TABLE inbox; DROP TABLE abandoned;
    ALTER TABLE events DROP COLUMN payload_hash; UPDATE schema_version SET version=2;`);
  n.restart();
  expect(n.db.prepare("SELECT version FROM schema_version").get()?.version).toBe(5);
  expect(n.db.prepare("SELECT payload_hash FROM events WHERE seq=5").get()?.payload_hash)
    .toBe(payloadHash(canonicalPayload(event)));
  expect(n.states()).toEqual([[1,1,"processed"],[2,4,"abandoned"],[5,5,"processed"]]);
  expect(n.send(event)).toEqual(processed);
  expect(n.send(n.pay(4))).toEqual(error("STALE_SEQ"));
  expect(balance(done(n.send(n.pay(6))))).toBe(700);
});

it("discards overdue uncommitted money after a long outage, leaving a corrected retry possible", () => {
  const n = night();
  waiting(n.send(n.pay(3)));
  n.restart();
  n.advance(requestBudgetMs);
  expect(n.states()).toEqual([[1,1,"processed"]]);
  expect(n.db.prepare("SELECT available FROM account_ledger WHERE account_id='A-1'").get()?.available).toBe("1000");
  done(n.send(n.pay(2)));
  expect(balance(done(n.send(n.pay(3))))).toBe(700);
});

it("gives a redelivery its own budget when an expired waiter outlives its alarm", async () => {
  const n = night();
  const event = n.pay(3);
  const old = waiting(n.send(event, undefined, n.now + 200));
  n.advance(201, false);
  const retry = waiting(n.send(event));
  expect(await old.reply).toEqual(error("GATEWAY_TIMEOUT", 504));
  expect(retry.wakeAt).toBe(n.now + 1500);
  expect(balance(done(n.send(n.pay(2))))).toBe(850);
  expect(balance(await retry.reply)).toBe(700);
});
