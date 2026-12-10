import type { MoneyEvent } from "../schemas/events";
import type { SessionConfig } from "../schemas/session";
import type { Decision } from "../rule-compiler/types";
import { openLedger, postPayment, postResolution, type OpenHold } from "./ledger";

// Run once inside the schema migration transaction. Older versions persisted
// actual decisions and hold resolutions, which are sufficient to recover each leg.
export function migrateLedger(sql: SqlStorage): void {
  sql.exec(`
    CREATE TABLE account_ledger (
      account_id TEXT PRIMARY KEY REFERENCES accounts(account_id),
      opening INTEGER NOT NULL,
      available TEXT NOT NULL,
      reserved TEXT NOT NULL DEFAULT '0',
      credits TEXT NOT NULL DEFAULT '0',
      approved_debits TEXT NOT NULL DEFAULT '0',
      captured TEXT NOT NULL DEFAULT '0',
      released TEXT NOT NULL DEFAULT '0'
    ) STRICT;
    CREATE TABLE ledger_entries (
      event_seq INTEGER NOT NULL REFERENCES events(seq),
      account_id TEXT NOT NULL REFERENCES account_ledger(account_id),
      kind TEXT NOT NULL CHECK(kind IN ('CREDIT','DEBIT','RESERVE','CAPTURE','RELEASE')),
      amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
      hold_seq INTEGER REFERENCES holds(event_seq),
      CHECK(kind = 'CREDIT' OR (kind = 'DEBIT' AND hold_seq IS NULL)
        OR (kind IN ('RESERVE','CAPTURE','RELEASE') AND hold_seq IS NOT NULL)),
      CHECK(kind != 'RESERVE' OR hold_seq = event_seq),
      PRIMARY KEY(event_seq, account_id, kind)
    ) STRICT;
    CREATE INDEX ledger_by_account ON ledger_entries(account_id, event_seq);
    ALTER TABLE holds ADD COLUMN dhaka_hour TEXT NOT NULL DEFAULT '';
    ALTER TABLE holds ADD COLUMN counterparty_key TEXT;
    ALTER TABLE holds ADD COLUMN state TEXT GENERATED ALWAYS AS
      (CASE resolution WHEN 'LEGIT' THEN 'CAPTURED' WHEN 'FRAUD' THEN 'RELEASED' ELSE 'OPEN' END) VIRTUAL;
    CREATE UNIQUE INDEX holds_by_resolution ON holds(resolved_seq) WHERE resolved_seq IS NOT NULL;
    CREATE TABLE hold_hours (dhaka_hour TEXT PRIMARY KEY, used INTEGER NOT NULL CHECK(used > 0)) STRICT;
    UPDATE holds SET dhaka_hour = (SELECT substr(ts,1,13) FROM events WHERE seq = event_seq),
      counterparty_key = (SELECT payee_key FROM feature_history WHERE seq = event_seq);
    INSERT INTO hold_hours SELECT dhaka_hour, count(*) FROM holds GROUP BY dhaka_hour;
  `);
  const session = sql.exec<{config_json: string}>("SELECT config_json FROM session").toArray()[0];
  if (session) {
    const config: SessionConfig = JSON.parse(session.config_json);
    for (const account of config.accounts) openLedger(sql, account.account_id, account.balance);
  }

  let last = 0;
  for (;;) {
    const batch = sql.exec<{seq: number; type: string; payload_json: string; decision: Decision | "ACK"}>(`
      SELECT seq, type, payload_json, json_extract(response_json,'$.decision') AS decision FROM events
      WHERE seq > ? AND type IN ('TRANSFER','CARD_TXN','BILL_PAY','MFS_CASHOUT','SALARY_CREDIT','REMITTANCE_IN','ANALYST_VERDICT')
      ORDER BY seq LIMIT 64`, last).toArray();
    if (!batch.length) break;
    for (const row of batch) {
      if (row.type === "ANALYST_VERDICT") {
        const hold = sql.exec<OpenHold & {resolution: "FRAUD" | "LEGIT"}>(
          "SELECT event_seq,amount,source_id,internal_destination,resolution FROM holds WHERE resolved_seq=?", row.seq,
        ).toArray()[0];
        if (hold) postResolution(sql, row.seq, hold, hold.resolution);
      } else if (row.decision === "HOLD" || row.decision === "APPROVE") {
        postPayment(sql, JSON.parse(row.payload_json) as MoneyEvent, row.decision);
      } else if (row.decision !== "DECLINE") {
        throw Error("Missing money decision in session journal");
      }
      last = row.seq;
    }
  }
  const discrepancy = sql.exec(`SELECT 1 FROM accounts a LEFT JOIN account_ledger l USING(account_id)
    WHERE CAST(a.available AS TEXT) IS NOT l.available OR CAST(a.reserved AS TEXT) IS NOT l.reserved LIMIT 1`).toArray();
  if (discrepancy.length) throw Error("Reconstructed ledger disagrees with committed account balances");
  sql.exec(`ALTER TABLE accounts DROP COLUMN available;
    ALTER TABLE accounts DROP COLUMN reserved;
    UPDATE schema_version SET version=5;`);
}
