import { expect, it } from "vitest";
import { compileRuleset } from "../../../src/rule-compiler/compiler";
import { parseRule } from "../../../src/rule-compiler/parser";
import { CompilationError, missingFact, type Condition } from "../../../src/rule-compiler/types";
import { matches } from "../../../src/rule-engine/evaluate";
import { historySubjects } from "../../fixtures/rules/keywords";

const outcome = "hold it as card testing and keep checking the rest";
const hold = { decision: "HOLD", reason: "CARD_TESTING", freeze: false };
const wrap = (clause: string) => "If " + clause + ", " + outcome + ".";

// Synthetic wording. Each expected keyword is transcribed independently of the production dictionary.
const pairs: [string, Condition][] = [
  ["this customer had at least 2 failed logins during the past 45 minutes", { fact: "f.failed_logins_45m", op: "gte", value: 2 }],
  ["there were at least 2 failed logins by this customer during the past 45 minutes", { fact: "f.failed_logins_45m", op: "gte", value: 2 }],
  ["the customer has failed to log in 2 or more times in the last 45 minutes", { fact: "f.failed_logins_45m", op: "gte", value: 2 }],
  ["this device had 2 or more failed logins in the last 30 minutes", { fact: "f.dev_fail_30m", op: "gte", value: 2 }],
  ["the count of prior failed logins by this customer during the last 30 minutes is more than 2", { fact: "f.failed_logins_30m", op: "gt", value: 2 }],
  ["the highest amount among previous card payments on this card in the past 30 minutes is 200 Taka or less", { fact: "f.card_max_30m", op: "lte", value: 200 }],
  ["the number of distinct sending accounts among prior transfers to this payee account in the last 60 minutes is less than 3", { fact: "f.payers_60m", op: "lt", value: 3 }],
  ["the count of distinct sending accounts among transfers to this payee account in the last 60 minutes, counting the current event if it qualifies is less than 3", { fact: "f.senders_to_cp_60m", op: "lt", value: 3 }],
  ["the memo of the most recent previous transfer from this account is missing or null", { fact: "f.last_memo", op: "is_missing", value: null }],
  ["this customer had at least 2 failed logins in the last 17 minutes", { fact: missingFact, op: "gte", value: 2 }],
  ["the count of prior failed logins in the last 30 minutes on this device is 2", { fact: "f.dev_fail_30m", op: "eq", value: 2 }],
  ["the count of distinct sending accounts among transfers in the past 60 minutes to this payee account, counting the current event if it qualifies is at least 4", { fact: "f.senders_to_cp_60m", op: "gte", value: 4 }],
  ['the country of this merchant is not equal to "BD"', { fact: "event.merchant.country", op: "neq", value: "BD" }],
  ['the name of the payee equals " A, B "', { fact: "event.counterparty.name", op: "eq", value: " A, B " }],
  ['the name of the saved payee equals " A, B "', { fact: "event.beneficiary.name", op: "eq", value: " A, B " }],
  ["the segment of this customer is elderly", { fact: "event.customer.segment", op: "eq", value: "ELDERLY" }],
  ['the memo equals "during the last 45 minutes, do this when নগদ"', { fact: "event.memo", op: "eq", value: "during the last 45 minutes, do this when নগদ" }],
];

it.each(pairs)("preserves the precise meaning of %s", (words, expected) => {
  expect(parseRule("r", wrap(words))).toEqual({ id: "r", when: expected, then: hold, stop: false });
});

const windowed = historySubjects.filter(([, subject]) => subject.includes(" minutes before this one"));
it.each(windowed)("preserves the fact, threshold and outcome in different sentence frames for f.%s", (name, subject) => {
  const words = subject.replace(/^number of /, "count of ").replace(/^largest amount among /, "highest amount among ")
    .replace(/^sum of amounts among /, "total amount of ").replace("earlier ", "previous ")
    .replace("of the same ", "for this ").replace(/in the (\d+) minutes before this one/, "during the past $1 minutes")
    .replace("including this event if it qualifies", "counting the current event if it qualifies");
  for (const text of [
    wrap("the " + words + " is at least 2"),
    "Hold it as card testing, when the " + words + " is 2 or more. Then keep checking the rest.",
    "Hold it as card testing and keep checking the rest. Do this when the " + words + " is at least 2.",
  ]) {
    const rule = parseRule("r", text);
    expect(rule, text).toEqual({ id: "r", when: { fact: "f." + name, op: "gte", value: 2 }, then: hold, stop: false });
    for (const [actual, expected] of [[null, false], [1, false], [2, true], [3, true]] as const) {
      expect(matches(rule.when, () => actual), text).toBe(expected);
    }
  }
});

it("keeps nested scope, outcome, freeze, stop and enabled dependencies across a rewrite", () => {
  const rules = { version: "v", default: { decision: "APPROVE", reason: "NONE" } } as const;
  const texts = [
    "If both the number of earlier failed logins of the same customer in the 30 minutes before this event is at least 2 and either the amount is more than 100 or the memo is missing or null, decline it as an account takeover, freeze the account, and don't check any further rules.",
    "Decline it as an account takeover and freeze the account, and don't check any further rules. Apply this rule when both this customer had 2 or more failed logins during the past 30 minutes and either the amount is more than 100 or the memo is missing or null.",
  ];
  const programs = texts.map(text => compileRuleset({ ...rules, rules: [{ id: "risk", priority: 1, enabled: true, text }] }));
  expect(programs[1]).toEqual(programs[0]);
  expect(programs[1]?.requiredFacts).toEqual(["f.failed_logins_30m"]);
});

it.each([
  "this customer had about 2 failed logins during the last 45 minutes",
  "this customer had at least 2 failed logins or successful logins during the last 45 minutes",
  "the highest amount among previous card payments on this card excluding purchases of 100 Taka in the past 30 minutes is at least 2",
  "the count of prior failed logins by this customer or another customer in the last 30 minutes is at least 2",
  "the number of distinct sending accounts among prior transfers from this payee account in the last 60 minutes is at least 2",
])("does not discard an unmatched operator, filter, key or direction in %s", words => {
  expect(() => parseRule("r", wrap(words))).toThrow(CompilationError);
});
