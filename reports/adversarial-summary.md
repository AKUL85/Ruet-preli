# Synthetic adversarial evaluation

**12/12 passed**, 0 failed, 0 skipped or pending. Run-level errors: 0.

| Scenario | Outcome |
|---|---|
| abandons two missing slots at the virtual deadline and rejects a copy four seconds after abandonment | passed |
| captures and releases INTERNAL holds once, exhausts capacity, labels the payee and persists a sender freeze across restart | passed |
| differentially replays a 30-request reverse-order burst across 24 account balances and two opposite defaults | passed |
| distinguishes invalid, pending, failed and permanently abandoned slots across a policy replacement and cold restart | passed |
| fills a gap one millisecond before expiry while an identical pending request and a conflicting copy race | passed |
| installs replacement rules over older history, honors priority and stop, and retains them after a failed compilation | passed |
| keeps rejected requests out of history and enforces replay identity after correction | passed |
| orders joint withdrawals after concurrent credits and spends the same funds only once | passed |
| reconciles a midnight hold, an inclusive payee window and a cross-sender freeze through replacement and restart | passed |
| reconciles two simultaneous nights to the exact Taka through reversed waves, duplicate transfers and alternating verdicts | passed |
| recovers a night from a failed initial compilation using its supplied default and then a valid replacement | passed |
| rejects a real HTTP late copy four seconds after a confirmed abandonment and keeps the other slot missing | passed |

Scenarios use synthetic events and independent expected outcomes. Gap-boundary scenarios advance a virtual clock against real session SQLite. HTTP scenarios use isolated local Worker storage.
