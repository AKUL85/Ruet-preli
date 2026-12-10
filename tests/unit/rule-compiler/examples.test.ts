import { expect, it } from "vitest";
import { first, replacement, review, takeover } from "../../fixtures/rules/section-1-7";
import { compileRuleset } from "../../../src/rule-compiler/compiler";
import { evaluate } from "../../../src/rule-engine/evaluate";
import type { FactValue } from "../../../src/rule-compiler/types";

it.each([[first, [takeover]], [replacement, [takeover, review]]] as const)(
  "compiles the original §1.7 words for $version", (input, expected) => {
    const program = compileRuleset(input);
    expect(program.rules).toEqual(expected);
    const facts: Record<string, FactValue> = { "f.mins_since_sim_swap": 15, "counterparty.is_new": true,
      "event.amount": 15000, "f.out_count_10m": 0, "f.failed_logins_45m": 2 };
    const read = (key: string) => facts[key] ?? null;
    expect(evaluate(program, read).decision).toBe(input === first ? "APPROVE" : "HOLD");
    facts["event.amount"] = 50000;
    expect(evaluate(program, read)).toMatchObject({ decision: "DECLINE", matched_rules: [takeover.id], freeze: true });
  });

it("keeps complete static dependencies per rule and the smaller graded response projection", () => {
  const p = compileRuleset(replacement);
  expect(p.readsByRule).toEqual({
    "R-ATO-02":["counterparty.is_new","event.amount","f.mins_since_sim_swap","f.out_count_10m"],
    "R-ATO-03":["f.failed_logins_45m","f.mins_since_sim_swap"],
  });
  expect(p.requiredFacts).toEqual(["counterparty.is_new","f.failed_logins_45m","f.mins_since_sim_swap","f.out_count_10m"]);
});
