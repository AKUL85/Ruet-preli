# NIGHT WATCH requirement traceability

**Baseline:** Local reliability, performance and security audit, 10 December 2026. Each ID identifies one independently trackable contract, field obligation, keyword, operating condition or fixture expectation. Use the ID in implementation changes and test cases. Keep existing IDs when updating status. Append a new ID within the appropriate group for a new clause and record the official source of any clarification.

**Official sources.** PS is the [Problem Statement](../Night_Watch_Problem_Statement.pdf). RL is the [Rule Language](../Night_Watch_Rule_Language.pdf). Page numbers are printed PDF pages. N0 is the [Night 0 JSON fixture](../Night_Watch_Night_0.json), cited by zero-based array index or property. The participant guidelines are missing. Their conduct rules and form details remain blocked pending receipt.

**Phase 0 review.** The audit used the [requirements index](REQUIREMENTS.md), [event contract](EVENT_SCHEMA.md), [rule language](RULE_LANGUAGE_SPEC.md), [banking mechanics](BANKING_MECHANICS.md), [scoring and reliability](SCORING_AND_RELIABILITY.md), [test strategy](TESTING_STRATEGY.md), [architecture proposal](ARCHITECTURE_PROPOSAL.md) and [unresolved questions](UNRESOLVED_QUESTIONS.md). Module names describe engineering ownership. The official requirements do not prescribe Cloudflare or TypeScript.

## Coverage summary

The matrix contains **591 IDs**. It covers the 15 event types and their per-type field presence, nine error codes, ten comparison operators, twelve spoken banking event types, 36 event-field keywords, eight built-ins, 49 historical feature keywords, twelve outcome/control keywords, all nine scoring dimensions and all seven fixture deliveries. The 39 feature-table entries expand to 49 keywords after enumerating every permitted window. The status totals also include grader behavior, input guarantees, submission checks and the two missing-source dependencies.

| Requirement group | ID prefix | Rows |
|---|---|---:|
| HTTP service | API | 12 |
| Nights, sequencing and concurrency | SEQ | 22 |
| Envelope | ENV | 10 |
| Event variants and field presence | EV | 65 |
| Field types and constraints | FIELD | 42 |
| Session configuration | CFG | 11 |
| Responses and fact projection | RESP | 38 |
| Validation and sequence effects | ERR | 18 |
| Ruleset structure and execution | DSL | 28 |
| Condition grammar and operators | COND | 38 |
| Spoken rule conventions | EN | 41 |
| Compiler examples and fallback | COMP | 12 |
| Event-type vocabulary | TYPE | 12 |
| Event-field keywords | PATH | 36 |
| Built-in facts | FACT | 8 |
| Historical feature semantics | HIST | 23 |
| Historical feature keywords | FEAT | 49 |
| Ledger and decision pipeline | BANK | 8 |
| Decision precedence | PIPE | 15 |
| Capacity, verdicts and account freeze | LIFE | 20 |
| Timing and availability | TIME | 13 |
| Scoring and ranking | SCORE | 33 |
| Operations and submission | OPS | 16 |
| Practice-night contract | PRACT | 5 |
| Night 0 reference observations | N0 | 16 |
| **Total** | | **591** |

| Current implementation status | Rows | Interpretation |
|---|---:|---|
| Implemented | 497 | The current code implements this specific clause. The planned test may add coverage. |
| Partial | 15 | A foundation path exists. The remaining scope is identified in the row or baseline below. |
| Pending | 1 | Required behavior or acceptance case remains to be implemented. |
| Unverified | 6 | Operational or external evidence is outstanding. |
| Grader / context | 70 | Organizer behavior, input guarantee, grading rule or fixture metadata. Verify through the harness or submission review. |
| Blocked | 2 | The relevant official companion is unavailable. |

**Implementation evidence.** The [gateway](../src/router/gateway.ts), [event schemas](../src/schemas/events.ts) and [session checks](../src/validation/session.ts) admit all fifteen variants. The [sequencer](../src/sequencing/coordinator.ts) persists the inbox and skipped intervals. The [session object](../src/durable-objects/banking-session.ts) schedules alarms and wakes waiting requests and the [SQLite store](../src/storage/session-store.ts) commits profiles, responses, sequence and [postings](../src/banking/posting.ts) atomically. [Schema mutations](../tests/unit/validation.test.ts), [gateway tests](../tests/unit/gateway.test.ts) and [runtime scenarios](../tests/integration/session.test.ts) exercise error precedence, retries, gaps and state invariants. The current Worker executes compiled snapshots; the test suite compares every Night 0 delivery over HTTP.

**Compiler evidence.** The [compiler design](RULE_COMPILER_DESIGN.md) records the implemented phrase families, complete keyword inventory, static fact projection, §1.7 example oracles and remaining ambiguities. Compiler and evaluator rows refer to the [typed compiler](../src/rule-compiler/compiler.ts), [parser](../src/rule-compiler/parser.ts), [evaluator](../src/rule-engine/evaluate.ts), [fact reader](../src/rule-engine/facts.ts) and [rule compiler tests](../tests/unit/rule-compiler). English grammar coverage applies to the documented and tested forms. Untranslatable English yields 422. The banking engine documents the provisional winner policy for differing matching outcomes. Public-host qualification and hidden-grader outcomes remain open.

**Replay evidence.** PRACT-001–005 and N0-001–016 are covered by the [metadata-driven fixture replay](../tests/contract/night0.test.ts) and [per-delivery report](../reports/night0-results.json). The [independent scorer](../tests/replay/taka.ts) reconciles published Saved values and normalization. [Synthetic tests](../tests/adversarial) exercise isolation, timing, rule replacement and financial consequences beyond the reference path. [Failure diagnostics](../tests/contract/diagnostics.test.ts) demonstrate a field mismatch traced to its recorded sequence and prior ledger state.

**Banking evidence.** BANK-001–008, PIPE-001–015 and LIFE-001–020 map to the [decision pipeline](BANKING_ENGINE.md) and [ledger model](LEDGER_MODEL.md). Per-sequence debit, credit, reserve, capture and release [postings](../src/ledger/ledger.ts) commit with the capacity counter, freeze, hold resolution and response. The [banking tests](../tests/unit/banking/ledger.test.ts) inspect both sides, fault injection, reconciliation and legacy upgrades. The [HTTP tests](../tests/integration/session.test.ts) exercise competing debits and hold slots across simultaneous sessions, exact response numbers and native runtime recovery.

**Feature evidence.** PATH-001–036, FACT-001–008, HIST-001–023 and FEAT-001–049 map to the [feature engine](FEATURE_ENGINE.md). The [indexed projection](../src/storage/feature-history.ts) records events independently of the current rules. The [reader](../src/feature-engine/history.ts) applies each definition to the committed event sequence. Every windowed keyword has an [independent boundary and key test](../tests/unit/feature-engine/windows.test.ts). [Mixed-history values](../tests/unit/rule-compiler/history.test.ts), [first-event and missing values](../tests/unit/feature-engine/facts.test.ts) and [legacy database recovery](../tests/unit/feature-engine/migration.test.ts) verify the other cases. The [HTTP suite](../tests/integration/session.test.ts) exercises the full 57-key response projection and rule changes across two nights. The vocabulary question in HIST-013 concerns resolving new English descriptions of undefined concepts.

**Reliability evidence.** TIME-001–003/008–009 have a [cold-start and request-latency report](../reports/performance-results.md), [local eviction, rollout and deadline tests](../tests/integration/reliability.test.ts), and a [soak probe](../tests/performance/soak.test.ts). The [reliability audit](RELIABILITY_AUDIT.md) records the hosting evidence still required. The [security audit](SECURITY_AUDIT.md) records operational ceilings and their interaction with contest errors.

**Sequencing evidence.** SEQ-001–013, SEQ-015–022, ERR-011–017 and TIME-002/004–008 have implementation and test references in the [sequencing contract](SEQUENCING.md). [Virtual-clock SQLite tests](../tests/unit/sequencing.test.ts) exercise exact gap boundaries, atomic rollback, migration and replay after instance loss. The [HTTP runtime tests](../tests/integration/session.test.ts) stop workerd with a payment pending and observe an alarm commit after restart. They also check simultaneous withdrawals and the latency of every reply in a 30-request burst. Production timing remains unverified.

**Reading the matrix.** The event-specific rows specify when a field is present. The field and configuration rows specify its type and domain. The ruleset rows apply to both `SESSION_START.config.rules` and `RULES_UPDATE.rules`. Field tests use the containing event type and a single invalid mutation unless the row specifies otherwise. In rule-keyword tests, use the rule evaluator directly for event types that bypass it in the HTTP pipeline. A dash in the final column means no ambiguity was identified for that row.

## HTTP service

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| API-001 | Expose GET /health. | PS | §§2, 5 pp. 5–6 | router/gateway | Issue a GET to the local Worker. | Implemented | — |
| API-002 | Return HTTP 200 from health. | PS | §§2, 5 pp. 5–6 | router/gateway | Assert status on a cold instance. | Implemented | — |
| API-003 | Return {"status":"ok"} from health. | PS | §§2, 5 pp. 5–6 | router/gateway | Compare the parsed health object. | Implemented | — |
| API-004 | Expose POST /decide for all 15 discriminants. | PS | §§2, 5 pp. 5–6 | router/gateway | Post a valid envelope for each type and verify routing. | Implemented | — |
| API-005 | Accept one JSON object per call. | PS | §§2, 5 pp. 5–6 | router/gateway | Submit an array instead of a single event and expect 400. | Implemented | — |
| API-006 | Return the event result synchronously in its originating HTTP response. | PS | §§2, 5 pp. 5–6 | router/gateway | Send overlapping requests and associate each result with its own connection. | Implemented | — |
| API-007 | Expose no callback endpoints. | PS | §§2, 5 pp. 5–6 | router/gateway | Check the route allowlist. | Implemented | — |
| API-008 | Expose no polling endpoints. | PS | §§2, 5 pp. 5–6 | router/gateway | Check that result lookup URLs return 404. | Implemented | — |
| API-009 | Require no outbound decision calls. | PS | §§2, 5 pp. 5–6 | router/gateway | Run locally with external access disabled. | Implemented | — |
| API-010 | Same night and inputs produce the same decisions. | PS | §§2, 5 pp. 5–6 | router/gateway | Repeat a whole night in two clean stores and compare all replies. | Partial — supported rulesets tested locally | — |
| API-011 | A frontend is optional and ungraded. | PS | §§2, 5 pp. 5–6 | router/gateway | Exercise the two routes directly. | Grader / context | — |
| API-012 | Teams choose their stack, database and translation method. | PS | §§2, 5 pp. 5–6 | router/gateway | Review dependencies and deterministic execution path. | Grader / context | — |


## Nights, sequencing and concurrency

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| SEQ-001 | A new session_id represents one night. | PS | §6 p. 7 | BankingSession / sequencing | Start two names with the same account identifiers. | Implemented | — |
| SEQ-002 | Several nights can run simultaneously. | PS | §6 p. 7 | BankingSession / sequencing | Send concurrent starts then interleaved workloads to separate sessions. | Implemented | — |
| SEQ-003 | The first sequence is 1 and must carry SESSION_START. | PS | §6 p. 7 | BankingSession / sequencing | Try a start at 2 and a later event before start. | Implemented | — |
| SEQ-004 | The final sequence N carries SESSION_END. | PS | §6 p. 7 | BankingSession / sequencing | Process end after all earlier slots are settled. | Implemented | — |
| SEQ-005 | Start is delivered alone. | PS | §6 p. 7 | BankingSession / sequencing | Harness sends only start in the first wave. | Grader / context | — |
| SEQ-006 | The grader waits for start ACK before further delivery in that night. | PS | §6 p. 7 | BankingSession / sequencing | Delay ACK and inspect dispatch order. | Grader / context | — |
| SEQ-007 | Apply events by sequence even if delivered out of order. | PS | §6 p. 7 | BankingSession / sequencing | Deliver 4 before 3 and compare history with serial processing. | Implemented | — |
| SEQ-008 | Delayed events can arrive while higher sequences wait. | PS | §6 p. 7 | BankingSession / sequencing | Deliver the missing lower seq just before expiry. | Implemented | — |
| SEQ-009 | A gap may be permanent. Advance after the configured wait. | PS | §§6.2, 7.7 pp. 7, 10 | BankingSession / sequencing | Omit a slot and verify later requests complete. | Implemented | Gap timer start/reset and contiguous abandoned ranges are unspecified. |
| SEQ-010 | Answer an identical duplicate with exactly the first response. | PS | §6 p. 7 | BankingSession / sequencing | Compare status and body on concurrent duplicates and after restart. | Implemented | Structural equality currently includes extra fields and received_at. |
| SEQ-011 | Replay must survive a ruleset replacement. | PS | §6 p. 7 | BankingSession / sequencing | Replay a payment after a replacement changes its predicted decision. | Implemented | — |
| SEQ-012 | A skipped event arriving late must not be applied. | PS | §8.4 p. 12 | BankingSession / sequencing | Send abandoned seq and inspect balances and history. | Implemented | Post-end retention duration is unspecified. |
| SEQ-013 | Simultaneous requests for one account must not overspend. | PS | §3 p. 5 | BankingSession / sequencing | Start two debits that fit separately but exceed the balance together. | Implemented | — |
| SEQ-014 | The attacker may return after an attack succeeds. | PS | §6.1 p. 7 | BankingSession / sequencing | Follow an alternative grader branch after an approval. | Grader / context | — |
| SEQ-015 | Isolate each night’s balance. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s balance. | Implemented | — |
| SEQ-016 | Isolate each night’s rules snapshot. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s rules snapshot. | Implemented | — |
| SEQ-017 | Isolate each night’s event history. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s event history. | Implemented | — |
| SEQ-018 | Isolate each night’s cached response. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s cached response. | Implemented | — |
| SEQ-019 | Isolate each night’s hold. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s hold. | Implemented | — |
| SEQ-020 | Isolate each night’s freeze. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s freeze. | Implemented | — |
| SEQ-021 | Isolate each night’s hourly admission count. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s hourly admission count. | Implemented | — |
| SEQ-022 | Isolate each night’s payee fraud label. | PS | §2 p. 5, §6 p. 7 | BankingSession / storage | Use identical IDs across sessions and change only one night’s payee fraud label. | Implemented | — |


## Envelope

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| ENV-001 | session_id is a required string. | PS | §7.2 p. 8 | validation/event | Remove it, set null, then use a number. | Implemented | — |
| ENV-002 | seq is a required integer in 1…N identifying the event within the session. | PS | §7.2 p. 8 | validation/event | Check missing, fractional and nonpositive seq plus final-slot handling. | Implemented | N is implicit in SESSION_END. |
| ENV-003 | type is a required string enumerated in §7.3. | PS | §7.2 p. 8 | validation/event | Exercise all 15 valid names, null and an unknown name. | Implemented | — |
| ENV-004 | ts is a required event timestamp. | PS | §7.2 p. 8 | validation/event | Test missing, malformed and valid leap-day ts. | Implemented | — |
| ENV-005 | received_at is a required receipt timestamp. | PS | §7.2 p. 8 | validation/event | Omit it then use a malformed value. | Implemented | — |
| ENV-006 | Timestamps use YYYY-MM-DDTHH:MM:SS+06:00 at whole seconds. | PS | §7.2 p. 8 | validation/event | Reject UTC Z, subsecond and impossible dates. | Implemented | — |
| ENV-007 | Higher seq always has strictly later ts. | PS | §7.2 p. 8 | validation/event | Generate increasing ts in logical order even when dispatch order regresses. | Grader / context | — |
| ENV-008 | received_at is never earlier than ts. | PS | §7.2 p. 8 | validation/event | Set receipt one second before event time. | Implemented | — |
| ENV-009 | Receipt order has no business meaning. Rules and pipeline ignore received_at. | PS | §7.2 p. 8 | validation/event | Permute delays while keeping valid ts and compare decisions. | Implemented | — |
| ENV-010 | Ignore unlisted fields on any event. | PS | §7.2 p. 8 | validation/event | Add a nested extension and compare processing with a clean event. | Implemented | Identity of duplicates differing only in extensions is unspecified. |


## Event variants and field presence

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| EV-001 | ANALYST_VERDICT — resolve referenced event and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid ANALYST_VERDICT and inspect its response and subsequent session state. | Implemented | — |
| EV-002 | ANALYST_VERDICT.ref_seq is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove ref_seq from a valid ANALYST_VERDICT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-003 | ANALYST_VERDICT.verdict is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove verdict from a valid ANALYST_VERDICT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-004 | BENEFICIARY_ADD — record the payee addition and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid BENEFICIARY_ADD and inspect its response and subsequent session state. | Implemented | — |
| EV-005 | BENEFICIARY_ADD.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid BENEFICIARY_ADD and expect 400 MISSING_FIELD. | Implemented | — |
| EV-006 | BENEFICIARY_ADD.beneficiary is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove beneficiary from a valid BENEFICIARY_ADD and expect 400 MISSING_FIELD. | Implemented | — |
| EV-007 | BILL_PAY — decide an outgoing bill payment. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid BILL_PAY and inspect its response and subsequent session state. | Implemented | — |
| EV-008 | BILL_PAY.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid BILL_PAY and expect 400 MISSING_FIELD. | Implemented | — |
| EV-009 | BILL_PAY.account_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove account_id from a valid BILL_PAY and expect 400 MISSING_FIELD. | Implemented | — |
| EV-010 | BILL_PAY.amount is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove amount from a valid BILL_PAY and expect 400 MISSING_FIELD. | Implemented | — |
| EV-011 | BILL_PAY.biller_category is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove biller_category from a valid BILL_PAY and expect 400 MISSING_FIELD. | Implemented | — |
| EV-012 | CARD_TXN — decide an outgoing card payment. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid CARD_TXN and inspect its response and subsequent session state. | Implemented | — |
| EV-013 | CARD_TXN.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid CARD_TXN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-014 | CARD_TXN.account_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove account_id from a valid CARD_TXN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-015 | CARD_TXN.amount is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove amount from a valid CARD_TXN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-016 | CARD_TXN.card_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove card_id from a valid CARD_TXN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-017 | CARD_TXN.merchant is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove merchant from a valid CARD_TXN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-018 | CARD_TXN.entry_mode is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove entry_mode from a valid CARD_TXN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-019 | DEVICE_CHANGE — record the device change and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid DEVICE_CHANGE and inspect its response and subsequent session state. | Implemented | — |
| EV-020 | DEVICE_CHANGE.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid DEVICE_CHANGE and expect 400 MISSING_FIELD. | Implemented | — |
| EV-021 | DEVICE_CHANGE.old_device_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove old_device_id from a valid DEVICE_CHANGE and expect 400 MISSING_FIELD. | Implemented | — |
| EV-022 | DEVICE_CHANGE.new_device_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove new_device_id from a valid DEVICE_CHANGE and expect 400 MISSING_FIELD. | Implemented | — |
| EV-023 | LOGIN — record the login result and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid LOGIN and inspect its response and subsequent session state. | Implemented | — |
| EV-024 | LOGIN.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid LOGIN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-025 | LOGIN.device_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove device_id from a valid LOGIN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-026 | LOGIN.geo is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove geo from a valid LOGIN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-027 | LOGIN.success is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove success from a valid LOGIN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-028 | MFS_CASHOUT — decide an outgoing cash-out. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid MFS_CASHOUT and inspect its response and subsequent session state. | Implemented | — |
| EV-029 | MFS_CASHOUT.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid MFS_CASHOUT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-030 | MFS_CASHOUT.account_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove account_id from a valid MFS_CASHOUT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-031 | MFS_CASHOUT.amount is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove amount from a valid MFS_CASHOUT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-032 | MFS_CASHOUT.agent_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove agent_id from a valid MFS_CASHOUT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-033 | MFS_CASHOUT.geo is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove geo from a valid MFS_CASHOUT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-034 | MFS_CASHOUT.memo may be absent or null. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Compare absent, null and empty memo. | Implemented | — |
| EV-035 | PASSWORD_RESET — record the reset and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid PASSWORD_RESET and inspect its response and subsequent session state. | Implemented | — |
| EV-036 | PASSWORD_RESET.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid PASSWORD_RESET and expect 400 MISSING_FIELD. | Implemented | — |
| EV-037 | PASSWORD_RESET.device_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove device_id from a valid PASSWORD_RESET and expect 400 MISSING_FIELD. | Implemented | — |
| EV-038 | PASSWORD_RESET.method is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove method from a valid PASSWORD_RESET and expect 400 MISSING_FIELD. | Implemented | — |
| EV-039 | REMITTANCE_IN — credit an incoming remittance. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid REMITTANCE_IN and inspect its response and subsequent session state. | Implemented | — |
| EV-040 | REMITTANCE_IN.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid REMITTANCE_IN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-041 | REMITTANCE_IN.account_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove account_id from a valid REMITTANCE_IN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-042 | REMITTANCE_IN.amount is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove amount from a valid REMITTANCE_IN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-043 | REMITTANCE_IN.source_country is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove source_country from a valid REMITTANCE_IN and expect 400 MISSING_FIELD. | Implemented | — |
| EV-044 | RULES_UPDATE — replace the complete live ruleset and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid RULES_UPDATE and inspect its response and subsequent session state. | Implemented | — |
| EV-045 | RULES_UPDATE.rules is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove rules from a valid RULES_UPDATE and expect 400 MISSING_FIELD. | Implemented | — |
| EV-046 | SALARY_CREDIT — credit incoming salary. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid SALARY_CREDIT and inspect its response and subsequent session state. | Implemented | — |
| EV-047 | SALARY_CREDIT.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid SALARY_CREDIT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-048 | SALARY_CREDIT.account_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove account_id from a valid SALARY_CREDIT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-049 | SALARY_CREDIT.amount is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove amount from a valid SALARY_CREDIT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-050 | SALARY_CREDIT.source is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove source from a valid SALARY_CREDIT and expect 400 MISSING_FIELD. | Implemented | — |
| EV-051 | SESSION_END — acknowledge the final envelope. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid SESSION_END and inspect its response and subsequent session state. | Implemented | — |
| EV-052 | SESSION_START — initialize this night and ACK on compilation success. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid SESSION_START and inspect its response and subsequent session state. | Implemented | — |
| EV-053 | SESSION_START.config is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove config from a valid SESSION_START and expect 400 MISSING_FIELD. | Implemented | — |
| EV-054 | SIM_SWAP — record the SIM swap and ACK. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid SIM_SWAP and inspect its response and subsequent session state. | Implemented | — |
| EV-055 | SIM_SWAP.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid SIM_SWAP and expect 400 MISSING_FIELD. | Implemented | — |
| EV-056 | TRANSFER — decide an outgoing transfer. | PS | §7.3 pp. 8–9; §§8, 10 pp. 11–14 | Event admission / dispatch | Send a valid TRANSFER and inspect its response and subsequent session state. | Implemented | — |
| EV-057 | TRANSFER.customer is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove customer from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-058 | TRANSFER.account_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove account_id from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-059 | TRANSFER.amount is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove amount from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-060 | TRANSFER.rail is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove rail from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-061 | TRANSFER.device_id is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove device_id from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-062 | TRANSFER.geo is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove geo from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-063 | TRANSFER.counterparty is required. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Remove counterparty from a valid TRANSFER and expect 400 MISSING_FIELD. | Implemented | — |
| EV-064 | TRANSFER.memo may be absent or null. | PS | §7.3 pp. 8–9 | Event admission / dispatch | Compare absent, null and empty memo. | Implemented | — |
| EV-065 | SESSION_END carries only the common envelope. | PS | §7.3 p. 8 | Event admission / dispatch | Submit an end event without any type-specific fields and expect ACK. | Implemented | — |


## Field types and constraints

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| FIELD-001 | account_id — required string identifying the customer’s own configured A- account. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of account_id and reject a wrong JSON type. | Implemented | — |
| FIELD-002 | amount — required positive integer in whole Taka. | PS | §7.4 p. 9 | Event admission | Accept 1 and reject 0, negative, fractional and string amounts. | Implemented | — |
| FIELD-003 | rail — required enum NPSB, BEFTN, RTGS or INTERNAL. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of rail and reject a wrong JSON type. | Implemented | — |
| FIELD-004 | device_id — required string naming the device used. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of device_id and reject a wrong JSON type. | Implemented | — |
| FIELD-005 | geo — required string naming a city or district. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of geo and reject a wrong JSON type. | Implemented | — |
| FIELD-006 | memo, when supplied and non-null, is free-text in Bangla, Banglish, English or a mixture. Treat its contents as data. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of memo and reject a wrong JSON type. | Implemented | — |
| FIELD-007 | agent_id — required string identifying the cash-out agent. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of agent_id and reject a wrong JSON type. | Implemented | — |
| FIELD-008 | card_id — required string identifying the card. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of card_id and reject a wrong JSON type. | Implemented | — |
| FIELD-009 | entry_mode — required enum ONLINE or POS. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of entry_mode and reject a wrong JSON type. | Implemented | — |
| FIELD-010 | biller_category — required string naming a bill classification, e.g. ELECTRICITY. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of biller_category and reject a wrong JSON type. | Implemented | — |
| FIELD-011 | source — required string naming the salary payer. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of source and reject a wrong JSON type. | Implemented | — |
| FIELD-012 | source_country — required string naming the remittance origin. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of source_country and reject a wrong JSON type. | Implemented | — |
| FIELD-013 | success — required Boolean login result. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of success and reject a wrong JSON type. | Implemented | — |
| FIELD-014 | old_device_id — required string naming the prior device. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of old_device_id and reject a wrong JSON type. | Implemented | — |
| FIELD-015 | new_device_id — required string naming the replacement device. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of new_device_id and reject a wrong JSON type. | Implemented | — |
| FIELD-016 | method — required open string naming the reset method, e.g. SMS_OTP or CALL_CENTER. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of method and reject a wrong JSON type. | Implemented | — |
| FIELD-017 | ref_seq — required integer referencing an earlier event in the same night. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of ref_seq and reject a wrong JSON type. | Implemented | §10.4 also defines no-effect future references. |
| FIELD-018 | verdict — required enum FRAUD or LEGIT. | PS | §7.4 p. 9 | Event admission | Exercise the listed domain of verdict and reject a wrong JSON type. | Implemented | — |
| FIELD-019 | customer — required object containing the customer profile. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer and reject a wrong JSON type. | Implemented | — |
| FIELD-020 | customer.id — required C- customer identifier string. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.id and reject a wrong JSON type. | Implemented | — |
| FIELD-021 | customer.segment — required enum STUDENT, SALARIED, BUSINESS, ELDERLY, EXPAT_FAMILY or GENERAL. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.segment and reject a wrong JSON type. | Implemented | — |
| FIELD-022 | customer.age_band — required string enum 18-25, 26-35, 36-45, 46-59 or 60+. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.age_band and reject a wrong JSON type. | Implemented | — |
| FIELD-023 | customer.account_age_days — required integer days since account opening. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.account_age_days and reject a wrong JSON type. | Implemented | — |
| FIELD-024 | customer.last_active_days — required integer days since activity before this night. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.last_active_days and reject a wrong JSON type. | Implemented | — |
| FIELD-025 | customer.avg_monthly_out — required integer average monthly outgoing Taka, possibly zero. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.avg_monthly_out and reject a wrong JSON type. | Implemented | — |
| FIELD-026 | customer.home_geo — required string naming the usual city or district. | PS | §7.5 pp. 9–10 | Event admission | Exercise the listed domain of customer.home_geo and reject a wrong JSON type. | Implemented | — |
| FIELD-027 | counterparty — required object identifying the transfer payee. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of counterparty and reject a wrong JSON type. | Implemented | — |
| FIELD-028 | counterparty.account_id — required string identifying the payee, A- at this bank or X- external. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of counterparty.account_id and reject a wrong JSON type. | Implemented | — |
| FIELD-029 | counterparty.bank — required string naming the payee bank. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of counterparty.bank and reject a wrong JSON type. | Implemented | — |
| FIELD-030 | counterparty.name — required free-text string naming the payee. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of counterparty.name and reject a wrong JSON type. | Implemented | — |
| FIELD-031 | counterparty.first_seen — required YYYY-MM-DD first-payment date for this customer and payee, or null for never. | PS | §7.6 p. 10 | Event admission | Accept null and a valid date, reject an omitted key and malformed date. | Implemented | — |
| FIELD-032 | beneficiary — required object describing a saved payee. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of beneficiary and reject a wrong JSON type. | Implemented | — |
| FIELD-033 | beneficiary.account_id — required string identifying the saved payee account. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of beneficiary.account_id and reject a wrong JSON type. | Implemented | — |
| FIELD-034 | beneficiary.bank — required string naming the saved payee bank. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of beneficiary.bank and reject a wrong JSON type. | Implemented | — |
| FIELD-035 | beneficiary.name — required string naming the saved payee. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of beneficiary.name and reject a wrong JSON type. | Implemented | — |
| FIELD-036 | merchant — required object describing the card merchant. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of merchant and reject a wrong JSON type. | Implemented | — |
| FIELD-037 | merchant.id — required string identifying the merchant. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of merchant.id and reject a wrong JSON type. | Implemented | — |
| FIELD-038 | merchant.category — required string describing goods or services, e.g. GROCERY. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of merchant.category and reject a wrong JSON type. | Implemented | — |
| FIELD-039 | merchant.country — required string naming the merchant country, e.g. BD. | PS | §7.6 p. 10 | Event admission | Exercise the listed domain of merchant.country and reject a wrong JSON type. | Implemented | — |
| FIELD-040 | A customer’s profile stays fixed throughout the night. | PS | §7.5 p. 10 | Event admission | Repeat profile across logins and compare later feature inputs. | Implemented | — |
| FIELD-041 | Each customer owns exactly one account. | PS | §7.5 p. 10 | schemas/session / storage | Initialize distinct customers and verify the account-owner map. | Implemented | — |
| FIELD-042 | An INTERNAL transfer targets another A- account of this night. | PS | §7.4 p. 9 | Event admission | Transfer to a configured receiver, then to an unknown receiver. | Implemented | — |


## Session configuration

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| CFG-001 | config is the required session initialization object. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config. | Implemented | — |
| CFG-002 | config.night_start is the required simulated start timestamp. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.night_start. | Implemented | — |
| CFG-003 | config.night_end is the required simulated end timestamp. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.night_end. | Implemented | — |
| CFG-004 | config.hold_capacity_per_hour is the required integer analyst limit for an hour. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.hold_capacity_per_hour. | Implemented | — |
| CFG-005 | config.gap_timeout_ms is the required integer wait duration in milliseconds. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.gap_timeout_ms. | Implemented | — |
| CFG-006 | config.accounts is the required array containing every A- account in the night. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.accounts. | Implemented | — |
| CFG-007 | config.accounts[] is the required object describing one opening account. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.accounts[]. | Implemented | — |
| CFG-008 | config.accounts[].account_id is the required string account identifier. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.accounts[].account_id. | Implemented | — |
| CFG-009 | config.accounts[].customer_id is the required string owner identifier. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.accounts[].customer_id. | Implemented | — |
| CFG-010 | config.accounts[].balance is the required opening balance in whole Taka. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.accounts[].balance. | Implemented | — |
| CFG-011 | config.rules is the required initial English ruleset object. | PS | §7.7 p. 10 | schemas/session / session-store | Inspect stored initialization and reject missing or wrongly typed config.rules. | Implemented | — |


## Responses and fact projection

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| RESP-001 | Accept valid events with HTTP 200 and one JSON object. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Check each event kind on its successful path. | Partial — unresolved translations can yield 422 | — |
| RESP-002 | decision is required for every accepted event. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Inspect the key in all valid responses. | Implemented | — |
| RESP-003 | Outgoing decision is APPROVE, HOLD or DECLINE. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Drive one case per outcome. | Implemented | — |
| RESP-004 | Incoming decision is APPROVE. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Exercise both money-in types on frozen and unfrozen accounts. | Implemented | — |
| RESP-005 | Successful non-money events return ACK with reasons ["NONE"], matches [] and actions []. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Assert exact plain ACK shape for every non-money type. | Implemented | — |
| RESP-006 | reason_codes is a required ordered array from matches. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Match two continuing rules and compare array ordering. | Partial — ordered per-match reasons, repetition policy unverified | Repeated reasons, mixed NONE and conflicting decisions are unspecified. |
| RESP-007 | Use ["NONE"] when there is nothing to report. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Exercise default NONE and plain ACK. | Implemented | — |
| RESP-008 | A pipeline reason is returned as a singleton array. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Exercise each of the three bypass/override codes. | Implemented | — |
| RESP-009 | matched_rules contains matching rule IDs in evaluation order. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Shuffle rules and compare IDs with priority/ID order. | Implemented | — |
| RESP-010 | matched_rules is [] when nothing matched. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Force no match on a money-out event. | Implemented | — |
| RESP-011 | matched_rules is [] when evaluation was bypassed. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Compare incoming credit, early decline and ACK. | Implemented | — |
| RESP-012 | actions is required and has zero or one entry. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Trigger multiple freeze requests and verify a single action. | Implemented | — |
| RESP-013 | actions[].type is exactly FREEZE. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Assert the action discriminator. | Implemented | — |
| RESP-014 | actions[].account_id identifies the frozen source. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Check sender and receiver in an internal transfer. | Implemented | — |
| RESP-015 | balance_after is required on money events and is integer available balance after the event. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Check approval, reservation, decline and credit. | Implemented | — |
| RESP-016 | On non-money events balance_after may be omitted or null. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Inspect each ACK for omission or null. | Implemented | — |
| RESP-017 | An event reaching rules returns a facts object even on no match. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Use an empty ruleset and verify {}. | Implemented | — |
| RESP-018 | Echo every built-in or feature read by any enabled live rule. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Stop early and include dependencies from later rules and untouched branches. | Implemented | — |
| RESP-019 | Echo null for a missing projected value. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Read a card-only feature on a transfer. | Implemented | — |
| RESP-020 | Exclude event.* from echoed facts. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Compare a rule using event.amount with the returned key set. | Implemented | — |
| RESP-021 | Exclude facts referenced exclusively by disabled rules. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Toggle one rule and check projection. | Implemented | — |
| RESP-022 | Exclude features that no live rule reads. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Compare full key set with the dependency union. | Implemented | — |
| RESP-023 | An undefined keyword may be omitted or echoed null and is ungraded. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Compile an unsupported window and inspect its projection. | Implemented | — |
| RESP-024 | A response bypassing rules can omit facts or use {}. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Exercise credit, funds bypass and ACK. | Implemented | — |
| RESP-025 | Every money event needs a faithful human-readable string explanation. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Compare explanation with actual facts and final capacity-overridden outcome. | Implemented | — |
| RESP-026 | Explanation wording is unscored. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Vary faithful wording with equal graded fields. | Grader / context | — |
| RESP-027 | Enums use exact uppercase spelling and underscores. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Check every decision, action and reason serialization. | Implemented | — |
| RESP-028 | Unlisted response fields are ignored by grading. | PS | §§8.1–8.2 p. 11 | api/responses / decision pipeline | Add a benign response field in the offline comparator. | Grader / context | — |
| RESP-029 | ACCOUNT_TAKEOVER denotes unauthorized control and outgoing money. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code ACCOUNT_TAKEOVER. | Implemented | — |
| RESP-030 | MULE_ACTIVITY denotes receipt and forwarding of stolen funds. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code MULE_ACTIVITY. | Implemented | — |
| RESP-031 | SOCIAL_ENGINEERING_SCAM denotes a deceived customer initiates payment. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code SOCIAL_ENGINEERING_SCAM. | Implemented | — |
| RESP-032 | CARD_TESTING denotes small trial charges on a stolen card. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code CARD_TESTING. | Implemented | — |
| RESP-033 | DORMANT_REACTIVATION denotes reactivation and draining of an inactive account. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code DORMANT_REACTIVATION. | Implemented | — |
| RESP-034 | NONE denotes nothing to report. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding default and assert the exact code NONE. | Implemented | — |
| RESP-035 | ACCOUNT_FROZEN denotes frozen source. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code ACCOUNT_FROZEN. | Implemented | — |
| RESP-036 | INSUFFICIENT_FUNDS denotes available below amount. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code INSUFFICIENT_FUNDS. | Implemented | — |
| RESP-037 | HOLD_CAPACITY_EXCEEDED denotes exhausted analyst capacity. | PS | §8.3 p. 12 | api/responses / decision pipeline | Drive the corresponding decision and assert the exact code HOLD_CAPACITY_EXCEEDED. | Implemented | — |
| RESP-038 | System reasons are assigned only by the pipeline. | PS | §8.3 p. 12 | api/responses / decision pipeline | Check compiled reason vocabulary excludes all three system codes. | Implemented | — |


## Validation and sequence effects

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| ERR-001 | Errors carry a JSON object with error equal to the exact code. | PS | §8.4 p. 12 | validation/event / BankingSession | Compare status and body independently for all nine cases. | Implemented | — |
| ERR-002 | 400 MALFORMED_JSON for syntactically invalid JSON. | PS | §8.4 p. 12 | validation/event / BankingSession | Send truncated JSON. | Implemented | — |
| ERR-003 | 400 MALFORMED_JSON for a JSON value other than an object. | PS | §8.4 p. 12 | validation/event / BankingSession | Send [], null and a number. | Implemented | — |
| ERR-004 | 400 MISSING_FIELD for an absent required key. | PS | §8.4 p. 12 | validation/event / BankingSession | Remove each required key in its valid context. | Implemented | — |
| ERR-005 | 400 MISSING_FIELD for null in a required non-null field. | PS | §8.4 p. 12 | validation/event / BankingSession | Set each such key to null, and contrast with nullable first_seen. | Implemented | — |
| ERR-006 | 400 INVALID_FIELD for a wrong type or impossible value. | PS | §8.4 p. 12 | validation/event / BankingSession | Exercise fractional amount, unknown rail and malformed timestamp separately. | Implemented | — |
| ERR-007 | 400 UNKNOWN_TYPE for an unknown event name. | PS | §8.4 p. 12 | validation/event / BankingSession | Send an unknown string type. | Implemented | — |
| ERR-008 | 400 UNKNOWN_SESSION before a night has started. | PS | §8.4 p. 12 | validation/event / BankingSession | Submit a valid later event to an unused session. | Implemented | — |
| ERR-009 | 400 UNKNOWN_ACCOUNT for unknown money-event account_id. | PS | §8.4 p. 12 | validation/event / BankingSession | Use an account belonging only to a different session. | Implemented | — |
| ERR-010 | 400 UNKNOWN_ACCOUNT for unknown INTERNAL counterparty.account_id. | PS | §8.4 p. 12 | validation/event / BankingSession | Use an unconfigured destination. | Implemented | — |
| ERR-011 | 409 PAYLOAD_MISMATCH for a differing payload at an occupied seq. | PS | §8.4 p. 12 | validation/event / BankingSession | Change one field on pending and completed duplicates. | Implemented | Payload equality definition unspecified. |
| ERR-012 | 409 STALE_SEQ for an event passed over without processing. | PS | §8.4 p. 12 | validation/event / BankingSession | Send a late copy of an abandoned slot. | Implemented | — |
| ERR-013 | 422 COMPILATION_FAILED only on valid SESSION_START or RULES_UPDATE when compilation fails. | PS | §8.4 p. 12 | validation/event / BankingSession | Inject compiler failure on both types. | Implemented | — |
| ERR-014 | A 400 changes no logical night state. | PS | §8.4 p. 12 | validation/event / BankingSession | Compare balances, rules, cursor and history before/after rejection. | Implemented | — |
| ERR-015 | A 400 is never stored. | PS | §8.4 p. 12 | validation/event / BankingSession | Check journal and reply cache after rejection. | Implemented | — |
| ERR-016 | A 400 leaves the sequence turn available. | PS | §8.4 p. 12 | validation/event / BankingSession | Retry a corrected payload at the rejected seq. | Implemented | — |
| ERR-017 | The valid replacement for a 400 may never arrive. | PS | §8.4 p. 12 | validation/event / BankingSession | Reject the missing slot and continue past its timeout. | Implemented | — |
| ERR-018 | Invalid grader cases each have one problem. | PS | §8.4 p. 12 | validation/event / BankingSession | Generate one mutation per validation test. | Grader / context | Priority for simultaneous faults is unspecified. |


## Ruleset structure and execution

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| DSL-001 | ruleset.version is a string used for logs only. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Rename a version without changing a decision. | Implemented | — |
| DSL-002 | ruleset.default is a required object. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Decode both incoming ruleset locations. | Implemented | — |
| DSL-003 | default.decision is the fallback decision when no rule matches. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Use a non-APPROVE default on empty matches. | Implemented | — |
| DSL-004 | default.reason is the reason when no rule matches. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Use a non-NONE default on empty matches. | Implemented | — |
| DSL-005 | ruleset.rules is an array of rule objects. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Decode empty and multi-rule arrays on start and update. | Implemented | — |
| DSL-006 | rules[].id is a unique string within the ruleset and echoed for matches. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Install distinct IDs and inspect matches. | Implemented | — |
| DSL-007 | rules[].priority is an integer and lower evaluates first. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Shuffle high and low priorities. | Implemented | — |
| DSL-008 | Equal priorities break ties by ascending Unicode code point of id. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Use tied IDs whose UTF-16 and code-point sort orders differ. | Implemented | — |
| DSL-009 | rules[].enabled is Boolean. Skip a false rule completely. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Disable the only matching rule and check dependencies. | Implemented | — |
| DSL-010 | rules[].text supplies the complete English rule. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile an English-only rule without a condition in the request. | Partial — finite phrase families | — |
| DSL-011 | compiled.id preserves the input rule identifier. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compare AST ID with input. | Implemented | — |
| DSL-012 | compiled.when is the condition tree. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Inspect nested tree shape. | Implemented | — |
| DSL-013 | compiled.then contains decision, reason and freeze behavior. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compare the typed outcome object. | Implemented | — |
| DSL-014 | then.decision is APPROVE, HOLD or DECLINE. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile each decision phrase. | Implemented | — |
| DSL-015 | then.reason is a fraud family or NONE. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile each of the six spoken reason phrases. | Implemented | — |
| DSL-016 | then.freeze may be true only on DECLINE. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile a declining freeze rule and a plain hold. | Implemented | — |
| DSL-017 | Omitted freeze phrase means false. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Assert no action for plain DECLINE. | Implemented | — |
| DSL-018 | compiled.stop is a Boolean given explicitly in the text. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile continue and stop variants. | Implemented | — |
| DSL-019 | A matching stop prevents later rules from being evaluated. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Follow a matching stop with another matching rule. | Implemented | — |
| DSL-020 | An unmatched stop does not end evaluation. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Follow a false stop condition with a true rule. | Implemented | — |
| DSL-021 | A successful update replaces the entire live ruleset for subsequent events. | RL | §1 p. 3 | rule-compiler / rule-engine | Remove an old rule and reuse an ID with a new threshold. | Implemented | — |
| DSL-022 | Each event uses start rules or the latest preceding successful update. | RL | §1 p. 3 | rule-compiler / rule-engine | Sequence payments before and after an update. | Implemented | — |
| DSL-023 | Rulesets have exactly the declared fields and valid values. Extra ruleset validation is unnecessary. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Generate valid cases from the wire structure. | Grader / context | — |
| DSL-024 | Condition nesting is at most five levels. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile a five-level group and evaluate both truth outcomes. | Implemented | — |
| DSL-025 | Features cannot be declared by a ruleset. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Select a catalogue keyword without any feature declaration. | Implemented | — |
| DSL-026 | Every spoken text has one intended translation. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile multiple equivalent paraphrases to the same tree. | Partial — hidden paraphrases unverified | — |
| DSL-027 | Undefined concepts can be deliberately mentioned in otherwise valid rules. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Compile an unsupported window as a missing fact. | Partial — known undefined concepts and window patterns | — |
| DSL-028 | After multiple matches the pipeline needs one final rule decision. | RL | §§1.1–1.2 pp. 3–4 | rule-compiler / rule-engine | Use conflicting continuing decisions and obtain expected result before fixing the oracle. | Partial — first matching decision is provisional | No decision aggregation rule is published. |


## Condition grammar and operators

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| COND-001 | A leaf contains fact (keyword), op (operator) and value (typed operand). | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Inspect a compiled comparison leaf. | Implemented | — |
| COND-002 | all accepts an array of child conditions and requires every child true. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Evaluate mixed and all-true children. | Implemented | — |
| COND-003 | An empty all is true. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Evaluate all([]). | Implemented | — |
| COND-004 | any accepts an array and requires at least one true child. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Evaluate mixed and all-false children. | Implemented | — |
| COND-005 | An empty any is false. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Evaluate any([]). | Implemented | — |
| COND-006 | not accepts one condition and inverts the whole child. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Negate a nested all group. | Implemented | — |
| COND-007 | Every condition has exactly one Boolean result without throwing. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Exercise wrong types and undefined paths under nesting. | Implemented | — |
| COND-008 | eq compares equal values of the same JSON type. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Check Boolean true versus numeric 1. | Implemented | — |
| COND-009 | neq compares unequal values of the same JSON type. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Check different strings and unlike types. | Implemented | — |
| COND-010 | gt compares a numeric fact strictly greater than an integer. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Test threshold −1, equal and +1. | Implemented | — |
| COND-011 | gte compares a numeric fact greater than or equal to an integer. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Check equality passes. | Implemented | — |
| COND-012 | lt compares a numeric fact strictly less than an integer. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Check equality fails. | Implemented | — |
| COND-013 | lte compares a numeric fact less than or equal to an integer. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Check equality passes. | Implemented | — |
| COND-014 | in checks type-sensitive equality with an array element. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Use a mixed list with numeric and string lookalikes. | Implemented | — |
| COND-015 | not_in requires no equal element. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Compare singleton and mixed lists. | Implemented | — |
| COND-016 | Empty in is false for a present fact. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Use empty list with a present integer. | Implemented | — |
| COND-017 | Empty not_in is true for a present compatible fact. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Compare a present integer with a missing fact. | Implemented | — |
| COND-018 | contains_any uses Unicode NFC normalization on both sides. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Compare composed and decomposed strings. | Implemented | — |
| COND-019 | contains_any lowercases both sides before substring search. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Match mixed case inside a longer memo. | Implemented | — |
| COND-020 | contains_any on a non-string fact is false. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Use a numeric fact. | Implemented | — |
| COND-021 | contains_any with an empty list is false. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Use a present memo and []. | Implemented | — |
| COND-022 | contains_any with an empty-string element matches every present string. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Include the empty memo as a case. | Implemented | — |
| COND-023 | is_missing ignores its value and tests absent or null. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Vary the ignored value. | Implemented | — |
| COND-024 | Every operator except is_missing returns false for missing or null, including neq and not_in. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Run each operator against absent and null operands. | Implemented | — |
| COND-025 | A leaf with incompatible fact/value types returns false. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Compare a numeric string with an integer range. | Implemented | — |
| COND-026 | An enclosing not turns a false missing-value comparison into true. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Negate a missing neq leaf. | Implemented | — |
| COND-027 | Strings compare exactly for equality, preserving case and spaces. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Compare Cash with cash and with trailing space. | Implemented | — |
| COND-028 | Booleans are distinct from numbers. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Evaluate official counterparty.is_new eq 1 on a new payee. | Implemented | — |
| COND-029 | Numeric facts and rule literals are whole numbers and may exceed 32 bits. | RL | §§1.3–1.4 pp. 4–5 | rule-compiler / rule-engine | Compare values above 2147483647. | Implemented | Official maximum precision is unspecified. |
| COND-030 | Read event fields by dotted path on the current event. | RL | §1.5 p. 5 | rule-compiler / rule-engine | Resolve event.customer.segment on successive events. | Implemented | Whether unpublished paths are addressable is unclear. |
| COND-031 | Absent or null paths are missing. | RL | §1.5 p. 5 | rule-compiler / rule-engine | Look up a missing and a null memo. | Implemented | — |
| COND-032 | An empty string is present. | RL | §1.5 p. 5 | rule-compiler / rule-engine | Test is_missing on memo = empty string. | Implemented | — |
| COND-033 | Array elements cannot be addressed by path. | RL | §1.5 p. 5 | rule-compiler / rule-engine | Attempt an indexed event path. | Implemented | — |
| COND-034 | Inapplicable facts are missing. | RL | §1.4 p. 5 | rule-compiler / rule-engine | Read merchant category on TRANSFER. | Implemented | — |
| COND-035 | condition.fact is the keyword naming the fact. | RL | §§1.1, 1.3 pp. 3–4 | rule-compiler / rule-engine | Inspect the fact property of a compiled leaf. | Implemented | — |
| COND-036 | condition.op is the operator naming the comparison. | RL | §§1.1, 1.3 pp. 3–4 | rule-compiler / rule-engine | Inspect the op property of a compiled leaf. | Implemented | — |
| COND-037 | condition.value is the JSON operand with the specified literal type. | RL | §§1.1, 1.3 pp. 3–4 | rule-compiler / rule-engine | Inspect the value property of a compiled leaf. | Implemented | — |
| COND-038 | contains_any takes an array of strings and succeeds when any one element is a substring. | RL | §1.4 p. 5 | rule-compiler / rule-engine | Use a two-item list with only a later element present in the middle of the memo. | Implemented | — |


## Spoken rule conventions

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| EN-001 | Outcomes may precede or follow conditions. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Translate condition-first and outcome-first versions. | Implemented | — |
| EN-002 | A rule may span one or two sentences. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Move the stop phrase to a second sentence. | Implemented | — |
| EN-003 | Resolve semantic descriptions to keywords. Text does not use code names or IDs. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Translate a paraphrase without identifiers. | Partial — finite phrase families | See RULE_COMPILER_DESIGN.md for free wording and quoted literal coverage. |
| EN-004 | Outgoing payment descriptions specify transfers, MFS cash-outs, card payments and bill payments. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile the four-kind phrase to an outgoing feature. | Implemented | — |
| EN-005 | Numbers use exact signed digits without rounding, separators or abbreviations. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile -5, 60 and 50000 as written. | Implemented | — |
| EN-006 | Taka or minutes may follow numeric literals. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compare typed literals with and without units. | Implemented | — |
| EN-007 | Open text values use double quotes and retain case, spacing and Bangla. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile a quoted memo with spaces and a conjunction. | Partial — embedded quote convention unspecified | See RULE_COMPILER_DESIGN.md for free wording and quoted literal coverage. |
| EN-008 | Published enum values may be spoken in uniquely identifying plain words. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Map elderly, RTGS and aged 60 or more to their wire values. | Partial — supported enum paraphrases | See RULE_COMPILER_DESIGN.md for free wording and quoted literal coverage. |
| EN-009 | Boolean and null literals retain type. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Inspect true, false and null AST leaves. | Implemented | — |
| EN-010 | Cross-type literals name their type explicitly. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Distinguish the number 1 from the string "7000". | Implemented | — |
| EN-011 | Boundaries use precise phrases. Vague terms over, under, above, below, up to, within, between, around and about are excluded. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Check generated grammar corpus for exact threshold phrases. | Grader / context | — |
| EN-012 | Negation covers the entire explicitly scoped group once. Unless is excluded. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile a negated either/or group. | Implemented | — |
| EN-013 | Lists include all elements in order, including a singleton. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile a one-country exclusion and a multi-country list. | Implemented | — |
| EN-014 | Empty lists and groups are stated explicitly together with their result. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile empty in, any and all examples. | Implemented | — |
| EN-015 | Nested grouping is explicit via both/and, either/or, all of these, any one of these or an enumerated list. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compare all(A,any(B,C)) with any(all(A,B),C). | Implemented | — |
| EN-016 | Every component is spoken and there are no additional conditions or purpose clauses. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Ensure exactly the spoken leaves enter the AST. | Implemented | — |
| EN-017 | Enforce rule text even when reason or memo suggests a different check. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Use misleading memo wording and inspect unchanged rule. | Implemented | — |
| EN-018 | The outcome is stated completely once, even when equal to the default. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Compile an explicit approve matching its default. | Implemented | — |
| EN-019 | Outcome verbs exclude stop, block, reject, flag and allow. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Check the generated outcome corpus against the published vocabulary. | Grader / context | — |
| EN-020 | “X or more / at least X” expresses gte. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits gte for the quoted wording. | Implemented | — |
| EN-021 | “X or less / no more than X” expresses lte. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits lte for the quoted wording. | Implemented | — |
| EN-022 | “more than X” expresses gt. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits gt for the quoted wording. | Implemented | — |
| EN-023 | “less than X” expresses lt. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits lt for the quoted wording. | Implemented | — |
| EN-024 | “is not equal to / is something other than” expresses neq. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits neq for the quoted wording. | Implemented | — |
| EN-025 | “it is not the case that” expresses not. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits not for the quoted wording. | Implemented | — |
| EN-026 | “is missing or null” expresses is_missing. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits is_missing for the quoted wording. | Implemented | — |
| EN-027 | “is one of” expresses in. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits in for the quoted wording. | Implemented | — |
| EN-028 | “is none of” expresses not_in. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits not_in for the quoted wording. | Implemented | — |
| EN-029 | “contains any of these, ignoring case” expresses contains_any. | RL | §1.7 pp. 7–8 | rule-compiler / rule-engine | Assert the compiler emits contains_any for the quoted wording. | Implemented | — |
| EN-030 | Outcome keyword APPROVE corresponds to “approve it”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert APPROVE in the outcome or control flag. | Implemented | — |
| EN-031 | Outcome keyword HOLD corresponds to “hold it (for the analysts)”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert HOLD in the outcome or control flag. | Implemented | — |
| EN-032 | Outcome keyword DECLINE corresponds to “decline it”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert DECLINE in the outcome or control flag. | Implemented | — |
| EN-033 | Outcome keyword ACCOUNT_TAKEOVER corresponds to “as an account takeover”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert ACCOUNT_TAKEOVER in the outcome or control flag. | Implemented | — |
| EN-034 | Outcome keyword MULE_ACTIVITY corresponds to “as mule activity”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert MULE_ACTIVITY in the outcome or control flag. | Implemented | — |
| EN-035 | Outcome keyword SOCIAL_ENGINEERING_SCAM corresponds to “as a social engineering scam”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert SOCIAL_ENGINEERING_SCAM in the outcome or control flag. | Implemented | — |
| EN-036 | Outcome keyword CARD_TESTING corresponds to “as card testing”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert CARD_TESTING in the outcome or control flag. | Implemented | — |
| EN-037 | Outcome keyword DORMANT_REACTIVATION corresponds to “as a dormant reactivation”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert DORMANT_REACTIVATION in the outcome or control flag. | Implemented | — |
| EN-038 | Outcome keyword NONE corresponds to “with no fraud reason”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert NONE in the outcome or control flag. | Implemented | — |
| EN-039 | Outcome keyword freeze corresponds to “freeze the account”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert freeze in the outcome or control flag. | Implemented | — |
| EN-040 | Outcome keyword stop corresponds to “don’t check any further rules”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert stop in the outcome or control flag. | Implemented | — |
| EN-041 | Outcome keyword continue corresponds to “keep checking the rest”. | RL | §1.7 p. 8, §2 p. 15 | rule-compiler / rule-engine | Translate the phrase and assert continue in the outcome or control flag. | Implemented | — |


## Compiler examples and fallback

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| COMP-001 | R-1 R-ATO-02 means all(sim-swap minutes ≤60, new payee, any(amount ≥50000, prior out_count_10m ≥1)), then DECLINE/ACCOUNT_TAKEOVER/freeze/stop. | RL | §1.7 p. 8 | rule-compiler / rule-engine | Compare the compiled R-1 tree against the annotated example. | Implemented | — |
| COMP-002 | R-2 R-ATO-02 has the identical tree despite outcome-first wording. | RL | §1.7 p. 8 | rule-compiler / rule-engine | Compile both versions and compare typed trees. | Implemented | — |
| COMP-003 | R-2 R-ATO-03 means all(failed_logins_45m ≥2, sim-swap minutes ≤60), then HOLD/ACCOUNT_TAKEOVER/no freeze/continue. | RL | §1.7 p. 8 | rule-compiler / rule-engine | Compare the compiled tree and apply it to seq 6. | Implemented | — |
| COMP-004 | Compilation success replies with plain ACK. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Compile enabled rules at start and update. | Implemented | — |
| COMP-005 | A failed compilation consumes its sequence slot. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Fail start and update, then process seq+1. | Implemented | — |
| COMP-006 | A duplicate failed compilation replays the original 422. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Repeat failed start and failed update after restart. | Implemented | — |
| COMP-007 | Failed start preserves the session, config and accounts. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Inject failed start and inspect opening state. | Implemented | — |
| COMP-008 | Failed start installs no rules and retains the supplied default. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Inspect active snapshot after 422. | Implemented | — |
| COMP-009 | Every event reaching rules after failed start gets that default until replacement. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Submit a payment after failed start. | Implemented | — |
| COMP-010 | Failed update leaves the entire previous ruleset active. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Fail a replacement and evaluate the old rule. | Implemented | — |
| COMP-011 | Expected response to a valid spoken ruleset is always ACK. A 422 loses that event’s checks. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Score a 422 against the expected ACK. | Grader / context | — |
| COMP-012 | Later events are graded against correctly compiled rules after a translation failure. | RL | §1.8 p. 9 | rule-compiler / rule-engine | Score a fallback decision against the correct rule’s decision. | Grader / context | — |


## Event-type vocabulary

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| TYPE-001 | “login” identifies LOGIN. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to LOGIN in a filter. | Implemented | — |
| TYPE-002 | “device change” identifies DEVICE_CHANGE. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to DEVICE_CHANGE in a filter. | Implemented | — |
| TYPE-003 | “SIM swap” identifies SIM_SWAP. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to SIM_SWAP in a filter. | Implemented | — |
| TYPE-004 | “password reset” identifies PASSWORD_RESET. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to PASSWORD_RESET in a filter. | Implemented | — |
| TYPE-005 | “beneficiary add” identifies BENEFICIARY_ADD. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to BENEFICIARY_ADD in a filter. | Implemented | — |
| TYPE-006 | “transfer” identifies TRANSFER. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to TRANSFER in a filter. | Implemented | — |
| TYPE-007 | “MFS cash-out” identifies MFS_CASHOUT. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to MFS_CASHOUT in a filter. | Implemented | — |
| TYPE-008 | “card payment” identifies CARD_TXN. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to CARD_TXN in a filter. | Implemented | — |
| TYPE-009 | “bill payment” identifies BILL_PAY. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to BILL_PAY in a filter. | Implemented | — |
| TYPE-010 | “salary credit” identifies SALARY_CREDIT. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to SALARY_CREDIT in a filter. | Implemented | — |
| TYPE-011 | “incoming remittance” identifies REMITTANCE_IN. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to REMITTANCE_IN in a filter. | Implemented | — |
| TYPE-012 | “analyst verdict” identifies ANALYST_VERDICT. | RL | §2 p. 9 | rule-compiler / rule-engine | Resolve the spoken event name to ANALYST_VERDICT in a filter. | Implemented | — |


## Event-field keywords

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| PATH-001 | event.type reads the current event-type name. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.type from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-002 | event.amount reads the positive integer in whole Taka. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.amount from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-003 | event.account_id reads the string identifying the customer’s own configured A- account. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.account_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-004 | event.customer.id reads the C- customer identifier string. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-005 | event.customer.segment reads the enum STUDENT, SALARIED, BUSINESS, ELDERLY, EXPAT_FAMILY or GENERAL. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.segment from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-006 | event.customer.age_band reads the string enum 18-25, 26-35, 36-45, 46-59 or 60+. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.age_band from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-007 | event.customer.account_age_days reads the integer days since account opening. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.account_age_days from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-008 | event.customer.last_active_days reads the integer days since activity before this night. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.last_active_days from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-009 | event.customer.avg_monthly_out reads the integer average monthly outgoing Taka, possibly zero. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.avg_monthly_out from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-010 | event.customer.home_geo reads the string naming the usual city or district. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.customer.home_geo from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-011 | event.geo reads the string naming a city or district. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.geo from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-012 | event.device_id reads the string naming the device used. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.device_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-013 | event.rail reads the enum NPSB, BEFTN, RTGS or INTERNAL. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.rail from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-014 | event.memo reads the free-text string in Bangla, Banglish, English or a mixture, usable as data only. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.memo from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-015 | event.counterparty.account_id reads the string identifying the payee, A- at this bank or X- external. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.counterparty.account_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-016 | event.counterparty.bank reads the string naming the payee bank. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.counterparty.bank from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-017 | event.counterparty.name reads the free-text string naming the payee. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.counterparty.name from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-018 | event.counterparty.first_seen reads the required YYYY-MM-DD first-payment date for this customer and payee, or null for never. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.counterparty.first_seen from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-019 | event.agent_id reads the string identifying the cash-out agent. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.agent_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-020 | event.card_id reads the string identifying the card. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.card_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-021 | event.merchant.id reads the string identifying the merchant. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.merchant.id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-022 | event.merchant.category reads the string describing goods or services, e.g. GROCERY. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.merchant.category from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-023 | event.merchant.country reads the string naming the merchant country, e.g. BD. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.merchant.country from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-024 | event.entry_mode reads the enum ONLINE or POS. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.entry_mode from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-025 | event.biller_category reads the string naming a bill classification, e.g. ELECTRICITY. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.biller_category from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-026 | event.source reads the string naming the salary payer. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.source from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-027 | event.source_country reads the string naming the remittance origin. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.source_country from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-028 | event.success reads the Boolean login result. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.success from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-029 | event.old_device_id reads the string naming the prior device. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.old_device_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-030 | event.new_device_id reads the string naming the replacement device. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.new_device_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-031 | event.method reads the open string naming the reset method, e.g. SMS_OTP or CALL_CENTER. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.method from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-032 | event.beneficiary.account_id reads the string identifying the saved payee account. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.beneficiary.account_id from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-033 | event.beneficiary.bank reads the string naming the saved payee bank. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.beneficiary.bank from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-034 | event.beneficiary.name reads the string naming the saved payee. | RL | §2 p. 10 | rule-compiler / rule-engine/facts | Read event.beneficiary.name from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-035 | event.ref_seq reads the integer referencing an earlier event in the same night. | RL | §2 p. 11 | rule-compiler / rule-engine/facts | Read event.ref_seq from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |
| PATH-036 | event.verdict reads the enum FRAUD or LEGIT. | RL | §2 p. 11 | rule-compiler / rule-engine/facts | Read event.verdict from a matching event and compare its typed value with the request. Exercise absence on another type where applicable. | Implemented | — |


## Built-in facts

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| FACT-001 | account.balance — Integer available balance immediately before money-out event. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Set pre-event available to 900 after a reserve and verify 900 before the next spend. | Implemented | — |
| FACT-002 | txn.hour — Integer Dhaka hour of ts, 0–23, money out. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Check 23:59:59 and 00:00:00 Dhaka produce 23 and 0. | Implemented | — |
| FACT-003 | txn.geo_is_home — Boolean exact geo == customer.home_geo on money out carrying geo. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Test matching geo, a different case, and missing geo on CARD_TXN. | Implemented | — |
| FACT-004 | txn.amount_pct_of_monthly_avg — Integer floor(amount × 100 / max(1, avg_monthly_out)), money out. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | With monthly average 0 and amount 3 expect 300. With average 7 and amount 2 expect 28. | Implemented | — |
| FACT-005 | counterparty.is_new — On TRANSFER, Boolean first_seen is null. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Compare first_seen=null, a real date and a non-transfer. | Implemented | — |
| FACT-006 | counterparty.first_seen_days — On TRANSFER, Dhaka calendar date difference from first_seen, missing if null. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Cross Dhaka midnight by one second and expect 1 calendar day. | Implemented | — |
| FACT-007 | counterparty.confirmed_fraud — On TRANSFER, Boolean payee previously identified by a FRAUD verdict on a transfer in this night. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Compare before and after FRAUD on a transfer to the same payee from a second sender. | Implemented | — |
| FACT-008 | counterparty.mins_since_beneficiary_add — On TRANSFER, floor elapsed minutes since last add by same customer of same beneficiary account, missing if never. | RL | §1.5 pp. 5–6, §2 p. 11 | rule-compiler / rule-engine/facts | Add the same payee twice, then query at +119 seconds after the last add and expect 1. | Implemented | — |


## Historical feature semantics

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| HIST-001 | Use only earlier valid events processed in this night, in seq order. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Interleave another session with the same keys. | Implemented | — |
| HIST-002 | History includes events regardless of decision. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Count an earlier declined payment. | Implemented | — |
| HIST-003 | Invalid events contribute nothing. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Inject a 400 within a counting window. | Implemented | — |
| HIST-004 | Duplicates contribute once. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Duplicate a qualifying event before computing a count. | Implemented | — |
| HIST-005 | Lost events contribute nothing. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Abandon a slot and inspect the next count. | Implemented | — |
| HIST-006 | New rules see history from before replacement. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Install a previously unread feature after qualifying events. | Implemented | — |
| HIST-007 | A replacement cannot change past decisions. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Replay a payment under a new ruleset. | Implemented | — |
| HIST-008 | Match historical and current events by the feature’s specified key. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Vary only the device, customer, account, card or payee key. | Implemented | — |
| HIST-009 | A missing current key yields missing even for a count. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Read a card count on an event without card_id. | Implemented | — |
| HIST-010 | A past event missing the key never counts. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Compare events with and without the matching device. | Implemented | — |
| HIST-011 | Window bounds include both endpoints in event time. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Compare t−W−1s, t−W and current-inclusive t. | Implemented | — |
| HIST-012 | Whole minutes since an event round down. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Exercise 59, 60 and 61 elapsed seconds. | Implemented | — |
| HIST-013 | Unsupported windows or concepts are missing. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Compare an allowed window with an adjacent unsupported one. | Partial — known undefined concepts and window patterns | — |
| HIST-014 | Only compute features when the event reaches rule evaluation. | RL | §1.6 p. 6 | rule-compiler/features / storage/feature-history / feature-engine/history | Check incoming and early declines have no projected features. | Implemented | — |
| HIST-015 | Use the event’s own ts for LOGIN history. | PS | §7.3 p. 9 | rule-compiler/features / storage/feature-history / feature-engine/history | Delay received_at across a window boundary and check the LOGIN-derived fact. | Implemented | — |
| HIST-016 | Use the event’s own ts for SIM_SWAP history. | PS | §7.3 p. 9 | rule-compiler/features / storage/feature-history / feature-engine/history | Delay received_at across a window boundary and check the SIM_SWAP-derived fact. | Implemented | — |
| HIST-017 | Use the event’s own ts for DEVICE_CHANGE history. | PS | §7.3 p. 9 | rule-compiler/features / storage/feature-history / feature-engine/history | Delay received_at across a window boundary and check the DEVICE_CHANGE-derived fact. | Implemented | — |
| HIST-018 | Use the event’s own ts for PASSWORD_RESET history. | PS | §7.3 p. 9 | rule-compiler/features / storage/feature-history / feature-engine/history | Delay received_at across a window boundary and check the PASSWORD_RESET-derived fact. | Implemented | — |
| HIST-019 | Use the event’s own ts for BENEFICIARY_ADD history. | PS | §7.3 p. 9 | rule-compiler/features / storage/feature-history / feature-engine/history | Delay received_at across a window boundary and check the BENEFICIARY_ADD-derived fact. | Implemented | — |
| HIST-020 | Include the current observation only in the definitions that explicitly include it, and only when it qualifies. | RL | §1.6 p. 6; §2 pp. 11–15 | rule-compiler/features / storage/feature-history / feature-engine/history | Compare out_sum_30m with out_sum_30m_inc at the same event. | Implemented | — |
| HIST-021 | Distinct aggregations distinguish values of different JSON types. | RL | §1.6 p. 6; §2 pp. 11–15 | rule-compiler/features / storage/feature-history / feature-engine/history | Count distinct fixture values with equal textual forms and different types in a feature-unit test. | Implemented | — |
| HIST-022 | Sum features skip qualifying events with no amount. | RL | §1.6 p. 6; §2 pp. 11–15 | rule-compiler/features / storage/feature-history / feature-engine/history | Sum transfers and logins of one customer; verify login adds zero. | Implemented | — |
| HIST-023 | Latest-value features select the latest qualifying event even if its selected field is absent. | RL | §1.6 p. 6; §2 pp. 11–15 | rule-compiler/features / storage/feature-history / feature-engine/history | Follow a transfer with memo by one without; assert last_memo is missing. | Implemented | — |


## Historical feature keywords

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| FEAT-001 | f.agents_90m — Number of different values of event.agent_id (values of different types differ) among the earlier MFS cash-outs (MFS_CASHOUT) of the same account (account_id), whose time is in the 90 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | RL | §2 p. 11 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.agents_90m. Include one qualifying current event and compare lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-002 | f.bills_20m — Number of earlier bill payments (BILL_PAY) of the same account (account_id), whose time is in the 20 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 11 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.bills_20m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-003 | f.card_30m — Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 11 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.card_30m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-004 | f.card_cnt_5m — Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 5 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.card_cnt_5m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-005 | f.card_count_10m — Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.card_count_10m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-006 | f.card_max_120m — Largest event.amount among the earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 120 minutes before this event (both ends of the window included). The current event also counts if it qualifies. Missing if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.card_max_120m. Include one qualifying current event and compare lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-007 | f.card_max_30m — Largest event.amount among the earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. Missing if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.card_max_30m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-008 | f.card_txn_15m — Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 15 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.card_txn_15m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-009 | f.cash_count_60m — Number of earlier MFS cash-outs (MFS_CASHOUT) of the same customer (customer.id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.cash_count_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-010 | f.cash_max_45m — Largest event.amount among the earlier MFS cash-outs (MFS_CASHOUT) of the same account (account_id), whose time is in the 45 minutes before this event (both ends of the window included). The current event does not count. Missing if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.cash_max_45m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-011 | f.cashouts_10m — Number of earlier MFS cash-outs (MFS_CASHOUT) of the same account (account_id), whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.cashouts_10m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-012 | f.cp_senders_30m — Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.cp_senders_30m. Include one qualifying current event and compare lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-013 | f.cust_amt_60m — Sum of event.amount over the earlier transfers or logins (TRANSFER, LOGIN) of the same customer (customer.id), whose time is in the 60 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.cust_amt_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-014 | f.dev_big_60m — Number of earlier transfers or MFS cash-outs (TRANSFER, MFS_CASHOUT) of the same device (device_id) whose event.amount is at least 10000, whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.dev_big_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-015 | f.dev_fail_30m — Number of earlier logins (LOGIN) of the same device (device_id) whose event.success equals false, whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 12 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.dev_fail_30m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-016 | f.dev_people_60m — Number of different values of event.customer.id (values of different types differ) among the earlier logins or transfers (LOGIN, TRANSFER) of the same device (device_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.dev_people_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-017 | f.devices_60m — Number of different values of event.device_id (values of different types differ) among the earlier logins (LOGIN) of the same customer (customer.id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.devices_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-018 | f.failed_25m — Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the 25 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.failed_25m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-019 | f.failed_logins_20m — Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the 20 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.failed_logins_20m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-020 | f.failed_logins_30m — Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.failed_logins_30m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-021 | f.failed_logins_45m — Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the 45 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.failed_logins_45m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-022 | f.failed_logins_60m — Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.failed_logins_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-023 | f.last_memo — The event.memo of the latest earlier event among the transfers (TRANSFER) of the same account (account_id). Missing if there is none, or if that event has no event.memo. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.last_memo. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-024 | f.last_out_memo — The event.memo of the latest earlier event among the transfers or MFS cash-outs (TRANSFER, MFS_CASHOUT) of the same account (account_id). Missing if there is none, or if that event has no event.memo. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.last_out_memo. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-025 | f.last_reset_method — The event.method of the latest earlier event among the password resets (PASSWORD_RESET) of the same customer (customer.id). Missing if there is none, or if that event has no event.method. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.last_reset_method. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-026 | f.mins_since_device_change — Whole minutes, rounded down, from the latest earlier event among the device changes (DEVICE_CHANGE) of the same customer (customer.id) to this event. Missing if there is none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.mins_since_device_change. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-027 | f.mins_since_fail — Whole minutes, rounded down, from the latest earlier event among the logins (LOGIN) of the same customer (customer.id) whose event.success equals false to this event. Missing if there is none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.mins_since_fail. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-028 | f.mins_since_login — Whole minutes, rounded down, from the latest earlier event among the logins (LOGIN) of the same customer (customer.id) whose event.success equals true to this event. Missing if there is none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.mins_since_login. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-029 | f.mins_since_out — Whole minutes, rounded down, from the latest earlier event among the transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id) to this event. Missing if there is none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.mins_since_out. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-030 | f.mins_since_reset — Whole minutes, rounded down, from the latest earlier event among the password resets (PASSWORD_RESET) of the same customer (customer.id) to this event. Missing if there is none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.mins_since_reset. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-031 | f.mins_since_sim_swap — Whole minutes, rounded down, from the latest earlier event among the SIM swaps (SIM_SWAP) of the same customer (customer.id) to this event. Missing if there is none. | RL | §2 p. 13 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.mins_since_sim_swap. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-032 | f.new_device — The event.new_device_id of the latest earlier event among the device changes (DEVICE_CHANGE) of the same customer (customer.id). Missing if there is none, or if that event has no event.new_device_id. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.new_device. Vary latest and older matches and verify missing when no match. | Implemented | — |
| FEAT-033 | f.out_cnt_60m — Number of earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_cnt_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-034 | f.out_count_10m — Number of earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_count_10m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-035 | f.out_count_15m — Number of earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 15 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_count_15m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-036 | f.out_count_20m — Number of earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 20 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_count_20m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-037 | f.out_count_25m — Number of earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 25 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_count_25m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-038 | f.out_count_30m — Number of earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_count_30m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-039 | f.out_new_sum_90m — Sum of event.amount over the earlier transfers (TRANSFER) of the same account (account_id) whose event.counterparty.first_seen is missing or null, whose time is in the 90 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_new_sum_90m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-040 | f.out_sum_30m_inc — Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 30 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event also counts if it qualifies. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_sum_30m_inc. Include one qualifying current event and compare lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-041 | f.out_sum_15m — Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 15 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_sum_15m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-042 | f.out_sum_30m — Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 30 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_sum_30m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-043 | f.out_sum_60m — Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 60 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_sum_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-044 | f.out_sum_90m — Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 90 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.out_sum_90m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-045 | f.payers_60m — Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.payers_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-046 | f.senders_15m — Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 15 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.senders_15m. Include one qualifying current event and compare lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-047 | f.senders_to_cp_60m — Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.senders_to_cp_60m. Include one qualifying current event and compare lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-048 | f.small_card_10m — Number of earlier card payments (CARD_TXN) of the same card (card_id) whose event.amount is at most 100, whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | RL | §2 p. 14 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.small_card_10m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |
| FEAT-049 | f.tr_max_60m — Largest event.amount among the earlier transfers (TRANSFER) of the same account (account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. Missing if none. | RL | §2 p. 15 | rule-compiler/features / storage/feature-history / feature-engine/history | Assert f.tr_max_60m. Exclude the current event and compare exact lower-bound, out-of-window and wrong-key cases. | Implemented | — |


## Ledger and decision pipeline

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| BANK-001 | Only SALARY_CREDIT and REMITTANCE_IN are money-in. All other amount-bearing types are money-out. | PS | §10.1 p. 13 | Banking / ledger | Classify each of the six amount-bearing types. | Implemented | — |
| BANK-002 | Each A- account opens with its configured balance. | PS | §10.1 p. 13 | Banking / ledger | Query two initialized accounts with different openings. | Implemented | — |
| BANK-003 | Available = opening + credits − settled debits − outstanding reservations. | PS | §10.1 p. 13 | Banking / ledger | Reconcile the account after a mix of all three. | Implemented | — |
| BANK-004 | APPROVE on outgoing money debits principal once. | PS | §10.1 p. 13 | Banking / ledger | Retry an approved payment and inspect the next balance. | Implemented | — |
| BANK-005 | HOLD reserves principal and immediately lowers available funds. | PS | §10.1 p. 13 | Banking / ledger | Attempt to spend the reserved amount before verdict. | Implemented | — |
| BANK-006 | DECLINE leaves balances unchanged. | PS | §10.1 p. 13 | Banking / ledger | Compare sender funds around a decline. | Implemented | — |
| BANK-007 | Approved INTERNAL transfer credits the receiving account immediately. | PS | §10.1 p. 13 | Banking / ledger | Spend credited funds in the next receiver event. | Implemented | — |
| BANK-008 | Held INTERNAL transfer defers receiver credit until LEGIT. | PS | §10.1 p. 13 | Banking / ledger | Check receiver before verdict and after capture. | Implemented | — |


## Decision precedence

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| PIPE-001 | Step 1 credits money-in, replies APPROVE/NONE and bypasses rules. | PS | §10.2 p. 13 | Decision pipeline | Credit a frozen account under an always-decline rule. | Implemented | — |
| PIPE-002 | Step 2 declines frozen sources with ACCOUNT_FROZEN before checking funds. | PS | §10.2 p. 13 | Decision pipeline | Use a frozen source with insufficient funds. | Implemented | — |
| PIPE-003 | Step 3 declines insufficient funds with INSUFFICIENT_FUNDS before rules. | PS | §10.2 p. 13 | Decision pipeline | Apply an always-approve rule to an unaffordable amount. | Implemented | — |
| PIPE-004 | Step 3 permits an amount exactly equal to available funds to reach rules. | PS | §10.2 p. 13 | Decision pipeline | Spend the full available balance. | Implemented | — |
| PIPE-005 | Step 4 evaluates the current ruleset only after the three early exits. | PS | §10.2 p. 13 | Decision pipeline | Inspect pre-event facts on a funded unfrozen outgoing payment. | Implemented | — |
| PIPE-006 | Step 5 converts HOLD to APPROVE when this hour is full. | PS | §10.2 p. 13 | Decision pipeline | Fill capacity and trigger one more hold. | Implemented | — |
| PIPE-007 | Capacity override replaces rule reasons with ["HOLD_CAPACITY_EXCEEDED"]. | PS | §10.2 p. 13 | Decision pipeline | Compare final reasons with original fraud family. | Implemented | — |
| PIPE-008 | Capacity override preserves matched_rules. | PS | §10.2 p. 13 | Decision pipeline | Trigger a match at zero capacity and compare ordered IDs. | Implemented | — |
| PIPE-009 | Step 6 freezes only on final DECLINE with at least one matched freeze-requesting DECLINE rule. | PS | §10.2 p. 13 | Decision pipeline | Match two freeze requests and check one source action. | Implemented | — |
| PIPE-010 | Otherwise step 6 emits no action. | PS | §10.2 p. 13 | Decision pipeline | Decline with a non-freezing rule. | Implemented | — |
| PIPE-011 | Step 7 posts the final decision and sets balance_after. | PS | §10.2 p. 13 | Decision pipeline | Check actual posted debit after HOLD becomes APPROVE. | Implemented | — |
| PIPE-012 | Store the final response by seq, including early declines. | PS | §10.2 p. 13 | Decision pipeline | Replay a funds decline after a credit. | Implemented | — |
| PIPE-013 | Steps 2 and 3 each produce empty matches and actions. | PS | §10.2 p. 13 | Decision pipeline | Inspect both early exits under a freeze rule. | Implemented | — |
| PIPE-014 | Early responding steps end the pipeline. Steps 5–7 always follow rule evaluation. | PS | §10.2 p. 13 | Decision pipeline | Ensure bypasses cannot consume capacity or add a freeze. | Implemented | — |
| PIPE-015 | Non-money events bypass the money pipeline. | PS | §10.2 p. 13 | Decision pipeline | Process a login when its customer’s account is frozen. | Implemented | — |


## Capacity, verdicts and account freeze

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| LIFE-001 | Limit final HOLDs to hold_capacity_per_hour across the session. | PS | §10.3 p. 14 | Banking / hourly capacity | Use different accounts sharing the last slot. | Implemented | — |
| LIFE-002 | Bucket by Dhaka clock hour of event ts. | PS | §10.3 p. 14 | Banking / hourly capacity | Cross the hour by one second with delayed received_at. | Implemented | — |
| LIFE-003 | Only final HOLD uses capacity. | PS | §10.3 p. 14 | Banking / hourly capacity | Force HOLD to APPROVE and inspect usage. | Implemented | — |
| LIFE-004 | Resolving a hold never restores capacity within its hour. | PS | §10.3 p. 14 | Banking / hourly capacity | Resolve the first hold, then try another before rollover. | Implemented | — |
| LIFE-005 | Resolve a verdict using its same-night ref_seq and stored decision. | PS | §10.4 p. 14 | Analyst / ledger | Use identical seq numbers in two sessions. | Implemented | — |
| LIFE-006 | FRAUD releases an open reserve back to sender and closes the hold. | PS | §10.4 p. 14 | Analyst / ledger | Compare sender’s next available balance with opening funds. | Implemented | — |
| LIFE-007 | LEGIT captures the reserve as a final debit and closes the hold. | PS | §10.4 p. 14 | Analyst / ledger | Verify sender available does not decrease twice. | Implemented | — |
| LIFE-008 | LEGIT on a held INTERNAL transfer credits receiver once. | PS | §10.4 p. 14 | Analyst / ledger | Repeat a LEGIT verdict and inspect receiver balance. | Implemented | — |
| LIFE-009 | Verdict on a non-HOLD reference has no money effect. | PS | §10.4 p. 14 | Analyst / ledger | Apply verdict with non-HOLD ref_seq and compare both account balances. | Implemented | — |
| LIFE-010 | Verdict on a already resolved reference has no money effect. | PS | §10.4 p. 14 | Analyst / ledger | Apply verdict with already resolved ref_seq and compare both account balances. | Implemented | — |
| LIFE-011 | Verdict on a never processed reference has no money effect. | PS | §10.4 p. 14 | Analyst / ledger | Apply verdict with never processed ref_seq and compare both account balances. | Implemented | — |
| LIFE-012 | Verdict on a abandoned reference has no money effect. | PS | §10.4 p. 14 | Analyst / ledger | Apply verdict with abandoned ref_seq and compare both account balances. | Implemented | — |
| LIFE-013 | Verdict on a future reference has no money effect. | PS | §10.4 p. 14 | Analyst / ledger | Apply verdict with future ref_seq and compare both account balances. | Implemented | Earlier-reference wording in §7.4 versus explicit no-op in §10.4. |
| LIFE-014 | Verdict on a non-money reference has no money effect. | PS | §10.4 p. 14 | Analyst / ledger | Apply verdict with non-money ref_seq and compare both account balances. | Implemented | — |
| LIFE-015 | FRAUD on any processed TRANSFER identifies the payee regardless of earlier decision. | PS | §10.4 p. 14 | Analyst / ledger | Return FRAUD on an approved or declined transfer. | Implemented | — |
| LIFE-016 | Every subsequent transfer to that payee reads confirmed_fraud=true within the night. | PS | §10.4 p. 14 | Analyst / ledger | Have a different customer transfer to the labeled payee. | Implemented | — |
| LIFE-017 | Repeating a verdict makes no additional change. | PS | §10.4 p. 14 | Analyst / ledger | Repeat FRAUD and verify no additional release or label changes. | Implemented | — |
| LIFE-018 | All later outgoing money from a frozen account declines at step 2. | PS | §10.5 p. 14 | Banking / freeze | Attempt each of the four outgoing types after freeze. | Implemented | — |
| LIFE-019 | Frozen accounts still receive money. | PS | §10.5 p. 14 | Banking / freeze | Apply salary, remittance and an internal receiver credit. | Implemented | — |
| LIFE-020 | Freeze persists through the rest of the night and cannot be undone. | PS | §10.5 p. 14 | Banking / freeze | Resolve a verdict and cross midnight after freezing, then retry a spend. | Implemented | — |


## Timing and availability

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| TIME-001 | GET /health must return 200 within 90 s of the grader’s first call. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Time the first complete local health response from cold start and repeat against the hosted URL. | Partial — local timing verified | — |
| TIME-002 | Every /decide call must complete within 8 s including held-back requests. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Assert the 8 s bound for each local rush response and a permanent gap, then qualify the public host. | Partial — local timing verified | — |
| TIME-003 | Compilation counts against the same 8 s request budget. | PS, RL | RL §1.8 p. 9; PS §12 p. 15 | Runtime qualification | Compile 128 enabled rules on both installation routes under the ingress deadline, then repeat on the public host. | Partial — local timing verified | — |
| TIME-004 | Use config.gap_timeout_ms as the wait duration. | PS | §7.7 p. 10 | Runtime qualification | Vary a synthetic config and observe gap release. | Implemented | Timer start and reset are unspecified. |
| TIME-005 | Official gap timeout is 1500 ms in every night. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Set harness timing from the supplied configuration. | Grader / context | — |
| TIME-006 | Dispatch stagger in an out-of-order wave is at most 100 ms. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Send the missing lower sequence 100 ms after the higher request. | Grader / context | — |
| TIME-007 | A dropped event’s late copy arrives at least 4 s after abandonment. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Send a stale copy at 4 s after the skipped slot. | Grader / context | — |
| TIME-008 | Rush load is up to about 30 requests with concurrent nights. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Check status, account balance and latency on all 30 mixed-session requests. Repeat on the public host. | Partial — local runtime verified | — |
| TIME-009 | Stay available throughout 48 hours from 10 Dec 22:00 to 12 Dec 22:00 Bangladesh time. | PS | §6.2 p. 7, §12 p. 15 | Runtime qualification | Probe health and decisions throughout the evaluation-length soak. | Unverified | — |
| TIME-010 | Each timeout fails every check on the affected event. | PS | §5.1 p. 6 | Runtime qualification | Inject a response later than 8 s in offline grading. | Grader / context | — |
| TIME-011 | Timed-out events have no monetary effect in grading. | PS | §5.1 p. 6 | Runtime qualification | Compare the next expected balance after a timeout. | Grader / context | — |
| TIME-012 | Downtime fails all checks until recovery. | PS | §5.1 p. 6 | Runtime qualification | Insert an outage into a grader simulation. | Grader / context | — |
| TIME-013 | The grader does not rerun lost checks. | PS | §5.1 p. 6 | Runtime qualification | Recover after an outage and retain lost checks in the denominator. | Grader / context | — |


## Scoring and ranking

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| SCORE-001 | Facts & Features carries 18 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Facts & Features maximum equals 18 in the scoring worksheet. | Grader / context | — |
| SCORE-002 | Rule Engine carries 14 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Rule Engine maximum equals 14 in the scoring worksheet. | Grader / context | — |
| SCORE-003 | Concurrency carries 12 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Concurrency maximum equals 12 in the scoring worksheet. | Grader / context | — |
| SCORE-004 | Out-of-order Handling carries 12 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Out-of-order Handling maximum equals 12 in the scoring worksheet. | Grader / context | — |
| SCORE-005 | Consequences (Taka) carries 12 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Consequences (Taka) maximum equals 12 in the scoring worksheet. | Grader / context | — |
| SCORE-006 | Ledger carries 10 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Ledger maximum equals 10 in the scoring worksheet. | Grader / context | — |
| SCORE-007 | Idempotency carries 9 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Idempotency maximum equals 9 in the scoring worksheet. | Grader / context | — |
| SCORE-008 | Validation carries 7 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Validation maximum equals 7 in the scoring worksheet. | Grader / context | — |
| SCORE-009 | Isolation carries 6 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify the Isolation maximum equals 6 in the scoring worksheet. | Grader / context | — |
| SCORE-010 | Total maximum is 100 marks. | PS | §11 pp. 14–15 | Offline scoring / grader | Sum the nine weights. | Grader / context | — |
| SCORE-011 | Every graded field is one check belonging to exactly one dimension. | PS | §11 pp. 14–15 | Offline scoring / grader | Verify independent checks for status/error, decision, reason_codes, matched_rules, actions, balance_after and each fact value. | Grader / context | — |
| SCORE-012 | Check-based dimension score = weight × passed checks / total checks in dimension. | PS | §11 pp. 14–15 | Offline scoring / grader | Calculate a dimension with one pass and one failure. | Grader / context | — |
| SCORE-013 | Each night is scored independently. | PS | §11 pp. 14–15 | Offline scoring / grader | Introduce one wrong answer in one night and compare the other. | Grader / context | — |
| SCORE-014 | Later expected answers follow the state implied by the service’s own earlier answers. | PS | §11 pp. 14–15 | Offline scoring / grader | Make a wrong first decision, then compute the correct continuation and replay. | Grader / context | — |
| SCORE-015 | English translation is graded by its effect, with no independent translation mark. | PS | §11 pp. 14–15 | Offline scoring / grader | Compare equivalent translations’ observable results. | Grader / context | — |
| SCORE-016 | Valid HTTP 200 JSON is compared field by field. | PS | §5.1 p. 6 | Offline scoring / grader | Change only one graded field in a valid response. | Grader / context | — |
| SCORE-017 | HTTP 400 and 409 require matching expected status and code. | PS | §5.1 p. 6 | Offline scoring / grader | Swap status while retaining the correct code. | Grader / context | — |
| SCORE-018 | Unexpected status or non-JSON body loses every check for that event. | PS | §5.1 p. 6 | Offline scoring / grader | Submit a 501 and a non-JSON response separately. | Grader / context | — |
| SCORE-019 | Saved = fraud Taka held or declined − 1.5 × legitimate Taka held or declined. | PS | §11.1 p. 15 | Offline scoring / grader | Compare fraud 10000 and legitimate 2000 stopped against Saved 7000. | Grader / context | — |
| SCORE-020 | Night Taka score is Saved_team / Saved_correct_service clipped to [0,1]. | PS | §11.1 p. 15 | Offline scoring / grader | Exercise ratios below zero, inside the interval and above one. | Grader / context | Zero denominator unspecified. |
| SCORE-021 | Consequences marks = 12 × average normalized score across fraud nights only. | PS | §11.1 p. 15 | Offline scoring / grader | Include a no-fraud night and two scored nights. | Grader / context | — |
| SCORE-022 | Declining everything scores zero on consequences. | PS | §11.1 p. 15 | Offline scoring / grader | Compare always-decline baseline with the stated outcome. | Grader / context | — |
| SCORE-023 | Exact official decisions score one per fraud night even if the rules make mistakes. | PS | §11.1 p. 15 | Offline scoring / grader | Compare reference service with itself. | Grader / context | — |
| SCORE-024 | Rank first by total score. | PS | §11.2 p. 15 | Offline scoring / grader | Compare teams with unequal totals. | Grader / context | — |
| SCORE-025 | First tie-break is total Taka saved. | PS | §11.2 p. 15 | Offline scoring / grader | Tie totals and vary aggregate Saved. | Grader / context | — |
| SCORE-026 | Next tie-break is the explanation video. | PS | §11.2 p. 15 | Offline scoring / grader | Tie both numerical metrics and verify video review follows. | Grader / context | — |
| SCORE-027 | Grade HTTP status or error code as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only HTTP status or error code and inspect the per-field check result. | Grader / context | — |
| SCORE-028 | Grade decision as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only decision and inspect the per-field check result. | Grader / context | — |
| SCORE-029 | Grade reason_codes as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only reason_codes and inspect the per-field check result. | Grader / context | — |
| SCORE-030 | Grade matched_rules as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only matched_rules and inspect the per-field check result. | Grader / context | — |
| SCORE-031 | Grade actions as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only actions and inspect the per-field check result. | Grader / context | — |
| SCORE-032 | Grade balance_after as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only balance_after and inspect the per-field check result. | Grader / context | — |
| SCORE-033 | Grade each individual facts value as an individual check. | PS | §11 p. 14 | Offline scoring / grader | Change only each individual facts value and inspect the per-field check result. | Grader / context | — |


## Operations and submission

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| OPS-001 | All contest times are Bangladesh Standard Time (UTC+06:00). | PS | §4 p. 6 | Team operations | Check submission calendar and evaluation window in that offset. | Grader / context | — |
| OPS-002 | The material is released and build window opens 10 December 2026 at 18:00. | PS | §4 p. 6 | Team operations | Verify the opening milestone. | Grader / context | — |
| OPS-003 | Build, deploy and self-test during the 18:00–22:00 build window. | PS | §4 p. 6 | Team operations | Review the release and test timeline. | Grader / context | — |
| OPS-004 | The team hosts its own service at a public HTTPS base URL. | PS | §5 p. 6, §12 p. 15 | Team operations | Probe both routes from outside the hosting account over TLS. | Pending | — |
| OPS-005 | Hosting provider is the team’s choice. An efficient small free-tier instance is guidance. | PS | §12 p. 15 | Team operations | Review deployment configuration against expected load. | Grader / context | — |
| OPS-006 | Submit the deployed base URL through the form before 22:00 on 10 December. | PS | §§4, 13 pp. 6, 15 | Team operations | Compare submitted URL with the probed endpoint. | Unverified | Official form unavailable locally. |
| OPS-007 | Submit a GitHub repository public or shared with the organizer account. | PS | §13 p. 15 | Team operations | Check organizer access to the submitted repository. | Unverified | — |
| OPS-008 | Submit an explanation video through the form before the deadline. | PS | §13 p. 15 | Team operations | Open the submitted video as an organizer. | Unverified | — |
| OPS-009 | Submission locks at 22:00 on 10 December. | PS | §4 p. 6 | Team operations | Check recorded form submission time. | Grader / context | — |
| OPS-010 | No commits after submission lock. | PS | §4 p. 6 | Team operations | Audit commit timestamps against lock. | Unverified | — |
| OPS-011 | No redeployments after submission lock. | PS | §4 p. 6 | Team operations | Audit deployment history against lock. | Unverified | — |
| OPS-012 | Evaluation is automated after submissions close. | PS | §4 p. 6 | Team operations | Review the post-lock evaluation schedule. | Grader / context | — |
| OPS-013 | Top 40 finalists are announced on 14 December at 22:00. | PS | §4 p. 6 | Team operations | Check event calendar. | Grader / context | — |
| OPS-014 | Onsite final takes place at RUET on 1–2 January 2027. | PS | §4 p. 6 | Team operations | Check event calendar. | Grader / context | — |
| OPS-015 | Consult the participant guidelines for conduct requirements. | PS | About this document p. 4 | Team operations | Obtain the companion and add its clauses by printed page. | Blocked | Missing participant guidelines PDF. |
| OPS-016 | Consult the participant guidelines for the official submission form. | PS | About this document p. 4 | Team operations | Verify form location and fields once supplied. | Blocked | Missing participant guidelines PDF. |


## Practice-night contract

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| PRACT-001 | Only hidden nights are graded. Practice accounts, rules and thresholds vary on hidden nights. | PS | §14 p. 16 | Practice harness | Replay independently generated accounts, paraphrases and thresholds. | Grader / context | — |
| PRACT-002 | Practice deliveries supply wave, exact status and reference body for each request. | PS | §14 p. 16 | Practice harness | Compare each response with its own delivery record. | Grader / context | — |
| PRACT-003 | Spoken rules in practice and hidden nights follow RL §1.7 conventions. | PS | §14 p. 16 | Practice harness | Compile practice text and independently worded rules. | Grader / context | — |
| PRACT-004 | No grader access or live leaderboard is provided during the contest. | PS | §4 p. 6, §14 p. 16 | Practice harness | Run all acceptance suites independently. | Grader / context | — |
| PRACT-005 | The full transfer example is seq 6, NPSB, A-113 to X-771, amount 15000 and first_seen null. | PS | §7.8 p. 10 | Practice harness | Validate the official example unchanged and compare to Night 0 deliveries[5].event. | Implemented | — |


## Night 0 reference observations

| Requirement ID | Official requirement | Source document | Source section/page | Required implementation module | Planned test | Current implementation status | Known ambiguity |
|---|---|---|---|---|---|---|---|
| N0-001 | Practice identity is P-03, path main. | N0 | night, path | Practice harness | Select this reference scenario by its fixture metadata. | Grader / context | — |
| N0-002 | Block 0 dispatches seq 4 then 3 as an overlapping wave. | N0 | waves[0], deliveries[2–3] | Practice harness | Dispatch in waves[0].order and compare with ordered processing. | Implemented | The deliveries array lists 3 then 4 although PS §14 describes send order. |
| N0-003 | Seq 1 SESSION_START installs R-1 and expects plain ACK. | N0 | deliveries[0] | Practice harness | Send deliveries[0].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-004 | Seq 2 First failed LOGIN expects plain ACK. | N0 | deliveries[1] | Practice harness | Send deliveries[1].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-005 | Seq 3 Second failed LOGIN expects plain ACK in block 0. | N0 | deliveries[2] | Practice harness | Send deliveries[2].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-006 | Seq 4 SIM_SWAP expects plain ACK in block 0. | N0 | deliveries[3] | Practice harness | Send deliveries[3].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-007 | Seq 5 RULES_UPDATE installs R-2 and expects plain ACK. | N0 | deliveries[4] | Practice harness | Send deliveries[4].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-008 | Seq 6 TRANSFER reserves 15000 and returns HOLD, ["ACCOUNT_TAKEOVER"], ["R-ATO-03"], [], balance_after 65000 and a faithful explanation. | N0 | deliveries[5] | Practice harness | Send deliveries[5].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-009 | Seq 7 SESSION_END expects plain ACK while the hold is open. | N0 | deliveries[6] | Practice harness | Send deliveries[6].event in its wave and compare HTTP 200 and all graded body fields. | Implemented | — |
| N0-010 | f.mins_since_sim_swap = 15 on the held transfer. | N0 | deliveries[5].body.facts | Practice harness | Compare the exact typed value after the 4/3 wave and update. | Implemented | — |
| N0-011 | counterparty.is_new = true on the held transfer. | N0 | deliveries[5].body.facts | Practice harness | Compare the exact typed value after the 4/3 wave and update. | Implemented | — |
| N0-012 | f.out_count_10m = 0 on the held transfer. | N0 | deliveries[5].body.facts | Practice harness | Compare the exact typed value after the 4/3 wave and update. | Implemented | — |
| N0-013 | f.failed_logins_45m = 2 on the held transfer. | N0 | deliveries[5].body.facts | Practice harness | Compare the exact typed value after the 4/3 wave and update. | Implemented | — |
| N0-014 | saved_reference = −22500.0 for P-03. | N0 | saved_reference | Practice harness | Reconcile saved_reference with the JSON reference. | Grader / context | — |
| N0-015 | saved_if_answered = −22500.0 for P-03. | N0 | saved_if_answered | Practice harness | Reconcile saved_if_answered with the JSON reference. | Grader / context | — |
| N0-016 | night_taka = null for P-03. | N0 | night_taka | Practice harness | Reconcile night_taka with the JSON reference. | Grader / context | — |
