# arr-covered-chrome-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 21.0 | 40.8 | 41.8 | 49.1 | 0 | 0 |
| active | dom-query | 60 | 0 | 1.3 | 37.1 | 41.1 | 46.6 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.2 | 26.2 | 53.4 | 54.5 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 1.4 | 36.7 | 40.4 | 0 | 0 |
| active | click-move | 60 | 0 | 1.0 | 2.0 | 13.8 | 45.7 | 0 | 0 |
| active | frames-2 | 6 | 0 | 16.3 | 26.7 | 27.6 | 27.6 | 0 | 0 |
| active | wheel | 6 | 0 | 16.8 | 17.0 | 18.0 | 18.0 | 0 | 0 |
| active | screenshot | 6 | 0 | 42.0 | 46.1 | 155.5 | 155.5 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 62.8 | 155.0 | 354.8 | 4013.9 | 2 | 1 |
| inactive | dom-query | 60 | 0 | 119.0 | 212.1 | 302.3 | 999.7 | 2 | 0 |
| inactive | locator-query | 60 | 0 | 109.4 | 154.5 | 568.0 | 1271.9 | 3 | 1 |
| inactive | locator-attr | 60 | 0 | 104.7 | 135.0 | 243.8 | 304.7 | 1 | 0 |
| inactive | click-move | 60 | 0 | 221.3 | 344.4 | 635.6 | 1109.7 | 17 | 1 |
| inactive | frames-2 | 6 | 0 | 287.5 | 585.6 | 676.1 | 676.1 | 6 | 0 |
| inactive | wheel | 6 | 0 | 333.4 | 339.1 | 429.8 | 429.8 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 284.7 | 308.2 | 310.9 | 310.9 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 106.0 | 211.0 | 274.3 | 592.3 | 2 | 0 |
| win2 | dom-query | 60 | 0 | 108.2 | 180.9 | 234.4 | 318.1 | 1 | 0 |
| win2 | locator-query | 60 | 0 | 120.0 | 204.2 | 227.5 | 229.0 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 107.4 | 203.3 | 297.1 | 459.6 | 2 | 0 |
| win2 | click-move | 60 | 0 | 223.5 | 338.7 | 419.3 | 747.2 | 20 | 0 |
| win2 | frames-2 | 6 | 0 | 155.3 | 239.6 | 317.4 | 317.4 | 1 | 0 |
| win2 | wheel | 6 | 0 | 308.3 | 332.8 | 425.0 | 425.0 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 292.2 | 350.2 | 364.0 | 364.0 | 6 | 0 |

window changes: none

screenshots by route, per cell: active screencast 6; inactive screencast 6; win2 screencast 6
two-frame waits cut at the 5 s cap, per cell: active 0/6, inactive 0/6, win2 0/6

arrangement covered-chrome: held at every check: True
  after-arrange: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-round-1: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-rounds: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-frames: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
  after-press: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 1040x677+80+31; Google Chrome for Testing 800x560+160+140
press test (covered-chrome): the page saw the click: False; the arrangement after it: held=True (on screen front to back: the window in use 1, win2's 2; the front one contains the back one: true)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 103 | [0, 19, 50, 67, 89, 123] | 40 | 2004 |
| quiet-0 | win2 | visible | True | 24 | [524, 631, 631, 946, 946, 1054] | 15 | 2025 |
| quiet-0 | inactive | visible | True | 22 | [524, 631, 631, 946, 1054, 1054] | 14 | 2026 |
| after-rounds | active | visible | True | 111 | [0, 14, 44, 62, 79, 96] | 40 | 2008 |
| after-rounds | win2 | visible | True | 27 | [213, 317, 317, 422, 423, 638] | 17 | 2065 |
| after-rounds | inactive | visible | True | 27 | [213, 317, 317, 423, 423, 638] | 16 | 2169 |
| frame-round-1 | active | visible | True | 103 | [0, 6, 39, 61, 73, 98] | 40 | 2008 |
| frame-round-1 | win2 | visible | True | 33 | [106, 106, 209, 209, 312, 416] | 18 | 2056 |
| frame-round-1 | inactive | visible | True | 33 | [105, 106, 209, 209, 312, 416] | 18 | 2056 |
| frame-round-6 | active | visible | True | 113 | [0, 27, 45, 60, 94, 110] | 40 | 2014 |
| frame-round-6 | inactive | visible | True | 35 | [103, 103, 103, 207, 207, 208] | 19 | 2093 |
| frame-round-6 | win2 | visible | True | 34 | [103, 104, 207, 208, 208, 310] | 18 | 2093 |
visibility log active: [[202, 'visible']] lifecycle []
visibility log win2: [[21, 'visible']] lifecycle []
visibility log inactive: [[8, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:38:22.489Z inactive locator-query 420 ms ok=True round 1 gap 0 
2026-11-29T16:38:23.233Z inactive click-move 636 ms ok=True round 1 gap 0 
2026-11-29T16:38:24.286Z win2 click-move 419 ms ok=True round 1 gap 0 
2026-11-29T16:38:27.059Z inactive click-move 309 ms ok=True round 3 gap 250 
2026-11-29T16:38:27.589Z win2 dom-query 318 ms ok=True round 3 gap 250 
2026-11-29T16:38:28.025Z win2 locator-attr 297 ms ok=True round 3 gap 250 
2026-11-29T16:38:28.342Z win2 click-move 317 ms ok=True round 3 gap 250 
2026-11-29T16:38:35.345Z win2 locator-attr 460 ms ok=True round 5 gap 3000 
2026-11-29T16:38:35.703Z win2 click-move 358 ms ok=True round 5 gap 3000 
2026-11-29T16:38:37.749Z inactive click-move 290 ms ok=True round 7 gap 50 
2026-11-29T16:38:38.601Z win2 click-move 292 ms ok=True round 7 gap 50 
2026-11-29T16:38:39.666Z inactive click-move 350 ms ok=True round 8 gap 250 
2026-11-29T16:38:40.839Z win2 click-move 747 ms ok=True round 8 gap 250 
2026-11-29T16:38:43.570Z inactive click-move 1110 ms ok=True round 9 gap 1000 
2026-11-29T16:38:44.163Z win2 evaluate 592 ms ok=True round 9 gap 1000 
2026-11-29T16:38:49.802Z inactive click-move 278 ms ok=True round 11 gap 0 
2026-11-29T16:38:50.702Z win2 click-move 282 ms ok=True round 11 gap 0 
2026-11-29T16:38:51.212Z inactive dom-query 302 ms ok=True round 12 gap 50 
2026-11-29T16:38:54.093Z inactive click-move 458 ms ok=True round 13 gap 250 
2026-11-29T16:38:54.368Z win2 evaluate 274 ms ok=True round 13 gap 250 
2026-11-29T16:38:55.006Z win2 click-move 314 ms ok=True round 13 gap 250 
2026-11-29T16:38:56.775Z inactive locator-query 568 ms ok=True round 14 gap 1000 
2026-11-29T16:38:57.172Z inactive click-move 273 ms ok=True round 14 gap 1000 
2026-11-29T16:38:58.066Z win2 click-move 383 ms ok=True round 14 gap 1000 
2026-11-29T16:39:02.625Z win2 click-move 330 ms ok=True round 15 gap 3000 
2026-11-29T16:39:16.213Z inactive evaluate 4014 ms ok=True round 20 gap 3000 
2026-11-29T16:39:17.213Z inactive dom-query 1000 ms ok=True round 20 gap 3000 
2026-11-29T16:39:18.485Z inactive locator-query 1272 ms ok=True round 20 gap 3000 
2026-11-29T16:39:18.790Z inactive locator-attr 305 ms ok=True round 20 gap 3000 
2026-11-29T16:39:30.643Z win2 click-move 307 ms ok=True round 25 gap 3000 
2026-11-29T16:39:36.786Z inactive click-move 311 ms ok=True round 29 gap 1000 
2026-11-29T16:39:41.824Z win2 click-move 300 ms ok=True round 30 gap 3000 
2026-11-29T16:39:47.680Z inactive click-move 336 ms ok=True round 34 gap 1000 
2026-11-29T16:39:52.867Z win2 click-move 341 ms ok=True round 35 gap 3000 
2026-11-29T16:40:09.912Z win2 click-move 276 ms ok=True round 44 gap 1000 
2026-11-29T16:40:24.900Z inactive click-move 343 ms ok=True round 50 gap 3000 
2026-11-29T16:40:25.909Z win2 click-move 334 ms ok=True round 50 gap 3000 
2026-11-29T16:40:27.415Z win2 click-move 338 ms ok=True round 51 gap 0 
2026-11-29T16:40:28.335Z inactive click-move 344 ms ok=True round 52 gap 50 
2026-11-29T16:40:29.077Z win2 click-move 327 ms ok=True round 52 gap 50 
2026-11-29T16:40:30.217Z inactive click-move 431 ms ok=True round 53 gap 250 
2026-11-29T16:40:33.534Z win2 click-move 355 ms ok=True round 54 gap 1000 
2026-11-29T16:40:37.380Z inactive click-move 344 ms ok=True round 55 gap 3000 
2026-11-29T16:40:39.935Z win2 click-move 339 ms ok=True round 56 gap 0 
2026-11-29T16:40:41.446Z win2 click-move 338 ms ok=True round 57 gap 50 
2026-11-29T16:40:42.626Z inactive click-move 427 ms ok=True round 58 gap 250 
2026-11-29T16:40:44.876Z inactive click-move 250 ms ok=True round 59 gap 1000 
2026-11-29T16:40:49.159Z inactive evaluate 355 ms ok=True round 60 gap 3000 
2026-11-29T16:40:49.847Z inactive click-move 321 ms ok=True round 60 gap 3000 
2026-11-29T16:40:50.613Z win2 click-move 328 ms ok=True round 60 gap 3000 
2026-11-29T16:40:53.974Z inactive frames-2 676 ms ok=True round 1 gap 0 
2026-11-29T16:40:54.282Z inactive wheel 307 ms ok=True round 1 gap 0 
2026-11-29T16:40:54.593Z inactive screenshot 311 ms ok=True round 1 gap 0 
2026-11-29T16:40:54.910Z win2 frames-2 317 ms ok=True round 1 gap 0 
2026-11-29T16:40:55.365Z win2 screenshot 350 ms ok=True round 1 gap 0 
2026-11-29T16:40:58.151Z inactive frames-2 586 ms ok=True round 2 gap 0 
2026-11-29T16:40:58.491Z inactive wheel 339 ms ok=True round 2 gap 0 
2026-11-29T16:40:59.221Z win2 wheel 299 ms ok=True round 2 gap 0 
2026-11-29T16:40:59.585Z win2 screenshot 364 ms ok=True round 2 gap 0 
2026-11-29T16:40:59.918Z inactive frames-2 268 ms ok=True round 3 gap 0 
2026-11-29T16:41:00.251Z inactive wheel 333 ms ok=True round 3 gap 0 
2026-11-29T16:41:00.542Z inactive screenshot 291 ms ok=True round 3 gap 0 
2026-11-29T16:41:01.009Z win2 wheel 326 ms ok=True round 3 gap 0 
2026-11-29T16:41:01.296Z win2 screenshot 287 ms ok=True round 3 gap 0 
2026-11-29T16:41:01.674Z inactive frames-2 287 ms ok=True round 4 gap 0 
2026-11-29T16:41:02.179Z inactive screenshot 279 ms ok=True round 4 gap 0 
2026-11-29T16:41:02.643Z win2 wheel 308 ms ok=True round 4 gap 0 
2026-11-29T16:41:02.936Z win2 screenshot 292 ms ok=True round 4 gap 0 
2026-11-29T16:41:03.479Z inactive frames-2 481 ms ok=True round 5 gap 0 
2026-11-29T16:41:03.909Z inactive wheel 430 ms ok=True round 5 gap 0 
2026-11-29T16:41:04.194Z inactive screenshot 285 ms ok=True round 5 gap 0 
2026-11-29T16:41:04.676Z win2 wheel 333 ms ok=True round 5 gap 0 
2026-11-29T16:41:04.956Z win2 screenshot 280 ms ok=True round 5 gap 0 
2026-11-29T16:41:05.305Z inactive frames-2 274 ms ok=True round 6 gap 0 
2026-11-29T16:41:05.643Z inactive wheel 337 ms ok=True round 6 gap 0 
2026-11-29T16:41:05.951Z inactive screenshot 308 ms ok=True round 6 gap 0 
2026-11-29T16:41:06.616Z win2 wheel 425 ms ok=True round 6 gap 0 
2026-11-29T16:41:06.939Z win2 screenshot 323 ms ok=True round 6 gap 0 
