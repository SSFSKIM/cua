# Native baseline comparison C: end to end

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | cua |
| Engine | vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) | cua (attested: cua 0.3.7, build e25cbf5621fc) |
| Approved engine | e25cbf5621fc (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | e25cbf5621fc (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | cua-repl-host 0.5.3 |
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
| ssh.roundtrip median | 112.5 | 104.2 |

Rule (#117 comparison C, end to end): the baseline runs `--host vendor --engine vendor`, the candidate `--host cua --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but host, sandbox, engine, service (below). The product verdict: host and engine are two variables at once, so a regression here is located by A and B, not by C. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 112.5 | 104.2 | – | not judged | 112.5 / 128.0 / 128.0 | 104.2 / 167.2 / 167.2 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 515.0 | 409.3 | 1015.0 | pass | 627.5 / 688.5 / 688.5 | 513.5 / 538.1 / 538.1 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 2.40 | 2.30 | 502.4 | pass | 2.42 / 2.56 / 2.56 | 2.33 / 2.64 / 2.64 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 410.1 | 240.4 | 910.1 | pass | 410.1 / 426.1 / 426.1 | 240.4 / 279.6 / 279.6 | 0.00 / 0.01 / 0.01 | 0.00 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 927.5 | 652.0 | 1427.5 | pass | 1040.0 / 1117.1 / 1117.1 | 756.2 / 820.4 / 820.4 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 97.4 | 217.1 | 597.4 | pass | 209.9 / 213.7 / 213.7 | 321.3 / 330.3 / 330.3 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 1.00 | 1.20 | 501.0 | pass | 1.05 / 1.05 / 1.05 | 1.23 / 1.24 / 1.24 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 614.6 | 362.7 | 1114.6 | pass | 614.6 / 676.1 / 676.1 | 362.7 / 451.0 / 451.0 | 0.00 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 713.1 | 581.0 | 1213.1 | pass | 825.5 / 890.8 / 890.8 | 685.2 / 756.5 / 756.5 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 2.00 | 5.60 | 502.0 | pass | 2.04 / 4.63 / 5.61 | 5.57 / 8.29 / 8.47 | 0.00 / 0.01 / 0.01 | 0.01 / 0.01 / 0.02 |
| warm.getState | wall median | 30/30 | 30/30 | 10.6 | 6.10 | 510.6 | pass | 10.6 / 23.3 / 940.8 | 6.13 / 9.91 / 472.2 | 8.17 / 13.8 / 937.7 | 1.48 / 4.37 / 466.5 |
| warm.listApps | wall median | 30/30 | 30/30 | 10.4 | 6.20 | 510.4 | pass | 10.4 / 11.6 / 12.2 | 6.16 / 9.68 / 22.7 | 7.96 / 9.11 / 9.77 | 1.48 / 2.16 / 2.20 |
| bind.getApp | wall median | 1/1 | 1/1 | 1280.9 | 1237.1 | 1780.9 | pass | 1280.9 / 1280.9 / 1280.9 | 1237.1 / 1237.1 / 1237.1 | 1273.9 / 1273.9 / 1273.9 | 1227.1 / 1227.1 / 1227.1 |
| approval.elicitation | – | 1/1 | 1/1 | 7.30 | 13.8 | – | not judged | 7.27 / 7.27 / 7.27 | 13.8 / 13.8 / 13.8 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 76.1 | 47.4 | 576.1 | pass | 76.1 / 97.3 / 109.3 | 47.4 / 69.3 / 100.4 | 59.9 / 81.3 / 90.8 | 40.7 / 58.6 / 71.1 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 62.9 | 47.4 | 562.9 | pass | 62.9 / 82.6 / 104.5 | 47.4 / 68.7 / 385.6 | 57.6 / 78.8 / 96.6 | 40.0 / 59.9 / 374.5 |
| task.act | wall median | 10/10 | 10/10 | 1078.4 | 744.7 | 1578.4 | pass | 1078.4 / 1394.6 / 1394.6 | 744.7 / 923.0 / 923.0 | 1061.9 / 1363.0 / 1363.0 | 732.2 / 908.9 / 908.9 |
| task.verify | wall median | 10/10 | 10/10 | 440.7 | 372.9 | 940.7 | pass | 440.7 / 585.4 / 585.4 | 372.9 / 389.6 / 389.6 | 420.8 / 478.5 / 478.5 | 363.4 / 372.6 / 372.6 |
| task.close | wall median | 10/10 | 10/10 | 2069.3 | 1170.9 | 2569.3 | pass | 2069.3 / 2270.9 / 2270.9 | 1170.9 / 1291.8 / 1291.8 | 2062.9 / 2260.1 / 2260.1 | 1163.4 / 1282.6 / 1282.6 |
| task.total | wall median | 10/10 | 10/10 | 3567.5 | 2298.7 | 4067.5 | pass | 3567.5 / 3933.0 / 3933.0 | 2298.7 / 2584.6 / 2584.6 | 3532.5 / 3875.6 / 3875.6 | 2264.2 / 2540.4 / 2540.4 |
| end_task | wall median | 1/1 | 1/1 | 4.40 | 9.60 | 504.4 | pass | 4.40 / 4.40 / 4.40 | 9.60 / 9.60 / 9.60 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 68.0 | 56.6 | – | not judged | 68.0 / 72.3 / 72.3 | 56.6 / 63.8 / 63.8 | 56.9 / 60.4 / 60.4 | 47.1 / 50.8 / 50.8 |
| setup.activate | – | 1/1 | 1/1 | 276.0 | 671.7 | – | not judged | 275.9 / 275.9 / 275.9 | 671.7 / 671.7 / 671.7 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 754.5 | 755.2 | – | not judged | 754.5 / 754.5 / 754.5 | 755.2 / 755.2 / 755.2 | 743.1 / 743.1 / 743.1 | 741.8 / 741.8 / 741.8 |

## What differs, by design

- host: vendor (initialize: rmcp 1.5.0) -> cua (initialize: cua-repl-host 0.5.3)
- sandbox: scoped (platform default), launcher cua-compat, TMPDIR session -> scoped (platform default), launcher cua, TMPDIR session
- engine: vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) -> cua (attested: cua 0.3.7, build e25cbf5621fc)
- service: computer surface, answered by vendor (helper: pinned runtime) -> computer surface, answered by cua (helper: approved engine)

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison C needs three
- candidate: 1 run, comparison C needs three

Verdict: **NO VERDICT**
