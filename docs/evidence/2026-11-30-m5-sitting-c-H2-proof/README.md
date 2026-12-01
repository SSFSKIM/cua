# Sitting C's proof run on H' (rulings 1362, 1371): an attempt, NO VERDICT (#117 M5, #506)

This directory keeps the records of GitHub Actions run
[46546831002](https://github.com/SSFSKIM/cua/actions/runs/46546831002): `m5-sittings.yml`, sitting `c`, the proof run
(ruling 1248) filtered to the three TextEdit intervention rows of ruling 1362 (`intervention.fires`,
`intervention.preAction`, `intervention.saveSheet`), three runs a side, image `xcode-27`, flipped `false`, dispatched on
the tag `m5-H2-2026-11-30` (fed21b7e6). It is kept as an attempt: it neither proves nor fails anything, and it is the
proof H'' reruns (ruling 1377).

- Engine: cua's engine built by the run's own engine job from H' (0.3.7, build `4046722d…`, the same build as sittings A
  and B on H'), signature verified, approved in two passes on each of the three runners. Vendor runtime 26.928.40906.
- Runners: three hosted macOS VMs on xcode-27 (macos27 20261123.0387.2, macOS 27.0.1), one per run; each harness
  checkout held fed21b7e6. The display was set to 1920x1080 with 2 alert windows re-centred, and the key-window reader
  was trusted over the loopback ssh.

## Verdict

**NO VERDICT** (exit 4): nothing failed; the proof is missing.

| row | result | why |
|---|---|---|
| intervention.preAction | PASS on cua, 3 of 3 complete pairs | |
| intervention.fires | NO VERDICT, 2 of 3 pairs | cua's run-1 sample invalid: "the probe's keystroke went within 1 ms of the action's interval's end: whether it fell inside cannot be read", after 3 attempts; the intervention itself fired (`userIntervened`). A timing NO VERDICT: one rerun under ruling 1350, which H''s rerun gives. |
| intervention.saveSheet | NO VERDICT, 0 of 3 on both engines | every one of the 6 samples: "the focus probe did not read textedit's window title at its selection" |

saveSheet's cause is the harness, not the engine or the image. The sheet variant bound the window's title with the
Save sheet already up (`scripts/native-matrix/probe-run.mjs` ~L776, "read with the sheet up: the document window holds
it"), but with a sheet attached the focused window is the sheet. The focus reading (`ownedFocus`,
`scripts/native-matrix/matrix-device.mjs` ~L216) names a title only for the document window itself, so no title was
bound and every sample stopped before the probe and the act. It held on every sample on both engines, which the image
cannot explain (ruling 1369). No sample was judged on a wrong title, so it could only withhold the proof. H (fc80a96a2)
never reached this path (its proof failed with 0 rows on the missing `--title-hash`), and the earlier full C run
predates the title binding. H'' (ruling 1377) binds the window a person's keystroke would reach with the sheet up,
decided from the keystroke probe's source and one hosted Accessibility reading.

The key-route diagnostic (INFO) recorded, on both engines, Escape posted to TextEdit, seen by the panelService tap, and
the panel closed by it.

pilots ran on macos-latest (macOS 26); these sittings on xcode-27 (macOS 27): the owner's macOS line and C/D's venue; A/B criteria are absolute PASS on their own judges.

The three not-yet-live checks, as this run showed them:
- The probe's key-holder gate, freshness and title binding: exercised on fires and preAction through `drivenInFront`,
  where they held (preAction 3 of 3 with verdicts, fires 5 of 6 samples); never reached on saveSheet, whose binding
  failed before the probe started.
- panel-ax's allow path: not established.
- frontmostApplication under a real activation: every sample read TextEdit front and key after its activation.

## Files

`run-46546831002/` holds the run's four artifacts `m5-sitting-c-judge-1`, `m5-sitting-c-run-1-1`, `-2-1` and `-3-1`,
as downloaded: 63 files, none scrubbed (no file named a runner's hostname). The engine artifact is not kept.
`digests.sha256` covers every file, as committed.
