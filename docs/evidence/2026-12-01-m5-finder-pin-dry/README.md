# The Finder pin console sequence, dry, on a hosted runner (rulings 1404, 1412; #182, #183, #117 M5)

This directory keeps two files of GitHub Actions run
[46707321301](https://github.com/SSFSKIM/cua/actions/runs/46707321301): `m5-sittings.yml` dispatched on
`probe/117-finder-pin-dry` (f619655b1) with `finder_pin_dry_run=true`, image `xcode-27`. The job ran O4.1's console
sequence without the drag: `live-device.mjs begin`, `scenes-mac.mjs up finder`, `goldens-device.mjs steps finder
--phase setup`, then `live-device.mjs putback`. Ruling 1412 accepts it as #182's and #183's closing proof. It gates
nothing.

It ran H3's pin code. f619655b1 differs from H3 (`m5-H3-2026-12-01`, 1b63cbd50) outside docs/evidence only in the
dispatch-only workflow step that runs this sequence (`.github/workflows/m5-sittings.yml`), three test files and
`tech-debt-tracker.md`: `git diff --stat 1b63cbd50 f619655b1 -- . ':!docs/evidence'`.

- Runner: hosted macOS on xcode-27, the sittings' venue. Calculator was put in front before `begin`, which refuses to
  save a scene app such as Finder as the app to restore.

## What it read

- **framePin** (setup, `finder-steps.jsonl`, the `pin` row): requested `{x 22, y 80, width 800, height 520}`, read back
  `{22, 80, 800, 520}`, `matched: true`, exit status 0. The window started at 500,165 920x436. The probe set the size,
  then the position, each with AXError 0, in 232 ms.
- **The teardown-entry frame** (the `frame` row at `teardown-entry`): `{22, 80, 800, 520}`, read and on screen. The pin
  held from setup to teardown. Later in teardown the height reads 548, after the status bar is restored
  (`after-chrome-statusBar`): the chrome's restoration, not drift.
- **putback's front app** (`putback.json`, `steps["front-app"]`): `{ok: true, bundleId: com.apple.calculator,
  reactivated: true, inFront: true}`. Every other putback step read ok; `finder-check` read the run's window gone, the
  windows as at begin and the keys as saved.
- `moved` was not exercised: there was no drag, so `moved: false` is expected.

## Files

`run-46707321301/` holds `finder-steps.jsonl` (the run directory's) and `putback.json` from the run's artifact
`m5-finder-pin-dry-1`, as downloaded; neither named the runner's host. `digests.sha256` covers both, as committed.
