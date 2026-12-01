# Native baseline comparison A: engine and service

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | vendor |
| Engine | vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) | cua (attested: cua 0.3.7, build e25cbf5621fc) |
| Approved engine | e25cbf5621fc (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | e25cbf5621fc (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | rmcp 1.5.0 |
| Commit | fc80a96a232e40e78e0bb7abea63c44d3c6cc14b | fc80a96a232e40e78e0bb7abea63c44d3c6cc14b |
| device | hosted-macos | hosted-macos |
| release | 26.928.40906-darwin-arm64 | 26.928.40906-darwin-arm64 |
| hardware | VirtualMac2,1, Apple M1 (Virtual), 7 GiB | VirtualMac2,1, Apple M1 (Virtual), 7 GiB |
| os | macOS 27.0.1 (26A434) | macOS 27.0.1 (26A434) |
| display | – | – |
| service | computer surface, answered by vendor (helper: pinned runtime) | computer surface, answered by cua (helper: approved engine) |
| sandbox | scoped (platform default) | scoped (platform default) |
| plan | 5 cold, 30 warm, 10 tasks | 5 cold, 30 warm, 10 tasks |
| Runs | run-1 | run-1 |
| ssh.roundtrip median | 112.5 | 131.1 |

Rule (#117 comparison A, engine and service): the baseline runs `--host vendor --engine vendor`, the candidate `--host vendor --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but engine, service (below). The engine is the one variable: cua's service loaded in the vendor trusted worker against the vendor's, on the vendor host. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 112.5 | 131.1 | – | not judged | 112.5 / 128.0 / 128.0 | 131.1 / 161.0 / 161.0 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 515.0 | 762.5 | 1015.0 | pass | 627.5 / 688.5 / 688.5 | 893.5 / 1077.9 / 1077.9 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 2.40 | 4.20 | 502.4 | pass | 2.42 / 2.56 / 2.56 | 4.21 / 5.40 / 5.40 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 410.1 | 610.3 | 910.1 | pass | 410.1 / 426.1 / 426.1 | 610.3 / 693.3 / 693.3 | 0.00 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 927.5 | 1377.0 | 1427.5 | pass | 1040.0 / 1117.1 / 1117.1 | 1508.1 / 1776.6 / 1776.6 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 97.4 | 303.2 | 597.4 | pass | 209.9 / 213.7 / 213.7 | 434.2 / 689.8 / 689.8 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 1.00 | 1.40 | 501.0 | pass | 1.05 / 1.05 / 1.05 | 1.44 / 1.53 / 1.53 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 614.6 | 1072.5 | 1114.6 | pass | 614.6 / 676.1 / 676.1 | 1072.5 / 1078.4 / 1078.4 | 0.00 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 713.1 | 1383.2 | 1213.1 | fail | 825.5 / 890.8 / 890.8 | 1514.2 / 1553.5 / 1553.5 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 2.00 | 12.7 | 502.0 | pass | 2.04 / 4.63 / 5.61 | 12.7 / 52.0 / 144.1 | 0.00 / 0.01 / 0.01 | 0.01 / 0.03 / 0.03 |
| warm.getState | wall median | 30/30 | 30/30 | 10.6 | 6.90 | 510.6 | pass | 10.6 / 23.3 / 940.8 | 6.93 / 16.5 / 600.5 | 8.17 / 13.8 / 937.7 | 2.82 / 6.93 / 588.4 |
| warm.listApps | wall median | 30/30 | 30/30 | 10.4 | 7.20 | 510.4 | pass | 10.4 / 11.6 / 12.2 | 7.23 / 16.0 / 21.1 | 7.96 / 9.11 / 9.77 | 2.54 / 5.09 / 5.82 |
| bind.getApp | wall median | 1/1 | 1/1 | 1280.9 | 1760.7 | 1780.9 | pass | 1280.9 / 1280.9 / 1280.9 | 1760.7 / 1760.7 / 1760.7 | 1273.9 / 1273.9 / 1273.9 | 1749.8 / 1749.8 / 1749.8 |
| approval.elicitation | – | 1/1 | 1/1 | 7.30 | 14.2 | – | not judged | 7.27 / 7.27 / 7.27 | 14.2 / 14.2 / 14.2 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 76.1 | 47.6 | 576.1 | pass | 76.1 / 97.3 / 109.3 | 47.6 / 74.2 / 77.9 | 59.9 / 81.3 / 90.8 | 39.3 / 60.3 / 68.0 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 62.9 | 51.4 | 562.9 | pass | 62.9 / 82.6 / 104.5 | 51.4 / 95.7 / 105.1 | 57.6 / 78.8 / 96.6 | 44.2 / 74.3 / 84.9 |
| task.act | wall median | 10/10 | 10/10 | 1078.4 | 834.9 | 1578.4 | pass | 1078.4 / 1394.6 / 1394.6 | 834.9 / 1062.5 / 1062.5 | 1061.9 / 1363.0 / 1363.0 | 823.9 / 1032.3 / 1032.3 |
| task.verify | wall median | 10/10 | 10/10 | 440.7 | 376.6 | 940.7 | pass | 440.7 / 585.4 / 585.4 | 376.6 / 433.1 / 433.1 | 420.8 / 478.5 / 478.5 | 367.1 / 420.4 / 420.4 |
| task.close | wall median | 10/10 | 10/10 | 2069.3 | 1195.4 | 2569.3 | pass | 2069.3 / 2270.9 / 2270.9 | 1195.4 / 1315.6 / 1315.6 | 2062.9 / 2260.1 / 2260.1 | 1188.5 / 1309.0 / 1309.0 |
| task.total | wall median | 10/10 | 10/10 | 3567.5 | 2412.7 | 4067.5 | pass | 3567.5 / 3933.0 / 3933.0 | 2412.7 / 2712.6 / 2712.6 | 3532.5 / 3875.6 / 3875.6 | 2382.3 / 2660.7 / 2660.7 |
| end_task | wall median | 1/1 | 1/1 | 4.40 | 5.10 | 504.4 | pass | 4.40 / 4.40 / 4.40 | 5.14 / 5.14 / 5.14 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 68.0 | 79.1 | – | not judged | 68.0 / 72.3 / 72.3 | 79.1 / 103.1 / 103.1 | 56.9 / 60.4 / 60.4 | 69.7 / 90.6 / 90.6 |
| setup.activate | – | 1/1 | 1/1 | 276.0 | 854.5 | – | not judged | 275.9 / 275.9 / 275.9 | 854.5 / 854.5 / 854.5 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 754.5 | 855.0 | – | not judged | 754.5 / 754.5 / 754.5 | 855.0 / 855.0 / 855.0 | 743.1 / 743.1 / 743.1 | 843.5 / 843.5 / 843.5 |

## What differs, by design

- engine: vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) -> cua (attested: cua 0.3.7, build e25cbf5621fc)
- service: computer surface, answered by vendor (helper: pinned runtime) -> computer surface, answered by cua (helper: approved engine)

## Failures and notes

- cold.hit.total (fail): median 1383.2 ms is above the limit 1213.1 ms (baseline 713.1 ms + max(10%, 500 ms))

## Problems

- baseline: 1 run, comparison A needs three
- candidate: 1 run, comparison A needs three

Verdict: **NO VERDICT**
