import { describe, expect, it } from "vitest";
import { validateEnvelope } from "../../src/validation/event";
import { canonicalPayload } from "../../src/sessions/payload";

const time = "2028-02-29T01:00:00+06:00";
const event = { session_id: "local", type: "LOGIN", seq: 2, ts: time, received_at: time };

describe("event admission", () => {
  it("preserves extension fields and accepts a Dhaka leap day", () => {
    const extended = { ...event, extra: { words: "ঢাকা" } };
    expect(validateEnvelope(extended)).toEqual({ event: extended });
  });

  it.each([
    ["2027-02-29T01:00:00+06:00"], ["2026-13-01T01:00:00+06:00"],
    ["2028-02-29T24:00:00+06:00"], ["2028-02-29T01:00:00Z"],
    ["2028-02-29T01:00:00.001+06:00"],
  ])("rejects invalid wire time %s", (ts) => {
    expect(validateEnvelope({ ...event, ts })).toEqual({ error: "INVALID_FIELD" });
  });

  it.each([0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1, true])("rejects invalid seq %s", (seq) => {
    expect(validateEnvelope({ ...event, seq })).toEqual({ error: "INVALID_FIELD" });
  });

  it("rejects receipt before event time", () => {
    expect(validateEnvelope({ ...event, received_at: "2028-02-28T23:59:59+06:00" }))
      .toEqual({ error: "INVALID_FIELD" });
  });

  it("compares JSON structurally, preserving types, array order and extension fields", () => {
    const value = { b: { a: 1, b: true }, a: [1, "2"] };
    expect(canonicalPayload(value)).toBe(canonicalPayload({ a: [1, "2"], b: { b: true, a: 1 } }));
    expect(canonicalPayload(value)).not.toBe(canonicalPayload({ ...value, a: ["2", 1] }));
    expect(canonicalPayload(value)).not.toBe(canonicalPayload({ ...value, a: [1, 2] }));
    expect(canonicalPayload(value)).not.toBe(canonicalPayload({ ...value, extra: null }));
  });
});
