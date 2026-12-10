import type { Decision, FactValue, Reason } from "../rule-compiler/types";

export type MoneyReason = Reason | "ACCOUNT_FROZEN" | "INSUFFICIENT_FUNDS" | "HOLD_CAPACITY_EXCEEDED";
export interface MoneyResponse {
  decision: Decision;
  reason_codes: MoneyReason[];
  matched_rules: string[];
  actions: { type: "FREEZE"; account_id: string }[];
  balance_after: bigint;
  facts?: Record<string, FactValue>;
  explanation: string;
}

export function errorResponse(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

export interface StoredReply {
  status: number;
  body: string;
}

export function moneyReply(response: MoneyResponse): StoredReply {
  const json = JSON as JSON & { rawJSON(decimal: string): object };
  const body = JSON.stringify(response, (_key, value: unknown) =>
    typeof value === "bigint" ? json.rawJSON(value.toString()) : value);
  return { status: 200, body };
}

export function jsonReply(reply: StoredReply, stage?: "processing" | "sequencing_wait" | "replay"): Response {
  return new Response(reply.body, {
    status: reply.status,
    headers: { "content-type": "application/json", ...(stage ? { "x-night-stage": stage } : {}) },
  });
}

export function errorReply(status: number, error: string): StoredReply {
  return { status, body: JSON.stringify({ error }) };
}

export const ackBody = JSON.stringify({
  decision: "ACK", reason_codes: ["NONE"], matched_rules: [], actions: [],
});
