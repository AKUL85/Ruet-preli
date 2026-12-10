# NIGHT WATCH local performance results

Measured 2026-12-10T14:41:36.891Z on linux/x64, Node v24.18.0. Cold startup through the first HTTP 200 health body took **534.1 ms**.

| Workload | Requests | Mean ms | p50 | p95 | p99 | Max | workerd CPU ms | Sampled RSS MiB | SQL calls | Wrong or failed | Timeouts |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 30 independent nights | 30 | 247.2 | 253.3 | 256.6 | 260.3 | 260.3 | 130.0 | 140.7 | 420 | 0.0% | 0.0% |
| One night, 30 accounts | 30 | 93.5 | 96.3 | 98.6 | 98.8 | 98.8 | 60.0 | 149.9 | 420 | 0.0% | 0.0% |
| One account, 30 debits | 30 | 141.0 | 145.2 | 146.0 | 147.5 | 147.5 | 100.0 | 155.7 | 420 | 0.0% | 0.0% |
| Alternating credit and debit | 30 | 89.2 | 91.8 | 92.4 | 93.1 | 93.1 | 50.0 | 157.3 | 420 | 0.0% | 0.0% |
| Reverse wave, first slot delayed | 30 | 91.8 | 96.9 | 99.8 | 100.2 | 100.2 | 60.0 | 158.1 | 839 | 0.0% | 0.0% |
| 30 copies of one debit | 30 | 32.2 | 32.9 | 33.3 | 34.2 | 34.2 | 20.0 | 159.5 | 43 | 0.0% | 0.0% |
| Replacement during debits | 30 | 89.9 | 92.5 | 96.8 | 97.2 | 97.2 | 60.0 | 160.1 | 786 | 0.0% | 0.0% |
| Indexed history after 2,048 debits | 30 | 38.4 | 40.6 | 40.8 | 40.8 | 40.8 | 20.0 | 213.6 | 451 | 0.0% | 0.0% |
| Two conflicting live rulesets | 30 | 46.8 | 48.0 | 48.7 | 48.8 | 48.8 | 20.0 | 217.0 | 375 | 0.0% | 0.0% |
| Permanent gap, 1,500 ms | 1 | 1507.5 | 1507.5 | 1507.5 | 1507.5 | 1507.5 | 20.0 | 217.1 | 25 | 0.0% | 0.0% |

Overall **271 requests**, 0 wrong or failed, 0 timeouts. Mean / p50 / p95 / p99 / max in ms: 101.9 / 92.0 / 254.6 / 256.6 / 1507.5.

The history database grew from 139,264 bytes after setup to 1,908,736 bytes after 2,048 synthetic debits (864 additional bytes per debit in this workload). Different payloads, decisions and indexes change this figure.

Each burst dispatches 30 HTTP requests to loopback workerd. The separate permanent-gap probe waits for abandonment. Setup, seeding and snapshots are outside timed windows. Timings cover submission through JSON body consumption and comparison. The oracle checks status and each field, including balances, facts, ordered arrays and explanation presence. A timeout includes a client abort at 8 s, a gateway 504 or a measured duration of at least 8 s.

Percentiles use nearest rank. With 30 observations the p99 is the maximum. CPU is the aggregate Linux user plus system CPU delta for this run’s workerd processes, rounded to kernel ticks. RSS is their combined resident size sampled every 10 ms and at both endpoints. SQL calls count native SqlStorage.exec invocations on the participating objects, including sequencing. Billing counts rows and index writes. CPU per production isolate, edge transit time and hosted uptime require deployment measurements.

