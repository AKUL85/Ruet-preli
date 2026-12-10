# Rule language and keyword reference

Sources are Night Watch Rule Language (RL) and Problem Statement (PS). The phrase conventions define meanings for freely worded English. The published grammar is for the resulting rule tree.

## Wire format and condition language — RL §§1–1.3 pp. 3–4, PS §9 p. 13

```text
ruleset = {version: string, default: {decision, reason}, rules: [rule, ...]}
rule = {id: string, priority: integer, enabled: boolean, text: English string}
compiled = {id, when: condition, then: {decision, reason, freeze: boolean}, stop: boolean}
condition = {fact: keyword, op: operator, value: JSON value}
          | {all: [condition, ...]} | {any: [condition, ...]} | {not: condition}
```

Version is for logging. IDs are unique within the ruleset. Grader rulesets have the exact structure, valid values and at most five levels of nesting. No additional ruleset validation or feature declarations required. An undefined concept may be intentional. Start installs config.rules. A successful update replaces the **entire** ruleset for later events. Earlier responses stay fixed.

Skip disabled rules. Sort the rest by ascending integer priority, then ascending ID by Unicode code point. A matched stop ends evaluation. An unmatched stop has no effect. Record matching IDs in evaluation order. Use the specified default decision and reason on no match. Only DECLINE rules can request freeze. The cross-match decision and reason combination policy is unresolved (PS §8.2 p. 11, §10.2 p. 13).

## Operators — RL §§1.3–1.5 pp. 4–5

All conditions are Boolean and total. Empty all is true, empty any is false, not negates the entire child. Missing includes JSON null, absent paths, inapplicable fields and undefined concepts. Except is_missing, a missing or incompatible operand makes a leaf false, including neq and not_in. Negating such a false leaf yields true.

| Operator | Semantics |
|---|---|
| eq, neq | Same JSON type. Exact strings, case and whitespace significant. Boolean and numeric types distinct |
| gt, gte, lt, lte | Strict numeric comparison with integer literal, respectively >, ≥, <, ≤. Whole numbers can exceed 32 bits |
| in, not_in | Membership or nonmembership in an array. Compare each element with type-sensitive equality. Empty list gives false/true on a present compatible fact |
| contains_any | String substring match against any list entry after NFC normalization and lower-casing both sides. Empty list false. Empty string entry matches every present string |
| is_missing | Ignore value. True for absent or null. Empty string is present |

Official type example (RL §1.4 p. 5): `counterparty.is_new eq 1` is false even for a new payee because that fact is Boolean. Dotted event paths cannot address array elements.

## English compilation conventions — RL §1.7 pp. 7–8 and §2 p. 15

- Conditions and outcome may change order and span sentences. Every condition component is spoken exactly once without purpose text. Names describe meanings without code identifiers. Outgoing payments are always described using transfer, MFS cash-out, card payment and bill payment together.
- Numbers use exact digits, including negative values, without separators or abbreviation. Taka or minutes can follow. Preserve quoted open strings exactly, including case, spacing and Bangla. Published enums may have uniquely identifying plain-language forms, e.g. “aged 60 or more” means the string 60+. Boolean and null literals retain type. Cross-type literals say their type explicitly.
- “X or more” and “at least X” mean gte. “X or less” and “no more than X” mean lte. “More than” and “less than” are strict. Vague boundaries such as “within”, “over”, “up to” and “around” are excluded.
- “Is not equal to” and “is something other than” mean neq. “It is not the case that” negates the full following group. “Is missing or null” is is_missing. The desk excludes “unless”.
- “Is one of” / “is none of” keep list order, even for a singleton. “Contains any of these, ignoring case” means contains_any. Empty groups and lists explicitly state emptiness and result. “Both”, “either”, “all of these”, “any one of these” and enumerated groups specify scope. There is no ungrouped mixed and/or.
- Outcomes explicitly say approve, hold (for the analysts) or decline, even on the default decision. The five family phrases correspond to the uppercase underscore names in EVENT_SCHEMA.md. “With no fraud reason” gives NONE. “Freeze the account” sets freeze, otherwise false. “Don’t check any further rules” sets stop true. “Keep checking the rest” sets false. Stop behavior is always spoken. The words stop, block, reject, flag and allow are excluded as outcome verbs.
- Enforce the text even if memo or reason suggests a different intent. An unsupported window or invented risk score means a missing fact. No additional fraud heuristic.

## Worked English examples — RL §1.7 p. 8 and Night 0 deliveries[0,4]

Both phrasings of R-ATO-02 (condition first at start, outcome first at update) compile to the same condition and outcome. In tree notation the leaves below give fact, operator and typed value in that order.

```text
R-ATO-02 priority 10 enabled
all(f.mins_since_sim_swap lte 60,
    counterparty.is_new eq true,
    any(event.amount gte 50000, f.out_count_10m gte 1))
=> DECLINE, ACCOUNT_TAKEOVER, freeze=true, stop=true

R-ATO-03 priority 20 enabled
all(f.failed_logins_45m gte 2, f.mins_since_sim_swap lte 60)
=> HOLD, ACCOUNT_TAKEOVER, freeze=false, stop=false
```

R-1 contains only the first rule. R-2 contains both. Each defaults to APPROVE/NONE. Both submissions expect plain ACK. TESTING_STRATEGY.md traces the resulting payment. Other phrase examples in RL §1.7 include a singleton “none of these: BD” (not_in with a one-string array), “one of an empty list” (in with []), and “all of an empty list of conditions” (all with []).

## Compilation failure — RL §1.8 p. 9

Compile within the 8-second request budget. On failure consume the sequence, return 422 COMPILATION_FAILED and replay that same 422 on duplicate. Failed start creates the session with its config and accounts, zero rules and supplied default. Failed replacement retains the previous ruleset in full. Grader always expects ACK and grades later events against correct translations.

## Event paths, built-ins and history — RL §§1.5–1.6 pp. 5–6, §2 pp. 9–15

The keyword table names the twelve banking event types in EVENT_SCHEMA.md (three administrative types are absent from its event-type glossary). For event keywords prefix each of these paths with `event.`. Types, enums and field meanings follow the field dictionary.

```text
type amount account_id
customer.id customer.segment customer.age_band customer.account_age_days
customer.last_active_days customer.avg_monthly_out customer.home_geo
geo device_id rail memo counterparty.account_id counterparty.bank
counterparty.name counterparty.first_seen agent_id card_id merchant.id
merchant.category merchant.country entry_mode biller_category source
source_country success old_device_id new_device_id method
beneficiary.account_id beneficiary.bank beneficiary.name ref_seq verdict
```

| Built-in keyword | Exact value and availability |
|---|---|
| account.balance | Integer available balance immediately before money-out event |
| txn.hour | Integer Dhaka hour of ts, 0–23, money out |
| txn.geo_is_home | Boolean exact geo == customer.home_geo on money out carrying geo |
| txn.amount_pct_of_monthly_avg | Integer floor(amount × 100 / max(1, avg_monthly_out)), money out |
| counterparty.is_new | On TRANSFER, Boolean first_seen is null |
| counterparty.first_seen_days | On TRANSFER, Dhaka calendar date difference from first_seen, missing if null |
| counterparty.confirmed_fraud | On TRANSFER, Boolean payee previously identified by a FRAUD verdict on a transfer in this night |
| counterparty.mins_since_beneficiary_add | On TRANSFER, floor elapsed minutes since last add by same customer of same beneficiary account, missing if never |

Compute features only for events reaching rules. History contains all earlier processed valid unique events of this session, including declines, events before updates and non-money events. Lost, invalid and duplicate events contribute nothing. Match the key to the current event, skip past events without it, and return missing if the current key is absent. Windows include both endpoints [ts − W minutes, ts]. Include current only in rows explicitly saying so, if it qualifies. Distinct aggregation preserves JSON types. Sum skips absent amount. “Minutes since” floors elapsed time. Latest-value features select the latest qualifying event even if its value is absent. No custom windows.

## Historical feature catalogue

Each row below carries its RL §2 page and inherits the history semantics above. The catalogue preserves the official feature identifiers, including the different spellings of count.

| Keyword | Definition | RL page |
|---|---|---:|
| `f.agents_90m` | Number of different values of event.agent_id (values of different types differ) among the earlier MFS cash-outs (MFS_CASHOUT) of the same account (account_id), whose time is in the 90 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | 11 |
| `f.bills_20m` | Number of earlier bill payments (BILL_PAY) of the same account (account_id), whose time is in the 20 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 11 |
| `f.card_30m` | Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 11 |
| `f.card_cnt_5m` | Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 5 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.card_count_10m` | Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.card_max_120m` | Largest event.amount among the earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 120 minutes before this event (both ends of the window included). The current event also counts if it qualifies. Missing if none. | 12 |
| `f.card_max_30m` | Largest event.amount among the earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. Missing if none. | 12 |
| `f.card_txn_15m` | Number of earlier card payments (CARD_TXN) of the same card (card_id), whose time is in the 15 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.cash_count_60m` | Number of earlier MFS cash-outs (MFS_CASHOUT) of the same customer (customer.id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.cash_max_45m` | Largest event.amount among the earlier MFS cash-outs (MFS_CASHOUT) of the same account (account_id), whose time is in the 45 minutes before this event (both ends of the window included). The current event does not count. Missing if none. | 12 |
| `f.cashouts_10m` | Number of earlier MFS cash-outs (MFS_CASHOUT) of the same account (account_id), whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.cp_senders_30m` | Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 30 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | 12 |
| `f.cust_amt_60m` | Sum of event.amount over the earlier transfers or logins (TRANSFER, LOGIN) of the same customer (customer.id), whose time is in the 60 min-utes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | 12 |
| `f.dev_big_60m` | Number of earlier transfers or MFS cash-outs (TRANSFER, MFS_CASHOUT) of the same device (device_id) whose event.amount is at least 10000, whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.dev_fail_30m` | Number of earlier logins (LOGIN) of the same device (device_id) whose event.success equals false, whose time is in the 30 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 12 |
| `f.dev_people_60m` | Number of different values of event.customer.id (values of different types differ) among the earlier logins or transfers (LOGIN, TRANSFER) of the same device (device_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 13 |
| `f.devices_60m` | Number of different values of event.device_id (values of different types differ) among the earlier logins (LOGIN) of the same customer (customer.id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 13 |
| `f.failed_25m` | Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the 25 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 13 |
| `f.failed_logins_{N}m` | Number of earlier logins (LOGIN) of the same customer (customer.id) whose event.success equals false, whose time is in the N minutes before this event (both ends of the window included). The current event does not count. 0 if none. N is 20, 30, 45 or 60; no other window is defined. | 13 |
| `f.last_memo` | The event.memo of the latest earlier event among the transfers (TRANSFER) of the same account (account_id). Missing if there is none, or if that event has no event.memo. | 13 |
| `f.last_out_memo` | The event.memo of the latest earlier event among the transfers or MFS cash-outs (TRANSFER, MFS_CASHOUT) of the same account (account_id). Missing if there is none, or if that event has no event.memo. | 13 |
| `f.last_reset_method` | The event.method of the latest earlier event among the password resets (PASSWORD_RESET) of the same customer (customer.id). Missing if there is none, or if that event has no event.method. | 13 |
| `f.mins_since_device_change` | Whole minutes, rounded down, from the latest earlier event among the device changes (DEVICE_CHANGE) of the same customer (customer.id) to this event. Missing if there is none. | 13 |
| `f.mins_since_fail` | Whole minutes, rounded down, from the latest earlier event among the logins (LOGIN) of the same customer (customer.id) whose event.success equals false to this event. Missing if there is none. | 13 |
| `f.mins_since_login` | Whole minutes, rounded down, from the latest earlier event among the logins (LOGIN) of the same customer (customer.id) whose event.success equals true to this event. Missing if there is none. | 13 |
| `f.mins_since_out` | Whole minutes, rounded down, from the latest earlier event among the transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id) to this event. Missing if there is none. | 13 |
| `f.mins_since_reset` | Whole minutes, rounded down, from the latest earlier event among the password resets (PASSWORD_RESET) of the same customer (customer.id) to this event. Missing if there is none. | 13 |
| `f.mins_since_sim_swap` | Whole minutes, rounded down, from the latest earlier event among the SIM swaps (SIM_SWAP) of the same customer (customer.id) to this event. Missing if there is none. | 13 |
| `f.new_device` | The event.new_device_id of the latest earlier event among the device changes (DEVICE_CHANGE) of the same customer (customer.id). Missing if there is none, or if that event has no event.new_device_id. | 14 |
| `f.out_cnt_60m` | Number of earlier transfers, MFS cash-outs, card payments or bill pay-ments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 14 |
| `f.out_count_{N}m` | Number of earlier transfers, MFS cash-outs, card payments or bill pay-ments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the N minutes before this event (both ends of the window included). The current event does not count. 0 if none. N is 10, 15, 20, 25 or 30; no other window is defined. | 14 |
| `f.out_new_sum_90m` | Sum of event.amount over the earlier transfers (TRANSFER) of the same account (account_id) whose event.counterparty.first_seen is missing or null, whose time is in the 90 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. | 14 |
| `f.out_sum_30m_inc` | Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the 30 minutes before this event (both ends of the window included); events without event.amount are skipped. The current event also counts if it qualifies. 0 if none. | 14 |
| `f.out_sum_{N}m` | Sum of event.amount over the earlier transfers, MFS cash-outs, card payments or bill payments (TRANSFER, MFS_CASHOUT, CARD_TXN, BILL_PAY) of the same account (account_id), whose time is in the N minutes before this event (both ends of the window included); events without event.amount are skipped. The current event does not count. 0 if none. N is 15, 30, 60 or 90; no other window is defined. | 14 |
| `f.payers_60m` | Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 14 |
| `f.senders_15m` | Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 15 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | 14 |
| `f.senders_to_cp_60m` | Number of different values of event.account_id (values of different types differ) among the earlier transfers (TRANSFER) of the same payee account (counterparty.account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event also counts if it qualifies. 0 if none. | 14 |
| `f.small_card_10m` | Number of earlier card payments (CARD_TXN) of the same card (card_id) whose event.amount is at most 100, whose time is in the 10 minutes before this event (both ends of the window included). The current event does not count. 0 if none. | 14 |
| `f.tr_max_60m` | Largest event.amount among the earlier transfers (TRANSFER) of the same account (account_id), whose time is in the 60 minutes before this event (both ends of the window included). The current event does not count. Missing if none. | 15 |
