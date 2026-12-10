# Session ledger

The ledger records each financial posting with its triggering event sequence and maintains an account summary in the same SQLite transaction. The summary gives the amount available for the next decision without replaying earlier payments. Opening amounts and posting amounts use the project's validated safe-integer inputs. All balance and total arithmetic uses BigInt. Cumulative values are stored as canonical decimal text in STRICT tables so they remain exact beyond JavaScript's safe range and SQLite's signed 64-bit range. The HTTP serializer writes an exact JSON integer for balance_after and numeric facts. [Ledger implementation](../src/ledger/ledger.ts), [session transaction](../src/storage/session-store.ts)

## Account reconciliation

For each account, at every committed sequence:

```text
available = opening + credits − approved_debits − captured − reserved
reserved  = total RESERVE postings − captured − released
```

Credits include salary, remittance and the receiving leg of an INTERNAL transfer. Approved debits count outgoing payments immediately approved, including capacity overrides. Captured and released totals count the principal of resolved holds. A capture has already reduced available at reservation time. Released funds restore available through a reduction in reserved. [PS §§10.1–10.4 pp. 13–14](../Night_Watch_Problem_Statement.pdf)

| Posting | Available change | Reserved change | Lifetime total | Sequence |
|---|---:|---:|---|---|
| CREDIT | +amount | 0 | credits increases | Credit event, approved INTERNAL payment or LEGIT verdict |
| DEBIT | −amount | 0 | approved_debits increases | Approved outgoing payment |
| RESERVE | −amount | +amount | Principal enters the open reserve | Final HOLD |
| CAPTURE | 0 | −amount | captured increases | First effective LEGIT verdict |
| RELEASE | +amount | −amount | released increases | First effective FRAUD verdict |

For example, an INTERNAL HOLD of 300 on a source with 1,000 available leaves 700 available and 300 reserved. A receiver with 50 available still has 50. LEGIT leaves the source at 700, closes its reserve and brings the receiver to 350. FRAUD instead brings the source back to 1,000 and leaves the receiver at 50. Both outcomes leave one used hold slot for the original hour. [PS §§10.1–10.4 pp. 13–14](../Night_Watch_Problem_Statement.pdf)

## Durable records

| Table | Identity and contents |
|---|---|
| accounts | Per-night account and customer identity, profile and frozen_at_seq. |
| account_ledger | One row per account with immutable opening, available, reserved, approved_debits, credits, captured and released. |
| ledger_entries | One posting per (event_seq, account_id, kind), indexed by account and sequence. Amount is positive integer Taka. RESERVE, CAPTURE, RELEASE and the receiver's capture credit reference the original hold_seq. Declines and ineffective verdicts have no posting rows. |
| holds | Original event_seq, source, amount, exact JSON-encoded transfer counterparty, optional INTERNAL destination, Dhaka hour, resolution and resolving verdict seq. SQLite derives state as OPEN, CAPTURED or RELEASED directly from the stored verdict. Only an earlier OPEN row can transition. |
| hold_hours | Each local date/hour maps to its number of final holds. Its conditional increment arbitrates the final slot. A zero capacity produces zero slots. |
| events, feature_history, fraud_payees | Original response and full event journal, indexed feature inputs and first fraud confirmation for each payee. The full journal also records administrative events that produce no financial postings. |

The session Durable Object owns the database. The sequence coordinator admits an event once and the synchronous commit covers all postings, both accounts on an INTERNAL transfer, hold state, capacity, freeze, payee evidence, history, response and sequence cursor. Replaying a payment or verdict reads its stored bytes. A failing receiver leg or settlement aborts the entire commit, allowing a retry to apply the event once. [Schema](../src/storage/schema.ts), [ordered commit](../src/storage/session-store.ts), [sequencing contract](SEQUENCING.md)

## Upgrade from existing nights

Schema version 5 initializes summaries from the original session configuration. In batches of 64 historical events it applies the **stored money decisions** and looks up the first effective verdict for each hold by its recorded resolved_seq. It derives the hour and original counterparty of each hold and rebuilds hourly usage from all final holds, including closed ones. This requires one pass over committed financial history on upgrade. The migration compares every reconstructed available and reserved amount with the previous account columns before retiring those columns. Any discrepancy aborts the migration transaction. Cached responses and compiled rules stay available for replay. [Migration](../src/ledger/migration.ts)

The upgrade test covers an incoming credit, approved INTERNAL debit and credit, captured INTERNAL hold, released external hold, open bill hold and an insufficient-funds decline. Separate fault-injection tests abort writes during a two-account payment and during each kind of verdict. Tests inspect account totals, posting references, hold state and fraud evidence before retry. [Ledger and migration tests](../tests/unit/banking/ledger.test.ts), [transaction rollback tests](../tests/unit/sequencing.test.ts)
