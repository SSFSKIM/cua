# see-none (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 1.7 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| active | dom-query | 2 | 0 | 1.0 | 163.0 | 163.0 | 163.0 | 0 | 0 |
| active | locator-query | 2 | 0 | 1.3 | 11.6 | 11.6 | 11.6 | 0 | 0 |
| active | locator-attr | 2 | 0 | 0.9 | 3.6 | 3.6 | 3.6 | 0 | 0 |
| active | click-move | 2 | 0 | 1.2 | 119.8 | 119.8 | 119.8 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 1.0 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 0.8 | 3.0 | 3.0 | 3.0 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 1.1 | 3.6 | 3.6 | 3.6 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 0.8 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5007.1 | 5029.0 | 5029.0 | 5029.0 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 1.7 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 1.1 | 1.4 | 1.4 | 1.4 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 1.3 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 0.8 | 1.0 | 1.0 | 1.0 | 0 | 0 |
| win2 | click-move | 2 | 0 | 1.2 | 1.8 | 1.8 | 1.8 | 0 | 0 |

window changes: none

arrangement none: held at every check: True
  after-arrange: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-round-1: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-rounds: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-press: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
press test (none): the page saw the click: True; the arrangement after it: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 106 | [2, 9, 26, 43, 59, 75] | 39 | 2010 |
| quiet-0 | win2 | visible | False | 106 | [2, 8, 25, 42, 58, 74] | 39 | 2009 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2740 |
| after-rounds | win2 | visible | True | 121 | [1, 11, 27, 45, 64, 77] | 40 | 2011 |
| after-rounds | active | visible | True | 122 | [1, 11, 28, 45, 64, 77] | 40 | 2011 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2379 |
visibility log win2: [[66, 'visible']] lifecycle []
visibility log active: [[269, 'visible']] lifecycle []
visibility log inactive: [[12, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:20:32.940Z inactive click-move 5029 ms ok=True round 1 gap 0 
2026-11-29T16:20:38.047Z inactive click-move 5007 ms ok=True round 2 gap 50 
