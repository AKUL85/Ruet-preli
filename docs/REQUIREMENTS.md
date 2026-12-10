# Night Watch · Mission 01 requirements audit

Byte City AI Hackathon, RUET CSE Fest 2K27. This audit covers the two available official specifications and the entire published practice night. Hidden evaluation was unavailable. Statements labeled proposed or provisional describe design choices.

| Source | Inspection coverage |
|---|---|
| [PS · Night Watch Problem Statement](../Night_Watch_Problem_Statement.pdf) | All 17 printed pages, including covers, contents, schema and timing tables, examples, scoring and companion-file notes |
| [RL · Night Watch Rule Language](../Night_Watch_Rule_Language.pdf) | All 16 printed pages, including conventions, examples, compilation fallback, complete keyword tables and covers |
| [N0 · Night 0](../Night_Watch_Night_0.json) | Complete P-03/main object, wave metadata, reference scores and all seven delivery objects, including requests, expected statuses and bodies |
| Night_Watch_Participant_Guidelines.pdf | Missing. PS p. 4 identifies this as the source for conduct rules and the submission form. Please supply it before dependent implementation |

## Service contract

Expose GET /health returning HTTP 200 and `{"status":"ok"}`, and POST /decide accepting one JSON event of any supported type. Respond directly and synchronously to each request at the public HTTPS base URL. There are no callback or polling endpoints. Same night and inputs require deterministic responses. The official brief permits any stack and rule-reading method. The project owner requires a deterministic evaluator independent of any authoritative external LLM. No frontend is required or graded. (PS §§2–3 p. 5, §5 p. 6; owner working rules 10–15.)

A new session_id denotes an independent simulated night. Every mutable account, rule, history entry, hold, hourly count, fraud label, freeze and replay record belongs to that session. Nights may overlap. seq=1 is SESSION_START, delivered alone pending ACK. seq=N is SESSION_END. Order all effects by seq. Use strictly increasing ts for history and the Dhaka clock. received_at may regress and never determines ordering or decisions. Within a session, identical redelivery returns exactly the first response even after rule or balance changes. A changed payload at an occupied seq is a conflict. A missing slot passed after the configured wait is stale on late arrival. (PS §§2–3 p. 5, §§6–7.2 pp. 7–8, §8.4 p. 12.)

## Contract detail

- [Event and response schema](EVENT_SCHEMA.md) defines the fifteen event variants, all nested fields, presence rules, HTTP statuses and error effects.
- [Rule language](RULE_LANGUAGE_SPEC.md) defines the typed grammar, free-English conventions, every published fact and feature, example translations, update and failure behavior.
- [Banking mechanics](BANKING_MECHANICS.md) traces pipeline order and sender, receiver, reserve, fraud and freeze effects.
- [Scoring and reliability](SCORING_AND_RELIABILITY.md) records check weights, Taka formula, rankings, deadlines and operational targets.
- [Testing strategy](TESTING_STRATEGY.md) audits each fixture delivery and describes independent verification beyond P-03.
- [Architecture proposal](ARCHITECTURE_PROPOSAL.md) describes component ownership, atomicity and build order.
- [Unresolved questions](UNRESOLVED_QUESTIONS.md) records evidence gaps, provisional interpretations and required verification.

## Traceability matrix

Rows map official clauses to proposed responsibilities and named suites in TESTING_STRATEGY.md. A reference to a schema or keyword table applies **individually to each field, type, operator and keyword row** in the corresponding detailed document. The suites are planned tests, not passing results.

| Requirement and source locator | Planned implementation or owner | Planned test or audit |
|---|---|---|
| Determinism, synchronous service, two routes, isolation, frontend optional · PS §§2–3 p. 5, §5 p. 6 | HTTP adapter, deterministic compiler and session registry | HTTP, Isolation, Compiler; repeat identical runs |
| Public HTTPS, health status/body, one JSON event per POST, graded status rules · PS §§5–5.1 p. 6 | Transport adapter, readiness check and exact response serializer | HTTP, Schema, Load |
| Session boundaries, concurrent nights, unique seq, start barrier, changed attack path · PS §§6–6.1 p. 7 | Atomic start, per-session owner, cached responses, session-local decisions | Delivery, Isolation, Score |
| Timed gaps, out-of-order waves, dropped slots and late copies, burst scale · PS §§6.2, 7.7 pp. 7, 10 and §8.4 p. 12 | Pending queue, monotonic deadline, abandoned ranges | Delivery, Load |
| Identical replay, changed payload and truly stale sequence · PS §6 p. 7, §8.4 p. 12 | Completed response/payload cache and pending duplicate join | Delivery before/after update, verdict and gap expiry |
| Universal envelope, timestamps, ignored extras · PS §§7.1–7.2 pp. 7–8 | Type-preserving input adapter | Schema, Delivery |
| All fifteen event variants, required/optional fields, enums, types and positivity · PS §§7.3–7.4 pp. 8–9 | Per-type validators, event dispatch | Schema for every row in EVENT_SCHEMA.md |
| Immutable profile, one account/customer, party and merchant blocks, account initialization and rules · PS §§7.5–7.8 pp. 9–10 | Profile and account schema, session initialization | Schema, Isolation, fixture seq 1/6 |
| Decisions, ordered arrays, balance, full enabled-rule fact projection, money explanations, non-money ACK and exact enum codes · PS §§8.1–8.3 pp. 11–12 | Response serializer, static dependency set, pipeline | HTTP, Rules, Facts, Ledger and fixture |
| All six 400 errors, non-mutation, reusable slot · PS §8.4 p. 12 | Input/lookup validation before admission | Schema, corrected retries and permanent gaps |
| Both 409 errors and exact one-key bodies · PS §8.4 p. 12 | Sequence owner | Delivery |
| 422 consumption, duplicate, start fallback, update rollback, grading and compile deadline · RL §1.8 p. 9, PS §§5.1, 8.4 pp. 6, 12 | Compiler and sequenced atomic installation | Compiler, Load |
| Wire structure, AST, five nesting levels, valid rulesets, full replacement · PS §9 p. 13, RL §§1–1.2 pp. 3–4 | Ruleset decoder, compiler, active snapshot | Compiler, fixture seq 1/5 |
| Priority, tie-break, enabled, default, stop, freeze request · RL §1.2 p. 4, PS §10.2 p. 13 | Sorted evaluator and action stage | Rules, Ledger |
| Conditions, empty groups, every operator, type mismatches, missing, Unicode and integer semantics · RL §§1.3–1.5 pp. 4–5 | Typed comparison and condition evaluator | Operators, including Boolean/numeric example |
| Dotted fields and each built-in with its applicability and type · RL §§1.5–1.6 pp. 5–6, §2 pp. 9–11 | Event-path reader and pre-event fact calculator | Facts per field and built-in |
| Every feature's type filter, key, aggregation, current inclusion, window, fallback, cross-update history · RL §1.6 p. 6, §2 pp. 11–15 | Session history and keyword catalogue | Facts per catalogue row and every allowed N |
| Spoken names, exact literals, lists, nested groups, outcomes and full official translations · RL §1.7 pp. 7–8, §2 pp. 9–15 | Literal-aware English compiler | Compiler, Operators and fixture |
| Incoming/outgoing funds, opening balances, reserves and internal credit · PS §10.1 p. 13 | Integer ledger under session ownership | Ledger |
| Ordered 7-step pipeline, early exits, capacity reason override, preserved matches, freeze action and cache · PS §10.2 p. 13 | Decision coordinator | Rules, Ledger, Delivery |
| Dhaka hourly final-HOLD quota with no refund · PS §10.3 p. 14 | Session-hour counters | Ledger across accounts, resolution and hour rollover |
| Verdict release/capture, internal beneficiary credit, no-op cases, independent fraud labeling · PS §10.4 p. 14 | Indexed holds, transfers and payee fraud set | Ledger, Isolation |
| Irreversible night-long freeze, incoming funds allowed · PS §10.5 p. 14 | Per-account frozen flag | Ledger |
| Nine weights, per-field grading, per-night consequences, own prior outcomes, formula and ranking · PS §§11–11.2 pp. 14–15 | Offline evaluation and reporting | Score |
| First-call readiness, per-call timeout, uninterrupted uptime, load and hosting · PS §§5.1, 6.2, 12 pp. 6–7, 15 | Service runtime and future operations | Load, HTTP |
| Build window, final lock, repository, video, URL, form and tie-break · PS p. 4, §§4, 13 pp. 6, 15 | Team submission process | Submission; conduct/form review awaits guidelines |
| Practice-only format, wave ordering, expected bodies, reference values and unseen thresholds · PS §14 p. 16, N0 entire object, RL §1.7 p. 8 | Offline concurrent replay harness only | All seven cases in TESTING_STRATEGY.md, then independent variants |

No application implementation or deployment is part of this phase.
