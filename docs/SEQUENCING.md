# Sequencing, concurrent delivery and replay

Each session owns one SQLite database. The Worker selects the Durable Object by the exact session ID. The object's admission and commit paths run synchronously until they have either obtained a response or registered a waiter. Other calls can enter the same object while a request waits for a missing event. Different sessions share neither a lock nor a database.

## Contract

| Requirement | Official source |
|---|---|
| Return one synchronous HTTP result per delivery, within eight seconds. A grader timeout fails the event and gives it no monetary effect. | Problem Statement §§5–5.1 p. 6, §§6.2, 12 pp. 7, 15 |
| Each night has an independent sequence. The grader sends start at 1 alone, waits for its response, and ends at N. Delivery can overlap within and between nights. | Problem Statement §6 p. 7 |
| Use seq for order, ts for event-time calculations, and the configured gap timeout for missing slots. The official timeout is 1500 ms, wave stagger is at most 100 ms and a late dropped copy arrives at least four seconds after abandonment. | Problem Statement §§6.2, 7.2, 7.7 pp. 7–8, 10 |
| Cached duplicates receive their original response after later state or rule changes. A conflicting payload receives 409 PAYLOAD_MISMATCH. A passed-over sequence receives 409 STALE_SEQ. A 400 leaves the slot available. | Problem Statement §§6, 8.4 pp. 7, 12 |
| Past-event features depend on processed history and event time. Rule replacement can introduce features over earlier events. A 422 consumes the turn and replays with the same response. | Rule Language §§1.5–1.8 pp. 5–9 |

## Durable state and transitions

| State | SQLite representation | Outcome on delivery |
|---|---|---|
| Unseen | Sequence at or above session.next_seq, absent from inbox and events | Validate. Process the expected sequence immediately or enqueue a higher sequence. |
| Pending | inbox stores seq, canonical JSON, SHA-256, admission time, gap expiry and request cutoff | An identical retry joins the pending result. A mismatch returns 409 immediately. Neither operation resets the gap. |
| Processed | events stores seq, type, ts, canonical JSON, digest, status and serialized response | Return the stored HTTP status and body for an identical payload. Return 409 PAYLOAD_MISMATCH for a conflict. |
| Abandoned | abandoned stores inclusive missing ranges below session.next_seq | Return 409 STALE_SEQ. Persisting an interval makes skipping even a very large hole a single insert. |

The sequence_status view exposes the three recorded states. On an ordered commit, one SQLite transaction journals the event, applies account and rule changes, finalizes the response, removes the inbox row, records any skipped prefix and advances next_seq. A storage exception rolls back that entire commit. An invalid buffered event leaves no journal entry or financial effect and its slot remains available for correction until a later valid event passes it. Start and end responses follow the same replay rules. Existing version-1/2 databases acquire digests and skipped ranges from the committed journal during migration.

Exact replay compares both the digest and canonical JSON. The serializer sorts object keys, preserves array order, JSON types and exact strings, and compares equivalent JSON numeric spellings by value. Decimal values in extension fields that would round to the same JavaScript number retain distinct identities. The raw event used for identity includes received_at, extra fields and optional-field presence. Domain validation separately projects the declared fields. Replay reads the journal before rule evaluation, money effects, hold resolution or history insertion.

## Gap recovery and time budgets

The object persists absolute server-clock deadlines so a new instance can interpret them. Admission time measures delivery delay. Banking features and Dhaka clock-hour buckets use event ts. A live HTTP waiter wakes the coordinator at its persisted deadline. A per-object storage alarm can also drain the inbox after the original request or object instance disappears. All wake paths reread SQLite and can safely run again. The original client connection can break on a runtime restart. A retry can join a pending event or recover a committed result. Cloudflare supports one durable alarm per object and can delay delivery during failover. [Alarm semantics](https://developers.cloudflare.com/durable-objects/api/alarms/) and [SQLite atomicity and alarm timing](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)

The following choices need organizer verification.

- An admitted higher sequence supplies evidence for all missing lower slots. Its gap deadline is admission plus the configured timeout. At expiry, process the lowest available event up through the expired witness in ascending order, recording each skipped prefix when a later event commits. For example, if 6 arrives first and 4 arrives 100 ms later, with 1 committed, expiry of 6 permits processing 4 then 6, abandoning 2–3 and 5. If 4 arrives first and 6 arrives later, the gap at 5 gets the remaining wait on 6's own deadline.
- A missing event admitted strictly before expiry fills its slot. At the exact deadline, the coordinator drains elapsed gaps before admitting a new sequence, even if the platform alarm is late. The published grader margins avoid this tie.
- All submitted fields participate in replay identity. An absent memo, a null memo and a changed received_at are distinguishable payloads. Closed nights retain their journal and skipped ranges through the evaluation period.
- The request budget starts at Worker ingress. The implementation reserves 500 ms for returning a decision and 200 ms at the gateway for the HTTP transport. An unresolved inbox entry that reaches the internal cutoff is removed without consuming its slot or posting money. A stalled request can receive HTTP 504 GATEWAY_TIMEOUT, an operational failure that fails grading. The same guard covers a custom gap longer than the remaining HTTP budget. The service never shortens the configured gap to generate an early banking decision. A host outage can still prevent timely HTTP delivery. The official documents give no successful response for an irreconcilable timing configuration and all contest nights specify 1500 ms.

## Reproducible checks

| Scenario | Evidence |
|---|---|
| 1–2–3, 1–3–2, 1–4–3–2, reversed receipt times, equality and one millisecond before expiry, sparse and successive holes, late copy four seconds after abandonment | Virtual server clock with real SQLite in tests/unit/sequencing.test.ts |
| Simultaneous copies, pending/processed conflicts, rule replacement, 422, repeated reservation and analyst resolution | Exact status/body, journal, cursor and account assertions in the same unit suite |
| Rollback during an INTERNAL posting, re-opening a pending or processed database, retry after restart, old journal migration | File-backed SQLite, an injected failing SQL trigger and fresh coordinator instances in the same unit suite |
| Two simultaneous withdrawals, 30 HTTP requests across two nights and two accounts, a waiting night alongside an immediately serviceable one | Local Wrangler HTTP tests in tests/integration/session.test.ts |
| Whole workerd restart after confirmed durable admission | The integration test observes the inbox row, stops the runtime, verifies the row on disk, restarts and observes an autonomous alarm commit before replaying the payment over HTTP. |
| Timeout safety | The unit suite advances the clock through an unresolved cutoff. The gateway test stalls the RPC under fake timers. The integration suite checks the eight-second bound for every burst response and for a permanent 1500 ms gap. |

Run these checks with `npm run check`. Local measurements exercise the runtime and the configured timing policy. Public-host latency and the 48-hour evaluation window require separate operational qualification.
