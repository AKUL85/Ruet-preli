# Rule compiler design and specification boundary

The Worker compiles supported English at the sequence turn of SESSION_START or RULES_UPDATE. Payments interpret the persisted condition tree. The tests check all three complete §1.7 texts against the two printed interpretations and compare all seven Night 0 HTTP responses with the practice oracle. The complete 16-page source defines precise semantic targets and permits free wording. Coverage of arbitrary hidden paraphrases remains unverified. [Rule Language, §§1.1–1.8 and §2](../Night_Watch_Rule_Language.pdf)

## Questions requiring an authoritative answer

| Question | Why the answer matters | Source |
|---|---|---|
| Does the desk use a bounded set of templates or paraphrase families? If so, can the organizers supply them? | Section 2 identifies each fact by meaning. Section 1.7 permits free wording for the subject, condition, and sentence frame. The three worked rule texts demonstrate two condition trees. They do not establish the acceptance boundary for other English expressions of the same meanings. | RL §§1, 1.7 pp. 3, 7–8 and §2 pp. 9–15 |
| May an open string contain a literal double quote? If so, how is it written **after decoding the outer JSON**? | For a merchant name such as `Agent "North"`, the lexer must distinguish the quote characters belonging to the name from the delimiters in the rule text. The choice determines the exact string used by `eq`. The PDF requires exact quoted text and gives no escape convention or input restriction for this case. | RL §§1.4, 1.7 pp. 5, 7 |
| When two continuing rules both match and give different decisions, which decision is final? How are repeated reasons or a reason of NONE combined? | Evaluation order and stop behavior are explicit. With a matching HOLD rule followed by a matching DECLINE rule requesting freeze, both IDs are known. The final decision governs whether money is reserved or the account is frozen. An official expected response for this pair and its reverse would settle the evaluator contract. | RL §1.2 p. 4, PS §§8.2, 10.2 pp. 11, 13 |

The first two questions concern parsing. The third concerns the later combination of successfully parsed outcomes. The published tie-break for equal priorities is ascending rule ID by Unicode code point. [Rule Language, §1.2 p. 4](../Night_Watch_Rule_Language.pdf)

## Design supported by the documents

| Stage | Contract and engineering design | Source |
|---|---|---|
| Admission | Read `{version, default: {decision, reason}, rules}`. Each input rule has `{id, priority, enabled, text}`. Skip disabled rules. Compile once at the sequence turn of a start or replacement. | RL §§1–1.2 pp. 3–4, PS §9 p. 13 |
| Lexing and parsing | Preserve exact quoted string contents and integer literals. Recognize typed values, lists, scope markers and the spoken outcome in either position. The output condition has exactly one of four shapes: comparison, `all`, `any` or `not`. Grader rules have at most five levels of nesting. | RL §§1.1–1.4 pp. 3–5, §1.7 pp. 7–8 |
| Keyword resolution | Resolve event paths, built-ins and history features against §2, including the exact published windows and current-event inclusion. A recognizable comparison about an undefined concept reads a missing fact. For example, a well-formed condition can test whether an undefined risk score is missing. | RL §§1.4–1.6 pp. 5–6, §2 pp. 9–15 |
| Semantic checks and execution | The typed IR carries `id`, `when`, `then` and `stop`. The outcome carries a decision and reason. An omitted freeze means false and only DECLINE may request freeze. Use a closed operator switch for `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `not_in`, `contains_any` and `is_missing`. A type-mismatched comparison can be intentional. Missing or incompatible operands produce false except for the documented missing test. Negation applies to that Boolean result. | RL §§1.1–1.5 pp. 3–5 |
| Fact discovery | Walk every enabled condition tree at compile time. Keep the built-in and historical keyword union for response projection, including leaves behind short-circuits or later stop rules. Event fields can be read directly for evaluation. Omit them from response facts. Represent missing projected values with JSON null. | RL §§1.5–1.6 pp. 5–6, PS §8.2 p. 11 |
| Installation and replay | Persist a successful compiled snapshot with its sequence, ordered rules and required facts. Use the supplied default when nothing matches. A successful update replaces the complete snapshot for later events. A failed start keeps accounts, config and the supplied default with zero active rules. A failed update keeps the prior snapshot. Both failures consume the turn and replay the original 422. Compilation shares the eight-second request budget. | RL §§1, 1.8 pp. 3, 9, PS §§5.1, 6, 9 pp. 6–7, 13 |

## Implementation choices and limits

- The tokenizer removes quoted data from the grammar token stream. Case folding and punctuation handling apply to surrounding prose. A quoted word such as `"or"` stays a string. The parser accepts unambiguous double-quoted spans. A string needing an undocumented embedded-quote convention can cause compilation failure. [Lexer](../src/rule-compiler/lexer.ts)
- The condition parser recognizes whole clauses, handles operator cues and spoken groups recursively, and checks the complete outcome and stop instruction. Keyword recognition uses a finite vocabulary of subjects and compositional patterns for measures, keys, scopes, windows and thresholds. A recognized risk-score reference or recognized feature with an unpublished window reads missing. Other unresolved English produces a compilation error. [Parser](../src/rule-compiler/parser.ts), [leaf resolution](../src/rule-compiler/leaves.ts) and [historical definitions](../src/rule-compiler/features.ts)
- The typed tree pairs each operator with its allowed operand shape. Integers outside JavaScript's safe range use exact decimal digits in the stored IR. The evaluator uses integer comparisons, strict JSON scalar types, and Unicode NFC and lower-casing for substring matching. [IR](../src/rule-compiler/types.ts) and [evaluator](../src/rule-engine/evaluate.ts)
- Enabled rules are sorted once. The snapshot stores the full dependency set per rule and the union of built-ins and features for response facts. For each selected historical feature the reader seeks the session's SQLite projection by key, qualifying event types and event time. It applies the published sequence bound, filter and current-event convention. The pre-payment account balance and earlier beneficiary and verdict evidence come from the owning session. [Compiler](../src/rule-compiler/compiler.ts), [fact reader](../src/rule-engine/facts.ts) and [feature engine](FEATURE_ENGINE.md)
- A successful update atomically installs a complete versioned program. Previously installed, disabled-only snapshots retain their defaults. Duplicate submissions and payments return their stored replies. The historical English stays in the event journal. [Snapshot handling](../src/sessions/start.ts) and [session repository](../src/storage/session-store.ts)
- Translatable rules with different outcomes install normally. The evaluator provisionally uses the first matching decision in priority and ID order and keeps the reasons and IDs of every match through the first matching stop. Repeated reasons and NONE are preserved. The organizer's mixed-outcome and repeated-reason policies remain open. [Banking engine](BANKING_ENGINE.md)
- Untranslatable English produces HTTP 422 at installation and follows the specified state and replay behavior. [Rule Language §1.8 p. 9](../Night_Watch_Rule_Language.pdf)

## Acceptance evidence

The fixture contains the original English at `deliveries[0].event.config.rules.rules[0]` and `deliveries[4].event.rules.rules[0..1]`. Tests read these original strings and compare the compiled trees with separately transcribed expectations. The expected interpretations come from RL §1.7 p. 8. [Practice fixture](../Night_Watch_Night_0.json) and [worked interpretations](../tests/fixtures/rules/section-1-7.ts)

| Source text | Expected condition | Outcome |
|---|---|---|
| R-1 and R-2 versions of R-ATO-02 | `all(f.mins_since_sim_swap <= 60, counterparty.is_new == true, any(event.amount >= 50000, f.out_count_10m >= 1))` | DECLINE, ACCOUNT_TAKEOVER, freeze, stop |
| R-2 R-ATO-03 | `all(f.failed_logins_45m >= 2, f.mins_since_sim_swap <= 60)` | HOLD, ACCOUNT_TAKEOVER, continue, freeze false |

For the practice transfer at seq 6 the elapsed time is 15 minutes, the payee is new, the amount is 15000, the prior outgoing count is zero, and there were two failed logins in 45 minutes. Only R-ATO-03 matches. The official response reserves 15000 and reports 65000 available. Both rules contribute to the required facts. [Practice fixture, delivery 5](../Night_Watch_Night_0.json)

| Check | Evidence |
|---|---|
| Original English, IR comparison, priority and equal-priority ID ordering, stop, freeze, defaults and per-rule dependencies | [Worked examples](../tests/unit/rule-compiler/examples.test.ts) and [grammar and evaluation tests](../tests/unit/rule-compiler/grammar.test.ts) |
| Twelve event types, 36 event fields, eight built-ins, 49 expanded historical keywords and all outcome words | [Independent keyword fixture](../tests/fixtures/rules/keywords.ts) and [compilation tests](../tests/unit/rule-compiler/grammar.test.ts) and [event-field value checks](../tests/unit/rule-compiler/fields.test.ts) |
| Values for all 49 historical features, inclusive lower boundary, missing keys, latest missing memo, current-inclusive counts and exact large sums | [Historical feature tests](../tests/unit/rule-compiler/history.test.ts) |
| Both successful rule installations and all seven Night 0 responses, pre-payment built-ins, capacity override, persisted freeze, failed update, replay after replacement and restart | [Worker HTTP tests](../tests/integration/session.test.ts) and [fixture replay](../tests/contract/night0.test.ts) |

Run `npm run check` for strict TypeScript checking, a Wrangler dry-run build and all Vitest suites. The Night 0 test compares every graded response field and verifies the presence of a textual explanation where required. Published examples establish the expected trees. The additional phrase fixtures exercise the implemented grammar and do not define organizer-approved wording.
