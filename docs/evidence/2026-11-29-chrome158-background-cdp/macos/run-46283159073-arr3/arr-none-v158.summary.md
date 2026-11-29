# arr-none-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 1.4 | 39.6 | 45.2 | 45.8 | 0 | 0 |
| active | dom-query | 60 | 0 | 0.8 | 36.8 | 41.1 | 44.4 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.0 | 43.4 | 50.6 | 53.6 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 1.7 | 4.7 | 8.9 | 0 | 0 |
| active | click-move | 60 | 0 | 1.0 | 1.3 | 2.0 | 15.8 | 0 | 0 |
| active | frames-2 | 6 | 0 | 10.2 | 32.9 | 61.7 | 61.7 | 0 | 0 |
| active | wheel | 6 | 0 | 17.1 | 19.2 | 58.3 | 58.3 | 0 | 0 |
| active | screenshot | 6 | 0 | 105.0 | 128.9 | 166.6 | 166.6 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 56.9 | 192.1 | 294.2 | 4596.4 | 2 | 1 |
| inactive | dom-query | 60 | 0 | 120.2 | 166.1 | 421.8 | 438.4 | 2 | 0 |
| inactive | locator-query | 60 | 0 | 108.1 | 213.8 | 244.4 | 1387.7 | 1 | 1 |
| inactive | locator-attr | 60 | 0 | 103.3 | 161.3 | 436.5 | 841.2 | 3 | 0 |
| inactive | click-move | 60 | 0 | 220.4 | 324.7 | 435.7 | 1521.4 | 13 | 1 |
| inactive | frames-2 | 6 | 0 | 211.7 | 324.3 | 329.2 | 329.2 | 3 | 0 |
| inactive | wheel | 6 | 0 | 319.0 | 325.2 | 335.7 | 335.7 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 269.2 | 318.6 | 319.0 | 319.0 | 4 | 0 |
| win2 | evaluate | 60 | 0 | 13.2 | 37.9 | 44.5 | 52.7 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 1.0 | 36.8 | 40.9 | 43.0 | 0 | 0 |
| win2 | locator-query | 60 | 0 | 1.0 | 5.6 | 36.1 | 48.7 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 0.6 | 1.5 | 3.7 | 39.0 | 0 | 0 |
| win2 | click-move | 60 | 0 | 0.9 | 1.8 | 4.7 | 8.8 | 0 | 0 |
| win2 | frames-2 | 6 | 0 | 13.1 | 26.1 | 45.3 | 45.3 | 0 | 0 |
| win2 | wheel | 6 | 0 | 17.0 | 17.4 | 32.0 | 32.0 | 0 | 0 |
| win2 | screenshot | 6 | 0 | 44.0 | 44.4 | 104.1 | 104.1 | 0 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [10, 24, 42, 59, 76, 92] | 40 | 2008 |
| quiet-0 | win2 | visible | True | 121 | [10, 24, 41, 58, 76, 92] | 40 | 2008 |
| quiet-0 | inactive | visible | True | 16 | [531, 533, 635, 636, 740, 741] | 12 | 2129 |
| after-rounds | active | visible | True | 122 | [1, 10, 26, 43, 59, 76] | 40 | 2013 |
| after-rounds | win2 | visible | True | 122 | [1, 10, 26, 43, 59, 76] | 40 | 2013 |
| after-rounds | inactive | visible | True | 36 | [1, 105, 105, 211, 211, 313] | 19 | 2001 |
| frame-round-1 | win2 | visible | True | 121 | [4, 21, 37, 54, 74, 91] | 40 | 2004 |
| frame-round-1 | active | visible | True | 122 | [0, 4, 21, 37, 54, 75] | 40 | 2004 |
| frame-round-1 | inactive | visible | True | 33 | [107, 108, 214, 214, 321, 321] | 18 | 2149 |
| frame-round-6 | win2 | visible | True | 120 | [16, 28, 44, 61, 77, 94] | 40 | 2011 |
| frame-round-6 | active | visible | True | 122 | [8, 17, 28, 44, 61, 78] | 40 | 2011 |
| frame-round-6 | inactive | visible | True | 35 | [2, 106, 106, 213, 213, 318] | 19 | 2002 |
visibility log active: [[146, 'visible']] lifecycle []
visibility log win2: [[14, 'visible']] lifecycle []
visibility log inactive: [[9, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:27:57.778Z inactive dom-query 422 ms ok=True round 1 gap 0 
2026-11-29T16:27:59.025Z inactive click-move 311 ms ok=True round 2 gap 50 
2026-11-29T16:28:00.522Z inactive locator-attr 841 ms ok=True round 3 gap 250 
2026-11-29T16:28:02.222Z inactive evaluate 294 ms ok=True round 4 gap 1000 
2026-11-29T16:28:02.870Z inactive click-move 344 ms ok=True round 4 gap 1000 
2026-11-29T16:28:08.102Z inactive click-move 314 ms ok=True round 7 gap 50 
2026-11-29T16:28:15.941Z inactive locator-attr 437 ms ok=True round 12 gap 50 
2026-11-29T16:28:17.195Z inactive click-move 304 ms ok=True round 13 gap 250 
2026-11-29T16:28:19.209Z inactive click-move 325 ms ok=True round 14 gap 1000 
2026-11-29T16:28:35.029Z inactive click-move 311 ms ok=True round 24 gap 1000 
2026-11-29T16:28:50.443Z inactive evaluate 4596 ms ok=True round 30 gap 3000 
2026-11-29T16:28:50.882Z inactive dom-query 438 ms ok=True round 30 gap 3000 
2026-11-29T16:28:52.270Z inactive locator-query 1388 ms ok=True round 30 gap 3000 
2026-11-29T16:28:52.582Z inactive locator-attr 312 ms ok=True round 30 gap 3000 
2026-11-29T16:28:54.103Z inactive click-move 1521 ms ok=True round 30 gap 3000 
2026-11-29T16:28:55.051Z inactive click-move 432 ms ok=True round 31 gap 0 
2026-11-29T16:28:56.032Z inactive click-move 436 ms ok=True round 32 gap 50 
2026-11-29T16:29:14.809Z inactive click-move 307 ms ok=True round 44 gap 1000 
2026-11-29T16:29:21.029Z inactive click-move 333 ms ok=True round 48 gap 250 
2026-11-29T16:29:35.960Z inactive click-move 298 ms ok=True round 57 gap 50 
2026-11-29T16:29:36.941Z inactive click-move 341 ms ok=True round 58 gap 250 
2026-11-29T16:29:44.941Z inactive frames-2 324 ms ok=True round 1 gap 0 
2026-11-29T16:29:45.266Z inactive wheel 325 ms ok=True round 1 gap 0 
2026-11-29T16:29:45.585Z inactive screenshot 319 ms ok=True round 1 gap 0 
2026-11-29T16:29:48.812Z inactive wheel 336 ms ok=True round 2 gap 0 
2026-11-29T16:29:49.791Z inactive wheel 306 ms ok=True round 3 gap 0 
2026-11-29T16:29:50.060Z inactive screenshot 269 ms ok=True round 3 gap 0 
2026-11-29T16:29:50.762Z inactive wheel 325 ms ok=True round 4 gap 0 
2026-11-29T16:29:51.053Z inactive screenshot 291 ms ok=True round 4 gap 0 
2026-11-29T16:29:51.542Z inactive frames-2 276 ms ok=True round 5 gap 0 
2026-11-29T16:29:51.861Z inactive wheel 319 ms ok=True round 5 gap 0 
2026-11-29T16:29:52.180Z inactive screenshot 319 ms ok=True round 5 gap 0 
2026-11-29T16:29:52.715Z inactive frames-2 329 ms ok=True round 6 gap 0 
