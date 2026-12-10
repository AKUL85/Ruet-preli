export const eventTypes = [
  "ANALYST_VERDICT", "BENEFICIARY_ADD", "BILL_PAY", "CARD_TXN", "DEVICE_CHANGE",
  "LOGIN", "MFS_CASHOUT", "PASSWORD_RESET", "REMITTANCE_IN", "RULES_UPDATE",
  "SALARY_CREDIT", "SESSION_END", "SESSION_START", "SIM_SWAP", "TRANSFER",
] as const;

export type EventType = (typeof eventTypes)[number];

export interface EventEnvelope extends Record<string, unknown> {
  session_id: string;
  seq: number;
  type: EventType;
  ts: string;
  received_at: string;
}
