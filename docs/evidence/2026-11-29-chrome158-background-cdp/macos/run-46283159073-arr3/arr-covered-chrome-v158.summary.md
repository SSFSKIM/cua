# arr-covered-chrome-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 33.9 | 42.2 | 46.8 | 48.8 | 0 | 0 |
| active | dom-query | 60 | 0 | 3.8 | 40.8 | 45.0 | 51.8 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.3 | 25.6 | 51.8 | 60.6 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 1.5 | 4.0 | 40.4 | 0 | 0 |
| active | click-move | 60 | 0 | 0.9 | 1.6 | 3.6 | 15.4 | 0 | 0 |
| active | frames-2 | 6 | 0 | 11.9 | 16.8 | 52.5 | 52.5 | 0 | 0 |
| active | wheel | 6 | 0 | 16.8 | 17.9 | 18.4 | 18.4 | 0 | 0 |
| active | screenshot | 6 | 0 | 57.8 | 119.0 | 119.7 | 119.7 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 62.9 | 174.6 | 468.8 | 1072.7 | 4 | 1 |
| inactive | dom-query | 60 | 0 | 121.3 | 200.1 | 340.5 | 732.3 | 3 | 0 |
| inactive | locator-query | 60 | 0 | 106.5 | 186.8 | 317.2 | 397.4 | 2 | 0 |
| inactive | locator-attr | 60 | 0 | 103.5 | 163.3 | 483.5 | 529.6 | 3 | 0 |
| inactive | click-move | 60 | 0 | 220.1 | 340.1 | 1461.7 | 5463.0 | 15 | 3 |
| inactive | frames-2 | 6 | 0 | 208.0 | 502.4 | 553.2 | 553.2 | 2 | 0 |
| inactive | wheel | 6 | 0 | 340.7 | 399.4 | 516.1 | 516.1 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 260.4 | 292.5 | 418.0 | 418.0 | 4 | 0 |
| win2 | evaluate | 60 | 0 | 104.8 | 216.8 | 621.3 | 1032.8 | 4 | 1 |
| win2 | dom-query | 60 | 0 | 110.8 | 203.4 | 586.4 | 2354.1 | 2 | 1 |
| win2 | locator-query | 60 | 0 | 113.6 | 190.8 | 513.4 | 712.6 | 4 | 0 |
| win2 | locator-attr | 60 | 0 | 102.4 | 126.2 | 709.5 | 874.8 | 3 | 0 |
| win2 | click-move | 60 | 0 | 218.5 | 337.8 | 837.2 | 855.7 | 13 | 0 |
| win2 | frames-2 | 6 | 0 | 249.0 | 277.1 | 322.2 | 322.2 | 3 | 0 |
| win2 | wheel | 6 | 0 | 301.6 | 363.7 | 427.9 | 427.9 | 4 | 0 |
| win2 | screenshot | 6 | 0 | 321.6 | 389.4 | 404.4 | 404.4 | 5 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [0, 16, 32, 49, 66, 83] | 40 | 2004 |
| quiet-0 | win2 | visible | True | 6 | [524, 737, 864, 1077, 1712, 2024] | 7 | 2025 |
| quiet-0 | inactive | visible | True | 5 | [651, 652, 652, 864, 1910] | 5 | 2434 |
| after-rounds | active | visible | True | 122 | [1, 4, 21, 38, 55, 72] | 40 | 2006 |
| after-rounds | inactive | visible | True | 33 | [109, 109, 215, 215, 322, 322] | 18 | 2081 |
| after-rounds | win2 | visible | True | 35 | [109, 110, 215, 215, 322, 323] | 20 | 2371 |
| frame-round-1 | active | visible | True | 122 | [0, 4, 21, 37, 54, 71] | 40 | 2004 |
| frame-round-1 | inactive | visible | True | 36 | [2, 108, 108, 323, 323, 429] | 18 | 2030 |
| frame-round-1 | win2 | visible | True | 38 | [2, 108, 108, 217, 217, 323] | 19 | 2030 |
| frame-round-6 | active | visible | True | 122 | [0, 13, 34, 49, 64, 84] | 40 | 2013 |
| frame-round-6 | win2 | visible | True | 36 | [107, 107, 213, 213, 321, 322] | 19 | 2067 |
| frame-round-6 | inactive | visible | True | 36 | [106, 106, 213, 213, 321, 321] | 19 | 2067 |
visibility log active: [[114, 'visible']] lifecycle []
visibility log inactive: [[13, 'visible']] lifecycle []
visibility log win2: [[14, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:41:30.519Z inactive evaluate 414 ms ok=True round 1 gap 0 
2026-11-29T16:41:31.358Z inactive locator-attr 530 ms ok=True round 1 gap 0 
2026-11-29T16:41:32.398Z win2 click-move 416 ms ok=True round 1 gap 0 
2026-11-29T16:41:42.138Z win2 evaluate 621 ms ok=True round 5 gap 3000 
2026-11-29T16:41:45.130Z inactive click-move 738 ms ok=True round 7 gap 50 
2026-11-29T16:41:45.381Z win2 evaluate 251 ms ok=True round 7 gap 50 
2026-11-29T16:41:45.968Z win2 dom-query 586 ms ok=True round 7 gap 50 
2026-11-29T16:41:46.480Z win2 locator-attr 422 ms ok=True round 7 gap 50 
2026-11-29T16:41:47.318Z win2 click-move 837 ms ok=True round 7 gap 50 
2026-11-29T16:41:48.826Z inactive evaluate 1073 ms ok=True round 8 gap 250 
2026-11-29T16:41:49.122Z inactive dom-query 296 ms ok=True round 8 gap 250 
2026-11-29T16:41:50.791Z inactive click-move 1462 ms ok=True round 8 gap 250 
2026-11-29T16:41:51.207Z win2 evaluate 416 ms ok=True round 8 gap 250 
2026-11-29T16:41:53.561Z win2 dom-query 2354 ms ok=True round 8 gap 250 
2026-11-29T16:41:54.389Z win2 locator-attr 709 ms ok=True round 8 gap 250 
2026-11-29T16:41:55.161Z win2 click-move 771 ms ok=True round 8 gap 250 
2026-11-29T16:41:56.738Z inactive evaluate 463 ms ok=True round 9 gap 1000 
2026-11-29T16:41:57.470Z inactive dom-query 732 ms ok=True round 9 gap 1000 
2026-11-29T16:41:57.868Z inactive locator-query 397 ms ok=True round 9 gap 1000 
2026-11-29T16:41:58.352Z inactive locator-attr 484 ms ok=True round 9 gap 1000 
2026-11-29T16:41:59.436Z inactive click-move 1084 ms ok=True round 9 gap 1000 
2026-11-29T16:41:59.902Z win2 locator-query 270 ms ok=True round 9 gap 1000 
2026-11-29T16:42:00.417Z win2 click-move 438 ms ok=True round 9 gap 1000 
2026-11-29T16:42:08.224Z inactive click-move 314 ms ok=True round 13 gap 250 
2026-11-29T16:42:10.679Z inactive click-move 325 ms ok=True round 14 gap 1000 
2026-11-29T16:42:11.306Z win2 locator-query 403 ms ok=True round 14 gap 1000 
2026-11-29T16:42:15.102Z inactive locator-query 317 ms ok=True round 15 gap 3000 
2026-11-29T16:42:15.579Z inactive locator-attr 477 ms ok=True round 15 gap 3000 
2026-11-29T16:42:21.042Z inactive click-move 5463 ms ok=True round 15 gap 3000 
2026-11-29T16:42:22.076Z win2 evaluate 1033 ms ok=True round 15 gap 3000 
2026-11-29T16:42:22.816Z win2 locator-query 513 ms ok=True round 15 gap 3000 
2026-11-29T16:42:23.691Z win2 locator-attr 875 ms ok=True round 15 gap 3000 
2026-11-29T16:42:24.670Z inactive click-move 340 ms ok=True round 16 gap 0 
2026-11-29T16:42:25.594Z win2 locator-query 713 ms ok=True round 16 gap 0 
2026-11-29T16:42:26.014Z win2 click-move 338 ms ok=True round 16 gap 0 
2026-11-29T16:42:37.260Z win2 click-move 342 ms ok=True round 21 gap 0 
2026-11-29T16:42:47.616Z inactive click-move 307 ms ok=True round 26 gap 0 
2026-11-29T16:42:49.237Z inactive click-move 333 ms ok=True round 27 gap 50 
2026-11-29T16:42:57.657Z inactive click-move 308 ms ok=True round 30 gap 3000 
2026-11-29T16:43:16.579Z win2 click-move 300 ms ok=True round 39 gap 1000 
2026-11-29T16:43:22.737Z inactive click-move 297 ms ok=True round 42 gap 50 
2026-11-29T16:43:24.332Z win2 click-move 856 ms ok=True round 42 gap 50 
2026-11-29T16:43:25.112Z inactive evaluate 469 ms ok=True round 43 gap 250 
2026-11-29T16:43:34.308Z win2 click-move 301 ms ok=True round 46 gap 0 
2026-11-29T16:43:40.090Z win2 click-move 318 ms ok=True round 49 gap 1000 
2026-11-29T16:43:45.295Z inactive click-move 341 ms ok=True round 51 gap 0 
2026-11-29T16:43:47.480Z win2 click-move 318 ms ok=True round 52 gap 50 
2026-11-29T16:43:48.398Z inactive click-move 270 ms ok=True round 53 gap 250 
2026-11-29T16:43:50.820Z inactive click-move 313 ms ok=True round 54 gap 1000 
2026-11-29T16:43:56.944Z inactive click-move 398 ms ok=True round 56 gap 0 
2026-11-29T16:43:57.705Z win2 click-move 336 ms ok=True round 56 gap 0 
2026-11-29T16:43:58.236Z inactive dom-query 341 ms ok=True round 57 gap 50 
2026-11-29T16:43:59.366Z win2 click-move 281 ms ok=True round 57 gap 50 
2026-11-29T16:44:10.833Z inactive wheel 388 ms ok=True round 1 gap 0 
2026-11-29T16:44:11.252Z inactive screenshot 418 ms ok=True round 1 gap 0 
2026-11-29T16:44:11.974Z win2 screenshot 389 ms ok=True round 1 gap 0 
2026-11-29T16:44:14.708Z inactive wheel 341 ms ok=True round 2 gap 0 
2026-11-29T16:44:15.239Z win2 frames-2 322 ms ok=True round 2 gap 0 
2026-11-29T16:44:15.540Z win2 wheel 302 ms ok=True round 2 gap 0 
2026-11-29T16:44:15.862Z win2 screenshot 322 ms ok=True round 2 gap 0 
2026-11-29T16:44:16.372Z inactive wheel 309 ms ok=True round 3 gap 0 
2026-11-29T16:44:16.632Z inactive screenshot 260 ms ok=True round 3 gap 0 
2026-11-29T16:44:16.908Z win2 frames-2 275 ms ok=True round 3 gap 0 
2026-11-29T16:44:17.336Z win2 wheel 428 ms ok=True round 3 gap 0 
2026-11-29T16:44:18.237Z inactive wheel 328 ms ok=True round 4 gap 0 
2026-11-29T16:44:18.521Z inactive screenshot 284 ms ok=True round 4 gap 0 
2026-11-29T16:44:19.271Z win2 screenshot 404 ms ok=True round 4 gap 0 
2026-11-29T16:44:19.845Z inactive frames-2 502 ms ok=True round 5 gap 0 
2026-11-29T16:44:20.361Z inactive wheel 516 ms ok=True round 5 gap 0 
2026-11-29T16:44:20.654Z inactive screenshot 293 ms ok=True round 5 gap 0 
2026-11-29T16:44:21.224Z win2 wheel 321 ms ok=True round 5 gap 0 
2026-11-29T16:44:21.532Z win2 screenshot 307 ms ok=True round 5 gap 0 
2026-11-29T16:44:22.176Z inactive frames-2 553 ms ok=True round 6 gap 0 
2026-11-29T16:44:22.576Z inactive wheel 399 ms ok=True round 6 gap 0 
2026-11-29T16:44:23.092Z win2 frames-2 277 ms ok=True round 6 gap 0 
2026-11-29T16:44:23.456Z win2 wheel 364 ms ok=True round 6 gap 0 
2026-11-29T16:44:23.782Z win2 screenshot 326 ms ok=True round 6 gap 0 
