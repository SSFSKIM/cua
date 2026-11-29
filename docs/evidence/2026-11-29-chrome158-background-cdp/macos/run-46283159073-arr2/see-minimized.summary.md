# see-minimized (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 2.3 | 9.3 | 9.3 | 9.3 | 0 | 0 |
| active | dom-query | 2 | 0 | 2.2 | 2.8 | 2.8 | 2.8 | 0 | 0 |
| active | locator-query | 2 | 0 | 2.5 | 3.2 | 3.2 | 3.2 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.2 | 1.2 | 1.2 | 1.2 | 0 | 0 |
| active | click-move | 2 | 0 | 2.5 | 19.9 | 19.9 | 19.9 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 2.5 | 14.1 | 14.1 | 14.1 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.3 | 6.7 | 6.7 | 6.7 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 1.7 | 4.0 | 4.0 | 4.0 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.6 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5008.5 | 5078.2 | 5078.2 | 5078.2 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 3.7 | 6.8 | 6.8 | 6.8 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 3.6 | 6.8 | 6.8 | 6.8 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 3.9 | 5.1 | 5.1 | 5.1 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.6 | 4.5 | 4.5 | 4.5 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5006.2 | 5009.2 | 5009.2 | 5009.2 | 2 | 2 |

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
| quiet-0 | active | visible | True | 121 | [2, 18, 38, 51, 68, 85] | 40 | 2001 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2230 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2234 |
| after-rounds | active | visible | True | 121 | [1, 13, 30, 46, 62, 80] | 40 | 2002 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2618 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2618 |
visibility log active: [[190, 'visible']] lifecycle []
visibility log win2: [[21, 'visible'], [747, 'hidden']] lifecycle []
visibility log inactive: [[39, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:26:20.518Z inactive click-move 5008 ms ok=True round 1 gap 0 
2026-11-29T16:26:25.542Z win2 click-move 5009 ms ok=True round 1 gap 0 
2026-11-29T16:26:30.726Z inactive click-move 5078 ms ok=True round 2 gap 50 
2026-11-29T16:26:35.757Z win2 click-move 5006 ms ok=True round 2 gap 50 
