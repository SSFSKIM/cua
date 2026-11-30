# Native matrix summary (proof run: 7 cells, no base)

Verdict: **PASS**

Proof runs (filtered, judged alone, ruling 1248): 3 vendor, 3 cua (3 per side are the rule); the verdict is about these 7 cells alone.
Device mode: shared (the default), recorded by every full run; hosted: 6 of 6 full runs.

## Accepted misses (not blocking)

- speed: chrome/method.pressKey.tab: accepted miss (#614, ruling 1315): cua 6.2 ms against 8.8 ms median, p95 19.1 against 16.8, n = 30 a side on re-measurement
  - history (ruling 1308; shown, never judged), median/p95 ms:
    - 45468052791, full, n = 3: cua 6.2/7.3, vendor 27.2/40.1: yes
    - 46165236186, full, n = 3: cua 8.3/19.4, vendor 20.5/20.8: yes
    - 46204340204, full, n = 3: cua 5.5/27.6, vendor 17.6/24.2: no
    - 46290854952, re-measure, n = 30: cua 6.2/19.1, vendor 8.8/16.8: no on re-measurement
- speed: electron/method.paste.replace: accepted miss (#614, ruling 1315): cua 59.8 ms against 63 ms median, p95 99 against 137.4, n = 30 a side on re-measurement
  - history (ruling 1308; shown, never judged), median/p95 ms:
    - 45468052791, full, n = 3: cua 112.7/118.8, vendor 121.9/123.2: no
    - 46052931439, re-measure, n = 30: cua 77.5/133.0, vendor 96.3/238.0: passes on re-measurement
    - 46165236186, full, n = 3: cua 138.7/150.2, vendor 157.3/163.3: yes
    - 46183449035, re-measure, n = 30: cua 58.0/111.5, vendor 59.7/176.3: no on re-measurement
    - 46204340204, full, n = 3: cua 128.6/142.5, vendor 125.7/177.2: accepted miss (#614, ruling 1287)
    - 46290854952, re-measure, n = 30: cua 59.8/99.0, vendor 63.0/137.4: no on re-measurement
- speed: textedit/getScreenshot: accepted miss (#614, ruling 1315): cua 78.8 ms against 85.5 ms median, p95 129.2 against 150.2, n = 30 a side on re-measurement
  - history (ruling 1308; shown, never judged), median/p95 ms:
    - 45468052791, full, n = 30: cua 65.8/89.1, vendor 100.6/309.4: yes
    - 46165236186, full, n = 30: cua 53.6/86.0, vendor 118.8/178.6: yes
    - 46204340204, full, n = 30: cua 100.0/171.4, vendor 98.8/183.4: no
    - 46290854952, re-measure, n = 30: cua 78.8/129.2, vendor 85.5/150.2: no on re-measurement
- speed: textedit/method.paste.replace: accepted miss (#614, ruling 1315): cua 34.8 ms against 31.6 ms median, p95 66.5 against 58.4, n = 30 a side on re-measurement
  - history (ruling 1308; shown, never judged), median/p95 ms:
    - 45468052791, full, n = 3: cua 48.6/71.9, vendor 39.0/121.8: no
    - 46052931439, re-measure, n = 30: cua 46.3/135.9, vendor 63.0/166.4: passes on re-measurement
    - 46165236186, full, n = 3: cua 51.7/66.1, vendor 89.6/99.5: yes
    - 46183449035, re-measure, n = 30: cua 29.8/76.8, vendor 30.6/129.7: no on re-measurement
    - 46204340204, full, n = 3: cua 66.4/150.2, vendor 79.2/142.1: accepted miss (#614, ruling 1287)
    - 46290854952, re-measure, n = 30: cua 34.8/66.5, vendor 31.6/58.4: no on re-measurement
- speed: textedit/method.typeText.replace: accepted miss (#614, ruling 1315): cua 277.7 ms against 281.7 ms median, p95 357.8 against 331.2, n = 30 a side on re-measurement
  - history (ruling 1308; shown, never judged), median/p95 ms:
    - 45468052791, full, n = 3: cua 289.3/304.6, vendor 300.8/319.5: no
    - 46052931439, re-measure, n = 30: cua 300.7/442.0, vendor 304.9/406.0: no on re-measurement
    - 46165236186, full, n = 3: cua 187.5/376.8, vendor 328.2/335.6: accepted miss (#593, ruling 1240)
    - 46183449035, re-measure, n = 30: cua 235.2/300.4, vendor 275.6/321.2: passes on re-measurement
    - 46204340204, full, n = 3: cua 299.4/340.1, vendor 280.7/311.3: no
    - 46290854952, re-measure, n = 30: cua 277.7/357.8, vendor 281.7/331.2: no on re-measurement

## The three points

- **Speed**: 4 of 9 measured ops beat the vendor by at least 10% with p95 not worse, 3 of them on re-measurement (ruling 1240); 5 accepted misses (not blocking); 0 missed (the owner's fork), 0 unmeasured or not qualified.
- **Finding elements**: not in the proof; resolved targets vendor 0, cua 0 of 0.
- **Not interfering**: cua 100% (6/6), vendor 100% (6/6); cua route-4 actions outside accepted families: 0; declared for the owner: 0.
- **What changes for a user**: 0 declared departure(s) (R3).
- **Concurrent use and intervention**: 0 of 0 rows pass on cua (concurrent use and its sheet variant, intervention fires, the pre-action refusal).
- **Korean and Unicode**: 3 of 3 rows pass on cua.
- **NO VERDICT**: 0 cua and 0 vendor sample(s) without a verdict; of them `alert` (an alert in front or key, or the alert guard's refusal): cua 0, vendor 0; 0 of 7 cells do not qualify.

## By the lane that ran first (ruling 1226)

Run numbers by the lane that ran first: vendor first 2, cua first 1. Failed samples: 6 in vendor-first runs, 3 in cua-first runs; samples without a verdict: 0 and 0. Recorded, never judged.

| cell | engine | failed, vendor first | failed, cua first | no verdict, vendor first | no verdict, cua first |
|---|---|---|---|---|---|
| unicode chrome/midSwitch/typeText.long | vendor | 2 | 1 | 0 | 0 |
| unicode electron/midSwitch/typeText.long | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/midSwitch/typeText.long | vendor | 2 | 1 | 0 | 0 |

## Composing retries (ruling 1229)

A composing group whose check did not read the jamo redid its setup and re-posted, up to three attempts. By lane: vendor 1 retry in 1 group(s), 0 never composed; cua 0 retries in 0 group(s), 0 never composed. Recorded, never judged.

Each attempt's field was emptied by the harness's own Accessibility write (ruling 1229(b)), or by the lane's engine where that write did not read back empty: vendor 10 by the harness, 0 by the engine, 0 by neither, the engine's own emptying tried on 0; cua 9 by the harness, 0 by the engine, 0 by neither, the engine's own emptying tried on 0.

| group | engine | runs | runs retried | retries | never composed | attempts emptied by the harness | by the engine | by neither | engine fallbacks tried |
|---|---|---|---|---|---|---|---|---|---|
| chrome@textedit | cua | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| chrome@textedit | vendor | 3 | 1 | 1 | 0 | 4 | 0 | 0 | 0 |
| electron@textedit | cua | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| electron@textedit | vendor | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| textedit@electron | cua | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| textedit@electron | vendor | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |

## Warm-up (ruling 1278)

Before its first judged row each lane typed once into each text venue its run brought up, and composed once in each web field before that field's first Korean row, each through its own engine as a harness cell; the harness's own Accessibility write then put the field back (the web fields emptied, TextEdit's document restored), once more when the first did not hold. Recorded, never judged: a step that failed makes no row invalid, and only a fixture the harness could not put back stops its run. Each warm-up is listed under the job that recorded it.

| engine | run | job | lane | step | cell | field put back |
|---|---|---|---|---|---|---|
| vendor | 1 | full run | first | textedit typeText | ok, 172 ms | restored |
| vendor | 1 | full run | first | chrome typeText | ok, 64 ms | emptied |
| vendor | 1 | full run | first | electron typeText | ok, 54 ms | emptied |
| vendor | 1 | full run | first | chrome composition | ok, 10 ms, composed partial | emptied; Korean again |
| vendor | 1 | full run | first | electron composition | ok, 13 ms, composed partial | emptied; Korean again |
| cua | 1 | full run | second | textedit typeText | ok, 115 ms | restored |
| cua | 1 | full run | second | chrome typeText | ok, 95 ms | emptied |
| cua | 1 | full run | second | electron typeText | ok, 115 ms | emptied |
| cua | 1 | full run | second | chrome composition | ok, 6 ms, composed complete | emptied; Korean again |
| cua | 1 | full run | second | electron composition | ok, 11 ms, composed complete | emptied; Korean again |
| vendor | 1 | speed-extra (job 46290854952, attempt 1) | first | textedit typeText | ok, 91 ms | restored |
| vendor | 1 | speed-extra (job 46290854952, attempt 1) | first | chrome typeText | ok, 54 ms | emptied |
| vendor | 1 | speed-extra (job 46290854952, attempt 1) | first | electron typeText | ok, 58 ms | emptied |
| cua | 1 | speed-extra (job 46290854952, attempt 1) | second | textedit typeText | ok, 121 ms | restored |
| cua | 1 | speed-extra (job 46290854952, attempt 1) | second | chrome typeText | ok, 164 ms | emptied |
| cua | 1 | speed-extra (job 46290854952, attempt 1) | second | electron typeText | ok, 85 ms | emptied |
| vendor | 2 | full run | second | textedit typeText | ok, 106 ms | restored |
| vendor | 2 | full run | second | chrome typeText | ok, 90 ms | emptied |
| vendor | 2 | full run | second | electron typeText | ok, 63 ms | emptied |
| vendor | 2 | full run | second | chrome composition | ok, 22 ms, composed complete | emptied; Korean again |
| vendor | 2 | full run | second | electron composition | ok, 25 ms, composed complete | emptied; Korean again |
| cua | 2 | full run | first | textedit typeText | ok, 174 ms | restored |
| cua | 2 | full run | first | chrome typeText | ok, 226 ms | emptied |
| cua | 2 | full run | first | electron typeText | ok, 110 ms | emptied |
| cua | 2 | full run | first | chrome composition | ok, 8 ms, composed partial | emptied; Korean again |
| cua | 2 | full run | first | electron composition | ok, 24 ms, composed partial | emptied; Korean again |
| vendor | 2 | speed-extra (job 46290854952, attempt 1) | second | textedit typeText | ok, 83 ms | restored |
| vendor | 2 | speed-extra (job 46290854952, attempt 1) | second | chrome typeText | ok, 53 ms | emptied |
| vendor | 2 | speed-extra (job 46290854952, attempt 1) | second | electron typeText | ok, 63 ms | emptied |
| cua | 2 | speed-extra (job 46290854952, attempt 1) | first | textedit typeText | ok, 94 ms | restored |
| cua | 2 | speed-extra (job 46290854952, attempt 1) | first | chrome typeText | ok, 54 ms | emptied |
| cua | 2 | speed-extra (job 46290854952, attempt 1) | first | electron typeText | ok, 51 ms | emptied |
| vendor | 3 | full run | first | textedit typeText | ok, 108 ms | restored |
| vendor | 3 | full run | first | chrome typeText | ok, 54 ms | emptied |
| vendor | 3 | full run | first | electron typeText | ok, 54 ms | emptied |
| vendor | 3 | full run | first | chrome composition | ok, 12 ms, composed partial | emptied; Korean again |
| vendor | 3 | full run | first | electron composition | ok, 12 ms, composed partial | emptied; Korean again |
| cua | 3 | full run | second | textedit typeText | ok, 75 ms | restored |
| cua | 3 | full run | second | chrome typeText | ok, 62 ms | emptied |
| cua | 3 | full run | second | electron typeText | ok, 44 ms | emptied |
| cua | 3 | full run | second | chrome composition | ok, 12 ms, composed complete | emptied; Korean again |
| cua | 3 | full run | second | electron composition | ok, 15 ms, composed complete | emptied; Korean again |
| vendor | 3 | speed-extra (job 46290854952, attempt 1) | first | textedit typeText | ok, 70 ms | restored |
| vendor | 3 | speed-extra (job 46290854952, attempt 1) | first | chrome typeText | ok, 64 ms | emptied |
| vendor | 3 | speed-extra (job 46290854952, attempt 1) | first | electron typeText | ok, 54 ms | emptied |
| cua | 3 | speed-extra (job 46290854952, attempt 1) | second | textedit typeText | ok, 127 ms | restored |
| cua | 3 | speed-extra (job 46290854952, attempt 1) | second | chrome typeText | ok, 72 ms | emptied |
| cua | 3 | speed-extra (job 46290854952, attempt 1) | second | electron typeText | ok, 47 ms | emptied |

## Probe readings (ruling 1292)

TextEdit's state as each lane met it, read by the harness's own Accessibility helper, never the engine under test: at row 0 (after the warm-up and its put-back) and, in the speed-extra cell, just before its first TextEdit row. Recorded, never judged.

- Undo count: not readable: Accessibility exposes no undo count (the undo manager's levels are the app's own); Edit > Undo's title and enabled state stand for it.
- Engine observer and latch state: cua not exposed: no cua-engine --probe mode (input-source, keystroke, focus, text-view, window-frame, watch-activations, cursor) and no engine method reports its observers or its typing latch; the latch shows only per call, in a typeText reply's cua/typeReadback; vendor not exposed: no method of the vendor runtime reports an observer or latch state.

| engine | run | job | lane | at | AX elements | AXValue read | Edit > Undo |
|---|---|---|---|---|---|---|---|
| vendor | 1 | proof run (job 46290854952, attempt 1) | first | row 0 | 50 | 0.11 ms (514 units) | Undo, disabled |
| cua | 1 | proof run (job 46290854952, attempt 1) | second | row 0 | 50 | 0.28 ms (514 units) | Undo, disabled |
| vendor | 1 | speed-extra (job 46290854952, attempt 1) | first | row 0 | 51 | 0.19 ms (514 units) | Undo, disabled |
| vendor | 1 | speed-extra (job 46290854952, attempt 1) | first | speed-extra textedit | 50 | 0.07 ms (514 units) | Undo, disabled |
| cua | 1 | speed-extra (job 46290854952, attempt 1) | second | row 0 | 50 | 0.41 ms (514 units) | Undo, disabled |
| cua | 1 | speed-extra (job 46290854952, attempt 1) | second | speed-extra textedit | 51 | 0.23 ms (514 units) | Undo, disabled |
| vendor | 2 | proof run (job 46290854952, attempt 1) | second | row 0 | 50 | 0.25 ms (514 units) | Undo, disabled |
| cua | 2 | proof run (job 46290854952, attempt 1) | first | row 0 | 50 | 0.42 ms (514 units) | Undo, disabled |
| vendor | 2 | speed-extra (job 46290854952, attempt 1) | second | row 0 | 51 | 0.12 ms (514 units) | Undo, disabled |
| vendor | 2 | speed-extra (job 46290854952, attempt 1) | second | speed-extra textedit | 50 | 0.07 ms (514 units) | Undo, disabled |
| cua | 2 | speed-extra (job 46290854952, attempt 1) | first | row 0 | 51 | 0.13 ms (514 units) | Undo, disabled |
| cua | 2 | speed-extra (job 46290854952, attempt 1) | first | speed-extra textedit | 50 | 0.05 ms (514 units) | Undo, disabled |
| vendor | 3 | proof run (job 46290854952, attempt 1) | first | row 0 | 51 | 0.16 ms (514 units) | Undo, disabled |
| cua | 3 | proof run (job 46290854952, attempt 1) | second | row 0 | 51 | 0.14 ms (514 units) | Undo, disabled |
| vendor | 3 | speed-extra (job 46290854952, attempt 1) | first | row 0 | 51 | 0.08 ms (514 units) | Undo, disabled |
| vendor | 3 | speed-extra (job 46290854952, attempt 1) | first | speed-extra textedit | 51 | 0.08 ms (514 units) | Undo, disabled |
| cua | 3 | speed-extra (job 46290854952, attempt 1) | second | row 0 | 51 | 0.15 ms (514 units) | Undo, disabled |
| cua | 3 | speed-extra (job 46290854952, attempt 1) | second | speed-extra textedit | 50 | 0.32 ms (514 units) | Undo, disabled |

## R3's control before the launch rows (ruling 1278 (a))

Fix (a) posts the witness's positive control before the launch rows, which quit the Electron fixture. Whether it held: **not exercised**: no run had both lanes run electron/background/launch@finder through the Electron fixture's teardown and take a textedit/concurrent.sheet@electron sample, so this sitting does not prove it. Recorded, never judged.

| engine | run | exercised | launch row through the fixture's teardown | sheet samples taken | Electron control seen | sheet samples invalid for an unseen control | not exercised because |
|---|---|---|---|---|---|---|---|
| vendor | 1 | no | no | 0 | unrecorded | 0 | no electron/background/launch@finder row |
| cua | 1 | no | no | 0 | unrecorded | 0 | no electron/background/launch@finder row |
| vendor | 2 | no | no | 0 | unrecorded | 0 | no electron/background/launch@finder row |
| cua | 2 | no | no | 0 | unrecorded | 0 | no electron/background/launch@finder row |
| vendor | 3 | no | no | 0 | unrecorded | 0 | no electron/background/launch@finder row |
| cua | 3 | no | no | 0 | unrecorded | 0 | no electron/background/launch@finder row |

## Evidence by job (ruling 1228)

Each run's cells come from its full run's job, but those a filtered rerun replaced, both lanes together (./combine.mjs).

- run 1: job 46290854952 attempt 1
- run 2: job 46290854952 attempt 1
- run 3: job 46290854952 attempt 1

## Runners by run (sitting C split into jobs, ruling 1228)

Each run's pair stood on one runner; the runs did not need to.

- run 1: macos27 20261123.0387.2, run 46290854952 attempt 1, VM f81e5f62-b6bc-4944-9950-e15c83e2b06a; macOS 27.0.1 (26A434)
- run 2: macos27 20261123.0387.2, run 46290854952 attempt 1, VM 2cfc3412-be27-48e7-a832-d5635f3e435a; macOS 27.0.1 (26A434)
- run 3: macos27 20261123.0387.2, run 46290854952 attempt 1, VM 8b864306-373e-4df8-9049-aa9fb77516cd; macOS 27.0.1 (26A434)

## Speed (in-cell ms)

8 ops were re-measured, at n = 30 a side (the speed-extra cell, 10 samples a lane in each of runs 1, 2, 3), and are judged on the re-measurement alone (a proof run: no base beneath them, ruling 1292); the other 1 ops (1 of them beating the vendor) rest on the full runs' samples, n = 3 a side. The base's samples are shown beside each re-measured op for reference, never pooled; a pass on re-measurement counts as a pass, and any other re-measured op stays the owner's unless it is an accepted miss (rulings 1232, 1240).

### textedit

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| getAXState | 83.9 | 125.9 | 70.9 | 100.7 | -15.5% | passes on re-measurement |
| getScreenshot | 85.5 | 150.2 | 78.8 | 129.2 | -7.9% | accepted miss (#614, ruling 1315) |
| method.panel.pressKey.escape | 23.5 | 29.4 | 12.6 | 13.2 | -46.4% | yes |
| method.paste.replace | 31.6 | 58.4 | 34.8 | 66.5 | +10.1% | accepted miss (#614, ruling 1315) |
| method.pressKey.selectAll | 11.3 | 38.0 | 8.5 | 18.5 | -25.2% | passes on re-measurement |
| method.typeText.replace | 281.7 | 331.2 | 277.7 | 357.8 | -1.4% | accepted miss (#614, ruling 1315) |

- getAXState: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)
- getScreenshot: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)
- method.paste.replace: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)
- method.pressKey.selectAll: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)
- method.typeText.replace: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)

### chrome

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| method.pressKey.tab | 8.8 | 16.8 | 6.2 | 19.1 | -29.7% | accepted miss (#614, ruling 1315) |
| method.typeText.replace | 297.4 | 364.0 | 207.6 | 251.0 | -30.2% | passes on re-measurement |

- method.pressKey.tab: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)
- method.typeText.replace: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)

### electron

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| method.paste.replace | 63.0 | 137.4 | 59.8 | 99.0 | -5.1% | accepted miss (#614, ruling 1315) |

- method.paste.replace: re-measured, n = 30 a side (runs 1, 2, 3); no base beneath it (a proof run, ruling 1292)

### Controls (re-measured, not judged; ruling 1232)

The base's most narrowly passing method timings the speed-extra cell can host, re-measured beside the missed ops the same way: a check on the re-measurement itself, never a verdict (each op is judged on its full runs above).

| op | vendor median | vendor p95 | cua median | cua p95 | change | base vendor median | base cua median | base change |
|---|---|---|---|---|---|---|---|---|
| chrome/method.paste.replace | 50.8 | 118.3 | 58.6 | 87.1 | +15.4% | - | - | - |
| electron/method.pressKey.tab | 11.1 | 21.8 | 8.4 | 14.3 | -24.6% | - | - | - |
| textedit/method.getAXState.tree | 88.6 | 155.4 | 66.6 | 106.1 | -24.8% | - | - | - |

## Finding elements

| scene | vendor resolved | cua resolved | vendor titled share | cua titled share | vendor ID count | cua ID count |
|---|---|---|---|---|---|---|

## Not interfering

The background, launch, concurrent-use and behind-a-user-window Unicode rows with a verdict, by the oracle (the front app, the top window, the focus, activations, the route).

- cua: 100% (6/6)
- vendor: 100% (6/6)

- User windows to the top (ruling 1221): finder cua waited 6, raised 0, raise failed 0; finder vendor waited 6, raised 0, raise failed 0.
## What changes for a user

The places where cua refuses or answers unconfirmed where the vendor answered ok (R3), each declared with its Decision Log entry; nothing else can be here.

No declared departure was observed in these runs.

Known capability differences no matrix cell exercises (report text, never judged):

- type_text with no focused element: cua answers typeUnconfirmed (noFocusedElement) where the vendor answers ok: cua does not vouch for typing it cannot place (#597, P3, deferred; ruling 1247). No matrix cell exercises it: report text, never judged.

## NO VERDICT by cell

No cell has a NO VERDICT sample, and every cell qualifies (3 complete run pairs).

## Methods

| method | textedit | finder | chrome | electron | openPanel | savePanel | windowless |
|---|---|---|---|---|---|---|---|
| get_app_state | not run | not run | not run | not run | B better | n/a | not run |
| list_apps | not run | not run | not run | not run | n/a | n/a | n/a |
| click | not run | not run | not run | not run | B better | n/a | n/a |
| drag | not run | n/a | not run | not run | n/a | n/a | n/a |
| paste | not run | n/a | not run | not run | n/a | n/a | n/a |
| perform_secondary_action | not run | not run | n/a | n/a | n/a | n/a | n/a |
| press_key | not run | not run | not run | not run | F better | not run | n/a |
| scroll | not run | not run | n/a | n/a | n/a | n/a | n/a |
| select_text | not run | not run | not run | not run | n/a | n/a | n/a |
| set_value | not run | n/a | not run | not run | n/a | not run | n/a |
| type_text | not run | not run | not run | not run | not run | not run | n/a |

F: frontmost regime (the vendor's outcome is the reference, sample for sample); B: background regime (the fixture's ground truth). n/a: no meaningful target on that scene, on both engines:

- finder set_value: a value written into a file's name field renames a run file, and the scene's other cases and targets read those names
- finder drag: a drag in Finder's list moves run files or starts a rubber band whose outcome follows the pointer's path
- finder paste: Finder pastes files, not text, into a folder
- chrome scroll: the scene page fits its window: nothing to scroll
- chrome perform_secondary_action: no control on the scene page advertises a secondary action (the window's Raise would reorder it over the user's)
- electron scroll: the fixture's list of six fits its box: nothing to scroll
- electron perform_secondary_action: no control in the fixture advertises a secondary action
- openPanel list_apps: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel drag: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel paste: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel perform_secondary_action: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel scroll: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel select_text: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel set_value: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- savePanel get_app_state: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel list_apps: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel click: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel drag: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel paste: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel perform_secondary_action: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel scroll: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel select_text: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- windowless list_apps: an app with no window refuses its observation, so no element exists for any other method
- windowless click: an app with no window refuses its observation, so no element exists for any other method
- windowless drag: an app with no window refuses its observation, so no element exists for any other method
- windowless paste: an app with no window refuses its observation, so no element exists for any other method
- windowless perform_secondary_action: an app with no window refuses its observation, so no element exists for any other method
- windowless press_key: an app with no window refuses its observation, so no element exists for any other method
- windowless scroll: an app with no window refuses its observation, so no element exists for any other method
- windowless select_text: an app with no window refuses its observation, so no element exists for any other method
- windowless set_value: an app with no window refuses its observation, so no element exists for any other method
- windowless type_text: an app with no window refuses its observation, so no element exists for any other method

| row | verdict | vendor ok | cua ok | vendor route | cua route |
|---|---|---|---|---|---|
| openPanel/background/click.cancel@finder | equal | 3/3 | 3/3 | - | 3 |
| openPanel/background/getAXState.panel@finder | equal | 3/3 | 3/3 | - | - |
| openPanel/frontmost/pressKey.escape | equal | 3/3 | 3/3 | - | 2' |

## Korean and Unicode

Each field's cell: cua ok/valid, then the vendor's; a cua row that failed is marked. Read back by SHA-256 against the text expected: the string sent, and for pressKey r k, rk under Latin and 가 under Korean 2-Set (ruling 1119).

### midSwitch

| row | textedit | chrome | electron |
|---|---|---|---|
| typeText.long | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |

## Narrowed matrix cells (listed, not counted)

- ./docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/jobs/m5-sitting-c-run-1-1/sitting/speed-extra/cua/run-1: speed-extra (speed-extra)
- ./docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/jobs/m5-sitting-c-run-1-1/sitting/speed-extra/vendor/run-1: speed-extra (speed-extra)
- ./docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/jobs/m5-sitting-c-run-2-1/sitting/speed-extra/cua/run-2: speed-extra (speed-extra)
- ./docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/jobs/m5-sitting-c-run-2-1/sitting/speed-extra/vendor/run-2: speed-extra (speed-extra)
- ./docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/jobs/m5-sitting-c-run-3-1/sitting/speed-extra/cua/run-3: speed-extra (speed-extra)
- ./docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/jobs/m5-sitting-c-run-3-1/sitting/speed-extra/vendor/run-3: speed-extra (speed-extra)

