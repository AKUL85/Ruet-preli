import { missingFact, type Condition, type FactValue, type Literal, type Program } from "../rule-compiler/types";

export type ReadFact = (keyword: string) => FactValue;
export function scalar(value: Literal): FactValue {
  return value !== null && typeof value === "object" ? BigInt(value.integer) : value;
}
function eq(a: FactValue, b: FactValue) {
  if ((typeof a === "number" || typeof a === "bigint") && (typeof b === "number" || typeof b === "bigint")) {
    return BigInt(a) === BigInt(b);
  }
  return a === b;
}
export function matches(node: Condition, read: ReadFact): boolean {
  if ("all" in node) return node.all.every(child => matches(child, read));
  if ("any" in node) return node.any.some(child => matches(child, read));
  if ("not" in node) return !matches(node.not, read);
  const actual = node.fact === missingFact ? null : read(node.fact);
  if (node.op === "is_missing") return actual == null;
  if (actual == null) return false;
  if (Array.isArray(node.value)) {
    if (node.op === "contains_any") {
      if (typeof actual !== "string") return false;
      const normalized = actual.normalize("NFC").toLowerCase();
      return node.value.some(item => typeof item === "string" && normalized.includes(item.normalize("NFC").toLowerCase()));
    }
    const found = node.value.some(item => eq(actual, scalar(item)));
    return node.op === "in" ? found : node.op === "not_in" && !found;
  }
  const value = scalar(node.value);
  const integers = (typeof actual === "number" || typeof actual === "bigint")
    && (typeof value === "number" || typeof value === "bigint");
  if (node.op === "eq" || node.op === "neq") {
    if (!integers && typeof actual !== typeof value) return false;
    return node.op === "eq" ? eq(actual, value) : !eq(actual, value);
  }
  if (!integers) return false;
  switch (node.op) {
    case "gt": return actual > value;
    case "gte": return actual >= value;
    case "lt": return actual < value;
    case "lte": return actual <= value;
    default: return false;
  }
}
export function evaluate(program: Program, read: ReadFact) {
  const values = new Map<string, FactValue>();
  const cached: ReadFact = key => {
    if (!values.has(key)) values.set(key, read(key));
    return values.get(key) ?? null;
  };
  const facts = Object.fromEntries(program.requiredFacts.map(key => [key, cached(key)]));
  const matched = [];
  for (const rule of program.rules) {
    if (!matches(rule.when, cached)) continue;
    matched.push(rule);
    if (rule.stop) break;
  }
  return { decision: matched[0]?.then.decision ?? program.default.decision,
    reason_codes: matched.length ? matched.map(rule => rule.then.reason) : [program.default.reason],
    matched_rules: matched.map(rule => rule.id), freeze: matched.some(rule => rule.then.decision === "DECLINE" && rule.then.freeze), facts };
}
