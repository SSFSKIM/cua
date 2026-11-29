# see-minimized (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 1.4 | 1.4 | 1.4 | 1.4 | 0 | 0 |
| active | dom-query | 2 | 0 | 0.9 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| active | locator-query | 2 | 0 | 1.2 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| active | locator-attr | 2 | 0 | 0.8 | 1.0 | 1.0 | 1.0 | 0 | 0 |
| active | click-move | 2 | 0 | 1.0 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 1.0 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.1 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 1.1 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 0.8 | 1.6 | 1.6 | 1.6 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5004.1 | 5009.6 | 5009.6 | 5009.6 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 1.9 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 1.6 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 2.0 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 0.8 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5004.4 | 5004.9 | 5004.9 | 5004.9 | 2 | 2 |

window changes: none

arrangement minimized: held at every check: True
  after-arrange: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-round-1: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-rounds: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-press: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
press test (minimized): the page saw the click: True; the arrangement after it: held=True (Chrome says minimized; 1 Chrome window(s) on screen)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [0, 12, 28, 43, 60, 78] | 40 | 2010 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2426 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2428 |
| after-rounds | active | visible | True | 121 | [0, 9, 27, 43, 62, 77] | 40 | 2014 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2770 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2769 |
visibility log active: [[91, 'visible']] lifecycle []
visibility log inactive: [[12, 'hidden']] lifecycle []
visibility log win2: [[21, 'visible'], [690, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:22:36.511Z inactive click-move 5010 ms ok=True round 1 gap 0 
2026-11-29T16:22:41.525Z win2 click-move 5004 ms ok=True round 1 gap 0 
2026-11-29T16:22:46.615Z inactive click-move 5004 ms ok=True round 2 gap 50 
2026-11-29T16:22:51.627Z win2 click-move 5005 ms ok=True round 2 gap 50 
