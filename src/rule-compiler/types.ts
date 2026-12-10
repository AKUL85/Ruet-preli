import type { SessionConfig } from "../schemas/session";

export type WireRuleset = SessionConfig["rules"];
export type Default = WireRuleset["default"];
export type Decision = Default["decision"];
export type Reason = Default["reason"];
export type Op = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in" | "not_in" | "contains_any" | "is_missing";
// SQLite snapshots are JSON. Large rule integers retain their exact decimal digits.
export type Integer = number | { integer: string };
export type Literal = string | Integer | boolean | null;
export type FactName = keyof typeof import("./vocabulary").fieldNames | `f.${string}` | typeof missingFact;
export type Condition =
  | { fact: FactName; op: "eq" | "neq"; value: Literal }
  | { fact: FactName; op: "gt" | "gte" | "lt" | "lte"; value: Integer }
  | { fact: FactName; op: "in" | "not_in"; value: Literal[] }
  | { fact: FactName; op: "contains_any"; value: string[] }
  | { fact: FactName; op: "is_missing"; value: null }
  | { all: Condition[] } | { any: Condition[] } | { not: Condition };
export interface CompiledRule {
  id: string;
  when: Condition;
  then: Default & { freeze: boolean };
  stop: boolean;
}
export interface Program {
  format: 1;
  version: string;
  default: Default;
  rules: CompiledRule[];
  readsByRule: Record<string, string[]>;
  requiredFacts: string[];
}
export class CompilationError extends Error {}
export const missingFact = "@missing";
export type FactValue = string | number | bigint | boolean | null;
