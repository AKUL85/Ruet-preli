import { ParseBudget, parseRule } from "./parser";
import { missingFact, type Condition, type Program, type WireRuleset } from "./types";

function compareIds(a: string, b: string): number {
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const delta = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (delta) return delta;
  }
  return x.length - y.length;
}

function discover(node: Condition, result: Set<string>): void {
  if ("fact" in node) {
    if (node.fact !== missingFact) result.add(node.fact);
  } else if ("not" in node) discover(node.not, result);
  else for (const child of "all" in node ? node.all : node.any) discover(child, result);
}

export function compileRuleset(input: WireRuleset): Program {
  const enabled = input.rules.filter(rule => rule.enabled)
    .sort((a,b) => a.priority - b.priority || compareIds(a.id, b.id));
  const budget = new ParseBudget();
  const rules = enabled.map(rule => parseRule(rule.id, rule.text, budget));
  const required = new Set<string>();
  const readsByRule = new Map<string, string[]>();
  for (const rule of rules) {
    const reads = new Set<string>();
    discover(rule.when, reads);
    readsByRule.set(rule.id, [...reads].sort());
    for (const name of reads) if (!name.startsWith("event.")) required.add(name);
  }
  return { format: 1, version: input.version, default: input.default, rules, readsByRule: Object.fromEntries(readsByRule), requiredFacts: [...required].sort() };
}
