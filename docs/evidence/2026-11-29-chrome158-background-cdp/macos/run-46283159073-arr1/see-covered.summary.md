# see-covered (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 6.1 | 6.5 | 6.5 | 6.5 | 0 | 0 |
| active | dom-query | 2 | 0 | 2.4 | 111.5 | 111.5 | 111.5 | 0 | 0 |
| active | locator-query | 2 | 0 | 4.0 | 41.3 | 41.3 | 41.3 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.8 | 45.0 | 45.0 | 45.0 | 0 | 0 |
| active | click-move | 2 | 0 | 5006.2 | 5054.7 | 5054.7 | 5054.7 | 2 | 2 |
| inactive | evaluate | 2 | 0 | 3.8 | 25.0 | 25.0 | 25.0 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 2.3 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 3.5 | 3.6 | 3.6 | 3.6 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.4 | 1.6 | 1.6 | 1.6 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5014.7 | 5015.8 | 5015.8 | 5015.8 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 3.9 | 17.2 | 17.2 | 17.2 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 2.5 | 3.0 | 3.0 | 3.0 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 3.4 | 6.5 | 6.5 | 6.5 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 2.0 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5022.8 | 5109.2 | 5109.2 | 5109.2 | 2 | 2 |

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
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2250 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2246 |
| quiet-0 | active | hidden | True | 0 | [] | 3 | 2258 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2193 |
| after-rounds | active | hidden | True | 0 | [] | 3 | 2194 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2195 |
visibility log inactive: [[19, 'hidden']] lifecycle []
visibility log active: [[136, 'visible'], [3165, 'hidden']] lifecycle []
visibility log win2: [[37, 'visible'], [1513, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:19:52.680Z active click-move 5055 ms ok=True round 1 gap 0 
2026-11-29T16:19:57.759Z inactive click-move 5016 ms ok=True round 1 gap 0 
2026-11-29T16:20:02.795Z win2 click-move 5023 ms ok=True round 1 gap 0 
2026-11-29T16:20:07.917Z active click-move 5006 ms ok=True round 2 gap 50 
2026-11-29T16:20:12.945Z inactive click-move 5015 ms ok=True round 2 gap 50 
2026-11-29T16:20:18.087Z win2 click-move 5109 ms ok=True round 2 gap 50 
