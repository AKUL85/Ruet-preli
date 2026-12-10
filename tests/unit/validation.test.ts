import { describe, expect, it } from "vitest";
import { validateEnvelope } from "../../src/validation/event";
import { validateFields } from "../../src/schemas/events";
import { sessionFieldError } from "../../src/validation/session";
import { canonicalPayload } from "../../src/sessions/payload";
import { eventTypes } from "../../src/types/events";
import { customer, inputs, sample } from "../fixtures/events";

function validate(value: unknown) {
  const result = validateEnvelope(value);
  return "error" in result ? result : validateFields(result.event);
}

function paths(input: object, prefix: string[] = []): string[][] {
  return Object.entries(input).flatMap(([key, value]: [string, unknown]) => {
    const path = [...prefix, key];
    return [path, ...(value !== null && typeof value === "object" ? paths(value, path) : [])];
  });
}

function mutate(input: object, path: string[], replacement: unknown) {
  const copy = structuredClone(input);
  let parent = copy;
  for (const key of path.slice(0, -1)) parent = Reflect.get(parent, key);
  const key = path.at(-1)!;
  if (replacement === undefined) Reflect.deleteProperty(parent, key);
  else Reflect.set(parent, key, replacement);
  return copy;
}

for (const type of eventTypes) {
  describe(type, () => {
    const original = sample(type);
    it("admits a complete payload and ignores unrelated fields", () => {
      expect(validate({ ...original, extension: true })).toEqual({ event: original });
    });
    for (const path of paths(original)) {
      const key = path.at(-1)!;
      const name = path.join(".");
      // Array entries can be removed by shortening the array. A null or
      // primitive entry still violates its object schema.
      if (!/^\d+$/.test(key) && key !== "memo") {
        it("requires " + name, () => {
          expect(validate(mutate(original, path, undefined))).toEqual({ error: "MISSING_FIELD" });
        });
      }
      if (key !== "memo" && key !== "first_seen") {
        it("rejects null " + name, () => {
          expect(validate(mutate(original, path, null))).toEqual({ error: "MISSING_FIELD" });
        });
      }
      it("rejects wrong type for " + name, () => {
        expect(validate(mutate(original, path, key === "success" || key === "enabled" ? 1 : false)))
          .toEqual({ error: "INVALID_FIELD" });
      });
    }
  });
}

it.each([0, -1, 1.5, 2 ** 53, "100", true])("rejects invalid amount %s", (amount) => {
  expect(validate({ ...sample("TRANSFER"), amount })).toEqual({ error: "INVALID_FIELD" });
});
it.each(["2026-02-29", "2026-04-31", "2026-00-01", "2026-2-01", "not a date"])(
  "rejects impossible first_seen %s", (date) => {
    expect(validate(mutate(sample("TRANSFER"), ["counterparty", "first_seen"], date)))
      .toEqual({ error: "INVALID_FIELD" });
  },
);
it.each(["MFS_CASHOUT", "TRANSFER"] as const)("accepts absent/null/empty memo for %s", (type) => {
  for (const memo of [undefined, null, "", "একটি memo"]) {
    expect(validate(mutate(sample(type), ["memo"], memo))).toHaveProperty("event");
  }
});
it("requires first_seen but accepts explicit null", () => {
  const path = ["counterparty", "first_seen"];
  expect(validate(mutate(sample("TRANSFER"), path, null))).toHaveProperty("event");
  expect(validate(mutate(sample("TRANSFER"), path, undefined))).toEqual({ error: "MISSING_FIELD" });
});
it.each([
  ["TRANSFER", "rail"], ["TRANSFER", "customer.segment"], ["TRANSFER", "customer.age_band"],
  ["CARD_TXN", "entry_mode"], ["ANALYST_VERDICT", "verdict"],
  ["RULES_UPDATE", "rules.default.decision"], ["RULES_UPDATE", "rules.default.reason"],
] as const)("rejects unlisted %s %s", (type, key) => {
  expect(validate(mutate(sample(type), key.split("."), "other"))).toEqual({ error: "INVALID_FIELD" });
});
it("rejects duplicate account and customer mappings independently", () => {
  for (const key of ["account_id", "customer_id"] as const) {
    const first = inputs.SESSION_START.config.accounts[0]!;
    const path = ["config", "accounts", "1", key];
    expect(validate(mutate(sample("SESSION_START"), path, first[key]))).toEqual({ error: "INVALID_FIELD" });
  }
});
it("rejects duplicate rule IDs", () => {
  const first = inputs.RULES_UPDATE.rules.rules[0];
  expect(validate(mutate(sample("RULES_UPDATE"), ["rules", "rules"], [first, first])))
    .toEqual({ error: "INVALID_FIELD" });
});
it("distinguishes account membership, ownership, and immutable profile", () => {
  const owners: Record<string, string> = { "A-1": "C-1", "A-2": "C-2" };
  const directory = {
    owner: (id: string) => owners[id],
    profile: (id: string) => id === "C-1" ? { profile_json: canonicalPayload(customer) } : undefined,
  };
  function contextual(input: object) {
    const result = validate(input);
    if ("error" in result) throw new Error("Broken test fixture");
    return sessionFieldError(result.event, directory);
  }
  const pay = sample("TRANSFER");
  expect(contextual(pay)).toBeUndefined();
  expect(contextual({ ...pay, account_id: "A-missing" })).toBe("UNKNOWN_ACCOUNT");
  expect(contextual(mutate(pay, ["counterparty","account_id"], "A-missing"))).toBe("UNKNOWN_ACCOUNT");
  expect(contextual(mutate(pay, ["customer","id"], "C-2"))).toBe("INVALID_FIELD");
  expect(contextual(mutate(pay, ["customer","home_geo"], "Other"))).toBe("INVALID_FIELD");
  expect(contextual(mutate(pay, ["counterparty","account_id"], "A-1"))).toBe("INVALID_FIELD");
  expect(contextual(mutate(sample("LOGIN"), ["customer","id"], "C-missing"))).toBe("INVALID_FIELD");
  expect(contextual({ ...pay, rail: "NPSB", counterparty: { ...pay.counterparty, account_id: "X-other" } })).toBeUndefined();
});
