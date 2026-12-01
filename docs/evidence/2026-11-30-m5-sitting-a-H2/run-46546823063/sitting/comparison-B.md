# Native baseline comparison B: host only

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | cua |
| Engine | cua (attested: cua 0.3.7, build 4046722dfa51) | cua (attested: cua 0.3.7, build 4046722dfa51) |
| Approved engine | 4046722dfa51 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | 4046722dfa51 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | cua-repl-host 0.5.3 |
| Commit | fed21b7e6667635ecd6505fa24072870fa48c2c6 | fed21b7e6667635ecd6505fa24072870fa48c2c6 |
| device | hosted-macos | hosted-macos |
| release | 26.928.40906-darwin-arm64 | 26.928.40906-darwin-arm64 |
| hardware | VirtualMac2,1, Apple M1 (Virtual), 7 GiB | VirtualMac2,1, Apple M1 (Virtual), 7 GiB |
| os | macOS 27.0.1 (26A434) | macOS 27.0.1 (26A434) |
| display | – | – |
| service | computer surface, answered by cua (helper: approved engine) | computer surface, answered by cua (helper: approved engine) |
| sandbox | scoped (platform default) | scoped (platform default) |
| plan | 5 cold, 30 warm, 10 tasks | 5 cold, 30 warm, 10 tasks |
| Runs | run-1 | run-1 |
| ssh.roundtrip median | 175.4 | 150.6 |

Rule (#117 comparison B, host only): the baseline runs `--host vendor --engine cua`, the candidate `--host cua --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but host, sandbox (below). The host is the one variable: cua's engine under the vendor host against it under cua's own host, with the sandbox launch each host makes. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 175.4 | 150.6 | – | not judged | 175.4 / 210.1 / 210.1 | 150.6 / 564.0 / 564.0 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 730.6 | 575.4 | 1230.6 | pass | 906.0 / 1080.9 / 1080.9 | 726.0 / 875.6 / 875.6 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 3.90 | 3.80 | 503.9 | pass | 3.89 / 4.25 / 4.25 | 3.80 / 4.59 / 4.59 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 707.5 | 414.2 | 1207.5 | pass | 707.5 / 852.7 / 852.7 | 414.2 / 544.0 / 544.0 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1442.0 | 993.4 | 1942.0 | pass | 1617.4 / 1937.8 / 1937.8 | 1144.0 / 1424.1 / 1424.1 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 328.1 | 312.1 | 828.1 | pass | 503.5 / 549.6 / 549.6 | 462.7 / 515.9 / 515.9 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 2.50 | 2.40 | 502.5 | pass | 2.53 / 3.39 / 3.39 | 2.37 / 2.47 / 2.47 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 1141.5 | 588.6 | 1641.5 | pass | 1141.5 / 1389.4 / 1389.4 | 588.6 / 645.8 / 645.8 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1472.9 | 903.2 | 1972.9 | pass | 1648.4 / 1941.5 / 1941.5 | 1053.8 / 1164.1 / 1164.1 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 4.70 | 7.80 | 504.7 | pass | 4.68 / 6.55 / 7.90 | 7.85 / 27.0 / 32.5 | 0.01 / 0.19 / 0.21 | 0.01 / 0.02 / 0.03 |
| warm.getState | wall median | 30/30 | 30/30 | 9.80 | 13.4 | 509.8 | pass | 9.78 / 67.5 / 707.3 | 13.4 / 66.3 / 643.2 | 3.88 / 60.9 / 692.1 | 3.36 / 13.4 / 631.9 |
| warm.listApps | wall median | 30/30 | 30/30 | 7.30 | 8.90 | 507.3 | pass | 7.26 / 10.1 / 18.3 | 8.86 / 16.0 / 33.5 | 2.71 / 3.94 / 4.17 | 2.43 / 3.43 / 4.16 |
| bind.getApp | wall median | 1/1 | 1/1 | 2196.5 | 2183.0 | 2696.5 | pass | 2196.5 / 2196.5 / 2196.5 | 2183.0 / 2183.0 / 2183.0 | 2160.1 / 2160.1 / 2160.1 | 2152.3 / 2152.3 / 2152.3 |
| approval.elicitation | – | 1/1 | 1/1 | 20.2 | 18.5 | – | not judged | 20.2 / 20.2 / 20.2 | 18.5 / 18.5 / 18.5 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 70.7 | 83.6 | 570.7 | pass | 70.7 / 117.5 / 130.0 | 83.6 / 144.0 / 148.1 | 62.9 / 107.7 / 117.6 | 67.2 / 112.9 / 138.0 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 75.5 | 77.2 | 575.5 | pass | 75.5 / 158.8 / 192.1 | 77.2 / 114.2 / 133.9 | 67.6 / 141.1 / 155.0 | 66.7 / 97.4 / 125.9 |
| task.act | wall median | 10/10 | 10/10 | 1212.6 | 1191.4 | 1712.6 | pass | 1212.6 / 1453.6 / 1453.6 | 1191.4 / 1556.6 / 1556.6 | 1187.0 / 1334.0 / 1334.0 | 1151.5 / 1481.6 / 1481.6 |
| task.verify | wall median | 10/10 | 10/10 | 417.4 | 413.8 | 917.4 | pass | 417.4 / 675.9 / 675.9 | 413.8 / 498.1 / 498.1 | 402.9 / 595.8 / 595.8 | 397.6 / 475.4 / 475.4 |
| task.close | wall median | 10/10 | 10/10 | 1611.6 | 1539.6 | 2111.6 | pass | 1611.6 / 1802.2 / 1802.2 | 1539.6 / 1899.6 / 1899.6 | 1594.5 / 1778.8 / 1778.8 | 1518.0 / 1860.0 / 1860.0 |
| task.total | wall median | 10/10 | 10/10 | 3246.6 | 3126.4 | 3746.6 | pass | 3246.6 / 3558.9 / 3558.9 | 3126.4 / 3674.4 / 3674.4 | 3182.7 / 3414.4 / 3414.4 | 3031.0 / 3534.3 / 3534.3 |
| end_task | wall median | 1/1 | 1/1 | 14.3 | 16.8 | 514.3 | pass | 14.3 / 14.3 / 14.3 | 16.8 / 16.8 / 16.8 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 68.8 | 76.2 | – | not judged | 68.8 / 72.4 / 72.4 | 76.2 / 91.3 / 91.3 | 59.2 / 63.2 / 63.2 | 57.8 / 67.7 / 67.7 |
| setup.activate | – | 1/1 | 1/1 | 417.5 | 462.2 | – | not judged | 417.5 / 417.5 / 417.5 | 462.2 / 462.2 / 462.2 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 1010.0 | 1273.5 | – | not judged | 1010.0 / 1010.0 / 1010.0 | 1273.5 / 1273.5 / 1273.5 | 995.8 / 995.8 / 995.8 | 1231.2 / 1231.2 / 1231.2 |

## What differs, by design

- host: vendor (initialize: rmcp 1.5.0) -> cua (initialize: cua-repl-host 0.5.3)
- sandbox: scoped (platform default), launcher cua-compat, TMPDIR session -> scoped (platform default), launcher cua, TMPDIR session

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison B needs three
- candidate: 1 run, comparison B needs three

Verdict: **NO VERDICT**
