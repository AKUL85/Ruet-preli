# Session ledger and decision pipeline

PS refers to Night Watch Problem Statement. RL refers to Night Watch Rule Language.

## Money model — PS §§7.3–7.7 pp. 8–10, §§10.1–10.2 p. 13

SALARY_CREDIT and REMITTANCE_IN are money in. TRANSFER, MFS_CASHOUT, CARD_TXN and BILL_PAY are money out. Start each account at its configured opening balance. Available funds equal opening balance plus credits, less settled outgoing debits and currently reserved principal. Both APPROVE and HOLD reduce available funds by the outgoing amount. DECLINE leaves funds intact. An approved INTERNAL transfer immediately credits its receiving account. A held INTERNAL transfer delays that credit until capture.

| Order | Operation and response |
|---:|---|
| 1 | Credit incoming money unconditionally, including to frozen accounts. APPROVE, ["NONE"], empty matches and actions. Finish |
| 2 | If source frozen, DECLINE, ["ACCOUNT_FROZEN"], empty matches and actions. Finish |
| 3 | If available < amount, DECLINE, ["INSUFFICIENT_FUNDS"], empty matches and actions. Exact equality passes |
| 4 | Evaluate the active enabled rules against pre-event state. Apply the no-match default when needed. Collect the full required facts object |
| 5 | If rule decision is HOLD and the event's hour has exhausted capacity, change to APPROVE and replace reasons with ["HOLD_CAPACITY_EXCEEDED"]. Retain matches and facts |
| 6 | If final decision is DECLINE and any matched DECLINE rule requests freeze, freeze source account and emit exactly one FREEZE action. Otherwise actions is empty |
| 7 | Apply final money effect and report available balance_after. Store original response under seq. Early exits also store their responses |

Non-money events bypass this pipeline and perform their own session, history, rules or verdict effect. Money explanations and required keys follow PS §8.2 p. 11. Historical windows include previously processed events regardless of their disposition (RL §1.6 p. 6).

## Holds, verdicts and freezes — PS §§10.3–10.5 p. 14

Count final HOLDs across the night in the Dhaka clock hour of each event's ts. A capacity override consumes zero slots. Resolving a hold never restores hourly capacity. Source freeze persists for the rest of the night. Future outgoing payments decline before the funds check, while incoming money continues to post.

| Existing state at ref_seq | FRAUD | LEGIT |
|---|---|---|
| Open HOLD | Release reserve to sender, increasing available by amount. Close hold | Capture reserve as final debit, leaving sender available unchanged. Credit INTERNAL receiver once. Close hold |
| Already resolved, non-HOLD, non-money, skipped, unprocessed or future | No money effect | No money effect |

**Payee evidence is independent of the hold.** FRAUD on a processed TRANSFER identifies its counterparty.account_id for all subsequent transfers to that payee in the same night, including from another sender. This applies to previously approved or declined transfers as well. Repeated verdicts create no additional effect. The verdict event receives plain ACK. Replaying the original payment returns its original response even after resolution (PS §6 p. 7).

The session transaction commits postings, both account summaries, capacity, hold resolution, freeze, fraud evidence, history, sequence cursor and serialized response together. [Banking engine](BANKING_ENGINE.md), [ledger model](LEDGER_MODEL.md)
