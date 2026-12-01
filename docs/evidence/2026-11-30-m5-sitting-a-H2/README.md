# Sitting A on H' (rulings 1370, 1371): the native-baseline pilot at m5-H2-2026-11-30 (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46546823063](https://github.com/SSFSKIM/cua/actions/runs/46546823063): `m5-sittings.yml`, sitting `a`, form `pilot`,
image `xcode-27`, flipped `false`, dispatched on the tag `m5-H2-2026-11-30` (fed21b7e6). H' is H (fc80a96a2) plus the
drivenInFront title binding, the strict argument table and the harness Chrome's AI Mode off. A on H passed
(`../2026-11-30-m5-sitting-a-H/`); ruling 1371 reran it on H' so that every sitting judges one harness.

- Engine: cua's engine built by the run's own engine job from H' (0.3.7, build `4046722d…`), signature verified,
  approved in two passes. Vendor runtime 26.928.40906.
- Runner: hosted macOS on xcode-27 (macOS 27). The harness checkout held fed21b7e6.
- Setup: the display was set to 1920x1080, with 2 alert windows re-centred. The hosted frames were placed, the input
  sources were read back, the key-window reader was trusted over the loopback ssh, and the runner record was written.

## Verdict

**PASS** as a pilot, judged on its own records:
- vv-1, vc-1 and cc-1 all read PASS;
- compare A, B and C read the expected pilot NO VERDICT ("one run a lane gives no verdict");
- exit 0.

The 93 click or key cells were all sent with the key window read: none was refused, and none was sent unread. This is
the same outcome as A on H and pilot A.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

The three not-yet-live checks (the probe's key-holder gate, freshness and title binding; panel-ax's allow path;
frontmostApplication under a real activation): not exercised by A.

## Files

`run-46546823063/` is the run's artifact `m5-sitting-a-pilot-1`, as downloaded except for the scrub below.
`digests.sha256` covers every file in it, as committed.

### Scrubbed before commit

The three lanes' `meta.json` named the hosted runner's hostname (a `.local` name carrying a UUID). It was replaced with
the `runner-host-` placeholder of the same shape (all x, no `.local`). The digests as produced and as committed:

| path | digest as produced | digest as committed | rule |
|---|---|---|---|
| run-46546823063/sitting/cc/run-1/meta.json | fc2a34558b36debfa3f2ddd0aa1511e8df8941fc5a4bd8dd3dbcbe561a25efb3 | 89a6181fd4acc48c2ba0790bd8abc7f3eb04fddafee51f5a9011f67ca94fe55f | machine name |
| run-46546823063/sitting/vc/run-1/meta.json | 155d8e209da885acd69d3c0177e86c953056d01824b26dee11741f5297d73a83 | 2ba974d1ca6c863ffa023cfb3263f8e9081e2fe405c9db00e45c81ea415e3af2 | machine name |
| run-46546823063/sitting/vv/run-1/meta.json | acbc908d645c10a192f338749735c9a5d2299df1bb2886e6895a87acd00b7da7 | b8192d5df0e125239e0948046a2da3933d04bcd956e043b392ffdd6cfb78478e | machine name |
