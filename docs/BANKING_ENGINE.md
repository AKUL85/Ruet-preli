# Banking decision engine

Each valid money event is decided once, when its sequence takes its turn in its session's Durable Object. The account balance, frozen flag, active rules, hold count and payee evidence all belong to that session. An identical delivery returns the first HTTP status and response bytes, even after a verdict, ruleset replacement, restart or session end. [Problem Statement §§6, 8–10, pp. 7, 11–14](../Night_Watch_Problem_Statement.pdf)

## Payment pipeline

| Step | Condition | Response and effect |
|---|---|---|
| 1 | SALARY_CREDIT or REMITTANCE_IN | Credit the source account even if frozen. Return APPROVE, reason NONE and empty matches and actions. |
| 2 | Frozen source sends TRANSFER, MFS_CASHOUT, CARD_TXN or BILL_PAY | Return DECLINE with ACCOUNT_FROZEN, empty matches and actions, and the current available balance. |
| 3 | Source available funds are below the outgoing amount | Return DECLINE with INSUFFICIENT_FUNDS and empty matches and actions. An exact-balance spend passes this check. |
| 4 | Outgoing payment passes the account checks | Evaluate the live compiled program with the pre-payment balance and sequence-correct history. On no match, take both decision and reason from its default. |
| 5 | Result is HOLD | Claim a slot for the Dhaka date and clock hour of the event's ts. At capacity, return APPROVE with the single reason HOLD_CAPACITY_EXCEEDED. Preserve matched rules and facts. An approved INTERNAL transfer at this step credits its receiver immediately. |
| 6 | Final decision is DECLINE and a matched DECLINE rule requests freeze | Persist the first freeze sequence on the source and return exactly one FREEZE action for it, even when several rules request one. |
| 7 | Apply final outcome | APPROVE debits an outgoing payment. HOLD moves its amount from available to reserved. DECLINE leaves funds unchanged. Store the source's resulting available balance and final response. |

Each money response contains decision, ordered reason_codes, ordered matched_rules, actions, balance_after and a deterministic explanation. Step 4 adds the facts read by enabled rules, including missing values as null. Steps 1–3 bypass evaluation and omit facts. The original journal includes these early decisions for later feature calculations. [PS §8 pp. 11–12 and §10.2 p. 13](../Night_Watch_Problem_Statement.pdf), [feature semantics](FEATURE_ENGINE.md), [decision implementation](../src/banking/posting.ts)

## Rule outcomes

The ruleset from SESSION_START or the latest successful RULES_UPDATE applies. A replacement takes effect for later sequence numbers. Evaluate enabled rules by increasing numeric priority, breaking ties by rule ID in ascending Unicode code-point order. Collect matching IDs through the first matching stop inclusive. A nonmatching stop has no effect. [Rule Language §§1–1.3 pp. 3–4 and §1.8 p. 9](../Night_Watch_Rule_Language.pdf), [PS §9 p. 13](../Night_Watch_Problem_Statement.pdf)

**Assumption requiring organizer verification.** The PDFs specify order, reasons, stop and default, but give no winner for multiple matching rules with different decisions. The implementation uses the decision of the first match and collects one reason per matched rule in the same order, preserving repetitions and NONE. For example, a matching APPROVE/continue followed by a matching DECLINE/freeze yields APPROVE, both IDs and both reasons, and an empty actions array. In the reverse order it yields DECLINE and one freeze. Both rules compile normally. The seven published Night 0 deliveries do not distinguish winner policies. [Recorded ambiguity](UNRESOLVED_QUESTIONS.md), [evaluator](../src/rule-engine/evaluate.ts)

## Holds and analyst verdicts

The capacity counter is shared by all customers and accounts in a session. Its key includes the local date and hour from the validated +06:00 timestamp. A final HOLD claims one slot in the same transaction as the reservation. Resolving the hold leaves its hour's counter intact. A failed transaction rolls back the slot with the money. [PS §§7.2, 10.2–10.3 pp. 8, 13–14](../Night_Watch_Problem_Statement.pdf)

| Earlier reference | FRAUD | LEGIT |
|---|---|---|
| Open HOLD | Close as RELEASED. Remove the reservation and restore that amount to the source's available balance. | Close as CAPTURED. Remove the reservation and record the captured debit. The source's available balance stays at its post-reservation value. Credit an INTERNAL receiver once. |
| Closed hold, other money decision, non-money event, abandoned, future or unknown seq | Zero financial postings. | Zero financial postings. |

A FRAUD verdict on a processed transfer records the payee's first confirmation sequence independently of the hold state. This includes approved and declined transfers. Future transfers to that payee in the same session see the label, including from a different sender. A future reference creates no retroactive label. [PS §§10.4–10.5 p. 14](../Night_Watch_Problem_Statement.pdf), [payee index](../src/storage/feature-history.ts)

A successful non-money event returns the four-field ACK below. A verdict can move funds while still returning this ACK. SESSION_END retains the journal for replay and leaves any still-open holds recorded. The specified 422 for an untranslatable ruleset follows its own session-start or rule-update path. [PS §8 pp. 11–12](../Night_Watch_Problem_Statement.pdf), [RL §1.8 p. 9](../Night_Watch_Rule_Language.pdf), [Night 0 final delivery](../Night_Watch_Night_0.json)

```json
{"decision":"ACK","reason_codes":["NONE"],"matched_rules":[],"actions":[]}
```

## Verification

Run `npm run check` to type-check, bundle with Wrangler locally, and execute every suite. The ledger tests cover both verdicts and incoming types, every outgoing type, freeze/funds precedence, external and INTERNAL payees, shared capacity across midnight, migration and injected settlement failures. HTTP tests cover independent nights with simultaneous withdrawals, a shared last hold slot and duplicate deliveries, exact large balances, all seven Night 0 results and recovery after a Worker restart. [Ledger tests](../tests/unit/banking/ledger.test.ts), [HTTP tests](../tests/integration/session.test.ts) and [fixture replay](../tests/contract/night0.test.ts), [sequencing tests](../tests/unit/sequencing.test.ts)
