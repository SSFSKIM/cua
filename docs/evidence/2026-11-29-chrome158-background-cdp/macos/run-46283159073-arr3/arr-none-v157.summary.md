# arr-none-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 3.6 | 40.6 | 54.5 | 96.8 | 0 | 0 |
| active | dom-query | 60 | 0 | 1.0 | 36.9 | 45.1 | 84.6 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.1 | 41.3 | 45.2 | 46.8 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 3.3 | 8.2 | 19.3 | 0 | 0 |
| active | click-move | 60 | 0 | 1.0 | 1.8 | 5.0 | 49.8 | 0 | 0 |
| active | frames-2 | 6 | 0 | 29.3 | 30.2 | 58.1 | 58.1 | 0 | 0 |
| active | wheel | 6 | 0 | 32.7 | 36.7 | 46.1 | 46.1 | 0 | 0 |
| active | screenshot | 6 | 0 | 48.0 | 115.6 | 394.4 | 394.4 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 94.5 | 177.0 | 325.2 | 1357.7 | 2 | 1 |
| inactive | dom-query | 60 | 0 | 119.5 | 144.5 | 238.6 | 1266.4 | 1 | 1 |
| inactive | locator-query | 60 | 0 | 129.0 | 215.4 | 330.5 | 530.7 | 2 | 0 |
| inactive | locator-attr | 60 | 0 | 115.2 | 208.5 | 278.8 | 321.8 | 2 | 0 |
| inactive | click-move | 60 | 0 | 237.2 | 401.2 | 532.0 | 550.8 | 22 | 0 |
| inactive | frames-2 | 6 | 0 | 214.9 | 392.2 | 413.0 | 413.0 | 2 | 0 |
| inactive | wheel | 6 | 0 | 297.9 | 346.4 | 417.9 | 417.9 | 4 | 0 |
| inactive | screenshot | 6 | 0 | 338.2 | 348.8 | 381.7 | 381.7 | 6 | 0 |
| win2 | evaluate | 60 | 0 | 29.3 | 38.7 | 44.4 | 44.7 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 1.7 | 38.3 | 42.0 | 48.8 | 0 | 0 |
| win2 | locator-query | 60 | 0 | 1.4 | 21.5 | 41.4 | 52.5 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 0.7 | 2.2 | 3.2 | 34.6 | 0 | 0 |
| win2 | click-move | 60 | 0 | 0.9 | 1.5 | 3.9 | 19.5 | 0 | 0 |
| win2 | frames-2 | 6 | 0 | 7.3 | 11.3 | 17.0 | 17.0 | 0 | 0 |
| win2 | wheel | 6 | 0 | 16.4 | 17.2 | 17.6 | 17.6 | 0 | 0 |
| win2 | screenshot | 6 | 0 | 37.1 | 45.0 | 49.3 | 49.3 | 0 | 0 |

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
| quiet-0 | active | visible | True | 99 | [1, 22, 40, 87, 90, 107] | 40 | 2014 |
| quiet-0 | win2 | visible | True | 101 | [1, 22, 40, 87, 90, 107] | 40 | 2014 |
| quiet-0 | inactive | visible | True | 8 | [341, 662, 870, 1389, 1494, 1495] | 8 | 2015 |
| after-rounds | win2 | visible | True | 111 | [0, 13, 30, 47, 67, 84] | 40 | 2012 |
| after-rounds | active | visible | True | 113 | [0, 13, 30, 47, 67, 84] | 40 | 2025 |
| after-rounds | inactive | visible | True | 33 | [105, 105, 212, 212, 425, 425] | 18 | 2058 |
| frame-round-1 | win2 | visible | True | 116 | [14, 31, 51, 70, 87, 101] | 40 | 2014 |
| frame-round-1 | active | visible | True | 118 | [0, 14, 31, 51, 70, 86] | 40 | 2014 |
| frame-round-1 | inactive | visible | True | 28 | [214, 214, 430, 431, 539, 539] | 17 | 2041 |
| frame-round-6 | active | visible | True | 112 | [1, 24, 57, 79, 98, 113] | 40 | 2007 |
| frame-round-6 | win2 | visible | True | 111 | [0, 24, 57, 79, 84, 98] | 40 | 2007 |
| frame-round-6 | inactive | visible | True | 21 | [217, 323, 432, 539, 646, 750] | 16 | 2049 |
visibility log win2: [[18, 'visible']] lifecycle []
visibility log active: [[136, 'visible']] lifecycle []
visibility log inactive: [[12, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:25:43.799Z inactive locator-attr 279 ms ok=True round 2 gap 50 
2026-11-29T16:25:46.428Z inactive evaluate 325 ms ok=True round 4 gap 1000 
2026-11-29T16:25:47.076Z inactive click-move 319 ms ok=True round 4 gap 1000 
2026-11-29T16:25:52.208Z inactive click-move 532 ms ok=True round 7 gap 50 
2026-11-29T16:25:58.855Z inactive click-move 333 ms ok=True round 10 gap 3000 
2026-11-29T16:26:00.289Z inactive click-move 267 ms ok=True round 12 gap 50 
2026-11-29T16:26:07.405Z inactive click-move 426 ms ok=True round 16 gap 0 
2026-11-29T16:26:08.367Z inactive click-move 324 ms ok=True round 17 gap 50 
2026-11-29T16:26:09.623Z inactive click-move 327 ms ok=True round 18 gap 250 
2026-11-29T16:26:15.673Z inactive locator-query 331 ms ok=True round 21 gap 0 
2026-11-29T16:26:16.826Z inactive click-move 344 ms ok=True round 22 gap 50 
2026-11-29T16:26:24.663Z inactive click-move 331 ms ok=True round 26 gap 0 
2026-11-29T16:26:28.204Z inactive click-move 341 ms ok=True round 29 gap 1000 
2026-11-29T16:26:32.652Z inactive evaluate 1358 ms ok=True round 30 gap 3000 
2026-11-29T16:26:33.919Z inactive dom-query 1266 ms ok=True round 30 gap 3000 
2026-11-29T16:26:34.450Z inactive locator-query 531 ms ok=True round 30 gap 3000 
2026-11-29T16:26:34.772Z inactive locator-attr 322 ms ok=True round 30 gap 3000 
2026-11-29T16:26:35.069Z inactive click-move 297 ms ok=True round 30 gap 3000 
2026-11-29T16:26:36.260Z inactive click-move 551 ms ok=True round 31 gap 0 
2026-11-29T16:26:48.241Z inactive click-move 401 ms ok=True round 39 gap 1000 
2026-11-29T16:26:53.806Z inactive click-move 458 ms ok=True round 42 gap 50 
2026-11-29T16:26:55.029Z inactive click-move 351 ms ok=True round 43 gap 250 
2026-11-29T16:26:56.877Z inactive click-move 323 ms ok=True round 44 gap 1000 
2026-11-29T16:27:00.840Z inactive click-move 416 ms ok=True round 45 gap 3000 
2026-11-29T16:27:09.430Z inactive click-move 460 ms ok=True round 50 gap 3000 
2026-11-29T16:27:10.274Z inactive click-move 356 ms ok=True round 51 gap 0 
2026-11-29T16:27:17.932Z inactive click-move 348 ms ok=True round 55 gap 3000 
2026-11-29T16:27:19.797Z inactive click-move 345 ms ok=True round 57 gap 50 
2026-11-29T16:27:21.005Z inactive click-move 294 ms ok=True round 58 gap 250 
2026-11-29T16:27:29.233Z active screenshot 394 ms ok=True round 1 gap 0 
2026-11-29T16:27:29.646Z inactive frames-2 413 ms ok=True round 1 gap 0 
2026-11-29T16:27:29.970Z inactive wheel 323 ms ok=True round 1 gap 0 
2026-11-29T16:27:30.249Z inactive screenshot 279 ms ok=True round 1 gap 0 
2026-11-29T16:27:33.121Z inactive wheel 346 ms ok=True round 2 gap 0 
2026-11-29T16:27:33.503Z inactive screenshot 382 ms ok=True round 2 gap 0 
2026-11-29T16:27:34.262Z inactive wheel 298 ms ok=True round 3 gap 0 
2026-11-29T16:27:34.536Z inactive screenshot 274 ms ok=True round 3 gap 0 
2026-11-29T16:27:35.464Z inactive screenshot 338 ms ok=True round 4 gap 0 
2026-11-29T16:27:36.322Z inactive screenshot 349 ms ok=True round 5 gap 0 
2026-11-29T16:27:36.889Z inactive frames-2 392 ms ok=True round 6 gap 0 
2026-11-29T16:27:37.307Z inactive wheel 418 ms ok=True round 6 gap 0 
2026-11-29T16:27:37.649Z inactive screenshot 341 ms ok=True round 6 gap 0 
