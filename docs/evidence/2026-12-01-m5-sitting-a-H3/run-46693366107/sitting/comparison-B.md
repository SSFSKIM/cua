# Native baseline comparison B: host only

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | cua |
| Engine | cua (attested: cua 0.3.7, build 5018cc9d9565) | cua (attested: cua 0.3.7, build 5018cc9d9565) |
| Approved engine | 5018cc9d9565 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | 5018cc9d9565 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | cua-repl-host 0.5.3 |
| Commit | 1b63cbd5034a3fdc11cbfc28a347c554e127e89f | 1b63cbd5034a3fdc11cbfc28a347c554e127e89f |
| device | hosted-macos | hosted-macos |
| release | 26.928.40906-darwin-arm64 | 26.928.40906-darwin-arm64 |
| hardware | VirtualMac2,1, Apple M1 (Virtual), 7 GiB | VirtualMac2,1, Apple M1 (Virtual), 7 GiB |
| os | macOS 27.0.1 (26A434) | macOS 27.0.1 (26A434) |
| display | – | – |
| service | computer surface, answered by cua (helper: approved engine) | computer surface, answered by cua (helper: approved engine) |
| sandbox | scoped (platform default) | scoped (platform default) |
| plan | 5 cold, 30 warm, 10 tasks | 5 cold, 30 warm, 10 tasks |
| Runs | run-1 | run-1 |
| ssh.roundtrip median | 147.9 | 130.7 |

Rule (#117 comparison B, host only): the baseline runs `--host vendor --engine cua`, the candidate `--host cua --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but host, sandbox (below). The host is the one variable: cua's engine under the vendor host against it under cua's own host, with the sandbox launch each host makes. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 147.9 | 130.7 | – | not judged | 147.9 / 195.4 / 195.4 | 130.7 / 144.8 / 144.8 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 646.4 | 674.4 | 1146.4 | pass | 794.2 / 862.7 / 862.7 | 805.1 / 905.2 / 905.2 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 3.30 | 5.50 | 503.3 | pass | 3.31 / 3.68 / 3.68 | 5.52 / 7.53 / 7.53 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 509.7 | 331.2 | 1009.7 | pass | 509.7 / 557.0 / 557.0 | 331.2 / 383.1 / 383.1 | 0.01 / 0.01 / 0.01 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1159.4 | 1011.2 | 1659.4 | pass | 1307.2 / 1423.3 / 1423.3 | 1141.9 / 1188.1 / 1188.1 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 178.8 | 349.7 | 678.8 | pass | 326.7 / 510.8 / 510.8 | 480.4 / 497.1 / 497.1 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 2.30 | 2.10 | 502.3 | pass | 2.26 / 3.64 / 3.64 | 2.06 / 2.50 / 2.50 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 975.6 | 555.0 | 1475.6 | pass | 975.6 / 1132.9 / 1132.9 | 555.0 / 574.6 / 574.6 | 0.01 / 0.02 / 0.02 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1156.7 | 923.4 | 1656.7 | pass | 1304.5 / 1647.4 / 1647.4 | 1054.1 / 1056.4 / 1056.4 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 6.70 | 8.90 | 506.7 | pass | 6.75 / 9.06 / 9.06 | 8.87 / 13.9 / 19.3 | 0.01 / 0.03 / 0.07 | 0.01 / 0.02 / 0.02 |
| warm.getState | wall median | 30/30 | 30/30 | 8.90 | 10.8 | 508.9 | pass | 8.90 / 22.1 / 673.6 | 10.8 / 24.6 / 544.0 | 3.33 / 15.4 / 664.7 | 2.98 / 12.3 / 528.0 |
| warm.listApps | wall median | 30/30 | 30/30 | 8.70 | 10.4 | 508.7 | pass | 8.67 / 11.6 / 18.5 | 10.4 / 22.1 / 23.6 | 3.04 / 4.78 / 11.6 | 2.63 / 5.89 / 12.3 |
| bind.getApp | wall median | 1/1 | 1/1 | 2342.6 | 2034.4 | 2842.6 | pass | 2342.6 / 2342.6 / 2342.6 | 2034.4 / 2034.4 / 2034.4 | 2307.8 / 2307.8 / 2307.8 | 2011.6 / 2011.6 / 2011.6 |
| approval.elicitation | – | 1/1 | 1/1 | 32.8 | 22.0 | – | not judged | 32.8 / 32.8 / 32.8 | 22.0 / 22.0 / 22.0 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 82.7 | 80.6 | 582.7 | pass | 82.7 / 120.9 / 121.9 | 80.6 / 106.7 / 135.8 | 75.5 / 110.3 / 111.9 | 66.9 / 86.4 / 122.5 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 75.4 | 101.0 | 575.4 | pass | 75.4 / 111.1 / 259.6 | 101.0 / 157.8 / 159.1 | 68.5 / 93.9 / 177.9 | 87.2 / 123.2 / 132.1 |
| task.act | wall median | 10/10 | 10/10 | 1321.1 | 1375.0 | 1821.1 | pass | 1321.1 / 1587.0 / 1587.0 | 1375.0 / 1646.5 / 1646.5 | 1301.7 / 1558.9 / 1558.9 | 1342.9 / 1572.8 / 1572.8 |
| task.verify | wall median | 10/10 | 10/10 | 410.4 | 442.3 | 910.4 | pass | 410.4 / 424.5 / 424.5 | 442.3 / 652.6 / 652.6 | 399.7 / 410.6 / 410.6 | 409.1 / 629.9 / 629.9 |
| task.close | wall median | 10/10 | 10/10 | 1580.2 | 1604.0 | 2080.2 | pass | 1580.2 / 1783.8 / 1783.8 | 1604.0 / 2044.0 / 2044.0 | 1570.0 / 1766.8 / 1766.8 | 1584.6 / 2029.9 / 2029.9 |
| task.total | wall median | 10/10 | 10/10 | 3347.3 | 3371.1 | 3847.3 | pass | 3347.3 / 3619.2 / 3619.2 | 3371.1 / 4343.1 / 4343.1 | 3302.0 / 3528.6 / 3528.6 | 3310.2 / 4232.5 / 4232.5 |
| end_task | wall median | 1/1 | 1/1 | 14.3 | 14.6 | 514.3 | pass | 14.3 / 14.3 / 14.3 | 14.6 / 14.6 / 14.6 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 100.5 | 118.1 | – | not judged | 100.5 / 129.2 / 129.2 | 118.1 / 145.5 / 145.5 | 93.5 / 123.2 / 123.2 | 90.2 / 111.6 / 111.6 |
| setup.activate | – | 1/1 | 1/1 | 452.9 | 409.3 | – | not judged | 452.9 / 452.9 / 452.9 | 409.3 / 409.3 / 409.3 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 1008.6 | 830.8 | – | not judged | 1008.6 / 1008.6 / 1008.6 | 830.8 / 830.8 / 830.8 | 993.5 / 993.5 / 993.5 | 819.7 / 819.7 / 819.7 |

## What differs, by design

- host: vendor (initialize: rmcp 1.5.0) -> cua (initialize: cua-repl-host 0.5.3)
- sandbox: scoped (platform default), launcher cua-compat, TMPDIR session -> scoped (platform default), launcher cua, TMPDIR session

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison B needs three
- candidate: 1 run, comparison B needs three

Verdict: **NO VERDICT**
