# arr-covered-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 124.2 | 249.2 | 580.3 | 1024.1 | 6 | 1 |
| active | dom-query | 60 | 0 | 120.9 | 251.8 | 567.1 | 594.3 | 7 | 0 |
| active | locator-query | 60 | 0 | 137.2 | 244.4 | 337.1 | 366.8 | 6 | 0 |
| active | locator-attr | 60 | 0 | 118.2 | 208.8 | 471.0 | 1007.1 | 3 | 1 |
| active | click-move | 60 | 0 | 243.2 | 428.0 | 553.1 | 634.8 | 25 | 0 |
| active | frames-2 | 6 | 0 | 265.9 | 302.5 | 466.7 | 466.7 | 4 | 0 |
| active | wheel | 6 | 0 | 321.1 | 430.8 | 431.4 | 431.4 | 6 | 0 |
| active | screenshot | 6 | 0 | 331.8 | 334.3 | 345.9 | 345.9 | 6 | 0 |
| inactive | evaluate | 60 | 0 | 109.4 | 226.7 | 395.7 | 483.3 | 5 | 0 |
| inactive | dom-query | 60 | 0 | 120.7 | 234.8 | 382.6 | 5425.2 | 5 | 1 |
| inactive | locator-query | 60 | 0 | 126.9 | 243.1 | 329.4 | 402.3 | 5 | 0 |
| inactive | locator-attr | 60 | 0 | 126.2 | 294.0 | 378.6 | 508.9 | 8 | 0 |
| inactive | click-move | 60 | 0 | 269.3 | 434.3 | 620.3 | 709.9 | 31 | 0 |
| inactive | frames-2 | 6 | 0 | 222.5 | 299.5 | 400.8 | 400.8 | 3 | 0 |
| inactive | wheel | 6 | 0 | 332.0 | 442.8 | 549.7 | 549.7 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 303.4 | 370.8 | 392.9 | 392.9 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 110.4 | 224.3 | 406.2 | 627.6 | 5 | 0 |
| win2 | dom-query | 60 | 0 | 118.7 | 226.6 | 331.0 | 436.4 | 3 | 0 |
| win2 | locator-query | 60 | 0 | 126.2 | 220.9 | 432.6 | 518.0 | 5 | 0 |
| win2 | locator-attr | 60 | 0 | 119.8 | 214.0 | 331.5 | 380.4 | 2 | 0 |
| win2 | click-move | 60 | 0 | 236.7 | 460.2 | 917.7 | 1179.7 | 23 | 1 |
| win2 | frames-2 | 6 | 0 | 215.6 | 400.8 | 440.1 | 440.1 | 3 | 0 |
| win2 | wheel | 6 | 0 | 308.5 | 316.8 | 613.6 | 613.6 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 301.3 | 517.4 | 668.3 | 668.3 | 6 | 0 |

window changes: none

screenshots by route, per cell: active screencast 6; inactive screencast 6; win2 screencast 6
two-frame waits cut at the 5 s cap, per cell: active 0/6, inactive 0/6, win2 0/6

arrangement covered: held at every check: True
  after-arrange: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-round-1: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-rounds: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-frames: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-press: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows); cover normal; Chrome says win2's window is normal; on screen front to back: mac-cover 1024x768+0+0; Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
press test (covered): the page saw the click: False; the arrangement after it: held=True (the cover is window 1 of 3 front to back, the first Chrome window 2; it contains 2 of 2 Chrome windows)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x5; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x3; renderer nice -10 pri 4 threads [] x4; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | win2 | visible | True | 5 | [417, 729, 1492, 1702, 2008] | 7 | 2008 |
| quiet-0 | inactive | visible | True | 5 | [417, 729, 1492, 1701, 2007] | 6 | 2007 |
| quiet-0 | active | visible | True | 6 | [417, 730, 1390, 1598, 1904, 2009] | 8 | 2009 |
| after-rounds | win2 | visible | True | 33 | [107, 211, 211, 362, 362, 467] | 18 | 2055 |
| after-rounds | active | visible | True | 33 | [107, 211, 211, 362, 362, 467] | 19 | 2055 |
| after-rounds | inactive | visible | True | 34 | [210, 210, 211, 362, 362, 466] | 17 | 2055 |
| frame-round-1 | win2 | visible | True | 32 | [209, 210, 315, 315, 423, 528] | 19 | 2084 |
| frame-round-1 | active | visible | True | 34 | [105, 105, 209, 210, 315, 315] | 18 | 2084 |
| frame-round-1 | inactive | visible | True | 34 | [104, 105, 209, 210, 315, 315] | 19 | 2084 |
| frame-round-6 | inactive | visible | True | 24 | [103, 104, 311, 415, 415, 522] | 15 | 2006 |
| frame-round-6 | active | visible | True | 27 | [104, 104, 209, 312, 415, 415] | 16 | 2006 |
| frame-round-6 | win2 | visible | True | 27 | [104, 104, 312, 312, 312, 415] | 16 | 2007 |
visibility log win2: [[34, 'visible']] lifecycle []
visibility log active: [[180, 'visible']] lifecycle []
visibility log inactive: [[21, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:39:11.841Z active click-move 331 ms ok=True round 1 gap 0 
2026-11-29T16:39:13.246Z win2 locator-query 433 ms ok=True round 1 gap 0 
2026-11-29T16:39:13.973Z win2 click-move 532 ms ok=True round 1 gap 0 
2026-11-29T16:39:14.423Z active dom-query 252 ms ok=True round 2 gap 50 
2026-11-29T16:39:17.067Z active locator-query 325 ms ok=True round 3 gap 250 
2026-11-29T16:39:17.497Z active click-move 339 ms ok=True round 3 gap 250 
2026-11-29T16:39:18.600Z inactive click-move 351 ms ok=True round 3 gap 250 
2026-11-29T16:39:19.513Z win2 click-move 329 ms ok=True round 3 gap 250 
2026-11-29T16:39:26.259Z active click-move 304 ms ok=True round 5 gap 3000 
2026-11-29T16:39:26.621Z inactive dom-query 267 ms ok=True round 5 gap 3000 
2026-11-29T16:39:27.112Z inactive locator-attr 379 ms ok=True round 5 gap 3000 
2026-11-29T16:39:27.518Z inactive click-move 405 ms ok=True round 5 gap 3000 
2026-11-29T16:39:28.363Z win2 locator-attr 380 ms ok=True round 5 gap 3000 
2026-11-29T16:39:28.824Z win2 click-move 460 ms ok=True round 5 gap 3000 
2026-11-29T16:39:29.082Z active evaluate 258 ms ok=True round 6 gap 0 
2026-11-29T16:39:29.649Z active dom-query 567 ms ok=True round 6 gap 0 
2026-11-29T16:39:30.016Z active locator-query 367 ms ok=True round 6 gap 0 
2026-11-29T16:39:30.488Z active locator-attr 471 ms ok=True round 6 gap 0 
2026-11-29T16:39:33.320Z win2 click-move 1180 ms ok=True round 6 gap 0 
2026-11-29T16:39:34.255Z active click-move 503 ms ok=True round 7 gap 50 
2026-11-29T16:39:35.285Z inactive locator-attr 509 ms ok=True round 7 gap 50 
2026-11-29T16:39:35.786Z inactive click-move 501 ms ok=True round 7 gap 50 
2026-11-29T16:39:36.398Z win2 locator-query 364 ms ok=True round 7 gap 50 
2026-11-29T16:39:37.165Z win2 click-move 571 ms ok=True round 7 gap 50 
2026-11-29T16:39:38.444Z active evaluate 1024 ms ok=True round 8 gap 250 
2026-11-29T16:39:39.018Z active locator-attr 269 ms ok=True round 8 gap 250 
2026-11-29T16:39:39.402Z active click-move 384 ms ok=True round 8 gap 250 
2026-11-29T16:39:40.012Z inactive locator-query 268 ms ok=True round 8 gap 250 
2026-11-29T16:39:40.311Z inactive locator-attr 294 ms ok=True round 8 gap 250 
2026-11-29T16:39:41.349Z win2 locator-query 518 ms ok=True round 8 gap 250 
2026-11-29T16:39:42.482Z win2 click-move 918 ms ok=True round 8 gap 250 
2026-11-29T16:39:43.890Z active evaluate 406 ms ok=True round 9 gap 1000 
2026-11-29T16:39:44.484Z active dom-query 594 ms ok=True round 9 gap 1000 
2026-11-29T16:39:44.791Z active locator-query 306 ms ok=True round 9 gap 1000 
2026-11-29T16:39:45.553Z active click-move 635 ms ok=True round 9 gap 1000 
2026-11-29T16:39:50.486Z active evaluate 580 ms ok=True round 10 gap 3000 
2026-11-29T16:39:50.887Z active dom-query 400 ms ok=True round 10 gap 3000 
2026-11-29T16:39:51.831Z inactive evaluate 396 ms ok=True round 10 gap 3000 
2026-11-29T16:39:52.105Z inactive dom-query 274 ms ok=True round 10 gap 3000 
2026-11-29T16:39:53.002Z inactive click-move 524 ms ok=True round 10 gap 3000 
2026-11-29T16:39:53.958Z win2 click-move 455 ms ok=True round 10 gap 3000 
2026-11-29T16:39:55.434Z active locator-attr 1007 ms ok=True round 11 gap 0 
2026-11-29T16:39:55.985Z inactive evaluate 307 ms ok=True round 11 gap 0 
2026-11-29T16:39:56.368Z inactive dom-query 383 ms ok=True round 11 gap 0 
2026-11-29T16:39:57.217Z inactive click-move 620 ms ok=True round 11 gap 0 
2026-11-29T16:39:58.642Z active click-move 314 ms ok=True round 12 gap 50 
2026-11-29T16:39:59.125Z inactive evaluate 483 ms ok=True round 12 gap 50 
2026-11-29T16:40:04.551Z inactive dom-query 5425 ms ok=True round 12 gap 50 
2026-11-29T16:40:04.954Z inactive locator-query 402 ms ok=True round 12 gap 50 
2026-11-29T16:40:05.263Z inactive locator-attr 309 ms ok=True round 12 gap 50 
2026-11-29T16:40:05.973Z inactive click-move 710 ms ok=True round 12 gap 50 
2026-11-29T16:40:06.380Z win2 evaluate 406 ms ok=True round 12 gap 50 
2026-11-29T16:40:06.816Z win2 dom-query 436 ms ok=True round 12 gap 50 
2026-11-29T16:40:07.120Z win2 locator-query 304 ms ok=True round 12 gap 50 
2026-11-29T16:40:07.765Z win2 click-move 522 ms ok=True round 12 gap 50 
2026-11-29T16:40:12.722Z inactive click-move 367 ms ok=True round 14 gap 1000 
2026-11-29T16:40:16.854Z active dom-query 306 ms ok=True round 15 gap 3000 
2026-11-29T16:40:19.084Z win2 click-move 338 ms ok=True round 15 gap 3000 
2026-11-29T16:40:24.765Z active click-move 553 ms ok=True round 18 gap 250 
2026-11-29T16:40:26.082Z inactive click-move 468 ms ok=True round 18 gap 250 
2026-11-29T16:40:26.335Z win2 evaluate 252 ms ok=True round 18 gap 250 
2026-11-29T16:40:29.389Z inactive click-move 348 ms ok=True round 19 gap 1000 
2026-11-29T16:40:34.758Z inactive click-move 319 ms ok=True round 20 gap 3000 
2026-11-29T16:40:36.892Z inactive locator-attr 311 ms ok=True round 21 gap 0 
2026-11-29T16:40:37.162Z inactive click-move 269 ms ok=True round 21 gap 0 
2026-11-29T16:40:43.076Z win2 click-move 315 ms ok=True round 23 gap 250 
2026-11-29T16:40:44.483Z active locator-query 253 ms ok=True round 24 gap 1000 
2026-11-29T16:40:45.138Z active click-move 434 ms ok=True round 24 gap 1000 
2026-11-29T16:40:46.028Z inactive click-move 312 ms ok=True round 24 gap 1000 
2026-11-29T16:40:51.078Z active click-move 451 ms ok=True round 25 gap 3000 
2026-11-29T16:40:51.449Z inactive evaluate 364 ms ok=True round 25 gap 3000 
2026-11-29T16:40:52.269Z inactive click-move 348 ms ok=True round 25 gap 3000 
2026-11-29T16:40:53.863Z active click-move 349 ms ok=True round 26 gap 0 
2026-11-29T16:40:54.775Z inactive click-move 406 ms ok=True round 26 gap 0 
2026-11-29T16:40:56.522Z active click-move 323 ms ok=True round 27 gap 50 
2026-11-29T16:40:57.258Z inactive locator-attr 255 ms ok=True round 27 gap 50 
2026-11-29T16:41:00.576Z win2 click-move 349 ms ok=True round 28 gap 250 
2026-11-29T16:41:01.872Z active evaluate 293 ms ok=True round 29 gap 1000 
2026-11-29T16:41:08.008Z active click-move 364 ms ok=True round 30 gap 3000 
2026-11-29T16:41:09.010Z inactive click-move 332 ms ok=True round 30 gap 3000 
2026-11-29T16:41:11.162Z inactive click-move 338 ms ok=True round 31 gap 0 
2026-11-29T16:41:12.127Z win2 click-move 294 ms ok=True round 31 gap 0 
2026-11-29T16:41:13.815Z inactive click-move 404 ms ok=True round 32 gap 50 
2026-11-29T16:41:14.662Z win2 click-move 349 ms ok=True round 32 gap 50 
2026-11-29T16:41:15.772Z active click-move 261 ms ok=True round 33 gap 250 
2026-11-29T16:41:17.357Z win2 locator-attr 332 ms ok=True round 33 gap 250 
2026-11-29T16:41:17.699Z win2 click-move 343 ms ok=True round 33 gap 250 
2026-11-29T16:41:25.031Z inactive locator-query 250 ms ok=True round 35 gap 3000 
2026-11-29T16:41:27.910Z inactive click-move 341 ms ok=True round 36 gap 0 
2026-11-29T16:41:28.657Z win2 click-move 254 ms ok=True round 36 gap 0 
2026-11-29T16:41:29.440Z active click-move 320 ms ok=True round 37 gap 50 
2026-11-29T16:41:31.569Z active locator-query 337 ms ok=True round 38 gap 250 
2026-11-29T16:41:31.998Z active click-move 339 ms ok=True round 38 gap 250 
2026-11-29T16:41:35.814Z inactive click-move 253 ms ok=True round 39 gap 1000 
2026-11-29T16:41:36.154Z win2 evaluate 340 ms ok=True round 39 gap 1000 
2026-11-29T16:41:40.802Z active click-move 540 ms ok=True round 40 gap 3000 
2026-11-29T16:41:41.613Z inactive click-move 394 ms ok=True round 40 gap 3000 
2026-11-29T16:41:46.372Z inactive click-move 429 ms ok=True round 42 gap 50 
2026-11-29T16:41:48.409Z active click-move 338 ms ok=True round 43 gap 250 
2026-11-29T16:41:49.225Z inactive click-move 346 ms ok=True round 43 gap 250 
2026-11-29T16:41:49.542Z win2 evaluate 317 ms ok=True round 43 gap 250 
2026-11-29T16:41:49.873Z win2 dom-query 331 ms ok=True round 43 gap 250 
2026-11-29T16:41:50.404Z win2 click-move 320 ms ok=True round 43 gap 250 
2026-11-29T16:41:53.192Z inactive click-move 330 ms ok=True round 44 gap 1000 
2026-11-29T16:41:54.313Z win2 click-move 443 ms ok=True round 44 gap 1000 
2026-11-29T16:41:58.828Z inactive click-move 333 ms ok=True round 45 gap 3000 
2026-11-29T16:41:59.912Z win2 click-move 445 ms ok=True round 45 gap 3000 
2026-11-29T16:42:00.537Z active locator-query 298 ms ok=True round 46 gap 0 
2026-11-29T16:42:01.555Z inactive locator-attr 318 ms ok=True round 46 gap 0 
2026-11-29T16:42:01.884Z inactive click-move 328 ms ok=True round 46 gap 0 
2026-11-29T16:42:04.669Z inactive click-move 434 ms ok=True round 47 gap 50 
2026-11-29T16:42:07.919Z win2 click-move 317 ms ok=True round 48 gap 250 
2026-11-29T16:42:09.691Z active click-move 319 ms ok=True round 49 gap 1000 
2026-11-29T16:42:10.766Z win2 dom-query 252 ms ok=True round 49 gap 1000 
2026-11-29T16:42:14.665Z active dom-query 255 ms ok=True round 50 gap 3000 
2026-11-29T16:42:15.909Z inactive locator-query 329 ms ok=True round 50 gap 3000 
2026-11-29T16:42:17.923Z active click-move 324 ms ok=True round 51 gap 0 
2026-11-29T16:42:18.223Z inactive evaluate 300 ms ok=True round 51 gap 0 
2026-11-29T16:42:19.670Z win2 click-move 314 ms ok=True round 51 gap 0 
2026-11-29T16:42:20.609Z active click-move 428 ms ok=True round 52 gap 50 
2026-11-29T16:42:20.984Z inactive dom-query 251 ms ok=True round 52 gap 50 
2026-11-29T16:42:21.778Z inactive click-move 322 ms ok=True round 52 gap 50 
2026-11-29T16:42:22.406Z win2 evaluate 628 ms ok=True round 52 gap 50 
2026-11-29T16:42:22.820Z win2 locator-query 309 ms ok=True round 52 gap 50 
2026-11-29T16:42:24.227Z active click-move 337 ms ok=True round 53 gap 250 
2026-11-29T16:42:25.006Z inactive click-move 330 ms ok=True round 53 gap 250 
2026-11-29T16:42:32.410Z active dom-query 336 ms ok=True round 55 gap 3000 
2026-11-29T16:42:33.043Z active click-move 316 ms ok=True round 55 gap 3000 
2026-11-29T16:42:33.924Z inactive click-move 324 ms ok=True round 55 gap 3000 
2026-11-29T16:42:34.845Z win2 click-move 513 ms ok=True round 55 gap 3000 
2026-11-29T16:42:35.857Z active click-move 323 ms ok=True round 56 gap 0 
2026-11-29T16:42:36.992Z inactive click-move 568 ms ok=True round 56 gap 0 
2026-11-29T16:42:37.850Z win2 click-move 333 ms ok=True round 56 gap 0 
2026-11-29T16:42:38.668Z active click-move 342 ms ok=True round 57 gap 50 
2026-11-29T16:42:39.412Z inactive locator-attr 294 ms ok=True round 57 gap 50 
2026-11-29T16:42:40.805Z active evaluate 292 ms ok=True round 58 gap 250 
2026-11-29T16:42:49.605Z inactive locator-query 270 ms ok=True round 60 gap 3000 
2026-11-29T16:42:50.173Z inactive click-move 338 ms ok=True round 60 gap 3000 
2026-11-29T16:42:50.996Z win2 click-move 278 ms ok=True round 60 gap 3000 
2026-11-29T16:42:54.009Z active wheel 431 ms ok=True round 1 gap 0 
2026-11-29T16:42:54.343Z active screenshot 332 ms ok=True round 1 gap 0 
2026-11-29T16:42:54.744Z inactive frames-2 401 ms ok=True round 1 gap 0 
2026-11-29T16:42:55.293Z inactive wheel 550 ms ok=True round 1 gap 0 
2026-11-29T16:42:55.664Z inactive screenshot 371 ms ok=True round 1 gap 0 
2026-11-29T16:42:56.123Z win2 wheel 308 ms ok=True round 1 gap 0 
2026-11-29T16:42:56.640Z win2 screenshot 517 ms ok=True round 1 gap 0 
2026-11-29T16:42:59.397Z active wheel 415 ms ok=True round 2 gap 0 
2026-11-29T16:42:59.731Z active screenshot 334 ms ok=True round 2 gap 0 
2026-11-29T16:43:00.274Z inactive wheel 321 ms ok=True round 2 gap 0 
2026-11-29T16:43:00.906Z win2 frames-2 388 ms ok=True round 2 gap 0 
2026-11-29T16:43:01.521Z win2 wheel 614 ms ok=True round 2 gap 0 
2026-11-29T16:43:02.189Z win2 screenshot 668 ms ok=True round 2 gap 0 
2026-11-29T16:43:02.656Z active frames-2 467 ms ok=True round 3 gap 0 
2026-11-29T16:43:02.977Z active wheel 321 ms ok=True round 3 gap 0 
2026-11-29T16:43:03.296Z active screenshot 319 ms ok=True round 3 gap 0 
2026-11-29T16:43:03.954Z inactive wheel 443 ms ok=True round 3 gap 0 
2026-11-29T16:43:04.284Z inactive screenshot 330 ms ok=True round 3 gap 0 
2026-11-29T16:43:04.817Z win2 wheel 317 ms ok=True round 3 gap 0 
2026-11-29T16:43:05.072Z win2 screenshot 255 ms ok=True round 3 gap 0 
2026-11-29T16:43:05.338Z active frames-2 266 ms ok=True round 4 gap 0 
2026-11-29T16:43:05.650Z active wheel 312 ms ok=True round 4 gap 0 
2026-11-29T16:43:05.996Z active screenshot 346 ms ok=True round 4 gap 0 
2026-11-29T16:43:06.295Z inactive frames-2 299 ms ok=True round 4 gap 0 
2026-11-29T16:43:06.611Z inactive wheel 316 ms ok=True round 4 gap 0 
2026-11-29T16:43:07.004Z inactive screenshot 393 ms ok=True round 4 gap 0 
2026-11-29T16:43:07.844Z win2 screenshot 495 ms ok=True round 4 gap 0 
2026-11-29T16:43:08.147Z active frames-2 303 ms ok=True round 5 gap 0 
2026-11-29T16:43:08.464Z active wheel 316 ms ok=True round 5 gap 0 
2026-11-29T16:43:08.799Z active screenshot 334 ms ok=True round 5 gap 0 
2026-11-29T16:43:09.098Z inactive frames-2 300 ms ok=True round 5 gap 0 
2026-11-29T16:43:09.442Z inactive wheel 343 ms ok=True round 5 gap 0 
2026-11-29T16:43:09.746Z inactive screenshot 303 ms ok=True round 5 gap 0 
2026-11-29T16:43:10.186Z win2 frames-2 440 ms ok=True round 5 gap 0 
2026-11-29T16:43:10.488Z win2 wheel 301 ms ok=True round 5 gap 0 
2026-11-29T16:43:10.740Z win2 screenshot 252 ms ok=True round 5 gap 0 
2026-11-29T16:43:11.032Z active frames-2 291 ms ok=True round 6 gap 0 
2026-11-29T16:43:11.463Z active wheel 431 ms ok=True round 6 gap 0 
2026-11-29T16:43:11.757Z active screenshot 294 ms ok=True round 6 gap 0 
2026-11-29T16:43:12.209Z inactive wheel 332 ms ok=True round 6 gap 0 
2026-11-29T16:43:12.510Z inactive screenshot 300 ms ok=True round 6 gap 0 
2026-11-29T16:43:12.911Z win2 frames-2 401 ms ok=True round 6 gap 0 
2026-11-29T16:43:13.221Z win2 wheel 310 ms ok=True round 6 gap 0 
2026-11-29T16:43:13.528Z win2 screenshot 301 ms ok=True round 6 gap 0 
