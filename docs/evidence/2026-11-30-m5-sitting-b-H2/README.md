# Sitting B on H' (rulings 1370, 1371): the native-mac pair and its diff at m5-H2-2026-11-30 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46546826951](https://github.com/SSFSKIM/cua/actions/runs/46546826951): `m5-sittings.yml`, sitting `b`, image
`xcode-27`, flipped `false`, dispatched on the tag `m5-H2-2026-11-30` (fed21b7e6). B proves Acceptance 6.

- Engine: cua's engine built by the run's own engine job from H' (0.3.7, build `4046722d…`), signature verified,
  approved in two passes. Vendor runtime 26.928.40906. Chrome for Testing 155.0.8059.84.
- Runner: hosted macOS on xcode-27 (macOS 27). The harness checkout held fed21b7e6.
- Setup: the display was set to 1920x1080, with 2 alert windows re-centred. The hosted frames were placed, the input
  sources were read back, the key-window reader was trusted over the loopback ssh, and the runner record was written.

## Verdict

**PASS**: prepare, vendor, cua, diff and cleanup each read PASS; the diff found 0 unexpected differences against the
committed goldens; exit 0. No chrome golden changed: both lanes' omnibox read "Search Google or type a URL", the
placeholder every committed chrome golden reads.

The 8 click or key cells were all sent with the key window read: none was refused, and none was sent unread.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

### Why B on H failed, and the Chrome switch H' adds

B on H (run 46477291287) failed its diff on the chrome scene alone: one lane's omnibox read "Ask Google or type a URL",
the other's "Search Google or type a URL". Chrome 155 shows the first only once AI Mode's server eligibility, fetched
at startup into the launch's fresh profile, says eligible (Chromium 155.0.8059.84:
`chrome/browser/ui/views/omnibox/omnibox_placeholder_util.cc`, `components/omnibox/browser/aim_eligibility_service.cc`;
the server eligibility and the request on startup are on by default), so which one a launch showed raced a network
fetch. H' launches the harness Chrome with

`--disable-features=MediaRouter,DialMediaRouteProvider,Translate,TranslateUI,OptimizationHints,AimEnabled`

(`CHROME_DISABLED_FEATURES` in `scripts/repl-parity/scenes-mac.mjs`): `AimEnabled` is AI Mode's kill switch, and with
it off every launch shows "Search Google or type a URL". It is not a field-trial pin: the race is the eligibility
fetch's, not a study's, and no study in the pinned build's testing config touches these features on mac, so pinning
field trials would leave the race in place (ruling 1370 approved the switch in place of field-trial pinning).

The three not-yet-live checks (the probe's key-holder gate, freshness and title binding; panel-ax's allow path;
frontmostApplication under a real activation): not exercised by B.

## Files

`run-46546826951/` is the run's artifact, as downloaded: 47 files, none scrubbed (no file named the runner's
hostname). `digests.sha256` covers every file in it, as committed.
