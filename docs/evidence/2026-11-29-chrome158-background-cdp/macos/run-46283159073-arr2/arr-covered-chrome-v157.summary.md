# arr-covered-chrome-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 13.6 | 41.9 | 43.6 | 53.8 | 0 | 0 |
| active | dom-query | 60 | 0 | 2.1 | 39.7 | 50.0 | 53.8 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.4 | 18.9 | 39.5 | 46.6 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.1 | 2.4 | 7.3 | 13.8 | 0 | 0 |
| active | click-move | 60 | 0 | 2.1 | 4.3 | 9.9 | 15.1 | 0 | 0 |
| active | frames-2 | 6 | 0 | 11.9 | 53.1 | 67.4 | 67.4 | 0 | 0 |
| active | wheel | 6 | 0 | 17.0 | 33.3 | 34.3 | 34.3 | 0 | 0 |
| active | screenshot | 6 | 0 | 54.3 | 80.1 | 231.4 | 231.4 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 104.1 | 265.8 | 1112.9 | 2025.3 | 8 | 2 |
| inactive | dom-query | 60 | 0 | 125.9 | 260.2 | 435.5 | 670.8 | 8 | 0 |
| inactive | locator-query | 60 | 0 | 132.4 | 263.5 | 371.1 | 1196.6 | 8 | 1 |
| inactive | locator-attr | 60 | 0 | 115.2 | 236.2 | 640.7 | 1029.7 | 5 | 1 |
| inactive | click-move | 60 | 0 | 331.5 | 448.8 | 690.8 | 1068.3 | 35 | 1 |
| inactive | frames-2 | 6 | 0 | 241.2 | 574.9 | 630.5 | 630.5 | 3 | 0 |
| inactive | wheel | 6 | 0 | 332.4 | 411.2 | 428.6 | 428.6 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 354.0 | 543.0 | 648.4 | 648.4 | 6 | 0 |
| win2 | evaluate | 60 | 0 | 208.9 | 329.6 | 377.9 | 735.1 | 16 | 0 |
| win2 | dom-query | 60 | 0 | 124.7 | 312.8 | 2290.0 | 5862.0 | 10 | 2 |
| win2 | locator-query | 60 | 0 | 129.3 | 392.6 | 624.0 | 776.1 | 11 | 0 |
| win2 | locator-attr | 60 | 0 | 125.8 | 224.9 | 552.7 | 554.9 | 6 | 0 |
| win2 | click-move | 60 | 0 | 320.2 | 521.5 | 828.5 | 5530.3 | 37 | 1 |
| win2 | frames-2 | 6 | 0 | 291.9 | 336.0 | 782.5 | 782.5 | 4 | 0 |
| win2 | wheel | 6 | 0 | 405.7 | 609.7 | 648.7 | 648.7 | 6 | 0 |
| win2 | screenshot | 6 | 0 | 365.4 | 560.2 | 572.4 | 572.4 | 5 | 0 |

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
| quiet-0 | active | visible | True | 99 | [2, 21, 55, 86, 105, 136] | 40 | 2006 |
| quiet-0 | win2 | visible | True | 2 | [1326, 2513] | 4 | 2622 |
| quiet-0 | inactive | visible | True | 4 | [859, 1833, 2153, 2257] | 6 | 2257 |
| after-rounds | active | visible | True | 106 | [1, 7, 41, 57, 92, 123] | 40 | 2011 |
| after-rounds | inactive | visible | True | 24 | [306, 415, 415, 524, 631, 631] | 15 | 2081 |
| after-rounds | win2 | visible | True | 21 | [414, 414, 522, 629, 629, 739] | 15 | 2188 |
| frame-round-1 | active | visible | True | 112 | [1, 9, 26, 59, 59, 76] | 40 | 2018 |
| frame-round-1 | inactive | visible | True | 27 | [216, 216, 321, 432, 540, 754] | 19 | 2061 |
| frame-round-1 | win2 | visible | True | 30 | [108, 108, 324, 324, 324, 432] | 19 | 2128 |
| frame-round-6 | active | visible | True | 109 | [1, 9, 42, 58, 75, 96] | 40 | 2009 |
| frame-round-6 | win2 | visible | True | 29 | [218, 218, 323, 323, 430, 536] | 18 | 2036 |
| frame-round-6 | inactive | visible | True | 30 | [218, 218, 323, 323, 430, 430] | 18 | 2036 |
visibility log active: [[242, 'visible']] lifecycle []
visibility log inactive: [[25, 'visible']] lifecycle []
visibility log win2: [[23, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:47:30.118Z inactive evaluate 507 ms ok=True round 1 gap 0 
2026-11-29T16:47:30.789Z inactive dom-query 671 ms ok=True round 1 gap 0 
2026-11-29T16:47:31.986Z inactive locator-query 1197 ms ok=True round 1 gap 0 
2026-11-29T16:47:33.016Z inactive locator-attr 1030 ms ok=True round 1 gap 0 
2026-11-29T16:47:34.085Z inactive click-move 1068 ms ok=True round 1 gap 0 
2026-11-29T16:47:34.821Z win2 evaluate 735 ms ok=True round 1 gap 0 
2026-11-29T16:47:37.111Z win2 dom-query 2290 ms ok=True round 1 gap 0 
2026-11-29T16:47:37.736Z win2 locator-query 624 ms ok=True round 1 gap 0 
2026-11-29T16:47:38.258Z win2 locator-attr 522 ms ok=True round 1 gap 0 
2026-11-29T16:47:38.688Z win2 click-move 430 ms ok=True round 1 gap 0 
2026-11-29T16:47:39.652Z inactive locator-attr 395 ms ok=True round 2 gap 50 
2026-11-29T16:47:40.148Z inactive click-move 496 ms ok=True round 2 gap 50 
2026-11-29T16:47:40.506Z win2 dom-query 266 ms ok=True round 2 gap 50 
2026-11-29T16:47:41.144Z win2 locator-attr 553 ms ok=True round 2 gap 50 
2026-11-29T16:47:41.852Z inactive evaluate 266 ms ok=True round 3 gap 250 
2026-11-29T16:47:42.107Z inactive dom-query 254 ms ok=True round 3 gap 250 
2026-11-29T16:47:42.822Z inactive click-move 456 ms ok=True round 3 gap 250 
2026-11-29T16:47:43.125Z win2 evaluate 303 ms ok=True round 3 gap 250 
2026-11-29T16:47:43.424Z win2 dom-query 298 ms ok=True round 3 gap 250 
2026-11-29T16:47:43.692Z win2 locator-query 268 ms ok=True round 3 gap 250 
2026-11-29T16:47:44.249Z win2 locator-attr 555 ms ok=True round 3 gap 250 
2026-11-29T16:47:47.592Z inactive evaluate 2025 ms ok=True round 4 gap 1000 
2026-11-29T16:47:48.120Z inactive locator-query 371 ms ok=True round 4 gap 1000 
2026-11-29T16:47:48.642Z inactive click-move 418 ms ok=True round 4 gap 1000 
2026-11-29T16:47:48.904Z win2 evaluate 262 ms ok=True round 4 gap 1000 
2026-11-29T16:47:49.198Z win2 dom-query 293 ms ok=True round 4 gap 1000 
2026-11-29T16:47:49.512Z win2 locator-query 313 ms ok=True round 4 gap 1000 
2026-11-29T16:47:50.089Z win2 click-move 364 ms ok=True round 4 gap 1000 
2026-11-29T16:47:54.372Z win2 evaluate 330 ms ok=True round 5 gap 3000 
2026-11-29T16:47:54.750Z win2 dom-query 377 ms ok=True round 5 gap 3000 
2026-11-29T16:47:55.358Z win2 click-move 400 ms ok=True round 5 gap 3000 
2026-11-29T16:47:56.634Z win2 evaluate 256 ms ok=True round 6 gap 0 
2026-11-29T16:47:58.328Z inactive locator-attr 641 ms ok=True round 7 gap 50 
2026-11-29T16:47:59.019Z inactive click-move 691 ms ok=True round 7 gap 50 
2026-11-29T16:47:59.332Z win2 evaluate 312 ms ok=True round 7 gap 50 
2026-11-29T16:47:59.940Z win2 locator-query 423 ms ok=True round 7 gap 50 
2026-11-29T16:48:00.334Z win2 click-move 286 ms ok=True round 7 gap 50 
2026-11-29T16:48:00.861Z inactive evaluate 258 ms ok=True round 8 gap 250 
2026-11-29T16:48:02.376Z win2 click-move 334 ms ok=True round 8 gap 250 
2026-11-29T16:48:05.251Z win2 locator-query 776 ms ok=True round 9 gap 1000 
2026-11-29T16:48:05.714Z win2 click-move 354 ms ok=True round 9 gap 1000 
2026-11-29T16:48:10.184Z win2 locator-query 336 ms ok=True round 10 gap 3000 
2026-11-29T16:48:10.810Z win2 click-move 423 ms ok=True round 10 gap 3000 
2026-11-29T16:48:11.999Z inactive click-move 449 ms ok=True round 11 gap 0 
2026-11-29T16:48:12.741Z win2 click-move 334 ms ok=True round 11 gap 0 
2026-11-29T16:48:14.383Z win2 click-move 313 ms ok=True round 12 gap 50 
2026-11-29T16:48:15.532Z win2 evaluate 312 ms ok=True round 13 gap 250 
2026-11-29T16:48:21.394Z win2 dom-query 5862 ms ok=True round 13 gap 250 
2026-11-29T16:48:21.929Z win2 locator-query 534 ms ok=True round 13 gap 250 
2026-11-29T16:48:22.854Z win2 click-move 828 ms ok=True round 13 gap 250 
2026-11-29T16:48:25.001Z inactive evaluate 1113 ms ok=True round 14 gap 1000 
2026-11-29T16:48:25.729Z inactive click-move 416 ms ok=True round 14 gap 1000 
2026-11-29T16:48:26.047Z win2 evaluate 318 ms ok=True round 14 gap 1000 
2026-11-29T16:48:26.981Z win2 click-move 522 ms ok=True round 14 gap 1000 
2026-11-29T16:48:31.019Z inactive click-move 381 ms ok=True round 15 gap 3000 
2026-11-29T16:48:31.529Z win2 dom-query 334 ms ok=True round 15 gap 3000 
2026-11-29T16:48:32.111Z win2 click-move 320 ms ok=True round 15 gap 3000 
2026-11-29T16:48:33.096Z inactive click-move 342 ms ok=True round 16 gap 0 
2026-11-29T16:48:34.578Z inactive click-move 343 ms ok=True round 17 gap 50 
2026-11-29T16:48:35.304Z win2 locator-query 259 ms ok=True round 17 gap 50 
2026-11-29T16:48:36.252Z inactive dom-query 260 ms ok=True round 18 gap 250 
2026-11-29T16:48:43.867Z inactive click-move 301 ms ok=True round 20 gap 3000 
2026-11-29T16:48:44.893Z win2 click-move 446 ms ok=True round 20 gap 3000 
2026-11-29T16:48:45.813Z inactive click-move 349 ms ok=True round 21 gap 0 
2026-11-29T16:48:46.788Z win2 click-move 423 ms ok=True round 21 gap 0 
2026-11-29T16:48:47.739Z inactive click-move 349 ms ok=True round 22 gap 50 
2026-11-29T16:48:48.279Z win2 dom-query 317 ms ok=True round 22 gap 50 
2026-11-29T16:48:49.853Z inactive click-move 326 ms ok=True round 23 gap 250 
2026-11-29T16:48:51.814Z inactive evaluate 314 ms ok=True round 24 gap 1000 
2026-11-29T16:48:52.285Z inactive locator-query 346 ms ok=True round 24 gap 1000 
2026-11-29T16:48:52.732Z inactive click-move 335 ms ok=True round 24 gap 1000 
2026-11-29T16:48:53.866Z win2 click-move 540 ms ok=True round 24 gap 1000 
2026-11-29T16:48:57.417Z inactive dom-query 319 ms ok=True round 25 gap 3000 
2026-11-29T16:48:57.952Z inactive click-move 343 ms ok=True round 25 gap 3000 
2026-11-29T16:48:58.839Z win2 click-move 292 ms ok=True round 25 gap 3000 
2026-11-29T16:48:59.697Z inactive click-move 423 ms ok=True round 26 gap 0 
2026-11-29T16:49:00.559Z win2 click-move 339 ms ok=True round 26 gap 0 
2026-11-29T16:49:01.579Z inactive click-move 343 ms ok=True round 27 gap 50 
2026-11-29T16:49:01.906Z win2 evaluate 326 ms ok=True round 27 gap 50 
2026-11-29T16:49:02.541Z win2 click-move 319 ms ok=True round 27 gap 50 
2026-11-29T16:49:06.518Z inactive click-move 536 ms ok=True round 29 gap 1000 
2026-11-29T16:49:07.388Z win2 click-move 346 ms ok=True round 29 gap 1000 
2026-11-29T16:49:13.078Z inactive click-move 344 ms ok=True round 31 gap 0 
2026-11-29T16:49:16.714Z inactive click-move 443 ms ok=True round 33 gap 250 
2026-11-29T16:49:17.700Z win2 click-move 463 ms ok=True round 33 gap 250 
2026-11-29T16:49:19.789Z win2 evaluate 332 ms ok=True round 34 gap 1000 
2026-11-29T16:49:20.321Z win2 locator-attr 330 ms ok=True round 34 gap 1000 
2026-11-29T16:49:20.657Z win2 click-move 335 ms ok=True round 34 gap 1000 
2026-11-29T16:49:24.583Z inactive click-move 332 ms ok=True round 35 gap 3000 
2026-11-29T16:49:25.452Z win2 click-move 303 ms ok=True round 35 gap 3000 
2026-11-29T16:49:26.408Z inactive click-move 375 ms ok=True round 36 gap 0 
2026-11-29T16:49:28.014Z inactive click-move 341 ms ok=True round 37 gap 50 
2026-11-29T16:49:29.014Z win2 click-move 553 ms ok=True round 37 gap 50 
2026-11-29T16:49:29.776Z inactive evaluate 415 ms ok=True round 38 gap 250 
2026-11-29T16:49:30.080Z inactive dom-query 304 ms ok=True round 38 gap 250 
2026-11-29T16:49:31.629Z win2 click-move 349 ms ok=True round 38 gap 250 
2026-11-29T16:49:33.315Z inactive locator-query 328 ms ok=True round 39 gap 1000 
2026-11-29T16:49:34.561Z win2 click-move 338 ms ok=True round 39 gap 1000 
2026-11-29T16:49:37.918Z inactive dom-query 276 ms ok=True round 40 gap 3000 
2026-11-29T16:49:38.637Z win2 evaluate 312 ms ok=True round 40 gap 3000 
2026-11-29T16:49:39.762Z inactive dom-query 397 ms ok=True round 41 gap 0 
2026-11-29T16:49:40.291Z inactive click-move 332 ms ok=True round 41 gap 0 
2026-11-29T16:49:40.669Z win2 evaluate 378 ms ok=True round 41 gap 0 
2026-11-29T16:49:43.140Z win2 click-move 462 ms ok=True round 42 gap 50 
2026-11-29T16:49:44.940Z win2 locator-query 393 ms ok=True round 43 gap 250 
2026-11-29T16:49:45.604Z win2 click-move 549 ms ok=True round 43 gap 250 
2026-11-29T16:49:47.209Z inactive locator-query 261 ms ok=True round 44 gap 1000 
2026-11-29T16:49:51.706Z inactive evaluate 380 ms ok=True round 45 gap 3000 
2026-11-29T16:49:52.154Z inactive locator-query 314 ms ok=True round 45 gap 3000 
2026-11-29T16:49:52.634Z inactive click-move 373 ms ok=True round 45 gap 3000 
2026-11-29T16:49:53.531Z win2 click-move 441 ms ok=True round 45 gap 3000 
2026-11-29T16:49:54.656Z win2 evaluate 332 ms ok=True round 46 gap 0 
2026-11-29T16:49:55.157Z win2 locator-attr 299 ms ok=True round 46 gap 0 
2026-11-29T16:49:55.587Z win2 click-move 429 ms ok=True round 46 gap 0 
2026-11-29T16:49:57.069Z win2 click-move 280 ms ok=True round 47 gap 50 
2026-11-29T16:49:58.270Z inactive click-move 370 ms ok=True round 48 gap 250 
2026-11-29T16:49:58.594Z win2 evaluate 324 ms ok=True round 48 gap 250 
2026-11-29T16:49:59.340Z win2 click-move 361 ms ok=True round 48 gap 250 
2026-11-29T16:50:00.906Z inactive dom-query 435 ms ok=True round 49 gap 1000 
2026-11-29T16:50:01.169Z inactive locator-query 263 ms ok=True round 49 gap 1000 
2026-11-29T16:50:01.585Z inactive click-move 331 ms ok=True round 49 gap 1000 
2026-11-29T16:50:06.197Z inactive click-move 336 ms ok=True round 50 gap 3000 
2026-11-29T16:50:07.890Z inactive click-move 316 ms ok=True round 51 gap 0 
2026-11-29T16:50:08.235Z win2 evaluate 344 ms ok=True round 51 gap 0 
2026-11-29T16:50:09.941Z inactive click-move 332 ms ok=True round 52 gap 50 
2026-11-29T16:50:10.798Z win2 locator-query 525 ms ok=True round 52 gap 50 
2026-11-29T16:50:14.553Z inactive locator-query 310 ms ok=True round 54 gap 1000 
2026-11-29T16:50:15.710Z win2 click-move 298 ms ok=True round 54 gap 1000 
2026-11-29T16:50:20.497Z win2 click-move 464 ms ok=True round 55 gap 3000 
2026-11-29T16:50:21.340Z inactive locator-attr 300 ms ok=True round 56 gap 0 
2026-11-29T16:50:21.606Z inactive click-move 266 ms ok=True round 56 gap 0 
2026-11-29T16:50:22.623Z win2 click-move 454 ms ok=True round 56 gap 0 
2026-11-29T16:50:23.310Z inactive locator-attr 281 ms ok=True round 57 gap 50 
2026-11-29T16:50:25.688Z inactive click-move 531 ms ok=True round 58 gap 250 
2026-11-29T16:50:26.506Z win2 dom-query 717 ms ok=True round 58 gap 250 
2026-11-29T16:50:26.950Z win2 locator-query 444 ms ok=True round 58 gap 250 
2026-11-29T16:50:27.419Z win2 locator-attr 469 ms ok=True round 58 gap 250 
2026-11-29T16:50:32.950Z win2 click-move 5530 ms ok=True round 58 gap 250 
2026-11-29T16:50:35.052Z inactive click-move 333 ms ok=True round 59 gap 1000 
2026-11-29T16:50:35.385Z win2 evaluate 333 ms ok=True round 59 gap 1000 
2026-11-29T16:50:36.256Z win2 click-move 492 ms ok=True round 59 gap 1000 
2026-11-29T16:50:40.272Z inactive click-move 332 ms ok=True round 60 gap 3000 
2026-11-29T16:50:40.779Z win2 dom-query 313 ms ok=True round 60 gap 3000 
2026-11-29T16:50:41.747Z win2 click-move 603 ms ok=True round 60 gap 3000 
2026-11-29T16:50:44.994Z inactive wheel 301 ms ok=True round 1 gap 0 
2026-11-29T16:50:45.412Z inactive screenshot 418 ms ok=True round 1 gap 0 
2026-11-29T16:50:45.705Z win2 frames-2 292 ms ok=True round 1 gap 0 
2026-11-29T16:50:46.315Z win2 wheel 610 ms ok=True round 1 gap 0 
2026-11-29T16:50:46.778Z win2 screenshot 463 ms ok=True round 1 gap 0 
2026-11-29T16:50:49.746Z inactive wheel 332 ms ok=True round 2 gap 0 
2026-11-29T16:50:50.289Z inactive screenshot 543 ms ok=True round 2 gap 0 
2026-11-29T16:50:50.626Z win2 frames-2 336 ms ok=True round 2 gap 0 
2026-11-29T16:50:50.926Z win2 wheel 300 ms ok=True round 2 gap 0 
2026-11-29T16:50:51.550Z inactive frames-2 289 ms ok=True round 3 gap 0 
2026-11-29T16:50:52.098Z inactive screenshot 340 ms ok=True round 3 gap 0 
2026-11-29T16:50:52.409Z win2 frames-2 311 ms ok=True round 3 gap 0 
2026-11-29T16:50:52.731Z win2 wheel 321 ms ok=True round 3 gap 0 
2026-11-29T16:50:53.304Z win2 screenshot 572 ms ok=True round 3 gap 0 
2026-11-29T16:50:54.026Z inactive frames-2 630 ms ok=True round 4 gap 0 
2026-11-29T16:50:54.437Z inactive wheel 411 ms ok=True round 4 gap 0 
2026-11-29T16:50:55.086Z inactive screenshot 648 ms ok=True round 4 gap 0 
2026-11-29T16:50:55.734Z win2 wheel 441 ms ok=True round 4 gap 0 
2026-11-29T16:50:56.100Z win2 screenshot 365 ms ok=True round 4 gap 0 
2026-11-29T16:50:56.755Z inactive frames-2 575 ms ok=True round 5 gap 0 
2026-11-29T16:50:57.160Z inactive wheel 405 ms ok=True round 5 gap 0 
2026-11-29T16:50:57.514Z inactive screenshot 354 ms ok=True round 5 gap 0 
2026-11-29T16:50:58.087Z win2 wheel 406 ms ok=True round 5 gap 0 
2026-11-29T16:50:58.352Z win2 screenshot 265 ms ok=True round 5 gap 0 
2026-11-29T16:50:59.100Z inactive wheel 429 ms ok=True round 6 gap 0 
2026-11-29T16:50:59.419Z inactive screenshot 318 ms ok=True round 6 gap 0 
2026-11-29T16:51:00.202Z win2 frames-2 783 ms ok=True round 6 gap 0 
2026-11-29T16:51:00.851Z win2 wheel 649 ms ok=True round 6 gap 0 
2026-11-29T16:51:01.411Z win2 screenshot 560 ms ok=True round 6 gap 0 
