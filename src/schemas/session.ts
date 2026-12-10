import { z } from "zod";

// The wire format has a fixed Dhaka offset. Round-trip the local calendar
// fields because Date.parse normalizes impossible dates such as February 30.
export const timestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+06:00$/)
  .refine((value) => {
    const local = value.slice(0, 19);
    const millis = Date.parse(local + "Z");
    return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 19) === local;
  });

// Names passed to the binding and keys stored as SQLite TEXT must round-trip
// through UTF-8 without replacing distinct UTF-16 sequences by the same key.
export const storageName = z.string().refine(value => value.isWellFormed());
export const customerId = storageName.regex(/^C-.+$/u);
const account = z.object({
  account_id: storageName.regex(/^A-.+$/u),
  customer_id: customerId,
  balance: z.int(),
});

export const ruleset = z.object({
  version: z.string(),
  default: z.object({
    decision: z.enum(["APPROVE", "HOLD", "DECLINE"]),
    reason: z.enum(["NONE", "ACCOUNT_TAKEOVER", "MULE_ACTIVITY",
      "SOCIAL_ENGINEERING_SCAM", "CARD_TESTING", "DORMANT_REACTIVATION"]),
  }),
  rules: z.array(z.object({
    id: z.string(), priority: z.int(), enabled: z.boolean(), text: z.string(),
  })).refine((rules) => new Set(rules.map((rule) => rule.id)).size === rules.length),
});

export const sessionConfig = z.object({
  night_start: timestamp,
  night_end: timestamp,
  hold_capacity_per_hour: z.int().nonnegative(),
  gap_timeout_ms: z.int().nonnegative(),
  accounts: z.array(account),
  rules: ruleset,
}).refine(({ night_start, night_end }) => night_start <= night_end)
  .refine(({ accounts }) => new Set(accounts.map((item) => item.account_id)).size === accounts.length)
  .refine(({ accounts }) => new Set(accounts.map((item) => item.customer_id)).size === accounts.length);

export type SessionConfig = z.infer<typeof sessionConfig>;
