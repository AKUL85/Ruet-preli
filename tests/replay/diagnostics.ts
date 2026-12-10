import { DatabaseSync } from "node:sqlite";
import { findSessionFile } from "../fixtures/local-service";
import type { Delivery } from "./fixture";
import { parseJson } from "./json";

// A failed comparison may involve an earlier decision, an outstanding hold, or
// the original response at the very same seq. Keep as-of-turn and final-slot
// evidence separate. Nothing in this read-only inspection drives the oracle.
export function precedingState(directory: string, delivery: Delivery) {
  const {session_id,seq} = delivery.event;
  const path = findSessionFile(directory,session_id);
  if (!path) return {history:[],note:"No initialized local database for this session."};
  const db = new DatabaseSync(path,{readOnly:true});
  try {
    const history = db.prepare("SELECT seq,payload_json,response_json,http_status FROM events WHERE seq < ? ORDER BY seq").all(seq)
      .map(r => ({seq:r.seq,event:parseJson(String(r.payload_json)),status:r.http_status,response:parseJson(String(r.response_json))}));
    const program = db.prepare("SELECT installed_seq,active_json FROM rulesets WHERE installed_seq < ? ORDER BY installed_seq DESC LIMIT 1").get(seq);
    const postings = db.prepare("SELECT event_seq,account_id,kind,amount,hold_seq FROM ledger_entries WHERE event_seq < ? ORDER BY event_seq,account_id").all(seq);
    const accounts = new Map<string,{available:bigint; reserved:bigint; frozen:boolean}>();
    if (history.length) {
      for (const row of db.prepare("SELECT account_id,opening,frozen_at_seq FROM account_ledger JOIN accounts USING(account_id)").all()) {
        accounts.set(String(row.account_id),{available:BigInt(String(row.opening)),reserved:0n,
          frozen:typeof row.frozen_at_seq === "number" && row.frozen_at_seq < seq});
      }
      for (const row of postings) {
        const a=accounts.get(String(row.account_id))!;
        const amount=BigInt(String(row.amount));
        if (row.kind === "CREDIT" || row.kind === "RELEASE") a.available+=amount;
        if (row.kind === "DEBIT" || row.kind === "RESERVE") a.available-=amount;
        if (row.kind === "RESERVE") a.reserved+=amount;
        if (row.kind === "RELEASE" || row.kind === "CAPTURE") a.reserved-=amount;
      }
    }
    const holds=db.prepare(`SELECT event_seq,source_id,amount,dhaka_hour,
      CASE WHEN resolved_seq < ? THEN state ELSE 'OPEN' END AS state FROM holds WHERE event_seq < ? ORDER BY event_seq`).all(seq,seq);
    const stored=db.prepare("SELECT http_status,response_json,payload_json FROM events WHERE seq=?").get(seq);
    return {history,postings,holds,activeRules:program ? parseJson(String(program.active_json)) : null,
      installedAt:program?.installed_seq ?? null,balances:[...accounts].map(([id,a])=>({id,available:String(a.available),reserved:String(a.reserved),frozen:a.frozen})),
      slotAfterReplay:stored ? {status:stored.http_status,body:parseJson(String(stored.response_json)),event:parseJson(String(stored.payload_json))} :
        db.prepare("SELECT status FROM sequence_status WHERE first_seq <= ? AND last_seq >= ?").get(seq,seq) ?? null};
  } finally { db.close(); }
}
