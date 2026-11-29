# see-covered (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 1.6 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| active | dom-query | 2 | 0 | 1.4 | 36.8 | 36.8 | 36.8 | 0 | 0 |
| active | locator-query | 2 | 0 | 1.7 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| active | locator-attr | 2 | 0 | 0.9 | 1.1 | 1.1 | 1.1 | 0 | 0 |
| active | click-move | 2 | 0 | 5003.7 | 5005.0 | 5005.0 | 5005.0 | 2 | 2 |
| inactive | evaluate | 2 | 0 | 1.3 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 0.8 | 1.6 | 1.6 | 1.6 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 1.1 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 0.9 | 1.0 | 1.0 | 1.0 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5002.9 | 5006.4 | 5006.4 | 5006.4 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 1.5 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 0.9 | 1.0 | 1.0 | 1.0 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 1.1 | 1.2 | 1.2 | 1.2 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 0.8 | 0.8 | 0.8 | 0.8 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5003.8 | 5004.0 | 5004.0 | 5004.0 | 2 | 2 |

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
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2653 |
| quiet-0 | active | hidden | True | 0 | [] | 3 | 2654 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2654 |
| after-rounds | active | hidden | True | 0 | [] | 3 | 2743 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2742 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2742 |
visibility log active: [[124, 'visible'], [2697, 'hidden']] lifecycle []
visibility log win2: [[14, 'visible'], [1274, 'hidden']] lifecycle []
visibility log inactive: [[8, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:21:00.529Z active click-move 5005 ms ok=True round 1 gap 0 
2026-11-29T16:21:05.540Z inactive click-move 5003 ms ok=True round 1 gap 0 
2026-11-29T16:21:10.549Z win2 click-move 5004 ms ok=True round 1 gap 0 
2026-11-29T16:21:15.629Z active click-move 5004 ms ok=True round 2 gap 50 
2026-11-29T16:21:20.640Z inactive click-move 5006 ms ok=True round 2 gap 50 
2026-11-29T16:21:25.649Z win2 click-move 5004 ms ok=True round 2 gap 50 
