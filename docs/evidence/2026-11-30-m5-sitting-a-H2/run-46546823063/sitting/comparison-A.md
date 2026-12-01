# Native baseline comparison A: engine and service

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | vendor |
| Engine | vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) | cua (attested: cua 0.3.7, build 4046722dfa51) |
| Approved engine | 4046722dfa51 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | 4046722dfa51 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | rmcp 1.5.0 |
| Commit | fed21b7e6667635ecd6505fa24072870fa48c2c6 | fed21b7e6667635ecd6505fa24072870fa48c2c6 |
| device | hosted-macos | hosted-macos |
| release | 26.928.40906-darwin-arm64 | 26.928.40906-darwin-arm64 |
| hardware | VirtualMac2,1, Apple M1 (Virtual), 7 GiB | VirtualMac2,1, Apple M1 (Virtual), 7 GiB |
| os | macOS 27.0.1 (26A434) | macOS 27.0.1 (26A434) |
| display | – | – |
| service | computer surface, answered by vendor (helper: pinned runtime) | computer surface, answered by cua (helper: approved engine) |
| sandbox | scoped (platform default) | scoped (platform default) |
| plan | 5 cold, 30 warm, 10 tasks | 5 cold, 30 warm, 10 tasks |
| Runs | run-1 | run-1 |
| ssh.roundtrip median | 152.9 | 175.4 |

Rule (#117 comparison A, engine and service): the baseline runs `--host vendor --engine vendor`, the candidate `--host vendor --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but engine, service (below). The engine is the one variable: cua's service loaded in the vendor trusted worker against the vendor's, on the vendor host. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 152.9 | 175.4 | – | not judged | 152.9 / 174.1 / 174.1 | 175.4 / 210.1 / 210.1 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1254.6 | 730.6 | 1754.6 | pass | 1407.6 / 1640.1 / 1640.1 | 906.0 / 1080.9 / 1080.9 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 4.10 | 3.90 | 504.1 | pass | 4.10 / 4.23 / 4.23 | 3.89 / 4.25 / 4.25 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 715.7 | 707.5 | 1215.7 | pass | 715.7 / 807.5 / 807.5 | 707.5 / 852.7 / 852.7 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1974.4 | 1442.0 | 2474.4 | pass | 2127.4 / 2451.8 / 2451.8 | 1617.4 / 1937.8 / 1937.8 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 217.7 | 328.1 | 717.7 | pass | 370.6 / 438.4 / 438.4 | 503.5 / 549.6 / 549.6 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 1.80 | 2.50 | 501.8 | pass | 1.82 / 9.20 / 9.20 | 2.53 / 3.39 / 3.39 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 1268.0 | 1141.5 | 1768.0 | pass | 1268.0 / 1423.5 / 1423.5 | 1141.5 / 1389.4 / 1389.4 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1407.5 | 1472.9 | 1907.5 | pass | 1560.4 / 1863.8 / 1863.8 | 1648.4 / 1941.5 / 1941.5 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 4.30 | 4.70 | 504.3 | pass | 4.26 / 6.68 / 7.22 | 4.68 / 6.55 / 7.90 | 0.01 / 0.03 / 0.07 | 0.01 / 0.19 / 0.21 |
| warm.getState | wall median | 30/30 | 30/30 | 17.7 | 9.80 | 517.7 | pass | 17.7 / 36.2 / 1605.5 | 9.78 / 67.5 / 707.3 | 13.2 / 28.6 / 1595.0 | 3.88 / 60.9 / 692.1 |
| warm.listApps | wall median | 30/30 | 30/30 | 17.7 | 7.30 | 517.7 | pass | 17.7 / 40.5 / 43.5 | 7.26 / 10.1 / 18.3 | 13.1 / 27.4 / 31.4 | 2.71 / 3.94 / 4.17 |
| bind.getApp | wall median | 1/1 | 1/1 | 2123.0 | 2196.5 | 2623.0 | pass | 2123.0 / 2123.0 / 2123.0 | 2196.5 / 2196.5 / 2196.5 | 2105.2 / 2105.2 / 2105.2 | 2160.1 / 2160.1 / 2160.1 |
| approval.elicitation | – | 1/1 | 1/1 | 42.1 | 20.2 | – | not judged | 42.1 / 42.1 / 42.1 | 20.2 / 20.2 / 20.2 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 104.7 | 70.7 | 604.7 | pass | 104.7 / 157.5 / 165.2 | 70.7 / 117.5 / 130.0 | 90.5 / 131.2 / 149.2 | 62.9 / 107.7 / 117.6 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 120.7 | 75.5 | 620.7 | pass | 120.7 / 183.3 / 199.5 | 75.5 / 158.8 / 192.1 | 108.2 / 164.7 / 166.7 | 67.6 / 141.1 / 155.0 |
| task.act | wall median | 10/10 | 10/10 | 1544.3 | 1212.6 | 2044.3 | pass | 1544.3 / 1821.7 / 1821.7 | 1212.6 / 1453.6 / 1453.6 | 1498.2 / 1742.1 / 1742.1 | 1187.0 / 1334.0 / 1334.0 |
| task.verify | wall median | 10/10 | 10/10 | 492.6 | 417.4 | 992.6 | pass | 492.6 / 737.9 / 737.9 | 417.4 / 675.9 / 675.9 | 475.4 / 696.8 / 696.8 | 402.9 / 595.8 / 595.8 |
| task.close | wall median | 10/10 | 10/10 | 2629.9 | 1611.6 | 3129.9 | pass | 2629.9 / 3370.7 / 3370.7 | 1611.6 / 1802.2 / 1802.2 | 2611.6 / 3303.1 / 3303.1 | 1594.5 / 1778.8 / 1778.8 |
| task.total | wall median | 10/10 | 10/10 | 4753.9 | 3246.6 | 5253.9 | pass | 4753.9 / 5689.9 / 5689.9 | 3246.6 / 3558.9 / 3558.9 | 4658.1 / 5560.4 / 5560.4 | 3182.7 / 3414.4 / 3414.4 |
| end_task | wall median | 1/1 | 1/1 | 7.10 | 14.3 | 507.1 | pass | 7.13 / 7.13 / 7.13 | 14.3 / 14.3 / 14.3 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 121.0 | 68.8 | – | not judged | 121.0 / 153.4 / 153.4 | 68.8 / 72.4 / 72.4 | 109.0 / 135.8 / 135.8 | 59.2 / 63.2 / 63.2 |
| setup.activate | – | 1/1 | 1/1 | 556.4 | 417.5 | – | not judged | 556.4 / 556.4 / 556.4 | 417.5 / 417.5 / 417.5 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 1722.3 | 1010.0 | – | not judged | 1722.3 / 1722.3 / 1722.3 | 1010.0 / 1010.0 / 1010.0 | 1691.8 / 1691.8 / 1691.8 | 995.8 / 995.8 / 995.8 |

## What differs, by design

- engine: vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) -> cua (attested: cua 0.3.7, build 4046722dfa51)
- service: computer surface, answered by vendor (helper: pinned runtime) -> computer surface, answered by cua (helper: approved engine)

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison A needs three
- candidate: 1 run, comparison A needs three

Verdict: **NO VERDICT**
