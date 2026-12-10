import type { MoneyEvent } from "../schemas/events";
import type { Decision } from "../rule-compiler/types";

type Posting = "CREDIT" | "DEBIT" | "RESERVE" | "CAPTURE" | "RELEASE";
interface Totals extends Record<string, string> {
  available: string;
  reserved: string;
  credits: string;
  approved_debits: string;
  captured: string;
  released: string;
}
export interface OpenHold extends Record<string, SqlStorageValue> {
  event_seq: number;
  amount: number;
  source_id: string;
  internal_destination: string | null;
}

export function openLedger(sql: SqlStorage, account: string, opening: number): void {
  sql.exec("INSERT INTO account_ledger(account_id,opening,available) VALUES (?, ?, ?)",
    account, opening, BigInt(opening).toString());
}

export function isCredit(event: MoneyEvent): boolean {
  return event.type === "SALARY_CREDIT" || event.type === "REMITTANCE_IN";
}

// All callers are inside the session's synchronous transaction. A journal row
// identifies each leg, including a receiving credit caused by a later verdict.
function post(sql: SqlStorage, seq: number, account: string, kind: Posting, taka: number, holdSeq: number | null): bigint {
  const row = sql.exec<Totals>(
    "SELECT available,reserved,credits,approved_debits,captured,released FROM account_ledger WHERE account_id = ?", account,
  ).one();
  const amount = BigInt(taka);
  let available = BigInt(row.available), reserved = BigInt(row.reserved);
  switch (kind) {
    case "CREDIT":
      available += amount;
      row.credits = (BigInt(row.credits) + amount).toString();
      break;
    case "DEBIT":
      available -= amount;
      row.approved_debits = (BigInt(row.approved_debits) + amount).toString();
      break;
    case "RESERVE":
      available -= amount;
      reserved += amount;
      break;
    case "CAPTURE":
      reserved -= amount;
      row.captured = (BigInt(row.captured) + amount).toString();
      break;
    case "RELEASE":
      reserved -= amount;
      available += amount;
      row.released = (BigInt(row.released) + amount).toString();
      break;
  }
  if (reserved < 0n) throw Error("Ledger reservation underflow");
  if ((kind === "DEBIT" || kind === "RESERVE") && available < 0n) throw Error("Posting exceeds available funds");
  sql.exec("INSERT INTO ledger_entries(event_seq,account_id,kind,amount,hold_seq) VALUES (?,?,?,?,?)",
    seq, account, kind, taka, holdSeq);
  sql.exec(`UPDATE account_ledger SET available=?, reserved=?, credits=?, approved_debits=?, captured=?, released=?
    WHERE account_id=?`, available.toString(), reserved.toString(), row.credits, row.approved_debits,
    row.captured, row.released, account);
  return available;
}

export function postPayment(sql: SqlStorage, event: MoneyEvent, decision: Exclude<Decision, "DECLINE">): bigint {
  if (isCredit(event)) return post(sql, event.seq, event.account_id, "CREDIT", event.amount, null);
  if (decision === "HOLD") return post(sql, event.seq, event.account_id, "RESERVE", event.amount, event.seq);
  const available = post(sql, event.seq, event.account_id, "DEBIT", event.amount, null);
  if (event.type === "TRANSFER" && event.rail === "INTERNAL") {
    post(sql, event.seq, event.counterparty.account_id, "CREDIT", event.amount, null);
  }
  return available;
}

export function postResolution(sql: SqlStorage, seq: number, hold: OpenHold, verdict: "FRAUD" | "LEGIT"): void {
  post(sql, seq, hold.source_id, verdict === "FRAUD" ? "RELEASE" : "CAPTURE", hold.amount, hold.event_seq);
  if (verdict === "LEGIT" && hold.internal_destination !== null) {
    post(sql, seq, hold.internal_destination, "CREDIT", hold.amount, hold.event_seq);
  }
}
