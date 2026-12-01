# Native baseline comparison A: engine and service

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | vendor |
| Engine | vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) | cua (attested: cua 0.3.7, build 5018cc9d9565) |
| Approved engine | 5018cc9d9565 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | 5018cc9d9565 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | rmcp 1.5.0 |
| Commit | 1b63cbd5034a3fdc11cbfc28a347c554e127e89f | 1b63cbd5034a3fdc11cbfc28a347c554e127e89f |
| device | hosted-macos | hosted-macos |
| release | 26.928.40906-darwin-arm64 | 26.928.40906-darwin-arm64 |
| hardware | VirtualMac2,1, Apple M1 (Virtual), 7 GiB | VirtualMac2,1, Apple M1 (Virtual), 7 GiB |
| os | macOS 27.0.1 (26A434) | macOS 27.0.1 (26A434) |
| display | – | – |
| service | computer surface, answered by vendor (helper: pinned runtime) | computer surface, answered by cua (helper: approved engine) |
| sandbox | scoped (platform default) | scoped (platform default) |
| plan | 5 cold, 30 warm, 10 tasks | 5 cold, 30 warm, 10 tasks |
| Runs | run-1 | run-1 |
| ssh.roundtrip median | 200.6 | 147.9 |

Rule (#117 comparison A, engine and service): the baseline runs `--host vendor --engine vendor`, the candidate `--host vendor --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but engine, service (below). The engine is the one variable: cua's service loaded in the vendor trusted worker against the vendor's, on the vendor host. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 200.6 | 147.9 | – | not judged | 200.6 / 217.9 / 217.9 | 147.9 / 195.4 / 195.4 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1192.1 | 646.4 | 1692.1 | pass | 1392.8 / 1537.6 / 1537.6 | 794.2 / 862.7 / 862.7 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 5.20 | 3.30 | 505.2 | pass | 5.24 / 5.63 / 5.63 | 3.31 / 3.68 / 3.68 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 1342.3 | 509.7 | 1842.3 | pass | 1342.3 / 1433.7 / 1433.7 | 509.7 / 557.0 / 557.0 | 0.01 / 0.02 / 0.02 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 2539.7 | 1159.4 | 3039.7 | pass | 2740.3 / 2976.9 / 2976.9 | 1307.2 / 1423.3 / 1423.3 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 302.0 | 178.8 | 802.0 | pass | 502.6 / 580.0 / 580.0 | 326.7 / 510.8 / 510.8 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 3.00 | 2.30 | 503.0 | pass | 3.00 / 18.9 / 18.9 | 2.26 / 3.64 / 3.64 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 1594.0 | 975.6 | 2094.0 | pass | 1594.0 / 1842.0 / 1842.0 | 975.6 / 1132.9 / 1132.9 | 0.02 / 0.04 / 0.04 | 0.01 / 0.02 / 0.02 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1992.2 | 1156.7 | 2492.2 | pass | 2192.8 / 2347.6 / 2347.6 | 1304.5 / 1647.4 / 1647.4 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 5.90 | 6.70 | 505.9 | pass | 5.94 / 10.0 / 12.3 | 6.75 / 9.06 / 9.06 | 0.01 / 0.03 / 0.24 | 0.01 / 0.03 / 0.07 |
| warm.getState | wall median | 30/30 | 30/30 | 27.2 | 8.90 | 527.2 | pass | 27.2 / 33.5 / 1676.8 | 8.90 / 22.1 / 673.6 | 19.6 / 29.2 / 1667.3 | 3.33 / 15.4 / 664.7 |
| warm.listApps | wall median | 30/30 | 30/30 | 25.7 | 8.70 | 525.7 | pass | 25.7 / 31.6 / 33.9 | 8.67 / 11.6 / 18.5 | 19.5 / 25.3 / 29.3 | 3.04 / 4.78 / 11.6 |
| bind.getApp | wall median | 1/1 | 1/1 | 2291.4 | 2342.6 | 2791.4 | pass | 2291.4 / 2291.4 / 2291.4 | 2342.6 / 2342.6 / 2342.6 | 2241.2 / 2241.2 / 2241.2 | 2307.8 / 2307.8 / 2307.8 |
| approval.elicitation | – | 1/1 | 1/1 | 35.6 | 32.8 | – | not judged | 35.6 / 35.6 / 35.6 | 32.8 / 32.8 / 32.8 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 154.1 | 82.7 | 654.1 | pass | 154.1 / 179.3 / 196.7 | 82.7 / 120.9 / 121.9 | 135.2 / 163.1 / 176.5 | 75.5 / 110.3 / 111.9 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 150.6 | 75.4 | 650.6 | pass | 150.6 / 258.3 / 313.8 | 75.4 / 111.1 / 259.6 | 140.2 / 233.5 / 290.8 | 68.5 / 93.9 / 177.9 |
| task.act | wall median | 10/10 | 10/10 | 1642.6 | 1321.1 | 2142.6 | pass | 1642.6 / 1966.1 / 1966.1 | 1321.1 / 1587.0 / 1587.0 | 1596.1 / 1936.1 / 1936.1 | 1301.7 / 1558.9 / 1558.9 |
| task.verify | wall median | 10/10 | 10/10 | 541.9 | 410.4 | 1041.9 | pass | 541.9 / 1140.3 / 1140.3 | 410.4 / 424.5 / 424.5 | 510.3 / 1121.2 / 1121.2 | 399.7 / 410.6 / 410.6 |
| task.close | wall median | 10/10 | 10/10 | 2619.1 | 1580.2 | 3119.1 | pass | 2619.1 / 3743.6 / 3743.6 | 1580.2 / 1783.8 / 1783.8 | 2603.0 / 3719.6 / 3719.6 | 1570.0 / 1766.8 / 1766.8 |
| task.total | wall median | 10/10 | 10/10 | 5018.3 | 3347.3 | 5520.1 | pass | 5018.3 / 5915.5 / 5915.5 | 3347.3 / 3619.2 / 3619.2 | 4939.9 / 5841.9 / 5841.9 | 3302.0 / 3528.6 / 3528.6 |
| end_task | wall median | 1/1 | 1/1 | 7.40 | 14.3 | 507.4 | pass | 7.38 / 7.38 / 7.38 | 14.3 / 14.3 / 14.3 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 135.2 | 100.5 | – | not judged | 135.2 / 136.5 / 136.5 | 100.5 / 129.2 / 129.2 | 125.0 / 125.9 / 125.9 | 93.5 / 123.2 / 123.2 |
| setup.activate | – | 1/1 | 1/1 | 506.3 | 452.9 | – | not judged | 506.3 / 506.3 / 506.3 | 452.9 / 452.9 / 452.9 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 1367.2 | 1008.6 | – | not judged | 1367.2 / 1367.2 / 1367.2 | 1008.6 / 1008.6 / 1008.6 | 1350.9 / 1350.9 / 1350.9 | 993.5 / 993.5 / 993.5 |

## What differs, by design

- engine: vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) -> cua (attested: cua 0.3.7, build 5018cc9d9565)
- service: computer surface, answered by vendor (helper: pinned runtime) -> computer surface, answered by cua (helper: approved engine)

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison A needs three
- candidate: 1 run, comparison A needs three

Verdict: **NO VERDICT**
