import { migrateLedger } from "../ledger/migration";
import { createFeatureHistory, indexEvent } from "./feature-history";
import { validateFields } from "../schemas/events";
import type { EventEnvelope } from "../types/events";
import { canonicalPayload } from "../sessions/payload";
import { payloadHash } from "../sequencing/digest";
import { decodeBody } from "../validation/wire-json";

// Schema versions describe the contents of one object's database. Wrangler's
// class export separately provisions the SQLite namespace.
export function migrate(storage: DurableObjectStorage): void {
  storage.transactionSync(() => {
    const sql = storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)");
    const current = sql.exec<{ version: number }>("SELECT version FROM schema_version").toArray();
    if (current.length) {
      if (current.length !== 1 || ![1, 2, 3, 4, 5].includes(current[0]?.version ?? 0)) {
        throw new Error("Unsupported session database version");
      }
      if (current[0]?.version === 5) return;
    } else {
      sql.exec(`
      CREATE TABLE session (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        session_id TEXT NOT NULL,
        next_seq INTEGER NOT NULL CHECK (next_seq >= 2),
        config_json TEXT NOT NULL
      );
      CREATE TABLE events (
        seq INTEGER PRIMARY KEY,
        type TEXT NOT NULL,
        ts TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        http_status INTEGER NOT NULL,
        response_json TEXT NOT NULL
      );
      CREATE TABLE rulesets (
        installed_seq INTEGER PRIMARY KEY REFERENCES events(seq),
        active_json TEXT NOT NULL
      );
      CREATE TABLE accounts (
        account_id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL UNIQUE,
        available INTEGER NOT NULL CHECK (available BETWEEN -9007199254740991 AND 9007199254740991),
        reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND 9007199254740991),
        frozen_at_seq INTEGER REFERENCES events(seq)
      ) STRICT;
      CREATE TABLE holds (
        event_seq INTEGER PRIMARY KEY REFERENCES events(seq),
        source_id TEXT NOT NULL REFERENCES accounts(account_id),
        internal_destination TEXT REFERENCES accounts(account_id),
        amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 9007199254740991),
        resolution TEXT CHECK (resolution IN ('FRAUD', 'LEGIT')),
        resolved_seq INTEGER REFERENCES events(seq),
        CHECK ((resolution IS NULL) = (resolved_seq IS NULL))
      ) STRICT;
      INSERT INTO schema_version VALUES (1);
      `);
    }
    if (!current.length || current[0]?.version === 1) sql.exec(`
      ALTER TABLE accounts ADD COLUMN profile_json TEXT;
      CREATE TABLE fraud_payees (account_id TEXT PRIMARY KEY);
      UPDATE schema_version SET version = 2;
    `);
    if ((current[0]?.version ?? 0) < 3) migrateSequenceJournal(sql);
    if ((current[0]?.version ?? 0) < 4) migrateFeatureHistory(sql);
    migrateLedger(sql);
  });
}

function migrateFeatureHistory(sql: SqlStorage) {
  createFeatureHistory(sql);
  // Rebuild derived payee evidence from the same journal, using exact JSON
  // string keys and the sequence at which each payee was first confirmed.
  sql.exec(`DROP TABLE fraud_payees;
    CREATE TABLE fraud_payees (
      payee_key TEXT PRIMARY KEY,
      confirmed_at_seq INTEGER NOT NULL REFERENCES events(seq)
    ) STRICT;`);
  let last = 0;
  for (;;) {
    const rows = sql.exec<{ seq: number; payload_json: string }>(
      `SELECT seq, payload_json FROM events
       WHERE seq > ? AND type NOT IN ('SESSION_START','SESSION_END','RULES_UPDATE')
       ORDER BY seq LIMIT 64`, last,
    ).toArray();
    if (!rows.length) break;
    for (const row of rows) {
      const parsed = validateFields(JSON.parse(row.payload_json) as EventEnvelope);
      if ("error" in parsed) throw new Error("Invalid committed event during feature history migration");
      indexEvent(sql, parsed.event);
      last = row.seq;
    }
  }
  sql.exec("UPDATE schema_version SET version = 4");
}

function migrateSequenceJournal(sql: SqlStorage) {
  sql.exec(`
    ALTER TABLE events ADD COLUMN payload_hash TEXT NOT NULL DEFAULT '';
    CREATE TABLE inbox (
      seq INTEGER PRIMARY KEY,
      payload_json TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      admitted_ms INTEGER NOT NULL,
      expires_ms INTEGER NOT NULL,
      reply_by_ms INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX inbox_expiry ON inbox(expires_ms);
    CREATE INDEX inbox_reply_by ON inbox(reply_by_ms);
    CREATE TABLE abandoned (
      first_seq INTEGER PRIMARY KEY,
      last_seq INTEGER NOT NULL CHECK(last_seq >= first_seq)
    ) STRICT;
    INSERT INTO abandoned
      SELECT prev + 1, seq - 1 FROM (
        SELECT seq, lag(seq, 1, 0) OVER (ORDER BY seq) AS prev FROM events
      ) WHERE seq > prev + 1;
    CREATE VIEW sequence_status AS
      SELECT seq AS first_seq, seq AS last_seq, 'processed' AS status FROM events
      UNION ALL SELECT seq, seq, 'pending' FROM inbox
      UNION ALL SELECT first_seq, last_seq, 'abandoned' FROM abandoned;
    UPDATE schema_version SET version = 3;
  `);
  let last = 0;
  for (;;) {
    const batch = sql.exec<{ seq: number; payload_json: string }>(
      "SELECT seq, payload_json FROM events WHERE seq > ? ORDER BY seq LIMIT 64", last,
    ).toArray();
    if (!batch.length) break;
    for (const row of batch) {
      // Earlier schema versions already sorted ordinary payloads.
      const decoded = decodeBody(row.payload_json);
      const canonical = decoded.payload ?? canonicalPayload(decoded.input);
      sql.exec("UPDATE events SET payload_json = ?, payload_hash = ? WHERE seq = ?",
        canonical, payloadHash(canonical), row.seq);
      last = row.seq;
    }
  }
}
