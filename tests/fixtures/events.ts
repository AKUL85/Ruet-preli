import type { EventType } from "../../src/types/events";

export const customer = {
  id: "C-1", segment: "GENERAL", age_band: "60+", home_geo: "Dhaka",
  account_age_days: 100, last_active_days: 0, avg_monthly_out: 0,
};
const party = { account_id: "A-2", bank: "Byte City", name: "Merchant" };
const money = { customer, amount: 150, account_id: "A-1" };
export const rules = { version: "R1", default: { decision: "APPROVE", reason: "NONE" },
  rules: [{ id: "r1", text: "Disabled rule", enabled: false, priority: 1 }] };

export const inputs = {
  ANALYST_VERDICT: { ref_seq: 2, verdict: "FRAUD" },
  BENEFICIARY_ADD: { customer, beneficiary: party },
  BILL_PAY: { ...money, biller_category: "ELECTRICITY" },
  CARD_TXN: { ...money, card_id: "card", merchant: { id: "m", category: "GROCERY", country: "BD" }, entry_mode: "POS" },
  DEVICE_CHANGE: { customer, new_device_id: "D-2", old_device_id: "D-1" },
  LOGIN: { customer, device_id: "D-1", geo: "Dhaka", success: true },
  MFS_CASHOUT: { ...money, agent_id: "agent", geo: "Dhaka", memo: "৳" },
  PASSWORD_RESET: { customer, device_id: "D-1", method: "a custom open string" },
  REMITTANCE_IN: { ...money, source_country: "MY" },
  RULES_UPDATE: { rules },
  SALARY_CREDIT: { ...money, source: "Employer" },
  SESSION_END: {},
  SESSION_START: { config: {
    night_start: "2026-12-10T23:00:00+06:00", night_end: "2026-12-11T04:00:00+06:00",
    hold_capacity_per_hour: 5, gap_timeout_ms: 200,
    accounts: [
      { account_id: "A-1", customer_id: "C-1", balance: 1000 },
      { account_id: "A-2", customer_id: "C-2", balance: 50 },
    ], rules,
  } },
  SIM_SWAP: { customer },
  TRANSFER: { ...money, rail: "INTERNAL", device_id: "D-1", geo: "Dhaka",
    counterparty: { ...party, first_seen: "2024-02-29" }, memo: "" },
} satisfies Record<EventType, object>;

export function sample<T extends EventType>(type: T, session_id = "sample", seq = type === "SESSION_START" ? 1 : 2) {
  const ts = "2026-12-10T23:00:" + String(seq).padStart(2, "0") + "+06:00";
  return { ...inputs[type], type, session_id, seq, ts, received_at: ts };
}
