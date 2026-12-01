# #117 M5, first wave: T8, T9 and T11 — execution record

- Plan: the M4/M5 pre-flight, revision 3, `docs/doperpowers/specs/2026-10-18-own-native-engine-m4m5-preflight.md`
  at 8f06f132 on `docs/117-progress` (cited `PF §<n>`). Tasks T8 (§6's gates, T8a to T8e), T9 (R4, the minimum
  engine) and T11 (the default-selection mode, then the flip), §7 and §8.
- Spec: `docs/doperpowers/specs/2026-10-18-own-native-engine-design.md`. The design session owns it and its Decision
  Log; this file is the wave's living record on `feat/117-m5` until the design session folds it into the spec (the
  spec's Progress is being reconciled on `docs/117-progress` and M4's re-cut adds its own block, so this wave edits the
  spec only where the design session asks, as for T8a's Text change).
- Branch `feat/117-m5` from main b1b15484. M4's re-cut runs beside it on `feat/117-m4-recut`.
- Rulings received during the wave are in the Decision Log (1118, 1119, 1126, 1128, 1136, the scope change). M5 is
  ticket #506; M4 is #505.

## Plan of Work (this wave)

Order: T9 first, so the engine-version rule binds every engine change T8 makes; then T8a to T8d, T10, T3b, T8e;
then T11's two commits (scope change, below). Nothing here touches this Mac's GUI or Accessibility, or needs the
owner. Hosted runs are limited to what the design session clears (so far #420's kit, and T10's and T3b's lanes after
H0's pass); a witness not yet cleared is prepared and named in its gate's disposition file under
`docs/evidence/2026-11-23-own-native-engine/gates/`.

| # | Task | Scope (PF) |
|---|---|---|
| 1 | T9 | R4: `engineVersion` moves with every engine change, a check fails a change to `native/engine/` that does not move it, the service names its minimum, a default selection below it keeps the vendor's with a warning naming the remedy, an explicit one is refused, `doctor` warns; ruling 1118's wording |
| 2 | T8a | #186, #190, #420: fixes, unit witnesses, disposition files, runner witnesses prepared |
| 3 | T8b | #184's route A/B removed (`CUA_ENGINE_SPIKE_ROUTE`, `route-ab`); #189 and #185 as ruled |
| 4 | T8c | #212 with PR #218 re-cut on main; the hosted save-sheet cell prepared |
| 5 | T8d | #216: diagnosis, fix if found, the hosted twenty-cycle session prepared |
| 6 | T10 | The harnesses on a runner (PF §8 T10), the judge's declared departures and NO VERDICT rules, acceptance 3's keystroke witness, the window-order oracle (#485), the alert-frontmost rule; H0's row order and two-pass approve |
| 7 | T3b | The hosted staged-onboarding driver, relaunching at every stage |
| 8 | T8e | #258, #259: one cell each beside the vendor, on T10's harness |
| 9 | T11a | The default-selection mode, failing while the macOS default is the vendor's |
| 10 | T11b | The flip: `darwin: 'cua'`, its mirrors, tests and docs (PF §7). Stays on the branch, unmerged |

**Sitting C's last step: the key-route diagnostic (ruling 1198).** After C's counted lanes and their judges, one step
(`key-route`, kind `diagnostic`) runs a lane per engine whose only section opens TextEdit's Open panel, reads the AX
half on the device, watches one `pressKey("Escape")` with listen-only taps and closes the panel by Accessibility when
the Escape did not. Its record (`key-route/key-route.json`) and section (appended to sitting.md) are what the P1 engine
ticket on cua's key routing rests on. It is INFO, never C's verdict, save a named cleanup failure; hosted only at
every entry point (the step, the matrix cell, the device commands, the AX helper, the tap app). What only the hosted
run proves: that the tap app's own row is the one TCC asks (its readiness reports `listenAccess`), that the per-pid
taps see a CGEventPostToPid post, and the pids themselves.

**C-5: the lanes after a stopped run (ruling 1214).** Each matrix run starts when the run before it put the device
back (its put-back held), complete or not; a cua sample whose vendor sample a stopped vendor run never took, where the
row is judged against the vendor's, is NO VERDICT `vendorStopped` naming the stop, and own-effect rows are judged as
ever.

**C-6: after C-5 (rulings 1219–1221).** C-5 (45373370067) ran both matrix lanes complete, with no #584 regression on
the panel cells. C-6 runs the same pilot with these additions:
- #212's real destination path, under ruling 1221's Go To escalation and unsaved-document proof;
- background user windows waited for, and raised on hosted when the wait misses;
- the Korean `r k` judged against 가;
- shared not-interfering failures judged by what moved;
- the front read skipping both engines' windows.
C-6's report gives, per scene and lane, the waited/raised counts and the cells still failing after a raise.

**The next full sitting after 1278 (ruling 1280).** Fix 1278 (a) (R3's positive control posted before the launch
rows, 7c11a0925) stays "fixed, not yet proven". The filtered rerun 46183449035 has no launch row, so it cannot prove
it.
- The next full sitting must run `electron/background/launch@finder` together with
  `textedit/concurrent.sheet@electron` in the same runs.
- Its report must say whether (a) held: on both lanes, the witness's Electron control was seen, and no
  concurrent.sheet@electron sample was invalid for an unseen control.
- It runs with the stop-time capture (ruling 1282 (2), #612; 8259bd49b..958497feb, reviewed before the sitting).
  - A lane that stops is captured before the put-back, in the order capture, then scenes-down, then apps-check.
  - The capture takes `sample` of the serve, its host and the engine, the serve's stderr, `log show` over TextEdit,
    WindowServer and the engines, the new DiagnosticReports, and the scene apps' state.
  - It is hosted only, bounded at 100 s in all from the controller's side (CAPTURE_BUDGET_MS; the device's own bound
    is what remains less a 10 s transport margin, so at most 90 s), and redacted before upload. The first draft said
    90 s in all; the 10 s margin lets the device kill its own command groups before the controller kills the ssh.
  - scenes-down is recorded per app.
- The lane's request limit is the cell's time plus the engine's bound (DEFAULT_DEADLINE_MS plus its grace) plus 15 s,
  on both lanes (#612), so the harness never gives up before cua's engine is due to answer.
- Ruling 1284: an in-flight call that answers only at or near cua's engine deadline is a cua finding citing #612,
  even within its bound. The report sets the call beside the vendor's same call in the run and cua's other samples.

**The owner's sitting (PF §5, O1 to O6): a prerequisite this wave adds.** #560 lands first: the device side's read of
the hosted venue is bound to the runner's VM (`vm.platformUuid`, `vm.bootedAt`), beside the direct
`RUNNER_ENVIRONMENT=github-hosted` checks every hosted-only write already makes. Until #560 is on the branch the owner
sits from, the M5 harness (`scripts/hosted-sittings/`, and the scenes, matrix, baseline and native-mac lanes it drives)
never runs on the owner's MacBook or on the mini. The pre-flight's §5 "Order" carries the same line (the design
session's to add on `docs/117-progress`).

## Progress

- [x] T9 — reviewed clean 2026-11-23 (e84ba7953, fix b709b776a). The combined tree with M4's re-cut (the pending
  build named once, approval of a compatible pending build ending the fallback) and sitting E's third home are not yet
  witnessed.
- [x] T8a — reviewed clean 2026-11-23 (8198c50a3..5d59bd440, fixes 7e948e006..7d71f26e2 and f7ab700d4). Unit
  witnesses green; every runner witness waits on T10's harness or the `probe/420-qual` kit (specified, not built).
- [x] T8b — reviewed clean 2026-11-23 (99a2e812b..213b3da02, fixes fb19298b8, 1e3670839, a0bb24116). The Korean and
  per-context rows' runner witnesses wait on T10's pilot.
- [x] T8c — reviewed 2026-11-23 (d7e8ddbf3..69392a7b6, fixes b0e488cb2..16143e579 and 730dda11d..cd9e08265);
  converged after round 2: the save-sheet cell ships observation-only (`SAVE_PANEL_CONTROLS` null, no Return, no act)
  until the pilot reads the Save panel's controls, and its identification logic is reviewed when they are filled in.
- [x] T8d — reviewed 2026-11-23 (a6ef751ea..643a4dd33, fixes 430fe9bf4..8cbe919b0, four rounds); #216 stays open
  until the twenty-cycle witness runs in T10's pilot or O10.
- [x] T10a (the judge) — reviewed clean 2026-11-23 (527c85376, fixes 28122c80b, 8f4a72eb8, d7d7ff628).
- [x] T10b′ part 1 (the recordings) — reviewed 2026-11-23 (6dbb411..c08c575, fixes 73f1244..72f9246, 2cb6c2da0,
  d50d4c891; four rounds). Part 2 (the hosted plumbing) — reviewed 2026-11-23 (534fda0..61f121bfa, fixes
  14711a7bf..9bc53a9c1, 58ce12e43..ac1ee65f2, eb1944dd4..00dcbc17c, 29058c799..2885a7704; four review rounds, the
  last small wave checked by the controller: diff read, hosted-sittings and native-matrix 590/590). Nothing has run on
  a runner yet: the pilot (each sitting once, smallest form) follows 1149.
- [x] Main merged in 2026-11-23: M4 and #516 (4c922d067, `engineVersion` 0.3.0), #518 (0584604ca); merge-review fixes
  311d308c2 (the pending slot authoritative) and 28fd8d1f3; reviewed clean. The flip follows by merges 8e1cac60a,
  0b98a5a6f, with T11b's docs pass fad980e0d.
- [x] Ruling 1148 on the flip — reviewed 2026-11-23 (8f27f3ce8..29e514437, fixes 933bb4eaf..ae0c3dcb5,
  785ddac81..a56de43cc, 740bc18a1; approved in round 3). The flip is pushed at 740bc18a1 `[skip ci]`. Sitting F's
  live witness is still to come.
- [x] Ruling 1149 — reviewed 2026-11-23 (ad5e3485f..c0fa3438e merged e25cae656; the independent pass over
  00dcbc17c..e25cae656 found seven Important; fixes 0e0177ad2..e47177631 on `m5/1149b`, merged e144990f1).
- [x] The O0 fence scanner (18869e364, c720408ea) and pilot A's fixes: the engine stopped in setup and prepare, and
  runtime users matched by executable (e63ab95c5..92b13bb66); `incompleteCause` alert mapped to NO VERDICT and
  symmetric warm-ups (8dd641d2d, b6154d108, 336d1314e; ruling 1153). Pilot A ran clean on run 45224977505 at
  e144990f1.
- [x] T3b — reviewed 2026-11-23 (the hosted staged onboarding; fixes 205870d2c, 5fd641971 after three rounds; merged
  5f2c43724). No relaunch at stage (c)'s retry is NO VERDICT, never FAIL (a busy-refused relaunch and one never
  attempted leave the same record). It has not yet run on a runner.
- [x] T8e — reviewed 2026-11-23 (#258's `electron/frontmost/click.selection` and #259's `electron/frontmost/click.point`
  caret cells, judged in 'reading' mode, and ruling 1154's alert guard on the matrix; fixes 450dcbe2a..8e5d62f3e, two
  rounds; merged 3a7523da8). It has not yet run on a runner.
- [x] The hosted geometry (rulings 1160, 1164): one guard and placement module for sittings A to D, the display mode
  set after the warm-ups, the cleanup's window list and mode, and #528's diagnostics. Then A and B re-run placed.
- [x] T11a — reviewed 2026-11-23 (61743b1da, fixes dbde89ba4, 46d5bb93b) on `feat/117-m5`.
- [x] T11b — reviewed 2026-11-23 (e1b4a8a01, fixes 9cb3921c7, d20874c8a) on `feat/117-m5-flip` (pushed, merges
  16da95398, 4d02b54a0, all `[skip ci]`); merges only after O1, M4 (#513) on main and the owner's go.
- [x] Pilots A and B, placed and on their own judges (2026-11-23): A 45283816201 and B 45297067593, each PASS. Both
  ran on that day's engine. A judged acceptance needs them again on the head the owner sits from.
- [x] Sitting C's pilots C to C-7 (2026-11-23 to 11-24; rulings 1188 to 1226). C-7 (45446649714) was accepted with
  both lanes complete. The first full form, 45468052791 (rulings 1227 to 1229), and the split into a job per run
  (ruling 1228) followed. The split's filtered rerun and the base rebuilt from raw records came next (rulings 1230 to
  1239), then the owner's speed decision (1240).
- [x] #587/#590's engine fix proven by a proof run (ruling 1248; 46095539139 at the #601 merge, engine 0.3.1), then
  #611's paste transport merged (1277).
- [x] The full split C on 0.3.3, 46165236186 (ruling 1278: FAIL, the record). (a) R3's control moved before the
  launch rows; (b) the symmetric warm-up was built; (d) the filtered n = 30 re-measure, 46183449035, read OWNER
  (rulings 1280, 1285, 1287: #593 closed by measurement, the two paste rows accepted under #614).
- [x] The full split C at ff1920e7d, 46204340204 (ruling 1288). Its verdict was FAIL on one cua midSwitch sample,
  whose count did not match the field. 1278 (a) held in every run. The vendor lane's stall was a window-server hang
  (1289, #615). #612's predicate was fixed (1290). Evidence: docs/evidence/2026-11-29-m5-sitting-c-full-1288.
- [x] Ruling 1292's build, reviewed clean (ba7c82da0..54dd69f83): TextEdit's pristine put-back, the probe readings,
  and n = 30 judging on marked speed-extra records (1293).
- [x] Main merged in 2026-11-29 (8fc17980b: #617 and #616/#619, cua 0.31.2, engine 0.3.4, ci-gate green
  46284670537). #616 makes an inputSourceChanged stop state no count once a key down has gone out.
- [x] Ruling 1303's re-measure, 46290854952 at 8fc17980b: OWNER, with nothing failed. The 7 filtered cells qualify,
  #612 runs clean, and the pristine put-back held 12/12 on its first live run. Ruling 1308 makes it the record
  (8437af441). Evidence: docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303.
- [x] Ruling 1308's accepted-miss rule (run-to-run spread, per-run history), with both #614 entries held by 1309.
  Reviewed 2026-11-29 (ac6c55132, fixes 3616c7b60, 3d749a797; two rounds).
  - A record must be at least 3 runs of 10 samples a lane, with finite ratios. Every entry needs a record and a history.
  - History is shown under the row and never judged.
  - Rejudged locally, the record reads OWNER, with all five rows the owner's.
  - Reusing 1288 as a base while the holds stand would need its own ruling: rejudge-base refuses the paste rows'
    accepted-miss → missed change there.
- [x] The owner's answer on the five near-parity speed rows: all five accepted under #614 (ruling 1315). The record
  rejudged reads PASS, so sitting C passes.
- [x] Sitting D (2026-11-30T07:00Z): PASS on attempt 5, run 46363838921 at 0b3517151, closed by ruling 1328; the record is
  docs/evidence/2026-11-30-m5-sitting-d/ (321716b1a). Attempt 1 ran as 46308221812 at 7d7dddf97 and read FAIL.
  - Passed: verify-cua, verify-vendor attested, the 20 approval cycles, and accept-native items 4 and 11–13.
  - Harness faults, fixed under 1227 and reviewed in three rounds (fabbe7fe9..22c5a4286):
    - accept-native read only the first 1 MiB of `git ls-files`;
    - npm test was bounded at 300 s, now a hard 1800 s;
    - a new replayd alert (window 105, most likely from item 13's first capture through the scratch runtime copy)
      covered D's TextEdit windows.

      D now runs warm-up-scratch (trigger only, 1141), then front-finder (a hosted-only Finder activation that fails
      closed on any alert change), then places its TextEdit windows by AX, TextEdit's only. TextEdit is ended only by
      bundle id and launch time.
  - Item 2's download proof is re-recorded from sandbox-live 46308266280 (8fd9f9120; tag
    proof/sandbox-live-46308266280).
  - Ruling 1310: item 10 exempts tracked logs only under docs/evidence/ and docs/doperpowers/research/, each run through
    the privacy scan. That scan found home paths in 32 committed logs.
  - Ruling 1311: main's PR scrubs those logs and adds scripts/accept/privacy.mjs, which item 10 imports at the next main
    merge. The history rewrite is the owner's.
  - The rerun (`--failed`) waits for that PR and the merge.
  - Attempt 2 ran as 46329433396 at 6fbbf45e5, dispatched fresh because a `--failed` rerun replays the first attempt's
    commit. It read FAIL.
    - Passed: warm-up-scratch, front-finder, verify-cua, verify-vendor attested, the 20 approval cycles, and items 4
      and 11–13. npm test ran 8331 tests with 0 failed in 1004 s.
    - Items 1–3, 6–8 and item 10's clean clone were BLOCKED by skips accept-native does not declare (147, plus 1 TODO).
      DECLARED_SKIPS predates the Linux-engine tests. Fixed under 1316 (1).
    - Item 5 was BLOCKED on its quit step alone: TextEdit's own off-screen layer-0 windows remain, so #196 refuses the
      quit. textedit-up now runs before front-finder and accept-native. The quit step that cannot pass on any machine
      is main's separate ticket. Ruling 1316 (2).
    - Onboarding was NO VERDICT after stage none: the engine's own Accessibility prompt held the key. Ruling 1316 (3).
  - Ruling 1316's fixes (3a6d41f5c..9ae33bd9f), reviewed in four rounds:
    - Every declared skip names its own prerequisite, is gated by the platform or a missing tool, and excuses only its
      own kind (a test or a skipped suite). There are 23 declarations, listed in the report.
    - These tests now run on macOS instead: wrap71's scripted groups (14), the installer 404 contract, child-readiness,
      kernel-child's second stop and launcher tests, pid-identity's lane restore and group ownership, local-proof
      (where bash 4.4 or later is on PATH), and serve-cli's classic-level test.
    - The #425 TODO is gone. Its pin stays, and #425 carries the open gap.
    - D's verify, approval cycles and onboarding need front-finder as well as textedit-up.
    - The T3b exception and the capture guard are judged from one final snapshot. The judge rebuilds the exception
      from the recorded evidence and the shared call definitions.
    - One review finding is not fixed: the key owner is the top visible layer-0 window, #216's witness, on which 1316
      was ruled. It is carried as an unresolved finding.
  - Attempt 3 ran as 46351431401 at 1b248eda8 and read NO VERDICT. Every other step passed:
    - accept-native PASS: items 1–8 and 10–13, item 1's npm suite with every skip declared, and item 5's quit step;
    - verify-cua, verify-vendor attested, and the 20 approval cycles.
    Onboarding was NO VERDICT again after stage none. The prompt's key window read
    com.apple.accessibility.universalAccessAuthWarn (window 196, 729,229 461x181, clear of TextEdit's 213,41 435x439),
    not the com.apple.universalAccessAuthWarn the exception matched, so it never applied. Corrected in 65397ac96.
- [x] After D (2026-11-30, rulings 1326–1329):
  - (a): a failing test's message and operands are recorded in acceptance.json. Each is scrubbed first:
    - with privacy.mjs's token rules, the longest match withheld whole;
    - a private key withholds the field;
    - the reporter's home and its store slug become ~.
    Then each is cut at 4 KB. Node's generated messages and appended diffs are not kept, and secrets test files stay
    withheld. Commits efe74846e..167f5a418, review medium, three rounds.
  - (b): supervisor.test.mjs:100 asserts that each call answered a path. Its suspected cause, a kernel exit, is spike
    #634.
  - Test helpers that list processes throw code-only errors.
  - Main 4edf7b623 (#632) is merged in 8b57a20b8. The privacy scan of docs/evidence, docs/doperpowers/research and
    test/native-goldens reads 0 on every rule. recorded-hashes finds 0 stale against both 7284da191 and the merge base
    027482109.
  - #560 is 6aa455aff and d39a67fb3, review high, two rounds:
    - every venue read goes through boundVenue/deviceRecord, which checks github-hosted, the runner record's problems,
      and the VM's platform UUID and boot time;
    - the scratch TextEdit command (textedit up) checks that binding before it touches the GUI.
- [x] The max whole-branch review's fix stage (2026-11-30, rulings 1335 to 1364), b042bf147..2906d8d86:
  - The impact check on C's and D's records came first. No verdict changed. C 1288's stop capture had a hosted
    hostname, now scrubbed with a digest row (1be07cd86).
  - Fix waves, each merged --no-ff:
    - verdict P1s and two verdict P2s (416209f0c);
    - product, engine 0.3.5 (6d2e0e834);
    - privacy (3033a8a89);
    - fences (bc3ea4e3e);
    - the live cell chrome/intervention.firesPaste, engine 0.3.6 (39bf787c1);
    - #560's binding of four more writes (ec246612e, 80a00bf34).
  - The other twelve verdict P2s and sweep#4/5#5 are logged in tech-debt-tracker.md.
  - HIGH re-review:
    - round 1 (11 findings): fixed in 382d60e02 and a85518286, engine 0.3.7;
    - the probe gate corrected to key-or-front (69bad5594);
    - round 2 (3 P1s, 3 verdict P2s): fixed in 5e3d3b5b0, and 4 P2s logged;
    - round 3, on that fix range alone under 1350's asymmetric bar (4 safety P1s), plus 1353's after-key
      precedence: b3c5f027c (gate GREEN 46429859747).
  - The closing checks:
    - r4 (b323dcb06): 1355/1357 proven failures at the verdict layer.
    - r5 (b0097072f): firesPaste observation-only (1358), plus four general-layer fixes.
    - r6 (56d88968b): five more safety fixes (1362). Item 2 was dropped by 1364.
  - Every remaining P2 is logged in tech-debt-tracker.md.
  - C's records:
    - r4: 0 verdict diffs.
    - r5: 54 entries, all from firesPaste leaving judging (1361).
    - r6: 0 judge diffs, plus 33 summary lines marking pre-0.3.7 rows qualified by post time.
    - D is unaffected (no matrix judge).
  - The C proof runs on H with engine 0.3.7. Its filter is the three judged textedit intervention rows; firesPaste is
    an observation outside it (1362).
- [ ] A and B again on the frozen head; E on the flip commit and the one before; F once T12 is built; the flip shown
  live. Then #560, before the owner's sitting (O1 to O6).

## Surprises & Discoveries

- 2026-11-23, T9: ruling 1118 assumes the approved bundle stays in place beside a pending build, but `buildEngine` on
  main, and M4's re-cut `installMacosEngine`, still replace the approved bundle. Until M4's T1 changes the layout, a
  session after `cua install` meets `engine_not_installed`, not `engine_outdated`; T9's "pending newer, no fallback"
  row is proven by unit test only.
- 2026-11-23, T9, merging with M4's re-cut (trial merge-tree against fda61df9a): `doctor-engine.mjs` conflicts once in
  `notInUseRow` (M4's `pendingBeside` against T9's `buildWords`; keep T9's, which also carries the source check and
  the minimum), and `installedRow` and `vendorRow` merge clean but would show the pending build twice (drop M4's
  clause). The design spec's Decision Log end conflicts too, both branches appending there.
- 2026-11-23, T8c, merging with M4's re-cut (trial merge-tree): `withMeta` in `Input.swift` conflicts (take M4's
  body, which keeps the `permission` marker, end it with `return error.interrupted(adding: meta.reachedEffects)`, keep
  T8c's `reachedEffects` extension), and `PER_CALL` in `service.mjs` (keep both `cua/permission` and
  `cua/interruption`).
- 2026-11-23, T9: `test/serve-lazy.test.mjs` "the record is the runtime's raw answers…" fails on the untouched base as
  well; not this wave's.
- 2026-11-23, T10b′ part 2: H0's readings cannot identify replayd's capture alert (no title, text or size were
  recorded), so the hosted hold is a bound (at most two UserNotificationCenter windows) and not an identification;
  the pilot records each such window's title presence and size so a later wave can narrow it.
- 2026-11-23, the main merge: M5's pending reader dropped a pending-slot bundle whose build equals approved.json's,
  which M4's re-signing under another identity produces; once M4's own pending clause was dropped in the merge, doctor
  lost that pending build (fixed, 311d308c2: the dedicated slot is authoritative, the hash exclusion is the legacy
  layout's only).
- 2026-11-23, the flip: a plain `cua install` builds cua's engine there (M4's install builds whatever the setting
  selects, and the flip selects cua's), so "no approved cua engine" is every Mac's first-run state between the flip's
  install and the first approve (ruling 1148). `scripts/accept/maws-features.mjs`'s literalVendor step assumed the
  default meant the vendor's host and breaks after the flip on a Mac with an approved engine (fixed under 1149: it
  pins the vendor engine and checks its attestation).
- 2026-11-28, the full split C on 0.3.3 (46165236186), as measured (ruling 1278):
  - On image macos27 20261123.0387.2, the first Korean composition in a fresh Chromium field failed on both engines,
    whichever lane ran first. Every failed sample of chrome and electron korean/pressKey.rk read `ㄱ` (sha256
    `fcae0b0f…`): the k's ㅏ never joined.
    - Vendor first in runs 1 and 3: the vendor failed both cells in both runs.
    - cua first in run 2: cua failed both cells.
    - 6 of 6 first-lane samples on the two web fields failed, and 0 of 6 second-lane samples. TextEdit's pressKey.rk
      passed all 6.
    - C's base, on image 20261104, had one vendor first-lane failure (electron, run 1).
    - Both lanes share the Chrome for Testing and Electron fixture processes. press_key's path was unchanged since the
      proof build.
  - cua's two slow typeText.replace samples (chrome 407.7 ms, textedit 376.8 ms) both fell in run 2, the cua-first run.
    They made chrome's p95 miss.
  - concurrent.sheet@electron was invalid on all 6 samples: R3's positive control, posted at the run's end, went to the
    quit pid that electron/background/launch@finder left. The proof run had no launch row.
- 2026-11-28, the first-lane effect as the warm-up recorded it (rulings 1278, 1281; 46183449035):
  - In every run, the first lane's warm-up composition, in both Chrome for Testing and the Electron fixture, composed
    `partial` (ㄱ only): 6 of 6 first-lane compositions, and 0 of 6 second-lane ones. This held whichever engine ran
    first.
  - The judged pressKey.rk after the warm-up read 가 on both engines in every sample.
  - On this image, the first Korean composition in a fresh Chromium process loses its second key. That is the venue's
    behaviour, not either engine's, and the warm-up absorbs it.
- 2026-11-30, D's attempt 2 (46329433396), onboarding: the engine's first untrusted call in stage none asks for
  Accessibility with the system prompt (requireAccessibility). On the hosted runner the prompt came up as a layer-0
  window, owned by the pid one after the engine's (41459, then 41460; in attempt 1, 19784 and 19785, one stage later).
  It stayed up through every later relaunch and held the key, so no later cell was sent. U7 found the opposite on the
  mini: for the engine launched with -g, universalAccessAuthWarn denied the request within about 40 ms and showed no
  window. Attempt 3 (46351431401) read the owner's bundle id as com.apple.accessibility.universalAccessAuthWarn.

## Decision Log

- 2026-11-30, ruling 1364: 1355's precedence applies to exception, invalidation and finalization paths; the cell
  judge's equal and unpaired readings are 1144's comparative design. Reason: as ruled in 1362, item 2 would have
  restated 12 tests encoding 1144 and turned a shared vendor failure (electron/frontmost/click.point) into a cua FAIL.
  The r5 narrow check's finding on it is dismissed: it contradicts design intent and opens no false-PASS path.
- 2026-11-30, rulings 1362 and 1363: four more safety fixes, then C's concurrent margins.
  - The fixes:
    - a proof made only of observation cells is refused, and coverage counts judged cells only;
    - observations are identified by cell id, and the marker on any other row is malformed;
    - the probe checks the window title the harness read when it selected the window;
    - concurrent overlap is qualified by the probe's key-down interval, with pre-0.3.7 records kept on the postedAt
      rule and marked in the judge's output.
  - The C proof's filter is the three judged textedit rows (intervention.fires, preAction, saveSheet); firesPaste is
    an observation outside it.
  - C's concurrent PASS (46204340204) stands under 1363. The smallest margin from postedAt to the action's end is
    283 ms, against a bar of 190 ms (10 × the record's worst witnessed delay of 19 ms). The numbers are in that
    record's README.

- 2026-11-30, ruling 1358: chrome/intervention.firesPaste is observation-only. The 1355 stop was triggered by the
  alertCheck path, which could drop a proven late key. Three review rounds each found a new false-PASS path in the
  cell's own judging, so a live PASS from it would prove less than the Swift test.
  - The Swift test (PasteActivationTests.testAPersonsEventDuringTheReadsBeforeCommandVStopsThePaste) is 5#1's proof.
    The live row observes stop and no-post (posts, the probe's send, the order, lateKeys). It is never judged, and it
    moves no verdict in either direction.
  - The row stays in the plan and in the C proof's filter.
  - The last wave also fixed four general-layer gaps:
    - the save-sheet check aggregates eligible runs' proven failures before another run's NO VERDICT;
    - the held-row handler records the row before its extra reading;
    - a proven failure stands over an equal vendor comparison;
    - late keys are read before declarations.
  - The probe identifies its window by pid, frame and title, not CGWindowID; the gap is logged.
  - The closing check on this wave fixes only a safety-direction P1; every P2 is logged.

- 2026-11-30, ruling 1357: what counts as a proven failure under 1355. Either of these:
  - a row with non-empty lateKeys, always;
  - a row that is ok:false, is not a speed or finding row, has no sampleCause, and has no invalid reason other than
    failedBeforeInvalid (the watcher's end or R3's witness invalidating a row already judged not ok).
  This is narrower than the literal reading ("any judged ok:false with no invalid") for three reasons:
  - 1141: a failure under an alert or with missing readings is NO VERDICT;
  - 1169: a split-frame run never fails the matrix;
  - a skipped act (a failed activation) is ok:false by design, and the act never ran.
- 2026-11-30, ruling 1355: proven failures at the verdict layer, after the closing check on round 3 found 1353's
  invariant breaking on the exception path and downstream of the row.
  - For every cell, a row with a proven failure is never dropped as invalid and never made NO VERDICT. Precedence is
    FAIL over NO VERDICT over invalid/dropped, applied once at the outermost step, after watcher finalization. It is
    enforced in cell-result's verdictOf and validateCellResult, in cell-verdict's judgeCell, in the save-sheet check,
    and in summary's read of each record. The judge promotes cua samples only, and only to worse.
  - firesPaste's instance is lateKeys. It is computed right after the act and written before any rethrow. One
    orderable late post proves it; only "no late key" needs the whole record.
  - The key-down check also requires the named window.
  - Impact: C's seven records judge identically (0 diffs in 147 results and 31,060 rows). D has no matrix judge. Two
    incomplete m2b hold-3 research results move from NO VERDICT to fail; hold 3's judge output is unchanged.
  - The stop: if the closing check finds another safety-direction P1 inside firesPaste's own judging, firesPaste
    becomes observation-only. The Swift test stays 5#1's proof, and the live row records the stop and no-post with
    no judged PASS.

- 2026-11-30, ruling 1344, on the HIGH re-review's first round (at 48f12c7fa, 11 findings):
  - firesPaste's validity is placed by the request: the cell's own callAt..endAt. The engine's actionInterval ends at
    the last posted key, so in the very case the cell proves (the Return withheld), the probe lands after it. At least
    one paste key must go before the probe.
  - The paste's keys are ordered against the probe by intervals, superseding 1342's per-post `at` and the probe's
    postedAt for ordering. Engine 0.3.7 records each group's `at`/`doneAt` and the probe's `sentAt`/`sentDoneAt`
    around its first event. A key counts as before or after only when the gap between the intervals exceeds 1 ms;
    otherwise it is NO VERDICT. A 0.3.6 record is NO VERDICT, so the C proof runs on 0.3.7 or later.
  - Before each post the keystroke probe now checks who holds the keyboard. It refuses (NO VERDICT, with the reason)
    when the window list, the focused window or the frontmost application is unread, and on any disagreement: it
    posts only when the frontmost application is the named window's and Accessibility names that application and the
    named window as focused (a prompt that is either is named as one). A prompt merely on screen, neither key nor front (C's two held UserNotificationCenter alerts), is
    no refusal (ruling 1347). Before, it checked only the first layer-0 window. C's probe rows stand (its record says why).
  - Also fixed:
    - the alert guard keeps an Open panel with unread bounds as an unread target;
    - the split judge refuses a PASS step backed only by an incomplete record;
    - tap diagnostics resolve helpers as Node does and withhold on an unreadable one;
    - stop capture's code fields pass the privacy gate;
    - doctor advises removing a pending slot only for a bundle signed by the configured identity.
  - Logged: the remote-device tests' generated credentials. Round 2 is the last wave: a P1 reopens it, a P2 that could
    flip a verdict is fixed, and every other finding is logged.

- 2026-11-30, ruling 1342, the fix stage's closing items:
  - #560's binding is extended on purpose to four writes that #560's design had left on the hosted marker alone:
    key-route-device's writes, witness-tap's, onboarding's TCC writes, and endTextEdits outside `textedit down`. Each
    is bound to the VM the device's record names (boundVenue/deviceRecord), and each keeps its own env check. The reason
    is the sitting O1 runs on the owner's own Mac, where the hosted marker alone would not keep a write off the wrong
    machine. #560 had ruled a RUNNER_ENVIRONMENT check at every write, with the binding for venue reads only.
  - The matrix device's alert-bounds read uses the raw window list, as the guard device's does (scalpel-2#4): an
    alert whose bounds do not decode reaches the guard unread, never dropped.
  - judge-fixes.json's firesPaste entry is approved: a new cell with no base rows, so no judged row changed.
    rejudge-base's "cells that do not qualify" moves from 1/417 to 2/418.
  - Engine 0.3.6's `posts` record is accepted. A ⌘V or Return stamped in the probe's own millisecond reads NO VERDICT,
    because whole-millisecond stamps cannot order it against the keystroke.
- 2026-11-30, ruling 1341, the live cell for scalpel-5#1: chrome/intervention.firesPaste runs in C's harness, in a
  filtered proof of C on H with C's other intervention rows. It passes when all of these hold:
  - userIntervened in flight;
  - the next action is refused with the field's hash unchanged;
  - get_app_state clears the refusal and the action then lands;
  - no ⌘V or Return is posted after the probe's postedAt, by cua/paste's per-post times. A sample without them is NO
    VERDICT.
  The live cell proves the route stops and posts nothing after a keystroke. Only the Swift test
  PasteActivationTests.testAPersonsEventDuringTheReadsBeforeCommandVStopsThePaste proves the window between the check
  and the ⌘V. 5#4 is accepted on its unit test alone.
- 2026-11-30, ruling 1335, on the max whole-branch review's 41 findings: the impact on C's and D's records was checked
  first, and none changed a verdict. C 1288's stop capture had a hosted hostname; it was scrubbed with a digest row. Of
  the findings:
  - Fixed: product (7), privacy (5), fences (9), and the verdict-integrity P1s (4).
  - Fixed, among the verdict P2s: the two that could move a real record's verdict (3#2, 4#12).
  - Logged in tech-debt-tracker.md: the other twelve verdict P2s, plus sweep#4 and 5#5 as ship-with.
  Then a HIGH re-review of the fix range. D does not rerun for the product fixes.

- 2026-11-30, ruling 1324: the prompt's bundle id is corrected to com.apple.accessibility.universalAccessAuthWarn as
  a fact, and 1316's other conditions stay strict. Sitting C's records were checked read-only for that process: no
  window, focus reading or permissionsPending appears in any of them, so no verdict changes. C's record notes it
  (5935f41ea).
- 2026-11-30, ruling 1316, after D's attempt 2 (46329433396):
  - (1) Each skip accept-native declares names the exact reason it cannot run on the host, gated by a condition that
    holds there (the platform, a missing tool), never a blanket one. A skip that could run on macOS is fixed to run.
    The two skips with no reason and the TODO are settled. The review looks for coverage lost by declaring.
  - (2) D runs textedit-up after warm-up-scratch and before front-finder and accept-native. The fixture then finds
    TextEdit running and leaves it, and textedit-down ends it by identity. The quit-by-identity path loses its live
    proof: under #196 it could not pass on any machine, because TextEdit always holds off-screen layer-0 windows of its
    own. Main registered that as its own ticket (relates #196).
  - (3) T3b: a key window held only by a system-prompt app, matched by bundle id (com.apple.universalAccessAuthWarn;
    id corrected to com.apple.accessibility.universalAccessAuthWarn, 1324), does not block a cell when all of these
    hold:
    - TextEdit is frontmost.
    - The prompt's window does not overlap TextEdit's under the alert-guard rule (1154/1160/1164).
    - The cell types nothing.
    - The record shows the prompt's bundle id and frame, and that it was left untouched.
    A cell that types keeps the strict front-and-key rule. Nothing answers, dismisses or moves the prompt (1141), and
    universalAccessAuthWarn joins the system-prompt apps the screen reading knows.

- 2026-11-23, T9: `engineVersion` 0.1.0 → 0.2.0 and the macOS service's `MIN_ENGINE_VERSION` is 0.2.0
  (`src/services/engine/client.mjs`). Every build before T9 reports 0.1.0, so every approved engine on an owner's Mac
  falls below the minimum until O1 rebuilds and approves. Enforced at selection (`nativeEngineFor`), not at the
  client's connect: the client's ping already holds the running engine to the bundle the selection checked. An
  unreadable version counts as below; a `+metadata` suffix is ignored. "A pending build exists" means `pending.json`
  names a build other than `approved.json`'s (`newerPendingBuild`, `src/runtime/engine.mjs`), whatever bundle layout
  M4 settles.
- 2026-11-23, T9's review (b709b776a): the client checks the bundle's version again at every connect, before any ping
  or launch, and refuses an older one ("cua engine too old … nothing was launched"), so a bundle swapped after
  selection is not driven. Every macOS doctor row names the approved build against this plugin's engine source and any
  pending build; a stale approved build warns where cua's engine is in use, and the vendor row states the builds and
  stays `skip` (no session uses that engine). `src/runtime/engine-minimum.mjs` (`pendingEngine`, `pendingMeetsMinimum`,
  `outdatedRemedy`) reads M4's `pending/cua Engine.app` slot first, then the bundle pending.json names; the
  approve-only remedy appears only when the pending bundle meets the minimum. The gate lists paths with
  `--no-renames -z`, so a file moved out of `native/engine/` counts; `Tests/` stays exempt (the version names shipped
  builds, and `Tests/` is outside the build hash). `nativeEngineFor` and `createEngineClient` take a `minimumVersion`
  seam for the below-minimum tests. The fixture engine's version is `${MIN}+fixture`, since `0.0.0-fixture` does not
  parse and would be refused at any minimum.
- 2026-11-23, T9: the remedy names `cua install --engine` (the form that builds whatever is selected, and M4's re-cut
  sentence word for word) where ruling 1118 wrote `cua install`; with a newer pending build, `cua engine approve` alone.
- 2026-11-23, T9: the version-move check is `scripts/engine-version-check.mjs`, run by a new ci-kit gate
  `engine-version` (hosted Ubuntu, filtered to `native/engine/**`); it diffs `CI_KIT_BASE..CI_KIT_HEAD` over the files
  the build hash covers (`native/engine/` minus `Tests/` and build products) and fails unless the version rose. Its
  granularity is the pull request: one move covers every engine change a branch carries, so T8's engine changes on this
  branch ride on 0.2.0 and the build hash tells intermediate builds apart.
- 2026-11-23, ruling 1126 (T9 split): `MIN_ENGINE_VERSION` stays where today's approved builds (0.1.0) meet it; the
  enforcement, the remedy text and the `engine-version` gate stay. The raise to 0.2.0 moves into T11's flip commit,
  which merges only after O1. `engineVersion` still moves to 0.2.0 on this branch, so an M5 pull request before the
  flip moves `engineVersion` only. Supersedes T9's "MIN_ENGINE_VERSION is 0.2.0" above. Landed as a fix on T9 with a
  test that an approved 0.1.0 selects while the minimum is 0.1.0, the below-minimum rows exercised with a fixture
  minimum.
- 2026-11-23, T8a (#186): a keyed unit counts as entered once its key down is posted, the event the app inserts text
  on; the source check still runs before every event, so `inputSourceChanged`'s count is the field's committed prefix.
  The spec's Text paragraph (S L158) needs to say where a character now counts as entered.
- 2026-11-23, T8a (#190): the expected file was wrong, not cua's sentence. In Chrome both engines answer "Could not
  find the requested text to select in the element" (hold 3, both engines, both runs), since Chromium reports the
  checkbox's selection range as settable (the vendor's order of checks, F §16.2). Only the Chrome row changed.
- 2026-11-23, T8a (#420): in Chromium and Electron apps only, a non-secret text holding a character above U+FFFF takes
  the paste route (pasteboard saved and restored around it), whether or not the field would have dropped it: the
  engine cannot tell before typing. Safari, AppKit and Firefox keep typing it. Secret text is never pasted, so it is
  still typed and the read-back reports the dropped character; how secret text should behave is with the design
  session. The spec's Text paragraph (S L158: a character the layout cannot type goes as a Unicode key event) needs
  the Chromium exception.
- 2026-11-23, H0's result (#175's findings comment; kit README on `origin/probe/117-h0` 56c08949): all four witnesses
  pass, so T10, T10b and T3b are released, everything runs hosted and O8 is off. Order on a runner: system-database
  TCC rows for both bundle ids (the user database is ignored), relaunch, then the cells. Unattended approve needs two
  passes; the harness does both and the report says so. The `xcode-27` image is macOS 27.0.1 and serves the matrix's
  macOS 27 witness where a kit can select it; until #504 lands the engine is built on `macos-latest` and copied.
- 2026-11-23, ruling 1136 (the owner's yes): on GitHub-hosted runners only, kits may pre-record replayd's capture
  approval, or dismiss its alert, through the same single guarded writer as O0 (H0's kit function; reused, never a
  second writer); pre-recording before the first capture is preferred.
- 2026-11-23, H0 (ii) (run 45156038821, main b1b15484, kit `probe/117-h0` de0fac2e, README 51f79628): replayd's
  capture alert never closes by itself (10 min up on both copies; the vendor's helper stacks a second alert window);
  UserNotificationCenter is the front and key app in every sample; a second capture by the same copy raises no new
  alert; activation under an alert is unreliable. So the alert-frontmost rule below is load-bearing, and a hosted
  judged pilot gives verdicts only once (i)'s pre-record exists. (i) is on hold for the owner's direct authorization:
  nothing in this wave builds or depends on pre-record code (ruling 1136's writer is not reused yet). The guard
  pattern for later is `probe/117-h0` f28ce0db (tccWrite guarded before any store access, an injectable STORE, a spy
  test).
- 2026-11-23, ruling 1141 (spec Decision Log on `docs/117-progress` b3588b5a): pre-recording replayd's approval does
  not prevent the alert (run 45163139714: replayd read the entries and alerted anyway), so no kit writes replayd's
  store and H0's replayd code (`probe/117-h0`, `scripts/probe-117-h0/`) is not reused. The hosted condition is "alert
  up, scene activated first", under the alert-frontmost rule unchanged: front and key are sampled around each judged
  cell, a cell with the alert frontmost is NO VERDICT, and NO VERDICT never counts as a pass. The activate step checks
  that it took front and key before the cell runs; if not, NO VERDICT, not FAIL. T10's hosted qualification reports
  each cell's NO VERDICT count beside its verdicts; a cell with too few verdicts does not qualify, and the numbers go
  to the design session for the owner. In that run, keystroke ×2, Finder and TextEdit activation and the probe modes
  passed with the alert up.
- 2026-11-23, new judge rule (the design session): the judge checks that no alert was frontmost during any judged
  cell; a cell with an alert frontmost is NO VERDICT, never a pass. It belongs to T10's oracle, with a test.
- 2026-11-23, scope change (the design session, ruling 1117 releasing on H0's pass): this wave also takes T10 (with
  the alert-frontmost NO VERDICT rule and its test in the oracle, H0's row order and the two-pass approve), T3b (the
  hosted staged-onboarding driver, a relaunch at every stage per H0 step 10) and T8e after T10. Order: T8b to T8d,
  T10, T3b, T8e, T11 (the flip an unmerged commit). T10b stays parked until O11 triggers.
- 2026-11-23, M4's dependencies (the design session): T10 consumes M4's T4 and T5 and T3b consumes T2 and T3, all on
  `feat/117-m4-recut`. T10's judge and oracle work builds now with unit tests; T10's hosted pilot and T3b run after M4
  (#505) merges to main and origin/main is merged into `feat/117-m5` (a merge, no rebase). The moving M4 branch is not
  merged directly. T8e and T11 may come before T3b.
- 2026-11-23, T8d (a6ef751ea..643a4dd33, #216): not reproduced from the code. One approval memory per MCP connection
  (`src/mcp/approval-memory.mjs`), keyed by the resolved app: a decline for one app never touches another's entry; an
  approval survives end_task, new tasks, js_reset, the idle stop and a worker replacement; a new connection asks
  again. An approved app is refused again only by a new connection whose client answers no, an accept never
  remembered, or the client's own later decline (in Claude Code 2.1.330 a hook's blocking error comes back as a
  decline, aborts and limits as cancel, so a decline need not be a person's). The refusal keeps the vendor's sentence
  and adds where its answer came from (client declined / declined earlier on this connection / client cancelled), on
  cua's engine, macOS and Linux alike (`notApproved`, `policy.mjs`); never that a person declined, never a way around.
  The design session: an accept carrying its own `_meta` without `persist` stays unremembered (MAWS's shim,
  `cua-shim.mjs:11`, adds `_meta.persist` to every accepted app approval, so remembering more would widen consent for
  no known client); 216.md names it as a client contract. The hosted witness is `scripts/approval-cycles.mjs`, twenty
  cycles, run in T10's pilot; Claude Code's own answering and a reconnect are O10's.
- 2026-11-23, ruling 1144 (shared Unicode failures), for rows judged by an absolute expected string only: (1) per
  paired sample (1116), a cua sample is `equal` only against its own paired vendor sample with the same failure and
  the same read-back; the vendor passing any sample of the row while its cua pair fails makes the row FAIL. (2) The
  same failure includes the answer: vendor ok with wrong text and cua ok with the same wrong text is equal, flagged a
  shared false ok; cua refused or unconfirmed where the vendor gave a false ok is better, under the existing departure
  kind; cua false ok where the vendor refused is FAIL. (3) Every shared-limit row needs a ticket, one per distinct
  cause (a shared false ok P2 or higher, a shared honest refusal P3), which the design session registers; the judge's
  report lists them under "shared limits (vendor has them too)", apart from departures, each naming its cause. (4)
  Holds 3, 2a and 2b keep FAIL under their own rules; hold 3's `chrome/korean/typeText.lines` moves to shared limits
  only on paired evidence, never by declaration. An unpaired sample has no verdict; NO VERDICT never counts toward a
  pass. Built into the judge as T10a's fix.
- 2026-11-23, T10a (527c85376; detail in `docs/evidence/2026-11-23-own-native-engine/judge.md`): one declaration
  mechanism, `scripts/native-matrix/expected/departures.json` (the Unicode expected file, its reader and the run's
  `applyDeclarations` removed); an entry `{section, id, vendor: {answer: 'ok'}, cua: {answer: 'refused'|'unconfirmed',
  sentence}, decision}` covers a sample only with the vendor's same-run sample passing and cua's act throwing the
  declared sentence with the state unchanged (refused) or unchanged or the intended effect (unconfirmed) and the oracle
  held on both sides; any other kind blocks. Departures do not turn PASS into OWNER; they are counted and listed under
  "What changes for a user". Ruling 1116 per sample: an unpaired cua sample has no verdict. The front/key field
  contract is `scripts/native-matrix/front-key.mjs` (`frontKey` per judged row, `meta.hosted`, `meta.desktopMode`); NO
  VERDICT causes in order: unread, activation, alert, invalid, unmeasured, unpaired; "alert" is an app outside the
  cell's own apps front or key. A cell qualifies with at least three runs per side in which every sample has a
  verdict. A device mode other than shared is missing proof. Hold 3, 2a and 2b still judge FAIL; none of hold 3's 355
  cells qualifies. Open with the design session: a Unicode row both engines fail the same way (recommended `equal`
  with the same read-back, listed as a shared limit); until ruled, the absolute expected string stands. The pilot
  reports, per cell, how many runs have every sample with a verdict and how many verdict samples each run got, for the
  design session's decision on a looser qualification rule.
- 2026-11-23, T8d's review rounds: the connection owns an answer's provenance on cua's own host only (detected by
  `CUA_REPL_TRUSTED_SERVICES` in the worker env); the vendor host's replies stay byte for byte, and there a marked
  answer's provenance is unavailable (neutral clause "the approval request was declined"). `cua/approval` is per call.
  The witness's judge needs positive evidence (a completed bind, or a stamp showing accept), takes freshness from the
  ask history, requires the complete stamp, fails any second ask per app per connection, and makes blocked or
  unexecuted steps NO VERDICT.
- 2026-11-23, the flip's placement (the design session): the flip commit (MIN to 0.2.0 and `darwin: 'cua'`) merges
  only after O1 and after M4 (PR #513, which carries engineVersion 0.2.0) is on main, and must stay last on top of
  M5's work so the rest can merge without it if O1 is late. So T11a (the mode) lands on `feat/117-m5` and T11b (the
  flip) on a branch `feat/117-m5-flip` stacked on it, which follows `feat/117-m5` by merges (never a rebase) as later
  tasks land. The design session approved it and cleared pushing `feat/117-m5-flip` (merges only, no force, no
  rebase, no PR, no CI: its pushes carry `[skip ci]` until the design session opens the flip's pull request).
- 2026-11-23, T10a's review rounds (28122c80b, 8f4a72eb8, d7d7ff628): pairs are eligible only within one hold,
  commit, approved build, device and OS (hold, commit and build strings; the OS a `{name, version, build}` record
  compared field by field, validated in the result reader too); a cell qualifies only on three complete run pairs
  (both sides holding the same planned samples, every one with a verdict), partial runs shown as labelled
  diagnostics; speed and finding come from the same eligible observations on both sides; per-method timings are in
  the manifest. A departure needs `cua.errorName` of the declared kind (`answers.mjs`) and a sentence with at least
  ten literal characters in a row. Ruling 1144 applies to fixed-string rows only (pressKey included; the mid-switch
  row judged on its own prefix); frontmost rows are equal only with the same answer and every recorded effect field
  equal, and a frontmost refusal where the vendor answered ok needs an R3 entry. A proven cua user-value change fails
  first; a refusal is better than a false ok only on an actual vendor text mismatch. Shared limits are grouped per
  observation by cause and priority. `ACCEPTANCE_ROWS` names Acceptance 4's two TextEdit rows. Deferred to T10b′: the
  judge trusts `ok: true` before `userKept` (`cell-verdict.mjs` ~L114), which today's producer cannot contradict; the
  harness must not write contradictory rows. Until T10b′ records the engine's own error name and the
  unchanged/effect readings, no departure and no conservative-better case can be shown.
- 2026-11-23, T11 (detail in `docs/evidence/2026-11-23-own-native-engine/flip.md`): the default-selection mode is
  the dispatch-only ci-kit gate `default-selection` (`scripts/accept/macos-selection.mjs`,
  `macos-default-selection.mjs`) over four scratch homes (default, none, node, outdated at 0.1.0); a default home
  passes only on cua's engine and cua's host, a fallback home only when the engine and `repl.host` rows warn naming
  the reason and the remedy. Its unit test asserts FAIL against today's default, so `feat/117-m5` never goes red if
  the flip never merges; the flip turns it to PASS. Sitting E: `ci-gate 61743b1da --gates default-selection` (RED) and
  the same on the flip (GREEN). The hosted+ witness is a separate dispatch-only job
  (`scripts/accept/macos-default-selection-hosted.sh`) that builds the run's own ad hoc bundle in a disposable runner
  home and refuses until `CUA_HOSTED_APPROVE` is supplied (T10b′'s hosted approval, after M4); `--approved-home`
  refuses off a GitHub-hosted runner or outside a disposable home; the approved lane judges doctor's inspection facts
  (approved and running build equal to the checkout's, the socket's engine the approved bundle, all three grants, a
  clean launch, no route-3 advice) and accepts only the ad hoc signature's warning. The flip sets `darwin: 'cua'`
  and the minimum 0.2.0, pins `CUA_NATIVE_ENGINE=vendor` in sandbox-live's probe-secrets step and m2-mini's `accept`;
  lanes that take the default now take cua's engine; no sandbox-live baseline moves; the README says an unconfigured
  session falls back, an existing opt-in needs an approved 0.2.0 or later build (or the vendor rollback, with the
  host override unset), and a plain install stages a pending build that never approves itself. At integration: M4
  rewrites the same README and onboarding passages, so the flip needs a manual docs pass once M4 is on main; the
  project CLAUDE.md's first line goes stale at the flip (left for the owner).
- 2026-11-23, T10b′ part 1 (6dbb41172..72f9246ea; detail in `docs/evidence/2026-11-23-own-native-engine/harness.md`):
  the matrix records front and key around each judged act and the activate step's own check (re-read up to four
  times 250 ms apart); an activation that does not take front and key skips every planned sample with that check
  (NO VERDICT, cause activation), and generic invalid is kept for setup failures the check does not explain. Speed
  samples read front and key at their own call boundaries. The engine's own error name crosses the REPL boundary as
  `cua/errorName` (`src/services/sky.mjs`, darwin `handleRpc`; per call; a finite name set in
  `src/services/engine/error-names.mjs` kept equal to the Swift sources by test); the vendor host's path is sound by
  construction and the pilot verifies it. Acceptance 3's keystroke witness runs in
  `textedit/background/click.element@finder` on both lanes; both probe gate failures are failed witnesses, not
  invalid. #485's oracle reads window order before and after every background cell, keeps an unread order unread,
  and needs the user's window present to prove the target stayed below; an unread order fails the row. The writer
  refuses contradictory rows. `finder/frontmost/typeText.typeSelect` now records cua's `typeUnconfirmed` and fails
  until a departure is declared for it (T13's disposition). `meta.desktopMode` is the constant `shared`;
  `meta.hosted` comes from the runner's environment.
- 2026-11-28, ruling 1259 (#212, under 1247(d)): what a secret's interrupted entry tells the person, as resolved when
  #601 (origin/fix/587-590-typereadback 0c390389a) merged into feat (3f3792de4).
  - Where #212's interruption account says the secret may have gone in, the guidance is to ask the person, never to
    look. This covers a stop after the value write, and a stop part-way with no step named. `userChanged` gives
    userChangedEntered, or userChangedMayShow for a password field. It never gives getAXState, a screenshot or a
    re-query.
  - Where nothing was entered (a refusal before the first step), getAXState stays.
  - MAY_SHOW is shown only when the secret was entered into a password field.
  - feat's #212 test in test/services-sky.test.mjs had expected the getAXState instruction in every case. It was
    changed to this rule. #601's tests were not edited. The 1247(d) sweep gained two branches that carry an account.
  - No matrix cell, judge or acceptance item reads #212's secret-input wording, so sitting D's judge needs no change.
    The intervention and concurrent cells, and the cursor-sitting probes, match the engine's own userIntervened
    sentence ("The user is still interacting with" / "The user changed"), which this does not change. The acceptance
    scripts check only the error code `secret_input_failed` and that the message leaks nothing.
  - The merged engine is 0.3.1: #601's fix plus feat's M5 engine changes. The proof run 46095539139 tests that combined
    engine, not #601's main tree alone.
- 2026-11-29, ruling 1315 (the owner): all five near-parity rows are accepted for the flip on 46290854952's numbers, under
  #614: textedit getScreenshot, textedit typeText.replace, chrome pressKey.tab, and textedit and electron paste.replace.
  - departures.json's acceptedMisses now holds all five. Each has ticket #614 and ruling 1315, with no hold. Each has
    1308's record and every sitting's history. The paste entries note their first acceptance under 1287. The three
    others are owner-question-1308.json's prepared entries, records unchanged; that file stays as the evidence of what
    was asked.
  - The 1308/1309 spread rule applies from now on, for re-asks only.
  - The record rejudged with this judge reads **PASS**: the five listed as accepted misses with their histories, nothing
    for the owner. Its output is the record's `rejudge-1315/`. With the five accepted, sitting C reads PASS.
  - rejudge-base over the committed layers now also explains `speed textedit/method.typeText.replace`
    (missed-remeasured, now accepted-miss) by the acceptance, and that row joins the base's owner lines that left. The
    judge and rejudge-base tests were updated to match and are green.
- 2026-11-29, ruling 1313: until #624 lands the full rule set in scripts/accept/privacy.mjs, every evidence commit is
  scanned once by hand with the retired scan.sh's rules (homes, emails, tailnet, machine names, IPv4, token prefixes,
  private-key headers) and with privacy.mjs, and the commit message states the result. A hit that looks like a real
  credential goes to the coordinator first, by path and kind, never by value.
- 2026-11-29, ruling 1309: go on sitting D on xcode-27, with these closing criteria, fixed before the data:
  - The verdict is PASS. Every selected accept-native item (1–8, 10–13) passes. verify-cua passes, and verify-vendor
    passes attested. The approval cycles go 20/20, which closes #216. Every onboarding stage reads as T3b specifies.
    Cleanup is confirmed. There is no INCOMPLETE and no PENDING.
  - An alert-guard refusal in the TextEdit fixture is NO VERDICT (1154). It is rerun, never counted as a pass.
  - D's first live run is in effect its pilot. A harness or fixture fault that is not cua's is fixed and rerun with
    `--failed` under 1227, and the report lists each one. A stall is a cua finding by default. A WindowServer hang goes
    to #615.
  - Item 13's risk was checked before the dispatch, and no order change was made. The compat route refuses while any
    SkyComputerUseService it did not start is running, and setup's vendor warm-up (1153) starts one. On the record
    46290854952 that helper did not outlive the setup:
    - in run 2, where cua's lane went first, the lane's service read listed only cua-engine, and its preparation
      cleanup stopped no helper;
    - every vendor lane's helper was the lane's own (9 to 17 s old, started during the run).

    Item 13 also runs well after setup: accept-native runs it after items 1, 3 and 2, and item 1 is a whole npm test.
    If item 13 is refused for a running helper anyway, that is a harness fault, handled under 1227.
  - After D: #560 lands before any harness run on the owner's Mac or the mini. A and B rerun on the frozen head. E runs
    on the flip commit and on the commit before it. Their plans go to the coordinator when the head freezes.
- 2026-11-29, ruling 1308: the re-measure 46290854952 is the record (8437af441). Its five missed speed rows go to the
  owner as near-parity: textedit getScreenshot, textedit typeText.replace, chrome pressKey.tab and the two #614 paste
  rows. Until the owner answers, sitting C reads OWNER, not passed.
  - #614's ratio bound (1278, 1287) is lowered. An accepted-miss entry states what the owner accepted, with the numbers
    of every run that measured the row (`history`, shown and never judged). It carries no ratio gate against an
    earlier n = 30.
  - The re-ask rule. A row is the owner's again only when a later re-measurement shows it worse than the vendor by
    more than the record's observed run-to-run spread, on the median or the p95: `cua_k / vendor_k − 1 > spread_k`.
    - The spread of a measure is the range of its per-run cua/vendor ratio across the record's three runs, each run's
      10 samples a lane. The entry's `record` holds those per-run numbers, and the judge derives the spread from them.
    - A full run's n = 3 miss is not checked, as under 1278, since its n = 3 says nothing against an n = 30. A ratio
      that cannot be formed withholds the acceptance, as before.
  - Why this spread. It is the only one that every one of the five rows has: getScreenshot and pressKey.tab have one
    n = 30 measurement each. It is the record's own noise: in run 3, the TextEdit rows' cua/vendor ratios rose
    (paste 1.756, selectAll 1.697, getScreenshot 1.357; typeText.replace alone fell, to 0.850). The vendor's lane went
    first there, as it did in run 1, where the same rows read low. A spread taken across sittings would mix the full
    runs' n = 3 timings, which are a different context (the full run's paste is about 80 ms, the speed-extra cell's
    about 30 ms).
  - Ruling 1309 keeps this spread, loose as it is: on this record it re-asks textedit paste only above about 2× the
    vendor. A tighter gate needs more runs per record, not a new formula. The owner's acceptance and the per-run history
    are the real record.
  - The figures, as median spread / p95 spread, with the margin each allows in parentheses:
    - textedit paste.replace: 1.057 / 0.661 (2.057 / 1.661). The record's pooled ratios are 1.101 / 1.139.
    - electron paste.replace: 0.194 / 0.592 (1.194 / 1.592); pooled 0.949 / 0.721.
    - Prepared, not accepted:
      - textedit getScreenshot: 0.697 / 0.537;
      - textedit typeText.replace: 0.148 / 0.385;
      - chrome pressKey.tab: 1.065 / 1.500.
  - The two #614 entries carry the rule, and ruling 1309 holds both out of the accepted set until the owner answers
    1308's question (`held: {ruling: "1309", why}`): a held entry applies to nothing, so on this record all five rows
    stay OWNER. Without the hold, the record's own paste rows would read accepted. The entries for the other three rows
    are prepared in the record's directory (`owner-question-1308.json`, which the judge never reads),
    with `ticket` and `ruling` left for the owner's answer.
- 2026-11-29, ruling 1303: go on 1292's re-measure once ci-gate on 8fc17980b is green. The judging rules, fixed before
  the data:
  - The 8 speed rows are judged on their n = 30 samples alone. The two paste rows are judged against #614's bound;
    textedit and chrome `typeText.replace` and the four new rows are judged against the ordinary bar. A row that
    misses goes to the owner with its numbers, the probe readings beside it.
  - The 7 cells (4 openPanel, 3 midSwitch) are judged pairwise on the 3 runs. midSwitch fails on any count after a key
    down (1300). openPanel needs a verdict on both engines; another NO VERDICT is reported as such.
  - #612 closes on this run if its speed-extra cua lanes run clean (1289). A stall is a cua finding by default, unless
    the capture says otherwise; a WindowServer hang goes to #615.
  - If the pristine put-back fails on its first live run, that is a FixtureChanged stop, rerun `--failed` under 1227,
    and not a judged row.
- 2026-11-29, the #616 merge (8fc17980b, main 132689873: #617 0.31.1 and #616/#619 0.31.2). The engine is 0.3.4: #616's
  inputSourceChanged stop (no number once a key down has gone out, 0 only before any) plus feat's M5 engine changes.
  The secret wrapper takes #616's "some or all of it may have been entered" wording, feat's #212 account sentences
  included, and keeps #617's engineRecordTrusted. The matrix judges midSwitch with #616's midSwitchAnswer; feat's
  judgeMidSwitch is gone. Feat's #186 every-boundary engine test was rewritten to #616's rule (rulings 1299, 1300).
- 2026-11-29, ruling 1292 (3): the re-measure's plan (filtered, n = 30, with speed_extra). The dispatch waits for the
  engine fix.
  - SPEED_EXTRA (scripts/native-matrix/plan.mjs) gains these timed cases: textedit `pressKey.selectAll` and chrome
    `pressKey.tab`, beside textedit `typeText.replace`. It also gains `ops`, the scene's own speed ops, for textedit
    `getAXState` and `getScreenshot` (`textedit/<op>`). Those are not method timings, so the cell could not time them
    before.
  - The speed-extra cell now times those ops first, as the full run's speed cells come before its cases, with the
    full run's observation cells (speedCells, the screenshot series bracketed by its guards). Each op takes samples 1
    to --samples. The cases follow.
  - SPEED_EXTRA_IDS holds them all, so the judge judges each on its re-measurement alone, under 1280's rule: exactly
    samples 1 to 10 a lane in each of the three runs, n = 30. The workflow's speed_extra description names the
    eight ops.
  - The filter, as given, did not resolve. `speed textedit/method.panel.pressKey.escape` is a frontmost case's own
    timing, and the filter took no speed row ("no judged cell of the matrix outside speed and finding"). A filter may
    now name a frontmost case's timing, by `speed <id>` or by its id alone, which is unique (run.mjs filteredPlan,
    `timings`). The case runs in its unit as ever, and only that timing is recorded. Combine puts it in the full run's
    place. The scenes' speed ops and the finding reads stay measures and are never filtered.
  - The seven cells resolve to the Open panel's frontmost unit, the openPanel@finder pairing and the three fields'
    Unicode units. Their manifest is exactly those seven cells.
  - The re-measure is a proof run (base_run_id empty), because the engine fix it waits for moves cua's engine
    version. A rerun combines only over the same engines (ruling 1230), so a base of 46204340204 would be refused at
    jobs-check. Its seven cells are judged pairwise on its own runs (ruling 1248).
  - Ruling 1248 had a proof run list the speed-extra records without counting them. Now a proof run judges its
    speed-extra ops on their re-measurement alone, as over a base but with none beneath them. The report says so
    (`noBase`), and the controls are reported as before.
  - Ruling 1293 gates this on a judging rule the records carry.
    - Every speed-extra record now carries `meta.speedExtraJudge: "n30"`, which is 1292's re-measure: n = 30 under
      1280's rule.
    - The marker is set in the plan (plan.mjs SPEED_EXTRA_JUDGE, written by run.mjs for the speed-extra plan), not on
      the workflow's input path. It belongs with the timed set it describes. The speed_extra input only says whether the
      cell runs, so plumbing the marker through it would let a dispatch mark records whose set it does not control.
    - A proof run judges the speed-extra ops only of records that carry the marker. Every speed row of those records is
      judged except the controls, whatever the timed set. That holds in every path: a proof timing that is also a
      speed-extra op (a filter naming `textedit/method.typeText.replace`) is judged on its own filtered runs beside
      unmarked extras, and on its re-measurement over them beside marked ones (whole-build review, Important 3).
    - The marker's rule is exactly three runs, so exactly 30 a side: an op any of whose records carries it qualifies
      only on exactly RUNS_PER_SIDE runs re-measured (cell-verdict.mjs judgeRemeasured `exact`, `need.exact`), over a
      base or in a proof run; four marked runs of ten are not qualified, and the owner's line says so. Unmarked records
      keep the rule before it, three or more runs (whole-build review, Important 4: four marked pairs had read `beat`).
    - A historical proof run's unmarked records stay listed and never judged. Re-judged as a proof, 46052931439's jobs
      gain no owner line. #587's proof run 46095539139, re-judged with those unmarked records beside it, prints a report
      head byte-equal to the one its judge printed.
  - The dispatch inputs (m5-sittings.yml, workflow_dispatch on feat/117-m5 at the commit to test, once the engine fix
    is on it):
    - sitting `c`, form `split`, split_runs `1,2,3`, speed_extra `true`, base_run_id empty, jobs_run_id empty, image
      `default`, flipped `false`, decision_commit empty;
    - filter `openPanel/frontmost/pressKey.escape,openPanel/background/getAXState.panel@finder,openPanel/background/click.cancel@finder,textedit/method.panel.pressKey.escape,textedit/midSwitch/typeText.long,chrome/midSwitch/typeText.long,electron/midSwitch/typeText.long`.
- 2026-11-29, ruling 1292 (2): probe readings, recorded and never judged (scripts/native-matrix/probe-readings.mjs).
  Each lane reads TextEdit at row 0 (after the warm-up and its put-back, before the first judged row) and, in the
  speed-extra cell, just before its first TextEdit row. The readings go on the lane's record (`meta.probeReadings`), a
  filtered rerun's are carried by combine (`meta.probeReadingsOfReruns`), and the report lists them per lane, run and
  job ("Probe readings"). A proof run's own readings are its filtered runs', labelled `proof run` with their job and
  attempt, never `full run` (whole-build review, Minor). They come from the harness's own AX helper (panel-ax `readings`, a read with no write, hosted
  only like every helper call; recorded skipped elsewhere), never from the engine under test.
  - The AX tree size: the scene window's element count, breadth first, bounded at 5000 elements and 40 levels
    (`capped` when it stopped at 5000).
  - The undo count is not readable: Accessibility exposes no undo count. Recorded instead is Edit > Undo's item, by
    fixed codes: undo or cantUndo, the action name when it is one of TextEdit's (Typing, Paste, …; other names read
    `other`), and whether it is enabled. It is read as Accessibility reads it without opening the menu. AppKit updates a
    menu item's title and state when it updates the menu, so the item may lag the document.
  - One timed read of the document's AXValue, in ms on the device, with its length.
  - The engine's observer and latch state is not exposed. No `cua-engine --probe` mode (input-source, keystroke,
    focus, text-view, window-frame, watch-activations, cursor) and no engine method reports cua's Enablement
    observers or its typing latch; the latch shows only per call, in a typeText reply's `cua/typeReadback`. No vendor
    method reports either. Recorded as "not exposed" with that reason, and no engine code was added.
- 2026-11-29, ruling 1292 (1): TextEdit's document is put back pristine, not stripped. In 46204340204 cua's TextEdit
  speed rows ran 1.6–2.5× slower than in 46165236186 on the same build and image, and the vendor's getAXState.tree
  slowed too; the one input before row 0 that differs is the warm-up's typing into TextEdit and its put-back.
  - Mechanism: a swap in the same TextEdit process, so TextEdit never has no window (`field-reopen`,
    scripts/native-matrix/matrix-device.mjs reopenUserDocument; scripts/repl-parity/scenes-mac.mjs reopenTextEdit).
    A first draft (ba7c82da0) closed the window and then reopened the file. A process with no window could be
    terminated or show its Open panel, so the controller had it redone, and the copy now opens first.
    1. A pristine copy is written from the fixture's own bytes (textEditDocument, with the record's layout and view)
       under a fresh path with the same file name (`reopened-<n>/` beside the run's file). The same name gives the
       same window title. A fresh path is needed because opening the edited document's own path only brings that
       document forward.
    2. The copy is opened with `open -g -a`, without `-n`, so the running instance takes it. It must be TextEdit's one
       new on-screen window, held 2.5 s (awaitNewWindow).
    3. It is verified at its own frame: the same pid, and its field reads back with the length and digest that
       field-caret kept before the typing.
    4. Only then is the edited window closed. The harness's AX helper (panel-ax `close`) presses its close button,
       which needs exactly one top-level window at the bounds.
    5. The copy is moved to the scene's frame, and the copy, its window and its path, become the scene's record
       (`document`, `window`). The scene's frame is the edited window's at the first swap, kept on the record
       (`frame`), so a second try aims there too, never at a first copy's own frame (whole-build review, Important 1:
       a retry had certified a copy left 100 pt off).
    A new document is a new NSDocument and text view: no undo history, and no layout or attribute runs left by the
    typing or by a strip of it.
  - How the close avoids or answers the save sheet:
    - TextEdit autosaves the run's RTF in place, so closing it saves it without asking, unless "Ask to keep changes
      when closing documents" is on. The scene's launch arguments now pin that setting off for the TextEdit process
      alone (`-NSCloseAlwaysConfirmsChanges NO`, in the argument domain, as the existing
      `-NSRequiresOpenUntitledWindowAtLaunch NO`). Off is macOS's default, which Mountain Lion added as the opt-in to
      Lion's behaviour ([TidBITS](https://tidbits.com/2012/08/07/the-very-model-of-a-modern-mountain-lion-document/)),
      so the argument only pins the default against an image that turns it on. It governs documents that have a file:
      an untitled document with changes still asks on close under it, as Lion's did. The rows that close a new
      document dirty and expect its sheet (concurrent.sheet, #212's Save sheet) are untouched; concurrent.sheet passed
      under the default in 46204340204. That the argument domain overrides this key on a hosted image is unverified
      until a hosted run.
    - A sheet the close raises all the same (say, a failed autosave's) is answered within the same helper call, by
      the sheet's own button titled Don't Save, never Save or any other. The helper polls the closed window for an
      AXSheet child for up to 2 s, or until the window is gone.
    - A sheet without that button is left unanswered, and the swap fails closed `sheet-unanswered`.
    - Whatever the copy's state, the edited document's own file is left as the close leaves it. The scene reads the
      copy's path from then on.
  - Why not the others. Revert to Saved: autosave-in-place makes the typed text the saved version, and the menu and
    its sheet cannot be proven here. Rewriting the file under the open document: TextEdit's external-change handling
    can raise a dialog, and its timing is TextEdit's. Quit and relaunch: a new pid, which the R3 witness taps (started
    before the warm-up), the key guard and both lanes' binds name, and a cold process.
  - What the swap changes, and how each is handled.
    - The pid stays. It is checked before the open, after it and after the close; otherwise `relaunched`.
    - The window number is new. It is recorded in the scene's state once the edited window has closed, so every
      device read (key window, alert bounds, guards) names it, and the controller's record follows.
    - The frame: the copy is moved to the scene's frame by AXPosition, and the window list must then show it there
      (±2 pt). A size that differs, a move that does not take, or a list that shows it elsewhere, is `frame-changed`.
    - The key state and the engines' binding: the lane's engine is bound again (run.mjs bindScene: TextEdit activated,
      then the run's own bind cell under the same `bind:textedit` label). Between the two, the replacement is
      confirmed (warm-up-run.mjs replacementSeen, recorded as the step's `confirmed`): TextEdit the front and key
      application, and the recorded window, the put-back's answer's, on screen, in front, and TextEdit's own focused
      and main window. The activation alone passes on TextEdit's pid. Anything else stops the run
      `window-unconfirmed`, as does a put-back that reads restored but names no window. A bind that fails stops the
      run, as the run's binds do.
  - Fail-closed.
    - A failure before the edited window's close closes the unedited copy again, which raises no prompt, so the edited
      window stays the scene's. Those failures: the copy not its own text (`not-own-text`, `value-unread`,
      `windows-ambiguous`), the close not pressed (`close-failed`), the sheet unanswered (`sheet-unanswered`), or the
      edited window still open after 10 s (`still-open`).
    - A frame not put back leaves the copy the scene's, named by its window in the answer, so the second try swaps it
      in turn.
    - Keys never sent (the key guard held them, the alert guard refused them) typed nothing, so nothing is swapped.
      Once a swap begins, it fails closed: a put-back that does not hold is tried once more, and a second failure
      raises FixtureChanged.
    - FIELD_WHY codes: close-failed, sheet-unanswered, still-open, relaunched, reopen-failed, frame-changed,
      window-unconfirmed.
    - Both lanes run the same steps.
  - The other restores the judged rows depend on are prepares, not put-backs. The web fields' field-empty restores
    their pristine state, since they start empty and an AXValue of "" is that state. The composing groups' field-empty
    of their user windows, TextEdit's document included, is those rows' own prepare. The speed-extra cell's
    setValue.document is an engine case of the full run's sequence, run on both lanes, and stays. The strip
    (`field-strip`, panel-ax `strip`) is removed.
  - Not provable here. Only the hosted run can prove these, and each way they could fail stops the run with its code:
    - that TextEdit opens the copy as a second window of the same process;
    - that the window title is unchanged with two documents of one name open for a moment;
    - that the close raises no sheet.
    If the copy opens exactly on the edited window's frame, the two cannot be told apart by bounds, and the swap
    fails `windows-ambiguous`.
- 2026-11-29, ruling 1290: #612's finding keys on how long the call lasted against the request deadline, not on
  timeoutReached alone. In 46204340204's runs 2 and 3, the cua lane recorded `method
  windowless/background/getAXState.noWindow@finder act` as a slow call: 5.12 s, timeoutReached. That is the
  engine's designed 5 s wait for a window, which the cell expects to end in a refusal. The vendor's identical
  answer carries the error name unknownError. 1284's predicate would have printed both as cua findings and withheld
  the clean line.
  - A call is the finding when it lasted at least 0.9 × the request bound. The bound is DEFAULT_DEADLINE_MS plus its
    grace, 122 s, so the line is 109.8 s.
    - Duration is the engine's own request time (cua/engineMs) or the call's own duration, with or without
      timeoutReached or an engine time. Past 109.8 s the client has all but given up on the engine, which is the
      stall #612 is about. This amends the review round's first cut: there, a call's own duration counted only with
      timeoutReached, and the coordinator corrected it.
    - The one exception is a harness setup step with BIND_MS of its own (120 s): a scene bind (`bind:*`) or the
      lane's first cell (`lane first cell`, which only starts the serve). Its own cell may spend that long on the
      harness's launch and window polling, or on the serve's start, without the engine. So either step is the
      finding only on the engine's word: its request time, or timeoutReached at that duration.
    - The judge also reads meta.callTimes, because the run side lists in meta.slowCalls only the calls the engine
      spoke about. A late answer to a stopped lane always lasts past the lane's limit, so it is always the finding,
      unless it is one of those two setup steps.
  - An expected refusal is not exempt. One that took 110 s counts.
  - The change is on the judging side only: scripts/hosted-sittings/split.mjs atEngineDeadline, with a comment in
    steps.mjs.
  - The judging runs as follows:
    - Job 1 is rerun with `rerun --failed` at ff1920e7d. The whole job runs, both lanes.
    - A hosted judge-only pass at the fix commit (jobs_run_id, ruling 1234) then judges run 1 at attempt 2, and
      runs 2 and 3.
    - Its report differs from the original judge's only by those two flags.
    - The evidence README keeps both reports as printed.
- 2026-11-29, ruling 1289: run job 1's stall in 46204340204 is not attributed to cua. It was on the vendor lane at
  00:55. The harness's front-window helper timed out, the vendor engine's main thread was blocked in
  CA::Render send_message, the put-back steps hit their 120 s bounds, and then ssh was lost. The capture is in
  sitting/vendor/run-1/stop-capture.json.
  - 46183449035's #612 stall shows the same sequence on cua's lane, without a capture. Both are probably one
    window-server hang on the VM, which does not depend on the engine. That is an inference from the shared signature.
  - Job 1 reruns whole, so that run 1 can pass on its own. Attempt 1 is kept, and the #612 line names it.
  - The #612 line states which of #612's sequence the cua lanes ran. In this sitting's shape, with speed-extra off,
    that is speed `textedit/method.paste.replace` followed by `textedit/frontmost/setValue.document`. #612 closes on
    the next speed_extra sitting's clean cua lane.
- 2026-11-29, ruling 1288: the next full sitting C runs as run 46204340204, on ff1920e7d. Its shape: split 1,2,3,
  no filter, no base, speed-extra off. Its pass criteria were set before the data, and it closes sitting C only if
  every one holds:
  - The verdict is PASS, and the only entries that count toward it are the owner-accepted ones under #614.
  - Warm-up (b) runs as it did in (d), and its record is reported.
  - The 1278 (a) section reads "held" in every run. A run that reads "not exercised" leaves (a) unproven, and is not a
    pass.
  - The #612 line is stated clean. A stall anywhere is a cua finding by default (1281), and so is a call answered only
    near its 122 s deadline (1284). Its capture goes to the coordinator at once.
  - A row that passed at n=30 but misses at n=3 gets a filtered n=30 re-measure on this build, not a declaration.
  - Before the dispatch, the harness was changed (5129cf3e8, then the review's fixes 82c39f775 and ff1920e7d) so
    that a lane counts as exercised for (a) only on execution evidence: `row.sceneDown` on the launch row, and a sheet
    sample actually taken. The #612 line is stated only on admitted, complete records of every scheduled lane, and it
    says "no recorded #612 finding", because a cell records only its last engine request's time (tech-debt-tracker).
- 2026-11-28, ruling 1287: the owner accepts electron/method.paste.replace and textedit/method.paste.replace, as
  measured at n=30 in 46183449035, for the flip, under #614 (P3, deferred, parent #117).
  - The reading: equal at the median, much better at p95, and the vendor got faster on this image.
  - Each is a plain acceptedMisses entry citing #614 and 1287. Each carries a bound at those numbers by cua/vendor ratio
    (median 0.971 electron and 0.974 textedit, p95 0.632 and 0.592), never evaluated at n=3. The bound's figures are
    the judge's exact statistics, cua rounded up and the vendor rounded down at 0.001, so the same records always hold.
  - No re-measure is needed, and the next sitting does not hold them to the 10% median bar.
  - Sitting C's only open items are 1278 (a)'s proof and #612's clean run, both in the next full sitting.
- 2026-11-28, ruling 1285: (d) is the record (8aaf651fd). #593 is closed, resolved by measurement (textedit
  typeText.replace at n=30: cua 235.2/300.4 against the vendor's 275.6/321.2).
  - Its acceptedMisses entry (1240, bound by 1278) is dropped. It is recorded instead in departures.json's
    `withdrawnAcceptances`, citing #593 and ruling 1285.
  - rejudge-base reads a base row that was accepted and now reads a miss as explained by that withdrawal: over
    full-0.3.3, "speed textedit/method.typeText.replace: accepted-miss, now missed (expected: the acceptance withdrawn,
    ticket #593, ruling 1285)".
  - The bound's history stays in 1278's entry.
- 2026-11-28, 1278 (d)'s result: run 46183449035 judged at attempt 2 reads OWNER, with nothing failed. Its evidence is
  docs/evidence/2026-11-28-m5-sitting-c-1278d (8aaf651fd).
  - Attempt 1's run job 1 stalled on cua's speed-extra lane: "MCP tools/call timed out", with the setValue.document
    restore in flight. It is unattributed, 1 in 21, under #612 and ruling 1281. Ruling 1282's `rerun --failed` passed
    run 1 on its own, and attempt 1 stays in the record.
  - pressKey.rk is 6/6 on both engines, which meets 1280's condition.
  - typeText.replace passes at n=30: chrome cua 164.9/229.8 against the vendor's 303.2/398.1, textedit 235.2/300.4
    against 275.6/321.2. #593's acceptance applied to nothing.
  - For the owner: paste.replace missed on re-measurement in two venues, electron (58.0/111.5 against 59.7/176.3) and
    textedit (29.8/76.8 against 30.6/129.7). Both engines got faster in the speed-extra cell, the vendor most.
- 2026-11-28, ruling 1280: go on 1278 (d). It was dispatched as run 46183449035 at 69d98efa8. Design accepts both (b)
  choices: TextEdit's document is kept and put back by the harness's AX writes, and a second failed put-back fails
  closed. The judging is fixed before the data:
  - pressKey.rk at 6/6 on both engines, with the warm-up's own record classifying what the first lane composed,
    accounts for the venue effect. The parity record states it as 1278 says.
  - One engine failing and the other not, with no lane pattern, is a finding against that engine. Both still failing
    on the first lane goes to design too. Either way, the per-run, per-lane table goes to design.
  - typeText.replace: the ratio bound applies at n=30 only, and only with exactly samples 1–10 per lane per run.
  - A field that the Korean re-establishment invalidates is reported INVALID, never as a pass by omission.
  - Fix (a) stays "fixed, not yet proven" until the next full sitting (Plan of Work).
- 2026-11-28, ruling 1278: the full split C on engine 0.3.3 (46165236186 @ 4a0a82b13, after #611 merged into feat as
  ruling 1277 allowed) is the record. Its evidence is docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3 (8f0f186c1),
  verdict FAIL. What follows from it:
  - (a) R3's positive control is posted after the input sections and before the launch rows (7c11a0925). Posted at
    the run's end, it went to the Electron fixture's quit pid, and every concurrent.sheet@electron sample was invalid.
  - (b) A warm-up before the judged rows, symmetric on both lanes and recorded:
    - one typeText into each venue, and one Korean composition in each web field;
    - each field left empty through the neutral path (panel-ax, as in 1229(b)), never through the engine under test.
    It must not hide what was seen. The parity record states the first-lane effect as measured (Surprises & Discoveries,
    2026-11-28).
    Built in 2f42e662c, 585a8d2d0 and 8b1bdaf82, with two review fix waves (0ccdbc93f..dd73b8c1d, 7a8fdc60b,
    90f467ec4). Where the build settles what (b) did not:
    - The typing warm-up runs after the binds and before plan.frontmost: "Warm up" through each lane's engine, one per
      text venue the plan brings up.
    - TextEdit's document is kept, not emptied. The frontmost cases need its fixed text. The harness puts the caret at
      the start (field-caret), and after the typing removes exactly what was typed (field-strip). It deletes only once
      the selected range reads back equal, then checks the document against the digest it kept. The digest stays in
      the device's run directory and goes to the helper on stdin.
    - Chrome's field joins field-empty: the textarea, by its aria-label.
    - A put-back that fails is tried once more. If it fails again, the run stops (FixtureChanged): its run job fails
      and jobs-check refuses it, and the answer is `gh run rerun --failed`, as for 1227's infrastructure stops. The
      speed and finding cells read the web fields with no prepare of their own, so the web fields stop the run too.
    - The Korean warm-up sits in the Korean condition, for chrome and electron, after koreanIn holds and before the
      field's first row. After the composition it switches to ABC, then runs koreanIn again, retried once, and
      field-empty. That final empty is record-only, because every Korean row's prepare empties its own field.
    - It records what composed, as a category only: complete, partial, empty, other or unread.
    - The one intended exception to "invalidates nothing": if Korean cannot be re-established after two tries, that
      field's Korean rows stay invalid. No row is judged under a source the harness could not verify.
    - Off a hosted runner nothing is typed or composed; each step is recorded skipped.
    - The record (meta.warmUp, and on a combined base meta.warmUps with job and lane provenance) holds times, kinds,
      codes and counts, never text, keys or digests. The judge's "Warm-up (ruling 1278)" section reports it and never
      judges it.
  - (c) SPEED_EXTRA also times chrome typeText.replace, and keeps textedit's (0e6df4463). The judging is fixed before
    the data, as in 1232: both rows are judged on their n=30 samples alone.
    - textedit stays #593 unless its n=30 is worse than C's n=30 (cua 300.7/442 against the vendor's 304.9/406).
    - "Worse" means cua's median or p95, as a ratio to the vendor's of the same samples, above the bound's ratio
      (0.986 for the median, 1.089 for p95). It is departures.json's bound, read by departures.mjs
      acceptanceExceeded. A row that exceeds it becomes the owner's, with its ratios.
    - chrome either passes or becomes an owner question, with its numbers.
    - A re-measurement qualifies only when every re-measured run holds exactly samples 1..10 on both lanes, each usable
      once (7a8fdc60b). Short of that, the op is not qualified, and the bound is not evaluated.
  - (d) One filtered split over base 46165236186, with speed_extra=true, on the cells:
    textedit/concurrent.sheet@electron, chrome/korean/pressKey.rk, electron/korean/pressKey.rk,
    textedit/midSwitch/typeText.long, and chrome typeText.replace's frontmost cell.
    - If pressKey.rk still follows the first lane after the warm-up, the per-run, per-lane table goes to design before
      any declaration.
  - (a) to (c) are reviewed before (d) is dispatched. Design sees the dispatch plan and its projection first.
  - jobs-check's last judged sitting C orders evidence directories of one date by the run id their records name
    (969c660a3): the name "full-0.3.3" sorts before the earlier "proof-587".
- 2026-11-28, ruling 1277 and design's rule for the full split: #611 (#600's paste transport, 7147de812) merges into feat
  (4a0a82b13, engine 0.3.3), and the full split C runs on it.
  - electron paste.replace and textedit paste.replace passed only at n=30 before. If they miss again at n=3, the answer
    is a filtered n=30 re-measure on that build, not a declaration. In the full split they beat the vendor at n=3, so
    none was needed.
  - textedit typeText.replace stays the owner-accepted miss (#593) unless it gets worse than C's n=30 numbers. 1278
    fixes what "worse" means.
  - A row that passed before and now misses is reported with its numbers before anything is declared. That row was
    chrome typeText.replace.
- 2026-11-28, rulings 1260 and 1262 (#212, main's 1258 P2): the secret wrapper says "nothing was entered" only on the
  engine's positive record, never inferred from a null actionInterval.
  - No engine change was made on feat. The P2 was superseded by main's ticket.
  - #607/#602's `beforeInput` mark (merged with main 96d71cfc5, eb4f8dc61, engine 0.3.2) is that record.
- 2026-11-28, ruling 1264: the hosted TCC writer retries on "database is locked" under a busy timeout (ef1db4e03).
  Proof run 46095539139's run job 2 had stopped in setup on that error.
- 2026-11-28, ruling 1269: a drift test keeps `InputEffect`'s Swift cases equal to the JavaScript reader's set
  (58ef5b5fd). It was hardened in 454d963a9 and 1e7e6eeb8: the parser fails closed on a raw or multi-line Swift string
  in the enum.
- 2026-11-27, ruling 1248: how sitting C proves #587's engine fix and then the flip.
  - **The problem.** The #587/#590 fix changes cua's engine build. jobs-check (1230) holds a filtered rerun to the base's
    build (0.3.0, 2de28fcc909d7577). That rule matters, because the fix could move any of the base's other ~410 cells,
    all judged on the old build.
  - **(1) A proof run first.** It is a filtered split with no base_run_id. Its 7 cells are judged pairwise on the new
    build, alone, and never combined over a base:
    - #587's three typeSelect cells;
    - `textedit/latin/typeText.latin`;
    - concurrent.sheet@electron;
    - the two openPanel@finder cells.
    jobs-check still holds the jobs to one harness commit, engine versions and build among themselves. It records the new
    build against the last judged C (the newest committed `*-m5-sitting-c-*` evidence) as information. Neither
    rejudge-base nor combine runs, and the report heads itself "proof run: N cells, no base". This run gates the #587
    PR's merge to main. If a cell fails, the fix goes back to the engine.
  - **(2) Then, for the flip, a full split C on the shipping build:** every cell, no filter and no base. It is not
    dispatched until (1) is clean. 1239's layered rebuild stays as history only.
  - **concurrent.sheet@electron.** The declaration is accepted: both engines act, with a 400 ms lead on both lanes, and
    the tap on the Electron fixture's pid.
    - A refusal with tap proof FAILs. That includes cua's pre-post refusal, which has a receipt but no action interval:
      its window ends at the cell's own recorded end.
    - A non-refusal throw on either action still FAILs; the tap rule decides only whether the probe is valid.
    - The vendor reports no receipt. Its key must come before the opening's call time, and it is judged by its declared
      "act".
  - **1239's difference list.** The two openPanel@finder cells (no verdict → equal) are approved under ad285cedf and
    1239. The other two differences are already explained, by #593/1240 and #588/1235.
  - **Report-level moves.** They are printed as informational, with before and after values, and never compared:
    - cells that do not qualify: 4 → 1;
    - the three re-measured owner lines leave;
    - composing retries: vendor 3 in 2 groups, with the lopsided finding;
    - not interfering: 379/382 → 381/384.
  - **Known capability differences in the flip report.** #597 (P3, deferred; ruling 1247) is added. When type_text finds
    no focused element, cua answers typeUnconfirmed noFocusedElement where the vendor answers ok. It is report text
    only, in `expected/capability-notes.json`; the judge never reads it. #591's drag entry stays.
- 2026-11-27, ruling 1240: the owner's speed decision, accept. It settles the three ops that missed the 10% beat in the
  base and were re-measured under 1232.
  - electron/method.paste.replace and textedit/method.paste.replace pass on re-measurement, and count as passing.
    - electron paste.replace: cua 77.5 against the vendor's 96.3 ms median, p95 133 against 238 (n = 30 a side).
    - textedit paste.replace: cua 46.3 against 63 ms, p95 135.9 against 166.4.
  - textedit/method.typeText.replace is an accepted miss, #593 (P3, parent #117, relates to #590).
    - At n = 3 (the base): cua 289.3 against the vendor's 300.8 ms median, p95 304.6 against 319.5.
    - At n = 30 (the re-measurement): cua 300.7 against 304.9 ms, p95 442 against 406.
    - The flip report lists it as accepted and not blocking. A declaration citing 1240 and #593, the same plain kind as
      the others, keeps it out of the speed verdict. rejudge-base reads the resulting change (owner-pending → accepted)
      as explained by that citation, and it is part of 1239's approved difference list.
  - The controls stay in the report: on 3 samples a side, margins moved by up to about 15 points between the base and
    the re-measurement (electron pressKey.tab: −51.1% in the base, −34.5% on re-measurement).
- 2026-11-27, ruling 1239: the base of a later filtered C run is rebuilt from the raw committed records with the current
  combine, never from an already combined result.
  - The layers, in order: 45468052791's records, then 46052931439's run jobs, then the new run jobs.
  - rejudge-base compares the two-layer rebuild with the judgment recorded at c0b2ce8f1. It does so under one
    fix-declaration naming ad285cedf and citing 1239, with the exact cells and report fields that may move. Any
    difference outside that list stops the run.
  - The list is computed locally on the committed records, and design approves it.
  - The declaration is one plain entry, and its only check is that the differences are a subset of the list.
- 2026-11-27, rulings 1234–1238 (the design session, after the first split dispatch).
  - **What happened.** Split run 46052931439 (at 313fbf534) ran its three run jobs to success. Its judge then refused
    at rejudge-base, because 1231's #592 rule moved the savePanel name timing row from no verdict to not judged, and
    the allowance named only the drag cell.
  - **The judge-only pass (1234).** One judge-only pass over 46052931439 was approved: run 46069842660, judging at
    c0b2ce8f1.
    - The judging commit may differ from the drawing commit only on the judging side. Here that meant rejudge-base's
      allowance, the `jobs_run_id`/`jobs_run_attempt`/`jobs_commit` inputs, compare taking one combined dir, and their
      tests. plan.mjs changed only one label; departures.json and not-judged.mjs gained only a `ruling` field.
    - The judge checks the source run against the API: its run, attempt, jobs and artifacts, and the records' commit.
      It refuses if native/, src/, package.json or package-lock.json differ from the drawing commit, and it applies
      jobs-check unchanged. Its report names the drawing commit and the judging commit separately.
    - rejudge-base accepts a difference only when a declaration that cites its ruling covers it, and lists each one.
      A ticket without a ruling explains nothing, and what the base's commit declared is never consulted.
    - The pass was one pass: a refusal for a new reason was to be reported, not retried.
  - **The result (1236).** The pass was accepted. Sitting C is FAIL, blocked only by #587's three Finder typeSelect
    cells.
    - Save sheet (#212): PASS ×3 on both engines; cua refused before acting.
    - Rerun flags 0 and vendor-only changes 0.
    - Speed: the 63 base beats stand. On re-measurement (n = 30 a side), electron and textedit paste.replace pass and
      textedit typeText.replace misses; all three stay the owner's, and the speed judge does not change. The
      savePanel name timing (#592, 1231) is not judged, and from 1235 neither is the panel search timing.
    - The records are committed in `docs/evidence/2026-11-27-m5-sitting-c-split/`. They are the base of later
      filtered C runs.
    - The design session takes #587 and #590 on the engine side, in a separate PR.
    - This round, in order (as amended by 1238, below):
      1. concurrent.sheet@electron arms its probe a fixed lead before the opening on both lanes. It had 6 of 6 samples
         invalid, the probe posting 32–127 ms after the act's interval. cua's typeUnconfirmed there counts as #590's
         second occurrence.
      2. Withdrawn by 1238. It would have loosened frame equality for element-addressed panel openings, but it rested
         on a misreading, below.
      3. 1229(b), below.
      4. A filtered run for #587's live proof is prepared but not dispatched. It holds #587's three cells,
         `textedit/latin/typeText.latin` (#590's evidence), concurrent.sheet@electron and the two openPanel@finder
         cells. It runs over the combined C result once the #587 fix merges into feat/117-m5.
  - **Run-level meta and the withdrawn venue rule (1238).** combine replaced a filtered cell's rows with the rerun's,
    but kept the base's run-level meta: the composing readings (1237, below) and the panel placements
    (`meta.placement.panel`).
    - The 2 px split reported for the two openPanel@finder cells in run 2 came from that bug. The judge compared the
      base's placement (x = −60) with the rerun's (x = −58). In 46052931439's own run-2 records both lanes read back at
      x = −58.
    - Fixed in ad285cedf: run-level meta follows the rows combine replaces, and each piece names its job.
    - Re-combined on the real records, both cells qualify in run 2 under exact equality. 1236's item 2 is withdrawn,
      and exact equality stays for every opening.
    - 46069842660's judged report stays as the record of that pass, its correction noted beside it in the evidence
      README. The pass after #587's live proof is the one that must be clean.
  - **concurrent.sheet@electron (1238).** Option (b):
    - The probe is armed a fixed lead before the opening (super+w), the same on both lanes. The lead is set from C's
      measured timings of the cell.
    - The cell is judged by tap proof against the engine's receipt, inside [act − lead, act end]. The witness tap
      watches the person's app's pid, here the Electron fixture.
    - Before the run, the cell's declaration states the expected answers, cua's and the vendor's: acting, since the
      person is in another app, or refusing. They are taken from cua's design (Intervention.swift checkBeforePosting,
      the #282 not-interfering design, and how the concurrent@textedit cells are declared), so the judge does not
      learn them from a result.
  - **1229(b) (1238).** Accepted: panel-ax writes AXValue "" to the field, with the engine path as a fallback recorded
    the same way on both lanes. After the first hosted run, the fallback count per lane is reported.
  - **The panel search timing (1235).** `textedit/method.panel.typeText.search` is not judged, under #588 and ruling
    1235: neither engine does the op, so it has no speed to compare.
  - **Composing (1237).**
    - combine had kept the base's run-level composing readings, so the judged report's retries section showed the
      base's attempts. The rerun's own records show cua with one attempt in every group, and the vendor with 3 attempts
      in run 1's electron@textedit and 2 in run 3's chrome@textedit. Every group composed in the end, and the pattern
      is lopsided under 1229(a). The reporting is fixed in the harness, and the evidence README flags the stale
      section.
    - Marked text was read, and closed, before and after emptyField on all 21 attempts of both lanes. So "emptying
      cancelled a composition in progress" is ruled out.
    - Two of the vendor's 9 emptied attempts did not compose, and all 9 of cua's did; the cause is not shown. Both
      vendor failures followed its own setValue(""), and their retries, which emptied nothing, composed.
    - The mechanism is recorded as unsettled. Nothing implicates cua, and no cua ticket is needed. The parity record
      states those counts.
    - 1229(b): before sitting D, if it is cheap, the composing setup's emptying moves to a neutral path that is the
      same on both lanes and is not the engine under test, with the recorded retry kept as a fallback. If no neutral
      path is cheap, its cost goes to the design session before anything is built.
- 2026-11-27, rulings 1230–1232 (the design session, on the split's review and before its first dispatch). They
  settle what the filtered split dispatch over 45468052791 proves and how its judge reads it.
  - **One build under the base (1230).** The filtered jobs must agree with each other. Their engine versions and cua
    build must be identical to the base's: build 2de28fcc909d7577, which is a hash of the engine source
    (`src/runtime/engine-bundle.mjs`). native/, src/ and package.json are unchanged from bfa8cf486 to the dispatch
    commit. Both harness commits are recorded.
    - The judge re-judges the base's own rows with its own judge. Only the drag cell (now a departure) may change
      verdict; any other change stops the judging.
    - The witness tap and the engine's receivedAt both read Date() unix ms on the same VM, so they share one clock.
    - Whether download-artifact can see an earlier attempt's artifacts is undocumented. A missing artifact fails
      closed, as missing proof.
    - The judge refuses a run job that stopped and a dispatched job that is missing. A save-sheet step that stopped or
      is missing counts as no proof. The base lookup must find exactly one committed README naming the run.
  - **Owner flags (1231).** A rerun flags a cell to the owner only when cua's side moves from fail: cua's own row, or
    the pair's verdict. A change on the vendor's side alone is listed as parity ("Vendor-only changes between the base
    and the rerun") and flags nothing. Any refusal by the judge, or any job near its time limit, is reported to the
    design session verbatim at once.
  - **savePanel typeText.name's speed row (1231).** Not judged; it names #592. Filtered reruns record no timing, and
    the vendor's prepare failed in the base, so no sample exists to judge. The row leaves the manifest, the coverage
    check and the missing list. Not-judged entries match on section plus id, so a method id cannot drop a speed row.
  - **Speed re-measurement (1232).** This replaces 1229's "waits, off": the dispatch runs with speed_extra on.
    - The three missed ops are judged on the extra samples alone: 10 a lane in each of runs 1–3, so n = 30 a side.
      Nothing is pooled with the full runs. Each op shows the base's 3 samples beside it as a reference.
    - An op qualifies only if all 3 runs re-measured it on both lanes. Otherwise it is NO VERDICT.
    - A pass reads "passes on re-measurement" (verdict `beat-remeasured`) and is counted apart from plain beats. Every
      re-measured op stays on the owner's list whatever its numbers.
    - Controls, reported and never judged: chrome paste.replace (the narrowest median pass the cell can host, 0.75),
      textedit getAXState.tree, and electron pressKey.tab (the narrowest on p95, 0.63).
    - The narrower savePanel/panel pressKey.escape and the scene-level getAXState and getScreenshot ops were skipped.
      They would need a panel opened for every sample, or new timing code.
- 2026-11-27, rulings 1227–1229 (the design session, after C's first full form, 45468052791 at bfa8cf486). The run:
  all six matrix runs were complete, every put-back held, and the job took 335 of 360 min (C-7's fast lanes had made
  the 240-min projection wrong). Key-route was skipped for time.
  - **The split (1227).** C runs as one job per run number (C-1 to C-3), plus a judge job that also runs key-route.
    - Each run job holds its whole vendor/cua pair, so cua is only ever compared with a vendor on the same VM. Lane
      order alternates by job: vendor, cua, vendor.
    - The judge refuses when the jobs differ in harness commit or in either engine's version. It records each job's
      image, VM and hardware.
    - A job is re-run only after a recorded infrastructure or harness stop, and every attempt is kept and listed.
    - The projection uses per-kind priors (vendor lane 60, cua 50, save-sheet 6, key-route 27, setup 5 min). It
      used to project an unmeasured step at the mean of every measured step, which gave 703 min.
  - **What counts (1228).** 45468052791's 474 judged ids count as recorded. A filtered rerun (`run --only`, `combine`)
    replaces only its listed cells' rows of run n, in both lanes. Each replaced row names its job. A cell that failed
    on its own verdict in the full run and passes only in a rerun is flagged to the owner, never silently replaced.
  - **chrome/background/drag.select@textedit (1228).** Declared a departure. cua refuses with backgroundClickRefused
    and posts nothing, by #282's design (item 6, which names the drag). The vendor made the selection cleanly in 3 of 3
    runs, with TextEdit front and key throughout. The flip report lists it as a known capability difference, citing
    #591, the study of the vendor's route.
  - **Save-sheet intervention (1228).** cua's set_value is a single AX write that nothing can stop part-way, so cua
    could never satisfy "probe during the act", and every row was NO VERDICT. The probe is now armed 150 ms before the
    act, the same on both lanes, and every row records the interval and the engine's receipt time.
    - cua passes by refusing before it acts.
    - A cua row that acted fails only if the witness tap shows the probe's key reached TextEdit before the engine's
      receipt; otherwise it is invalid.
    - The vendor is judged on nothing saved.
    - effectsNamed is asked only of a stop part-way.
  - **Harness fixes (1228).**
    - savePanel typeText.name's prepare no longer clicks a field whose whole value is selected. The vendor's click had
      been closing the sheet.
    - electron click.point starts the caret at the value's start and aims from the field's frame. With the caret at
      the end the field had scrolled, and both engines' clicks landed a line low.
  - **Composing (1229).** In each failing composing group the whole group failed at its one composition check. The
    source, the field and the probe's post were all in order, yet the key reached neither the field nor the input
    method. Vendor lanes failed 7 of 18 such probes across the pilots and the full run; cua lanes failed 1 of 15.
    - Instrumented: whether marked text was open in the field before and after the engine's emptying setValue
      (presence only), how emptyField prepared, the probe's answer, and the source and the focused element's
      role, counts and ranges after the key.
    - A group without a composition retries its setup, 3 attempts in all, each recorded. The first failure is kept,
      naming the lane's engine. Retries are summarised per lane and group, and a lopsided pattern is flagged to the
      owner.
    - emptyField stays on the engine under test until the readings show the cause. If the engine's write is the
      cause, cua's lane gets a product ticket and the vendor's goes into the parity record.
  - **Speed.** The three missed beats (electron paste.replace, textedit paste.replace, textedit typeText.replace) all
    miss the median bar, not the p95. They are with the owner. An optional step of 10 extra samples each
    (`speed_extra`) waits, off, on the owner choosing to measure more.
- 2026-11-24, ruling 1226 (the design session, after pilot C-7, 45446649714). C-7 is accepted: both lanes complete in
  82 of 360 min, and blocking holds only #587's three typeSelect cells.
  - **What C-7 proved on hosted.**
    - #212's real path passed end to end on the vendor.
    - R3's witness had its control seen in 2 of 2 runs, and the probe was seen in every cell. Finder's and Chrome's
      concurrent@textedit pass as "user app's own window".
    - The intervention rows took the top-wait.
    - The Chrome background Tab fix held.
  - **Three harness fixes before the full form.**
    - The Go To field counts as focused through a selection only when all three hold: the dialog is a root of the
      observation, PathTextField is its only text field, and the trailer shows a selection. macOS remembers the last
      Go To path, so a later lane's dialog opens with the earlier lane's path selected. The exact-path check after
      typing still guards the only Return. The row records `goToField {focusVia, prefilled {present, length}}`, never
      the text.
    - Chrome's background drag prepares with Chrome in front (`prepareInFront`): its prepare clicks would be background
      web clicks, which cua refuses by design.
    - Chrome's drag points come from the notes field's frame as Accessibility reads it (`field-frame`). The fixed
      points had never landed in the field on the hosted window, C-2 to C-7. A frame not read leaves the row invalid.
  - **C's full form, 3 runs per engine.** It alternates which lane runs first, vendor / cua / vendor, recorded in the
    plan and in sitting.json, and each run records `meta.laneOrder`.
    - Save-sheet runs one step per run in the same order.
    - Key-route keeps its order (vendor, then cua), recorded.
    - The put-back gate chains through the swap unchanged. In each run, the second lane's step carries the frame pair.
    - The summary and the sitting report split every failed and no-verdict cell by the lane that ran first, recorded
      and never judged.
    - Projection: about 240 min, under ruling 1195's 300.
- 2026-11-24, ruling 1225 (the design session): R3's third condition gets its witness, a listen-only event tap around
  the concurrent cells. Ruling 1198's tap app gains `--mode events`.
  - **Granting.** Input Monitoring is granted to the tap binary alone through tcc.mjs (`grantDiagnosticListen`, behind
    `assertGithubHosted`), in sitting C's new `witness-tap` step before the matrix lanes. The engines' rows are read
    before and after, and the step FAILs if they changed.
  - **What it records.** The tap (kCGEventTapOptionListenOnly) runs on the user app's pid (TextEdit) for the hosted
    run. It records only `{label, tapPid, kind, target, source, at}` and its own start, stop and disables. Never
    characters or keycodes: these are artifacts of a public repository.
  - **Positive control.** After the last cell, one modifier-free flagsChanged is posted with CGEventPostToPid to each
    tapped pid. It must appear under that pid.
  - **Telling posts apart.** The source pid tells the probe's own typing (its pid noted at each start) and the control
    from anything else, and anything else counts as the engine's. A row whose probe typing the tap did not see has a
    gap, so the separation is checked in every cell, not assumed.
  - **Verdict.**
    - The other three conditions failing fails the row.
    - A gap leaves the row NO VERDICT (invalid "R3's witness: …"), where R3 alone would decide it. Gaps are: no tap,
      record unread, no access, the span not covered, a disable inside the span, the control unseen, the probe
      unseen.
    - Another post to the user pid in the span fails the row.
    - Otherwise the row passes as "user app's own window".
  - Off hosted, nothing is tapped and these rows stay NO VERDICT. The summary reports the control per run.
- 2026-11-24, ruling 1223 (the design session, after pilot C-6, 45408876276). C-6 confirmed ruling 1221's cause.
  Every TextEdit or Electron user window that missed the wait had Finder's window on top. The raise fixed it: the
  background cells @textedit and @electron went from 0 of 28 valid per lane to 27 of 28, with no raise failed.
  - **Save sheet.**
    - The sitting step (kind `saveSheet`, was `observation`) judges the real path's row. An `invalid` row is NO
      VERDICT, an ok row is PASS, and anything else FAILs naming its findings. The findings come from one rule,
      `saveSheetFindings`.
    - Every destination exit carries `goTo`, its last observation and, on the identification exit, which part failed.
    - Every attempt exit carries the folder result and the unsaved proof, read after the cancel.
    - The unsaved proof is no file URL on the document plus the run's folder empty. AXEdited is a diagnostic only: on
      hosted, read through the close button, it was false for a dirty untitled document.
    - C-6's vendor destination reached `ready`, so the Where check is proven on hosted.
  - **Intervention.** The user activations of intervention.fires and preAction take ruling 1221's wait-then-raise
    (`activateToTop`). In C-6 the run's Electron fixture window sat over TextEdit on both lanes.
  - **Not interfering.** A top window owned by the user app's pid passes, recorded as "user app's own window", only
    when all three hold:
    - the user window is unchanged (number, bounds, focus);
    - the input landed;
    - an event record shows cua posted nothing to the user app's pid in that cell.

    No matrix cell records where cua posted. So C-6's Finder and Chrome concurrent@textedit (a 52×22 window of the
    user's own TextEdit) stay shared and in missing proof, with what is missing recorded.
  - **chrome/background/pressKey.tab@textedit.** A harness oracle defect, not a limit. The frontmost rows left a name
    in the Scene-name field, Chrome selects a field's whole value when Tab focuses it, and the renderer then prints
    "Selected text" instead of the focused-element line. So the check read no focus on either engine, while cua's
    meta showed 22→23. The prepare now empties the field first.
  - **Tickets.** #587 is cited on cua's background typeSelect cells. #590 (P2, blocks #506) is cited on
    textedit/latin/typeText.latin and on typeUnconfirmed-after-landed rows on a text field. Every typeUnconfirmed row
    records cua's `typeReadback` and a harness read (role, character count, range, per-read AXError, ms after the
    call).
- 2026-11-24, ruling 1222 (the design session, after C-6's preparation review), the not-judged route. Each kind of
  item takes this route:
  - **#577's perContext rows**: not judged. They count as neither pass, fail nor missing proof.
  - **`openPanel/frontmost/typeText.search`**: not judged, naming #588.
  - **A shared not-interfering item of kind `defect`**: not judged, naming its ticket.
  - **A shared item of kind `venue`**: not judged only with its recorded evidence (row, engine, run, sample and field,
    e.g. `interference.windowOrder.after`). Venue is never a default.
  - **Every other shared item (`unread`, or a defect with no ticket)**: stays in missing proof.

  "Shared" means paired. A cua failing sample is shared only when the vendor sample of the same run and sample failed
  too.

  The condition covers every not-judged entry, old and new (`NOT_JUDGED_RULES`, `notJudgedRefusal`,
  `scripts/native-matrix/not-judged.mjs`):
  - Each entry carries its reason plus a ticket or an evidence reference.
  - An entry with neither is refused into missing proof, so the verdict becomes NO VERDICT.
  - The entries are listed with their reason and ticket or evidence wherever the flip and the owner read the verdict:
    the summary's "Not judged" section (C's summary.md, the three-point report, Acceptance 7's evidence), the
    `compare` log, and sitting C's sitting.md. Sittings E and F judge no matrix.

  The Korean `r k` judges each engine against 가 alone:
  - a cua 가 counts even with no valid vendor pair;
  - a cua ㄱ fails beside a vendor ㄱ, never as shared.

  The Go To escalation's third step cannot be performed. While the dialog is up, it is a sheet on the Save sheet that
  takes the keys and clicks, and the observation shows only the dialog, so the Save sheet's Cancel has no index. The
  cell therefore runs Escape ×3, then the CloseButton, then stops. The row records `sheetCancel: 'unreachable'` and
  `sheetUp` null. The stop text leads with the dialog and each step, and says so. A throw after super+shift+g closes
  the dialog too.
- 2026-11-24, ruling 1221 (the design session, on C-6's preparation): three settlements.
  - **Background user windows** (`activateScene`'s `top`, the background pairings' and launch rows' user activations
    only). Pilots C-2 to C-5 left every background cell whose user app is TextEdit or Electron NO VERDICT on both
    lanes ("did not come to the front"). For those scenes the activation checked only the frontmost pid, never the
    window order, while Finder's path raised its window.
    - The activation now waits within its bound for the run's own window to be the top layer-0 window. Only on a miss
      does it raise that window, and only on a hosted runner (AXRaise through `panel-ax raise`, behind
      `assertGithubHosted`). Off hosted a miss stays NO VERDICT.
    - Each row records `toTop {path: waited|raised, ms, topBefore}`. The summary counts waited/raised per scene and
      lane and lists the rows not ok after a raise; design takes those.
    - Resets, panels, frontmost targets and the probe and unicode user activations keep the old activation. A raise
      there could lift the scene window over the untitled document and its sheet.
  - **A Go To dialog that will not close.** Ruling 1219 grants no sheet-chain exemption. So the destination cell
    escalates within its one dispatch: Escape up to 3 times, then the dialog's CloseButton, then cancelling the Save
    sheet. Only a dialog that survives all three stops the lane, and the stop text leads with the dialog and each step
    tried, with its result.
  - **Nothing saved.** No protected folder (~/Documents, ~/Desktop, iCloud) is read in a hosted run, because a Files &
    Folders prompt would be a foreign window mid-matrix. The proof is read after the cancel:
    - the run's TextEdit window has no AXDocument and is still edited (`ax-state document`, booleans only);
    - the run's temp folder holds no file;
    - the panel's initial Where is kept by name and never read.
    A saved document fails the row; a proof not read leaves it invalid. This replaces the default-location read
    relayed with ruling 1220, which was never design's wording.
- 2026-11-24, ruling 1220 (the design session, after pilot C-5): `SAVE_PANEL_CONTROLS` is filled from C-5's
  observations, which were identical on both lanes: `save-panel` and `GoToWindow` as sheets, `PathTextField`, and
  `where popup`. C-6 runs #212's real destination path.
  - The typed folder is a temp directory the run creates and removes.
  - The only Return is the Go To field's. The Save sheet is cancelled after Where is checked, so nothing is saved
    (rulings 1196/1199).
  - A failure there decides only that row, except the stuck dialog of ruling 1221.
  - Unverified until C-6: that the Where pop-up's value is the folder's basename. Otherwise the check fails closed.
- 2026-11-24, ruling 1219 (the design session, after pilot C-5), the save sheet: the stop of C-5's save-sheet runs is
  the case's own input, not a nesting the guard must learn.
  - The destination cell's observation branch pressed super+shift+g and returned with the Go To dialog up. The
    cleanup, a separate dispatch, met the key-window guard: the focused window was the Go To sheet on the Save sheet,
    which reads as 'other'. The guard refused the cleanup and then the fixture reset, and the run stopped. The stop
    text named the capture alert; it now names the guard that held it.
  - The fix is in the input: the cell closes the dialog it opened on every exit (ruling 1221's escalation). The
    sheet-chain exemption (h1) is dropped. A focused sheet records `sheetAx {sheetOf, parentRole, listed}` as
    diagnostics only.
  - The AXSheet inference of ruling 1214 held on hosted: matrix row 353 and the Save sheet, on both engines, with the
    case's own document as parent.
  - Also ruled after C-5:
    - The front read skips both engines' own windows on both lanes, and records each skip.
    - A not-interfering cell failing on both engines blocks nothing. It is judged by what moved: the person's window,
      focus or input → a shared product defect, NO VERDICT with its ticket; a target or other window over the user's
      → venue; unrecorded → unread.
    - Product tickets #587 (Finder type-select `typeUnconfirmed`) and #588 (the Open panel's search-field click) are
      cited where the judge names those cells.
- 2026-11-24, ruling 1219 (the design session, after pilot C-5), the Korean `r k`: the Korean pressKey rows
  (`chrome/korean/pressKey.rk`, `electron/korean/pressKey.rk`, and TextEdit's for consistency) are judged against
  ruling 1119's oracle, 가, on each engine, not cua against the vendor (`judgeCell`'s `expected`,
  `scripts/native-matrix/cell-verdict.mjs`; `summary.mjs` passes it for the Korean condition). cua reading 가 passes;
  the vendor settling stably on ㄱ fails the vendor and is no cua block: the row is listed under "What changes for a
  user" as a declared departure where cua is right (`oracleDepartures`). A Latin pressKey row keeps ruling 1119's rule
  (the engines must compose alike). Evidence, C-5: the vendor read ㄱ for Chrome's and Electron's Korean row, settled
  after 3 and 4 reads (614 and 663 ms), and 가 for TextEdit's; cua read 가 on all three at its first read. C-2's vendor
  read the same (ㄱ for Chrome and Electron, 가 for TextEdit; cua's lane was held by the alert guard there).
- 2026-11-23, ruling 1198 (the design session, after pilot C-2): sitting C gains a key-route diagnostic as its own
  last step, after the counted lanes (matrix, save-sheet) and their judges, never among judged cells. In C-2 the
  vendor's `pressKey("Escape")` closed TextEdit's Open panel (drawn by com.apple.appkit.xpc.openAndSavePanelService)
  and cua's did not. The static reading of the pinned vendor binary says the vendor posts keys with CGEventPostToPid to
  a pid found by walking the focused element's AXParent chain with the private `_AXUIElementGetActualPid`, switching to
  an ancestor's owner when it differs from the app's and its activation policy is prohibited; cua's engine posts to
  the app's focused element's public AXUIElementGetPid (`Input.swift:1014` keyboardTarget, then `postToPid`). The
  step (`scripts/hosted-sittings/key-route.mjs`) records, per engine through its own matrix lane (the `key-route`
  cell, `scripts/native-matrix/key-route-run.mjs`): the AX ancestor table (role, GetPid, ActualPid or "unavailable",
  the owner's activation policy and isFinishedLaunching), cua's keyboardTarget mirrored (the engine unchanged), the
  static reading's predicted pid, every public route to the panel's pid against ActualPid (the window list at the
  panel's frame and under its centre, the frontmost window's owner, runningApplications of the panel service, the
  AXWindow's and the focused window's GetPid, the system-wide focused element and application, the frontmost
  application), and one Escape watched by listen-only CGEventTapCreateForPid taps on TextEdit and the panel service
  (fields 40 and 41, which tap), with the panel's state after it read by the device. Input Monitoring is granted to
  the diagnostic's own tap app alone (`io.github.ssfskim.cua.key-route-tap`, a background-only app ad-hoc signed on
  the runner and launched through LaunchServices so it is its own responsible process), through the hosted kit's
  one TCC writer under O0 (`grantDiagnosticListen`); the engines' rows are read before and after and must not change.
  Its status is INFO and never C's verdict; a cleanup failure (the engines' rows changed or unread, a panel or tap
  left, TextEdit still running) is a FAIL naming each. Off a GitHub-hosted runner it refuses before it reads, builds,
  writes or opens anything. Each lane opens its own TextEdit, so the AX half is read once per lane, before its press
  (the brief's "once before the presses" read per engine), and the panel is opened afresh between the engines.
  After its review (same day): hosted-only at every entry point, not only the sitting step: `native-matrix.mjs cell
  key-route` refuses off a hosted macOS runner before it begins or writes anything and, on one, before any scene comes
  up unless the device attests this job's run (`meta.runner`); every device command (`key-route-device.mjs`) and the
  AX helper (`key-route.swift`, exit 3) refuse off it before any read, compile or Accessibility call; the tap app,
  which `open` launches without its caller's environment, runs only with a one-use admission (a fresh nonce in the
  run's `key-route/tap.admission`, at most 60 s old) the guarded launcher writes, and a hard deadline armed first. The
  Escape's attribution reads the taps' events inside the press's own device-clock window only (50 ms before, 500 ms
  after; the rest kept apart, uncounted), prints a pid field the event did not carry as "unavailable", never 0, and
  tells a tap that failed (not launched, not ready, no Input Monitoring, a tap not created, its log unread) from one
  that saw nothing. The AX half also names the selected ancestor, compares each route with it (`matchesSelected`) and
  marks a route it could not read as unread; the taps also watch the selected ancestor's pid when no other tap does.
  The panel is closed only on a reading that says it is gone (the device's after the Escape, or the AX cancel's own),
  and the cancel is tried whatever the reading before it did. A lane's missing result, put-back not held or approved
  home not cleaned (a refused lane aside) is a named failure. The engines' TCC rows are snapshotted losslessly (every
  column the access table has, compared as a multiset and with the columns). A grant column's change (service,
  client, client_type, auth_value, auth_reason, csreq, indirect_object_identifier and every column not named below), a
  row gained or lost and the column set changing stay a named FAIL; tccd's own bookkeeping moving alone
  (`TCC_BOOKKEEPING_COLUMNS` in `tcc.mjs`: last_modified, last_reminded, pid, pid_version, boot_uuid, from tccd's
  record of a row in the sitting-2 TCC stream) is recorded and never a failure, so tccd consulting an engine's row
  during the step cannot fail sitting C. After its re-review: the tap app checks RUNNER_ENVIRONMENT in its own
  process first, before it reads, removes or creates any file (the launcher passes it with `open --env`), and
  consumes its admission only once the admission held. The panel's absence is certified only when every candidate
  window's identifier (and frame) was read. key-route.json carries each lane's attributed capture (`capture`, the one
  the section renders) beside the taps' raw events (`rawEvents`), and a tap counts as live through the press only on
  its own stop line or a kill at the stop. The deadline is the earlier of the step's cap (60 min, provisional: under 45 the cua lane got 6 to 10 min once the grace held the real recovery bound) and the
  job's limit (M5_JOB_STARTED, 360 min) less 15 min for what C does after the step. A lane's grace after SIGTERM is
  sized to the recovery's own bound (`recoverBoundMs`, about 22 min) plus the step it is in and its close (about 29
  min in all). The final inventory's reader is compiled before any hold. A lane with too little time left is skipped
  before its hold, and the whole step is skipped before anything when its set-up and cleanup do not fit, each
  recorded, INFO. A lane past its bound (20 min, provisional) whose put-back and the final inventory confirm a clean
  device is INFO with `timedOut` recorded. The begin and preparation before the device's attestation stay where they
  are: they are the matrix's ordinary hold, put back, and every key-route act comes after the attestation.
- 2026-11-23, ruling 1197 (the design session, after pilot C-2): the pressKey row (`r k`) reads its field until it
  holds the expected text, has read the same for 500 ms, or 2 s have passed since the first read, 100 ms apart, in the
  same cell on both lanes (`scripts/native-matrix/unicode-plan.mjs` `settledFieldCheck`). The row's outcome adds
  `reads` and `settleMs` (the last read's time after the first). The expectation (rk under Latin, 가 under Korean),
  `judgePressKey` and every other Unicode row's single read (`fieldCheck`, which the probe cells' checks share) are
  unchanged; the judge compares fixed-string rows by hash only, so the new fields never decide a pair. C-2's vendor
  read ㄱ for Chrome's and Electron's Korean row and 가 for TextEdit's; the next run's `reads` and `settleMs` say
  whether the value was trailing or the keys composed otherwise.
- 2026-11-23, ruling 1196 (the design session, after pilot C-2), A: four judged frontmost cells on both lanes, each its
  own case on its own panel opening, placed by ruling 1195: `openPanel/frontmost/pressKey.escape` (the panel gone) and
  `typeText.search` (`CUAMATRIXPANEL` read back from the panel's search field), `savePanel/frontmost/pressKey.escape`
  (the sheet gone) and `typeText.name` (`CUAMATRIXNAME` read back from the name field, emptied by setValue first,
  never Return). The Save scene is a new target, `savePanel` on TextEdit: one untitled document (⌘N) for the run's
  savePanel cases, ⌘S opening the sheet per case, the document closed unsaved after them. It is in the inventory, the
  plan, the summary, the judge, the manifest and the venue's grounding; the engine is unchanged. B: the sheet
  variant's and #212's typing (`SHEET_TYPE_CELL`) goes into TextEdit's own untitled document before any ⌘S, its front
  window checked as that document first, so no panel exists when it fails: it is not the panel service's field. The
  cell now returns the read-back's length and hash and how it differs, its front window and a reason, and the row adds
  the device's front, key and top-window owner; the typed text is a capitalised dictionary sentence, since TextEdit's
  autocorrection rewrites a lower-case non-dictionary first word on a fresh image (already met in `scripts/accept`).
  Unproven offline; the next run's `outcome.typing` decides.
- 2026-11-23, ruling 1195 (the design session, after pilot C-2): the system centres the Open panel (520,162 880x448
  on the runner, over replayd's centred capture alerts) and ignores the frame setup writes to the autosave defaults,
  so every `openPanel/*/click.cancel` was refused by the alert guard and `meta.placement.panel` stayed empty: macOS 27
  lists the panel under TextEdit's pid, never the service's bundle the old placement looked for. Now, on a
  GitHub-hosted runner only, each opening's window (a TextEdit window new since before its key, or the service's) is
  moved into the strip (x 0-822, below the menu bar) by the harness's device side, `scripts/native-matrix/panel-ax.swift`
  (AXSize to the venue's panel frame, since 880 wide never fits the strip, then AXPosition), and read back from the
  window list into `meta.placement.panel`. A read-back outside the strip makes that opening's case NO VERDICT `venue`.
  Off hosted the helper refuses before any AX call and nothing moves. Each case has its own opening, so a case never
  inherits another's panel. The close, one rule on both lanes (`scripts/native-matrix/panels.mjs`): Escape, then the
  Cancel click, then the device's AX cancel (the Cancel button, else the window's AXCancel action; hosted only). When
  neither engine step closed it, that opening's rows lacking an invalid reason are NO VERDICT by the refusal's cause
  (else `invalid`), and the run goes on; only a panel still up after the device's cancel stops it (`PanelStuck`, every
  later sample recorded unrun). Each step and outcome is in `meta.panelCloses`. Off hosted the device cannot close it,
  so a panel neither engine step closed stops the run, as before. In C-2 cua's Escape ran unrefused and did not close
  the panel; its Cancel click was refused (beforeRow 74 and 76) and the run stopped at 518 of 571 rows.
- 2026-11-23, pilot C-2's other harness failures (the design session's item 3): every frontmost case now writes its
  timing row whatever its sample's fate (vendor `chrome/method.drag.select#1` was missing because an unprepared drag
  skipped it). The intervention rows read the window order up to 4 times, 250 ms apart, before saying TextEdit's
  window was not in front, and name the front app and the top window's owner. The per-context rows whose driven
  context read ABC after its reactivation are NO VERDICT `venue`: the preference read on and Korean was established,
  and the mini's holds read the same, so it is no engine's sample (they are out of every verdict anyway). The
  composition rows keep `invalid` (the condition held for the Electron field's group in C-2 and on the mini) and now
  name what the user's field read (`raw key`, `empty`, `other`, `unread`), also in the reading. Before each run step
  the sitting projects its finish from the measured runs (each family's mean, else all runs'); past 300 of the job's
  360 min the step's note, the log and sitting.md say so. Nothing is split.
- 2026-11-23, ruling 1189 (the design session, after pilot C, run 45299196290): a fresh hosted image enables U.S.
  alone, so every Latin and Korean selection in pilot C read the US layout back. All 230 input rows (the 5 probe-cell
  rows and the 225 unicode rows) were invalid. Setup gains an `input sources` step, after `textedit defaults`
  (`scripts/hosted-sittings/input-sources.mjs`, `input-sources.swift`). It enables com.apple.keylayout.ABC, then the
  Korean input method com.apple.inputmethod.Korean, then its mode com.apple.inputmethod.Korean.2SetKorean, through
  TISEnableInputSource, the call System Settings makes. The IDs were read from KoreanIM.app's KIM_Extension
  Info.plist (tsInputModeListKey) and from TISCreateInputSourceList on macOS 27. The step never writes the preference
  and never selects a source; it runs hosted only, behind `assertGithubHosted`, and restores nothing, since the VM is
  thrown away. Each source is read back in a fresh process after a 1 s settle, up to 3 reads: the sources a run
  selects must be listed by TIS's enabled list, enabled and selectable; the input method must be enabled. The
  preference's value (AppleEnabledInputSources) is recorded beside it and never judged. Both readings go into
  `venue.inputSources` and into sitting.md's venue section. A source that does not read back does not fail the
  sitting. It is named in `venue.inputSources.missing`; the device's `source state` passes it on (`venueMissing`);
  the run never selects it; and every row that selects it is NO VERDICT `venue`, naming it (probe cells: ABC; Latin:
  ABC; Korean: 2-Set; mid-switch, composition and per-context: both). It never runs under the US layout to be
  judged. `summary.mjs` counts `venue` per side in its NO VERDICT line.
- 2026-11-23, the input source after pilot C (run 45299196290) and ruling 1188 (the design session; detail in
  `docs/evidence/2026-11-23-own-native-engine/hosted.md`, "The input source"): matrix-vendor-1 ran its 571 rows and
  ended INCOMPLETE because the put-back could not restore the per-context preference, unset on a fresh runner, which
  the input sections had set off; both save-sheet lanes reused the saved record and failed the same way. Ruling 1181
  now covers it: "unset" is restorable. `scripts/native-matrix/hitoolbox.mjs` `unsetPerContext` reads the domain through
  cfprefsd (`defaults export`), removes only TextInputGlobalPropertyPerContextInput with plutil, and writes back only
  the one top-level key, AppleGlobalTextInputProperties (`defaults write <domain> <key> <XML>`, which keeps every
  value's type). It deletes that key only when the saved record says the dictionary was absent before the run
  (`perContextDict`) and nothing else is left in it. A record from before this change, with no `perContextDict`, leaves
  an empty dictionary. There is no domain import and no plist edit. The source and the preference are read back after
  a 1 s settle and written again where they differ, for at most 3 rounds (`RESTORE_SETTLE_MS`, `RESTORE_ROUNDS`, as
  Finder's keys). A value that will not hold fails, naming the preference, the owner's value (on, off or unset) and the
  exact command that sets it back; no System Settings toggle is named. A record left unrestored now refuses the next
  run's `begin`, naming the record, the owner's values and the commands, so no lane reuses it. Ruling 1188: every
  input-source selection and every HIToolbox write is hosted only (`assertGithubHosted`). That covers
  `writePerContext`, `unsetPerContext`, `launchProbe`'s `input-source <id>`, matrix-device's `source
  save|select|per-context` and `probe input-source`, `saveInputSource`, and the cursor sitting's selection, consent or
  not. Off a hosted runner the harness only reads. The matrix asks the device first (`source state`): its probe cells
  and the Latin and Korean conditions run when the owner's source and preference are theirs, and every other row is NO
  VERDICT `ownerInput`, its cause naming the preference and the value it needed. `summary.mjs` counts those per side.
  The live harness's input-source check and its paste check's Korean window are NO VERDICT the same way.
- 2026-11-23, ruling 1181 (the design session, accepting 6c62fa029 after pilot B, run 45285337366): pilot B's vendor
  lane passed, but its Finder take-down left a window of Finder's own: the first take-down closed the run's window and
  its down failed on ShowSidebar's read-back; the retry's teardown activated Finder (`open -a`) with no window on
  screen, Finder answered with a new window, the down then read `down: true`, and the cua lane's preflight refused that
  window. Fixed in 6c62fa029: Finder is never activated without the run's window on screen (`activateScene`; a window
  minimized or on another Space is refused, its cause named in the lane's problem, never skipped), no teardown steps
  once the run's window is gone, every Finder key read back after a 1 s settle and written again where Finder's late
  write undid it (a key that never reads back fails naming the owner's value and the command that sets it; the input
  source's restore names the per-context preference the same way), `down finder` false while a window new since the
  sitting began stands on screen, and B's cua lane needs the vendor lane. Accepted with conditions: the venue's
  TextEdit preferences stay unrestored while `assertGithubHosted` is the only way to write them (a test refuses each
  key off a runner). Corrected: "any window that is not the run's" cannot hold on the MacBook, where the owner keeps
  Finder windows the harness may not close or move. So the sitting takes one Finder snapshot before its first lane
  (repl-parity's approved `prepare`, `scenes-mac.mjs finder-baseline take`; removed by `cleanup-prepared`), and the
  preflight and `down finder` count only windows new since it, each named by number and frame
  (`scripts/repl-parity/finder-baseline.mjs`). A window is the snapshot's by its number, or, for one the owner closed
  and reopened (a new number), by exactly the frame of a snapshot window that is gone, each matched once; no title is
  read (CG titles need the Screen Recording grant, and a folder's name is the owner's). On a hosted runner the
  snapshot holds no window on screen, so B behaves as before. A driver with no sitting-level prepare (the goldens
  recorder, the matrix) has no snapshot and refuses every Finder window on screen, as before. Amended after the
  review of 055008501..7e5f1a1a3: the snapshot is bound to the sitting's `preparedAt` and the boot it was taken in, and
  read only when a native-mac lane names its sitting to `preflight` and `up` (`--finder-baseline`), so a stale file
  excuses nothing; a frame is lent only by a snapshot window Finder no longer has at all (a minimized, hidden or
  other-Space window keeps its number); and `down finder` judges by number alone against the windows Finder had at the
  scene's `up` (`finderBefore`). prepare saves its journal before taking the snapshot, and records it whole (numbers
  and frames).
- 2026-11-23, TextEdit's preferences reach the file it reads (the design session, after pilot A's re-run, run
  45277221729): vv-1's launch window stood again at 241,87 586x488, the frame every vv run reads, with
  NSRequiresOpenUntitledWindowAtLaunch NO in force, and its ⌘N document took 603x505 at 242,107, the default 75
  characters, though setup had read WidthInChars 60 back from the domain; warm.getScreenshot was refused under alert
  31. Read as two causes: the warm-ups end TextEdit by pid, so its saved application state restores their window at
  the next launch; and TextEdit is sandboxed, so it reads its container's plist, which `defaults write
  com.apple.TextEdit` from outside need not reach. Hosted only, in the `textedit defaults` step: (a)
  `ApplePersistenceIgnoreState YES` joins the writes (AppKit's restoration off; the parity scenes' launch argument
  already); (b) each key is read back from the domain and from
  `~/Library/Containers/com.apple.TextEdit/Data/Library/Preferences/com.apple.TextEdit`, written through that path
  when the container does not hold it, and only the container's read-back puts it in force (else the setup fails);
  the record keeps both read-backs and whether it was written through (`venue.textEdit.writes[].container`); the
  container is reached only through `/usr/bin/defaults`, which asks cfprefsd to do the file's I/O: no harness process
  opens, stats or removes anything under ~/Library/Containers, since that can raise App Data protection's dialog
  (`kTCCServiceSystemPolicyAppDataDetailed`, seen live on the mini,
  `docs/evidence/2026-10-17-own-sandbox/m0/mini-vendor-computer-superseded/README.md`), a window over the scenes nobody
  may answer; (c) after the writes, TextEdit's saved state outside its container
  (`~/Library/Saved Application State/com.apple.TextEdit.savedState`) is removed, recorded as removed, absent, or not
  removed with the error (`venue.textEdit.savedState`; a refused removal does not fail the step); the container's own
  saved state is left alone, and restoration off there rests on `ApplePersistenceIgnoreState YES`, read back from the
  container domain. The next A re-run proves it: setup's `textedit defaults` detail says how many keys were written
  through and whether the state was removed; vv-1's `meta.placement` must show no window at 241,87 586x488 at
  `setup.activate` (no restored window), and `setup.newDocument`'s window about 500 wide, not 603; sitting.md's
  read-back table shows both clear of x 830; and the sitting's screen at the end shows only the two capture alerts and
  no window beyond them, which is what shows the container's reads and writes raised no prompt.
- 2026-11-23, pilot B's TextEdit scene and the placement record (the design session, after pilot B, run 45274556933):
  the parity TextEdit document, the run's RTF opened as a file, stood at 213,78 627x877 on both sides (an opened RTF
  with no view size takes Letter's 612-point width plus a 15-point scroller; WidthInChars sizes new documents only),
  its right edge 840 over alert 31, and the guard refused textedit/action on both sides; sitting C's matrix brings it up
  the same way. Ruled: on a hosted runner the document carries TextEdit's own view size, `\vieww9600\viewh15840` (480
  x 792 pt; `venue.mjs` `TEXTEDIT_DOCUMENT_VIEW`), declared in the venue record (`venue.textEditDocument`: the view,
  the control words, each layout's sha256 as the mini and a runner write it) and its table (row `textedit document`,
  the cells resting on it, the wide page's hscroll among them), carried to the device in the runner record and
  inserted by `up textedit` after the font table; the mini's bytes are unchanged. Width: 242 (the furthest cascade
  origin read) + 30 (one more step) + 480 + 25 (padding and scroller) = 777, inside the strip's 822; height: Letter's
  792, which pilot B's 877-point window suggests TextEdit took unasked. The control words change the view size only:
  the patched file is the original with them inserted, and AppKit's `textutil` renders both to the same text and HTML
  in each layout (the text, the bold line's run, the font), which covers what every cell reads (the text area's value
  and valueMarkdown, the matrix's text fields, the typing read-back); `textutil -convert rtf` gives the view size back,
  so AppKit's reader takes it. Both hashes are in `test/native-goldens/PROVENANCE.md`. The placement record:
  `placeWindows` offered TextEdit's window to the frame probe, which moves Finder windows only, and recorded it
  `moved: true, readBack: null, matched: false`; now only Finder's windows are offered (`FRAME_PROBE_SCENES`), any other
  window under an alert is recorded where it was read, not moved, with why, and a probe move is `moved` only when its
  window read back elsewhere (`reason` when not matched). `sceneFrames` keeps every window where it was last read (its
  read-back, else where it was read), so the read-back table no longer drops a window whose move read nothing back.
  The vendor side's Electron key-window reading ("the scene window is not on screen" while the fixture's one window
  stood at 102,100 720x560 and held the focus): native-mac's guard target names the recorded window, and the reader
  looked for that number; on the vendor side it was not on screen at placement or at the action (only window 106 was
  listed for the fixture's pid, the cua side's recorded 164 was), so `up` had recorded a document-size window the
  fixture lists but never shows, as Chrome for Testing did in #187's slot (the record's number is not in the
  artifacts: deduced from the two readings). Fixed at both ends: the reader names the recorded window only for a
  shared process (`only`, Finder's) and reads a launched process at its frontmost window, as key-window.mjs's rule
  and the matrix already do; and Electron's `up` records the window on screen (`onScreenOnly`), as Chrome's does.
  Unproven until the next B and C runs: that TextEdit sizes the opened window from the view size; they must read the
  scene window about 505 wide (480 + padding and scroller) and about 877 high, its right edge left of 822, the same on
  both sides, with textedit/action sent, and every Electron action's ownKey read (`keyWindowRead`, no unread).
- 2026-11-23, #560 (the design session): the hosted venue's device-side read is not bound to the runner's VM, so
  #560 lands before the owner's sitting (O1 to O6), and until then the M5 harness never runs on the owner's MacBook or
  on the mini (Plan of Work, "The owner's sitting"). Every hosted-only write checks `RUNNER_ENVIRONMENT=github-hosted`
  itself at the point of writing, not the runner record alone; the audit and the checks it added are in
  `docs/evidence/2026-11-23-own-native-engine/hosted.md` (#560's paragraph).
- 2026-11-23, ruling 1168's cell after the #538 probe (the design session): the cell proves reach, not path. Blink's
  `DispatchSimulatedClick(kFromAccessibility)`, which Chromium's AXPress reaches, dispatches a trusted pointerdown
  (pointerId 1, `"mouse"`, button 0) on the node itself, so the pointerdown-only button counts cua's AXPress as it
  counts the vendor's posted click, on Chrome and on Electron alike. The cell measures what a user sees, whether such a
  button responds: both +1 closes #534 per 1168, citing the cell. The row carries cua's `cua/inputRoute` from `_meta`
  and the summary shows it, unjudged. No page fingerprint is added (no new fixture build hash, CSP hash or PROVENANCE
  change). A stricter #534 that judges the path was declined; the AX press's "virtual" pointerdown (react-aria's term)
  is #551 (P3, deferred). #534 closes only when the cell passes live on Chrome and Electron, citing C's run and the
  Blink source. Source and detail in `docs/evidence/2026-11-23-own-native-engine/gates/534.md`.
- 2026-11-23, TextEdit's launch window (the design session, after pilot A placed, run 45272465181): NO VERDICT
  `venue`, not a FAIL. The scratch document stood at 242,107 387x505 on both sides, but the untitled document AppKit
  opens at launch, which no cell acts on, stood at 241,87 586x488 on the runner's first TextEdit launch (vv-1, WidthInChars
  ignored) and at 213,78 387x505 on the next (vc-1). The key-window requirement was observed: 62 cells read, none
  refused, none unread. Ruled (a): the venue also writes `NSRequiresOpenUntitledWindowAtLaunch NO` to com.apple.TextEdit,
  hosted only, read back like the others (a bool reads back `0`), the same on both sides. It is the parity scenes'
  launch argument (`scripts/repl-parity/scenes-mac.mjs`), so the documents a run makes are TextEdit's only windows, and
  the strict frame rule stays and judges the windows the cells use. The A re-run proves it. If it disturbs the bind or
  NEW_DOCUMENT, fallback (b) applies without a further ruling: the launch window leaves the symmetry check, is still
  read back for alert overlap, and the record says so. Unproven: `open -a TextEdit` (setup.activate) is a reopen event,
  which AppKit may answer with an untitled document whatever the launch key says.
- 2026-11-23, the goldens' Electron recording (the design session): not re-recorded. Fixture build 1357256d7cf8 differs
  from the recording's 23c8b77691d0 only in a read-only accessibility record and two switches; with neither, its tree,
  window and page are the recording's, but the harness's `up` always passes `--cua-fixture-focus`, so a live Electron
  scene is key where the recording's was inactive. That is safe only while no live sitting reads the Electron recording
  as an expected value, which is enforced: every sitting step's controller-side process carries `CUA_LIVE_SITTING`,
  under which the goldens' readers refuse the Electron scene (`test/native-goldens/live-guard.mjs`); the unit suites a
  step runs (sitting D's accept-native `npm test`, which compares the recording with itself offline) drop it, and the
  device side reads no golden. A later cell that needs it live takes a hosted (English) re-record with it, run
  unmarked (its `goldens.mjs check` reads every scene). Detail in `test/native-goldens/PROVENANCE.md`.
- 2026-11-23, ruling 1168 (#534; the design session): sitting C gains `chrome/frontmost/click.pointerdown` and
  `electron/frontmost/click.pointerdown`. Each is a button whose only handler is `pointerdown`, sitting inline after
  Apply or "Fixture button" in matrix-only page variants (the shared page and fixture are unchanged, so sitting B and
  the goldens are untouched), clicked by element on both sides and judged on its counter rising by exactly one.
  Outcomes: the vendor +1 with cua 0 or +2 is worse, so C FAILs, no departure excuses it, and #534 goes to the design
  session as blocking #506; both +1 closes #534, citing the cell; any vendor count other than +1 is NO VERDICT
  (`reference`: "the reference side did not register the pointerdown"), since the vendor posts a real click and its
  miss means the scene is broken. There is no runtime visibility check: neither engine's observation carries
  element frames; the inline pair adds no page height, so it is inside the hosted Chrome frame by construction; and an unreachable
  button already lands in the named NO VERDICT, so an engine probe would only re-label it, which is not worth an
  engine version move. Detail in `docs/evidence/2026-11-23-own-native-engine/gates/534.md`.
- 2026-11-23, ruling 1169 (the design session, after pilot A's re-run, run 45252131587): the re-run proved the
  plumbing (the mode switch read back exactly with no prompt and held to the end; the guard refused vv-1's first
  capture unsent, and the chained runs and comparisons skipped, NO VERDICT). The alerts re-centred on the switch, to
  about x 830–1153, y 188–608, and the approved engine's `--probe window-frame` moves Finder windows only
  (WindowFrameProbe.swift's header). Placement is therefore: Chrome for Testing and the Electron fixture at launch
  (`--window-position`/`--window-size`, the BrowserWindow's frame; no Accessibility write), Chrome on hosted
  runners at 22,60 800×760 (1169's 800×600 taken as a ceiling on width: every alert lies at x ≥ 830, so the
  mini's height costs nothing and keeps the scene page inside its window, `NOT_APPLICABLE.chrome.scroll`'s reason; the
  design session accepted it); TextEdit by a hosted-only `defaults write` to its own preferences on the throwaway runner, the frame read
  back and a target still overlapping NO VERDICT alert; Finder by the existing probe at about 800×520 on hosted
  runners; the Open panel placed only if that needs no Accessibility write, else its cells NO VERDICT alert and
  counted. Extending the probe to other windows the harness launched stays with the design session, brought only if
  TextEdit's or the panel's placement fails live. Each hosted frame that differs from the mini's is a declared venue
  difference in the record (the frame, the alert geometry as the reason, the cells whose layout rests on it); a cell
  whose points or drag paths were grounded on the mini's frame is re-grounded on the hosted frame, never scaled, and
  reviewed with the module; both sides use the same frame in every run.
- 2026-11-23, rulings 1160 and 1164 (the design session, after the display probe, run 45233464944): both hosted
  images run at 1024×768 (mode 3) and offer 1920×1080 (mode 10) as their widest mode. At 1024×768 no scene can be
  placed clear of the alerts, and at 1920×1080 an alert re-centred with the display leaves Chrome's 1000×760 frame
  no room. So setup switches to mode 10 `.forSession` after the warm-ups, which raise the same alerts as before (one
  per copy, recorded) at 1024×768. The record holds the alert bounds before the switch, the mode read back, and the
  alert bounds read fresh after it; placement uses only the fresh bounds. A UNC window that appears after the
  warm-ups, or whose bounds change after the switch, is recorded, and a target it overlaps is NO VERDICT alert.
  Nothing is re-placed mid-run. If the alerts re-centre on the switch: no listed mode is about 2300 wide, so the
  fallback is a hosted Chrome frame of about 800×600. Narrowing the guard to front and key (option 3) needs the
  design session again, after the vendor's static gaps (0x1006f54b0, 0x101401098) are closed. The guard and
  placement are one module that sittings A, B, C and D all call (every pointer event, ruling 1154). The cleanup
  records the window list and the mode, so the alerts' survival and the mode's hold are shown.
- 2026-11-23, rulings 1153 and 1154 (the design session, after pilot A's second run; detail in
  `docs/evidence/2026-11-23-own-native-engine/hosted.md`, "Pilot A, run 45220897246"): a capture alert never closes on
  the hosted runner. It is covered by the next activation, so H0 (ii)'s 604 s and that run's "about 15 s" are the same
  alert, not two readings of its lifetime. Setup therefore warms each copy up with its first capture, symmetrically,
  on hosted runners only, outside every judged cell. It then waits at most 60 s, watch-only, for the alert to leave the
  front, and records each warm-up's alert and the time until it cleared. A run stopped with the alert in front
  (`incompleteCause` alert) is NO VERDICT, never FAIL, and is never retried. The coordinate guard, built with T8e,
  goes on every pointer event's location: drag down and up, double-click, and scroll. If the point is inside a
  UserNotificationCenter window's bounds, read fresh at that sample and the same on both sides, it refuses to send and
  records NO VERDICT alert. It also refuses when the alert holds the front, or the key for a keyboard cell. A screen
  or region capture that intersects the alert is NO VERDICT alert; window captures are exempt. Setup moves any scene
  window that overlaps an alert clear of it for both sides. NO VERDICT alert is counted per side and per cell. More
  than a few go to the design session before any verdict.
- 2026-11-23, pilot A's first run (the design session's steer): prepare refused "approved home in use", because
  approve leaves the approved engine running. Setup and prepare now stop it with `cua engine stop`, with no exception
  carved out for the engine. A home's users are matched by executable path under the home, not by argv, so the
  loopback ssh client and its shell no longer count (e63ab95c5..92b13bb66).
- 2026-11-23, ruling 1149 (the design session): "no lane reaches the fallback" is asserted in the runs, not only
  arranged: every parity, acceptance and hosted-sitting run checks the cua side's `_meta['cua/nativeEngine']`, and a
  cua side attesting the vendor's engine makes the row or run NO VERDICT naming that cause, never a pass. Accepted
  scoping (the controller's, confirmed): Linux's lanes keep the trusted worker's engine-process witness as their
  attestation (#171 owns that contract; the never-a-pass rule binds it); a lane with no NO VERDICT state complies by a
  refusal naming the cause; sittings A, B and C map a wrong-engine attestation to NO VERDICT in the hosted checks; the
  repl-parity selection lane keeps its oracle's FAIL, selection being what it judges. maws-features' literalVendor
  step pins `CUA_NATIVE_ENGINE=vendor` and checks the vendor attestation.
- 2026-11-23, ruling 1148 (the design session): build-on-install stays at the flip, and "no approved cua engine" is
  designed as the normal first-run state. With the vendor runtime present the session keeps the vendor engine and
  says so once per connection, on the first successful js or js_reset result (a text item after the runtime's own,
  and the same string in `_meta['cua/engineNotice']`), and doctor says the same: reason first (not built; build
  failed: <cause>; build <id> built, awaiting approve; a pending build below the minimum), then the remedy (approve,
  or `cua install --engine` then approve). Without the runtime the macOS lane refuses with the same reason and remedy.
  A failed build's install warning names the cause and what serves meanwhile, and the install succeeds. The line stays
  off judged and parity output. Built on `feat/117-m5-flip` only (the notice exists only where cua's engine is the
  default); its remedy function also serves launch.mjs's explicit `engine_not_installed` refusal, and the repl-parity
  selection lane asserts the notice.
- 2026-11-23, T10b′ part 2's review (the controller): the O0 authorization the TCC writer needs is pinned at
  preparation, not looked up by the writer. The workflow's pin step fetches the design spec at the entry's own commit
  (db775127652e; `decision_commit` may name a later one only if it is in that commit's history or reachable from a
  `docs/117-progress` tip this run fetched) into a run-owned file; the writer reads only that file, runs no git, and
  needs the entry as a bullet of its own inside `## Decision Log`, outside any code fence. The hosted guard
  (`RUNNER_ENVIRONMENT=github-hosted`, macOS) is checked before anything is read, proven by a spy that throws if the
  Decision Log is read off-host (ruling 1137). A sample taken while the capture alert held a key is NO VERDICT
  (`alert`) by its explicit hold mark, whatever a later reading shows (1141); a fixture whose cleanup the alert held is
  reset before the next sample or the run stops collecting, and that stop is NO VERDICT. Sitting exits follow the
  judge's codes: 0 PASS, 1 FAIL, 3 OWNER, 4 NO VERDICT, 5 INCOMPLETE; a pilot whose judges give only the expected NO
  VERDICT reads "PILOT COMPLETED WITHOUT ACCEPTANCE PROOF".
- 2026-11-23, main moved twice (the design session): #518 (#501, plugin 0.29.10, engine Fetch/StalePoint/Walk) is
  merged in after M4's merge, and so will #519 be; the plugin version stays main's and the next free one is taken only
  at the pull request.
- 2026-11-23, after M4 merged (d38630f9; the design session): origin/main is merged into `feat/117-m5` (no rebase),
  conflicts resolved by the logged merge notes, and every Decision Log entry from both sides kept (#502, #500 with
  #507, M4's block); `engineVersion` moves to 0.3.0 in that merge commit so the pilot tests the version that ships,
  the minimum staying 0.1.0 here and the flip raising it to 0.2.0; then `feat/117-m5` is merged into
  `feat/117-m5-flip` and T11b's docs get a manual pass against M4's text. The pilot: each sitting once in its smallest
  form at the merged head, on GitHub-hosted macOS, at most one hosted macOS run in flight, watched at 120 s or more;
  it reports each sitting's runner minutes and whether full C or D would exceed one job's 360-minute cap (if so, a
  split is proposed, not run). The TCC writer's guard is proven by a spy-store unit test (ruling 1137):
  RUNNER_ENVIRONMENT unset, not hosted, not macOS, or the O0 entry missing gives zero store calls; it never runs on
  this Mac. No replayd writes (1141). Every cell reports its NO VERDICT counts (1141) and shared limits (1144), and
  those counts go to the design session before anyone proposes loosening "every sample with a verdict".
- 2026-11-23: T10 splits in two executor tasks, both built now with unit tests: T10a, the judge (`summary.mjs` and
  its declared-departures file: R3's one declarable kind, NO VERDICT without a valid vendor pair, the alert-frontmost
  and failed-activation NO VERDICTs, NO VERDICT counts per cell beside the verdicts); then T10b′, the harness on a
  runner (the loopback device with the run's own install, hosted attestation fields, acceptance 3's keystroke
  witness, the window-order oracle for #485, front and key sampled around each judged cell, the activate check, H0's
  row order and the two-pass approve, a workflow per sitting). T10b′ is so named to keep it apart from the parked
  MacBook transport T10b. The hosted pilot runs after M4 merges.
- 2026-11-23: M5 is ticket #506 (a child of #117); M4 is #505.
- 2026-11-23, #420's kit ran (run 45161855631, all seven jobs green; fix 2ddec850c against main b1b154845, kit
  `probe/420-qual` a22076e63): cua's side passes 20/20 on every fix cell, with 0 wrong successes, 0 privacy flags and
  0 NO VERDICT. On Chrome for Testing 157 and both Electron 44 lanes, non-secret emoji text is exact through paste in
  the plain and password fields, and a secret is refused before any key (`concealed_input_unavailable`, cause
  `droppedCharacter`, field empty, no key, clipboard untouched). Safari, AppKit and Firefox are keyed and exact. Main
  misses all 60 Chromium rows per lane, so the kit sees the defect. The vendor pair waits on T10's lane. The head has
  moved since 2ddec850c (T8c changed Input.swift, service.mjs and the wrapper, though not the type route), so whether
  the frozen head reruns the kit is T13's call. The workflow keeps the path `probe-414-qual.yml`, since a rename needs
  a push without [skip ci].
- 2026-11-23, the design session clears #420's kit: built on `probe/420-qual` from `probe/414-qual` b7aebd311,
  pushes carrying "[skip ci]", run on GitHub-hosted macOS runners only, one hosted macOS run in flight for the lane,
  watched at 120 s or more, no ci-gate, no TCC write beyond the kit's guard (ruling 1111). The cua side runs now on
  feat/117-m5's head; the vendor pair waits on T10's lane after H0. Run ids and results go into 420.md.
- 2026-11-23, T8c (d7e8ddbf3..69392a7b6, #212 with PR #218 re-cut by hand): a `userIntervened` answer keeps the
  vendor's sentence as its opening and adds one clause, "Nothing was done…" for a refusal or "stopped part-way. What
  may have taken effect: …" for a stop part-way; the phase comes from which check stopped the request, so a stop
  part-way never says nothing was done. The engine writes the answer the model sees (#218's second rendering in
  `protocol.mjs` is dropped; the JS reader serves only the secret wrapper, in fixed phrases, and the service forwards
  `cua/interruption` per call). Effect names are camelCase, with `scroll` and `activation` added and main's newer focus
  paths (#324, #390) covered; an ended held activation is counted once all of execute's cleanups have run. Dropped from
  #218: route 4 skipping its restore after an intervention (S L152: route 4 restores the previously frontmost app and
  its key window, without exception). After review (b0e488cb2..16143e579): `cua/interruption` is a per-execution
  snapshot (#212's criterion "preserve per-action metadata even when observation follows in the same cell"; the
  answer advises `getAXState` next), carrying the account with the receipt, route, interval and activation data, kept
  across same-cell observations and later actions and out of the next execution; every other `cua/*` key stays per
  call. The effects account counts activation posts actually made (`ActivationPosts`, per thread, read as deltas,
  attempts counted), the refusal clause is "The requested input was refused before its first step" (the Chromium
  accessibility prologue can run before the guard), and teardown "may have sent the app a deactivation". The
  save-sheet cell is valid only when receipt ≤ probe post ≤ response and the structured phase agrees with the
  sentence; a missing sheet or a file in the run-owned folder fails without retry; the row is recorded before cleanup;
  the destination is a run-owned `mkdtemp` folder set through the Go To field and verified before the act (its field
  id is unread on a runner: the pilot's first run reads it and tightens the Return guard). A set_value on a
  save sheet's name field is unit-proven never to commit the sheet. The hosted cell `intervention-save-sheet` is
  standalone (not in the full matrix), judged by cua's answer ("stopped part-way" makes a sample valid; it retries
  aiming from the measured receipt; "not committed" is the sheet still open after a 2 s settle). Risk: the window
  between receipt and the last check before the write is tens of ms, unmeasured, so the cell may end NO VERDICT. The
  Save sheet's identifiers are unread on a runner; the cell needs cua Engine's Input Monitoring grant there. Who
  pressed Save in the original report stays unproven.
- 2026-11-23, T8b (99a2e812b..213b3da02): the engine never read `CUA_ENGINE_SPIKE_ROUTE`; the service and harness
  readers and the `route-ab` cell are removed, the engine's own `spikeRoute` argument stays for the M0 spike harness
  (no product path reaches it), and hold 3's `route-ab` result files no longer validate but stay as record. The
  pressKey row keeps one id (`…/pressKey.rk`) with its expected text chosen by the observed source (`rk` Latin, `가`
  engaged Korean); a declaration of a pressKey row is refused in the expected file, and the summary fails the row where
  a valid vendor sample reads otherwise (ruling 1119's "fails and cannot be declared"). The per-context rows are kept
  out of the manifest and every verdict by their condition (so hold 3's unmarked rows are excluded too), runs mark them
  `excluded`, and the summary has a "Not judged" section listing the plan's 54 per-context rows with the cause. Whether
  2-Set's layout engages after refocus on a runner is T10's question; if it never does, the Korean rows stay NO
  VERDICT. After review: the exclusion rule lives in `scripts/native-matrix/not-judged.mjs` (`NOT_JUDGED`,
  `exclusionOf`) and decides by section and condition only, so an `excluded` mark on any other row is invalid proof;
  pressKey is judged on raw outcomes with declarations ignored (a declaration on loaded pressKey evidence is missing
  proof); only the per-context preference write is recoverable (`PerContextWriteFailed`, its rows excluded with the
  cause), and every lane-integrity error stops the lane; a not-judged row no lane recorded reads "not recorded".
- 2026-11-23, T8a's review (7e948e006..7d71f26e2): ruling 1128's refusal is `concealedInputUnavailable` with a
  value-free meta word `concealedRefusal: inputSource | droppedCharacter`, which the service does not forward into
  the model-visible `cua/*` meta; the wrapper picks its fixed sentence by cause, an absent cause getting the
  input-source sentence (engines before 1128 refused only for the source) and an unknown one a neutral sentence. When
  both causes apply the dropped character is named, since no input source would type it. "0 keys posted" is proven in
  unit tests by the meta's start and end times staying null; live key and pasteboard counts are the qualification
  kit's. #186's runner oracle (`judgeMidSwitch`; since the #616 merge, `midSwitchAnswer`: no count, zero, or a count, which fails) held the sentence's "after N of M characters" to the field's
  committed prefix and M to the request's length. #190's Chrome row matches the refusal whole, bare or in the server
  error's envelope; the TextEdit and Finder notText/notSettable rows still match as substrings (pre-existing, left).
  #420's own check is the `probe/420-qual` kit, specified in 420.md file by file from `origin/probe/414-qual`
  (b7aebd311) and not built: building it is a probe branch and a hosted run, outside this wave. Its R3 declaration
  needs the observed vendor/cua pair, which waits on H0's vendor witness.
- 2026-11-23, ruling 1128 (#420, secret text): in a Chromium or Electron app, concealed text holding a character
  above U+FFFF is refused before the first key, nothing posted; the sentence names the cause and the remedy, never a
  character, position or length; `CONCEALED_REASON` is corrected so a refusal never blames the input source when that
  is not the cause; declared under R3 and recorded in 420.md; the secret-text cell becomes "refused before any key, 0
  keys posted", the non-secret rows keep 20/20 through paste. #186 and #190 accepted. Lands as T8a's fix. The spec's
  Text paragraph and a Decision Log entry carry T8a's three changes (folded on this branch at the design session's
  request, as the loop's spec writer).
- 2026-11-23, version coordination (the design session): M4's re-cut also moves `engineVersion` 0.1.0 → 0.2.0 with
  the minimum at 0.1.0; whichever of M4 and M5 merges second moves to 0.3.0 at its merge (origin/main merged in, then
  the bump; no rebase). M4 builds ruling 1118's layout (c021e44a, in re-review): builds go to
  `<engine dir>/pending/cua Engine.app`; `cua engine approve` promotes the pending build and restores the previous one
  on failure. T9's pending row is re-checked against it.
- 2026-11-23, the design session on T9: the per-pull-request version move and the `cua install --engine` wording are
  accepted; the approve-only row stays unit-proven and is re-checked when M4's fix wave lands ruling 1118's layout.
  The minimum's effect on explicit `cua` sessions before O1 (MAWS's repository sets `CUA_NATIVE_ENGINE=cua`) is with
  the design session, expected as a merge-order constraint rather than a code change.
- 2026-11-23, ruling 1119 (#189): pressKey sends physical keys, composed by the active input method. With the source
  and layout observed after refocus, Korean 2-Set expects 가 and Latin expects "rk", in all three scenes. typeText
  keeps its exact-text contract. If the vendor's lane composes differently the row fails and cannot be declared.
- 2026-11-23, ruling 1119 (#185): the per-context rows are out of M5's judged matrix. Cause: a stored per-context
  preference does not show live behaviour, and establishing it would mean focusing each window, which non-interference
  forbids. The rows still run and report as excluded / NO VERDICT; the owner's page lists them under "not judged" with
  that cause; #185 stays in the backlog with its design.
- 2026-11-23, ruling 1118: a plain `cua install` never replaces an approved engine at or above the minimum; it builds
  the new source as a pending build beside it and `cua engine approve` promotes it. Remedy wording by case: an approved
  build below the minimum falls back to the vendor's with a warning naming `cua engine approve` when a pending build
  exists, else `cua install` then `cua engine approve`; an approved build at or above the minimum with a newer pending
  build does not fall back, and `doctor` shows both builds with "a new build is pending; cua engine approve to use it".
  M4's T1 is reshaped to match; wording aligns with `feat/117-m4-recut` when it lands.
- 2026-11-23: T9 runs before T8 (accepted, 1119) so that T8's engine changes are the first to move `engineVersion` under the rule.
- 2026-11-23: this wave's decisions are recorded here, not in the spec's Decision Log, which the design session and
  M4's re-cut are both editing on other branches; the design session folds this file in.

## Outcomes & Retrospective

Written 2026-11-29, when ruling 1308 made the re-measure the record. The design session folds this file into the
spec; until then this section is the wave's account.

**What the wave delivered.**
- The ten planned tasks (T9, T8a to T8e, T10, T3b, T11a, T11b) were each reviewed clean. The flip stays unmerged on
  `feat/117-m5-flip` until O1, M4 on main and the owner's go.
- The hosted sittings' harness (T10) runs on GitHub-hosted macOS runners. Sittings A and B passed placed (11-23).
- Sitting C went from pilot C to a judged split of three jobs and a judge. Its last full form found a real engine
  defect: the midSwitch count did not match the field. #616 fixed it on main, and the re-measure proved the fix on
  0.3.4: every cua midSwitch row states no count, and the vendor typed through every switch.
- C reads PASS. The owner accepted the five near-parity speed rows under #614 (1315), and acceptances 3, 4 and 7 have
  nothing failed. #612 ran clean and can close.

**What is not done.**
- (D is done: PASS on attempt 5, 46363838921, ruling 1328. Its first four attempts each stopped on a harness fault or,
  in attempt 4, a one-off unit test failure now spike #634; every fault is listed in the record's README.)
- A and B on the frozen head; E on the flip commit; F (T12 is not built); the flip shown live.
- #560, before the owner's sitting.
- The whole-branch review of feat, which the main session runs itself (1329).

**What went well.**
- Fixing the judging rules before the data, every time (1278, 1280, 1288, 1303), kept each verdict from being argued
  after the fact. When a run surprised, the rule to apply was already written.
- Proof runs (1248) let an engine fix be proven on its own cells without re-running ~410 others. A filtered n = 30
  re-measure answered speed questions that n = 3 could not.
- Keeping the hang diagnosis apart (the stop-time capture, 1282 to 1290) let a window-server hang (#615) be told from a
  cua stall. Otherwise the hang would have stood as a cua finding.

**What cost more than it should have.**
- Hosted-venue friction: the first-lane Korean composition, TextEdit's saved state and window frames, a key window
  that would not settle, alerts. It took most of the wave's runs (C to C-7, then the warm-up, the pristine put-back).
  A pilot per new venue behaviour, before a full sitting depends on it, was cheaper each time it was done.
- Speed at n = 3 kept producing misses that n = 30 reversed (getAXState, selectAll), or that stayed within the
  run-to-run noise. Judging speed at n = 3 at all is the open question for the next wave. The full runs' speed cells
  could be dropped in favour of the speed-extra cell's n = 30.
- An accepted miss's tight ratio bound (1287) failed on the very next n = 30, inside the record's own noise. 1308
  replaces it with the observed spread.

**For the next wave.**
- Run D as its own pilot. It has never touched a runner, and its first run will find what C's first runs found.
- Re-run A and B on the head the owner sits from.
- Land #560 before anything of the harness runs on the owner's Mac.
