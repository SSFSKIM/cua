# arr-none-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 2.6 | 42.0 | 48.2 | 84.6 | 0 | 0 |
| active | dom-query | 60 | 0 | 2.0 | 41.0 | 53.9 | 65.6 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.4 | 34.2 | 45.0 | 48.1 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.3 | 2.0 | 3.2 | 8.1 | 0 | 0 |
| active | click-move | 60 | 0 | 1.8 | 2.9 | 20.6 | 62.5 | 0 | 0 |
| active | frames-2 | 6 | 0 | 36.2 | 42.0 | 55.1 | 55.1 | 0 | 0 |
| active | wheel | 6 | 0 | 17.0 | 24.1 | 56.8 | 56.8 | 0 | 0 |
| active | screenshot | 6 | 0 | 57.4 | 117.0 | 632.3 | 632.3 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 75.8 | 170.5 | 2792.8 | 6355.5 | 5 | 2 |
| inactive | dom-query | 60 | 0 | 121.4 | 314.9 | 3557.0 | 4086.2 | 7 | 2 |
| inactive | locator-query | 60 | 0 | 107.2 | 224.1 | 1650.6 | 3245.0 | 5 | 2 |
| inactive | locator-attr | 60 | 0 | 103.3 | 206.5 | 1361.5 | 1574.8 | 6 | 2 |
| inactive | click-move | 60 | 0 | 219.9 | 517.7 | 3647.5 | 7487.6 | 20 | 4 |
| inactive | frames-2 | 6 | 0 | 251.2 | 280.0 | 1017.2 | 1017.2 | 4 | 1 |
| inactive | wheel | 6 | 0 | 309.3 | 547.9 | 3269.3 | 3269.3 | 4 | 1 |
| inactive | screenshot | 6 | 0 | 239.1 | 321.1 | 1893.3 | 1893.3 | 3 | 1 |
| win2 | evaluate | 60 | 0 | 5.4 | 40.7 | 55.4 | 97.9 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 1.7 | 37.3 | 47.9 | 72.9 | 0 | 0 |
| win2 | locator-query | 60 | 0 | 2.2 | 10.3 | 50.1 | 54.1 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 1.3 | 3.1 | 6.3 | 38.2 | 0 | 0 |
| win2 | click-move | 60 | 0 | 1.7 | 2.7 | 8.3 | 8.5 | 0 | 0 |
| win2 | frames-2 | 6 | 0 | 14.1 | 34.4 | 54.0 | 54.0 | 0 | 0 |
| win2 | wheel | 6 | 0 | 15.0 | 23.1 | 34.2 | 34.2 | 0 | 0 |
| win2 | screenshot | 6 | 0 | 42.9 | 107.2 | 114.8 | 114.8 | 0 | 0 |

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
| quiet-0 | active | visible | True | 111 | [1, 26, 43, 60, 76, 93] | 40 | 2012 |
| quiet-0 | win2 | visible | True | 109 | [1, 26, 43, 60, 76, 93] | 40 | 2012 |
| quiet-0 | inactive | visible | True | 0 | [] | 1 | 3897 |
| after-rounds | win2 | visible | True | 109 | [1, 8, 26, 59, 92, 125] | 40 | 2008 |
| after-rounds | active | visible | True | 108 | [1, 28, 61, 94, 128, 144] | 40 | 2011 |
| after-rounds | inactive | visible | True | 27 | [106, 106, 212, 212, 317, 423] | 14 | 2043 |
| frame-round-1 | win2 | visible | True | 105 | [0, 1, 18, 35, 51, 68] | 40 | 2005 |
| frame-round-1 | active | visible | True | 102 | [1, 1, 18, 34, 51, 68] | 40 | 2005 |
| frame-round-1 | inactive | visible | True | 11 | [737, 1269, 1371, 1686, 1897, 1897] | 9 | 2990 |
| frame-round-6 | active | visible | True | 109 | [11, 21, 38, 66, 83, 99] | 40 | 2003 |
| frame-round-6 | win2 | visible | True | 109 | [4, 21, 38, 66, 83, 99] | 40 | 2003 |
| frame-round-6 | inactive | visible | True | 37 | [106, 106, 107, 107, 211, 211] | 19 | 2035 |
visibility log win2: [[37, 'visible']] lifecycle []
visibility log active: [[184, 'visible']] lifecycle []
visibility log inactive: [[18, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:23:42.162Z inactive evaluate 6356 ms ok=True round 1 gap 0 
2026-11-29T16:23:45.719Z inactive dom-query 3557 ms ok=True round 1 gap 0 
2026-11-29T16:23:47.370Z inactive locator-query 1651 ms ok=True round 1 gap 0 
2026-11-29T16:23:48.732Z inactive locator-attr 1361 ms ok=True round 1 gap 0 
2026-11-29T16:23:52.380Z inactive click-move 3648 ms ok=True round 1 gap 0 
2026-11-29T16:23:52.879Z inactive evaluate 324 ms ok=True round 2 gap 50 
2026-11-29T16:23:53.739Z inactive dom-query 860 ms ok=True round 2 gap 50 
2026-11-29T16:23:54.464Z inactive locator-query 725 ms ok=True round 2 gap 50 
2026-11-29T16:23:55.187Z inactive locator-attr 723 ms ok=True round 2 gap 50 
2026-11-29T16:23:58.657Z inactive click-move 3470 ms ok=True round 2 gap 50 
2026-11-29T16:23:59.382Z inactive evaluate 453 ms ok=True round 3 gap 250 
2026-11-29T16:24:00.217Z inactive dom-query 835 ms ok=True round 3 gap 250 
2026-11-29T16:24:00.738Z inactive locator-attr 309 ms ok=True round 3 gap 250 
2026-11-29T16:24:01.180Z inactive click-move 442 ms ok=True round 3 gap 250 
2026-11-29T16:24:02.810Z inactive evaluate 600 ms ok=True round 4 gap 1000 
2026-11-29T16:24:03.550Z inactive click-move 328 ms ok=True round 4 gap 1000 
2026-11-29T16:24:07.000Z inactive dom-query 342 ms ok=True round 5 gap 3000 
2026-11-29T16:24:07.270Z inactive locator-query 270 ms ok=True round 5 gap 3000 
2026-11-29T16:24:14.858Z inactive click-move 7488 ms ok=True round 5 gap 3000 
2026-11-29T16:24:17.671Z inactive evaluate 2793 ms ok=True round 6 gap 0 
2026-11-29T16:24:21.758Z inactive dom-query 4086 ms ok=True round 6 gap 0 
2026-11-29T16:24:25.003Z inactive locator-query 3245 ms ok=True round 6 gap 0 
2026-11-29T16:24:26.578Z inactive locator-attr 1575 ms ok=True round 6 gap 0 
2026-11-29T16:24:28.228Z inactive click-move 1650 ms ok=True round 6 gap 0 
2026-11-29T16:24:29.387Z inactive click-move 653 ms ok=True round 7 gap 50 
2026-11-29T16:24:30.223Z inactive dom-query 315 ms ok=True round 8 gap 250 
2026-11-29T16:24:30.548Z inactive locator-query 325 ms ok=True round 8 gap 250 
2026-11-29T16:24:31.062Z inactive click-move 435 ms ok=True round 8 gap 250 
2026-11-29T16:24:38.207Z inactive click-move 311 ms ok=True round 12 gap 50 
2026-11-29T16:24:39.449Z inactive click-move 375 ms ok=True round 13 gap 250 
2026-11-29T16:24:46.848Z inactive click-move 285 ms ok=True round 17 gap 50 
2026-11-29T16:24:53.608Z inactive click-move 428 ms ok=True round 20 gap 3000 
2026-11-29T16:25:02.603Z inactive locator-attr 311 ms ok=True round 27 gap 50 
2026-11-29T16:25:05.350Z inactive dom-query 316 ms ok=True round 29 gap 1000 
2026-11-29T16:25:05.878Z inactive click-move 316 ms ok=True round 29 gap 1000 
2026-11-29T16:25:14.032Z inactive click-move 524 ms ok=True round 34 gap 1000 
2026-11-29T16:25:25.809Z inactive click-move 311 ms ok=True round 40 gap 3000 
2026-11-29T16:25:26.847Z inactive click-move 518 ms ok=True round 41 gap 0 
2026-11-29T16:25:27.810Z inactive click-move 427 ms ok=True round 42 gap 50 
2026-11-29T16:25:46.173Z inactive click-move 306 ms ok=True round 54 gap 1000 
2026-11-29T16:25:51.535Z inactive click-move 442 ms ok=True round 57 gap 50 
2026-11-29T16:25:53.986Z inactive locator-attr 315 ms ok=True round 59 gap 1000 
2026-11-29T16:25:58.176Z inactive click-move 320 ms ok=True round 60 gap 3000 
2026-11-29T16:26:01.108Z active screenshot 632 ms ok=True round 1 gap 0 
2026-11-29T16:26:02.126Z inactive frames-2 1017 ms ok=True round 1 gap 0 
2026-11-29T16:26:05.396Z inactive wheel 3269 ms ok=True round 1 gap 0 
2026-11-29T16:26:07.289Z inactive screenshot 1893 ms ok=True round 1 gap 0 
2026-11-29T16:26:12.351Z inactive frames-2 280 ms ok=True round 2 gap 0 
2026-11-29T16:26:12.899Z inactive wheel 548 ms ok=True round 2 gap 0 
2026-11-29T16:26:13.528Z inactive frames-2 251 ms ok=True round 3 gap 0 
2026-11-29T16:26:13.980Z inactive wheel 452 ms ok=True round 3 gap 0 
2026-11-29T16:26:15.014Z inactive screenshot 321 ms ok=True round 4 gap 0 
2026-11-29T16:26:15.883Z inactive screenshot 255 ms ok=True round 5 gap 0 
2026-11-29T16:26:16.449Z inactive frames-2 278 ms ok=True round 6 gap 0 
2026-11-29T16:26:16.759Z inactive wheel 309 ms ok=True round 6 gap 0 
