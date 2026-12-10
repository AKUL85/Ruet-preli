import { expect, it } from "vitest";
import { fields } from "../../fixtures/rules/keywords";
import { sample } from "../../fixtures/events";
import { eventTypes } from "../../../src/types/events";
import { validateFields } from "../../../src/schemas/events";
import { factReader } from "../../../src/rule-engine/facts";

const events = eventTypes.map(type => {
  const data = validateFields(sample(type));
  if ("error" in data) throw Error(data.error);
  return data.event;
});
const noQueries = { exec(): never { throw Error("Unexpected history read for an event field"); } };
it.each(fields.filter(([key]) => key.startsWith("event.")))("reads %s only on events which supply it", key => {
  let present = 0;
  for (const event of events) {
    let value: unknown = event;
    for (const part of key.split(".").slice(1)) value = value && typeof value === "object" ? Reflect.get(value,part) : undefined;
    if (value != null) present++;
    expect(factReader(noQueries,event,100)(key)).toBe(value ?? null);
  }
  expect(present).toBeGreaterThan(0);
});
it("keeps out-of-scope built-ins missing", () => {
  const credit = events.find(event => event.type === "SALARY_CREDIT")!;
  for (const [key] of fields.filter(([key]) => !key.startsWith("event."))) {
    expect(factReader(noQueries,credit,500)(key)).toBeNull();
  }
});
