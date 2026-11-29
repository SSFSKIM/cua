# arr-minimized-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 33.9 | 45.2 | 48.8 | 66.2 | 0 | 0 |
| active | dom-query | 60 | 0 | 2.3 | 40.8 | 43.2 | 49.7 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.0 | 9.4 | 39.6 | 52.3 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.2 | 2.6 | 4.7 | 37.7 | 0 | 0 |
| active | click-move | 60 | 0 | 1.7 | 2.8 | 6.4 | 32.7 | 0 | 0 |
| active | frames-2 | 6 | 0 | 10.1 | 27.7 | 45.7 | 45.7 | 0 | 0 |
| active | wheel | 6 | 0 | 17.5 | 18.4 | 34.3 | 34.3 | 0 | 0 |
| active | screenshot | 6 | 0 | 67.3 | 103.8 | 376.0 | 376.0 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 102.6 | 226.8 | 396.3 | 668.2 | 3 | 0 |
| inactive | dom-query | 60 | 0 | 121.0 | 225.2 | 426.7 | 520.3 | 3 | 0 |
| inactive | locator-query | 60 | 0 | 132.9 | 253.3 | 353.1 | 439.2 | 7 | 0 |
| inactive | locator-attr | 60 | 0 | 119.1 | 219.4 | 275.7 | 422.9 | 2 | 0 |
| inactive | click-move | 60 | 0 | 251.3 | 425.3 | 540.2 | 633.1 | 30 | 0 |
| inactive | frames-2 | 6 | 0 | 294.7 | 315.3 | 747.9 | 747.9 | 4 | 0 |
| inactive | wheel | 6 | 0 | 324.7 | 433.9 | 549.1 | 549.1 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 365.3 | 464.8 | 522.1 | 522.1 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 106.4 | 224.8 | 424.5 | 1148.0 | 5 | 1 |
| win2 | dom-query | 60 | 0 | 122.4 | 221.6 | 249.0 | 335.1 | 1 | 0 |
| win2 | locator-query | 60 | 0 | 128.1 | 251.5 | 427.1 | 542.6 | 8 | 0 |
| win2 | locator-attr | 60 | 0 | 122.5 | 226.0 | 335.6 | 4268.9 | 2 | 1 |
| win2 | click-move | 60 | 0 | 235.5 | 348.2 | 538.7 | 1201.0 | 23 | 1 |
| win2 | frames-2 | 6 | 0 | 304.7 | 327.3 | 416.0 | 416.0 | 5 | 0 |
| win2 | wheel | 6 | 0 | 311.0 | 337.7 | 391.9 | 391.9 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 331.6 | 356.0 | 363.1 | 363.1 | 5 | 0 |

window changes: none

screenshots by route, per cell: active screencast 6; inactive screencast 6; win2 screencast 6
two-frame waits cut at the 5 s cap, per cell: active 0/6, inactive 0/6, win2 0/6

arrangement minimized: held at every check: True
  after-arrange: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-round-1: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-rounds: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-frames: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-press: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
press test (minimized): the page saw the click: False; the arrangement after it: held=True (Chrome says minimized; 1 Chrome window(s) on screen)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 10, 26, 43, 64, 79] | 40 | 2010 |
| quiet-0 | win2 | visible | True | 31 | [105, 208, 208, 312, 312, 416] | 18 | 2003 |
| quiet-0 | inactive | visible | True | 31 | [105, 208, 208, 312, 312, 416] | 16 | 2109 |
| after-rounds | active | visible | True | 121 | [1, 4, 21, 37, 54, 71] | 40 | 2004 |
| after-rounds | inactive | visible | True | 30 | [108, 316, 317, 423, 423, 643] | 18 | 2119 |
| after-rounds | win2 | visible | True | 31 | [212, 316, 316, 316, 423, 423] | 19 | 2119 |
| frame-round-1 | active | visible | True | 122 | [0, 7, 24, 41, 58, 74] | 40 | 2011 |
| frame-round-1 | win2 | visible | True | 33 | [108, 108, 215, 216, 216, 319] | 17 | 2031 |
| frame-round-1 | inactive | visible | True | 29 | [108, 109, 216, 319, 320, 433] | 17 | 2032 |
| frame-round-6 | active | visible | True | 120 | [1, 6, 23, 40, 57, 74] | 40 | 2012 |
| frame-round-6 | win2 | visible | True | 21 | [2, 105, 105, 416, 732, 940] | 15 | 2064 |
| frame-round-6 | inactive | visible | True | 20 | [2, 104, 104, 416, 523, 940] | 13 | 2065 |
visibility log active: [[195, 'visible']] lifecycle []
visibility log inactive: [[12, 'visible']] lifecycle []
visibility log win2: [[57, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:49:46.488Z inactive evaluate 327 ms ok=True round 1 gap 0 
2026-11-29T16:49:47.245Z inactive click-move 324 ms ok=True round 1 gap 0 
2026-11-29T16:49:49.700Z win2 click-move 439 ms ok=True round 2 gap 50 
2026-11-29T16:49:53.439Z inactive click-move 309 ms ok=True round 4 gap 1000 
2026-11-29T16:49:57.773Z inactive locator-query 311 ms ok=True round 5 gap 3000 
2026-11-29T16:49:58.305Z inactive click-move 425 ms ok=True round 5 gap 3000 
2026-11-29T16:49:59.628Z inactive locator-query 305 ms ok=True round 6 gap 0 
2026-11-29T16:50:00.193Z inactive click-move 440 ms ok=True round 6 gap 0 
2026-11-29T16:50:01.289Z win2 click-move 460 ms ok=True round 6 gap 0 
2026-11-29T16:50:02.127Z inactive click-move 331 ms ok=True round 7 gap 50 
2026-11-29T16:50:06.408Z inactive evaluate 396 ms ok=True round 9 gap 1000 
2026-11-29T16:50:07.054Z inactive click-move 324 ms ok=True round 9 gap 1000 
2026-11-29T16:50:07.939Z win2 click-move 382 ms ok=True round 9 gap 1000 
2026-11-29T16:50:11.926Z inactive click-move 453 ms ok=True round 10 gap 3000 
2026-11-29T16:50:12.258Z win2 evaluate 332 ms ok=True round 10 gap 3000 
2026-11-29T16:50:13.372Z inactive locator-query 258 ms ok=True round 11 gap 0 
2026-11-29T16:50:16.432Z win2 click-move 273 ms ok=True round 12 gap 50 
2026-11-29T16:50:26.137Z inactive click-move 315 ms ok=True round 16 gap 0 
2026-11-29T16:50:26.565Z win2 dom-query 335 ms ok=True round 16 gap 0 
2026-11-29T16:50:26.868Z win2 locator-query 303 ms ok=True round 16 gap 0 
2026-11-29T16:50:31.137Z win2 locator-attr 4269 ms ok=True round 16 gap 0 
2026-11-29T16:50:32.339Z win2 click-move 1201 ms ok=True round 16 gap 0 
2026-11-29T16:50:33.067Z inactive evaluate 668 ms ok=True round 17 gap 50 
2026-11-29T16:50:33.587Z inactive dom-query 520 ms ok=True round 17 gap 50 
2026-11-29T16:50:34.210Z inactive click-move 312 ms ok=True round 17 gap 50 
2026-11-29T16:50:34.843Z win2 locator-query 427 ms ok=True round 17 gap 50 
2026-11-29T16:50:36.096Z inactive locator-query 353 ms ok=True round 18 gap 250 
2026-11-29T16:50:39.111Z inactive click-move 441 ms ok=True round 19 gap 1000 
2026-11-29T16:50:39.952Z win2 click-move 433 ms ok=True round 19 gap 1000 
2026-11-29T16:50:44.043Z inactive click-move 333 ms ok=True round 20 gap 3000 
2026-11-29T16:50:51.114Z inactive click-move 251 ms ok=True round 24 gap 1000 
2026-11-29T16:50:55.886Z win2 evaluate 317 ms ok=True round 25 gap 3000 
2026-11-29T16:50:56.356Z win2 locator-query 258 ms ok=True round 25 gap 3000 
2026-11-29T16:50:58.257Z win2 click-move 316 ms ok=True round 26 gap 0 
2026-11-29T16:51:00.706Z inactive locator-query 439 ms ok=True round 28 gap 250 
2026-11-29T16:51:01.198Z inactive click-move 358 ms ok=True round 28 gap 250 
2026-11-29T16:51:01.999Z win2 click-move 323 ms ok=True round 28 gap 250 
2026-11-29T16:51:03.819Z inactive locator-attr 423 ms ok=True round 29 gap 1000 
2026-11-29T16:51:04.112Z inactive click-move 293 ms ok=True round 29 gap 1000 
2026-11-29T16:51:08.966Z inactive click-move 361 ms ok=True round 30 gap 3000 
2026-11-29T16:51:10.029Z win2 click-move 318 ms ok=True round 30 gap 3000 
2026-11-29T16:51:13.071Z win2 locator-query 543 ms ok=True round 32 gap 50 
2026-11-29T16:51:13.738Z win2 click-move 539 ms ok=True round 32 gap 50 
2026-11-29T16:51:14.456Z inactive dom-query 427 ms ok=True round 33 gap 250 
2026-11-29T16:51:14.747Z inactive locator-query 291 ms ok=True round 33 gap 250 
2026-11-29T16:51:15.165Z inactive click-move 334 ms ok=True round 33 gap 250 
2026-11-29T16:51:15.613Z win2 locator-query 251 ms ok=True round 33 gap 250 
2026-11-29T16:51:17.762Z inactive click-move 314 ms ok=True round 34 gap 1000 
2026-11-29T16:51:23.379Z win2 evaluate 1148 ms ok=True round 35 gap 3000 
2026-11-29T16:51:23.982Z win2 click-move 286 ms ok=True round 35 gap 3000 
2026-11-29T16:51:25.139Z inactive click-move 633 ms ok=True round 36 gap 0 
2026-11-29T16:51:26.107Z win2 click-move 333 ms ok=True round 36 gap 0 
2026-11-29T16:51:28.506Z inactive dom-query 307 ms ok=True round 38 gap 250 
2026-11-29T16:51:31.546Z inactive click-move 321 ms ok=True round 39 gap 1000 
2026-11-29T16:51:32.028Z win2 locator-query 251 ms ok=True round 39 gap 1000 
2026-11-29T16:51:36.427Z inactive click-move 311 ms ok=True round 40 gap 3000 
2026-11-29T16:51:37.342Z win2 click-move 328 ms ok=True round 40 gap 3000 
2026-11-29T16:51:39.044Z win2 click-move 335 ms ok=True round 41 gap 0 
2026-11-29T16:51:41.834Z inactive click-move 341 ms ok=True round 43 gap 250 
2026-11-29T16:51:44.667Z inactive click-move 352 ms ok=True round 44 gap 1000 
2026-11-29T16:51:50.066Z win2 click-move 348 ms ok=True round 45 gap 3000 
2026-11-29T16:51:51.253Z inactive click-move 540 ms ok=True round 46 gap 0 
2026-11-29T16:51:53.094Z inactive click-move 335 ms ok=True round 47 gap 50 
2026-11-29T16:51:53.692Z win2 locator-query 335 ms ok=True round 47 gap 50 
2026-11-29T16:51:55.455Z inactive click-move 349 ms ok=True round 48 gap 250 
2026-11-29T16:51:56.125Z win2 locator-query 363 ms ok=True round 48 gap 250 
2026-11-29T16:51:56.622Z win2 click-move 306 ms ok=True round 48 gap 250 
2026-11-29T16:52:06.013Z inactive locator-query 253 ms ok=True round 52 gap 50 
2026-11-29T16:52:06.572Z inactive click-move 311 ms ok=True round 52 gap 50 
2026-11-29T16:52:07.435Z win2 click-move 282 ms ok=True round 52 gap 50 
2026-11-29T16:52:09.247Z win2 click-move 345 ms ok=True round 53 gap 250 
2026-11-29T16:52:16.351Z win2 click-move 336 ms ok=True round 55 gap 3000 
2026-11-29T16:52:17.225Z inactive click-move 322 ms ok=True round 56 gap 0 
2026-11-29T16:52:18.038Z win2 click-move 339 ms ok=True round 56 gap 0 
2026-11-29T16:52:18.815Z inactive locator-attr 276 ms ok=True round 57 gap 50 
2026-11-29T16:52:19.176Z inactive click-move 361 ms ok=True round 57 gap 50 
2026-11-29T16:52:19.467Z win2 evaluate 291 ms ok=True round 57 gap 50 
2026-11-29T16:52:20.134Z win2 click-move 329 ms ok=True round 57 gap 50 
2026-11-29T16:52:21.356Z inactive click-move 351 ms ok=True round 58 gap 250 
2026-11-29T16:52:24.566Z win2 click-move 335 ms ok=True round 59 gap 1000 
2026-11-29T16:52:28.512Z inactive click-move 528 ms ok=True round 60 gap 3000 
2026-11-29T16:52:28.937Z win2 evaluate 425 ms ok=True round 60 gap 3000 
2026-11-29T16:52:29.595Z win2 locator-attr 336 ms ok=True round 60 gap 3000 
2026-11-29T16:52:29.916Z win2 click-move 321 ms ok=True round 60 gap 3000 
2026-11-29T16:52:32.719Z active screenshot 376 ms ok=True round 1 gap 0 
2026-11-29T16:52:33.265Z inactive wheel 325 ms ok=True round 1 gap 0 
2026-11-29T16:52:33.730Z inactive screenshot 464 ms ok=True round 1 gap 0 
2026-11-29T16:52:34.018Z win2 frames-2 288 ms ok=True round 1 gap 0 
2026-11-29T16:52:34.325Z win2 wheel 307 ms ok=True round 1 gap 0 
2026-11-29T16:52:34.681Z win2 screenshot 356 ms ok=True round 1 gap 0 
2026-11-29T16:52:37.207Z inactive frames-2 295 ms ok=True round 2 gap 0 
2026-11-29T16:52:37.756Z inactive wheel 549 ms ok=True round 2 gap 0 
2026-11-29T16:52:38.279Z inactive screenshot 522 ms ok=True round 2 gap 0 
2026-11-29T16:52:38.584Z win2 frames-2 305 ms ok=True round 2 gap 0 
2026-11-29T16:52:38.922Z win2 wheel 338 ms ok=True round 2 gap 0 
2026-11-29T16:52:39.263Z win2 screenshot 341 ms ok=True round 2 gap 0 
2026-11-29T16:52:39.906Z inactive wheel 325 ms ok=True round 3 gap 0 
2026-11-29T16:52:40.452Z win2 frames-2 316 ms ok=True round 3 gap 0 
2026-11-29T16:52:40.845Z win2 wheel 392 ms ok=True round 3 gap 0 
2026-11-29T16:52:41.177Z win2 screenshot 332 ms ok=True round 3 gap 0 
2026-11-29T16:52:41.631Z inactive frames-2 315 ms ok=True round 4 gap 0 
2026-11-29T16:52:42.065Z inactive wheel 434 ms ok=True round 4 gap 0 
2026-11-29T16:52:42.530Z inactive screenshot 465 ms ok=True round 4 gap 0 
2026-11-29T16:52:43.046Z win2 wheel 326 ms ok=True round 4 gap 0 
2026-11-29T16:52:44.107Z inactive frames-2 748 ms ok=True round 5 gap 0 
2026-11-29T16:52:44.417Z inactive wheel 309 ms ok=True round 5 gap 0 
2026-11-29T16:52:44.783Z inactive screenshot 365 ms ok=True round 5 gap 0 
2026-11-29T16:52:45.110Z win2 frames-2 327 ms ok=True round 5 gap 0 
2026-11-29T16:52:45.421Z win2 wheel 311 ms ok=True round 5 gap 0 
2026-11-29T16:52:45.785Z win2 screenshot 363 ms ok=True round 5 gap 0 
2026-11-29T16:52:46.182Z inactive frames-2 315 ms ok=True round 6 gap 0 
2026-11-29T16:52:46.606Z inactive wheel 424 ms ok=True round 6 gap 0 
2026-11-29T16:52:46.938Z inactive screenshot 331 ms ok=True round 6 gap 0 
2026-11-29T16:52:47.354Z win2 frames-2 416 ms ok=True round 6 gap 0 
2026-11-29T16:52:47.814Z win2 screenshot 250 ms ok=True round 6 gap 0 
