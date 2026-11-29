# see-covered (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 2.4 | 11.3 | 11.3 | 11.3 | 0 | 0 |
| active | dom-query | 2 | 0 | 3.5 | 107.5 | 107.5 | 107.5 | 0 | 0 |
| active | locator-query | 2 | 0 | 5.2 | 11.7 | 11.7 | 11.7 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.4 | 2.8 | 2.8 | 2.8 | 0 | 0 |
| active | click-move | 2 | 0 | 5008.2 | 5012.4 | 5012.4 | 5012.4 | 2 | 2 |
| inactive | evaluate | 2 | 0 | 5.7 | 14.7 | 14.7 | 14.7 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.9 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 1.6 | 8.7 | 8.7 | 8.7 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.2 | 3.1 | 3.1 | 3.1 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5026.6 | 5035.1 | 5035.1 | 5035.1 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 8.3 | 19.5 | 19.5 | 19.5 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 3.1 | 6.3 | 6.3 | 6.3 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 3.0 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.3 | 2.6 | 2.6 | 2.6 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5020.6 | 5020.7 | 5020.7 | 5020.7 | 2 | 2 |

window changes: none

arrangement covered: held at every check: True
  after-arrange: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-round-1: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-rounds: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-press: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
press test (covered): the page saw the click: True; the arrangement after it: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x5; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x3; renderer nice -10 pri 4 threads [] x5; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2910 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2910 |
| quiet-0 | active | hidden | True | 0 | [] | 3 | 2912 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2390 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2388 |
| after-rounds | active | hidden | True | 0 | [] | 3 | 2389 |
visibility log win2: [[23, 'visible'], [1333, 'hidden']] lifecycle []
visibility log inactive: [[14, 'hidden']] lifecycle []
visibility log active: [[121, 'visible'], [2790, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:24:40.590Z active click-move 5012 ms ok=True round 1 gap 0 
2026-11-29T16:24:45.629Z inactive click-move 5027 ms ok=True round 1 gap 0 
2026-11-29T16:24:50.690Z win2 click-move 5021 ms ok=True round 1 gap 0 
2026-11-29T16:24:55.833Z active click-move 5008 ms ok=True round 2 gap 50 
2026-11-29T16:25:00.901Z inactive click-move 5035 ms ok=True round 2 gap 50 
2026-11-29T16:25:05.960Z win2 click-move 5021 ms ok=True round 2 gap 50 
