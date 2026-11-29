# arr-none-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 1.4 | 37.2 | 45.0 | 46.6 | 0 | 0 |
| active | dom-query | 60 | 0 | 0.8 | 38.7 | 46.6 | 51.2 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.0 | 34.4 | 45.3 | 48.4 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.6 | 1.4 | 9.9 | 10.5 | 0 | 0 |
| active | click-move | 60 | 0 | 0.9 | 1.4 | 4.7 | 22.0 | 0 | 0 |
| active | frames-2 | 6 | 0 | 37.7 | 60.5 | 65.8 | 65.8 | 0 | 0 |
| active | wheel | 6 | 0 | 17.3 | 33.6 | 37.6 | 37.6 | 0 | 0 |
| active | screenshot | 6 | 0 | 48.2 | 100.7 | 112.6 | 112.6 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 64.8 | 108.3 | 542.5 | 996.7 | 2 | 0 |
| inactive | dom-query | 60 | 0 | 120.5 | 208.1 | 414.9 | 1195.3 | 3 | 1 |
| inactive | locator-query | 60 | 0 | 109.4 | 136.3 | 730.3 | 4142.3 | 3 | 1 |
| inactive | locator-attr | 60 | 0 | 103.2 | 125.7 | 827.7 | 1229.1 | 3 | 1 |
| inactive | click-move | 60 | 0 | 214.8 | 318.4 | 551.8 | 2121.8 | 8 | 1 |
| inactive | frames-2 | 6 | 0 | 179.5 | 246.5 | 268.8 | 268.8 | 1 | 0 |
| inactive | wheel | 6 | 0 | 243.6 | 322.4 | 337.9 | 337.9 | 3 | 0 |
| inactive | screenshot | 6 | 0 | 237.2 | 251.6 | 303.3 | 303.3 | 2 | 0 |
| win2 | evaluate | 60 | 0 | 4.6 | 34.8 | 39.0 | 44.7 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 0.9 | 34.3 | 41.6 | 50.4 | 0 | 0 |
| win2 | locator-query | 60 | 0 | 1.1 | 23.4 | 45.8 | 47.4 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 0.7 | 2.3 | 38.1 | 40.4 | 0 | 0 |
| win2 | click-move | 60 | 0 | 0.9 | 4.4 | 28.6 | 50.0 | 0 | 0 |
| win2 | frames-2 | 6 | 0 | 10.6 | 34.3 | 47.9 | 47.9 | 0 | 0 |
| win2 | wheel | 6 | 0 | 17.0 | 17.9 | 32.3 | 32.3 | 0 | 0 |
| win2 | screenshot | 6 | 0 | 46.6 | 98.3 | 120.2 | 120.2 | 0 | 0 |

window changes: none

screenshots by route, per cell: active screencast 6; inactive screencast 6; win2 screencast 6
two-frame waits cut at the 5 s cap, per cell: active 0/6, inactive 0/6, win2 0/6

arrangement none: held at every check: True
  after-arrange: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-round-1: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-rounds: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-frames: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-press: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
press test (none): the page saw the click: False; the arrangement after it: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | win2 | visible | True | 97 | [1, 21, 41, 57, 78, 96] | 40 | 2022 |
| quiet-0 | active | visible | True | 97 | [1, 21, 41, 57, 79, 96] | 40 | 2022 |
| quiet-0 | inactive | visible | True | 5 | [984, 1194, 1298, 1699, 3200] | 7 | 3200 |
| after-rounds | active | visible | True | 109 | [0, 5, 29, 61, 79, 92] | 40 | 2005 |
| after-rounds | win2 | visible | True | 108 | [0, 5, 29, 61, 78, 91] | 40 | 2005 |
| after-rounds | inactive | visible | True | 33 | [110, 223, 329, 329, 433, 433] | 19 | 2006 |
| frame-round-1 | active | visible | True | 107 | [0, 20, 36, 59, 76, 92] | 40 | 2003 |
| frame-round-1 | win2 | visible | True | 108 | [3, 20, 36, 59, 80, 92] | 40 | 2003 |
| frame-round-1 | inactive | visible | True | 34 | [107, 107, 314, 418, 418, 523] | 18 | 2008 |
| frame-round-6 | active | visible | True | 117 | [0, 16, 33, 54, 67, 81] | 40 | 2009 |
| frame-round-6 | win2 | visible | True | 118 | [16, 33, 54, 67, 71, 81] | 40 | 2009 |
| frame-round-6 | inactive | visible | True | 36 | [103, 103, 212, 213, 321, 426] | 19 | 2030 |
visibility log active: [[195, 'visible']] lifecycle []
visibility log win2: [[21, 'visible']] lifecycle []
visibility log inactive: [[11, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:31:59.734Z inactive evaluate 542 ms ok=True round 1 gap 0 
2026-11-29T16:32:00.929Z inactive dom-query 1195 ms ok=True round 1 gap 0 
2026-11-29T16:32:01.660Z inactive locator-query 730 ms ok=True round 1 gap 0 
2026-11-29T16:32:02.889Z inactive locator-attr 1229 ms ok=True round 1 gap 0 
2026-11-29T16:32:05.011Z inactive click-move 2122 ms ok=True round 1 gap 0 
2026-11-29T16:32:06.164Z inactive evaluate 997 ms ok=True round 2 gap 50 
2026-11-29T16:32:06.579Z inactive dom-query 415 ms ok=True round 2 gap 50 
2026-11-29T16:32:07.256Z inactive locator-query 677 ms ok=True round 2 gap 50 
2026-11-29T16:32:07.776Z inactive locator-attr 520 ms ok=True round 2 gap 50 
2026-11-29T16:32:10.608Z inactive click-move 279 ms ok=True round 4 gap 1000 
2026-11-29T16:32:39.607Z inactive click-move 318 ms ok=True round 23 gap 250 
2026-11-29T16:32:48.791Z inactive locator-query 4142 ms ok=True round 25 gap 3000 
2026-11-29T16:32:49.619Z inactive locator-attr 828 ms ok=True round 25 gap 3000 
2026-11-29T16:32:50.041Z inactive click-move 422 ms ok=True round 25 gap 3000 
2026-11-29T16:32:50.923Z inactive click-move 332 ms ok=True round 26 gap 0 
2026-11-29T16:32:51.890Z inactive click-move 552 ms ok=True round 27 gap 50 
2026-11-29T16:33:30.017Z inactive click-move 320 ms ok=True round 52 gap 50 
2026-11-29T16:33:31.092Z inactive click-move 345 ms ok=True round 53 gap 250 
2026-11-29T16:33:36.703Z inactive dom-query 302 ms ok=True round 56 gap 0 
2026-11-29T16:33:50.144Z inactive wheel 322 ms ok=True round 2 gap 0 
2026-11-29T16:33:50.865Z inactive frames-2 269 ms ok=True round 3 gap 0 
2026-11-29T16:33:51.376Z inactive screenshot 303 ms ok=True round 3 gap 0 
2026-11-29T16:33:52.980Z inactive wheel 314 ms ok=True round 5 gap 0 
2026-11-29T16:33:53.977Z inactive wheel 338 ms ok=True round 6 gap 0 
2026-11-29T16:33:54.229Z inactive screenshot 252 ms ok=True round 6 gap 0 
