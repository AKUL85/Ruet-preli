# NIGHT WATCH feature engine

The engine reads **93 official keywords**. Of those, 36 read fields on the current event, eight are built-in facts, and 49 are historical features. A rule can read any of the 93. A payment response can contain up to **57** built-in and historical values. The other 24 entries in the expanded §2 table are 12 event-type literals and 12 outcome or control words. The 39 historical table entries expand to 49 features by enumerating their published windows. [Rule Language §§1.4–1.6 pp. 5–6 and §2 pp. 9–15](../Night_Watch_Rule_Language.pdf), [Problem Statement §8.2 p. 11](../Night_Watch_Problem_Statement.pdf)

## Values available to a rule

| Input | Calculation and scope | Official source |
|---|---|---|
| Current event | Read the named scalar from the validated event type. This covers payment, merchant, counterparty, beneficiary, device, login, credit, reset and verdict fields. A missing path or JSON null reads as missing. An empty string is present. | RL §§1.4–1.5 p. 5, §2 pp. 10–11. PS §7.2 p. 8 |
| Customer profile | The seven paths under `event.customer` read id, segment, age band, account age, prior inactivity, average monthly outgoing Taka and home geography. The session validates profile consistency. | PS §§7.3–7.5 pp. 8–9, RL §2 p. 10 |
| Account balance | `account.balance` is the sender's available Taka immediately before the outgoing payment posts. Existing reservations already reduce this value. | RL §1.5 p. 5, §2 p. 11. PS §§10.1–10.2 p. 13 |
| Local time and geography | `txn.hour` reads the hour of the validated whole-second Dhaka timestamp. `txn.geo_is_home` compares event geo and the customer's home geo exactly. It is missing on money-out types without geo. | RL §1.5 p. 5, §2 p. 11. PS §7.2 p. 8 |
| Relative amount | `txn.amount_pct_of_monthly_avg` is the integer floor of `amount × 100 / max(1, avg_monthly_out)` on money out. Multiplication and division use exact integer arithmetic. | RL §1.5 p. 6, §2 p. 11 |
| Payee age | On a transfer, `counterparty.is_new` tests whether the supplied first_seen is null. `counterparty.first_seen_days` subtracts its calendar date from the Dhaka date of the event. Null first_seen gives a missing day count. | RL §1.5 p. 6, §2 p. 11 |
| Beneficiary history | `counterparty.mins_since_beneficiary_add` uses the latest earlier add with this customer **and** beneficiary account matching this transfer's payee. Elapsed seconds round down to whole minutes. Missing when there was no such add. | RL §1.5 p. 6, §2 p. 11 |
| Analyst evidence | `counterparty.confirmed_fraud` is true for a transfer when an earlier FRAUD verdict identified this payee through a processed transfer. The original decision and sender do not affect the label. A verdict referring to an unprocessed transfer creates no evidence. All four counterparty built-ins are missing on other event types. | PS §10.4 p. 14, RL §1.5 p. 6, §2 p. 11 |

### Historical features by lookup key

The following table groups the identifiers by the value that must match in both events. Braces enumerate only the listed contest windows. Every entry has its own type filter, measure and inclusion rule in the source-linked catalogue. [Historical keyword catalogue](RULE_LANGUAGE_SPEC.md#historical-feature-catalogue), [runtime descriptors](../src/rule-compiler/features.ts)

| Current key | Official features | RL §2 pages |
|---|---|---|
| Sender account | `f.agents_90m`, `f.bills_20m`, `f.cash_max_45m`, `f.cashouts_10m`, `f.last_memo`, `f.last_out_memo`, `f.mins_since_out`, `f.out_cnt_60m`, `f.out_count_{10,15,20,25,30}m`, `f.out_new_sum_90m`, `f.out_sum_30m_inc`, `f.out_sum_{15,30,60,90}m`, `f.tr_max_60m` | 11–15 |
| Customer | `f.cash_count_60m`, `f.cust_amt_60m`, `f.devices_60m`, `f.failed_25m`, `f.failed_logins_{20,30,45,60}m`, `f.last_reset_method`, `f.mins_since_device_change`, `f.mins_since_fail`, `f.mins_since_login`, `f.mins_since_reset`, `f.mins_since_sim_swap`, `f.new_device` | 12–14 |
| Device | `f.dev_big_60m`, `f.dev_fail_30m`, `f.dev_people_60m` | 12–13 |
| Card | `f.card_30m`, `f.card_cnt_5m`, `f.card_count_10m`, `f.card_max_120m`, `f.card_max_30m`, `f.card_txn_15m`, `f.small_card_10m` | 11–14 |
| Payee account across senders | `f.cp_senders_30m`, `f.payers_60m`, `f.senders_15m`, `f.senders_to_cp_60m` | 12–14 |

Earlier events have a smaller committed seq in the same session. Source types and predicates still apply to every candidate. Windowed features include both endpoints of `[ts − W minutes, ts]`. The current event can contribute only to `f.agents_90m`, `f.card_max_120m`, `f.cp_senders_30m`, `f.out_sum_30m_inc`, `f.senders_15m` and `f.senders_to_cp_60m`, when it qualifies. Lookup keys and distinct values use exact JSON scalar equality. Receipt time never enters a fact calculation. [RL §1.6 p. 6 and §2 pp. 11–15](../Night_Watch_Rule_Language.pdf), [PS §§6–7 pp. 7–8](../Night_Watch_Problem_Statement.pdf)

A missing **current key** yields null, including for a count or sum. With a present key and empty qualifying history, counts, distinct counts and sums return zero. Maximum, latest and elapsed-time readings return null. A latest-value lookup selects the last qualifying event first, so a null or absent memo there yields null even if an older memo was present. A qualifying current payment can supply a maximum on the first payment. Two combinations in the table depend on the event schema. LOGIN contributes no amount to `f.cust_amt_60m`, and an MFS cash-out lacks the device key required by `f.dev_big_60m`. Wire extension fields cannot supply either value. [RL §§1.4–1.6 pp. 5–6 and §2 pp. 11–15](../Night_Watch_Rule_Language.pdf), [PS §§7.2–7.3 pp. 8–9](../Night_Watch_Problem_Statement.pdf)

## From journal to response

1. Each session's Durable Object validates and sequences the event. Its SQLite transaction writes the full journal entry and the fields needed for historical queries. Approvals, holds, declines, failed logins and pre-update activity remain available on later turns. Rejected input, abandoned slots and duplicate deliveries add zero rows.
2. Outgoing payments that reach step 4 read the pre-posting balance and the compiled ruleset in effect at their seq. The compiler records dependencies for every enabled condition, including children inside groups. The evaluator computes the union of required built-ins and features, caches each value once for the event, and uses those same values for comparison and JSON output. This includes dependencies behind a short circuit or after a matching stop rule. Event-field reads use the validated input directly.
3. The response contains exactly the required projection, with JSON nulls where specified. An eligible payment with no projected dependencies returns an empty facts object. The service omits facts on events that bypass step 4. Replays return the stored response bytes. A successful ruleset replacement changes dependencies on subsequent turns while preserving earlier history and replies.

These steps implement PS §§6, 8.2 and 10.2, and RL §§1.2, 1.5–1.6. [Session commit](../src/storage/session-store.ts), [payment pipeline](../src/banking/posting.ts), [fact reader](../src/rule-engine/facts.ts), [evaluator](../src/rule-engine/evaluate.ts)

### SQLite implementation decisions

Schema version 4 adds a per-session `feature_history` projection with one row per committed customer-bearing event. Its seven indexes cover account, customer, device, card, payee, filtered customer login and customer/beneficiary. A separate primary-key lookup records the first confirmation sequence for each fraud payee. Keys and retrieved strings use JSON scalar encoding to preserve empty values, embedded zeroes and exact Unicode identity. The canonical event, sequence and original response remain in the journal. Versions 1–3 upgrade transactionally, processing the committed records in ordered batches of 64 to construct history and confirmations. A rollback also rolls back the derived data. [Schema migration](../src/storage/schema.ts), [projection and indexes](../src/storage/feature-history.ts)

Windowed queries bind the key, types, event-time bounds and sequence. Latest queries seek backwards in each qualifying type to the first matching row, then choose the greatest earlier sequence. The published strictly increasing event times make this equivalent to the last qualifying event in sequence order. SQLite performs the bounded counts, distinct counts and maxima. For sums, groups of 1,024 adjacent sequence slots contain at most 1,024 safe-integer amounts each. Each subtotal therefore fits in a signed 64-bit SQLite integer. The reader streams the subtotals as decimal text, adds them with BigInt and emits an exact JSON number. The work for a window depends on matching rows inside its key, type and time ranges. [Indexed calculations](../src/feature-engine/history.ts), [numeric and string handling](../src/feature-engine/values.ts)

## Verification and scope

| Evidence | What it checks |
|---|---|
| [Event-field cases](../tests/unit/rule-compiler/fields.test.ts) and [vocabulary cases](../tests/unit/rule-compiler/grammar.test.ts) | All 36 field paths across all 15 event variants, all 93 readable subjects through compilation and typed missing-value operators |
| [Historical values](../tests/unit/rule-compiler/history.test.ts) and [feature facts](../tests/unit/feature-engine/facts.test.ts) | Independent expected values for all 49 features with mixed history and with the first eligible transfer. All eight built-ins, the six customer segments, zero average, Dhaka midnight, exact payee evidence, large sums and actual SQLite query plans |
| [Window boundary cases](../tests/unit/feature-engine/windows.test.ts) | All 39 windowed keywords independently checked with empty history, one row exactly on the cutoff, one second outside, an unrelated key, and a mixture. The remaining ten features read the latest qualifying event |
| [Database upgrade](../tests/unit/feature-engine/migration.test.ts) and [sequencing tests](../tests/unit/sequencing.test.ts) | Multi-batch history and verdict recovery from v3, v2 migration, cached bytes, write rollback and replay |
| [Worker HTTP scenarios](../tests/integration/session.test.ts) and [fixture replay](../tests/contract/night0.test.ts) | All 57 projectable names in one live snapshot, exact numeric JSON, two independent nights, out-of-order arrival, queued and completed duplicates, invalid input, bypassed declines, stop and disabled rules, replacements and all seven Night 0 deliveries |

In Night 0 the transfer at seq 6 reads two earlier failed logins, 15 whole minutes since the SIM swap, a new payee and zero prior outgoing payments in ten minutes. The rule installed at seq 5 can see the logins at seq 2 and 3. The fixture is used only in tests. [Official Night 0, deliveries 0–6](../Night_Watch_Night_0.json), [official English examples, RL §1.7 p. 8](../Night_Watch_Rule_Language.pdf)

All published fact and feature definitions have implementations and value tests. One wording question concerns vocabulary scope. RL §1.5 describes dotted event fields broadly while defining each fact as a §2 keyword, and PS §7.2 instructs readers to ignore extensions. The engine follows the explicit table. A recognized undefined concept reads missing and is omitted from the response. Compiler coverage of free English remains a separate qualification. [Recorded questions](UNRESOLVED_QUESTIONS.md), [compiler coverage](RULE_COMPILER_DESIGN.md)
