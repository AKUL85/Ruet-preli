import { historyValue, minutesSinceBeneficiary } from "../feature-engine/history";
import { encoded, exactInteger, scalarField } from "../feature-engine/values";
import { features, type Feature } from "../rule-compiler/features";
import type { FactValue } from "../rule-compiler/types";
import { fieldNames } from "../rule-compiler/vocabulary";
import type { DomainEvent } from "../schemas/events";

const byKeyword = new Map<string, Feature>(features.map(feature => [feature.keyword, feature]));

export function factReader(sql: Pick<SqlStorage, "exec">, event: DomainEvent, balance: number | bigint) {
  const time = Date.parse(event.ts);
  return (keyword: string): FactValue => {
    if (keyword.startsWith("event.") && Object.hasOwn(fieldNames, keyword)) return scalarField(event, keyword.slice(6));
    if (!("amount" in event) || event.type === "SALARY_CREDIT" || event.type === "REMITTANCE_IN") return null;
    const feature = byKeyword.get(keyword);
    if (feature) return historyValue(sql, feature, event, time);
    switch (keyword) {
      case "account.balance": return balance;
      case "txn.hour": return Number(event.ts.slice(11, 13));
      case "txn.geo_is_home": return "geo" in event ? event.geo === event.customer.home_geo : null;
      case "txn.amount_pct_of_monthly_avg": return exactInteger(BigInt(event.amount) * 100n / BigInt(Math.max(1, event.customer.avg_monthly_out)));
    }
    if (event.type !== "TRANSFER") return null;
    const party = event.counterparty;
    switch (keyword) {
      case "counterparty.is_new": return party.first_seen === null;
      case "counterparty.first_seen_days": return party.first_seen === null ? null :
        (Date.parse(event.ts.slice(0, 10)) - Date.parse(party.first_seen)) / 86_400_000;
      case "counterparty.confirmed_fraud": return sql.exec(
        "SELECT 1 FROM fraud_payees WHERE payee_key = ? AND confirmed_at_seq < ?",
        encoded(party.account_id), event.seq).toArray().length > 0;
      case "counterparty.mins_since_beneficiary_add": return minutesSinceBeneficiary(sql, event, time);
      default: return null;
    }
  };
}
