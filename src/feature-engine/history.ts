import type { Feature, HistoryField, HistoryKey } from "../rule-compiler/features";
import type { FactValue } from "../rule-compiler/types";
import type { DomainEvent } from "../schemas/events";
import { encoded, exactInteger, minutesSince, scalarField } from "./values";

type Sql = Pick<SqlStorage, "exec">;
const keyColumns: Record<HistoryKey, string> = {
  account_id: "account_key", "customer.id": "customer_key", device_id: "device_key",
  card_id: "card_key", "counterparty.account_id": "payee_key",
};
const valueColumns: Record<HistoryField, string> = {
  agent_id: "agent_key", account_id: "account_key", "customer.id": "customer_key", device_id: "device_key",
  memo: "memo", method: "method", new_device_id: "new_device",
};
const filters = {
  failed: " AND success = 0", successful: " AND success = 1", big: " AND amount >= 10000",
  small: " AND amount <= 100", newPayee: " AND new_payee = 1",
};

interface LatestRow extends Record<string, SqlStorageValue> {
  occurred_ms: number;
  seq: number;
  value: string | null;
}

export function historyValue(sql: Sql, feature: Feature, event: DomainEvent, time: number): FactValue {
  const key = encoded(scalarField(event, feature.key));
  if (key === null) return null;
  const keyColumn = keyColumns[feature.key];
  const filter = feature.filter ? filters[feature.filter] : "";

  // One backward index seek per qualifying type, even for an unbounded
  // mixed-type history. A latest row with a null memo still wins.
  if (feature.measure === "since" || feature.measure === "latest") {
    const column = feature.field ? valueColumns[feature.field] : "NULL";
    let last: LatestRow | undefined;
    for (const type of feature.types) {
      const row = sql.exec<LatestRow>(`
        SELECT occurred_ms, seq, ${column} AS value FROM feature_history
        WHERE ${keyColumn} = ? AND type = ? AND occurred_ms <= ? AND seq < ? ${filter}
        ORDER BY occurred_ms DESC, seq DESC LIMIT 1
      `, key, type, time, event.seq).toArray()[0];
      if (row && (!last || row.seq > last.seq)) last = row;
    }
    if (!last) return null;
    if (feature.measure === "since") return minutesSince(time, last.occurred_ms);
    return last.value === null ? null : JSON.parse(last.value) as string;
  }

  // The current validated row has already been indexed in the same posting
  // transaction. Including it uses exactly the same key, filter and type tests.
  const placeholders = feature.types.map(() => "?").join(",");
  const upperSeq = feature.current ? "<=" : "<";
  const range = ` FROM feature_history WHERE ${keyColumn} = ? AND type IN (${placeholders})
    AND occurred_ms BETWEEN ? AND ? AND seq ${upperSeq} ? ${filter}`;
  const bindings = [key, ...feature.types, time - feature.minutes! * 60_000, time, event.seq];
  if (feature.measure === "sum") {
    // 1024 distinct safe-integer amounts fit in a signed SQLite INTEGER.
    // Text subtotals preserve every bit across the SQLite/JS number boundary.
    const groups = sql.exec<{ subtotal: string }>(
      "SELECT CAST(SUM(amount) AS TEXT) AS subtotal" + range + " AND amount IS NOT NULL GROUP BY (seq >> 10)", ...bindings,
    );
    let total = 0n;
    for (const group of groups) total += BigInt(group.subtotal);
    return exactInteger(total);
  }
  let aggregate = "COUNT(*)";
  if (feature.measure === "distinct") aggregate = `COUNT(DISTINCT ${valueColumns[feature.field!]})`;
  if (feature.measure === "max") aggregate = "MAX(amount)";
  return sql.exec<{ value: number | null }>("SELECT " + aggregate + " AS value" + range, ...bindings).one().value;
}

export function minutesSinceBeneficiary(sql: Sql, event: Extract<DomainEvent, { type: "TRANSFER" }>, time: number) {
  const last = sql.exec<{ occurred_ms: number }>(`
    SELECT occurred_ms FROM feature_history
    WHERE customer_key = ? AND beneficiary_key = ? AND occurred_ms <= ? AND seq < ?
    ORDER BY occurred_ms DESC, seq DESC LIMIT 1
  `, encoded(event.customer.id), encoded(event.counterparty.account_id), time, event.seq).toArray()[0];
  return last ? minutesSince(time, last.occurred_ms) : null;
}
