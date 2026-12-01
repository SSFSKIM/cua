# Native baseline comparison C: end to end

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | cua |
| Engine | vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) | cua (attested: cua 0.3.7, build 4046722dfa51) |
| Approved engine | 4046722dfa51 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | 4046722dfa51 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | cua-repl-host 0.5.3 |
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
| ssh.roundtrip median | 152.9 | 150.6 |

Rule (#117 comparison C, end to end): the baseline runs `--host vendor --engine vendor`, the candidate `--host cua --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but host, sandbox, engine, service (below). The product verdict: host and engine are two variables at once, so a regression here is located by A and B, not by C. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 152.9 | 150.6 | – | not judged | 152.9 / 174.1 / 174.1 | 150.6 / 564.0 / 564.0 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1254.6 | 575.4 | 1754.6 | pass | 1407.6 / 1640.1 / 1640.1 | 726.0 / 875.6 / 875.6 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 4.10 | 3.80 | 504.1 | pass | 4.10 / 4.23 / 4.23 | 3.80 / 4.59 / 4.59 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 715.7 | 414.2 | 1215.7 | pass | 715.7 / 807.5 / 807.5 | 414.2 / 544.0 / 544.0 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1974.4 | 993.4 | 2474.4 | pass | 2127.4 / 2451.8 / 2451.8 | 1144.0 / 1424.1 / 1424.1 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 217.7 | 312.1 | 717.7 | pass | 370.6 / 438.4 / 438.4 | 462.7 / 515.9 / 515.9 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 1.80 | 2.40 | 501.8 | pass | 1.82 / 9.20 / 9.20 | 2.37 / 2.47 / 2.47 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 1268.0 | 588.6 | 1768.0 | pass | 1268.0 / 1423.5 / 1423.5 | 588.6 / 645.8 / 645.8 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1407.5 | 903.2 | 1907.5 | pass | 1560.4 / 1863.8 / 1863.8 | 1053.8 / 1164.1 / 1164.1 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 4.30 | 7.80 | 504.3 | pass | 4.26 / 6.68 / 7.22 | 7.85 / 27.0 / 32.5 | 0.01 / 0.03 / 0.07 | 0.01 / 0.02 / 0.03 |
| warm.getState | wall median | 30/30 | 30/30 | 17.7 | 13.4 | 517.7 | pass | 17.7 / 36.2 / 1605.5 | 13.4 / 66.3 / 643.2 | 13.2 / 28.6 / 1595.0 | 3.36 / 13.4 / 631.9 |
| warm.listApps | wall median | 30/30 | 30/30 | 17.7 | 8.90 | 517.7 | pass | 17.7 / 40.5 / 43.5 | 8.86 / 16.0 / 33.5 | 13.1 / 27.4 / 31.4 | 2.43 / 3.43 / 4.16 |
| bind.getApp | wall median | 1/1 | 1/1 | 2123.0 | 2183.0 | 2623.0 | pass | 2123.0 / 2123.0 / 2123.0 | 2183.0 / 2183.0 / 2183.0 | 2105.2 / 2105.2 / 2105.2 | 2152.3 / 2152.3 / 2152.3 |
| approval.elicitation | – | 1/1 | 1/1 | 42.1 | 18.5 | – | not judged | 42.1 / 42.1 / 42.1 | 18.5 / 18.5 / 18.5 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 104.7 | 83.6 | 604.7 | pass | 104.7 / 157.5 / 165.2 | 83.6 / 144.0 / 148.1 | 90.5 / 131.2 / 149.2 | 67.2 / 112.9 / 138.0 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 120.7 | 77.2 | 620.7 | pass | 120.7 / 183.3 / 199.5 | 77.2 / 114.2 / 133.9 | 108.2 / 164.7 / 166.7 | 66.7 / 97.4 / 125.9 |
| task.act | wall median | 10/10 | 10/10 | 1544.3 | 1191.4 | 2044.3 | pass | 1544.3 / 1821.7 / 1821.7 | 1191.4 / 1556.6 / 1556.6 | 1498.2 / 1742.1 / 1742.1 | 1151.5 / 1481.6 / 1481.6 |
| task.verify | wall median | 10/10 | 10/10 | 492.6 | 413.8 | 992.6 | pass | 492.6 / 737.9 / 737.9 | 413.8 / 498.1 / 498.1 | 475.4 / 696.8 / 696.8 | 397.6 / 475.4 / 475.4 |
| task.close | wall median | 10/10 | 10/10 | 2629.9 | 1539.6 | 3129.9 | pass | 2629.9 / 3370.7 / 3370.7 | 1539.6 / 1899.6 / 1899.6 | 2611.6 / 3303.1 / 3303.1 | 1518.0 / 1860.0 / 1860.0 |
| task.total | wall median | 10/10 | 10/10 | 4753.9 | 3126.4 | 5253.9 | pass | 4753.9 / 5689.9 / 5689.9 | 3126.4 / 3674.4 / 3674.4 | 4658.1 / 5560.4 / 5560.4 | 3031.0 / 3534.3 / 3534.3 |
| end_task | wall median | 1/1 | 1/1 | 7.10 | 16.8 | 507.1 | pass | 7.13 / 7.13 / 7.13 | 16.8 / 16.8 / 16.8 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 121.0 | 76.2 | – | not judged | 121.0 / 153.4 / 153.4 | 76.2 / 91.3 / 91.3 | 109.0 / 135.8 / 135.8 | 57.8 / 67.7 / 67.7 |
| setup.activate | – | 1/1 | 1/1 | 556.4 | 462.2 | – | not judged | 556.4 / 556.4 / 556.4 | 462.2 / 462.2 / 462.2 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 1722.3 | 1273.5 | – | not judged | 1722.3 / 1722.3 / 1722.3 | 1273.5 / 1273.5 / 1273.5 | 1691.8 / 1691.8 / 1691.8 | 1231.2 / 1231.2 / 1231.2 |

## What differs, by design

- host: vendor (initialize: rmcp 1.5.0) -> cua (initialize: cua-repl-host 0.5.3)
- sandbox: scoped (platform default), launcher cua-compat, TMPDIR session -> scoped (platform default), launcher cua, TMPDIR session
- engine: vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) -> cua (attested: cua 0.3.7, build 4046722dfa51)
- service: computer surface, answered by vendor (helper: pinned runtime) -> computer surface, answered by cua (helper: approved engine)

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison C needs three
- candidate: 1 run, comparison C needs three

Verdict: **NO VERDICT**
