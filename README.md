# NIGHT WATCH

Cloudflare Workers foundation for the BYTE CITY AI Hackathon banking rule engine. One HTTP Worker validates incoming envelopes and routes each night to its own SQLite-backed Durable Object. All 15 event schemas have runtime validation. Each session validates accounts and profiles, processes sequence gaps, and journals the original HTTP responses for replay.

## Local development

Use Node.js 24.18 or a newer 24.x release, with npm. Install from the lockfile and run the checks from the repository root.

```sh
npm ci
npm run check
npm run dev
```

On this workstation an ancestor directory has its own Node 20 executable. npm prepends ancestor bin directories when it runs scripts. If Wrangler reports Node 20 after you have selected Node 24, run `ln -sf "$(command -v node)" node_modules/.bin/node` after `npm ci` on Linux or macOS. This checkout-local link makes the scripts use the selected Node executable.

Wrangler prints the local URL (normally http://localhost:8787). No credentials or external services are needed. The binding comes from wrangler.jsonc. Local development data persists under .wrangler/state and integration tests use their own temporary directory. The optional .dev.vars.example documents the local environment.

```sh
curl -i http://localhost:8787/health
curl -i http://localhost:8787/decide -H 'Content-Type: application/json' -d '{
  "session_id":"demo","seq":1,"type":"SESSION_START",
  "ts":"2026-12-10T22:30:00+06:00","received_at":"2026-12-10T22:30:00+06:00",
  "config":{
    "night_start":"2026-12-10T22:30:00+06:00","night_end":"2026-12-11T04:00:00+06:00",
    "hold_capacity_per_hour":5,"gap_timeout_ms":1500,
    "accounts":[{"account_id":"A-1","customer_id":"C-1","balance":80000}],
    "rules":{"version":"initial","default":{"decision":"APPROVE","reason":"NONE"},"rules":[]}
  }
}'
```

The first call returns 200 with `{"status":"ok"}`. The second returns 200 with the plain ACK. Repeat the same start after restarting Wrangler to recover the cached response. Changing the opening balance for the existing sequence yields 409 PAYLOAD_MISMATCH. Use a different session_id for a separate night.

| Command | Purpose |
|---|---|
| npm run types | Generate runtime and Env binding declarations from the installed Wrangler and project configuration |
| npm run typecheck | Generate declarations, then strictly type-check the Worker, tests and Vitest config |
| npm run build | Bundle the Worker into dist with a Wrangler dry run |
| npm test | Run all suites and refresh the practice and adversarial reports |
| npm run test:unit | Run the unit and virtual-clock SQLite suites |
| npm run test:integration | Exercise the Worker HTTP API, storage and restart behavior locally |
| npm run test:contract | Check the differential comparator, scoring, failure diagnostics and Night 0 |
| npm run test:night0 | Replay the untouched official JSON against a fresh local service and write both Night 0 reports |
| npm run test:adversarial | Run the independent synthetic scenarios and write their pass/fail summary |
| npm run check | Run typecheck, dry-run build and tests in sequence |

## Practice evaluation

The replay reads all fixture deliveries and their block order. Sequential deliveries wait for their responses. Out-of-order requests overlap with a 20 ms target stagger. The JSON report ties each result to its fixture index, session, sequence, measured dispatch times, HTTP status, expected body and actual body. A failing delivery includes JSON Pointer differences and preceding session evidence. [Replay results](reports/night0-results.json), [Night 0 summary](reports/night0-summary.md), [synthetic scenario results](reports/adversarial-summary.md)

On Night 0 the fixture publishes an aggregate Saved amount and no individual fraud labels. The scorer explains the label inference, recomputes Saved from actual decisions and preserves the published null normalization. Synthetic scoring tests also use independently supplied labels. [Test strategy](docs/TESTING_STRATEGY.md)

## Reliability qualification

Run `npm run test:performance` for the local burst and long-history measurements. Run `npm run test:soak` for a short health, credit and duplicate-replay smoke test. The reliability audit gives the full-length probe settings and describes the hosted checks still outstanding. [Performance results](reports/performance-results.md) · [Reliability audit](docs/RELIABILITY_AUDIT.md) · [Security audit and input ceilings](docs/SECURITY_AUDIT.md)

## Runtime and storage

The Worker handles health directly. For a decision, it checks JSON shape, event type, sequence, whole-second Dhaka timestamps and receipt-time validity. It selects the Durable Object with SESSIONS.getByName(session_id). There is one object identity and private database per exact session name. The object's synchronous initialization and storage calls let each start complete atomically. Other sessions have independent ownership.

The project pins Wrangler 4.172.1 and uses the 2026-12-01 compatibility date. The Wrangler binding points to the named BankingSession module export. The class declaration uses `exports.BankingSession` with `type: "durable-object"` and `storage: "sqlite"`. The local schema version controls application tables inside each object. This is separate from Cloudflare's class lifecycle configuration. [Cloudflare Durable Object class exports](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)

| SQLite table | Durable contents |
|---|---|
| schema_version | Applied database layout |
| session | Session identity, next sequence and validated initial config |
| accounts | Account ownership, freeze sequence and first accepted customer profile |
| account_ledger | Opening and available balances, reserved principal and cumulative approved debits, credits, captures and releases |
| ledger_entries | Individual debit, credit, reserve, capture and release postings, keyed by triggering event and account |
| hold_hours | Count of final holds per Dhaka date and hour |
| rulesets | Active rules snapshot keyed by installation sequence |
| events | Accepted sequence, event time and type, canonical full payload, SHA-256 digest, original HTTP status and response bytes as JSON text. This journal also provides event history |
| feature_history | Validated history fields keyed by sequence, with indexes for account, customer, device, card, payee, login and beneficiary lookups |
| inbox | Valid waiting events, payload digests, original admission time, gap expiry and request cutoff |
| abandoned | Inclusive ranges of permanently skipped sequence numbers |
| fraud_payees | Exact payee key and first confirmation sequence from a FRAUD verdict on a processed transfer |
| holds | Principal, source, transfer payee, optional INTERNAL receiver, original hour, open/captured/released state and verdict sequence |

The object accesses tables with ctx.storage.sql.exec and bound values. Initialization uses ctx.storage.transactionSync. Input amounts are validated safe integers. BigInt arithmetic and decimal storage preserve exact balances and totals even when many individually valid credits accumulate. A posting, its response, any hold resolution and the cursor update commit together. [Cloudflare SQLite storage API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)

A per-session alarm can finish a pending payment after an instance restart. A live HTTP request also has a local timer for the gap. Both read the same inbox, and each commit includes the response, money effects, skipped range and next sequence. The status view exposes pending, processed and abandoned slots. The project uses nodejs_compat for native SHA-256. [Sequencing, timing assumptions and test coverage](docs/SEQUENCING.md)

## Phase boundary

The banking engine applies the seven-step payment pipeline. Schema v5 reconstructs the ledger from recorded decisions and verdicts and reconciles both balances before completing the upgrade. [Banking engine](docs/BANKING_ENGINE.md) and [ledger model](docs/LEDGER_MODEL.md)

The fact engine supports all 36 event fields, eight built-ins and 49 historical keywords. SQLite schema v4 builds its indexes from each existing session's journal. New live rules can read the full earlier history of that session. [Feature semantics, query strategy and test evidence](docs/FEATURE_ENGINE.md)

- SESSION_START and RULES_UPDATE compile enabled English rules once into a typed SQLite snapshot. Unresolved rulesets receive 422 with the documented start/update recovery. The local HTTP test exercises all seven official Night 0 deliveries. [Compiler, verified coverage and limits](docs/RULE_COMPILER_DESIGN.md)
- Duplicate identity uses structural JSON equality, including extension fields and received_at. Object key order is ignored. This is a provisional interpretation recorded in the Phase 0 audit.
- Subsequent requests validate the entire event and session relationships before committing. Missing slots wait for config.gap_timeout_ms. A late copy of a skipped event gets STALE_SEQ. Closed sessions retain cached replies.
- For a ruleset with no enabled rules, outgoing events use its default after the frozen/funds checks. Incoming credits, outgoing debits, reservations, capacity overrides, INTERNAL receiver credits and analyst resolutions are transactional. RULES_UPDATE replaces the active snapshot on success and preserves it after a 422.
- Free-form paraphrase coverage, the official combining policy for potentially conflicting matches and production qualification remain open. [Validation order and error behavior](docs/EVENT_SCHEMA.md)
- The participant guidelines remain missing. Their conduct and submission requirements await review. [Phase 0 audit and traceability](docs/REQUIREMENTS.md)

## Project layout

```text
src/
  index.ts                   Worker entry point and Durable Object export
  router/gateway.ts          HTTP methods, health, validation and routing
  api/responses.ts           JSON errors and stored replies
  types/events.ts            Event types and envelope interface
  schemas/                   Typed schemas for every event and nested block
  validation/                Envelope, ownership and immutable-profile checks
  banking/                   Payment decisions, hourly capacity, freeze and verdict handling
  ledger/                    Exact per-account totals, individual postings and schema v5 recovery
  rule-compiler/             Lexer, parser, keyword registry, typed snapshots
  rule-engine/               Condition evaluation, fact selection and response projection
  feature-engine/            Indexed history calculations, scalar values and exact arithmetic
  durable-objects/           BankingSession Cloudflare adapter
  sequencing/                Ordered admission, replay, request deadlines and payload hashes
  sessions/                  Start outcome and structural payload identity
  storage/                   Native SQLite schema and session repository
tests/
  unit/                      Validation, gateway, virtual-clock and SQLite recovery tests
  integration/               Local runtime, HTTP, SQLite, isolation and restart
docs/                        Phase 0 source-linked specifications and plans
wrangler.jsonc               Public Worker and SQLite class binding
tsconfig.json                Strict Worker compiler configuration
tests/tsconfig.json          Strict Node test compiler configuration
vitest.config.ts             Test selection and time budgets
package.json                 Commands and pinned dependencies
package-lock.json            Reproducible installation
```

The integration suite reads disposable test databases to synchronize on pending and processed states. One upgrade test restores the version-4 layout in a stopped local runtime and verifies migration through HTTP. It checks balances, active rules, stored history and replies, then starts a fresh runtime against the same files and verifies replay and conflict handling over HTTP.
# Ruet-preli
