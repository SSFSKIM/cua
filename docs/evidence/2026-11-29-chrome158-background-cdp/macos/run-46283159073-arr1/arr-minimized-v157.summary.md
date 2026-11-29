# arr-minimized-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 12.1 | 42.2 | 50.1 | 61.5 | 0 | 0 |
| active | dom-query | 60 | 0 | 2.4 | 36.2 | 46.4 | 50.9 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.4 | 22.6 | 36.3 | 41.9 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.3 | 2.8 | 4.9 | 7.5 | 0 | 0 |
| active | click-move | 60 | 0 | 1.7 | 4.0 | 8.0 | 9.3 | 0 | 0 |
| active | frames-2 | 6 | 0 | 16.6 | 26.8 | 35.0 | 35.0 | 0 | 0 |
| active | wheel | 6 | 0 | 16.7 | 17.1 | 20.6 | 20.6 | 0 | 0 |
| active | screenshot | 6 | 0 | 52.7 | 132.9 | 330.1 | 330.1 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 64.1 | 229.9 | 723.6 | 957.0 | 5 | 0 |
| inactive | dom-query | 60 | 0 | 120.5 | 211.2 | 611.4 | 953.3 | 2 | 0 |
| inactive | locator-query | 60 | 0 | 123.0 | 306.3 | 522.6 | 761.2 | 7 | 0 |
| inactive | locator-attr | 60 | 0 | 100.8 | 220.3 | 353.5 | 494.7 | 5 | 0 |
| inactive | click-move | 60 | 0 | 221.4 | 525.4 | 873.1 | 1249.1 | 21 | 1 |
| inactive | frames-2 | 6 | 0 | 177.6 | 266.0 | 321.5 | 321.5 | 3 | 0 |
| inactive | wheel | 6 | 0 | 324.0 | 360.1 | 445.9 | 445.9 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 284.6 | 319.7 | 345.7 | 345.7 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 107.8 | 378.6 | 836.0 | 1043.4 | 8 | 1 |
| win2 | dom-query | 60 | 0 | 104.4 | 209.5 | 631.4 | 986.9 | 4 | 0 |
| win2 | locator-query | 60 | 0 | 127.9 | 227.4 | 562.3 | 776.0 | 3 | 0 |
| win2 | locator-attr | 60 | 0 | 103.4 | 202.3 | 232.1 | 257.4 | 1 | 0 |
| win2 | click-move | 60 | 0 | 226.1 | 332.7 | 737.3 | 10004.5 | 21 | 1 |
| win2 | frames-2 | 6 | 0 | 143.6 | 190.8 | 420.5 | 420.5 | 1 | 0 |
| win2 | wheel | 6 | 0 | 223.1 | 313.3 | 320.7 | 320.7 | 3 | 0 |
| win2 | screenshot | 6 | 0 | 243.7 | 273.3 | 279.6 | 279.6 | 2 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 94 | [1, 29, 46, 75, 100, 121] | 40 | 2013 |
| quiet-0 | inactive | visible | True | 8 | [213, 420, 525, 731, 1043, 1563] | 9 | 2062 |
| quiet-0 | win2 | visible | True | 8 | [214, 318, 525, 732, 1044, 1462] | 9 | 2275 |
| after-rounds | active | visible | True | 106 | [3, 17, 50, 67, 100, 117] | 40 | 2002 |
| after-rounds | inactive | visible | True | 30 | [286, 392, 393, 393, 606, 709] | 17 | 2093 |
| after-rounds | win2 | visible | True | 34 | [105, 288, 393, 393, 606, 709] | 17 | 2196 |
| frame-round-1 | active | visible | True | 106 | [0, 27, 60, 94, 110, 144] | 40 | 2027 |
| frame-round-1 | inactive | visible | True | 31 | [104, 105, 208, 312, 313, 418] | 19 | 2002 |
| frame-round-1 | win2 | visible | True | 32 | [104, 105, 208, 313, 313, 418] | 19 | 2002 |
| frame-round-6 | active | visible | True | 101 | [0, 16, 33, 49, 66, 100] | 40 | 2005 |
| frame-round-6 | inactive | visible | True | 38 | [104, 104, 209, 209, 313, 313] | 19 | 2095 |
| frame-round-6 | win2 | visible | True | 38 | [104, 104, 209, 209, 313, 313] | 20 | 2095 |
visibility log active: [[164, 'visible']] lifecycle []
visibility log inactive: [[19, 'visible']] lifecycle []
visibility log win2: [[30, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:46:17.451Z inactive locator-query 761 ms ok=True round 1 gap 0 
2026-11-29T16:46:18.406Z inactive click-move 873 ms ok=True round 1 gap 0 
2026-11-29T16:46:18.902Z win2 dom-query 393 ms ok=True round 1 gap 0 
2026-11-29T16:46:19.844Z win2 click-move 623 ms ok=True round 1 gap 0 
2026-11-29T16:46:21.126Z inactive click-move 652 ms ok=True round 2 gap 50 
2026-11-29T16:46:21.505Z win2 evaluate 379 ms ok=True round 2 gap 50 
2026-11-29T16:46:22.376Z win2 click-move 322 ms ok=True round 2 gap 50 
2026-11-29T16:46:25.635Z inactive locator-attr 353 ms ok=True round 4 gap 1000 
2026-11-29T16:46:25.948Z inactive click-move 313 ms ok=True round 4 gap 1000 
2026-11-29T16:46:31.000Z win2 click-move 333 ms ok=True round 5 gap 3000 
2026-11-29T16:46:33.039Z inactive locator-attr 255 ms ok=True round 7 gap 50 
2026-11-29T16:46:33.356Z inactive click-move 317 ms ok=True round 7 gap 50 
2026-11-29T16:46:35.966Z win2 evaluate 836 ms ok=True round 8 gap 250 
2026-11-29T16:46:38.735Z inactive click-move 426 ms ok=True round 9 gap 1000 
2026-11-29T16:46:39.543Z win2 click-move 413 ms ok=True round 9 gap 1000 
2026-11-29T16:46:43.612Z inactive click-move 294 ms ok=True round 10 gap 3000 
2026-11-29T16:46:45.209Z inactive evaluate 724 ms ok=True round 11 gap 0 
2026-11-29T16:46:45.630Z inactive locator-query 316 ms ok=True round 11 gap 0 
2026-11-29T16:46:46.277Z inactive click-move 408 ms ok=True round 11 gap 0 
2026-11-29T16:46:46.821Z win2 evaluate 544 ms ok=True round 11 gap 0 
2026-11-29T16:46:47.808Z win2 dom-query 987 ms ok=True round 11 gap 0 
2026-11-29T16:46:48.371Z win2 locator-query 562 ms ok=True round 11 gap 0 
2026-11-29T16:46:49.071Z win2 click-move 520 ms ok=True round 11 gap 0 
2026-11-29T16:46:49.615Z inactive evaluate 460 ms ok=True round 12 gap 50 
2026-11-29T16:46:50.227Z inactive dom-query 611 ms ok=True round 12 gap 50 
2026-11-29T16:46:50.682Z inactive locator-query 454 ms ok=True round 12 gap 50 
2026-11-29T16:46:51.177Z inactive locator-attr 495 ms ok=True round 12 gap 50 
2026-11-29T16:46:52.426Z inactive click-move 1249 ms ok=True round 12 gap 50 
2026-11-29T16:46:52.842Z win2 evaluate 415 ms ok=True round 12 gap 50 
2026-11-29T16:46:54.100Z win2 click-move 737 ms ok=True round 12 gap 50 
2026-11-29T16:46:54.648Z inactive evaluate 282 ms ok=True round 13 gap 250 
2026-11-29T16:46:55.710Z inactive click-move 543 ms ok=True round 13 gap 250 
2026-11-29T16:46:56.468Z win2 dom-query 631 ms ok=True round 13 gap 250 
2026-11-29T16:46:59.375Z win2 click-move 255 ms ok=True round 14 gap 1000 
2026-11-29T16:47:03.149Z inactive click-move 332 ms ok=True round 15 gap 3000 
2026-11-29T16:47:15.033Z win2 click-move 10005 ms ok=True round 16 gap 0 
2026-11-29T16:47:16.074Z inactive evaluate 957 ms ok=True round 17 gap 50 
2026-11-29T16:47:17.028Z inactive dom-query 953 ms ok=True round 17 gap 50 
2026-11-29T16:47:17.551Z inactive locator-query 523 ms ok=True round 17 gap 50 
2026-11-29T16:47:17.880Z inactive locator-attr 329 ms ok=True round 17 gap 50 
2026-11-29T16:47:18.489Z inactive click-move 609 ms ok=True round 17 gap 50 
2026-11-29T16:47:19.016Z win2 evaluate 526 ms ok=True round 17 gap 50 
2026-11-29T16:47:19.866Z win2 click-move 328 ms ok=True round 17 gap 50 
2026-11-29T16:47:21.794Z win2 click-move 312 ms ok=True round 18 gap 250 
2026-11-29T16:47:24.304Z win2 click-move 322 ms ok=True round 19 gap 1000 
2026-11-29T16:47:29.774Z win2 evaluate 296 ms ok=True round 21 gap 0 
2026-11-29T16:47:31.536Z win2 click-move 286 ms ok=True round 22 gap 50 
2026-11-29T16:47:33.146Z win2 click-move 327 ms ok=True round 23 gap 250 
2026-11-29T16:47:40.820Z inactive click-move 306 ms ok=True round 26 gap 0 
2026-11-29T16:47:41.532Z win2 locator-attr 257 ms ok=True round 26 gap 0 
2026-11-29T16:47:41.844Z win2 click-move 311 ms ok=True round 26 gap 0 
2026-11-29T16:47:44.446Z inactive click-move 542 ms ok=True round 28 gap 250 
2026-11-29T16:47:47.555Z win2 click-move 321 ms ok=True round 29 gap 1000 
2026-11-29T16:47:52.379Z inactive evaluate 314 ms ok=True round 31 gap 0 
2026-11-29T16:47:56.381Z win2 locator-query 336 ms ok=True round 33 gap 250 
2026-11-29T16:48:05.125Z win2 click-move 381 ms ok=True round 36 gap 0 
2026-11-29T16:48:09.524Z inactive locator-query 306 ms ok=True round 39 gap 1000 
2026-11-29T16:48:09.947Z inactive click-move 315 ms ok=True round 39 gap 1000 
2026-11-29T16:48:14.314Z inactive click-move 280 ms ok=True round 40 gap 3000 
2026-11-29T16:48:15.812Z inactive locator-query 397 ms ok=True round 41 gap 0 
2026-11-29T16:48:16.106Z inactive locator-attr 294 ms ok=True round 41 gap 0 
2026-11-29T16:48:16.632Z inactive click-move 525 ms ok=True round 41 gap 0 
2026-11-29T16:48:17.675Z win2 evaluate 1043 ms ok=True round 41 gap 0 
2026-11-29T16:48:18.092Z win2 dom-query 417 ms ok=True round 41 gap 0 
2026-11-29T16:48:18.868Z win2 locator-query 776 ms ok=True round 41 gap 0 
2026-11-29T16:48:20.458Z win2 evaluate 532 ms ok=True round 42 gap 50 
2026-11-29T16:48:21.192Z win2 click-move 330 ms ok=True round 42 gap 50 
2026-11-29T16:48:22.146Z inactive click-move 318 ms ok=True round 43 gap 250 
2026-11-29T16:48:28.786Z inactive locator-query 419 ms ok=True round 45 gap 3000 
2026-11-29T16:48:30.545Z inactive click-move 297 ms ok=True round 46 gap 0 
2026-11-29T16:48:35.697Z inactive click-move 337 ms ok=True round 49 gap 1000 
2026-11-29T16:48:40.199Z inactive click-move 314 ms ok=True round 50 gap 3000 
2026-11-29T16:48:45.442Z win2 click-move 270 ms ok=True round 53 gap 250 
2026-11-29T16:48:47.776Z win2 click-move 312 ms ok=True round 54 gap 1000 
2026-11-29T16:48:51.767Z inactive click-move 255 ms ok=True round 55 gap 3000 
2026-11-29T16:48:59.033Z win2 click-move 265 ms ok=True round 59 gap 1000 
2026-11-29T16:49:03.415Z win2 click-move 313 ms ok=True round 60 gap 3000 
2026-11-29T16:49:06.336Z active screenshot 330 ms ok=True round 1 gap 0 
2026-11-29T16:49:06.658Z inactive frames-2 321 ms ok=True round 1 gap 0 
2026-11-29T16:49:06.971Z inactive wheel 312 ms ok=True round 1 gap 0 
2026-11-29T16:49:10.241Z inactive frames-2 261 ms ok=True round 2 gap 0 
2026-11-29T16:49:10.687Z inactive wheel 446 ms ok=True round 2 gap 0 
2026-11-29T16:49:11.005Z inactive screenshot 318 ms ok=True round 2 gap 0 
2026-11-29T16:49:11.646Z win2 screenshot 280 ms ok=True round 2 gap 0 
2026-11-29T16:49:11.987Z inactive frames-2 266 ms ok=True round 3 gap 0 
2026-11-29T16:49:12.298Z inactive wheel 311 ms ok=True round 3 gap 0 
2026-11-29T16:49:12.644Z inactive screenshot 346 ms ok=True round 3 gap 0 
2026-11-29T16:49:13.273Z win2 screenshot 273 ms ok=True round 3 gap 0 
2026-11-29T16:49:13.872Z inactive wheel 324 ms ok=True round 4 gap 0 
2026-11-29T16:49:14.157Z inactive screenshot 285 ms ok=True round 4 gap 0 
2026-11-29T16:49:14.606Z win2 wheel 313 ms ok=True round 4 gap 0 
2026-11-29T16:49:15.452Z inactive wheel 328 ms ok=True round 5 gap 0 
2026-11-29T16:49:15.772Z inactive screenshot 320 ms ok=True round 5 gap 0 
2026-11-29T16:49:16.193Z win2 frames-2 421 ms ok=True round 5 gap 0 
2026-11-29T16:49:16.514Z win2 wheel 321 ms ok=True round 5 gap 0 
2026-11-29T16:49:17.426Z inactive wheel 360 ms ok=True round 6 gap 0 
2026-11-29T16:49:17.679Z inactive screenshot 253 ms ok=True round 6 gap 0 
2026-11-29T16:49:18.180Z win2 wheel 313 ms ok=True round 6 gap 0 
