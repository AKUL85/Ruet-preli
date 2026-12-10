import { z } from "zod";
import { customerId, ruleset, sessionConfig, storageName } from "./session";
import type { EventEnvelope, EventType } from "../types/events";
import { fieldError } from "../validation/event";

const customer = z.object({
  id: customerId,
  segment: z.enum(["STUDENT", "SALARIED", "BUSINESS", "ELDERLY", "EXPAT_FAMILY", "GENERAL"]),
  age_band: z.enum(["18-25", "26-35", "36-45", "46-59", "60+"]),
  account_age_days: z.int().nonnegative(),
  last_active_days: z.int().nonnegative(),
  avg_monthly_out: z.int().nonnegative(),
  home_geo: z.string(),
});
const string = z.string();
const party = z.object({ account_id: string, bank: string, name: string });
const money = { customer, account_id: storageName, amount: z.int().positive() };
const memo = string.nullish();

function variant<T extends EventType, S extends z.ZodRawShape>(type: T, fields: S) {
  return z.object({ ...fields, type: z.literal(type) });
}

// Zod strips extension fields from domain data. The original envelope is
// retained separately for structural duplicate comparison.
const variants = z.discriminatedUnion("type", [
  variant("ANALYST_VERDICT", { ref_seq: z.int().positive(), verdict: z.enum(["FRAUD", "LEGIT"]) }),
  variant("BENEFICIARY_ADD", { customer, beneficiary: party }),
  variant("BILL_PAY", { ...money, biller_category: string }),
  variant("CARD_TXN", { ...money, card_id: string, entry_mode: z.enum(["ONLINE", "POS"]),
    merchant: z.object({ id: string, category: string, country: string }) }),
  variant("DEVICE_CHANGE", { customer, old_device_id: string, new_device_id: string }),
  variant("LOGIN", { customer, device_id: string, geo: string, success: z.boolean() }),
  variant("MFS_CASHOUT", { ...money, agent_id: string, geo: string, memo }),
  variant("PASSWORD_RESET", { customer, device_id: string, method: string }),
  variant("REMITTANCE_IN", { ...money, source_country: string }),
  variant("RULES_UPDATE", { rules: ruleset }),
  variant("SALARY_CREDIT", { ...money, source: string }),
  variant("SESSION_END", {}),
  variant("SESSION_START", { config: sessionConfig }),
  variant("SIM_SWAP", { customer }),
  variant("TRANSFER", { ...money, rail: z.enum(["NPSB", "BEFTN", "RTGS", "INTERNAL"]),
    device_id: string, geo: string, counterparty: party.extend({ first_seen: z.iso.date().nullable() }), memo })
    .refine((event) => event.rail === "INTERNAL" ? event.counterparty.account_id.isWellFormed() : /^[AX]-.+$/u.test(event.counterparty.account_id),
      { path: ["counterparty", "account_id"] }),
]);

export type DomainEvent = z.infer<typeof variants> & Pick<EventEnvelope, "session_id" | "seq" | "ts" | "received_at">;
export type MoneyEvent = Extract<DomainEvent, { amount: number }>;

export function validateFields(input: EventEnvelope): { event: DomainEvent } | { error: string } {
  const parsed = variants.safeParse(input);
  if (!parsed.success) return { error: fieldError(input, parsed.error) };
  const { session_id, seq, ts, received_at } = input;
  return { event: { ...parsed.data, session_id, seq, ts, received_at } };
}
