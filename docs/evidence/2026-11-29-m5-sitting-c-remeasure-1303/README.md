# Sitting C, ruling 1303: 1292's re-measure on 0.3.4 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46290854952](https://github.com/SSFSKIM/cua/actions/runs/46290854952). The run is `m5-sittings.yml`, sitting `c`, form
`split`, runs 1, 2 and 3, with no base and `speed_extra` on. Its filter names 7 cells:

- `openPanel/frontmost/pressKey.escape`
- `openPanel/background/getAXState.panel@finder`
- `openPanel/background/click.cancel@finder`
- speed `textedit/method.panel.pressKey.escape`
- unicode `textedit/midSwitch/typeText.long`
- unicode `chrome/midSwitch/typeText.long`
- unicode `electron/midSwitch/typeText.long`

Ruling 1303 dispatched it once ci-gate on `8fc17980b` was green
([46284670537](https://github.com/SSFSKIM/cua/actions/runs/46284670537)), and fixed its judging rules before the data.

- Harness commit: `8fc17980b`, the #616 merge. The jobs ran cua 0.3.4 build `24dd800a…`, which is #616's
  inputSourceChanged stop plus feat's M5 engine changes.
- It is a proof run (ruling 1248): the 7 cells are judged pairwise on its own 3 runs, never over a base. Its speed-extra
  records carry `meta.speedExtraJudge: "n30"` (ruling 1293), so the 8 speed-extra ops are judged on their re-measurement
  alone: samples 1 to 10 a lane in each run, n = 30 a side.
- It is the first live run of 1292's pristine put-back and of the probe readings.
- Hosted macOS runners (VirtualMac2,1), image macos27 20261123.0387.2. Every job ran at its first attempt (17:50 to 19:38
  UTC). The judge ran at 19:56.

`sitting/` and `judge-setup/` are the judge, as printed. `jobs/` holds the three run-job artifacts, as downloaded.
`digests.sha256` covers every `result.json`.

## What it shows

**Verdict: OWNER** (judge exit 3). Nothing failed. The owner's calls are the 5 speed rows below that missed.

### The 8 speed rows (n = 30 a side, in-cell ms)

| row | vendor median | vendor p95 | cua median | cua p95 | change | under 1303 |
|---|---|---|---|---|---|---|
| textedit getAXState | 83.9 | 125.9 | 70.9 | 100.7 | -15.5% | passes |
| textedit getScreenshot | 85.5 | 150.2 | 78.8 | 129.2 | -7.9% | misses: short of the 10% beat |
| textedit method.pressKey.selectAll | 11.3 | 38.0 | 8.5 | 18.5 | -25.2% | passes |
| textedit method.typeText.replace | 281.7 | 331.2 | 277.7 | 357.8 | -1.4% | misses: no beat, and the p95 is worse |
| textedit method.paste.replace | 31.6 | 58.4 | 34.8 | 66.5 | +10.1% | misses #614's bound |
| chrome method.pressKey.tab | 8.8 | 16.8 | 6.2 | 19.1 | -29.7% | misses: the p95 is worse |
| chrome method.typeText.replace | 297.4 | 364.0 | 207.6 | 251.0 | -30.2% | passes |
| electron method.paste.replace | 63.0 | 137.4 | 59.8 | 99.0 | -5.1% | misses #614's bound |

How the two paste rows compare with #614's bound (ruling 1287, `docs/evidence/2026-11-28-m5-sitting-c-1278d`), as the
cua/vendor ratio:

| row | median, this run | median bound | p95, this run | p95 bound | worse on |
|---|---|---|---|---|---|
| textedit paste | 1.101 | 0.976 | 1.139 | 0.592 | median and p95 |
| electron paste | 0.949 | 0.971 | 0.721 | 0.632 | p95 |

The controls are re-measured and not judged (ruling 1232):

| control | vendor median | cua median | change |
|---|---|---|---|
| chrome method.paste.replace | 50.8 | 58.6 | +15.4% |
| electron method.pressKey.tab | 11.1 | 8.4 | -24.6% |
| textedit method.getAXState.tree | 88.6 | 66.6 | -24.8% |

### The 7 cells (3 complete run pairs each, no NO VERDICT)

- **The openPanel cells all have a verdict on both engines.**
  - The three method cells read `equal`: 3/3 on each engine.
  - Speed `textedit/method.panel.pressKey.escape` beats the vendor: cua 12.6 ms against 23.5 ms, p95 13.2 against 29.4,
    n = 3 a side.
- **The midSwitch rows all pass on cua (3/3 in each venue). The vendor fails every one.**
  - Each cua row stopped with `inputSourceChanged`, and its answer is `none`: "The input source changed part-way, so cua
    could not confirm how much was entered; read the field before continuing."
  - The sentence agrees with the meta: no `entered`, and `enteredRange` {0, 1079}.
  - The field held a prefix of 38 to 90 units.
  - No row gave a count, so 1300's rule, which fails a row on any count after a key down, is met.
  - The vendor typed all 1079 units through every switch.

### The probe readings (ruling 1292; recorded, never judged)

There are 18 readings: each lane at row 0, and before the speed-extra TextEdit rows. Every one reads the same:

- TextEdit's document is 514 units;
- the Accessibility tree has 50 or 51 elements;
- the AXValue read takes 0.05 to 0.42 ms;
- Edit > Undo is disabled.

So both engines met the same pristine document in every run, the speed-extra cell included. Neither the undo count nor
either engine's observer or latch state can be read (see `sitting/summary.md`).

### #612

`sitting/sitting.md` reads: "no recorded #612 finding (no lane stopped, and no recorded cua call at its engine's
deadline …); every job at its first attempt." The speed-extra cua lanes ran clean, so under 1289 and 1303 this run
closes #612.

### The pristine put-back's first live run

It succeeded on all 12 lane passes: 3 runs, for both engines, the full run and the speed-extra cell. Each pass:

- opened the copy in a new window (`reopened: true`, one try);
- read it back at 514 units;
- closed the edited window with no sheet (`sheet: "none"`).

No FixtureChanged stop occurred.

## Added after the judging (rulings 1308, 1309)

- Ruling 1308 makes this run the record for the five near-parity speed rows. The two #614 entries in
  `scripts/native-matrix/expected/departures.json` carry this run's per-run numbers (`record`). The judge derives
  each row's run-to-run spread from those numbers. Ruling 1309 holds both entries until the owner answers.
- `owner-question-1308.json` holds the prepared entries for the other three rows: textedit getScreenshot, textedit
  typeText.replace and chrome pressKey.tab. Their `ticket` and `ruling` stay empty until the owner answers. No judge
  reads this file. `scripts/native-matrix/acceptance-record.mjs` generates its records from `jobs/`.
- `digests.sha256` covers the job records as downloaded. These two additions are outside it.

## Rejudged after ruling 1315

`rejudge-1315/` is this record judged again at the commit that added the five accepted misses (ruling 1315): verdict PASS,
the five listed as accepted misses with their histories. Paths in it are repo-relative; it passed the evidence privacy
scan (ruling 1313).

## The Accessibility prompt's id (ruling 1324)

Until 65397ac96 the native matrix's alert-process list (`scripts/native-matrix/live-checks.mjs`) named the Accessibility prompt `com.apple.universalAccessAuthWarn`, but its bundle id is `com.apple.accessibility.universalAccessAuthWarn` (read in sitting D, run 46351431401). A read-only check of this run and of every sitting C record under `docs/evidence/` found no window, focus reading or engine refusal of that process, so no cell's verdict could change. Every front and key reading names only the cell's own scene apps. A focused prompt would have read NO VERDICT `alert` by that rule whatever the list said. No record carries `permissionsPending`, the only call that raises the prompt.

## The keystroke probe's key check (ruling 1344)

Ruling 1344 widened the keystroke probe's check before it posts. It now reads the full on-screen window list and refuses, as NO VERDICT, when any window above layer 0 holds key or the front, or when that cannot be read. Before, it checked only that the target was the first layer-0 window. C's probe rows stand: the read-only check under ruling 1325 found no row in which an app outside the cell's scenes, UserNotificationCenter included, read as front or key.

What the records cannot show (ruling 1347). The front/key readings are app-level, taken around each row, so the new gate's Accessibility check (whether the focused window is the named one) cannot be replayed from them. 75 probe samples carry no front/key reading and cannot be checked: 73 in `2026-11-24-m5-sitting-c-full` and 2 in `2026-11-27-m5-sitting-c-split`. No C row's PASS rests only on them. Sitting C's PASS rests on two records: run 46204340204 (`2026-11-29-m5-sitting-c-full-1288`, no base), whose 1068 probe samples all name only scene apps as front and key, and this record's rejudge under 1315, whose 7 filtered cells hold no probe rows. The two earlier records serve only as rejudge-base layers.
