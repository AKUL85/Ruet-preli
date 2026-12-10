import type { DomainEvent, MoneyEvent } from "../schemas/events";
import type { MoneyReason, MoneyResponse } from "../api/responses";
import type { Decision, FactValue, Program } from "../rule-compiler/types";
import { evaluate } from "../rule-engine/evaluate";
import { factReader } from "../rule-engine/facts";
import { encoded } from "../feature-engine/values";
import { isCredit, postPayment, postResolution, type OpenHold } from "../ledger/ledger";

interface PaymentDecision {
  decision: Decision;
  reason_codes: MoneyReason[];
  matched_rules: string[];
  freeze: boolean;
  facts?: Record<string, FactValue>;
  explanation: string;
}

function systemDecision(decision: Decision, reason: MoneyReason, explanation: string): PaymentDecision {
  return {decision, reason_codes:[reason], matched_rules:[], freeze:false, explanation};
}

function decide(sql: SqlStorage, event: MoneyEvent, available: bigint, frozen: boolean, loadRules: () => Program): PaymentDecision {
  if (isCredit(event)) return systemDecision("APPROVE", "NONE", "Incoming funds were credited.");
  if (frozen) return systemDecision("DECLINE", "ACCOUNT_FROZEN", "The source account was frozen.");
  if (available < BigInt(event.amount)) {
    return systemDecision("DECLINE", "INSUFFICIENT_FUNDS", "The amount exceeded the available balance.");
  }
  const result = evaluate(loadRules(), factReader(sql, event, available));
  const source = result.matched_rules.length ? "matched rules " + result.matched_rules.join(", ") : "the ruleset default";
  return {...result, explanation: result.decision + " from " + source + " (" + result.reason_codes.join(", ") + ")."};
}

function takeHoldSlot(sql: SqlStorage, hour: string, capacity: number): boolean {
  if (capacity === 0) return false;
  return sql.exec(`INSERT INTO hold_hours(dhaka_hour,used) VALUES (?,1)
    ON CONFLICT(dhaka_hour) DO UPDATE SET used=used+1 WHERE used < ? RETURNING used`,
    hour, capacity).toArray().length === 1;
}

// Called inside the transaction that records the original response and advances seq.
export function postMoney(sql: SqlStorage, event: MoneyEvent, capacity: number, loadRules: () => Program): MoneyResponse {
  const state = sql.exec<{available: string; frozen_at_seq: number | null}>(`
    SELECT available,frozen_at_seq FROM accounts JOIN account_ledger USING(account_id) WHERE account_id=?`,
    event.account_id).one();
  let balance = BigInt(state.available);
  const result = decide(sql, event, balance, state.frozen_at_seq !== null, loadRules);
  if (result.decision === "HOLD") {
    const hour = event.ts.slice(0,13); // validated Dhaka YYYY-MM-DDTHH
    if (takeHoldSlot(sql, hour, capacity)) {
      const payee = event.type === "TRANSFER" ? event.counterparty.account_id : null;
      const dest = event.type === "TRANSFER" && event.rail === "INTERNAL" ? payee : null;
      sql.exec(`INSERT INTO holds(event_seq,source_id,internal_destination,amount,dhaka_hour,counterparty_key)
        VALUES (?,?,?,?,?,?)`, event.seq, event.account_id, dest, event.amount, hour, encoded(payee));
    } else {
      result.decision = "APPROVE";
      result.reason_codes = ["HOLD_CAPACITY_EXCEEDED"];
      result.explanation += " Approved because the Dhaka hour's hold capacity was exhausted.";
    }
  }

  const actions: { type: "FREEZE"; account_id: string }[] = [];
  if (result.decision === "DECLINE" && result.freeze) {
    sql.exec("UPDATE accounts SET frozen_at_seq=? WHERE account_id=?", event.seq, event.account_id);
    actions.push({ type:"FREEZE", account_id:event.account_id });
  }
  if (result.decision !== "DECLINE") balance = postPayment(sql, event, result.decision);
  return { decision:result.decision, reason_codes:result.reason_codes, matched_rules:result.matched_rules,
    actions, balance_after:balance, ...(result.facts === undefined ? {} : {facts:result.facts}), explanation:result.explanation };
}

export function resolveVerdict(sql: SqlStorage, event: Extract<DomainEvent, { type: "ANALYST_VERDICT" }>) {
  const hold = sql.exec<OpenHold>(`UPDATE holds SET resolution=?, resolved_seq=?
    WHERE event_seq=? AND event_seq < ? AND resolution IS NULL
    RETURNING event_seq,amount,source_id,internal_destination`,
    event.verdict, event.seq, event.ref_seq, event.seq).toArray()[0];
  if (hold) postResolution(sql, event.seq, hold, event.verdict);
}
