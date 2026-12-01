# Sitting A on H (ruling 1368): the native-baseline pilot at m5-H-2026-11-30 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46477273210](https://github.com/SSFSKIM/cua/actions/runs/46477273210): `m5-sittings.yml`, sitting `a`, form `pilot`,
image `xcode-27`, flipped `false`, dispatched on the tag `m5-H-2026-11-30` (fc80a96a2). The inputs and selection match
pilot A 45283816201 except for the image.

- Engine: cua's engine built by the run's own engine job from H (0.3.7, build `e25cbf56…`), signature verified, approved
  in two passes. Vendor runtime 26.928.40906.
- Runner: hosted macOS on xcode-27 (macOS 27). The harness checkout held fc80a96a2.
- Setup: the display was set to 1920x1080, with 2 alert windows re-centred. The hosted frames were placed, the input
  sources were read back, the key-window reader was trusted over the loopback ssh, and the runner record was written.

## Verdict

**PASS** as a pilot, judged on its own records:
- vv-1, vc-1 and cc-1 all read PASS;
- compare A, B and C read the expected pilot NO VERDICT ("one run a lane gives no verdict");
- exit 0.

The 93 click or key cells were all sent with the key window read: none was refused, and none was sent unread. This is
the same outcome as pilot A.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

The three not-yet-live checks (the probe's key-holder gate, freshness and title binding; panel-ax's allow path;
frontmostApplication under a real activation): not exercised by A.

## Files

`run-46477273210/` is the run's artifact `m5-sitting-a-pilot-1`, as downloaded except for the scrub below.
`digests.sha256` covers every file in it, as committed.

### Scrubbed before commit

The three lanes' `meta.json` named the hosted runner's hostname (a `.local` name carrying a UUID). It was replaced with
the `runner-host-` placeholder of the same shape (all x, no `.local`). The digests as produced and as committed:

| path | digest as produced | digest as committed | rule |
|---|---|---|---|
| run-46477273210/sitting/cc/run-1/meta.json | 5b9180be0ddfa9651ed7c1ac6caa4422708b1ecdcddee2404421d8e2c5a086c4 | d707589e96217e449ad950218ccfcdf8f46864f97f343340898cedab60fb88ae | machine name |
| run-46477273210/sitting/vc/run-1/meta.json | cdb3bfe5c80a3519d0e74025cb5ae49ec634202a7ed0a78ccee43753c589e551 | 1167879cb9160912e02007c96b91a4d6e8d11c2224633eec6f3fbbafaa3c1168 | machine name |
| run-46477273210/sitting/vv/run-1/meta.json | 483df2db69e0d5a6a9d1bda27d476fd6fc28101b92df9085bd633d7eb97fbcaa | 25bdefe4a7a61fa9ea5a8fb2ff987b318e8ad80f8b657736c1d45d1ac1c01c23 | machine name |
