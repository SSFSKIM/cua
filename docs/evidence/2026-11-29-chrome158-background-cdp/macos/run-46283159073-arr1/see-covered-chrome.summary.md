# see-covered-chrome (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 3.0 | 4.0 | 4.0 | 4.0 | 0 | 0 |
| active | dom-query | 2 | 0 | 1.5 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| active | locator-query | 2 | 0 | 1.6 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.0 | 1.2 | 1.2 | 1.2 | 0 | 0 |
| active | click-move | 2 | 0 | 3.3 | 14.2 | 14.2 | 14.2 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 5.1 | 8.5 | 8.5 | 8.5 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.7 | 4.5 | 4.5 | 4.5 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 2.6 | 10.5 | 10.5 | 10.5 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.4 | 7.5 | 7.5 | 7.5 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5010.3 | 5029.2 | 5029.2 | 5029.2 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 4.6 | 9.4 | 9.4 | 9.4 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 2.0 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 2.7 | 3.2 | 3.2 | 3.2 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.1 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5006.3 | 5006.8 | 5006.8 | 5006.8 | 2 | 2 |

window changes: none

arrangement covered-chrome: held at every check: True
  after-arrange: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-round-1: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-rounds: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-press: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
press test (covered-chrome): the page saw the click: True; the arrangement after it: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 117 | [3, 10, 28, 44, 60, 78] | 40 | 2011 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2063 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2064 |
| after-rounds | active | visible | True | 119 | [5, 19, 35, 53, 69, 85] | 40 | 2002 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2652 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2654 |
visibility log active: [[72, 'visible']] lifecycle []
visibility log inactive: [[12, 'hidden']] lifecycle []
visibility log win2: [[24, 'visible'], [1205, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:20:47.502Z inactive click-move 5029 ms ok=True round 1 gap 0 
2026-11-29T16:20:52.527Z win2 click-move 5006 ms ok=True round 1 gap 0 
2026-11-29T16:20:57.641Z inactive click-move 5010 ms ok=True round 2 gap 50 
2026-11-29T16:21:02.662Z win2 click-move 5007 ms ok=True round 2 gap 50 
