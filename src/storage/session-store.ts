import type { EventEnvelope } from "../types/events";
import type { SessionConfig } from "../schemas/session";
import type { DomainEvent } from "../schemas/events";
import { canonicalPayload } from "../sessions/payload";
import { indexEvent } from "./feature-history";
import type { Program } from "../rule-compiler/types";
import { prepareRuleset, readProgram } from "../sessions/start";
import { postMoney, resolveVerdict } from "../banking/posting";
import { openLedger } from "../ledger/ledger";
import { sessionFieldError } from "../validation/session";
import { ackBody, errorReply, moneyReply, type StoredReply } from "../api/responses";

interface CachedEvent extends Record<string, SqlStorageValue> {
  payload_json: string;
  payload_hash: string;
  status: number;
  body: string;
}

export class SessionStore {
  // A negative cache only. Every writer invalidates it before inserting.
  // A fresh instance always checks SQLite, including recovery from an alarm.
  private inboxKnownEmpty = false;
  private activeRules: Program | undefined;
  private settings: { gap: number; capacity: number } | undefined;
  constructor(private readonly storage: DurableObjectStorage) {}

  session() {
    if (this.settings) {
      const row = this.storage.sql.exec<{ next_seq: number }>("SELECT next_seq FROM session").one();
      return { ...this.settings, next_seq: row.next_seq };
    }
    const row = this.storage.sql.exec<{ next_seq: number; gap: number; capacity: number }>(
      `SELECT next_seq, json_extract(config_json, '$.gap_timeout_ms') AS gap,
       json_extract(config_json, '$.hold_capacity_per_hour') AS capacity FROM session`,
    ).toArray()[0];
    if (row) this.settings = { gap: row.gap, capacity: row.capacity };
    return row;
  }

  private loadRules() {
    if (!this.activeRules) {
      const row = this.storage.sql.exec<{ active_json: string }>(
        "SELECT active_json FROM rulesets ORDER BY installed_seq DESC LIMIT 1",
      ).one();
      this.activeRules = readProgram(row.active_json);
    }
    return this.activeRules;
  }

  owner(account: string) {
    return this.storage.sql.exec<{ customer_id: string }>(
      "SELECT customer_id FROM accounts WHERE account_id = ?", account,
    ).toArray()[0]?.customer_id;
  }

  profile(customer: string) {
    return this.storage.sql.exec<{ profile_json: string | null }>(
      "SELECT profile_json FROM accounts WHERE customer_id = ?", customer,
    ).toArray()[0];
  }

  validate(event: DomainEvent) {
    const last = this.storage.sql.exec<{ type: string; ts: string }>(
      "SELECT type, ts FROM events ORDER BY seq DESC LIMIT 1",
    ).one();
    if (last.type === "SESSION_END" || event.ts <= last.ts) return "INVALID_FIELD";
    return sessionFieldError(event, this);
  }

  commit(event: DomainEvent, payload: string, hash: string, capacity: number, expected: number, checkpoint = () => {}, fromInbox = false): StoredReply {
    const error = this.validate(event);
    if (error) {
      if (fromInbox) this.removePending(event.seq);
      return errorReply(400, error);
    }
    return this.storage.transactionSync(() => {
      const sql = this.storage.sql;
      let reply: StoredReply = { status: 200, body: ackBody };
      // Establish the FK target for postings. Journal and effects become
      // visible together only after the final response has been recorded.
      sql.exec("INSERT INTO events(seq,type,ts,payload_json,http_status,response_json,payload_hash) VALUES (?, ?, ?, ?, ?, ?, ?)",
        event.seq, event.type, event.ts, payload, reply.status, reply.body, hash);
      indexEvent(sql, event);
      if ("customer" in event) {
        sql.exec("UPDATE accounts SET profile_json = ? WHERE customer_id = ? AND profile_json IS NULL",
          canonicalPayload(event.customer), event.customer.id);
      }
      if ("amount" in event) {
        reply = moneyReply(postMoney(sql, event, capacity, () => this.loadRules()));
      } else if (event.type === "RULES_UPDATE") {
        const compiled = prepareRuleset(event.rules);
        reply = compiled.reply;
        if (reply.status === 200) {
          this.activeRules = undefined; // A rollback also reloads the correct committed version.
          sql.exec("INSERT INTO rulesets VALUES (?, ?)", event.seq, JSON.stringify(compiled.activeRules));
        }
      } else if (event.type === "ANALYST_VERDICT") {
        resolveVerdict(sql, event);
      }
      sql.exec("UPDATE events SET http_status = ?, response_json = ? WHERE seq = ?", reply.status, reply.body, event.seq);
      if (fromInbox) this.removePending(event.seq);
      if (event.seq > expected) {
        sql.exec("INSERT INTO abandoned VALUES (?, ?)", expected, event.seq - 1);
      }
      sql.exec("UPDATE session SET next_seq = ? + 1", event.seq);
      checkpoint();
      return reply;
    });
  }

  findPending(seq: number) {
    if (this.inboxKnownEmpty) return undefined;
    return this.storage.sql.exec<{ payload_json: string; payload_hash: string; expires_ms: number; reply_by_ms: number }>(
      "SELECT payload_json, payload_hash, expires_ms, reply_by_ms FROM inbox WHERE seq = ?", seq,
    ).toArray()[0];
  }

  enqueue(seq: number, payload: string, hash: string, now: number, expires: number, replyBy: number) {
    this.inboxKnownEmpty = false;
    this.storage.sql.exec("INSERT INTO inbox VALUES (?, ?, ?, ?, ?, ?)", seq, payload, hash, now, expires, replyBy);
  }

  mayHavePending() {
    return !this.inboxKnownEmpty;
  }

  pendingAtCapacity(limit: number) {
    return !this.inboxKnownEmpty && this.storage.sql.exec(
      "SELECT 1 FROM inbox LIMIT 1 OFFSET ?", limit - 1,
    ).toArray().length !== 0;
  }

  expireRequests(now: number) {
    return this.storage.sql.exec<{ seq: number }>(
      "DELETE FROM inbox WHERE reply_by_ms <= ? RETURNING seq", now,
    ).toArray();
  }

  removePending(seq: number) {
    this.storage.sql.exec("DELETE FROM inbox WHERE seq = ?", seq);
  }

  firstPending() {
    if (this.inboxKnownEmpty) return undefined;
    const first = this.storage.sql.exec<{ seq: number; payload_json: string; payload_hash: string; reply_by_ms: number }>(
      "SELECT seq, payload_json, payload_hash, reply_by_ms FROM inbox ORDER BY seq LIMIT 1",
    ).toArray()[0];
    if (!first) this.inboxKnownEmpty = true;
    return first;
  }

  nextDeadline() {
    if (this.inboxKnownEmpty) return null;
    return this.storage.sql.exec<{ deadline: number | null }>(`
      SELECT min((SELECT min(expires_ms) FROM inbox), (SELECT min(reply_by_ms) FROM inbox)) AS deadline
    `).one().deadline;
  }

  findEvent(seq: number): CachedEvent | undefined {
    return this.storage.sql.exec<CachedEvent>(
      "SELECT payload_json, payload_hash, http_status AS status, response_json AS body FROM events WHERE seq = ?",
      seq,
    ).toArray()[0];
  }

  initialize(event: EventEnvelope, payload: string, hash: string, config: SessionConfig,
    activeRules: Program, reply: StoredReply, checkpoint = () => {}): void {
    this.storage.transactionSync(() => {
      const sql = this.storage.sql;
      sql.exec("INSERT INTO session VALUES (1, ?, 2, ?)", event.session_id, JSON.stringify(config));
      sql.exec("INSERT INTO events(seq,type,ts,payload_json,http_status,response_json,payload_hash) VALUES (?, ?, ?, ?, ?, ?, ?)",
        event.seq, event.type, event.ts, payload, reply.status, reply.body, hash);
      sql.exec("INSERT INTO rulesets VALUES (?, ?)", event.seq, JSON.stringify(activeRules));
      for (const account of config.accounts) {
        sql.exec("INSERT INTO accounts (account_id, customer_id) VALUES (?, ?)", account.account_id, account.customer_id);
        openLedger(sql, account.account_id, account.balance);
      }
      checkpoint();
    });
    this.settings = { gap: config.gap_timeout_ms, capacity: config.hold_capacity_per_hour };
    this.activeRules = activeRules;
  }
}
