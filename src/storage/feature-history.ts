import type { DomainEvent } from "../schemas/events";
import { encoded } from "../feature-engine/values";

// Derived only from a validated event. Unknown wire fields never enter an
// index, even when their names are valid on another event type.
export function indexEvent(sql: SqlStorage, event: DomainEvent): void {
  if (event.type === "ANALYST_VERDICT" && event.verdict === "FRAUD") {
    sql.exec(`INSERT OR IGNORE INTO fraud_payees (payee_key, confirmed_at_seq)
      SELECT payee_key, ? FROM feature_history WHERE seq = ? AND seq < ? AND type = 'TRANSFER'`,
      event.seq, event.ref_seq, event.seq);
  }
  if (!("customer" in event)) return;
  sql.exec(`
    INSERT INTO feature_history (
      seq, type, occurred_ms, customer_key, account_key, device_key, card_key, payee_key,
      beneficiary_key, amount, agent_key, memo, method, new_device, success, new_payee
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, event.seq, event.type, Date.parse(event.ts), encoded(event.customer.id),
    "account_id" in event ? encoded(event.account_id) : null,
    "device_id" in event ? encoded(event.device_id) : null,
    "card_id" in event ? encoded(event.card_id) : null,
    event.type === "TRANSFER" ? encoded(event.counterparty.account_id) : null,
    event.type === "BENEFICIARY_ADD" ? encoded(event.beneficiary.account_id) : null,
    "amount" in event ? event.amount : null,
    event.type === "MFS_CASHOUT" ? encoded(event.agent_id) : null,
    "memo" in event ? encoded(event.memo) : null,
    event.type === "PASSWORD_RESET" ? encoded(event.method) : null,
    event.type === "DEVICE_CHANGE" ? encoded(event.new_device_id) : null,
    event.type === "LOGIN" ? Number(event.success) : null,
    event.type === "TRANSFER" ? Number(event.counterparty.first_seen === null) : null);
}

export function createFeatureHistory(sql: SqlStorage): void {
  sql.exec(`
    CREATE TABLE feature_history (
      seq INTEGER PRIMARY KEY REFERENCES events(seq),
      type TEXT NOT NULL,
      occurred_ms INTEGER NOT NULL,
      customer_key TEXT NOT NULL,
      account_key TEXT, device_key TEXT, card_key TEXT, payee_key TEXT, beneficiary_key TEXT,
      amount INTEGER CHECK(amount BETWEEN 1 AND 9007199254740991),
      agent_key TEXT, memo TEXT, method TEXT, new_device TEXT,
      success INTEGER CHECK(success IN (0,1)), new_payee INTEGER CHECK(new_payee IN (0,1))
    ) STRICT;
    CREATE INDEX history_customer ON feature_history(customer_key, type, occurred_ms, seq);
    CREATE INDEX history_account ON feature_history(account_key, type, occurred_ms, seq) WHERE account_key IS NOT NULL;
    CREATE INDEX history_device ON feature_history(device_key, type, occurred_ms, seq) WHERE device_key IS NOT NULL;
    CREATE INDEX history_card ON feature_history(card_key, type, occurred_ms, seq) WHERE card_key IS NOT NULL;
    CREATE INDEX history_payee ON feature_history(payee_key, type, occurred_ms, seq) WHERE payee_key IS NOT NULL;
    CREATE INDEX history_login ON feature_history(customer_key, type, success, occurred_ms, seq) WHERE success IS NOT NULL;
    CREATE INDEX history_beneficiary ON feature_history(customer_key, beneficiary_key, occurred_ms, seq)
      WHERE beneficiary_key IS NOT NULL;
  `);
}
