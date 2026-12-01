# Sitting B on H3 (rulings 1383, 1392, 1403): the native-mac pair and its diff at m5-H3-2026-12-01 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46693373375](https://github.com/SSFSKIM/cua/actions/runs/46693373375): `m5-sittings.yml`, sitting `b`, image
`xcode-27`, flipped `false`, dispatched on the tag `m5-H3-2026-12-01` (1b63cbd50). B proves Acceptance 6. H3 is H'
plus H'': ruling 1383's option (a), under which the keystroke probe holds the keyboard through a focused sheet only when
the sheet's AXParent is the bound window, and the probe's venue guard (rulings 1392, 1393).

- Engine: cua's engine built by the run's own engine job from H3 (0.3.7, build `5018cc9d…`, the same build as sitting A
  on H3), signature verified, approved in two passes. Vendor runtime 26.928.40906. Chrome for Testing 155.0.8059.84.
- Runner: hosted macOS on xcode-27 (macOS 27.0.1, 26A434). The harness checkout held 1b63cbd50.
- Setup: the display was set to 1920x1080, with 2 alert windows re-centred. The hosted frames were placed, the input
  sources were read back, the key-window reader was trusted over the loopback ssh, and the runner record was written.

## Verdict

**PASS**: prepare, vendor, cua, diff and cleanup each read PASS; the diff found 0 unexpected differences against the
committed goldens; exit 0. No chrome golden changed: both lanes' omnibox read "Search Google or type a URL", the
placeholder every committed chrome golden reads.

The 8 click or key cells were all sent with the key window read: none was refused, and none was sent unread.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

### AimEnabled: the Chrome switch H' added still holds

H' launches the harness Chrome with AI Mode's kill switch (`AimEnabled` among `CHROME_DISABLED_FEATURES` in
`scripts/repl-parity/scenes-mac.mjs`; ruling 1370, `../2026-11-30-m5-sitting-b-H2/`), so that every launch shows
"Search Google or type a URL" instead of racing AI Mode's eligibility fetch to "Ask Google or type a URL". On H3 both
lanes read "Search Google or type a URL" (4 of 4 readings, none "Ask Google"): the switch held.

The three not-yet-live checks (the probe's key-holder gate, freshness and title binding; panel-ax's allow path;
frontmostApplication under a real activation): not exercised by B.

## Files

`run-46693373375/` is the run's artifact, as downloaded: 47 files, none scrubbed (no file named the runner's
hostname). `digests.sha256` covers every file in it, as committed.
