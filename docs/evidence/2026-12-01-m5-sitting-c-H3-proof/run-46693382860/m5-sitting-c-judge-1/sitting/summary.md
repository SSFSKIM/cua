# Native matrix summary (proof run: 2 cells, no base)

Verdict: **NO VERDICT** (nothing failed, but the proof below is missing: it blocks M5 as a failure does)

Proof runs (filtered, judged alone, ruling 1248): 3 vendor, 3 cua (3 per side are the rule); the verdict is about these 2 cells alone.
Device mode: shared (the default), recorded by every full run; hosted: 6 of 6 full runs.

## Missing proof (no verdict)

- 2 cell(s) do not qualify: fewer than 3 complete run pairs (NO VERDICT by cell)

## The three points

- **Speed**: 0 of 0 measured ops beat the vendor by at least 10% with p95 not worse; 0 missed (the owner's fork), 0 unmeasured or not qualified.
- **Finding elements**: not in the proof; resolved targets vendor 0, cua 0 of 0.
- **Not interfering**: cua no rows, vendor no rows; cua route-4 actions outside accepted families: 0; declared for the owner: 0.
- **What changes for a user**: 0 declared departure(s) (R3).
- **Concurrent use and intervention**: 0 of 2 rows pass on cua (concurrent use and its sheet variant, intervention fires, the pre-action refusal).
- **Korean and Unicode**: 0 of 0 rows pass on cua.
- **NO VERDICT**: 0 cua and 2 vendor sample(s) without a verdict; of them `alert` (an alert in front or key, or the alert guard's refusal): cua 0, vendor 0; 2 of 2 cells do not qualify.

## By the lane that ran first (ruling 1226)

Run numbers by the lane that ran first: vendor first 2, cua first 1. Failed samples: 2 in vendor-first runs, 2 in cua-first runs; samples without a verdict: 2 and 0. Recorded, never judged.

| cell | engine | failed, vendor first | failed, cua first | no verdict, vendor first | no verdict, cua first |
|---|---|---|---|---|---|
| intervention textedit/intervention.fires | vendor | 1 | 1 | 1 | 0 |
| intervention textedit/intervention.preAction | vendor | 1 | 1 | 1 | 0 |

## Warm-up (ruling 1278)

Before its first judged row each lane typed once into each text venue its run brought up, and composed once in each web field before that field's first Korean row, each through its own engine as a harness cell; the harness's own Accessibility write then put the field back (the web fields emptied, TextEdit's document restored), once more when the first did not hold. Recorded, never judged: a step that failed makes no row invalid, and only a fixture the harness could not put back stops its run. Each warm-up is listed under the job that recorded it.

| engine | run | job | lane | step | cell | field put back |
|---|---|---|---|---|---|---|
| vendor | 1 | full run | first | textedit typeText | ok, 100 ms | restored |
| cua | 1 | full run | second | textedit typeText | ok, 143 ms | restored |
| vendor | 2 | full run | second | textedit typeText | ok, 93 ms | restored |
| cua | 2 | full run | first | textedit typeText | ok, 228 ms | restored |
| vendor | 3 | full run | first | textedit typeText | ok, 138 ms | restored |
| cua | 3 | full run | second | textedit typeText | ok, 172 ms | restored |

## Probe readings (ruling 1292)

TextEdit's state as each lane met it, read by the harness's own Accessibility helper, never the engine under test: at row 0 (after the warm-up and its put-back) and, in the speed-extra cell, just before its first TextEdit row. Recorded, never judged.

- Undo count: not readable: Accessibility exposes no undo count (the undo manager's levels are the app's own); Edit > Undo's title and enabled state stand for it.
- Engine observer and latch state: cua not exposed: no cua-engine --probe mode (input-source, keystroke, focus, text-view, window-frame, watch-activations, cursor) and no engine method reports its observers or its typing latch; the latch shows only per call, in a typeText reply's cua/typeReadback; vendor not exposed: no method of the vendor runtime reports an observer or latch state.

| engine | run | job | lane | at | AX elements | AXValue read | Edit > Undo |
|---|---|---|---|---|---|---|---|
| vendor | 1 | proof run (job 46693382860, attempt 1) | first | row 0 | 51 | 0.15 ms (514 units) | Undo, disabled |
| cua | 1 | proof run (job 46693382860, attempt 1) | second | row 0 | 51 | 0.15 ms (514 units) | Undo, disabled |
| vendor | 2 | proof run (job 46693382860, attempt 1) | second | row 0 | 51 | 0.14 ms (514 units) | Undo, disabled |
| cua | 2 | proof run (job 46693382860, attempt 1) | first | row 0 | 51 | 0.11 ms (514 units) | Undo, disabled |
| vendor | 3 | proof run (job 46693382860, attempt 1) | first | row 0 | 51 | 0.13 ms (514 units) | Undo, disabled |
| cua | 3 | proof run (job 46693382860, attempt 1) | second | row 0 | 51 | 0.17 ms (514 units) | Undo, disabled |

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

- run 1: job 46693382860 attempt 1
- run 2: job 46693382860 attempt 1
- run 3: job 46693382860 attempt 1

## Runners by run (sitting C split into jobs, ruling 1228)

Each run's pair stood on one runner; the runs did not need to.

- run 1: macos27 20261123.0387.2, run 46693382860 attempt 1, VM 9b619b54-e96d-441a-932c-599172841888; macOS 27.0.1 (26A434)
- run 2: macos27 20261123.0387.2, run 46693382860 attempt 1, VM 18fdc8cb-d184-4a09-b504-9f653043d42b; macOS 27.0.1 (26A434)
- run 3: macos27 20261123.0387.2, run 46693382860 attempt 1, VM 112d8a42-9a1a-40d4-8d61-9ce3151dc642; macOS 27.0.1 (26A434)

## Speed (in-cell ms)

## Finding elements

| scene | vendor resolved | cua resolved | vendor titled share | cua titled share | vendor ID count | cua ID count |
|---|---|---|---|---|---|---|

## Not interfering

The background, launch, concurrent-use and behind-a-user-window Unicode rows with a verdict, by the oracle (the front app, the top window, the focus, activations, the route).

- cua: no rows
- vendor: no rows

- User windows to the top (ruling 1221): textedit cua waited 6, raised 0, raise failed 0; textedit vendor waited 4, raised 2, raise failed 0; not ok after a raise: vendor textedit/intervention.fires, vendor textedit/intervention.preAction.
## What changes for a user

The places where cua refuses or answers unconfirmed where the vendor answered ok (R3), each declared with its Decision Log entry; nothing else can be here.

No declared departure was observed in these runs.

Known capability differences no matrix cell exercises (report text, never judged):

- type_text with no focused element: cua answers typeUnconfirmed (noFocusedElement) where the vendor answers ok: cua does not vouch for typing it cannot place (#597, P3, deferred; ruling 1247). No matrix cell exercises it: report text, never judged.

## NO VERDICT by cell

Each judged cell with a sample without a verdict, or with fewer than 3 complete run pairs (the triple's requirement: runs whose pair is one proof, both sides holding the planned samples, every one with a verdict), which does not qualify and is missing proof. A sample without a verdict is never a pass and never a fail. Its causes: unread, front/key readings missing (hosted) or unread, or the alert guard could not read the alert windows' bounds; activation, the activate step did not take front and key; alert, an app other than the cell's front or key (an alert), or the alert guard refused the cell unsent (an alert over the run's window, or holding the front or key); venue, the run's vendor and cua runs did not stand on one frame (ruling 1169): no sample of that run, on either side, is judged; or an input source the row selects that the runner's setup could not enable (ruling 1189), or a hosted runner's per-context preference read malformed, a baseline no restore could put back, so nothing was written; keyWindow, a click or key cell refused unsent because its scene's app did not hold the window the cell acts in as its own key window (ruling 1169's addition); ownerInput, off a GitHub-hosted runner, the owner's input source or per-context preference was not the row's, and the harness never changes them there (ruling 1188); ownerSitting, a pointer cell on the Open panel a hosted runner left unsent, the panel's x clamped short of the strip left of the capture alerts: the owner's sitting judges it (ruling 1203); invalid, the harness's own invalid reason; unmeasured, a speed or finding sample not measured (no numeric duration); unpaired, no vendor sample with a verdict from the same eligible run (ruling 1116); for speed and finding, outside the complete run pairs; vendorStopped, a cua sample judged against the vendor's whose vendor sample was never run, the vendor's run having stopped part-way before it (ruling 1214): the missing proof is the vendor's, never cua's failure; reference, the vendor's sample of the run could not be the reference (ruling 1168's pointerdown cell: the vendor's click did not raise the count by exactly one). Vendor and cua runs are each side's runs every sample of which has a verdict (diagnostics); by run, the samples with a verdict of the samples the run holds.

| cell | verdict | complete pairs | vendor runs | cua runs | vendor by run | cua by run | vendor no verdict | cua no verdict | qualifies |
|---|---|---|---|---|---|---|---|---|---|
| intervention textedit/intervention.fires | **no verdict** | 2 of 3 | 2 | 3 | r1 1/1, r2 1/1, r3 0/1 | r1 1/1, r2 1/1, r3 1/1 | invalid 1 | - | no |
| intervention textedit/intervention.preAction | **no verdict** | 2 of 3 | 2 | 3 | r1 1/1, r2 1/1, r3 0/1 | r1 1/1, r2 1/1, r3 1/1 | invalid 1 | - | no |

## Methods

| method | textedit | finder | chrome | electron | openPanel | savePanel | windowless |
|---|---|---|---|---|---|---|---|
| get_app_state | not run | not run | not run | not run | not run | n/a | not run |
| list_apps | not run | not run | not run | not run | n/a | n/a | n/a |
| click | not run | not run | not run | not run | not run | n/a | n/a |
| drag | not run | n/a | not run | not run | n/a | n/a | n/a |
| paste | not run | n/a | not run | not run | n/a | n/a | n/a |
| perform_secondary_action | not run | not run | n/a | n/a | n/a | n/a | n/a |
| press_key | not run | not run | not run | not run | not run | not run | n/a |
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

## Concurrent use and intervention

Each row against its own outcome (the user's keystroke kept, userIntervened, the refusal); the vendor's recorded beside it.

| row | verdict | vendor ok | cua ok |
|---|---|---|---|
| textedit/intervention.fires | **no verdict** | 0/2 (+1 no verdict) | 3/3 |
| textedit/intervention.preAction | **no verdict** | 0/2 (+1 no verdict) | 3/3 |

## Narrowed matrix cells (listed, not counted)

- /Users/runner/work/_temp/m5-jobs/m5-sitting-c-run-1-1/sitting/save-sheet/cua/run-1: intervention-save-sheet (intervention-save-sheet)
- /Users/runner/work/_temp/m5-jobs/m5-sitting-c-run-1-1/sitting/save-sheet/vendor/run-1: intervention-save-sheet (intervention-save-sheet)
- /Users/runner/work/_temp/m5-jobs/m5-sitting-c-run-2-1/sitting/save-sheet/cua/run-2: intervention-save-sheet (intervention-save-sheet)
- /Users/runner/work/_temp/m5-jobs/m5-sitting-c-run-2-1/sitting/save-sheet/vendor/run-2: intervention-save-sheet (intervention-save-sheet)
- /Users/runner/work/_temp/m5-jobs/m5-sitting-c-run-3-1/sitting/save-sheet/cua/run-3: intervention-save-sheet (intervention-save-sheet)
- /Users/runner/work/_temp/m5-jobs/m5-sitting-c-run-3-1/sitting/save-sheet/vendor/run-3: intervention-save-sheet (intervention-save-sheet)

