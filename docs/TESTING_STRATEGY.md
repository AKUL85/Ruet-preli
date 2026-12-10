# Verification plan and Night 0 audit

The practice replay and adversarial suites below run locally. The final planning table also lists broader production qualification cases. Sources are the Night Watch Problem Statement (PS), Rule Language (RL) and Night 0 JSON. REQUIREMENTS.md maps the source clauses to each suite.

## Fixture oracle — Night_Watch_Night_0.json, entire object; PS §14 p. 16; RL §1.7 p. 8

P-03, path main, session S-014. Delivery array order is seq 1–7. The wave metadata gives dispatch order 4 then 3 for block 0. Send them as overlapping HTTP calls so waiting for seq 4 cannot prevent sending seq 3. Processing order remains 3 then 4. All seven expected statuses are 200. All times below are Dhaka time on 10 December 2026.

| JSON delivery index / seq | Wave | Event and expected effect | Expected body |
|---|---|---|---|
| 0 / 1 | seq | SESSION_START at 22:30:00. Night ends 04:00 next day, capacity 5/hour, gap 1500 ms, A-113/C-113 opens at 80000. Install R-1 | Plain ACK |
| 1 / 2 | seq | LOGIN at 22:40:00, received 22:40:02. Failed on D-ff02 in Dhaka | Plain ACK |
| 2 / 3 | ooo block 0, sent second | LOGIN at 23:03:00, received 23:06:10. Second failed login on same device | Plain ACK |
| 3 / 4 | ooo block 0, sent first | SIM_SWAP at 23:05:00, received 23:05:04. Apply after seq 3 | Plain ACK |
| 4 / 5 | seq | RULES_UPDATE at 23:10:00. Replace R-1 with R-2, including rephrased R-ATO-02 and new R-ATO-03 | Plain ACK |
| 5 / 6 | seq | TRANSFER at 23:20:00, received 23:20:03. External NPSB, 15000 to X-771, new payee. R-ATO-02 fails the amount/outgoing-count alternative. R-ATO-03 sees both earlier failures and recent SIM swap. Reserve 15000 | Money body below |
| 6 / 7 | seq | SESSION_END at 23:30:00. ACK despite outstanding hold | Plain ACK |

Plain ACK is `{"decision":"ACK","reason_codes":["NONE"],"matched_rules":[],"actions":[]}`. Reference body at deliveries[5].body:

```json
{
  "decision": "HOLD",
  "reason_codes": ["ACCOUNT_TAKEOVER"],
  "matched_rules": ["R-ATO-03"],
  "actions": [],
  "balance_after": 65000,
  "facts": {
    "f.mins_since_sim_swap": 15,
    "counterparty.is_new": true,
    "f.out_count_10m": 0,
    "f.failed_logins_45m": 2
  },
  "explanation": "HOLD by R-ATO-03 (ACCOUNT_TAKEOVER); facts: f.mins_since_sim_swap=15, counterparty.is_new=true, f.out_count_10m=0, f.failed_logins_45m=2."
}
```

saved_reference = −22500.0, saved_if_answered = −22500.0, night_taka = null. Holding a legitimate 15000 costs 1.5 × 15000 = 22500. Preserve the fixture's null normalized result. Verify exact graded fields, types, array order, and faithful explanation presence. Record any difference from the sample explanation separately because wording is unscored. Golden answers live only in tests. Replay equality covers the original explanation too.

## Executable differential harness

Run `npm run test:night0` to replay the fixture alone. The runner parses metadata and dispatches each delivery occurrence exactly once, even when sequence numbers repeat. It validates that each out-of-order block is a permutation of its listed deliveries. Unsupported wave kinds or malformed block instructions fail fixture loading. The start travels alone. A later wave begins after all responses in the preceding wave finish. HTTP timing uses a monotonic clock, a 20 ms target stagger and an eight-second deadline through response-body receipt. Synthetic timing cases use a controlled coordinator clock and also exercise a real HTTP copy delayed at least four seconds after a later payment confirms abandonment. [Fixture loader and scheduler](../tests/replay/fixture.ts), [HTTP replay](../tests/replay/run.ts)

The comparator checks the status, exact error or ACK, ordered arrays, source balance and every requested fact. It distinguishes missing fields from JSON null and compares decimal numbers by exact value. Money explanations must be present and nonempty, with free wording. The report orders failures by dispatch and also gives the lowest failed seq. On failure the harness reads the actual session's earlier entries, applicable rules, balances, holds and final state of the contested slot from its disposable SQLite database. A deliberate response mutation on a synthetic night tests the diagnostic path. [Comparator](../tests/replay/compare.ts), [diagnostic test](../tests/contract/diagnostics.test.ts), [JSON results](../reports/night0-results.json)

The independent scorer counts each accepted outgoing payment once by session and seq, using actual HOLD and DECLINE responses. Whole-Taka principals are accumulated in doubled Taka for an exact 1.5 penalty. Explicit synthetic labels test mixed fraud, honest payments, duplicates, unanswered requests and normalization. For Night 0 the reference equals the all-legitimate minimum on the reference-stopped principal, uniquely identifying that principal as legitimate. This is aggregate-derived evidence. Where such inference is ambiguous, the scorer reports unresolved labels for affected actual stops. The fixed fixture tests its supplied path. Adaptive hidden paths and production uptime require separate evidence. [Taka calculation](../tests/replay/taka.ts), [scoring and comparator tests](../tests/contract/differential.test.ts)

Run `npm run test:adversarial` for synthetic nights with independent balances, rules, bank outcomes and sequencing expectations. Vitest reports actual test outcomes, including failed, skipped and unhandled cases. [Adversarial suite](../tests/adversarial), [latest scenario summary](../reports/adversarial-summary.md)

## Proposed suites

| Suite | Procedure and observable assertions |
|---|---|
| HTTP | Cold-start HTTPS health probe. Send one event per POST. Verify synchronous status/JSON on each originating connection and reject non-object input |
| Schema | For every EVENT_SCHEMA row, remove each required field, supply null or wrong type, mutate enums, timestamps, dates, amounts and IDs individually. Check valid nullable first_seen, absent/null/empty memo, unknown extra fields and open strings. For each 400 compare subsequent state and accept a corrected same-seq event |
| Delivery | With a virtual monotonic clock exercise in-order, 100 ms stagger, duplicates while pending and after rules/balance change, conflicting payload, gap fill just before timeout, single/multiple abandoned slots, late copy ≥4 s later. Assert exact status/body replay and one history/ledger effect. Test near-boundary races with controlled admission order |
| Isolation | Interleave multiple sessions sharing account, payee, device, rule and seq identifiers. Compare with independent serial runs, including simultaneous updates, verdicts, freezes, capacity use and gap waits |
| Compiler | Translate both R-ATO-02 phrasings to the same typed tree. Add independently authored paraphrases with outcome first/last, quoted conjunctions and Bangla, typed literals, singleton and empty lists, nested groups through five levels, disabled rules, and intentional missing concepts. Change IDs, values, thresholds and accounts. Inject compilation failure on start and update, replay 422 and verify fallback/default vs retained rules |
| Operators | Table-driven truth checks for every operator, missing/null/bad types, bool vs 1, large integers, exact string whitespace/case, composed/decomposed Unicode, substring, empty-string/list and not around false leaves |
| Facts | One independent expected-value case per keyword and allowed window, plus unsupported near-neighbor windows. Vary key, event type, filter, ts at lower bound and one second outside, empty history, last event missing memo, current-event inclusion, calendar midnight and 59/60-second deltas. Change rules after history accumulates. Confirm declined payments count, rejected and duplicate events do not. Compare full projection including after a matched stop |
| Rules | Sort shuffled priorities and equal-priority Unicode IDs. Test disabled, no match/default, continue, unmatched stop, matched stop, multiple reasons, competing outcomes and freeze. Label conflicting-match cases provisional until organizer confirmation |
| Ledger | Track sender, receiver, open holds and hourly admissions after each event. Exercise exact funds, insufficient funds, frozen-and-poor precedence, money in while frozen, repeated verdicts, FRAUD evidence on non-HOLD transfers across senders, LEGIT capture and FRAUD release on INTERNAL. Fill hour across accounts, resolve a hold, try another, cross Dhaka clock hour. Check matches/facts survive capacity override |
| Load | Burst about 30 concurrent requests, including one shared balance and multiple nights. Compare final responses to ordered serial oracle. Record maximum per-call elapsed time including gap wait and compile, initial readiness and availability across a 48-hour soak |
| Score | Separate per-field checks and fraud-night normalization. Verify sample penalty and null, score clipping and ranking keys. Model future events from the team's own decisions, including duplicate replay and follow-up attacks. Hidden events and leaderboard are unavailable |
| Submission | Review URL, repository access, video, freeze deadline and uptime plan against PS and supplied guidelines before any future submission |
