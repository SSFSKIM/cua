# Sitting C, ruling 1288: the full split on 0.3.3 that sought 1278 (a)'s proof and #612's clean run (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46204340204](https://github.com/SSFSKIM/cua/actions/runs/46204340204) and of its judge-only pass
[46226214064](https://github.com/SSFSKIM/cua/actions/runs/46226214064). The run is `m5-sittings.yml`, sitting `c`, form
`split`, runs 1, 2 and 3, with no filter, no base and `speed_extra` off. Ruling 1288 dispatched it and fixed what closes
sitting C before the data.

- Harness commit: `ff1920e7d`. The jobs ran cua 0.3.3 build `30101ea8…`, the same engine as 46165236186 and 46183449035,
  with vendor runtime 26.928.40906.
- It is the first full sitting with these four:
  - the 1278 (a) report section;
  - the stop-time capture;
  - the 197 s lane limit;
  - the #612 line.
- Hosted macOS runners (VirtualMac2,1), image macos27 20261123.0387.2.

## Attempts

- **Attempt 1** (2026-11-29, 00:01 to 02:30 UTC): run jobs 2 and 3 passed. Run job 1 (`jobs/m5-sitting-c-run-1-1/`)
  stalled on its vendor lane. The judge then refused, because run 1 was missing; its report is not kept.
  - At 00:55:16 the harness's own front-window helper timed out, between cells, after
    `textedit/background/paste.replace@chrome`. No engine call was in flight, and the vendor's slowest call was 21.3 s.
  - The lane's capture (`jobs/m5-sitting-c-run-1-1/sitting/vendor/run-1/stop-capture.json`) took 13 s of its 90 s bound.
    In all 1801 samples, the vendor engine's main thread was blocked in `CA::Render::Message::send_message`. The
    window server's last log line was at 00:54:15.8.
  - The put-back then timed out on every AX step (120 s each). Both save-sheet steps lost ssh.
  - Ruling 1289: the stall is not attributed to cua. It is a window-server hang on the VM. 46183449035's #612 stall shows
    the same sequence on cua's lane: the engine call does not return, front-window times out, the put-back fails, ssh
    is lost. The coordinator registered the hang and recorded the incident on #612.
- **Attempt 2** (02:31 to 04:50 UTC): `rerun --failed` reran job 1 whole, on both lanes
  (`jobs/m5-sitting-c-run-1-2/`). It passed. The judge ran at `ff1920e7d`.

## The two judgments

- `sitting/` (with `judge-setup/`) is attempt 2's judge, at the harness commit `ff1920e7d`, as printed.
- `judge-only/` is the 1290 judge-only pass at `c4b9ed8d9`, as printed. It judged the same artifacts: run 1 from
  `run-1-2` (attempt 2), runs 2 and 3 from `run-2-1` and `run-3-1` (attempt 1). Its `sitting.md` carries the
  source-run section that a judge-only pass prints.
  - Between `ff1920e7d` and `c4b9ed8d9`, the judging side changed only in `scripts/hosted-sittings/split.mjs`'s #612
    predicate (ruling 1290; `steps.mjs` a comment). Nothing under `native/`, `src/` or `package*` changed.
  - The two judgments' `summary.md` and `comparison.md` are identical.
  - The two `sitting.md` files differ in these places:
    - the three #612 flags, replaced by the clean line;
    - the source-run section;
    - the key-route diagnostic's pids and the alert numbers, which the judge job's own live diagnostic re-reads;
    - step times.

## What it shows

- **Verdict: FAIL.** One blocking failure: unicode `textedit/midSwitch/typeText.long` on cua, run 2, sample 2.
  - The engine stopped with inputSourceChanged: "after 67 of 1079 characters were entered".
  - The field holds 70, so neither the meta's count nor the sentence's matches the field.
  - The coordinator took this over-delivery as an engine fix (ruling 1291).
- **Missing proof.** Four cells do not qualify, because run 2's openPanel samples are NO VERDICT `venue` on both
  engines:
  - `openPanel/frontmost/pressKey.escape`
  - `openPanel/background/getAXState.panel@finder`
  - `openPanel/background/click.cancel@finder`
  - speed `textedit/method.panel.pressKey.escape`

  Ruling 1291 puts them in the next filtered re-measure.
- **1278 (a): held in every run.** On all six lanes, the launch row ran through the Electron fixture's teardown and a
  sheet sample was taken. The witness's Electron control was seen, and no sheet sample was invalid for it.
- **#612.** `judge-only/` reads clean: "no recorded #612 finding", with job 1's attempt 2 named.
  - The original's three flags are cua's windowless `getAXState.noWindow@finder` refusals: the engine's designed 5 s
    window wait, which the cell expects. Ruling 1290 removed them.
  - Every cua lane ran #612's sequence with no stall: speed `textedit/method.paste.replace`, then
    `textedit/frontmost/setValue.document`.
- **Warm-up.** Recorded for every lane and run, and every put-back held.
  - In the speed rows the first lane's composition reads "partial" and the second lane's "complete", as in (d).
  - pressKey.rk is 3/3 on both engines in every venue.
- **Speed, for the owner: five misses at n = 3.**
  - textedit getAXState: 89.7 against 83.3
  - textedit getScreenshot: 100 against 98.8
  - textedit pressKey.selectAll: 17.3 against 13.4
  - textedit typeText.replace: 299.4 against 280.7
  - chrome pressKey.tab: p95 27.6 against 24.2

  cua's TextEdit times are up 1.6 to 2.5 times against 46165236186 on the same build and image. The vendor's TextEdit
  tree read rose too. Ruling 1291 (2) compared what the rows saw. Ruling 1292 makes the TextEdit put-back restore a
  pristine document, and re-measures these rows at n = 30 with unjudged probe readings.
- **Accepted under #614:** both paste.replace rows (ruling 1287).

## Integrity

`digests.sha256` covers all 31 `result.json` files: the two judgments' combined records and the four run-job
artifacts. Every file is byte for byte as downloaded on 2026-11-29 (diff -r identical), with logs force-added past the
`*.log` ignore.

The privacy scan of the committed tree (120 files) found:
- `/Users/` only as `/Users/runner`;
- nothing for /home/, e-mail addresses, tailnet names, machine names or IPv4 addresses;
- no tokens and no private keys;
- `ssfskim` only in the public bundle ids `io.github.ssfskim.cua.{engine,fixture.electron,fixture.windowless,key-route-tap}`.

Nothing was redacted at commit, so the digests are the original artifacts'. One file was scrubbed afterwards
(ruling 1335, whole-branch review scalpel-1#5). A macOS diagnostic report's name carried the hosted runner's hostname,
which the scan's machine-name rule then missed because it has no `.local`. The host part is now `runner-host`, the
identifiers after it are x's of the same length, and the name's prefix, date and `.diag` suffix are kept. The file is
outside `digests.sha256` (which covers `result.json` files only):

| path | digest as produced | digest as committed | rule that changed it |
|---|---|---|---|
| jobs/m5-sitting-c-run-1-1/sitting/vendor/run-1/stop-capture.json | d7ccc736f681c319b5ca120ad00747c56a0f12533e5b4d6af35dd5f932a2c804 | 8a00ccc45328f070c81f57e26ba1985b1c738a911dc07e5f4ff4349c2209b570 | machine name (a hosted runner's hostname without `.local`) |

## Concurrent use: the probe's margin (ruling 1363)

Ruling 1362 asked whether a concurrent-use PASS here could rest on a probe that went out after the action ended, since the old probe took its `postedAt` before a window-server read. The margin below is the action's end minus the probe's `postedAt`. All 18 concurrent samples in `sitting/combined` are PASS, one a run for each cell and engine.

| cell | lane | min ms | median ms | max ms |
|---|---|---|---|---|
| chrome/concurrent@textedit | cua | 3767 | 5191 | 5940 |
| finder/concurrent@textedit | cua | 440 | 506 | 799 |
| textedit/concurrent.sheet@electron | cua | 283 | 366 | 381 |
| chrome/concurrent@textedit | vendor | 8144 | 9535 | 9707 |
| finder/concurrent@textedit | vendor | 1101 | 1448 | 1738 |
| textedit/concurrent.sheet@electron | vendor | 352 | 358 | 390 |

- The worst `postedAt`-to-key delay in this record is 19 ms. It is read from the sheet rows' key witness (`witness.keyAt`), over six samples: 4, 6, 7, 13, 14 and 19 ms.
- The bar was max(10 × 19, 20) = 190 ms. No sample falls below it.
- In the sheet variant the probe goes before the action by design. Its key was witnessed 245 to 376 ms before the call, with `beforeReceipt` true in every sample.

The 19 ms worst delay is from the sheet rows only (chrome and finder rows carry no witness time); the smallest non-sheet margin, 440 ms, leaves room for a delay 23x worse than any observed, so the gap doesn't matter.
