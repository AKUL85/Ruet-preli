# Scoring, operations and submission

## Official grading — Problem Statement (PS) §11 pp. 14–15

| Dimension | Maximum marks |
|---|---:|
| Facts & Features | 18 |
| Rule Engine | 14 |
| Concurrency | 12 |
| Out-of-order Handling | 12 |
| Consequences (Taka) | 12 |
| Ledger | 10 |
| Idempotency | 9 |
| Validation | 7 |
| Isolation | 6 |
| **Total** | **100** |

Each graded status or error code, decision, reasons, matches, actions, available balance and individual facts value is a check in one dimension. Check-based marks equal dimension weight × checks passed / checks in dimension. Rule translation is graded through observable effects. Each night is scored independently. After a wrong decision the grader compares later responses against the state implied by the team's own earlier answers. The attacker may return after an attack succeeds. Duplicates must repeat the team's own original answer. Explanation text is required on money events but unscored (PS §§6–6.1 p. 7, 8.2 p. 11). Failed compilation has its own grading rule (RL §1.8 p. 9).

**Consequences.** For each night containing fraud, Saved = fraud Taka held or declined − 1.5 × legitimate Taka held or declined. Normalize as min(1, max(0, Saved_team / Saved_correct_service)). Consequence marks equal 12 × the average normalized score across fraud nights. The statement assigns 0 for declining everything and 1 for exact official decisions, even if those decisions miss fraud or block a legitimate payment. Ranking order is total score, then total Taka saved, then explanation video. See UNRESOLVED_QUESTIONS.md for a zero denominator. (PS §§11.1–11.2 p. 15.)

## Operating envelope — PS §§4–5.1 p. 6, §6.2 p. 7, §12 p. 15

- Public HTTPS. Readiness is HTTP 200 from GET /health within 90 seconds of the grader's **first call**. Each POST /decide must answer within 8 seconds including compilation and any buffering.
- Valid HTTP 200 JSON is compared field by field. HTTP 400/409 must match the expected status and code. A 422 on start/update continues the night but loses that event's checks. Any other status or non-JSON response fails every check on the event. A timeout fails all checks and the event has no money effect in grading. Downtime loses checks until recovery, with no reruns.
- Several nights run at once. Bursts reach about 30 requests. Stagger inside an out-of-order wave is ≤100 ms. The official timing table specifies 1500 ms in every night, carried in config.gap_timeout_ms. A dropped event's late copy arrives ≥4 seconds after abandonment.
- Keep the service up for the full 48-hour evaluation. Hosting is the team's responsibility and choice. A small efficient free-tier instance is suggested. Latency, readiness and uptime are enforced. Load is informational.

## Contest milestones — PS p. 4, §4 p. 6, §13 p. 15, §14 p. 16

Bangladesh time (UTC+06:00). Release and build window on 10 December 2026 from 6 PM to 10 PM. Before 10 PM submit the deployed base URL, GitHub repository (public or shared with organizer account) and explanation video via the form. The submission locks at 10 PM with no later commits or redeploys. Evaluation ends 12 December at 10 PM. Top 40 finalists announced 14 December at 10 PM. Onsite final 1–2 January 2027 at RUET. No live grader or leaderboard. The missing participant guidelines contain rules of conduct and the submission form (PS p. 4). This audit phase is documentation only.
