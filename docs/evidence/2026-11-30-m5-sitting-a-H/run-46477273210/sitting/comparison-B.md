# Native baseline comparison B: host only

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | cua |
| Engine | cua (attested: cua 0.3.7, build e25cbf5621fc) | cua (attested: cua 0.3.7, build e25cbf5621fc) |
| Approved engine | e25cbf5621fc (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | e25cbf5621fc (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | cua-repl-host 0.5.3 |
| Commit | fc80a96a232e40e78e0bb7abea63c44d3c6cc14b | fc80a96a232e40e78e0bb7abea63c44d3c6cc14b |
| device | hosted-macos | hosted-macos |
| release | 26.928.40906-darwin-arm64 | 26.928.40906-darwin-arm64 |
| hardware | VirtualMac2,1, Apple M1 (Virtual), 7 GiB | VirtualMac2,1, Apple M1 (Virtual), 7 GiB |
| os | macOS 27.0.1 (26A434) | macOS 27.0.1 (26A434) |
| display | – | – |
| service | computer surface, answered by cua (helper: approved engine) | computer surface, answered by cua (helper: approved engine) |
| sandbox | scoped (platform default) | scoped (platform default) |
| plan | 5 cold, 30 warm, 10 tasks | 5 cold, 30 warm, 10 tasks |
| Runs | run-1 | run-1 |
| ssh.roundtrip median | 131.1 | 104.2 |

Rule (#117 comparison B, host only): the baseline runs `--host vendor --engine cua`, the candidate `--host cua --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but host, sandbox (below). The host is the one variable: cua's engine under the vendor host against it under cua's own host, with the sandbox launch each host makes. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 131.1 | 104.2 | – | not judged | 131.1 / 161.0 / 161.0 | 104.2 / 167.2 / 167.2 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 762.5 | 409.3 | 1262.5 | pass | 893.5 / 1077.9 / 1077.9 | 513.5 / 538.1 / 538.1 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 4.20 | 2.30 | 504.2 | pass | 4.21 / 5.40 / 5.40 | 2.33 / 2.64 / 2.64 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 610.3 | 240.4 | 1110.3 | pass | 610.3 / 693.3 / 693.3 | 240.4 / 279.6 / 279.6 | 0.01 / 0.01 / 0.01 | 0.00 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1377.0 | 652.0 | 1877.0 | pass | 1508.1 / 1776.6 / 1776.6 | 756.2 / 820.4 / 820.4 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 303.2 | 217.1 | 803.2 | pass | 434.2 / 689.8 / 689.8 | 321.3 / 330.3 / 330.3 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 1.40 | 1.20 | 501.4 | pass | 1.44 / 1.53 / 1.53 | 1.23 / 1.24 / 1.24 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 1072.5 | 362.7 | 1572.5 | pass | 1072.5 / 1078.4 / 1078.4 | 362.7 / 451.0 / 451.0 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1383.2 | 581.0 | 1883.2 | pass | 1514.2 / 1553.5 / 1553.5 | 685.2 / 756.5 / 756.5 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 12.7 | 5.60 | 512.7 | pass | 12.7 / 52.0 / 144.1 | 5.57 / 8.29 / 8.47 | 0.01 / 0.03 / 0.03 | 0.01 / 0.01 / 0.02 |
| warm.getState | wall median | 30/30 | 30/30 | 6.90 | 6.10 | 506.9 | pass | 6.93 / 16.5 / 600.5 | 6.13 / 9.91 / 472.2 | 2.82 / 6.93 / 588.4 | 1.48 / 4.37 / 466.5 |
| warm.listApps | wall median | 30/30 | 30/30 | 7.20 | 6.20 | 507.2 | pass | 7.23 / 16.0 / 21.1 | 6.16 / 9.68 / 22.7 | 2.54 / 5.09 / 5.82 | 1.48 / 2.16 / 2.20 |
| bind.getApp | wall median | 1/1 | 1/1 | 1760.7 | 1237.1 | 2260.7 | pass | 1760.7 / 1760.7 / 1760.7 | 1237.1 / 1237.1 / 1237.1 | 1749.8 / 1749.8 / 1749.8 | 1227.1 / 1227.1 / 1227.1 |
| approval.elicitation | – | 1/1 | 1/1 | 14.2 | 13.8 | – | not judged | 14.2 / 14.2 / 14.2 | 13.8 / 13.8 / 13.8 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 47.6 | 47.4 | 547.6 | pass | 47.6 / 74.2 / 77.9 | 47.4 / 69.3 / 100.4 | 39.3 / 60.3 / 68.0 | 40.7 / 58.6 / 71.1 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 51.4 | 47.4 | 551.4 | pass | 51.4 / 95.7 / 105.1 | 47.4 / 68.7 / 385.6 | 44.2 / 74.3 / 84.9 | 40.0 / 59.9 / 374.5 |
| task.act | wall median | 10/10 | 10/10 | 834.9 | 744.7 | 1334.9 | pass | 834.9 / 1062.5 / 1062.5 | 744.7 / 923.0 / 923.0 | 823.9 / 1032.3 / 1032.3 | 732.2 / 908.9 / 908.9 |
| task.verify | wall median | 10/10 | 10/10 | 376.6 | 372.9 | 876.6 | pass | 376.6 / 433.1 / 433.1 | 372.9 / 389.6 / 389.6 | 367.1 / 420.4 / 420.4 | 363.4 / 372.6 / 372.6 |
| task.close | wall median | 10/10 | 10/10 | 1195.4 | 1170.9 | 1695.4 | pass | 1195.4 / 1315.6 / 1315.6 | 1170.9 / 1291.8 / 1291.8 | 1188.5 / 1309.0 / 1309.0 | 1163.4 / 1282.6 / 1282.6 |
| task.total | wall median | 10/10 | 10/10 | 2412.7 | 2298.7 | 2912.7 | pass | 2412.7 / 2712.6 / 2712.6 | 2298.7 / 2584.6 / 2584.6 | 2382.3 / 2660.7 / 2660.7 | 2264.2 / 2540.4 / 2540.4 |
| end_task | wall median | 1/1 | 1/1 | 5.10 | 9.60 | 505.1 | pass | 5.14 / 5.14 / 5.14 | 9.60 / 9.60 / 9.60 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 79.1 | 56.6 | – | not judged | 79.1 / 103.1 / 103.1 | 56.6 / 63.8 / 63.8 | 69.7 / 90.6 / 90.6 | 47.1 / 50.8 / 50.8 |
| setup.activate | – | 1/1 | 1/1 | 854.5 | 671.7 | – | not judged | 854.5 / 854.5 / 854.5 | 671.7 / 671.7 / 671.7 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 855.0 | 755.2 | – | not judged | 855.0 / 855.0 / 855.0 | 755.2 / 755.2 / 755.2 | 843.5 / 843.5 / 843.5 | 741.8 / 741.8 / 741.8 |

## What differs, by design

- host: vendor (initialize: rmcp 1.5.0) -> cua (initialize: cua-repl-host 0.5.3)
- sandbox: scoped (platform default), launcher cua-compat, TMPDIR session -> scoped (platform default), launcher cua, TMPDIR session

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison B needs three
- candidate: 1 run, comparison B needs three

Verdict: **NO VERDICT**
