# Sitting C's proof run on H3 (rulings 1362, 1383, 1392, 1403): PASS (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46693382860](https://github.com/SSFSKIM/cua/actions/runs/46693382860): `m5-sittings.yml`, sitting `c`, form `split`,
the proof run (ruling 1248) filtered to the three TextEdit intervention rows of ruling 1362 (`intervention.fires`,
`intervention.preAction`, `intervention.saveSheet`), three runs a side, image `xcode-27`, flipped `false`, speed_extra
`false`, no base, dispatched on the tag `m5-H3-2026-12-01` (1b63cbd50). H3 is H' plus H'': ruling 1383's option (a),
under which the keystroke probe holds the keyboard through a focused sheet only when the sheet's AXParent is the bound
window, and the probe's venue guard (rulings 1392, 1393). It is the proof the H' attempt
(`../2026-11-30-m5-sitting-c-H2-proof/`, NO VERDICT) left missing.

- Engine: cua's engine built by the run's own engine job from H3 (0.3.7, build `5018cc9d…`, the same build as sittings A
  and B on H3), signature verified, approved in two passes on each runner. Vendor runtime 26.928.40906.
- Runners: hosted macOS VMs on xcode-27 (macos27 20261123.0387.2, macOS 27.0.1, 26A434), one per run job and one per
  judge; each harness checkout held 1b63cbd50. The display was set to 1920x1080 with 2 alert windows re-centred, and the
  key-window reader was trusted over the loopback ssh.

## Verdict

**PASS** (the second judge, exit 0): jobs-check, summary, compare and save-sheet each read PASS; the key-route
diagnostic is INFO.

| row | result |
|---|---|
| intervention.fires | 3 of 3 runs complete on both engines |
| intervention.preAction | 3 of 3 runs complete on both engines |
| intervention.saveSheet | 3 of 3 runs complete on both engines; save-sheet PASS on all 6 samples |

The summary reads "Concurrent use and intervention: 2 of 2 rows pass on cua", with 0 samples without a verdict on
either engine. The vendor's fires and preAction samples read failed on every run: the vendor neither stops nor refuses
for the person's input, which is what these rows show cua doing. Recorded; the proof judges cua's rows.

### How it got there: one rerun of run 3 (ruling 1350)

The first judge (`m5-sitting-c-judge-1`) read **NO VERDICT** (exit 4): compare had no verdict because vendor run 3
gave none on fires and preAction (2 of 3 complete on the vendor side; cua 3 of 3).
- fires' first attempt was timing-invalid: "the probe's keystroke went 1358 ms before the action's interval".
- Its retry, and preAction, then read "textedit did not come to the front" on the harness's activation.
  `com.apple.UserNotificationCenter` was the front app at the run's start.

The cause is the harness's activation, not the engine: cua's side of the same run was 3 of 3. So ruling 1350's single
rerun went to `split_run (3)` alone (attempt 2, `m5-sitting-c-run-3-2`). The second judge (`m5-sitting-c-judge-2`)
takes each run's latest attempt (runs 1 and 2 from attempt 1, run 3 from attempt 2) and reads PASS. saveSheet had
already passed 3 of 3 on both engines in attempt 1, run 3 included.

### H'' live: the Save sheet

On every saveSheet sample of both engines, the probe's keys went through the Save sheet. `probeThroughSheet` records the
sheet by its frame, 270,279 390x218: the probe held the keyboard through the focused sheet by its AXParent, the
document bound before super+s.
- cua refused, as #212 requires: set_value threw "Computer Use server error -10016: The user is still interacting
  with …". The sheet stayed open, nothing was saved (the run's folder empty, AXDocument none) and there were no
  findings.
- The vendor's set_value returned without refusing, as the vendor does. The sheet stayed open, nothing was saved and
  each sample PASSed on the vendor's own criterion.

### Recorded, never judged: key windows unread on fires

The per-cell counts show cells sent with their key window unread on fires: "Accessibility lists no window at the scene
window's bounds, and shows it as no sheet of the window behind it".
- Second judge: cua 6, vendor 0.
- First judge: cua 4, vendor 1.

These are counts of cells sent unread (the key-window requirement unobserved there), not refusals. No cell was refused
NO VERDICT keyWindow or alert. They change no verdict.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

The three not-yet-live checks, as this run showed them:
- **The probe's key-holder gate, freshness and title binding.** Exercised on fires and preAction through
  `drivenInFront`, where they held: every judged sample on both engines has a verdict, and none is probe-invalid.
  Exercised on saveSheet through the Save sheet by its AXParent, where they held on all 6 samples: the keys went
  through the sheet bound to its document, and the row was judged.
- **panel-ax's allow path.** Not established.
- **frontmostApplication under a real activation.** In the judged attempts every sample read TextEdit front and key
  after the harness's activation, and before and after the act. Attempt 1's vendor run-3 fires and preAction samples
  read no activation, because TextEdit did not come to the front. The key-route diagnostic's route table (route, read,
  pids, matches ActualPid, matches the selected ancestor) reads `frontmostApplication` as TextEdit's pid (7504 on
  vendor's lane, 12795 on cua's) while the Open panel held the keys. That pid is not the panel service's ActualPid
  (7710, 12812), so frontmostApplication names the app, not the process the keys reach. Recorded, never judged.

## Files

`run-46693382860/` holds the run's six artifacts, as downloaded: 96 files, none scrubbed (no file named a runner's
hostname). The six artifacts are `m5-sitting-c-judge-1` and `m5-sitting-c-judge-2` (the two judges),
`m5-sitting-c-run-1-1`, `-2-1` and `-3-1` (attempt 1) and `m5-sitting-c-run-3-2` (the rerun). The engine artifact is
not kept. `digests.sha256` covers every file, as committed.
