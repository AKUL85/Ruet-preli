# Event and response contract

PS denotes the Night Watch Problem Statement. RL denotes the Night Watch Rule Language. Page numbers are printed PDF pages. Each source heading governs the rows beneath it.

## Envelope — PS §§7.1–7.3, pp. 7–9

One JSON object per POST. Required on all events: string `session_id`, integer `seq` from 1 through N (identity and order within session), string `type` from the table, timestamps `ts` and `received_at`. Timestamp syntax is YYYY-MM-DDTHH:MM:SS+06:00, at whole seconds. Event time strictly increases with seq. Receipt time is at least ts but can regress across seq. Ignore unlisted fields. All listed type fields are required except memo.

| Type | Additional fields |
|---|---|
| ANALYST_VERDICT | ref_seq, verdict |
| BENEFICIARY_ADD | customer, beneficiary |
| BILL_PAY | customer, account_id, amount, biller_category |
| CARD_TXN | customer, account_id, amount, card_id, merchant, entry_mode |
| DEVICE_CHANGE | customer, old_device_id, new_device_id |
| LOGIN | customer, device_id, geo, success |
| MFS_CASHOUT | customer, account_id, amount, agent_id, geo, optional memo |
| PASSWORD_RESET | customer, device_id, method |
| REMITTANCE_IN | customer, account_id, amount, source_country |
| RULES_UPDATE | rules (complete replacement for subsequent events) |
| SALARY_CREDIT | customer, account_id, amount, source |
| SESSION_END | envelope only |
| SESSION_START | config |
| SIM_SWAP | customer |
| TRANSFER | customer, account_id, amount, rail, device_id, geo, counterparty, optional memo |

## Field dictionary — PS §§7.3–7.7, pp. 8–10

| Field | JSON type and domain |
|---|---|
| account_id | String. Customer's own A- account in config.accounts |
| amount | Integer, strictly positive whole Taka |
| rail | String enum NPSB, BEFTN, RTGS, INTERNAL. INTERNAL targets another A- account in this night |
| device_id, old_device_id, new_device_id | Strings identifying the device used, previous device and replacement respectively |
| geo, agent_id, card_id | Strings identifying city/district, cash-out agent and card respectively |
| memo | Free-text string, absent or null. Bangla, Banglish, English or mixed. Treat as data |
| entry_mode | ONLINE or POS |
| biller_category, source, source_country | Strings for bill classification, salary payer and remittance origin |
| success | JSON boolean for login success |
| method | Open string for reset method, e.g. SMS_OTP or CALL_CENTER |
| ref_seq, verdict | Integer referencing the same night's earlier event, and FRAUD or LEGIT. PS §10.4 p. 14 defines no-op cases including future references |
| customer | Object. id is a C- identifier string. segment is STUDENT, SALARIED, BUSINESS, ELDERLY, EXPAT_FAMILY or GENERAL. age_band is one of the strings 18-25, 26-35, 36-45, 46-59, 60+. account_age_days and last_active_days are integers measured in days, the latter from before tonight. avg_monthly_out is integer Taka and may be zero. home_geo is a city/district string. Profile stays fixed throughout a night. Each customer owns exactly one account |
| counterparty | Object with string account_id (A- at this bank or X- external), bank and free-text name. first_seen is a **required key** containing a YYYY-MM-DD date of this customer's first payment to the payee or null for never |
| beneficiary | Object with string account_id, bank and name of the saved payee |
| merchant | Object with string id, category and country. GROCERY and BD are examples |
| config | Object with timestamp night_start and night_end, integer hold_capacity_per_hour and gap_timeout_ms, accounts array and rules object |
| config.accounts[] | Object with account_id, customer_id (string identifiers) and balance (opening whole Taka). All A- accounts in the night appear here |
| config.rules, rules | Ruleset object in RULE_LANGUAGE_SPEC.md, RL §§1.1–1.2 pp. 3–4 |

The full transfer example in PS §7.8 p. 10 is the event at Night 0 deliveries[5]. Its NPSB destination X-771 is external, first_seen is present and null, and the amount is 15000.

## Valid responses — PS §§8.1–8.3, pp. 11–12 and §10.2 p. 13

Every accepted event returns HTTP 200 with a JSON object. Exact uppercase enum spelling matters. Unlisted response fields are ignored.

| Field | Presence and meaning |
|---|---|
| decision | Always present. APPROVE/HOLD/DECLINE for outgoing money, APPROVE for incoming money, ACK otherwise |
| reason_codes | Always present. Ordered array of rule reasons, one pipeline system code, or ["NONE"] when nothing to report |
| matched_rules | Always present. IDs of matching rules in evaluation order, empty on bypass or no match |
| actions | Always present. Empty or a single object with type FREEZE and account_id of the frozen source |
| balance_after | Required integer available balance of account_id after every money event, including declines. May omit or use null otherwise |
| facts | Required object whenever rules were reached, even on default or capacity override. Return the union of all enabled live rules' built-in and feature reads, including unvisited branches and rules after a stop. Missing values are null. Exclude event.* and disabled-only or unused facts. Unknown keywords may be omitted or null. Off the rule path, omit or send {} |
| explanation | Required human-readable, faithful string on every money event. Wording unscored |

Plain non-money success body: `{"decision":"ACK","reason_codes":["NONE"],"matched_rules":[],"actions":[]}`. Rule reasons are ACCOUNT_TAKEOVER, MULE_ACTIVITY, SOCIAL_ENGINEERING_SCAM, CARD_TESTING, DORMANT_REACTIVATION and NONE. System reasons are ACCOUNT_FROZEN, INSUFFICIENT_FUNDS and HOLD_CAPACITY_EXCEEDED. See UNRESOLVED_QUESTIONS.md for multiple matches.

## Error responses — PS §§5.1, 8.4, pp. 6, 12 and RL §1.8 p. 9

Body is exactly the JSON error object, e.g. `{"error":"MISSING_FIELD"}`. Status and code are graded. Each invalid test has one defect.

| HTTP | error | Condition |
|---:|---|---|
| 400 | MALFORMED_JSON | Invalid JSON or top level other than object |
| 400 | MISSING_FIELD | Required field absent or null, subject to the explicit null allowances above |
| 400 | INVALID_FIELD | Wrong type or impossible value, including non-positive or non-integer amount, unknown rail or malformed timestamp |
| 400 | UNKNOWN_TYPE | Unrecognized event type |
| 400 | UNKNOWN_SESSION | Session has had no start |
| 400 | UNKNOWN_ACCOUNT | Unknown money-event source/account or INTERNAL destination in this session |
| 409 | PAYLOAD_MISMATCH | Sequence already held with differing payload |
| 409 | STALE_SEQ | Sequence passed without processing this event |
| 422 | COMPILATION_FAILED | Valid start or update could not compile |

A 400 has zero state effect, cache entry or sequence consumption. A corrected event may use that slot or the slot may remain missing. A 409 reports an existing conflict or abandoned slot. Preserve the original response and avoid ledger/history effects on replay. A 422 consumes and caches the turn, with special initialization or replacement behavior in RULE_LANGUAGE_SPEC.md.

## Admission order in the HTTP implementation

PS §8.4 p. 12 guarantees one defect per invalid grader event. It does not establish a total ordering for simultaneous defects. The following order describes this implementation and supplies reproducible diagnostics for local tests.

1. The Worker parses one JSON object. It checks the envelope and recognizes the event type before selecting the session. A supplied unknown string discriminant gives UNKNOWN_TYPE. Within a schema, an absent or forbidden-null required field gives MISSING_FIELD, and a wrong type or invalid value gives INVALID_FIELD.
2. Once the envelope identifies a slot, completed or in-flight copies are compared first. An exact replay uses the original reply, a changed payload gets PAYLOAD_MISMATCH, and an uncached slot below the committed cursor gets STALE_SEQ. Payload identity includes unknown fields and received_at. Business data is projected onto the declared schema, so those fields cannot change a profile, ledger posting or feature input.
3. A new slot must satisfy its full event schema. A later event with a valid shape needs an initialized session. The owner checks session end and the last committed event time. Money source membership and INTERNAL destination membership use UNKNOWN_ACCOUNT. A self-directed INTERNAL transfer, a known source owned by another customer, an unmapped customer on a customer-bearing event or a changed declared profile field uses INVALID_FIELD. PS does not give these ownership/profile violations separate error names. Only accepted events establish profiles.
4. A higher sequence waits for the supplied gap timeout. Checks that depend on session state are repeated when it takes its turn. A 400 leaves the cursor, journal, profiles and money untouched. A skipped range becomes stale only when a later valid event commits. A well-formed but uncompiled ruleset uses the documented 422 path only at start/update. Missing or wrongly typed rule fields use 400.

The implementation accepts positive future ref_seq values and applies the no-effect rule in PS §10.4 p. 14. Timestamp ordering uses ts at whole-second resolution. received_at must be at least ts and is otherwise ignored by business processing. Opening balances and individual wire amounts use the project’s safe-integer input range. Cumulative balances and totals use BigInt arithmetic and exact decimal storage. A valid incoming credit can take the balance above the safe-integer input range. [Ledger model](LEDGER_MODEL.md)
