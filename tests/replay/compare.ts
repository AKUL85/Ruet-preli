import { fields, historySubjects } from "../fixtures/rules/keywords";
import type { Delivery } from "./fixture";
import { differences, member, object, type Difference, type Json } from "./json";

const official = new Set([...fields.map(([k]) => k), ...historySubjects.map(([k]) => "f."+k)]);

export function compare(delivery: Delivery, status: number, actual: Json): Difference[] {
  const expected = delivery.body;
  const diffs = differences(delivery.status,status,"/status");
  if (!object(actual) || delivery.status !== 200 || expected.decision === "ACK") {
    return [...diffs,...differences(expected,actual,"/body")];
  }
  for (const key of ["decision","reason_codes","matched_rules","actions","balance_after"]) {
    diffs.push(...member(expected[key],actual[key],"/body/"+key));
  }
  if (typeof actual.explanation !== "string" || !actual.explanation.trim()) {
    diffs.push({path:"/body/explanation",issue:"required nonempty explanation string",
      ...(actual.explanation === undefined ? {} : {actual:actual.explanation})});
  }
  // PS §8.2. Unknown null keywords are ungraded. Known extras and event.*
  // leakage violate the projection. An early pipeline exit may supply {}.
  let facts = actual.facts;
  if (object(facts)) {
    facts = Object.fromEntries(Object.entries(facts).filter(([key,value]) =>
      value !== null || key.startsWith("event.") || official.has(key) || (object(expected.facts) && Object.hasOwn(expected.facts,key))));
  }
  const reasons = expected.reason_codes;
  const bypass = ["SALARY_CREDIT","REMITTANCE_IN"].includes(delivery.event.type) ||
    (Array.isArray(reasons) && reasons.some(r => r === "ACCOUNT_FROZEN" || r === "INSUFFICIENT_FUNDS"));
  const empty = (v: Json | undefined) => v === undefined || (object(v) && !Object.keys(v).length);
  if (!(bypass && empty(expected.facts) && empty(facts))) {
    diffs.push(...member(expected.facts,facts,"/body/facts"));
  }
  return diffs;
}

export function mechanic(path: string, delivery: Delivery): string {
  if (path.startsWith("/body/facts")) return "PS §8.2 and RL §§1.5–1.6, §2. Check enabled dependencies, grouping keys and prior sequence/time windows.";
  if (path.startsWith("/body/balance_after")) return "PS §§10.1–10.4. Reconcile opening balance, credits, debits, reservations and verdicts.";
  if (path.startsWith("/body/actions")) return "PS §§10.2, 10.5. Check the final decision and freeze flags on matched decline rules.";
  if (path.startsWith("/body/error") || path === "/status") return "PS §§6, 8.4 and RL §1.8. Check admission, duplicate identity, abandoned slots and compilation.";
  if (path.includes("latency") || path.includes("dispatch") || path.includes("transport")) return "PS §§5.1, 6.2. Check wave staggering, gap timing and the 8-second response deadline.";
  if (["RULES_UPDATE","SESSION_START"].includes(delivery.event.type)) return "PS §§8–9 and RL §1.8. Check ruleset installation and ACK.";
  return "PS §8 and §10.2, RL §1. Check response shape, live rules in priority order, system overrides and stop.";
}
