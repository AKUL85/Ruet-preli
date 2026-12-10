import { z } from "zod";
import { eventTypes, type EventEnvelope } from "../types/events";
import { storageName, timestamp } from "../schemas/session";

const envelope = z.looseObject({
  session_id: storageName, seq: z.int().positive(), type: z.enum(eventTypes),
  ts: timestamp, received_at: timestamp,
});

export function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function fieldError(input: unknown, error: z.ZodError): "MISSING_FIELD" | "INVALID_FIELD" {
  const missing = error.issues.some(({ path }) => {
    let value = input;
    for (const part of path) {
      if (value == null) return true;
      value = Object.hasOwn(Object(value), part) ? Reflect.get(Object(value), part) : undefined;
    }
    return value == null;
  });
  return missing ? "MISSING_FIELD" : "INVALID_FIELD";
}

export function validateEnvelope(input: unknown): { event: EventEnvelope } | { error: string } {
  if (!isRecord(input)) return { error: "MALFORMED_JSON" };
  if (typeof input.type === "string" && !eventTypes.some((type) => type === input.type)) {
    return { error: "UNKNOWN_TYPE" };
  }
  const result = envelope.safeParse(input);
  if (!result.success) return { error: fieldError(input, result.error) };
  const event = result.data;
  if (event.received_at < event.ts || (event.type === "SESSION_START" && event.seq !== 1)) {
    return { error: "INVALID_FIELD" };
  }
  // Preserve unknown fields for duplicate comparison. They have no domain effects.
  return { event: input as EventEnvelope };
}
