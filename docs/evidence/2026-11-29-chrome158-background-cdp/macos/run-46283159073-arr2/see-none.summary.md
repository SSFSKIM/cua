# see-none (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 2.5 | 7.3 | 7.3 | 7.3 | 0 | 0 |
| active | dom-query | 2 | 0 | 5.6 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| active | locator-query | 2 | 0 | 2.7 | 5.5 | 5.5 | 5.5 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.1 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| active | click-move | 2 | 0 | 2.8 | 19.2 | 19.2 | 19.2 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 1.7 | 17.4 | 17.4 | 17.4 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.8 | 6.7 | 6.7 | 6.7 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 4.3 | 5.2 | 5.2 | 5.2 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 2.5 | 6.1 | 6.1 | 6.1 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5020.8 | 5098.6 | 5098.6 | 5098.6 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 6.6 | 10.0 | 10.0 | 10.0 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 3.1 | 70.4 | 70.4 | 70.4 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 3.5 | 26.5 | 26.5 | 26.5 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.5 | 41.6 | 41.6 | 41.6 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5.4 | 33.2 | 33.2 | 33.2 | 0 | 0 |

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
| quiet-0 | active | visible | True | 119 | [3, 8, 22, 39, 56, 73] | 40 | 2006 |
| quiet-0 | win2 | visible | False | 118 | [5, 20, 38, 55, 71, 89] | 40 | 2004 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2813 |
| after-rounds | win2 | visible | True | 122 | [1, 8, 27, 41, 57, 74] | 40 | 2008 |
| after-rounds | active | visible | True | 122 | [1, 7, 26, 41, 57, 74] | 40 | 2008 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2225 |
visibility log win2: [[44, 'visible']] lifecycle []
visibility log active: [[488, 'visible']] lifecycle []
visibility log inactive: [[35, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:24:10.570Z inactive click-move 5021 ms ok=True round 1 gap 0 
2026-11-29T16:24:15.843Z inactive click-move 5099 ms ok=True round 2 gap 50 
