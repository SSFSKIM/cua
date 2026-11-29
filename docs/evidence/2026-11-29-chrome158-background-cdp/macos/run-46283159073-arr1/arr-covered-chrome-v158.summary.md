# arr-covered-chrome-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 33.2 | 46.2 | 55.9 | 59.8 | 0 | 0 |
| active | dom-query | 60 | 0 | 8.8 | 41.5 | 46.9 | 49.6 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.8 | 25.6 | 37.8 | 46.7 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.3 | 3.2 | 5.0 | 6.1 | 0 | 0 |
| active | click-move | 60 | 0 | 1.8 | 3.9 | 5.1 | 24.5 | 0 | 0 |
| active | frames-2 | 6 | 0 | 12.2 | 49.5 | 53.8 | 53.8 | 0 | 0 |
| active | wheel | 6 | 0 | 17.3 | 39.6 | 51.1 | 51.1 | 0 | 0 |
| active | screenshot | 6 | 0 | 57.0 | 60.0 | 120.2 | 120.2 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 96.6 | 212.2 | 551.3 | 4465.3 | 4 | 1 |
| inactive | dom-query | 60 | 0 | 120.6 | 225.6 | 320.7 | 420.5 | 4 | 0 |
| inactive | locator-query | 60 | 0 | 127.0 | 243.6 | 354.7 | 391.2 | 6 | 0 |
| inactive | locator-attr | 60 | 0 | 121.6 | 254.1 | 384.1 | 403.5 | 7 | 0 |
| inactive | click-move | 60 | 0 | 235.0 | 457.2 | 611.5 | 638.5 | 25 | 0 |
| inactive | frames-2 | 6 | 0 | 291.3 | 476.1 | 566.6 | 566.6 | 4 | 0 |
| inactive | wheel | 6 | 0 | 406.4 | 517.2 | 548.2 | 548.2 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 325.6 | 364.1 | 840.7 | 840.7 | 6 | 0 |
| win2 | evaluate | 60 | 0 | 112.7 | 226.6 | 421.3 | 629.1 | 6 | 0 |
| win2 | dom-query | 60 | 0 | 121.2 | 226.0 | 312.7 | 316.3 | 3 | 0 |
| win2 | locator-query | 60 | 0 | 131.3 | 257.3 | 337.9 | 551.9 | 7 | 0 |
| win2 | locator-attr | 60 | 0 | 110.7 | 211.2 | 247.4 | 251.1 | 1 | 0 |
| win2 | click-move | 60 | 0 | 235.9 | 415.9 | 551.8 | 1161.3 | 24 | 1 |
| win2 | frames-2 | 6 | 0 | 370.6 | 507.8 | 930.7 | 930.7 | 5 | 0 |
| win2 | wheel | 6 | 0 | 333.6 | 427.2 | 538.5 | 538.5 | 6 | 0 |
| win2 | screenshot | 6 | 0 | 398.8 | 483.8 | 645.1 | 645.1 | 5 | 0 |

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
| quiet-0 | active | visible | True | 117 | [11, 22, 39, 56, 72, 89] | 40 | 2006 |
| quiet-0 | inactive | visible | True | 31 | [313, 314, 314, 417, 417, 525] | 19 | 2157 |
| quiet-0 | win2 | visible | True | 34 | [209, 314, 314, 417, 417, 525] | 19 | 2261 |
| after-rounds | active | visible | True | 122 | [1, 12, 28, 45, 62, 78] | 40 | 2012 |
| after-rounds | win2 | visible | True | 30 | [209, 313, 313, 418, 418, 418] | 17 | 2096 |
| after-rounds | inactive | visible | True | 29 | [209, 210, 313, 418, 418, 524] | 17 | 2200 |
| frame-round-1 | active | visible | True | 122 | [0, 9, 26, 43, 59, 76] | 40 | 2012 |
| frame-round-1 | inactive | visible | True | 25 | [214, 317, 317, 427, 427, 532] | 15 | 2021 |
| frame-round-1 | win2 | visible | True | 27 | [0, 214, 317, 317, 427, 427] | 14 | 2021 |
| frame-round-6 | active | visible | True | 121 | [1, 10, 30, 47, 63, 78] | 40 | 2004 |
| frame-round-6 | win2 | visible | True | 4 | [1649, 1857, 1965, 1965] | 4 | 2070 |
| frame-round-6 | inactive | visible | True | 5 | [1649, 1857, 1965, 1965, 2071] | 4 | 2071 |
visibility log active: [[326, 'visible']] lifecycle []
visibility log win2: [[68, 'visible']] lifecycle []
visibility log inactive: [[17, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:42:53.557Z win2 evaluate 302 ms ok=True round 1 gap 0 
2026-11-29T16:42:54.376Z win2 click-move 343 ms ok=True round 1 gap 0 
2026-11-29T16:42:55.302Z inactive click-move 399 ms ok=True round 2 gap 50 
2026-11-29T16:43:04.684Z win2 locator-query 338 ms ok=True round 5 gap 3000 
2026-11-29T16:43:05.873Z inactive locator-attr 254 ms ok=True round 6 gap 0 
2026-11-29T16:43:08.030Z win2 locator-query 257 ms ok=True round 7 gap 50 
2026-11-29T16:43:08.540Z win2 click-move 331 ms ok=True round 7 gap 50 
2026-11-29T16:43:09.174Z inactive dom-query 321 ms ok=True round 8 gap 250 
2026-11-29T16:43:12.107Z inactive click-move 314 ms ok=True round 9 gap 1000 
2026-11-29T16:43:16.942Z inactive click-move 457 ms ok=True round 10 gap 3000 
2026-11-29T16:43:18.387Z inactive locator-query 256 ms ok=True round 11 gap 0 
2026-11-29T16:43:18.736Z inactive locator-attr 349 ms ok=True round 11 gap 0 
2026-11-29T16:43:19.310Z inactive click-move 574 ms ok=True round 11 gap 0 
2026-11-29T16:43:22.195Z inactive dom-query 286 ms ok=True round 13 gap 250 
2026-11-29T16:43:25.323Z inactive click-move 327 ms ok=True round 14 gap 1000 
2026-11-29T16:43:31.331Z inactive click-move 317 ms ok=True round 16 gap 0 
2026-11-29T16:43:31.752Z win2 evaluate 421 ms ok=True round 16 gap 0 
2026-11-29T16:43:32.152Z win2 locator-query 292 ms ok=True round 16 gap 0 
2026-11-29T16:43:33.495Z win2 click-move 1161 ms ok=True round 16 gap 0 
2026-11-29T16:43:38.022Z inactive evaluate 4465 ms ok=True round 17 gap 50 
2026-11-29T16:43:38.442Z inactive dom-query 421 ms ok=True round 17 gap 50 
2026-11-29T16:43:39.282Z inactive click-move 528 ms ok=True round 17 gap 50 
2026-11-29T16:43:39.687Z win2 dom-query 308 ms ok=True round 17 gap 50 
2026-11-29T16:43:40.453Z win2 click-move 525 ms ok=True round 17 gap 50 
2026-11-29T16:43:41.698Z inactive click-move 460 ms ok=True round 18 gap 250 
2026-11-29T16:43:44.102Z inactive evaluate 551 ms ok=True round 19 gap 1000 
2026-11-29T16:43:45.830Z win2 click-move 466 ms ok=True round 19 gap 1000 
2026-11-29T16:43:49.727Z inactive locator-attr 305 ms ok=True round 20 gap 3000 
2026-11-29T16:43:50.688Z win2 locator-query 258 ms ok=True round 20 gap 3000 
2026-11-29T16:43:55.306Z inactive click-move 450 ms ok=True round 23 gap 250 
2026-11-29T16:43:58.803Z win2 click-move 352 ms ok=True round 24 gap 1000 
2026-11-29T16:44:02.271Z inactive evaluate 329 ms ok=True round 25 gap 3000 
2026-11-29T16:44:05.363Z win2 click-move 322 ms ok=True round 26 gap 0 
2026-11-29T16:44:06.596Z inactive click-move 450 ms ok=True round 27 gap 50 
2026-11-29T16:44:08.514Z inactive click-move 330 ms ok=True round 28 gap 250 
2026-11-29T16:44:09.570Z win2 click-move 345 ms ok=True round 28 gap 250 
2026-11-29T16:44:11.898Z win2 dom-query 313 ms ok=True round 29 gap 1000 
2026-11-29T16:44:16.762Z win2 evaluate 629 ms ok=True round 30 gap 3000 
2026-11-29T16:44:17.572Z win2 click-move 441 ms ok=True round 30 gap 3000 
2026-11-29T16:44:19.007Z inactive click-move 612 ms ok=True round 31 gap 0 
2026-11-29T16:44:20.634Z inactive locator-attr 331 ms ok=True round 32 gap 50 
2026-11-29T16:44:20.889Z inactive click-move 255 ms ok=True round 32 gap 50 
2026-11-29T16:44:21.366Z win2 locator-query 261 ms ok=True round 32 gap 50 
2026-11-29T16:44:21.869Z win2 click-move 424 ms ok=True round 32 gap 50 
2026-11-29T16:44:22.696Z inactive locator-query 391 ms ok=True round 33 gap 250 
2026-11-29T16:44:23.190Z inactive click-move 301 ms ok=True round 33 gap 250 
2026-11-29T16:44:23.626Z win2 dom-query 316 ms ok=True round 33 gap 250 
2026-11-29T16:44:26.553Z win2 locator-query 552 ms ok=True round 34 gap 1000 
2026-11-29T16:44:27.134Z win2 click-move 350 ms ok=True round 34 gap 1000 
2026-11-29T16:44:31.155Z inactive click-move 325 ms ok=True round 35 gap 3000 
2026-11-29T16:44:31.929Z win2 click-move 261 ms ok=True round 35 gap 3000 
2026-11-29T16:44:32.736Z inactive locator-attr 404 ms ok=True round 36 gap 0 
2026-11-29T16:44:36.669Z inactive click-move 530 ms ok=True round 38 gap 250 
2026-11-29T16:44:36.950Z win2 evaluate 281 ms ok=True round 38 gap 250 
2026-11-29T16:44:43.946Z inactive locator-query 355 ms ok=True round 40 gap 3000 
2026-11-29T16:44:44.359Z inactive click-move 330 ms ok=True round 40 gap 3000 
2026-11-29T16:44:45.355Z win2 click-move 416 ms ok=True round 40 gap 3000 
2026-11-29T16:44:45.985Z inactive locator-query 332 ms ok=True round 41 gap 0 
2026-11-29T16:44:46.507Z inactive click-move 293 ms ok=True round 41 gap 0 
2026-11-29T16:44:48.074Z inactive click-move 342 ms ok=True round 42 gap 50 
2026-11-29T16:44:48.972Z win2 click-move 414 ms ok=True round 42 gap 50 
2026-11-29T16:44:50.121Z inactive click-move 314 ms ok=True round 43 gap 250 
2026-11-29T16:44:50.963Z win2 click-move 341 ms ok=True round 43 gap 250 
2026-11-29T16:44:52.548Z inactive locator-query 325 ms ok=True round 44 gap 1000 
2026-11-29T16:44:52.844Z inactive locator-attr 295 ms ok=True round 44 gap 1000 
2026-11-29T16:44:53.173Z inactive click-move 328 ms ok=True round 44 gap 1000 
2026-11-29T16:44:57.822Z inactive click-move 317 ms ok=True round 45 gap 3000 
2026-11-29T16:45:00.577Z inactive locator-attr 384 ms ok=True round 47 gap 50 
2026-11-29T16:45:01.480Z win2 click-move 279 ms ok=True round 47 gap 50 
2026-11-29T16:45:02.738Z win2 evaluate 320 ms ok=True round 48 gap 250 
2026-11-29T16:45:06.170Z win2 click-move 552 ms ok=True round 49 gap 1000 
2026-11-29T16:45:10.877Z inactive evaluate 347 ms ok=True round 51 gap 0 
2026-11-29T16:45:13.487Z win2 click-move 314 ms ok=True round 52 gap 50 
2026-11-29T16:45:14.924Z inactive click-move 638 ms ok=True round 53 gap 250 
2026-11-29T16:45:15.739Z win2 click-move 333 ms ok=True round 53 gap 250 
2026-11-29T16:45:17.941Z win2 evaluate 418 ms ok=True round 54 gap 1000 
2026-11-29T16:45:18.737Z win2 click-move 354 ms ok=True round 54 gap 1000 
2026-11-29T16:45:22.280Z inactive dom-query 274 ms ok=True round 55 gap 3000 
2026-11-29T16:45:22.931Z inactive click-move 405 ms ok=True round 55 gap 3000 
2026-11-29T16:45:23.569Z win2 locator-attr 251 ms ok=True round 55 gap 3000 
2026-11-29T16:45:25.345Z win2 click-move 313 ms ok=True round 56 gap 0 
2026-11-29T16:45:27.468Z inactive locator-query 264 ms ok=True round 58 gap 250 
2026-11-29T16:45:27.916Z inactive click-move 341 ms ok=True round 58 gap 250 
2026-11-29T16:45:28.791Z win2 click-move 322 ms ok=True round 58 gap 250 
2026-11-29T16:45:31.313Z win2 click-move 356 ms ok=True round 59 gap 1000 
2026-11-29T16:45:35.994Z win2 locator-query 328 ms ok=True round 60 gap 3000 
2026-11-29T16:45:36.410Z win2 click-move 294 ms ok=True round 60 gap 3000 
2026-11-29T16:45:39.343Z inactive frames-2 476 ms ok=True round 1 gap 0 
2026-11-29T16:45:39.891Z inactive wheel 548 ms ok=True round 1 gap 0 
2026-11-29T16:45:40.732Z inactive screenshot 841 ms ok=True round 1 gap 0 
2026-11-29T16:45:41.289Z win2 wheel 315 ms ok=True round 1 gap 0 
2026-11-29T16:45:41.612Z win2 screenshot 323 ms ok=True round 1 gap 0 
2026-11-29T16:45:44.384Z inactive wheel 304 ms ok=True round 2 gap 0 
2026-11-29T16:45:44.657Z inactive screenshot 273 ms ok=True round 2 gap 0 
2026-11-29T16:45:45.036Z win2 frames-2 378 ms ok=True round 2 gap 0 
2026-11-29T16:45:45.574Z win2 wheel 538 ms ok=True round 2 gap 0 
2026-11-29T16:45:45.973Z win2 screenshot 399 ms ok=True round 2 gap 0 
2026-11-29T16:45:46.668Z inactive frames-2 567 ms ok=True round 3 gap 0 
2026-11-29T16:45:47.185Z inactive wheel 517 ms ok=True round 3 gap 0 
2026-11-29T16:45:47.550Z inactive screenshot 364 ms ok=True round 3 gap 0 
2026-11-29T16:45:47.921Z win2 frames-2 371 ms ok=True round 3 gap 0 
2026-11-29T16:45:48.255Z win2 wheel 334 ms ok=True round 3 gap 0 
2026-11-29T16:45:48.661Z win2 screenshot 406 ms ok=True round 3 gap 0 
2026-11-29T16:45:49.354Z inactive wheel 428 ms ok=True round 4 gap 0 
2026-11-29T16:45:49.680Z inactive screenshot 326 ms ok=True round 4 gap 0 
2026-11-29T16:45:50.009Z win2 frames-2 330 ms ok=True round 4 gap 0 
2026-11-29T16:45:50.316Z win2 wheel 306 ms ok=True round 4 gap 0 
2026-11-29T16:45:50.800Z win2 screenshot 484 ms ok=True round 4 gap 0 
2026-11-29T16:45:51.173Z inactive frames-2 291 ms ok=True round 5 gap 0 
2026-11-29T16:45:51.580Z inactive wheel 406 ms ok=True round 5 gap 0 
2026-11-29T16:45:51.837Z inactive screenshot 257 ms ok=True round 5 gap 0 
2026-11-29T16:45:52.345Z win2 frames-2 508 ms ok=True round 5 gap 0 
2026-11-29T16:45:52.773Z win2 wheel 427 ms ok=True round 5 gap 0 
2026-11-29T16:45:53.410Z inactive frames-2 323 ms ok=True round 6 gap 0 
2026-11-29T16:45:53.722Z inactive wheel 312 ms ok=True round 6 gap 0 
2026-11-29T16:45:54.065Z inactive screenshot 342 ms ok=True round 6 gap 0 
2026-11-29T16:45:54.996Z win2 frames-2 931 ms ok=True round 6 gap 0 
2026-11-29T16:45:55.416Z win2 wheel 420 ms ok=True round 6 gap 0 
2026-11-29T16:45:56.062Z win2 screenshot 645 ms ok=True round 6 gap 0 
