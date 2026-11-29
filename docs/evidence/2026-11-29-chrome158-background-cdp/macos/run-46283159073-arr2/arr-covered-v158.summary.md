# arr-covered-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 120.7 | 246.5 | 397.6 | 429.2 | 6 | 0 |
| active | dom-query | 60 | 0 | 120.1 | 226.3 | 263.1 | 336.9 | 3 | 0 |
| active | locator-query | 60 | 0 | 132.9 | 258.6 | 346.0 | 455.2 | 9 | 0 |
| active | locator-attr | 60 | 0 | 123.0 | 224.8 | 308.9 | 489.2 | 3 | 0 |
| active | click-move | 60 | 0 | 318.0 | 548.2 | 639.9 | 1300.9 | 33 | 1 |
| active | frames-2 | 6 | 0 | 228.9 | 512.8 | 547.1 | 547.1 | 3 | 0 |
| active | wheel | 6 | 0 | 331.8 | 530.5 | 776.5 | 776.5 | 6 | 0 |
| active | screenshot | 6 | 0 | 276.8 | 637.1 | 1003.1 | 1003.1 | 6 | 1 |
| inactive | evaluate | 60 | 0 | 108.3 | 238.6 | 344.3 | 1031.6 | 6 | 1 |
| inactive | dom-query | 60 | 0 | 117.8 | 235.6 | 251.1 | 411.6 | 2 | 0 |
| inactive | locator-query | 60 | 0 | 131.6 | 284.5 | 515.2 | 663.8 | 11 | 0 |
| inactive | locator-attr | 60 | 0 | 120.5 | 230.4 | 274.2 | 437.5 | 2 | 0 |
| inactive | click-move | 60 | 0 | 289.4 | 426.2 | 874.7 | 6116.2 | 34 | 1 |
| inactive | frames-2 | 6 | 0 | 248.7 | 536.9 | 764.3 | 764.3 | 3 | 0 |
| inactive | wheel | 6 | 0 | 310.8 | 340.3 | 666.6 | 666.6 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 302.0 | 506.6 | 648.3 | 648.3 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 109.8 | 218.7 | 423.5 | 436.7 | 2 | 0 |
| win2 | dom-query | 60 | 0 | 112.1 | 232.3 | 337.2 | 428.8 | 3 | 0 |
| win2 | locator-query | 60 | 0 | 134.6 | 246.0 | 404.3 | 1145.0 | 6 | 1 |
| win2 | locator-attr | 60 | 0 | 119.6 | 259.6 | 437.4 | 833.7 | 8 | 0 |
| win2 | click-move | 60 | 0 | 244.6 | 458.4 | 642.4 | 646.6 | 26 | 0 |
| win2 | frames-2 | 6 | 0 | 252.5 | 545.7 | 607.9 | 607.9 | 4 | 0 |
| win2 | wheel | 6 | 0 | 306.6 | 414.6 | 415.3 | 415.3 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 251.8 | 336.7 | 365.5 | 365.5 | 4 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x2; renderer nice -10 pri 4 threads [] x5; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x3; renderer nice -10 pri 4 threads [] x4; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | win2 | visible | True | 4 | [848, 1582, 1791, 2107] | 7 | 2107 |
| quiet-0 | active | visible | True | 5 | [211, 1372, 1581, 1897, 2319] | 6 | 2320 |
| quiet-0 | inactive | visible | True | 11 | [418, 523, 632, 633, 841, 1159] | 11 | 2302 |
| after-rounds | active | visible | True | 26 | [106, 314, 315, 419, 525, 526] | 16 | 2037 |
| after-rounds | inactive | visible | True | 25 | [107, 314, 314, 419, 525, 525] | 16 | 2037 |
| after-rounds | win2 | visible | True | 25 | [106, 314, 315, 419, 525, 526] | 15 | 2153 |
| frame-round-1 | active | visible | True | 36 | [105, 106, 211, 211, 315, 315] | 19 | 2019 |
| frame-round-1 | inactive | visible | True | 36 | [105, 106, 210, 211, 314, 315] | 19 | 2019 |
| frame-round-1 | win2 | visible | True | 32 | [104, 211, 211, 315, 315, 420] | 19 | 2020 |
| frame-round-6 | active | visible | True | 25 | [105, 107, 317, 423, 728, 728] | 15 | 2192 |
| frame-round-6 | win2 | visible | True | 26 | [105, 106, 317, 423, 728, 728] | 15 | 2192 |
| frame-round-6 | inactive | visible | True | 26 | [105, 105, 317, 622, 728, 728] | 16 | 2192 |
visibility log active: [[241, 'visible']] lifecycle []
visibility log inactive: [[37, 'visible']] lifecycle []
visibility log win2: [[89, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:34:41.725Z active evaluate 429 ms ok=True round 1 gap 0 
2026-11-29T16:34:42.132Z active locator-query 312 ms ok=True round 1 gap 0 
2026-11-29T16:34:42.861Z active click-move 521 ms ok=True round 1 gap 0 
2026-11-29T16:34:43.688Z inactive click-move 310 ms ok=True round 1 gap 0 
2026-11-29T16:34:44.463Z win2 locator-attr 433 ms ok=True round 1 gap 0 
2026-11-29T16:34:44.781Z win2 click-move 318 ms ok=True round 1 gap 0 
2026-11-29T16:34:45.188Z active evaluate 267 ms ok=True round 2 gap 50 
2026-11-29T16:34:46.217Z active click-move 595 ms ok=True round 2 gap 50 
2026-11-29T16:34:46.779Z inactive locator-query 352 ms ok=True round 2 gap 50 
2026-11-29T16:34:47.487Z inactive click-move 528 ms ok=True round 2 gap 50 
2026-11-29T16:34:49.130Z active locator-query 293 ms ok=True round 3 gap 250 
2026-11-29T16:34:49.619Z active locator-attr 489 ms ok=True round 3 gap 250 
2026-11-29T16:34:50.920Z active click-move 1301 ms ok=True round 3 gap 250 
2026-11-29T16:34:51.482Z inactive locator-query 296 ms ok=True round 3 gap 250 
2026-11-29T16:34:51.756Z inactive locator-attr 274 ms ok=True round 3 gap 250 
2026-11-29T16:34:52.062Z inactive click-move 305 ms ok=True round 3 gap 250 
2026-11-29T16:34:52.873Z win2 locator-attr 276 ms ok=True round 3 gap 250 
2026-11-29T16:34:56.041Z inactive click-move 527 ms ok=True round 4 gap 1000 
2026-11-29T16:35:00.499Z active locator-query 310 ms ok=True round 5 gap 3000 
2026-11-29T16:35:00.944Z active click-move 316 ms ok=True round 5 gap 3000 
2026-11-29T16:35:07.486Z inactive click-move 6116 ms ok=True round 5 gap 3000 
2026-11-29T16:35:08.621Z win2 click-move 507 ms ok=True round 5 gap 3000 
2026-11-29T16:35:09.269Z active locator-attr 309 ms ok=True round 6 gap 0 
2026-11-29T16:35:10.291Z inactive click-move 251 ms ok=True round 6 gap 0 
2026-11-29T16:35:11.244Z win2 click-move 323 ms ok=True round 6 gap 0 
2026-11-29T16:35:11.567Z active evaluate 270 ms ok=True round 7 gap 50 
2026-11-29T16:35:11.821Z active dom-query 254 ms ok=True round 7 gap 50 
2026-11-29T16:35:12.629Z active click-move 547 ms ok=True round 7 gap 50 
2026-11-29T16:35:12.927Z inactive evaluate 297 ms ok=True round 7 gap 50 
2026-11-29T16:35:15.529Z active click-move 331 ms ok=True round 8 gap 250 
2026-11-29T16:35:16.453Z inactive click-move 328 ms ok=True round 8 gap 250 
2026-11-29T16:35:17.249Z win2 click-move 336 ms ok=True round 8 gap 250 
2026-11-29T16:35:19.134Z active click-move 312 ms ok=True round 9 gap 1000 
2026-11-29T16:35:24.243Z active click-move 336 ms ok=True round 10 gap 3000 
2026-11-29T16:35:25.326Z inactive click-move 341 ms ok=True round 10 gap 3000 
2026-11-29T16:35:26.074Z win2 locator-attr 317 ms ok=True round 10 gap 3000 
2026-11-29T16:35:26.407Z win2 click-move 333 ms ok=True round 10 gap 3000 
2026-11-29T16:35:27.394Z active click-move 338 ms ok=True round 11 gap 0 
2026-11-29T16:35:28.432Z inactive click-move 328 ms ok=True round 11 gap 0 
2026-11-29T16:35:30.266Z active click-move 430 ms ok=True round 12 gap 50 
2026-11-29T16:35:30.966Z inactive click-move 262 ms ok=True round 12 gap 50 
2026-11-29T16:35:32.300Z win2 locator-attr 834 ms ok=True round 12 gap 50 
2026-11-29T16:35:33.158Z active evaluate 398 ms ok=True round 13 gap 250 
2026-11-29T16:35:34.754Z inactive click-move 338 ms ok=True round 13 gap 250 
2026-11-29T16:35:35.728Z win2 click-move 331 ms ok=True round 13 gap 250 
2026-11-29T16:35:37.588Z active click-move 332 ms ok=True round 14 gap 1000 
2026-11-29T16:35:44.286Z win2 click-move 277 ms ok=True round 15 gap 3000 
2026-11-29T16:35:46.145Z win2 dom-query 319 ms ok=True round 16 gap 0 
2026-11-29T16:35:46.916Z win2 click-move 523 ms ok=True round 16 gap 0 
2026-11-29T16:35:49.107Z win2 locator-query 341 ms ok=True round 17 gap 50 
2026-11-29T16:35:49.478Z win2 click-move 254 ms ok=True round 17 gap 50 
2026-11-29T16:35:50.568Z active click-move 428 ms ok=True round 18 gap 250 
2026-11-29T16:35:51.535Z inactive click-move 337 ms ok=True round 18 gap 250 
2026-11-29T16:35:52.038Z win2 locator-query 252 ms ok=True round 18 gap 250 
2026-11-29T16:35:52.292Z win2 locator-attr 253 ms ok=True round 18 gap 250 
2026-11-29T16:35:52.939Z win2 click-move 647 ms ok=True round 18 gap 250 
2026-11-29T16:36:00.290Z inactive locator-query 284 ms ok=True round 20 gap 3000 
2026-11-29T16:36:02.636Z inactive dom-query 412 ms ok=True round 21 gap 0 
2026-11-29T16:36:03.870Z win2 click-move 253 ms ok=True round 21 gap 0 
2026-11-29T16:36:04.362Z active locator-query 253 ms ok=True round 22 gap 50 
2026-11-29T16:36:04.887Z active click-move 397 ms ok=True round 22 gap 50 
2026-11-29T16:36:07.514Z active click-move 352 ms ok=True round 23 gap 250 
2026-11-29T16:36:08.345Z inactive click-move 315 ms ok=True round 23 gap 250 
2026-11-29T16:36:09.228Z win2 click-move 427 ms ok=True round 23 gap 250 
2026-11-29T16:36:10.689Z active dom-query 337 ms ok=True round 24 gap 1000 
2026-11-29T16:36:11.394Z active click-move 378 ms ok=True round 24 gap 1000 
2026-11-29T16:36:12.333Z inactive click-move 342 ms ok=True round 24 gap 1000 
2026-11-29T16:36:13.325Z win2 click-move 315 ms ok=True round 24 gap 1000 
2026-11-29T16:36:16.643Z active evaluate 313 ms ok=True round 25 gap 3000 
2026-11-29T16:36:17.165Z active locator-query 455 ms ok=True round 25 gap 3000 
2026-11-29T16:36:17.449Z active locator-attr 283 ms ok=True round 25 gap 3000 
2026-11-29T16:36:18.089Z active click-move 640 ms ok=True round 25 gap 3000 
2026-11-29T16:36:19.121Z inactive evaluate 1032 ms ok=True round 25 gap 3000 
2026-11-29T16:36:19.774Z inactive click-move 329 ms ok=True round 25 gap 3000 
2026-11-29T16:36:20.524Z win2 click-move 311 ms ok=True round 25 gap 3000 
2026-11-29T16:36:21.320Z active click-move 334 ms ok=True round 26 gap 0 
2026-11-29T16:36:22.299Z inactive click-move 448 ms ok=True round 26 gap 0 
2026-11-29T16:36:23.831Z active click-move 321 ms ok=True round 27 gap 50 
2026-11-29T16:36:24.603Z inactive click-move 252 ms ok=True round 27 gap 50 
2026-11-29T16:36:26.617Z inactive dom-query 251 ms ok=True round 28 gap 250 
2026-11-29T16:36:27.855Z win2 click-move 314 ms ok=True round 28 gap 250 
2026-11-29T16:36:29.954Z active click-move 561 ms ok=True round 29 gap 1000 
2026-11-29T16:36:30.791Z inactive click-move 349 ms ok=True round 29 gap 1000 
2026-11-29T16:36:36.921Z active evaluate 309 ms ok=True round 31 gap 0 
2026-11-29T16:36:37.297Z active locator-query 259 ms ok=True round 31 gap 0 
2026-11-29T16:36:37.714Z active click-move 284 ms ok=True round 31 gap 0 
2026-11-29T16:36:38.301Z inactive locator-query 256 ms ok=True round 31 gap 0 
2026-11-29T16:36:38.840Z inactive click-move 426 ms ok=True round 31 gap 0 
2026-11-29T16:36:39.735Z win2 click-move 444 ms ok=True round 31 gap 0 
2026-11-29T16:36:40.650Z active click-move 454 ms ok=True round 32 gap 50 
2026-11-29T16:36:42.353Z win2 click-move 304 ms ok=True round 32 gap 50 
2026-11-29T16:36:43.440Z active click-move 318 ms ok=True round 33 gap 250 
2026-11-29T16:36:47.654Z inactive click-move 875 ms ok=True round 34 gap 1000 
2026-11-29T16:36:48.316Z win2 locator-attr 299 ms ok=True round 34 gap 1000 
2026-11-29T16:36:52.353Z active click-move 325 ms ok=True round 35 gap 3000 
2026-11-29T16:36:54.900Z active click-move 548 ms ok=True round 36 gap 0 
2026-11-29T16:36:56.451Z win2 click-move 311 ms ok=True round 36 gap 0 
2026-11-29T16:36:57.987Z inactive click-move 336 ms ok=True round 37 gap 50 
2026-11-29T16:36:59.012Z win2 click-move 544 ms ok=True round 37 gap 50 
2026-11-29T16:37:00.281Z active click-move 339 ms ok=True round 38 gap 250 
2026-11-29T16:37:00.917Z inactive locator-query 434 ms ok=True round 38 gap 250 
2026-11-29T16:37:01.420Z inactive click-move 307 ms ok=True round 38 gap 250 
2026-11-29T16:37:04.736Z inactive click-move 290 ms ok=True round 39 gap 1000 
2026-11-29T16:37:09.862Z inactive locator-attr 437 ms ok=True round 40 gap 3000 
2026-11-29T16:37:10.598Z win2 locator-query 259 ms ok=True round 40 gap 3000 
2026-11-29T16:37:11.193Z win2 click-move 458 ms ok=True round 40 gap 3000 
2026-11-29T16:37:12.074Z active click-move 432 ms ok=True round 41 gap 0 
2026-11-29T16:37:13.033Z inactive click-move 444 ms ok=True round 41 gap 0 
2026-11-29T16:37:13.617Z win2 locator-attr 260 ms ok=True round 41 gap 0 
2026-11-29T16:37:14.881Z active click-move 519 ms ok=True round 42 gap 50 
2026-11-29T16:37:16.083Z win2 locator-query 251 ms ok=True round 42 gap 50 
2026-11-29T16:37:16.794Z win2 click-move 500 ms ok=True round 42 gap 50 
2026-11-29T16:37:18.679Z inactive click-move 289 ms ok=True round 43 gap 250 
2026-11-29T16:37:19.973Z win2 click-move 642 ms ok=True round 43 gap 250 
2026-11-29T16:37:28.484Z win2 click-move 450 ms ok=True round 45 gap 3000 
2026-11-29T16:37:29.387Z active click-move 450 ms ok=True round 46 gap 0 
2026-11-29T16:37:29.661Z inactive evaluate 273 ms ok=True round 46 gap 0 
2026-11-29T16:37:30.058Z inactive locator-query 263 ms ok=True round 46 gap 0 
2026-11-29T16:37:30.891Z win2 dom-query 429 ms ok=True round 46 gap 0 
2026-11-29T16:37:31.882Z active dom-query 263 ms ok=True round 47 gap 50 
2026-11-29T16:37:33.239Z inactive click-move 320 ms ok=True round 47 gap 50 
2026-11-29T16:37:35.167Z active click-move 323 ms ok=True round 48 gap 250 
2026-11-29T16:37:35.487Z inactive evaluate 320 ms ok=True round 48 gap 250 
2026-11-29T16:37:36.154Z inactive click-move 252 ms ok=True round 48 gap 250 
2026-11-29T16:37:36.937Z win2 locator-query 404 ms ok=True round 48 gap 250 
2026-11-29T16:37:37.375Z win2 locator-attr 437 ms ok=True round 48 gap 250 
2026-11-29T16:37:39.905Z inactive locator-query 250 ms ok=True round 49 gap 1000 
2026-11-29T16:37:40.317Z inactive click-move 314 ms ok=True round 49 gap 1000 
2026-11-29T16:37:40.754Z win2 evaluate 437 ms ok=True round 49 gap 1000 
2026-11-29T16:37:41.091Z win2 dom-query 337 ms ok=True round 49 gap 1000 
2026-11-29T16:37:42.237Z win2 locator-query 1145 ms ok=True round 49 gap 1000 
2026-11-29T16:37:46.192Z active locator-query 346 ms ok=True round 50 gap 3000 
2026-11-29T16:37:47.009Z active click-move 631 ms ok=True round 50 gap 3000 
2026-11-29T16:37:47.998Z inactive locator-query 664 ms ok=True round 50 gap 3000 
2026-11-29T16:37:48.521Z inactive click-move 426 ms ok=True round 50 gap 3000 
2026-11-29T16:37:49.606Z win2 click-move 346 ms ok=True round 50 gap 3000 
2026-11-29T16:37:51.467Z inactive click-move 336 ms ok=True round 51 gap 0 
2026-11-29T16:37:53.883Z inactive click-move 316 ms ok=True round 52 gap 50 
2026-11-29T16:37:54.654Z win2 click-move 273 ms ok=True round 52 gap 50 
2026-11-29T16:38:04.567Z active click-move 399 ms ok=True round 55 gap 3000 
2026-11-29T16:38:05.175Z inactive locator-query 256 ms ok=True round 55 gap 3000 
2026-11-29T16:38:05.658Z inactive click-move 343 ms ok=True round 55 gap 3000 
2026-11-29T16:38:07.760Z inactive locator-query 311 ms ok=True round 56 gap 0 
2026-11-29T16:38:08.201Z inactive click-move 336 ms ok=True round 56 gap 0 
2026-11-29T16:38:12.189Z active locator-query 312 ms ok=True round 58 gap 250 
2026-11-29T16:38:15.471Z active locator-query 253 ms ok=True round 59 gap 1000 
2026-11-29T16:38:15.987Z active click-move 424 ms ok=True round 59 gap 1000 
2026-11-29T16:38:16.331Z inactive evaluate 344 ms ok=True round 59 gap 1000 
2026-11-29T16:38:16.947Z inactive locator-query 515 ms ok=True round 59 gap 1000 
2026-11-29T16:38:17.433Z inactive click-move 329 ms ok=True round 59 gap 1000 
2026-11-29T16:38:17.857Z win2 evaluate 424 ms ok=True round 59 gap 1000 
2026-11-29T16:38:22.796Z active click-move 556 ms ok=True round 60 gap 3000 
2026-11-29T16:38:23.131Z inactive evaluate 335 ms ok=True round 60 gap 3000 
2026-11-29T16:38:24.700Z win2 click-move 364 ms ok=True round 60 gap 3000 
2026-11-29T16:38:27.716Z active frames-2 547 ms ok=True round 1 gap 0 
2026-11-29T16:38:28.048Z active wheel 332 ms ok=True round 1 gap 0 
2026-11-29T16:38:29.053Z active screenshot 1003 ms ok=True round 1 gap 0 
2026-11-29T16:38:29.595Z inactive frames-2 537 ms ok=True round 1 gap 0 
2026-11-29T16:38:29.910Z inactive wheel 309 ms ok=True round 1 gap 0 
2026-11-29T16:38:30.558Z inactive screenshot 648 ms ok=True round 1 gap 0 
2026-11-29T16:38:30.970Z win2 frames-2 411 ms ok=True round 1 gap 0 
2026-11-29T16:38:31.385Z win2 wheel 415 ms ok=True round 1 gap 0 
2026-11-29T16:38:31.722Z win2 screenshot 336 ms ok=True round 1 gap 0 
2026-11-29T16:38:34.482Z active wheel 457 ms ok=True round 2 gap 0 
2026-11-29T16:38:35.119Z active screenshot 637 ms ok=True round 2 gap 0 
2026-11-29T16:38:35.388Z inactive frames-2 268 ms ok=True round 2 gap 0 
2026-11-29T16:38:35.708Z inactive wheel 320 ms ok=True round 2 gap 0 
2026-11-29T16:38:36.099Z inactive screenshot 390 ms ok=True round 2 gap 0 
2026-11-29T16:38:36.351Z win2 frames-2 253 ms ok=True round 2 gap 0 
2026-11-29T16:38:36.766Z win2 wheel 415 ms ok=True round 2 gap 0 
2026-11-29T16:38:37.019Z win2 screenshot 252 ms ok=True round 2 gap 0 
2026-11-29T16:38:37.532Z active frames-2 513 ms ok=True round 3 gap 0 
2026-11-29T16:38:37.848Z active wheel 316 ms ok=True round 3 gap 0 
2026-11-29T16:38:38.123Z active screenshot 274 ms ok=True round 3 gap 0 
2026-11-29T16:38:38.711Z inactive wheel 340 ms ok=True round 3 gap 0 
2026-11-29T16:38:38.983Z inactive screenshot 271 ms ok=True round 3 gap 0 
2026-11-29T16:38:39.375Z win2 wheel 258 ms ok=True round 3 gap 0 
2026-11-29T16:38:39.741Z win2 screenshot 366 ms ok=True round 3 gap 0 
2026-11-29T16:38:40.445Z active wheel 530 ms ok=True round 4 gap 0 
2026-11-29T16:38:40.901Z active screenshot 456 ms ok=True round 4 gap 0 
2026-11-29T16:38:41.666Z inactive frames-2 764 ms ok=True round 4 gap 0 
2026-11-29T16:38:42.332Z inactive wheel 667 ms ok=True round 4 gap 0 
2026-11-29T16:38:42.839Z inactive screenshot 507 ms ok=True round 4 gap 0 
2026-11-29T16:38:43.385Z win2 frames-2 546 ms ok=True round 4 gap 0 
2026-11-29T16:38:44.238Z active wheel 292 ms ok=True round 5 gap 0 
2026-11-29T16:38:44.502Z active screenshot 264 ms ok=True round 5 gap 0 
2026-11-29T16:38:44.968Z inactive wheel 311 ms ok=True round 5 gap 0 
2026-11-29T16:38:45.270Z inactive screenshot 302 ms ok=True round 5 gap 0 
2026-11-29T16:38:45.804Z win2 wheel 315 ms ok=True round 5 gap 0 
2026-11-29T16:38:46.357Z active frames-2 304 ms ok=True round 6 gap 0 
2026-11-29T16:38:47.134Z active wheel 776 ms ok=True round 6 gap 0 
2026-11-29T16:38:47.411Z active screenshot 277 ms ok=True round 6 gap 0 
2026-11-29T16:38:48.658Z win2 frames-2 608 ms ok=True round 6 gap 0 
2026-11-29T16:38:48.965Z win2 wheel 307 ms ok=True round 6 gap 0 
2026-11-29T16:38:49.302Z win2 screenshot 337 ms ok=True round 6 gap 0 
