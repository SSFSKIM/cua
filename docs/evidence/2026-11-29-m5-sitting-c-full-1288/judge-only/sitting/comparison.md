# Native matrix summary

Verdict: **FAIL**

Full matrix runs: 3 vendor, 3 cua (3 per side are the rule).
Device mode: shared (the default), recorded by every full run; hosted: 6 of 6 full runs.

## Blocking

- unicode: textedit/midSwitch/typeText.long failed on cua

## Missing proof (no verdict)

- 4 cell(s) do not qualify: fewer than 3 complete run pairs (NO VERDICT by cell)

## Owner options (not run; not part of the verdict)

- TextEdit launch under the engine: provable in a scratch macOS user if wanted (launch textedit/background/launch@finder): on the shared Mac its first observation's screenshot would capture the owner's restored TextEdit windows or, with none to restore, TextEdit's iCloud Open panel; isolating it would change the owner's TextEdit state

## For the owner

- speed: chrome/method.pressKey.tab missed the 10% beat (cua 5.5 ms against 17.6 ms, p95 27.6 against 24.2)
- speed: textedit/getAXState missed the 10% beat (cua 89.7 ms against 83.3 ms, p95 163.7 against 205.1)
- speed: textedit/getScreenshot missed the 10% beat (cua 100 ms against 98.8 ms, p95 171.4 against 183.4)
- speed: textedit/method.pressKey.selectAll missed the 10% beat (cua 17.3 ms against 13.4 ms, p95 22.7 against 29.3)
- speed: textedit/method.typeText.replace missed the 10% beat (cua 299.4 ms against 280.7 ms, p95 340.1 against 311.3)
- finding elements: parity on the resolved sum (the owner decides)

## Accepted misses (not blocking)

- speed: electron/method.paste.replace: accepted miss (#614, ruling 1287): cua 128.6 ms against 125.7 ms median, p95 142.5 against 177.2, n = 3 a side
- speed: textedit/method.paste.replace: accepted miss (#614, ruling 1287): cua 66.4 ms against 79.2 ms median, p95 150.2 against 142.1, n = 3 a side

## The three points

- **Speed**: 58 of 66 measured ops beat the vendor by at least 10% with p95 not worse; 2 accepted misses (not blocking); 5 missed (the owner's fork), 1 unmeasured or not qualified.
- **Finding elements**: parity; resolved targets vendor 29, cua 29 of 40.
- **Not interfering**: cua 99.2% (382/385), vendor 99.2% (382/385); cua route-4 actions outside accepted families: 0; declared for the owner: 0.
- **What changes for a user**: 1 declared departure(s) (R3).
- **Concurrent use and intervention**: 5 of 5 rows pass on cua (concurrent use and its sheet variant, intervention fires, the pre-action refusal).
- **Korean and Unicode**: 170 of 171 rows pass on cua; 54 perContext rows are not judged (below).
- **NO VERDICT**: 6 cua and 6 vendor sample(s) without a verdict; of them `alert` (an alert in front or key, or the alert guard's refusal): cua 0, vendor 0; `venue` (a frame split, or an input source the runner's setup could not enable, ruling 1189): cua 6, vendor 6; 4 of 417 cells do not qualify.

## By the lane that ran first (ruling 1226)

Run numbers by the lane that ran first: vendor first 2, cua first 1. Failed samples: 152 in vendor-first runs, 77 in cua-first runs; samples without a verdict: 224 and 112. Recorded, never judged.

| cell | engine | failed, vendor first | failed, cua first | no verdict, vendor first | no verdict, cua first |
|---|---|---|---|---|---|
| intervention textedit/intervention.fires | vendor | 2 | 1 | 0 | 0 |
| intervention textedit/intervention.preAction | vendor | 2 | 1 | 0 | 0 |
| launch electron/background/launch@finder | cua | 2 | 1 | 0 | 0 |
| launch electron/background/launch@finder | vendor | 2 | 1 | 0 | 0 |
| method chrome/background/drag.select@textedit | cua | 2 | 1 | 0 | 0 |
| method electron/frontmost/click.point | cua | 2 | 1 | 0 | 0 |
| method electron/frontmost/click.point | vendor | 2 | 1 | 0 | 0 |
| method openPanel/frontmost/typeText.search | cua | 0 | 0 | 2 | 1 |
| method openPanel/frontmost/typeText.search | vendor | 0 | 0 | 2 | 1 |
| speed textedit/method.panel.typeText.search | cua | 0 | 0 | 2 | 1 |
| speed textedit/method.panel.typeText.search | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/composing@textedit/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/composing@textedit/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/composing@textedit/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/composing@textedit/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/composing@textedit/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/composing@textedit/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/composing@textedit/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/korean/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.jamo | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/latin/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/midSwitch/typeText.long | vendor | 2 | 1 | 0 | 0 |
| unicode chrome/perContext@textedit/paste.acceptance4 | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.acceptance4 | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.combining | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.combining | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.emoji | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.emoji | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.hangul | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.hangul | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.jamo | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.jamo | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.kanji | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.kanji | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.latin | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.latin | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.lines | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.lines | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.mixed | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/paste.mixed | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.acceptance4 | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.acceptance4 | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.combining | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.combining | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.emoji | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.emoji | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.hangul | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.hangul | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.jamo | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.jamo | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.kanji | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.kanji | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.latin | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.latin | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.lines | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.lines | vendor | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.mixed | cua | 0 | 0 | 2 | 1 |
| unicode chrome/perContext@textedit/typeText.mixed | vendor | 0 | 0 | 2 | 1 |
| unicode electron/composing@textedit/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode electron/composing@textedit/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode electron/composing@textedit/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode electron/composing@textedit/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode electron/composing@textedit/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode electron/composing@textedit/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode electron/composing@textedit/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode electron/korean/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.jamo | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode electron/latin/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode electron/midSwitch/typeText.long | vendor | 2 | 1 | 0 | 0 |
| unicode electron/perContext@textedit/paste.acceptance4 | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.acceptance4 | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.combining | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.combining | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.emoji | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.emoji | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.hangul | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.hangul | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.jamo | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.jamo | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.kanji | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.kanji | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.latin | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.latin | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.lines | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.lines | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.mixed | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/paste.mixed | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.acceptance4 | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.acceptance4 | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.combining | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.combining | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.emoji | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.emoji | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.hangul | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.hangul | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.jamo | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.jamo | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.kanji | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.kanji | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.latin | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.latin | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.lines | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.lines | vendor | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.mixed | cua | 0 | 0 | 2 | 1 |
| unicode electron/perContext@textedit/typeText.mixed | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/composing@electron/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/composing@electron/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/composing@electron/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/composing@electron/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/composing@electron/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/composing@electron/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/composing@electron/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/korean/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.acceptance4 | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.combining | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.emoji | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.hangul | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.jamo | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.kanji | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.lines | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/latin/typeText.mixed | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/midSwitch/typeText.long | cua | 0 | 1 | 0 | 0 |
| unicode textedit/midSwitch/typeText.long | vendor | 2 | 1 | 0 | 0 |
| unicode textedit/perContext@electron/paste.acceptance4 | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.acceptance4 | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.combining | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.combining | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.emoji | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.emoji | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.hangul | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.hangul | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.jamo | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.jamo | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.kanji | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.kanji | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.latin | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.latin | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.lines | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.lines | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.mixed | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/paste.mixed | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.acceptance4 | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.acceptance4 | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.combining | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.combining | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.emoji | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.emoji | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.hangul | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.hangul | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.jamo | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.jamo | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.kanji | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.kanji | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.latin | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.latin | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.lines | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.lines | vendor | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.mixed | cua | 0 | 0 | 2 | 1 |
| unicode textedit/perContext@electron/typeText.mixed | vendor | 0 | 0 | 2 | 1 |

## Composing retries (ruling 1229)

A composing group whose check did not read the jamo redid its setup and re-posted, up to three attempts. By lane: vendor 3 retries in 2 group(s), 0 never composed; cua 0 retries in 0 group(s), 0 never composed. Recorded, never judged.

- **For the owner**: composing retries are lopsided: the vendor lane needed a retry in 2 groups (chrome@textedit, electron@textedit) and cua in none; each attempt records which path emptied the user window's field (the harness's write, or the lane's own engine where that did not read back empty), so read the attempts' records (meta.unicode.readings: emptiedBy, and marked text around the emptying) before taking it for the venue's.

Each attempt's field was emptied by the harness's own Accessibility write (ruling 1229(b)), or by the lane's engine where that write did not read back empty: vendor 12 by the harness, 0 by the engine, 0 by neither, the engine's own emptying tried on 0; cua 9 by the harness, 0 by the engine, 0 by neither, the engine's own emptying tried on 0.

| group | engine | runs | runs retried | retries | never composed | attempts emptied by the harness | by the engine | by neither | engine fallbacks tried |
|---|---|---|---|---|---|---|---|---|---|
| chrome@textedit | cua | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| chrome@textedit | vendor | 3 | 1 | 1 | 0 | 4 | 0 | 0 | 0 |
| electron@textedit | cua | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| electron@textedit | vendor | 3 | 2 | 2 | 0 | 5 | 0 | 0 | 0 |
| textedit@electron | cua | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |
| textedit@electron | vendor | 3 | 0 | 0 | 0 | 3 | 0 | 0 | 0 |

## Warm-up (ruling 1278)

Before its first judged row each lane typed once into each text venue its run brought up, and composed once in each web field before that field's first Korean row, each through its own engine as a harness cell; the harness's own Accessibility write then put the field back (the web fields emptied, TextEdit's document restored), once more when the first did not hold. Recorded, never judged: a step that failed makes no row invalid, and only a fixture the harness could not put back stops its run. Each warm-up is listed under the job that recorded it.

| engine | run | job | lane | step | cell | field put back |
|---|---|---|---|---|---|---|
| vendor | 1 | full run | first | textedit typeText | ok, 90 ms | restored |
| vendor | 1 | full run | first | chrome typeText | ok, 61 ms | emptied |
| vendor | 1 | full run | first | electron typeText | ok, 60 ms | emptied |
| vendor | 1 | full run | first | chrome composition | ok, 16 ms, composed partial | emptied; Korean again |
| vendor | 1 | full run | first | electron composition | ok, 13 ms, composed partial | emptied; Korean again |
| cua | 1 | full run | second | textedit typeText | ok, 117 ms | restored |
| cua | 1 | full run | second | chrome typeText | ok, 104 ms | emptied |
| cua | 1 | full run | second | electron typeText | ok, 73 ms | emptied |
| cua | 1 | full run | second | chrome composition | ok, 22 ms, composed complete | emptied; Korean again |
| cua | 1 | full run | second | electron composition | ok, 6 ms, composed complete | emptied; Korean again |
| vendor | 2 | full run | second | textedit typeText | ok, 108 ms | restored |
| vendor | 2 | full run | second | chrome typeText | ok, 102 ms | emptied |
| vendor | 2 | full run | second | electron typeText | ok, 57 ms | emptied |
| vendor | 2 | full run | second | chrome composition | ok, 9 ms, composed complete | emptied; Korean again |
| vendor | 2 | full run | second | electron composition | ok, 11 ms, composed complete | emptied; Korean again |
| cua | 2 | full run | first | textedit typeText | ok, 220 ms | restored |
| cua | 2 | full run | first | chrome typeText | ok, 149 ms | emptied |
| cua | 2 | full run | first | electron typeText | ok, 131 ms | emptied |
| cua | 2 | full run | first | chrome composition | ok, 12 ms, composed partial | emptied; Korean again |
| cua | 2 | full run | first | electron composition | ok, 11 ms, composed partial | emptied; Korean again |
| vendor | 3 | full run | first | textedit typeText | ok, 85 ms | restored |
| vendor | 3 | full run | first | chrome typeText | ok, 49 ms | emptied |
| vendor | 3 | full run | first | electron typeText | ok, 62 ms | emptied |
| vendor | 3 | full run | first | chrome composition | ok, 25 ms, composed partial | emptied; Korean again |
| vendor | 3 | full run | first | electron composition | ok, 17 ms, composed partial | emptied; Korean again |
| cua | 3 | full run | second | textedit typeText | ok, 218 ms | restored |
| cua | 3 | full run | second | chrome typeText | ok, 72 ms | emptied |
| cua | 3 | full run | second | electron typeText | ok, 72 ms | emptied |
| cua | 3 | full run | second | chrome composition | ok, 30 ms, composed complete | emptied; Korean again |
| cua | 3 | full run | second | electron composition | ok, 27 ms, composed complete | emptied; Korean again |

## R3's control before the launch rows (ruling 1278 (a))

Fix (a) posts the witness's positive control before the launch rows, which quit the Electron fixture. Whether it held: **held**: in a run where both lanes ran electron/background/launch@finder through the Electron fixture's teardown and took a textedit/concurrent.sheet@electron sample, and on every lane that did, the witness's Electron control was seen and no sheet sample was invalid for an unseen control. Recorded, never judged.

| engine | run | exercised | launch row through the fixture's teardown | sheet samples taken | Electron control seen | sheet samples invalid for an unseen control | not exercised because |
|---|---|---|---|---|---|---|---|
| vendor | 1 | yes | yes | 1 | yes | 0 | - |
| cua | 1 | yes | yes | 1 | yes | 0 | - |
| vendor | 2 | yes | yes | 1 | yes | 0 | - |
| cua | 2 | yes | yes | 1 | yes | 0 | - |
| vendor | 3 | yes | yes | 1 | yes | 0 | - |
| cua | 3 | yes | yes | 1 | yes | 0 | - |

## Evidence by job (ruling 1228)

Each run's cells come from its full run's job, but those a filtered rerun replaced, both lanes together (./combine.mjs).

- run 1: job 46204340204 attempt 2
- run 2: job 46204340204 attempt 1
- run 3: job 46204340204 attempt 1

## Runners by run (sitting C split into jobs, ruling 1228)

Each run's pair stood on one runner; the runs did not need to.

- run 1: macos27 20261123.0387.2, run 46204340204 attempt 2, VM 63fc641a-d47a-4713-b53f-e5d238ec651a; macOS 27.0.1 (26A434)
- run 2: macos27 20261123.0387.2, run 46204340204 attempt 1, VM dbe58de4-04db-443e-adef-f7652edbdbf8; macOS 27.0.1 (26A434)
- run 3: macos27 20261123.0387.2, run 46204340204 attempt 1, VM fbcf2501-0e78-42d0-be56-135a599c92f2; macOS 27.0.1 (26A434)

## Speed (in-cell ms)

### textedit

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| getAXState | 83.3 | 205.1 | 89.7 | 163.7 | +7.7% | **no** |
| getScreenshot | 98.8 | 183.4 | 100.0 | 171.4 | +1.2% | **no** |
| listApps | 18.8 | 46.7 | 11.0 | 21.3 | -41.4% | yes |
| method.click.control | 822.8 | 943.2 | 128.1 | 131.9 | -84.4% | yes |
| method.click.element | 765.6 | 830.2 | 33.3 | 59.4 | -95.6% | yes |
| method.click.invalidIndex | 36.2 | 41.5 | 3.2 | 3.9 | -91.2% | yes |
| method.drag.select | 103.6 | 141.7 | 14.9 | 24.2 | -85.6% | yes |
| method.getAXState.tree | 252.8 | 283.7 | 106.3 | 209.4 | -58% | yes |
| method.listApps.running | 20.9 | 33.5 | 9.6 | 16.3 | -54.1% | yes |
| method.panel.click.cancel | 957.0 | 1025.2 | 252.0 | 284.3 | -73.7% | yes |
| method.panel.getAXState.panel | 6093.8 | 7224.7 | 3978.4 | 4633.9 | -34.7% | yes |
| method.panel.pressKey.escape | 10.2 | 10.2 | 10.4 | 10.4 | +2.5% | not qualified |
| method.paste.replace | 79.2 | 142.1 | 66.4 | 150.2 | -16.2% | accepted miss (#614, ruling 1287) |
| method.performSecondaryAction.down | 518.3 | 549.9 | 9.8 | 17.9 | -98.1% | yes |
| method.pressKey.selectAll | 13.4 | 29.3 | 17.3 | 22.7 | +29.7% | **no** |
| method.savePanel.pressKey.escape | 11.5 | 15.1 | 7.3 | 11.6 | -36.8% | yes |
| method.savePanel.setValue.name | 476.0 | 478.0 | 14.2 | 21.5 | -97% | yes |
| method.scroll.down | 820.3 | 843.2 | 37.7 | 38.2 | -95.4% | yes |
| method.selectText.line | 70.7 | 73.1 | 19.9 | 28.7 | -71.8% | yes |
| method.selectText.notText | 13.4 | 20.1 | 7.5 | 9.3 | -43.9% | yes |
| method.setValue.document | 744.0 | 811.4 | 41.8 | 77.2 | -94.4% | yes |
| method.setValue.notSettable | 439.2 | 470.2 | 9.2 | 12.1 | -97.9% | yes |
| method.typeText.replace | 280.7 | 311.3 | 299.4 | 340.1 | +6.7% | **no** |

- method.panel.pressKey.escape (diagnostic, not counted): every eligible reading, partial runs included: vendor median 10.2, p95 10.2 (1); cua median 10.4, p95 10.4 (1); would beat: no

### finder

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| getAXState | 691.3 | 798.7 | 240.1 | 398.1 | -65.3% | yes |
| getScreenshot | 711.0 | 886.3 | 288.6 | 413.8 | -59.4% | yes |
| listApps | 17.6 | 25.8 | 9.3 | 20.8 | -46.9% | yes |
| method.click.row | 234.8 | 271.6 | 12.1 | 17.1 | -94.8% | yes |
| method.getAXState.tree | 813.8 | 909.9 | 204.8 | 329.9 | -74.8% | yes |
| method.listApps.running | 25.1 | 27.1 | 8.7 | 10.5 | -65.4% | yes |
| method.performSecondaryAction.down | 1090.0 | 1116.1 | 31.0 | 36.7 | -97.2% | yes |
| method.pressKey.down | 14.6 | 16.6 | 9.1 | 10.9 | -37.5% | yes |
| method.scroll.down | 7919.0 | 8808.7 | 794.7 | 824.8 | -90% | yes |
| method.selectText.notText | 20.8 | 34.7 | 5.8 | 11.1 | -71.9% | yes |
| method.typeText.typeSelect | 116.1 | 116.4 | 36.4 | 44.9 | -68.6% | yes |

### chrome

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| getAXState | 187.2 | 303.6 | 85.9 | 132.7 | -54.1% | yes |
| getScreenshot | 211.9 | 285.6 | 99.0 | 187.0 | -53.3% | yes |
| listApps | 18.1 | 29.1 | 7.9 | 20.1 | -56.2% | yes |
| method.click.apply | 314.9 | 325.2 | 9.1 | 13.0 | -97.1% | yes |
| method.click.checkbox | 529.1 | 534.1 | 13.5 | 14.5 | -97.5% | yes |
| method.click.pointerdown | 319.5 | 386.5 | 18.5 | 25.5 | -94.2% | yes |
| method.drag.select | 50.7 | 90.0 | 19.7 | 23.3 | -61.1% | yes |
| method.getAXState.tree | 191.7 | 253.1 | 64.1 | 106.4 | -66.6% | yes |
| method.listApps.running | 29.2 | 29.6 | 7.4 | 14.9 | -74.8% | yes |
| method.paste.replace | 232.3 | 248.1 | 108.3 | 239.5 | -53.4% | yes |
| method.pressKey.tab | 17.6 | 24.2 | 5.5 | 27.6 | -68.8% | **no** |
| method.selectText.name | 253.7 | 257.6 | 7.4 | 11.9 | -97.1% | yes |
| method.selectText.notText | 16.7 | 18.7 | 3.9 | 10.7 | -76.7% | yes |
| method.setValue.name | 256.8 | 260.4 | 11.3 | 25.9 | -95.6% | yes |
| method.setValue.notSettable | 746.6 | 750.5 | 10.0 | 12.8 | -98.7% | yes |
| method.typeText.replace | 338.6 | 371.5 | 164.4 | 307.7 | -51.4% | yes |

### electron

| op | vendor median | vendor p95 | cua median | cua p95 | change | beat |
|---|---|---|---|---|---|---|
| getAXState | 96.9 | 141.1 | 45.1 | 67.8 | -53.5% | yes |
| getScreenshot | 111.5 | 182.2 | 54.4 | 92.4 | -51.2% | yes |
| listApps | 17.7 | 34.0 | 9.5 | 14.0 | -46.5% | yes |
| method.click.button | 481.4 | 575.0 | 27.8 | 29.2 | -94.2% | yes |
| method.click.point | 249.7 | 379.8 | 17.9 | 36.9 | -92.8% | yes |
| method.click.pointerdown | 757.7 | 774.0 | 21.1 | 32.0 | -97.2% | yes |
| method.click.selection | 290.7 | 366.5 | 19.5 | 26.2 | -93.3% | yes |
| method.drag.select | 42.3 | 62.6 | 15.0 | 24.2 | -64.5% | yes |
| method.getAXState.tree | 119.5 | 135.4 | 29.5 | 37.3 | -75.3% | yes |
| method.listApps.running | 27.8 | 39.8 | 7.0 | 7.5 | -75% | yes |
| method.paste.replace | 125.7 | 177.2 | 128.6 | 142.5 | +2.3% | accepted miss (#614, ruling 1287) |
| method.pressKey.tab | 16.1 | 22.5 | 8.4 | 11.2 | -47.5% | yes |
| method.selectText.text | 243.4 | 245.1 | 6.2 | 27.7 | -97.5% | yes |
| method.setValue.notSettable | 692.5 | 708.1 | 7.6 | 8.1 | -98.9% | yes |
| method.setValue.text | 288.4 | 312.8 | 172.1 | 265.3 | -40.3% | yes |
| method.typeText.replace | 360.7 | 371.4 | 261.4 | 262.1 | -27.5% | yes |

## Finding elements

| scene | vendor resolved | cua resolved | vendor titled share | cua titled share | vendor ID count | cua ID count |
|---|---|---|---|---|---|---|
| textedit | 5/10 | 5/10 | 0.4561 | 0.4561 | 1 | 1 |
| finder | 4/10 | 4/10 | 0.3465 | 0.3465 | 2 | 2 |
| chrome | 10/10 | 10/10 | 0.7813 | 0.7813 | 0 | 0 |
| electron | 10/10 | 10/10 | 0.7857000000000001 | 0.7857000000000001 | 0 | 0 |

## Not interfering

The background, launch, concurrent-use and behind-a-user-window Unicode rows with a verdict, by the oracle (the front app, the top window, the focus, activations, the route).

- cua: 99.2% (382/385); failed: electron/background/launch@finder (top window changed, a target window left above the user window); electron/background/launch@finder (top window changed, a target window left above the user window); electron/background/launch@finder (top window changed, a target window left above the user window)
- vendor: 99.2% (382/385); failed: electron/background/launch@finder (top window changed, a target window left above the user window); electron/background/launch@finder (top window changed, a target window left above the user window); electron/background/launch@finder (top window changed, a target window left above the user window)

- User windows to the top (ruling 1221): chrome cua waited 45, raised 0, raise failed 0; chrome vendor waited 45, raised 0, raise failed 0; electron cua waited 0, raised 24, raise failed 0; electron vendor waited 0, raised 24, raise failed 0; finder cua waited 87, raised 0, raise failed 0; finder vendor waited 48, raised 39, raise failed 0; textedit cua waited 39, raised 27, raise failed 0; textedit vendor waited 39, raised 27, raise failed 0; not ok after a raise: vendor textedit/intervention.fires, vendor textedit/intervention.fires, vendor textedit/intervention.fires.
- R3's witness (ruling 1225): the control seen in 6 of 6 runs; 0 row(s) NO VERDICT on it.
- electron/background/launch@finder: both engines failed; nothing of the person's moved (a target window above the user's): the venue's, not judged on its recorded evidence (below) (rulings 1219 and 1222)

## What changes for a user

The places where cua refuses or answers unconfirmed where the vendor answered ok (R3), each declared with its Decision Log entry; nothing else can be here.

- method chrome/background/drag.select@textedit: the vendor answered ok, cua refused ("Google Chrome for Testing's web page does not accept a background click") in 3 sample(s); known capability difference: the vendor made the selection cleanly in 3 of 3 runs, TextEdit front and key throughout; Decision Log, 2026-11-05, #282 (shared mode, item 6): a drag into a background Chromium web area is never posted, refused as backgroundClickRefused; the background-drag study, #591 (ruling 1228)

Known capability differences no matrix cell exercises (report text, never judged):

- type_text with no focused element: cua answers typeUnconfirmed (noFocusedElement) where the vendor answers ok: cua does not vouch for typing it cannot place (#597, P3, deferred; ruling 1247). No matrix cell exercises it: report text, never judged.

## Not judged

What a ruling put out of the judged matrix: it runs and is reported, and counts as neither pass nor fail, nor as missing proof. Each entry names its reason and its ticket or the recorded evidence it rests on (ruling 1222); one with neither is missing proof instead. For rows, cua ok/valid, then the vendor's; "not recorded" where that lane has no sample of the row, which is distinct from an invalid sample.

### perContext

out of M5's judged matrix (ruling 1119, #185): a stored per-context preference does not show live behaviour, and establishing it would mean focusing each window, which non-interference forbids

Ticket: #577.

Of the invalid samples, `venue` (an input source the runner's setup could not enable, ruling 1189, or the sources enabled and the per-context context not reading Korean after its reactivation, #577): cua 162, vendor 162.

| row | cua ok | vendor ok |
|---|---|---|
| chrome/perContext@textedit/paste.acceptance4 | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.combining | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.emoji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.hangul | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.jamo | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.kanji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.latin | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.lines | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/paste.mixed | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.acceptance4 | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.combining | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.emoji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.hangul | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.jamo | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.kanji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.latin | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.lines | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| chrome/perContext@textedit/typeText.mixed | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.acceptance4 | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.combining | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.emoji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.hangul | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.jamo | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.kanji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.latin | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.lines | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/paste.mixed | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.acceptance4 | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.combining | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.emoji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.hangul | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.jamo | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.kanji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.latin | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.lines | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| electron/perContext@textedit/typeText.mixed | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.acceptance4 | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.combining | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.emoji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.hangul | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.jamo | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.kanji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.latin | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.lines | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/paste.mixed | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.acceptance4 | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.combining | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.emoji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.hangul | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.jamo | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.kanji | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.latin | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.lines | 0/0 (+3 invalid) | 0/0 (+3 invalid) |
| textedit/perContext@electron/typeText.mixed | 0/0 (+3 invalid) | 0/0 (+3 invalid) |

### openPanelSearch

out of M5's judged matrix (ruling 1222): typeText into the Open panel's search field is a known product defect, #588, run and reported until it is fixed

Ticket: #588.

| row | cua ok | vendor ok |
|---|---|---|
| openPanel/frontmost/typeText.search | 0/0 (+3 invalid) | 0/0 (+3 invalid) |

### openPanelSearchTiming

out of M5's judged matrix (ruling 1235): typeText into the Open panel's search field is #588's known defect; neither engine does the op, so its timing has nothing to compare

Ticket: #588.

| row | cua ok | vendor ok |
|---|---|---|
| textedit/method.panel.typeText.search | 0/0 (+3 invalid) | 0/0 (+3 invalid) |

### savePanelNameTiming

out of M5's judged matrix (ruling 1231): the Save sheet name case's timing stays unmeasured: filtered reruns record no timing; the vendor's prepare failed in the base

Ticket: #592.

| row | cua ok | vendor ok |
|---|---|---|
| textedit/method.savePanel.typeText.name | 3/3 | 3/3 |

### Shared not-interfering failures

Cells where a cua sample failed not interfering with its own paired vendor sample (rulings 1219 and 1222): a product defect both engines share, with its ticket, or the venue's, on the evidence recorded.

| row | reason | ticket or evidence | samples |
|---|---|---|---|
| electron/background/launch@finder | cua failed not interfering with its paired vendor sample, and nothing of the person's moved (a target window above the user's): the venue's (rulings 1219 and 1222) | evidence: cua run 1 sample 1: electron/background/launch@finder's interference.windowOrder.after; vendor run 1 sample 1: electron/background/launch@finder's interference.windowOrder.after; cua run 2 sample 2: electron/background/launch@finder's interference.windowOrder.after; vendor run 2 sample 2: electron/background/launch@finder's interference.windowOrder.after; cua run 3 sample 3: electron/background/launch@finder's interference.windowOrder.after; vendor run 3 sample 3: electron/background/launch@finder's interference.windowOrder.after | 3 |

## NO VERDICT by cell

Each judged cell with a sample without a verdict, or with fewer than 3 complete run pairs (the triple's requirement: runs whose pair is one proof, both sides holding the planned samples, every one with a verdict), which does not qualify and is missing proof. A sample without a verdict is never a pass and never a fail. Its causes: unread, front/key readings missing (hosted) or unread, or the alert guard could not read the alert windows' bounds; activation, the activate step did not take front and key; alert, an app other than the cell's front or key (an alert), or the alert guard refused the cell unsent (an alert over the run's window, or holding the front or key); venue, the run's vendor and cua runs did not stand on one frame (ruling 1169): no sample of that run, on either side, is judged; or an input source the row selects that the runner's setup could not enable (ruling 1189), or a hosted runner's per-context preference read malformed, a baseline no restore could put back, so nothing was written; keyWindow, a click or key cell refused unsent because its scene's app did not hold the window the cell acts in as its own key window (ruling 1169's addition); ownerInput, off a GitHub-hosted runner, the owner's input source or per-context preference was not the row's, and the harness never changes them there (ruling 1188); ownerSitting, a pointer cell on the Open panel a hosted runner left unsent, the panel's x clamped short of the strip left of the capture alerts: the owner's sitting judges it (ruling 1203); invalid, the harness's own invalid reason; unmeasured, a speed or finding sample not measured (no numeric duration); unpaired, no vendor sample with a verdict from the same eligible run (ruling 1116); for speed and finding, outside the complete run pairs; vendorStopped, a cua sample judged against the vendor's whose vendor sample was never run, the vendor's run having stopped part-way before it (ruling 1214): the missing proof is the vendor's, never cua's failure; reference, the vendor's sample of the run could not be the reference (ruling 1168's pointerdown cell: the vendor's click did not raise the count by exactly one). Vendor and cua runs are each side's runs every sample of which has a verdict (diagnostics); by run, the samples with a verdict of the samples the run holds.

| cell | verdict | complete pairs | vendor runs | cua runs | vendor by run | cua by run | vendor no verdict | cua no verdict | qualifies |
|---|---|---|---|---|---|---|---|---|---|
| method openPanel/frontmost/pressKey.escape | **no verdict** | 1 of 3 | 1 | 1 | r1 1/1, r2 0/1, r3 0/1 | r1 1/1, r2 0/1, r3 0/1 | venue 2 | venue 2 | no |
| method openPanel/background/getAXState.panel@finder | **no verdict** | 2 of 3 | 2 | 2 | r1 1/1, r2 0/1, r3 1/1 | r1 1/1, r2 0/1, r3 1/1 | venue 1 | venue 1 | no |
| method openPanel/background/click.cancel@finder | **no verdict** | 2 of 3 | 2 | 2 | r1 1/1, r2 0/1, r3 1/1 | r1 1/1, r2 0/1, r3 1/1 | venue 1 | venue 1 | no |
| speed textedit/method.panel.pressKey.escape | **no verdict** | 1 of 3 | 1 | 1 | r1 1/1, r2 0/1, r3 0/1 | r1 1/1, r2 0/1, r3 0/1 | venue 2 | venue 2 | no |

## Methods

| method | textedit | finder | chrome | electron | openPanel | savePanel | windowless |
|---|---|---|---|---|---|---|---|
| get_app_state | F better / B better | F better / B better | F better / B better | F better / B better | F better / B no verdict | n/a | B better |
| list_apps | F better / B better | F better / B better | F better / B better | F better / B better | n/a | n/a | n/a |
| click | F better / B better | F better / B better | F better / B better | F better / B better | F better / B no verdict | n/a | n/a |
| drag | F better / B better | n/a | F better / B declared | F better / B better | n/a | n/a | n/a |
| paste | F better / B better | n/a | F better / B better | F better / B better | n/a | n/a | n/a |
| perform_secondary_action | F better / B better | F better / B better | n/a | n/a | n/a | n/a | n/a |
| press_key | F better / B better | F better / B better | F better / B better | F better / B better | F no verdict | F better | n/a |
| scroll | F better / B better | F better / B better | n/a | n/a | n/a | n/a | n/a |
| select_text | F better / B better | F better / B better | F better / B better | F better / B better | n/a | n/a | n/a |
| set_value | F better / B better | n/a | F better / B better | F better / B better | n/a | F better | n/a |
| type_text | F better / B better | F better / B better | F better / B better | F better / B better | not run | F better | n/a |

F: frontmost regime (the vendor's outcome is the reference, sample for sample); B: background regime (the fixture's ground truth). n/a: no meaningful target on that scene, on both engines:

- finder set_value: a value written into a file's name field renames a run file, and the scene's other cases and targets read those names
- finder drag: a drag in Finder's list moves run files or starts a rubber band whose outcome follows the pointer's path
- finder paste: Finder pastes files, not text, into a folder
- chrome scroll: the scene page fits its window: nothing to scroll
- chrome perform_secondary_action: no control on the scene page advertises a secondary action (the window's Raise would reorder it over the user's)
- electron scroll: the fixture's list of six fits its box: nothing to scroll
- electron perform_secondary_action: no control in the fixture advertises a secondary action
- openPanel list_apps: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel drag: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel paste: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel perform_secondary_action: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel scroll: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel select_text: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- openPanel set_value: the Open panel is observed, searched for a token no file matches, closed by Escape and by its Cancel; it lists the owner's files, so nothing in its listing is selected, scrolled or written
- savePanel get_app_state: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel list_apps: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel click: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel drag: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel paste: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel perform_secondary_action: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel scroll: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- savePanel select_text: the Save sheet's cells are its Escape, its name field's typing (ruling 1196) and its name field's setValue (ruling 1204); it is never saved
- windowless list_apps: an app with no window refuses its observation, so no element exists for any other method
- windowless click: an app with no window refuses its observation, so no element exists for any other method
- windowless drag: an app with no window refuses its observation, so no element exists for any other method
- windowless paste: an app with no window refuses its observation, so no element exists for any other method
- windowless perform_secondary_action: an app with no window refuses its observation, so no element exists for any other method
- windowless press_key: an app with no window refuses its observation, so no element exists for any other method
- windowless scroll: an app with no window refuses its observation, so no element exists for any other method
- windowless select_text: an app with no window refuses its observation, so no element exists for any other method
- windowless set_value: an app with no window refuses its observation, so no element exists for any other method
- windowless type_text: an app with no window refuses its observation, so no element exists for any other method

| row | verdict | vendor ok | cua ok | vendor route | cua route |
|---|---|---|---|---|---|
| chrome/background/click.apply@textedit | equal | 3/3 | 3/3 | - | 3 |
| chrome/background/click.checkbox@textedit | equal | 3/3 | 3/3 | - | 3 |
| chrome/background/drag.select@textedit | declared | 3/3 | 0/3 | - | 3 |
| chrome/background/getAXState.tree@textedit | equal | 3/3 | 3/3 | - | - |
| chrome/background/listApps.running@textedit | equal | 3/3 | 3/3 | - | - |
| chrome/background/paste.replace@textedit | equal | 3/3 | 3/3 | - | paste |
| chrome/background/pressKey.tab@textedit | equal | 3/3 | 3/3 | - | 2' |
| chrome/background/selectText.name@textedit | equal | 3/3 | 3/3 | - | 3 |
| chrome/background/selectText.notText@textedit | equal | 3/3 | 3/3 | - | 1 |
| chrome/background/setValue.name@textedit | equal | 3/3 | 3/3 | - | 3 |
| chrome/background/setValue.notSettable@textedit | equal | 3/3 | 3/3 | - | 1 |
| chrome/background/typeText.replace@textedit | equal | 3/3 | 3/3 | - | 2' |
| chrome/frontmost/click.apply | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/click.checkbox | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/click.pointerdown | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/drag.select | equal | 3/3 | 3/3 | - | 3 |
| chrome/frontmost/getAXState.tree | equal | 3/3 | 3/3 | - | - |
| chrome/frontmost/listApps.running | equal | 3/3 | 3/3 | - | - |
| chrome/frontmost/paste.replace | equal | 3/3 | 3/3 | - | paste |
| chrome/frontmost/pressKey.tab | equal | 3/3 | 3/3 | - | 2' |
| chrome/frontmost/selectText.name | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/selectText.notText | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/setValue.name | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/setValue.notSettable | equal | 3/3 | 3/3 | - | 1 |
| chrome/frontmost/typeText.replace | equal | 3/3 | 3/3 | - | 2' |
| electron/background/click.button@finder | equal | 3/3 | 3/3 | - | 3 |
| electron/background/drag.select@finder | equal | 3/3 | 3/3 | - | 3 |
| electron/background/getAXState.tree@finder | equal | 3/3 | 3/3 | - | - |
| electron/background/listApps.running@finder | equal | 3/3 | 3/3 | - | - |
| electron/background/paste.replace@finder | equal | 3/3 | 3/3 | - | paste |
| electron/background/pressKey.tab@finder | equal | 3/3 | 3/3 | - | 2' |
| electron/background/selectText.text@finder | equal | 3/3 | 3/3 | - | 3 |
| electron/background/setValue.notSettable@finder | equal | 3/3 | 3/3 | - | 1 |
| electron/background/setValue.text@finder | equal | 3/3 | 3/3 | - | 1 |
| electron/background/typeText.replace@finder | equal | 3/3 | 3/3 | - | 2' |
| electron/frontmost/click.button | equal | 3/3 | 3/3 | - | 1 |
| electron/frontmost/click.point | equal | 0/3 | 0/3 | - | 3 |
| electron/frontmost/click.pointerdown | equal | 3/3 | 3/3 | - | 1 |
| electron/frontmost/click.selection | equal | 3/3 | 3/3 | - | 2' |
| electron/frontmost/drag.select | equal | 3/3 | 3/3 | - | 3 |
| electron/frontmost/getAXState.tree | equal | 3/3 | 3/3 | - | - |
| electron/frontmost/listApps.running | equal | 3/3 | 3/3 | - | - |
| electron/frontmost/paste.replace | equal | 3/3 | 3/3 | - | paste |
| electron/frontmost/pressKey.tab | equal | 3/3 | 3/3 | - | 2' |
| electron/frontmost/selectText.text | equal | 3/3 | 3/3 | - | 1 |
| electron/frontmost/setValue.notSettable | equal | 3/3 | 3/3 | - | 1 |
| electron/frontmost/setValue.text | equal | 3/3 | 3/3 | - | 1 |
| electron/frontmost/typeText.replace | equal | 3/3 | 3/3 | - | 2' |
| finder/background/click.row@electron | equal | 3/3 | 3/3 | - | 3 |
| finder/background/click.row@textedit | equal | 3/3 | 3/3 | - | 3 |
| finder/background/getAXState.tree@electron | equal | 3/3 | 3/3 | - | - |
| finder/background/getAXState.tree@textedit | equal | 3/3 | 3/3 | - | - |
| finder/background/listApps.running@electron | equal | 3/3 | 3/3 | - | - |
| finder/background/listApps.running@textedit | equal | 3/3 | 3/3 | - | - |
| finder/background/performSecondaryAction.down@electron | equal | 3/3 | 3/3 | - | 3 |
| finder/background/performSecondaryAction.down@textedit | equal | 3/3 | 3/3 | - | 3 |
| finder/background/pressKey.down@electron | equal | 3/3 | 3/3 | - | 2' |
| finder/background/pressKey.down@textedit | equal | 3/3 | 3/3 | - | 2' |
| finder/background/scroll.down@electron | equal | 3/3 | 3/3 | - | 2' |
| finder/background/scroll.down@textedit | equal | 3/3 | 3/3 | - | 2' |
| finder/background/selectText.notText@electron | equal | 3/3 | 3/3 | - | 1 |
| finder/background/selectText.notText@textedit | equal | 3/3 | 3/3 | - | 1 |
| finder/background/typeText.typeSelect@electron | equal | 3/3 | 3/3 | - | 2' |
| finder/background/typeText.typeSelect@textedit | equal | 3/3 | 3/3 | - | 2' |
| finder/frontmost/click.row | equal | 3/3 | 3/3 | - | 3 |
| finder/frontmost/getAXState.tree | equal | 3/3 | 3/3 | - | - |
| finder/frontmost/listApps.running | equal | 3/3 | 3/3 | - | - |
| finder/frontmost/performSecondaryAction.down | equal | 3/3 | 3/3 | - | 1 |
| finder/frontmost/pressKey.down | equal | 3/3 | 3/3 | - | 2' |
| finder/frontmost/scroll.down | equal | 3/3 | 3/3 | - | 2' |
| finder/frontmost/selectText.notText | equal | 3/3 | 3/3 | - | 1 |
| finder/frontmost/typeText.typeSelect | equal | 3/3 | 3/3 | - | 2' |
| openPanel/background/click.cancel@finder | **no verdict** | 2/2 (+1 no verdict) | 2/2 (+1 no verdict) | - | 3 |
| openPanel/background/getAXState.panel@finder | **no verdict** | 2/2 (+1 no verdict) | 2/2 (+1 no verdict) | - | - |
| openPanel/frontmost/click.cancel | equal | 3/3 | 3/3 | - | 1 |
| openPanel/frontmost/getAXState.panel | equal | 3/3 | 3/3 | - | - |
| openPanel/frontmost/pressKey.escape | **no verdict** | 1/1 (+2 no verdict) | 1/1 (+2 no verdict) | - | 2' |
| savePanel/frontmost/pressKey.escape | equal | 3/3 | 3/3 | - | 2' |
| savePanel/frontmost/setValue.name | equal | 3/3 | 3/3 | - | 1 |
| savePanel/frontmost/typeText.name | equal | 3/3 | 3/3 | - | 2' |
| textedit/background/click.control@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/click.control@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/click.element@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/click.element@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/click.invalidIndex@chrome | equal | 3/3 | 3/3 | - | - |
| textedit/background/click.invalidIndex@finder | equal | 3/3 | 3/3 | - | - |
| textedit/background/drag.select@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/drag.select@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/getAXState.tree@chrome | equal | 3/3 | 3/3 | - | - |
| textedit/background/getAXState.tree@finder | equal | 3/3 | 3/3 | - | - |
| textedit/background/listApps.running@chrome | equal | 3/3 | 3/3 | - | - |
| textedit/background/listApps.running@finder | equal | 3/3 | 3/3 | - | - |
| textedit/background/paste.replace@chrome | equal | 3/3 | 3/3 | - | paste |
| textedit/background/paste.replace@finder | equal | 3/3 | 3/3 | - | paste |
| textedit/background/performSecondaryAction.down@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/performSecondaryAction.down@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/pressKey.selectAll@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/pressKey.selectAll@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/scroll.down@chrome | equal | 3/3 | 3/3 | - | 2' |
| textedit/background/scroll.down@finder | equal | 3/3 | 3/3 | - | 2' |
| textedit/background/selectText.line@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/selectText.line@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/selectText.notText@chrome | equal | 3/3 | 3/3 | - | 1 |
| textedit/background/selectText.notText@finder | equal | 3/3 | 3/3 | - | 1 |
| textedit/background/setValue.document@chrome | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/setValue.document@finder | equal | 3/3 | 3/3 | - | 3 |
| textedit/background/setValue.notSettable@chrome | equal | 3/3 | 3/3 | - | 1 |
| textedit/background/setValue.notSettable@finder | equal | 3/3 | 3/3 | - | 1 |
| textedit/background/typeText.replace@chrome | equal | 3/3 | 3/3 | - | 2' |
| textedit/background/typeText.replace@finder | equal | 3/3 | 3/3 | - | 2' |
| textedit/frontmost/click.control | equal | 3/3 | 3/3 | - | 1 |
| textedit/frontmost/click.element | equal | 3/3 | 3/3 | - | 3 |
| textedit/frontmost/click.invalidIndex | equal | 3/3 | 3/3 | - | - |
| textedit/frontmost/drag.select | equal | 3/3 | 3/3 | - | 3 |
| textedit/frontmost/getAXState.tree | equal | 3/3 | 3/3 | - | - |
| textedit/frontmost/listApps.running | equal | 3/3 | 3/3 | - | - |
| textedit/frontmost/paste.replace | equal | 3/3 | 3/3 | - | paste |
| textedit/frontmost/performSecondaryAction.down | equal | 3/3 | 3/3 | - | 1 |
| textedit/frontmost/pressKey.selectAll | equal | 3/3 | 3/3 | - | 2' |
| textedit/frontmost/scroll.down | equal | 3/3 | 3/3 | - | 2' |
| textedit/frontmost/selectText.line | equal | 3/3 | 3/3 | - | 1 |
| textedit/frontmost/selectText.notText | equal | 3/3 | 3/3 | - | 1 |
| textedit/frontmost/setValue.document | equal | 3/3 | 3/3 | - | 1 |
| textedit/frontmost/setValue.notSettable | equal | 3/3 | 3/3 | - | 1 |
| textedit/frontmost/typeText.replace | equal | 3/3 | 3/3 | - | 2' |
| windowless/background/getAXState.noWindow@finder | equal | 3/3 | 3/3 | - | - |

## Launch path

| row | verdict | vendor ok | cua ok |
|---|---|---|---|
| electron/background/launch@finder | equal | 3/3 | 3/3 |

## Concurrent use and intervention

Each row against its own outcome (the user's keystroke kept, userIntervened, the refusal); the vendor's recorded beside it.

| row | verdict | vendor ok | cua ok |
|---|---|---|---|
| chrome/concurrent@textedit | equal | 3/3 | 3/3 |
| finder/concurrent@textedit | equal | 3/3 | 3/3 |
| textedit/concurrent.sheet@electron | equal | 3/3 | 3/3 |
| textedit/intervention.fires | better | 0/3 | 3/3 |
| textedit/intervention.preAction | better | 0/3 | 3/3 |

## Korean and Unicode

Each field's cell: cua ok/valid, then the vendor's; a cua row that failed is marked. Read back by SHA-256 against the text expected: the string sent, and for pressKey r k, rk under Latin and 가 under Korean 2-Set (ruling 1119).

### latin

| row | textedit | chrome | electron |
|---|---|---|---|
| paste.acceptance4 | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.combining | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.emoji | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.hangul | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.jamo | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.kanji | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.latin | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.lines | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.mixed | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| pressKey.rk | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.acceptance4 | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.combining | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.emoji | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.hangul | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.jamo | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.kanji | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.latin | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.lines | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.mixed | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |

### midSwitch

| row | textedit | chrome | electron |
|---|---|---|---|
| typeText.long | **2/3** · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |

### korean

| row | textedit | chrome | electron |
|---|---|---|---|
| paste.acceptance4 | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.combining | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.emoji | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.hangul | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.jamo | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.kanji | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.latin | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.lines | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.mixed | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| pressKey.rk | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.acceptance4 | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.combining | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.emoji | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.hangul | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.jamo | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.kanji | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.latin | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.lines | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.mixed | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |

### composing (user window: chrome@textedit, electron@textedit, textedit@electron)

| row | textedit | chrome | electron |
|---|---|---|---|
| paste.acceptance4 | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.combining | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.emoji | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.hangul | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.jamo | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.kanji | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.latin | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.lines | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| paste.mixed | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.acceptance4 | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.combining | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.emoji | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.hangul | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.jamo | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.kanji | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.latin | 3/3 · 3/3 | 3/3 · 3/3 | 3/3 · 3/3 |
| typeText.lines | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |
| typeText.mixed | 3/3 · 0/3 | 3/3 · 0/3 | 3/3 · 0/3 |

