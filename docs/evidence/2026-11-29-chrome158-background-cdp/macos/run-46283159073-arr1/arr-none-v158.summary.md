# arr-none-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 3.4 | 39.9 | 47.5 | 53.6 | 0 | 0 |
| active | dom-query | 60 | 0 | 1.7 | 38.0 | 46.5 | 49.8 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.3 | 29.7 | 42.1 | 56.1 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.0 | 2.2 | 8.0 | 45.4 | 0 | 0 |
| active | click-move | 60 | 0 | 1.8 | 3.3 | 38.3 | 41.2 | 0 | 0 |
| active | frames-2 | 6 | 0 | 10.5 | 31.7 | 53.7 | 53.7 | 0 | 0 |
| active | wheel | 6 | 0 | 17.5 | 18.9 | 63.3 | 63.3 | 0 | 0 |
| active | screenshot | 6 | 0 | 57.8 | 117.9 | 237.2 | 237.2 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 88.2 | 164.5 | 207.9 | 230.5 | 0 | 0 |
| inactive | dom-query | 60 | 0 | 119.9 | 225.5 | 237.1 | 238.7 | 0 | 0 |
| inactive | locator-query | 60 | 0 | 127.4 | 222.5 | 268.0 | 557.0 | 3 | 0 |
| inactive | locator-attr | 60 | 0 | 124.1 | 232.0 | 335.1 | 1773.1 | 3 | 1 |
| inactive | click-move | 60 | 0 | 235.3 | 427.4 | 723.5 | 5484.7 | 25 | 1 |
| inactive | frames-2 | 6 | 0 | 336.9 | 661.3 | 850.8 | 850.8 | 4 | 0 |
| inactive | wheel | 6 | 0 | 316.5 | 334.7 | 442.4 | 442.4 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 298.8 | 373.0 | 498.5 | 498.5 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 4.2 | 41.7 | 51.5 | 51.6 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 1.7 | 34.8 | 40.8 | 45.4 | 0 | 0 |
| win2 | locator-query | 60 | 0 | 2.0 | 14.8 | 20.9 | 33.4 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 1.2 | 2.3 | 3.9 | 7.9 | 0 | 0 |
| win2 | click-move | 60 | 0 | 1.6 | 3.3 | 6.6 | 7.6 | 0 | 0 |
| win2 | frames-2 | 6 | 0 | 11.1 | 19.0 | 64.9 | 64.9 | 0 | 0 |
| win2 | wheel | 6 | 0 | 17.2 | 17.3 | 17.4 | 17.4 | 0 | 0 |
| win2 | screenshot | 6 | 0 | 46.8 | 60.7 | 148.2 | 148.2 | 0 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [6, 15, 31, 48, 65, 81] | 40 | 2002 |
| quiet-0 | win2 | visible | True | 121 | [6, 15, 31, 48, 65, 81] | 40 | 2002 |
| quiet-0 | inactive | visible | True | 13 | [312, 732, 1008, 1477, 1478, 1478] | 7 | 2010 |
| after-rounds | active | visible | True | 121 | [1, 12, 28, 45, 61, 78] | 40 | 2010 |
| after-rounds | win2 | visible | True | 122 | [1, 11, 28, 45, 61, 78] | 40 | 2012 |
| after-rounds | inactive | visible | True | 25 | [104, 105, 208, 313, 313, 417] | 17 | 2122 |
| frame-round-1 | win2 | visible | True | 121 | [0, 17, 37, 51, 68, 87] | 40 | 2008 |
| frame-round-1 | active | visible | True | 121 | [0, 17, 37, 52, 67, 87] | 40 | 2008 |
| frame-round-1 | inactive | visible | True | 23 | [108, 108, 216, 217, 322, 431] | 16 | 2006 |
| frame-round-6 | win2 | visible | True | 120 | [15, 31, 48, 65, 81, 98] | 40 | 2015 |
| frame-round-6 | active | visible | True | 121 | [0, 16, 32, 48, 65, 82] | 40 | 2015 |
| frame-round-6 | inactive | visible | True | 30 | [1, 113, 115, 219, 328, 328] | 16 | 2102 |
visibility log active: [[323, 'visible']] lifecycle []
visibility log win2: [[71, 'visible']] lifecycle []
visibility log inactive: [[38, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:27:09.084Z inactive click-move 316 ms ok=True round 3 gap 250 
2026-11-29T16:27:11.034Z inactive click-move 340 ms ok=True round 4 gap 1000 
2026-11-29T16:27:15.001Z inactive click-move 349 ms ok=True round 5 gap 3000 
2026-11-29T16:27:15.723Z inactive click-move 322 ms ok=True round 6 gap 0 
2026-11-29T16:27:23.855Z inactive click-move 427 ms ok=True round 11 gap 0 
2026-11-29T16:27:25.112Z inactive click-move 356 ms ok=True round 12 gap 50 
2026-11-29T16:27:31.376Z inactive click-move 5485 ms ok=True round 13 gap 250 
2026-11-29T16:27:37.073Z inactive click-move 292 ms ok=True round 15 gap 3000 
2026-11-29T16:27:38.024Z inactive click-move 320 ms ok=True round 16 gap 0 
2026-11-29T16:27:41.802Z inactive click-move 475 ms ok=True round 19 gap 1000 
2026-11-29T16:27:46.730Z inactive click-move 334 ms ok=True round 21 gap 0 
2026-11-29T16:27:48.703Z inactive click-move 448 ms ok=True round 23 gap 250 
2026-11-29T16:27:54.424Z inactive locator-query 557 ms ok=True round 25 gap 3000 
2026-11-29T16:27:56.197Z inactive locator-attr 1773 ms ok=True round 25 gap 3000 
2026-11-29T16:27:56.921Z inactive click-move 723 ms ok=True round 25 gap 3000 
2026-11-29T16:27:58.345Z inactive click-move 306 ms ok=True round 27 gap 50 
2026-11-29T16:27:59.303Z inactive click-move 262 ms ok=True round 28 gap 250 
2026-11-29T16:28:01.828Z inactive click-move 565 ms ok=True round 29 gap 1000 
2026-11-29T16:28:06.132Z inactive locator-query 268 ms ok=True round 31 gap 0 
2026-11-29T16:28:07.593Z inactive click-move 446 ms ok=True round 32 gap 50 
2026-11-29T16:28:14.133Z inactive locator-attr 290 ms ok=True round 35 gap 3000 
2026-11-29T16:28:14.446Z inactive click-move 313 ms ok=True round 35 gap 3000 
2026-11-29T16:28:15.381Z inactive click-move 344 ms ok=True round 36 gap 0 
2026-11-29T16:28:24.998Z inactive locator-attr 335 ms ok=True round 42 gap 50 
2026-11-29T16:28:25.298Z inactive click-move 300 ms ok=True round 42 gap 50 
2026-11-29T16:28:34.630Z inactive click-move 328 ms ok=True round 48 gap 250 
2026-11-29T16:28:36.424Z inactive click-move 335 ms ok=True round 49 gap 1000 
2026-11-29T16:28:43.206Z inactive click-move 346 ms ok=True round 53 gap 250 
2026-11-29T16:28:49.129Z inactive click-move 358 ms ok=True round 55 gap 3000 
2026-11-29T16:28:50.541Z inactive locator-query 252 ms ok=True round 57 gap 50 
2026-11-29T16:28:57.721Z inactive click-move 313 ms ok=True round 60 gap 3000 
2026-11-29T16:29:00.759Z inactive frames-2 340 ms ok=True round 1 gap 0 
2026-11-29T16:29:01.093Z inactive wheel 335 ms ok=True round 1 gap 0 
2026-11-29T16:29:01.438Z inactive screenshot 344 ms ok=True round 1 gap 0 
2026-11-29T16:29:04.393Z inactive wheel 330 ms ok=True round 2 gap 0 
2026-11-29T16:29:04.766Z inactive screenshot 373 ms ok=True round 2 gap 0 
2026-11-29T16:29:05.817Z inactive frames-2 851 ms ok=True round 3 gap 0 
2026-11-29T16:29:06.116Z inactive wheel 299 ms ok=True round 3 gap 0 
2026-11-29T16:29:06.379Z inactive screenshot 263 ms ok=True round 3 gap 0 
2026-11-29T16:29:07.281Z inactive frames-2 661 ms ok=True round 4 gap 0 
2026-11-29T16:29:07.723Z inactive wheel 442 ms ok=True round 4 gap 0 
2026-11-29T16:29:08.222Z inactive screenshot 498 ms ok=True round 4 gap 0 
2026-11-29T16:29:08.797Z inactive frames-2 337 ms ok=True round 5 gap 0 
2026-11-29T16:29:09.114Z inactive wheel 317 ms ok=True round 5 gap 0 
2026-11-29T16:29:09.413Z inactive screenshot 299 ms ok=True round 5 gap 0 
2026-11-29T16:29:10.072Z inactive wheel 312 ms ok=True round 6 gap 0 
