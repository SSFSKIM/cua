# Sitting A on H3 (rulings 1383, 1392, 1403): the native-baseline pilot at m5-H3-2026-12-01 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46693366107](https://github.com/SSFSKIM/cua/actions/runs/46693366107): `m5-sittings.yml`, sitting `a`, form `pilot`,
image `xcode-27`, flipped `false`, dispatched on the tag `m5-H3-2026-12-01` (1b63cbd50). H3 is H' plus H'': ruling
1383's option (a), under which the keystroke probe holds the keyboard through a focused sheet only when the sheet's
AXParent is the bound window, and the probe's venue guard (rulings 1392, 1393). A on H' passed
(`../2026-11-30-m5-sitting-a-H2/`); A reruns on H3 so that every sitting judges one harness.

- Engine: cua's engine built by the run's own engine job from H3 (0.3.7, build `5018cc9d…`), signature verified,
  approved in two passes. Vendor runtime 26.928.40906.
- Runner: hosted macOS on xcode-27 (macOS 27.0.1, 26A434). The harness checkout held 1b63cbd50.
- Setup: the display was set to 1920x1080, with 2 alert windows re-centred. The hosted frames were placed, the input
  sources were read back, the key-window reader was trusted over the loopback ssh, and the runner record was written.

## Verdict

**PASS** as a pilot, judged on its own records:
- vv-1, vc-1 and cc-1 all read PASS;
- compare A, B and C read the expected pilot NO VERDICT ("one run a lane gives no verdict");
- exit 0.

The 93 click or key cells were all sent with the key window read: none was refused, and none was sent unread. This is
the same outcome as A on H'.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

The three not-yet-live checks (the probe's key-holder gate, freshness and title binding; panel-ax's allow path;
frontmostApplication under a real activation): not exercised by A.

## Files

`run-46693366107/` is the run's artifact `m5-sitting-a-pilot-1`, as downloaded except for the scrub below.
`digests.sha256` covers every file in it, as committed.

### Scrubbed before commit

The three lanes' `meta.json` named the hosted runner's hostname (a `.local` name carrying a UUID). It was replaced with
the `runner-host-` placeholder of the same shape (all x, no `.local`). The digests as produced and as committed:

| path | digest as produced | digest as committed | rule |
|---|---|---|---|
| run-46693366107/sitting/cc/run-1/meta.json | a9441b5bb4679f8b9ad19952f81fd8a841c63bd6dadf64b91f37696eaf8b568f | 097f819229db6fc0886dc60e83951aec3a0f465bd1aaa27bd6423619bfd05cff | machine name |
| run-46693366107/sitting/vc/run-1/meta.json | f2d50a2e27b99a088b853e46bc4c05ea0e5bf713ce299eca1b448d6b40194900 | 33a5dd40f40ca1267a9e1e9b15a17457c511401a4d258c14c525936811e2e201 | machine name |
| run-46693366107/sitting/vv/run-1/meta.json | dfb31213926e31f99478a6d528749c734d24244f165778de07d65051faef203e | 529e38e1a4146a3a08b5596f07a201ab69a3d950cbf44b66e45c452dd6fbcce9 | machine name |
