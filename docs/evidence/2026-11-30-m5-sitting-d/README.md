# Sitting D (#117 M5), hosted: PASS

The record is attempt 5, run [46363838921](https://github.com/SSFSKIM/cua/actions/runs/46363838921), at 0b3517151
on the xcode-27 image (`m5-sittings.yml`, sitting `d`, form `full`, flipped `false`). Its verdict is in
`attempt-5-46363838921/sitting/sitting.md`: 10 PASS, 0 FAIL, 0 NO VERDICT, 0 OWNER, 0 PENDING. Ruling 1328 closes D on
this record. Against ruling 1309's criteria:

- accept-native: items 1–8 and 10–13 all PASS (`sitting/acceptance.json`); item 1's npm suite ran with every skip
  declared under ruling 1316 (1).
- verify-cua PASS. verify-vendor PASS and attested.
- #216's approval cycles PASS, 20 of 20.
- T3b's staged onboarding PASS. none refused Accessibility, with its steps. accessibility refused Screen Recording,
  with its steps. screenRecording recovered through the product's relaunch. full answered, with intervention on.
  Under ruling 1316 (3) the cells after stage none were sent while the engine's own Accessibility prompt
  (com.apple.accessibility.universalAccessAuthWarn, ruling 1324) held the key clear of TextEdit; each carries its
  `keyException`.
- textedit-down's cleanup PASS.

## The attempts

Each attempt's artifact `m5-sitting-d-full-1` is kept whole in its directory. The engine tarball (`m5-sittings-engine`)
is not. The artifact digest is GitHub's, of the uploaded zip.

| attempt | run | commit | verdict | artifact digest | what stopped it |
|---|---|---|---|---|---|
| 1 | 46308221812 | 7d7dddf97 | FAIL | sha256:9738f03b2fb9cbc73ae9625b0148ebfa4be315b8c5d9b068a4a5cb60073882ce | harness faults fixed under 1227: git ls-files cut at 1 MiB, a 300 s suite bound, a replayd alert over TextEdit |
| 2 | 46329433396 | 6fbbf45e5 | FAIL | sha256:fd0dd0398f1ac5eff682ee74c4cf88d8e0f5d6592ffaaaff9bb2489033077595 | undeclared skips; item 5's quit step; the engine's Accessibility prompt holding the key (ruling 1316) |
| 3 | 46351431401 | 1b248eda8 | NO VERDICT | sha256:a93673f998c23780e24068cd1ae71256d0c1c897b78098452cb7535b90e41119 | onboarding only: the prompt's bundle id differed from the one 1316's exception matched (fixed in 65397ac96) |
| 4 | 46357158311 | 1f304870a | FAIL | sha256:c31cad5372ca24e0b8bd7af20b5392edfd3ab042fb23afd670c14233a88c8592 | one npm test, supervisor.test.mjs:100, failure text withheld (ruling 1326; spike #634) |
| 5 | 46363838921 | 0b3517151 | PASS | sha256:1f6a1dd15d325a1fa0acfab0ca33fe57c381fd4786e0d90cf56de76ed61fbd44 | |

## Digests and the privacy scrub (ruling 1328)

`digests.sha256` lists the sha256 of every file as downloaded from its run's artifact. The privacy scan
(`node scripts/accept/privacy.mjs --counts` with #632's eight rules, and the retired `scan.sh` rules by hand) found
nothing to scrub in these trees. The retired rules' only matches are the runner's own home (`/Users/runner`), the
engine's bundle id (`io.github.ssfskim.cua.engine`) and the word "tailnet" in a check's description. So every file is
committed exactly as the sitting produced it. The produced and committed digests are the same, and no file has a row
in the scrub table:

| path | digest as produced | digest as committed | rules that changed it |
|---|---|---|---|
| (none) | | | |
