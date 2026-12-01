# Native baseline comparison C: end to end

| | Baseline | Candidate |
|---|---|---|
| REPL host | vendor | cua |
| Engine | vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) | cua (attested: cua 0.3.7, build 5018cc9d9565) |
| Approved engine | 5018cc9d9565 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) | 5018cc9d9565 (cua 0.3.7, /Users/runner/Library/Application Support/cua/engine/cua Engine.app) |
| initialize answered by | rmcp 1.5.0 | cua-repl-host 0.5.3 |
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
| ssh.roundtrip median | 200.6 | 130.7 |

Rule (#117 comparison C, end to end): the baseline runs `--host vendor --engine vendor`, the candidate `--host cua --engine cua`; three complete, attested runs a side of one sitting covering the same plan, every attested field equal but host, sandbox, engine, service (below). The product verdict: host and engine are two variables at once, so a regression here is located by A and B, not by C. Per operation (method cases included), the candidate's judged median must be at most the baseline's plus max(10%, 500 ms), or faster, and it must succeed in no smaller share of its valid samples; the cold-connection phases that open the ssh pipe are judged net of each side's ssh.roundtrip median. ssh, approval, guard and setup operations are reported, not judged. Milliseconds; "OK" is successes over valid samples; wall and in-cell columns are median / p95 / max of successful samples.

| Operation | Basis | Baseline OK | Candidate OK | Baseline judged | Candidate judged | Limit | Verdict | Baseline wall | Candidate wall | Baseline in-cell | Candidate in-cell |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ssh.roundtrip | – | 5/5 | 5/5 | 200.6 | 130.7 | – | not judged | 200.6 / 217.9 / 217.9 | 130.7 / 144.8 / 144.8 | – | – |
| cold.miss.initialize | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 1192.1 | 674.4 | 1692.1 | pass | 1392.8 / 1537.6 / 1537.6 | 805.1 / 905.2 / 905.2 | – | – |
| cold.miss.tools_list | wall median | 2/2 | 2/2 | 5.20 | 5.50 | 505.2 | pass | 5.24 / 5.63 / 5.63 | 5.52 / 7.53 / 7.53 | – | – |
| cold.miss.first_js | wall median | 2/2 | 2/2 | 1342.3 | 331.2 | 1842.3 | pass | 1342.3 / 1433.7 / 1433.7 | 331.2 / 383.1 / 383.1 | 0.01 / 0.02 / 0.02 | 0.01 / 0.01 / 0.01 |
| cold.miss.total | wall median net of ssh.roundtrip median | 2/2 | 2/2 | 2539.7 | 1011.2 | 3039.7 | pass | 2740.3 / 2976.9 / 2976.9 | 1141.9 / 1188.1 / 1188.1 | – | – |
| cold.hit.initialize | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 302.0 | 349.7 | 802.0 | pass | 502.6 / 580.0 / 580.0 | 480.4 / 497.1 / 497.1 | – | – |
| cold.hit.tools_list | wall median | 3/3 | 3/3 | 3.00 | 2.10 | 503.0 | pass | 3.00 / 18.9 / 18.9 | 2.06 / 2.50 / 2.50 | – | – |
| cold.hit.first_js | wall median | 3/3 | 3/3 | 1594.0 | 555.0 | 2094.0 | pass | 1594.0 / 1842.0 / 1842.0 | 555.0 / 574.6 / 574.6 | 0.02 / 0.04 / 0.04 | 0.01 / 0.01 / 0.01 |
| cold.hit.total | wall median net of ssh.roundtrip median | 3/3 | 3/3 | 1992.2 | 923.4 | 2492.2 | pass | 2192.8 / 2347.6 / 2347.6 | 1054.1 / 1056.4 / 1056.4 | – | – |
| warm.noop | wall median | 30/30 | 30/30 | 5.90 | 8.90 | 505.9 | pass | 5.94 / 10.0 / 12.3 | 8.87 / 13.9 / 19.3 | 0.01 / 0.03 / 0.24 | 0.01 / 0.02 / 0.02 |
| warm.getState | wall median | 30/30 | 30/30 | 27.2 | 10.8 | 527.2 | pass | 27.2 / 33.5 / 1676.8 | 10.8 / 24.6 / 544.0 | 19.6 / 29.2 / 1667.3 | 2.98 / 12.3 / 528.0 |
| warm.listApps | wall median | 30/30 | 30/30 | 25.7 | 10.4 | 525.7 | pass | 25.7 / 31.6 / 33.9 | 10.4 / 22.1 / 23.6 | 19.5 / 25.3 / 29.3 | 2.63 / 5.89 / 12.3 |
| bind.getApp | wall median | 1/1 | 1/1 | 2291.4 | 2034.4 | 2791.4 | pass | 2291.4 / 2291.4 / 2291.4 | 2034.4 / 2034.4 / 2034.4 | 2241.2 / 2241.2 / 2241.2 | 2011.6 / 2011.6 / 2011.6 |
| approval.elicitation | – | 1/1 | 1/1 | 35.6 | 22.0 | – | not judged | 35.6 / 35.6 / 35.6 | 22.0 / 22.0 / 22.0 | – | – |
| warm.getAXState | wall median | 30/30 | 30/30 | 154.1 | 80.6 | 654.1 | pass | 154.1 / 179.3 / 196.7 | 80.6 / 106.7 / 135.8 | 135.2 / 163.1 / 176.5 | 66.9 / 86.4 / 122.5 |
| warm.getScreenshot | wall median | 30/30 | 30/30 | 150.6 | 101.0 | 650.6 | pass | 150.6 / 258.3 / 313.8 | 101.0 / 157.8 / 159.1 | 140.2 / 233.5 / 290.8 | 87.2 / 123.2 / 132.1 |
| task.act | wall median | 10/10 | 10/10 | 1642.6 | 1375.0 | 2142.6 | pass | 1642.6 / 1966.1 / 1966.1 | 1375.0 / 1646.5 / 1646.5 | 1596.1 / 1936.1 / 1936.1 | 1342.9 / 1572.8 / 1572.8 |
| task.verify | wall median | 10/10 | 10/10 | 541.9 | 442.3 | 1041.9 | pass | 541.9 / 1140.3 / 1140.3 | 442.3 / 652.6 / 652.6 | 510.3 / 1121.2 / 1121.2 | 409.1 / 629.9 / 629.9 |
| task.close | wall median | 10/10 | 10/10 | 2619.1 | 1604.0 | 3119.1 | pass | 2619.1 / 3743.6 / 3743.6 | 1604.0 / 2044.0 / 2044.0 | 2603.0 / 3719.6 / 3719.6 | 1584.6 / 2029.9 / 2029.9 |
| task.total | wall median | 10/10 | 10/10 | 5018.3 | 3371.1 | 5520.1 | pass | 5018.3 / 5915.5 / 5915.5 | 3371.1 / 4343.1 / 4343.1 | 4939.9 / 5841.9 / 5841.9 | 3310.2 / 4232.5 / 4232.5 |
| end_task | wall median | 1/1 | 1/1 | 7.40 | 14.6 | 507.4 | pass | 7.38 / 7.38 / 7.38 | 14.6 / 14.6 / 14.6 | – | – |
| guard.scratch | – | 2/2 | 2/2 | 135.2 | 118.1 | – | not judged | 135.2 / 136.5 / 136.5 | 118.1 / 145.5 / 145.5 | 125.0 / 125.9 / 125.9 | 90.2 / 111.6 / 111.6 |
| setup.activate | – | 1/1 | 1/1 | 506.3 | 409.3 | – | not judged | 506.3 / 506.3 / 506.3 | 409.3 / 409.3 / 409.3 | – | – |
| setup.newDocument | – | 1/1 | 1/1 | 1367.2 | 830.8 | – | not judged | 1367.2 / 1367.2 / 1367.2 | 830.8 / 830.8 / 830.8 | 1350.9 / 1350.9 / 1350.9 | 819.7 / 819.7 / 819.7 |

## What differs, by design

- host: vendor (initialize: rmcp 1.5.0) -> cua (initialize: cua-repl-host 0.5.3)
- sandbox: scoped (platform default), launcher cua-compat, TMPDIR session -> scoped (platform default), launcher cua, TMPDIR session
- engine: vendor (attested: vendor 26.924.1001281, build 26.928.40906-darwin-arm64) -> cua (attested: cua 0.3.7, build 5018cc9d9565)
- service: computer surface, answered by vendor (helper: pinned runtime) -> computer surface, answered by cua (helper: approved engine)

## Failures and notes

None.

## Problems

- baseline: 1 run, comparison C needs three
- candidate: 1 run, comparison C needs three

Verdict: **NO VERDICT**
