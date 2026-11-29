# arr-covered-chrome-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 35.3 | 50.4 | 59.7 | 65.7 | 0 | 0 |
| active | dom-query | 60 | 0 | 5.2 | 41.3 | 47.4 | 47.8 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.7 | 22.7 | 41.1 | 45.6 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.3 | 2.4 | 3.6 | 29.4 | 0 | 0 |
| active | click-move | 60 | 0 | 1.8 | 3.7 | 7.2 | 24.6 | 0 | 0 |
| active | frames-2 | 6 | 0 | 13.1 | 30.7 | 36.1 | 36.1 | 0 | 0 |
| active | wheel | 6 | 0 | 17.6 | 26.3 | 34.6 | 34.6 | 0 | 0 |
| active | screenshot | 6 | 0 | 65.5 | 118.3 | 318.8 | 318.8 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 99.0 | 215.7 | 769.1 | 1146.2 | 3 | 1 |
| inactive | dom-query | 60 | 0 | 121.8 | 229.7 | 433.3 | 1277.9 | 4 | 1 |
| inactive | locator-query | 60 | 0 | 139.9 | 280.8 | 342.7 | 767.6 | 8 | 0 |
| inactive | locator-attr | 60 | 0 | 115.5 | 206.5 | 319.7 | 585.4 | 3 | 0 |
| inactive | click-move | 60 | 0 | 244.1 | 431.5 | 948.9 | 964.0 | 27 | 0 |
| inactive | frames-2 | 6 | 0 | 315.4 | 376.5 | 5220.7 | 5220.7 | 4 | 1 |
| inactive | wheel | 6 | 0 | 324.6 | 514.2 | 525.9 | 525.9 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 262.0 | 333.3 | 473.7 | 473.7 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 109.1 | 213.1 | 968.9 | 1039.0 | 2 | 1 |
| win2 | dom-query | 60 | 0 | 118.7 | 233.7 | 458.3 | 598.6 | 6 | 0 |
| win2 | locator-query | 60 | 0 | 135.8 | 329.2 | 419.7 | 496.0 | 12 | 0 |
| win2 | locator-attr | 60 | 0 | 123.8 | 238.7 | 390.8 | 8891.0 | 5 | 1 |
| win2 | click-move | 60 | 0 | 244.0 | 484.8 | 811.1 | 4073.4 | 28 | 1 |
| win2 | frames-2 | 6 | 0 | 307.6 | 394.2 | 510.3 | 510.3 | 5 | 0 |
| win2 | wheel | 6 | 0 | 314.6 | 323.5 | 445.4 | 445.4 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 401.5 | 472.6 | 505.5 | 505.5 | 6 | 0 |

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
| quiet-0 | active | visible | True | 104 | [0, 18, 51, 68, 86, 110] | 40 | 2002 |
| quiet-0 | win2 | visible | True | 10 | [425, 531, 531, 532, 888, 1420] | 10 | 2067 |
| quiet-0 | inactive | visible | True | 9 | [319, 425, 426, 426, 1208, 1424] | 10 | 2175 |
| after-rounds | active | visible | True | 107 | [1, 5, 22, 39, 56, 72] | 40 | 2022 |
| after-rounds | win2 | visible | True | 17 | [237, 237, 341, 341, 459, 780] | 13 | 2062 |
| after-rounds | inactive | visible | True | 22 | [237, 237, 341, 342, 459, 459] | 15 | 2270 |
| frame-round-1 | active | visible | True | 105 | [1, 25, 34, 50, 67, 84] | 40 | 2001 |
| frame-round-1 | win2 | visible | True | 29 | [1, 106, 209, 332, 439, 439] | 16 | 2021 |
| frame-round-1 | inactive | visible | True | 28 | [105, 210, 332, 438, 438, 546] | 14 | 2021 |
| frame-round-6 | active | visible | True | 107 | [1, 12, 29, 46, 62, 95] | 40 | 2007 |
| frame-round-6 | inactive | visible | True | 34 | [105, 209, 210, 314, 315, 420] | 18 | 2090 |
| frame-round-6 | win2 | visible | True | 34 | [105, 106, 210, 316, 316, 317] | 18 | 2100 |
visibility log active: [[153, 'visible']] lifecycle []
visibility log win2: [[18, 'visible']] lifecycle []
visibility log inactive: [[12, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:39:00.796Z inactive locator-query 343 ms ok=True round 2 gap 50 
2026-11-29T16:39:03.057Z win2 locator-query 298 ms ok=True round 3 gap 250 
2026-11-29T16:39:03.578Z win2 click-move 416 ms ok=True round 3 gap 250 
2026-11-29T16:39:09.780Z inactive evaluate 384 ms ok=True round 5 gap 3000 
2026-11-29T16:39:10.742Z inactive locator-query 768 ms ok=True round 5 gap 3000 
2026-11-29T16:39:11.328Z inactive locator-attr 585 ms ok=True round 5 gap 3000 
2026-11-29T16:39:12.292Z inactive click-move 964 ms ok=True round 5 gap 3000 
2026-11-29T16:39:13.261Z win2 evaluate 969 ms ok=True round 5 gap 3000 
2026-11-29T16:39:13.720Z win2 dom-query 458 ms ok=True round 5 gap 3000 
2026-11-29T16:39:14.057Z win2 locator-query 336 ms ok=True round 5 gap 3000 
2026-11-29T16:39:14.556Z win2 click-move 309 ms ok=True round 5 gap 3000 
2026-11-29T16:39:15.579Z inactive click-move 386 ms ok=True round 6 gap 0 
2026-11-29T16:39:16.619Z win2 evaluate 1039 ms ok=True round 6 gap 0 
2026-11-29T16:39:16.930Z win2 dom-query 310 ms ok=True round 6 gap 0 
2026-11-29T16:39:17.359Z win2 locator-attr 326 ms ok=True round 6 gap 0 
2026-11-29T16:39:18.133Z win2 click-move 774 ms ok=True round 6 gap 0 
2026-11-29T16:39:18.728Z inactive locator-query 281 ms ok=True round 7 gap 50 
2026-11-29T16:39:19.778Z inactive click-move 949 ms ok=True round 7 gap 50 
2026-11-29T16:39:20.185Z win2 dom-query 292 ms ok=True round 7 gap 50 
2026-11-29T16:39:22.309Z inactive evaluate 1146 ms ok=True round 8 gap 250 
2026-11-29T16:39:23.701Z inactive click-move 756 ms ok=True round 8 gap 250 
2026-11-29T16:39:24.939Z win2 click-move 609 ms ok=True round 8 gap 250 
2026-11-29T16:39:27.291Z inactive dom-query 1278 ms ok=True round 9 gap 1000 
2026-11-29T16:39:28.855Z win2 click-move 652 ms ok=True round 9 gap 1000 
2026-11-29T16:39:32.739Z inactive evaluate 769 ms ok=True round 10 gap 3000 
2026-11-29T16:39:33.257Z inactive locator-query 336 ms ok=True round 10 gap 3000 
2026-11-29T16:39:33.558Z inactive locator-attr 300 ms ok=True round 10 gap 3000 
2026-11-29T16:39:34.002Z inactive click-move 444 ms ok=True round 10 gap 3000 
2026-11-29T16:39:34.671Z win2 locator-query 420 ms ok=True round 10 gap 3000 
2026-11-29T16:39:35.553Z win2 click-move 811 ms ok=True round 10 gap 3000 
2026-11-29T16:39:36.061Z inactive dom-query 293 ms ok=True round 11 gap 0 
2026-11-29T16:39:36.354Z inactive locator-query 293 ms ok=True round 11 gap 0 
2026-11-29T16:39:36.844Z inactive click-move 387 ms ok=True round 11 gap 0 
2026-11-29T16:39:37.636Z win2 dom-query 599 ms ok=True round 11 gap 0 
2026-11-29T16:39:38.134Z win2 locator-query 496 ms ok=True round 11 gap 0 
2026-11-29T16:39:38.525Z win2 locator-attr 391 ms ok=True round 11 gap 0 
2026-11-29T16:39:38.801Z win2 click-move 276 ms ok=True round 11 gap 0 
2026-11-29T16:39:39.940Z inactive click-move 619 ms ok=True round 12 gap 50 
2026-11-29T16:39:41.615Z inactive locator-query 293 ms ok=True round 13 gap 250 
2026-11-29T16:39:42.936Z win2 click-move 485 ms ok=True round 13 gap 250 
2026-11-29T16:39:44.763Z inactive click-move 432 ms ok=True round 14 gap 1000 
2026-11-29T16:39:45.276Z win2 dom-query 285 ms ok=True round 14 gap 1000 
2026-11-29T16:39:54.264Z win2 locator-attr 8891 ms ok=True round 14 gap 1000 
2026-11-29T16:39:58.338Z win2 click-move 4073 ms ok=True round 14 gap 1000 
2026-11-29T16:40:01.850Z inactive dom-query 361 ms ok=True round 15 gap 3000 
2026-11-29T16:40:03.234Z win2 click-move 445 ms ok=True round 15 gap 3000 
2026-11-29T16:40:04.129Z inactive click-move 328 ms ok=True round 16 gap 0 
2026-11-29T16:40:05.029Z win2 click-move 338 ms ok=True round 16 gap 0 
2026-11-29T16:40:06.762Z win2 click-move 315 ms ok=True round 17 gap 50 
2026-11-29T16:40:07.770Z inactive click-move 314 ms ok=True round 18 gap 250 
2026-11-29T16:40:08.425Z win2 locator-query 343 ms ok=True round 18 gap 250 
2026-11-29T16:40:10.492Z inactive locator-attr 320 ms ok=True round 19 gap 1000 
2026-11-29T16:40:11.377Z win2 locator-query 329 ms ok=True round 19 gap 1000 
2026-11-29T16:40:16.386Z win2 click-move 263 ms ok=True round 20 gap 3000 
2026-11-29T16:40:20.075Z inactive locator-query 287 ms ok=True round 23 gap 250 
2026-11-29T16:40:29.081Z win2 click-move 679 ms ok=True round 25 gap 3000 
2026-11-29T16:40:30.383Z win2 dom-query 394 ms ok=True round 26 gap 0 
2026-11-29T16:40:31.011Z win2 click-move 295 ms ok=True round 26 gap 0 
2026-11-29T16:40:31.842Z inactive click-move 312 ms ok=True round 27 gap 50 
2026-11-29T16:40:33.758Z inactive click-move 251 ms ok=True round 28 gap 250 
2026-11-29T16:40:34.294Z win2 locator-query 331 ms ok=True round 28 gap 250 
2026-11-29T16:40:36.879Z inactive click-move 677 ms ok=True round 29 gap 1000 
2026-11-29T16:40:37.469Z win2 locator-query 267 ms ok=True round 29 gap 1000 
2026-11-29T16:40:43.759Z win2 locator-attr 319 ms ok=True round 31 gap 0 
2026-11-29T16:40:44.067Z win2 click-move 307 ms ok=True round 31 gap 0 
2026-11-29T16:40:44.817Z inactive dom-query 433 ms ok=True round 32 gap 50 
2026-11-29T16:40:45.336Z inactive click-move 316 ms ok=True round 32 gap 50 
2026-11-29T16:40:47.339Z inactive click-move 334 ms ok=True round 33 gap 250 
2026-11-29T16:40:48.378Z win2 click-move 431 ms ok=True round 33 gap 250 
2026-11-29T16:40:58.201Z win2 locator-attr 328 ms ok=True round 37 gap 50 
2026-11-29T16:40:58.544Z win2 click-move 343 ms ok=True round 37 gap 50 
2026-11-29T16:41:00.610Z win2 click-move 446 ms ok=True round 38 gap 250 
2026-11-29T16:41:03.165Z win2 click-move 322 ms ok=True round 39 gap 1000 
2026-11-29T16:41:10.258Z inactive click-move 305 ms ok=True round 42 gap 50 
2026-11-29T16:41:11.254Z win2 click-move 336 ms ok=True round 42 gap 50 
2026-11-29T16:41:12.343Z inactive click-move 299 ms ok=True round 43 gap 250 
2026-11-29T16:41:15.253Z inactive click-move 338 ms ok=True round 44 gap 1000 
2026-11-29T16:41:15.806Z win2 locator-query 347 ms ok=True round 44 gap 1000 
2026-11-29T16:41:20.241Z win2 locator-query 258 ms ok=True round 45 gap 3000 
2026-11-29T16:41:21.639Z inactive click-move 353 ms ok=True round 46 gap 0 
2026-11-29T16:41:24.083Z win2 locator-query 258 ms ok=True round 47 gap 50 
2026-11-29T16:41:24.498Z win2 click-move 336 ms ok=True round 47 gap 50 
2026-11-29T16:41:35.034Z win2 click-move 337 ms ok=True round 51 gap 0 
2026-11-29T16:41:36.009Z inactive click-move 351 ms ok=True round 52 gap 50 
2026-11-29T16:41:37.016Z win2 click-move 317 ms ok=True round 52 gap 50 
2026-11-29T16:41:39.031Z win2 click-move 397 ms ok=True round 53 gap 250 
2026-11-29T16:41:41.054Z inactive click-move 351 ms ok=True round 54 gap 1000 
2026-11-29T16:41:41.786Z win2 click-move 317 ms ok=True round 54 gap 1000 
2026-11-29T16:41:45.560Z inactive click-move 322 ms ok=True round 55 gap 3000 
2026-11-29T16:41:47.174Z inactive click-move 335 ms ok=True round 56 gap 0 
2026-11-29T16:41:48.854Z inactive click-move 336 ms ok=True round 57 gap 50 
2026-11-29T16:41:49.755Z win2 click-move 332 ms ok=True round 57 gap 50 
2026-11-29T16:41:50.772Z inactive click-move 267 ms ok=True round 58 gap 250 
2026-11-29T16:41:51.626Z win2 click-move 327 ms ok=True round 58 gap 250 
2026-11-29T16:41:53.620Z inactive click-move 293 ms ok=True round 59 gap 1000 
2026-11-29T16:41:57.940Z inactive locator-query 272 ms ok=True round 60 gap 3000 
2026-11-29T16:41:58.454Z inactive click-move 424 ms ok=True round 60 gap 3000 
2026-11-29T16:41:59.017Z win2 locator-query 251 ms ok=True round 60 gap 3000 
2026-11-29T16:42:02.398Z active screenshot 319 ms ok=True round 1 gap 0 
2026-11-29T16:42:03.135Z inactive wheel 514 ms ok=True round 1 gap 0 
2026-11-29T16:42:03.609Z inactive screenshot 474 ms ok=True round 1 gap 0 
2026-11-29T16:42:04.119Z win2 frames-2 510 ms ok=True round 1 gap 0 
2026-11-29T16:42:04.436Z win2 wheel 316 ms ok=True round 1 gap 0 
2026-11-29T16:42:04.909Z win2 screenshot 473 ms ok=True round 1 gap 0 
2026-11-29T16:42:07.820Z inactive wheel 313 ms ok=True round 2 gap 0 
2026-11-29T16:42:08.082Z inactive screenshot 262 ms ok=True round 2 gap 0 
2026-11-29T16:42:08.446Z win2 frames-2 364 ms ok=True round 2 gap 0 
2026-11-29T16:42:08.758Z win2 wheel 312 ms ok=True round 2 gap 0 
2026-11-29T16:42:09.225Z win2 screenshot 466 ms ok=True round 2 gap 0 
2026-11-29T16:42:09.755Z inactive frames-2 366 ms ok=True round 3 gap 0 
2026-11-29T16:42:10.080Z inactive wheel 325 ms ok=True round 3 gap 0 
2026-11-29T16:42:10.337Z inactive screenshot 257 ms ok=True round 3 gap 0 
2026-11-29T16:42:10.732Z win2 frames-2 394 ms ok=True round 3 gap 0 
2026-11-29T16:42:11.047Z win2 wheel 315 ms ok=True round 3 gap 0 
2026-11-29T16:42:11.449Z win2 screenshot 401 ms ok=True round 3 gap 0 
2026-11-29T16:42:11.942Z inactive frames-2 377 ms ok=True round 4 gap 0 
2026-11-29T16:42:12.262Z inactive wheel 317 ms ok=True round 4 gap 0 
2026-11-29T16:42:12.585Z inactive screenshot 324 ms ok=True round 4 gap 0 
2026-11-29T16:42:12.893Z win2 frames-2 308 ms ok=True round 4 gap 0 
2026-11-29T16:42:13.218Z win2 wheel 323 ms ok=True round 4 gap 0 
2026-11-29T16:42:13.562Z win2 screenshot 344 ms ok=True round 4 gap 0 
2026-11-29T16:42:13.958Z inactive frames-2 315 ms ok=True round 5 gap 0 
2026-11-29T16:42:14.485Z inactive wheel 526 ms ok=True round 5 gap 0 
2026-11-29T16:42:14.818Z inactive screenshot 333 ms ok=True round 5 gap 0 
2026-11-29T16:42:15.731Z win2 screenshot 506 ms ok=True round 5 gap 0 
2026-11-29T16:42:21.056Z inactive frames-2 5221 ms ok=True round 6 gap 0 
2026-11-29T16:42:21.492Z inactive wheel 435 ms ok=True round 6 gap 0 
2026-11-29T16:42:22.009Z win2 frames-2 271 ms ok=True round 6 gap 0 
2026-11-29T16:42:22.454Z win2 wheel 445 ms ok=True round 6 gap 0 
2026-11-29T16:42:22.768Z win2 screenshot 313 ms ok=True round 6 gap 0 
