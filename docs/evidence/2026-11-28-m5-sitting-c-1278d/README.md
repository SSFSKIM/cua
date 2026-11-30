# Sitting C, ruling 1278 (d): the filtered rerun over the full split on 0.3.3 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46183449035](https://github.com/SSFSKIM/cua/actions/runs/46183449035). The run is `m5-sittings.yml`, sitting `c`,
form `split`, runs 1, 2 and 3, `speed_extra` on. Its filter holds five cells:

- `textedit/concurrent.sheet@electron`
- `chrome/korean/pressKey.rk` and `electron/korean/pressKey.rk`
- `textedit/midSwitch/typeText.long`
- `chrome/frontmost/typeText.replace`

It ran over the base 46165236186, committed in `docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3`. Rulings 1278, 1280,
1281 and 1282 set it, and 1280 fixed its judging before the data.

- Harness commit: `69d98efa8`. The jobs ran the base's engine, cua 0.3.3 build `30101ea8…`, with vendor 26.924.1001281.
- It is the first sitting with ruling 1278's warm-up, R3's control posted before the launch rows, and the speed-extra
  cell timing chrome typeText.replace.
- Hosted macOS runners (VirtualMac2,1), image macos27 20261123.0387.2.

## Attempts

- Attempt 1 (2026-11-28, 19:52 to 21:40 UTC): run jobs 2 and 3 passed. Run job 1 (`jobs/m5-sitting-c-run-1-1/`) failed on
  cua's speed-extra lane.
  - The lane recorded three rows (sample 1 of textedit's getAXState.tree, typeText.replace and paste.replace).
  - It then stopped at 21:16:19 on "MCP tools/call timed out". By the cell's order, the call in flight was the
    setValue.document restore.
  - The judge refused at jobs-check, because run 1 was missing. Its records are not kept here.
  - The stall is unattributed, 1 in 21 (#612, ruling 1281). The harness's 75 s lane limit was shorter than the cua
    engine's own 122 s request bound. No engine trace, stack or log was captured. The capture for the next full sitting
    (ruling 1282) is built for that.
- Attempt 2 (`gh run rerun --failed`, ruling 1282, at the same commit) reran run job 1 (`jobs/m5-sitting-c-run-1-2/`)
  and the judge.
  - Run 1 passed on its own, cua's speed-extra lane 10 of 10 on every op.
  - The judge took run 1 from attempt 2 and runs 2 and 3 from attempt 1, and lists every attempt in `sitting/attempts.md`.

## Layout

All files are copied byte for byte from the run's artifacts (`gh run download`, 2026-11-28; `diff -r` identical).

- `sitting/`: the second judge attempt's `sitting/` (`m5-sitting-c-judge-2`), with the combined records in `combined/`
  and the base's re-judgment in `base-rejudge.json`.
- `judge-setup/`: that artifact's top-level `decision-pin.txt` and `setup.json`.
- `jobs/`: the run-job artifacts. Run 1 has both attempts (`run-1-1`, the stalled one, and `run-1-2`). Runs 2 and 3
  are `run-2-1` and `run-3-1`.

## Digests

`digests.sha256` lists the sha256 digest of every `result.json` under this directory: 30 files, checked against the
download on 2026-11-28. The artifacts' retention ends on 2026-12-12.

Before this tree was committed, it was scanned for anything of the repository owner's or of the machine that copied
it. Nothing was found, and nothing was redacted. The commit that added this directory lists the patterns.

## What the judge found

**Verdict: OWNER.** Nothing failed and no sample is without a verdict.

- **pressKey.rk** (ruling 1280's condition met): chrome and electron korean/pressKey.rk read 가 in 3 of 3 samples on
  both engines.
  - Each lane's warm-up composition (recorded, never judged) composed `partial` (ㄱ only) on the lane that ran first in
    every run, and `complete` on the second. That is 6 of 6 first-lane and 0 of 6 second-lane compositions.
  - The first-lane effect that full split 46165236186 measured is accounted for by the warm-up.
  - No Korean re-establishment failed. The report's evidence flag on run 2 ("passes only in the filtered rerun") and
    ruling 1231's vendor-only changes on runs 1 and 3 are the same effect seen from the base.
- **Concurrent use and intervention:** 5 of 5 on cua; concurrent.sheet@electron is equal at 3 of 3. This filter has
  no launch row, so 1278 (a) is not proven here (ruling 1280).
- **midSwitch typeText.long:** cua 3 of 3 in each field; the vendor 0 of 3, as in the base.
- **typeText.replace at n = 30** (exactly samples 1 to 10 per lane per run):
  - chrome: cua 164.9 ms median against the vendor's 303.2, p95 229.8 against 398.1. It passes on re-measurement.
  - textedit: cua 235.2 against 275.6, p95 300.4 against 321.2. It passes on re-measurement, so #593's acceptance
    applies to nothing here.
- **For the owner:** paste.replace missed on re-measurement in two venues. Both passed before.
  - electron: cua 58.0 ms against the vendor's 59.7, p95 111.5 against 176.3.
  - textedit: cua 29.8 against 30.6, p95 76.8 against 129.7.
  - Both engines' paste was faster in the speed-extra cell than at C's earlier n = 30, the vendor's most. The unjudged
    chrome paste.replace control converged the same way (57.5 against 61.3).
- **Speed:** 64 of 66 ops beat the vendor, and the 2 owner's rows are the paste.replace ones.
- **Not interfering:** 99.2% on both lanes (384 of 387). Korean and Unicode: 171 of 171 on cua.
- **Warm-up:** every put-back held on all 18 lanes, with no FixtureChanged stop.
- The rulings are in `docs/doperpowers/specs/2026-10-18-own-native-engine-m5-wave1.md`: 1278, 1280 to 1282, and #612.
