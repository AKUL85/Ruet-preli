import type { DomainEvent } from "../schemas/events";
import type { FactValue } from "../rule-compiler/types";

// Called with schema-projected events and paths from the official registry.
export function scalarField(event: DomainEvent, path: string): Exclude<FactValue, bigint> {
  let value: unknown = event;
  for (const part of path.split(".")) {
    if (value === null || typeof value !== "object" || !Object.hasOwn(value, part)) return null;
    value = Reflect.get(value, part);
  }
  return typeof value === "number" || typeof value === "boolean" || typeof value === "string" ? value : null;
}

export function exactInteger(value: bigint): number | bigint {
  return Number.isSafeInteger(Number(value)) ? Number(value) : value;
}

// Encoded scalar keys preserve JSON types, empty strings and exact Unicode
// code units under SQLite BINARY comparison. SQL NULL always means missing.
export function encoded(value: string | number | boolean | null | undefined): string | null {
  return value == null ? null : JSON.stringify(value);
}

export function minutesSince(now: number, earlier: number): number {
  return Math.floor((now - earlier) / 60_000);
}
