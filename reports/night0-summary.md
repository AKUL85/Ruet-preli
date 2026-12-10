# Night 0 replay

Night **P-03** on path **main**. Local Worker HTTP replay. **7/7 deliveries passed**, 0 failed.

| Dispatch | Fixture index | Session | Seq | Type | Wave | Expected / actual HTTP | Result |
|---:|---:|---|---:|---|---|---|---|
| 1 | 0 | S-014 | 1 | SESSION_START | seq | 200 / 200 | Pass |
| 2 | 1 | S-014 | 2 | LOGIN | seq | 200 / 200 | Pass |
| 3 | 3 | S-014 | 4 | SIM_SWAP | ooo 0 | 200 / 200 | Pass |
| 4 | 2 | S-014 | 3 | LOGIN | ooo 0 | 200 / 200 | Pass |
| 5 | 4 | S-014 | 5 | RULES_UPDATE | seq | 200 / 200 | Pass |
| 6 | 5 | S-014 | 6 | TRANSFER | seq | 200 / 200 | Pass |
| 7 | 6 | S-014 | 7 | SESSION_END | seq | 200 / 200 | Pass |

## Differences

No field differences or timing failures.

## Saved Taka

| Component | Taka |
|---|---:|
| Fraudulent principal held or declined | 0 |
| Legitimate principal held or declined | 15000 |
| Computed Saved | **-22500** |
| Published saved_reference | -22500 |
| Published saved_if_answered | -22500 |

The fixture's night_taka is `null`. Normalization does not apply to this fixture.

The published reference is the all-legitimate minimum for the reference-stopped payments. Their labels are inferred from that aggregate.

The explanation was checked for a nonempty string on money responses. Its wording is unscored. Hidden-night and host qualification require separate evidence.

[Field-level results and diagnostic state](night0-results.json)
