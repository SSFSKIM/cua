# see-covered-chrome (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 1.7 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| active | dom-query | 2 | 0 | 1.5 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| active | locator-query | 2 | 0 | 1.6 | 2.2 | 2.2 | 2.2 | 0 | 0 |
| active | locator-attr | 2 | 0 | 0.9 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| active | click-move | 2 | 0 | 1.5 | 3.2 | 3.2 | 3.2 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 1.3 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.0 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 1.8 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.3 | 1.6 | 1.6 | 1.6 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5005.0 | 5007.1 | 5007.1 | 5007.1 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 2.8 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 1.5 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 1.9 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.0 | 1.9 | 1.9 | 1.9 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5004.0 | 5005.3 | 5005.3 | 5005.3 | 2 | 2 |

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
| quiet-0 | active | visible | True | 121 | [0, 17, 33, 49, 66, 86] | 40 | 2002 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2766 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2767 |
| after-rounds | active | visible | True | 122 | [1, 12, 29, 45, 62, 79] | 40 | 2012 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2745 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2745 |
visibility log active: [[84, 'visible']] lifecycle []
visibility log inactive: [[10, 'hidden']] lifecycle []
visibility log win2: [[14, 'visible'], [1129, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:21:53.508Z inactive click-move 5007 ms ok=True round 1 gap 0 
2026-11-29T16:21:58.547Z win2 click-move 5005 ms ok=True round 1 gap 0 
2026-11-29T16:22:03.639Z inactive click-move 5005 ms ok=True round 2 gap 50 
2026-11-29T16:22:08.655Z win2 click-move 5004 ms ok=True round 2 gap 50 
