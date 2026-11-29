# see-covered-chrome (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 3.2 | 14.8 | 14.8 | 14.8 | 0 | 0 |
| active | dom-query | 2 | 0 | 2.0 | 3.8 | 3.8 | 3.8 | 0 | 0 |
| active | locator-query | 2 | 0 | 2.7 | 4.1 | 4.1 | 4.1 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.7 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| active | click-move | 2 | 0 | 3.9 | 9.6 | 9.6 | 9.6 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 3.8 | 4.0 | 4.0 | 4.0 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 2.6 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 2.1 | 10.4 | 10.4 | 10.4 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.4 | 3.8 | 3.8 | 3.8 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5025.1 | 5084.0 | 5084.0 | 5084.0 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 9.0 | 9.2 | 9.2 | 9.2 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 2.7 | 4.1 | 4.1 | 4.1 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 8.5 | 12.2 | 12.2 | 12.2 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 4.1 | 6.8 | 6.8 | 6.8 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5020.4 | 5048.4 | 5048.4 | 5048.4 | 2 | 2 |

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
| quiet-0 | active | visible | True | 121 | [2, 12, 29, 46, 64, 80] | 40 | 2012 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2841 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2844 |
| after-rounds | active | visible | True | 107 | [2, 17, 34, 51, 85, 86] | 39 | 2001 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2369 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2370 |
visibility log active: [[118, 'visible']] lifecycle []
visibility log inactive: [[16, 'hidden']] lifecycle []
visibility log win2: [[17, 'visible'], [1141, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:25:34.528Z inactive click-move 5025 ms ok=True round 1 gap 0 
2026-11-29T16:25:39.580Z win2 click-move 5020 ms ok=True round 1 gap 0 
2026-11-29T16:25:44.882Z inactive click-move 5084 ms ok=True round 2 gap 50 
2026-11-29T16:25:49.963Z win2 click-move 5048 ms ok=True round 2 gap 50 
