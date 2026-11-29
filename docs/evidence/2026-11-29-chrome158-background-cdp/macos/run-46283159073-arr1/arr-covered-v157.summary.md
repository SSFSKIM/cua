# arr-covered-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 127.2 | 305.2 | 713.3 | 949.1 | 8 | 0 |
| active | dom-query | 60 | 0 | 120.9 | 232.3 | 529.0 | 660.1 | 5 | 0 |
| active | locator-query | 60 | 0 | 131.1 | 272.1 | 320.9 | 530.7 | 9 | 0 |
| active | locator-attr | 60 | 0 | 119.6 | 232.3 | 730.0 | 1012.7 | 4 | 1 |
| active | click-move | 60 | 0 | 319.9 | 514.5 | 658.9 | 761.4 | 34 | 0 |
| active | frames-2 | 6 | 0 | 368.0 | 525.9 | 528.7 | 528.7 | 4 | 0 |
| active | wheel | 6 | 0 | 305.0 | 370.6 | 395.6 | 395.6 | 5 | 0 |
| active | screenshot | 6 | 0 | 312.4 | 412.8 | 563.7 | 563.7 | 5 | 0 |
| inactive | evaluate | 60 | 0 | 108.8 | 225.3 | 412.9 | 466.3 | 5 | 0 |
| inactive | dom-query | 60 | 0 | 125.6 | 305.6 | 549.0 | 628.0 | 9 | 0 |
| inactive | locator-query | 60 | 0 | 134.7 | 258.7 | 347.2 | 530.4 | 8 | 0 |
| inactive | locator-attr | 60 | 0 | 118.3 | 243.5 | 386.4 | 400.0 | 6 | 0 |
| inactive | click-move | 60 | 0 | 301.6 | 443.2 | 1599.4 | 7498.2 | 34 | 2 |
| inactive | frames-2 | 6 | 0 | 184.2 | 229.1 | 259.2 | 259.2 | 1 | 0 |
| inactive | wheel | 6 | 0 | 314.3 | 317.8 | 529.7 | 529.7 | 4 | 0 |
| inactive | screenshot | 6 | 0 | 349.1 | 419.4 | 517.4 | 517.4 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 117.7 | 227.8 | 630.4 | 1037.6 | 5 | 1 |
| win2 | dom-query | 60 | 0 | 119.7 | 239.3 | 311.9 | 350.6 | 3 | 0 |
| win2 | locator-query | 60 | 0 | 134.1 | 241.9 | 1289.4 | 4440.7 | 4 | 2 |
| win2 | locator-attr | 60 | 0 | 129.1 | 297.7 | 376.9 | 1537.6 | 7 | 1 |
| win2 | click-move | 60 | 0 | 247.7 | 446.4 | 650.0 | 741.7 | 29 | 0 |
| win2 | frames-2 | 6 | 0 | 300.6 | 395.7 | 615.8 | 615.8 | 4 | 0 |
| win2 | wheel | 6 | 0 | 314.7 | 336.6 | 425.7 | 425.7 | 6 | 0 |
| win2 | screenshot | 6 | 0 | 259.4 | 367.5 | 373.5 | 373.5 | 4 | 0 |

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
| quiet-0 | inactive | visible | True | 5 | [211, 633, 739, 1378, 2403] | 5 | 2404 |
| quiet-0 | active | visible | True | 4 | [631, 1059, 1482, 2403] | 5 | 2403 |
| quiet-0 | win2 | visible | True | 5 | [211, 633, 1060, 1483, 2405] | 5 | 2405 |
| after-rounds | win2 | visible | True | 31 | [107, 211, 212, 212, 319, 524] | 17 | 2046 |
| after-rounds | inactive | visible | True | 31 | [108, 108, 213, 213, 319, 320] | 17 | 2047 |
| after-rounds | active | visible | True | 29 | [107, 107, 212, 212, 319, 319] | 17 | 2047 |
| frame-round-1 | win2 | visible | True | 34 | [399, 399, 506, 506, 612, 613] | 19 | 2075 |
| frame-round-1 | active | visible | True | 36 | [184, 292, 399, 399, 506, 506] | 19 | 2075 |
| frame-round-1 | inactive | visible | True | 34 | [184, 292, 398, 399, 505, 506] | 19 | 2076 |
| frame-round-6 | active | visible | True | 30 | [110, 111, 308, 415, 521, 521] | 17 | 2070 |
| frame-round-6 | inactive | visible | True | 30 | [110, 110, 308, 415, 520, 521] | 17 | 2071 |
| frame-round-6 | win2 | visible | True | 30 | [110, 110, 308, 415, 521, 521] | 18 | 2071 |
visibility log win2: [[18, 'visible']] lifecycle []
visibility log inactive: [[18, 'visible']] lifecycle []
visibility log active: [[278, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:29:33.306Z active evaluate 713 ms ok=True round 1 gap 0 
2026-11-29T16:29:33.825Z active dom-query 518 ms ok=True round 1 gap 0 
2026-11-29T16:29:34.551Z active click-move 415 ms ok=True round 1 gap 0 
2026-11-29T16:29:35.473Z inactive click-move 413 ms ok=True round 1 gap 0 
2026-11-29T16:29:40.167Z active click-move 659 ms ok=True round 3 gap 250 
2026-11-29T16:29:41.180Z inactive click-move 285 ms ok=True round 3 gap 250 
2026-11-29T16:29:42.099Z win2 click-move 446 ms ok=True round 3 gap 250 
2026-11-29T16:29:43.980Z active click-move 364 ms ok=True round 4 gap 1000 
2026-11-29T16:29:44.634Z inactive dom-query 549 ms ok=True round 4 gap 1000 
2026-11-29T16:29:45.182Z inactive click-move 353 ms ok=True round 4 gap 1000 
2026-11-29T16:29:46.220Z win2 evaluate 1038 ms ok=True round 4 gap 1000 
2026-11-29T16:29:50.367Z active evaluate 657 ms ok=True round 5 gap 3000 
2026-11-29T16:29:50.896Z active dom-query 529 ms ok=True round 5 gap 3000 
2026-11-29T16:29:51.166Z active locator-query 269 ms ok=True round 5 gap 3000 
2026-11-29T16:29:51.913Z active click-move 501 ms ok=True round 5 gap 3000 
2026-11-29T16:29:52.241Z inactive evaluate 327 ms ok=True round 5 gap 3000 
2026-11-29T16:29:52.868Z inactive locator-attr 288 ms ok=True round 5 gap 3000 
2026-11-29T16:29:54.468Z inactive click-move 1599 ms ok=True round 5 gap 3000 
2026-11-29T16:29:54.937Z win2 dom-query 351 ms ok=True round 5 gap 3000 
2026-11-29T16:29:55.452Z win2 locator-attr 322 ms ok=True round 5 gap 3000 
2026-11-29T16:29:56.194Z win2 click-move 742 ms ok=True round 5 gap 3000 
2026-11-29T16:29:57.202Z active click-move 514 ms ok=True round 6 gap 0 
2026-11-29T16:29:57.757Z inactive dom-query 393 ms ok=True round 6 gap 0 
2026-11-29T16:29:58.597Z inactive click-move 461 ms ok=True round 6 gap 0 
2026-11-29T16:29:59.869Z win2 click-move 650 ms ok=True round 6 gap 0 
2026-11-29T16:30:00.494Z active locator-attr 313 ms ok=True round 7 gap 50 
2026-11-29T16:30:01.231Z inactive dom-query 318 ms ok=True round 7 gap 50 
2026-11-29T16:30:02.131Z win2 evaluate 331 ms ok=True round 7 gap 50 
2026-11-29T16:30:04.121Z active click-move 342 ms ok=True round 8 gap 250 
2026-11-29T16:30:14.462Z active locator-query 301 ms ok=True round 11 gap 0 
2026-11-29T16:30:15.557Z inactive locator-query 322 ms ok=True round 11 gap 0 
2026-11-29T16:30:16.771Z win2 locator-attr 329 ms ok=True round 11 gap 0 
2026-11-29T16:30:17.393Z active dom-query 285 ms ok=True round 12 gap 50 
2026-11-29T16:30:18.147Z active click-move 347 ms ok=True round 12 gap 50 
2026-11-29T16:30:26.226Z inactive click-move 7498 ms ok=True round 12 gap 50 
2026-11-29T16:30:26.835Z win2 evaluate 609 ms ok=True round 12 gap 50 
2026-11-29T16:30:27.148Z win2 dom-query 312 ms ok=True round 12 gap 50 
2026-11-29T16:30:28.437Z win2 locator-query 1289 ms ok=True round 12 gap 50 
2026-11-29T16:30:29.975Z win2 locator-attr 1538 ms ok=True round 12 gap 50 
2026-11-29T16:30:30.571Z win2 click-move 595 ms ok=True round 12 gap 50 
2026-11-29T16:30:31.922Z active click-move 516 ms ok=True round 13 gap 250 
2026-11-29T16:30:32.388Z inactive evaluate 466 ms ok=True round 13 gap 250 
2026-11-29T16:30:44.798Z win2 click-move 313 ms ok=True round 16 gap 0 
2026-11-29T16:30:45.742Z active click-move 351 ms ok=True round 17 gap 50 
2026-11-29T16:30:46.123Z inactive dom-query 271 ms ok=True round 17 gap 50 
2026-11-29T16:30:46.766Z inactive click-move 428 ms ok=True round 17 gap 50 
2026-11-29T16:30:47.149Z win2 dom-query 254 ms ok=True round 17 gap 50 
2026-11-29T16:30:47.680Z win2 locator-attr 298 ms ok=True round 17 gap 50 
2026-11-29T16:30:48.208Z win2 click-move 528 ms ok=True round 17 gap 50 
2026-11-29T16:30:49.975Z inactive click-move 328 ms ok=True round 18 gap 250 
2026-11-29T16:30:52.575Z active click-move 336 ms ok=True round 19 gap 1000 
2026-11-29T16:30:53.514Z inactive locator-attr 400 ms ok=True round 19 gap 1000 
2026-11-29T16:30:54.717Z win2 click-move 342 ms ok=True round 19 gap 1000 
2026-11-29T16:30:58.438Z active click-move 317 ms ok=True round 20 gap 3000 
2026-11-29T16:30:59.107Z inactive locator-attr 320 ms ok=True round 20 gap 3000 
2026-11-29T16:31:00.498Z win2 click-move 448 ms ok=True round 20 gap 3000 
2026-11-29T16:31:01.448Z active evaluate 949 ms ok=True round 21 gap 0 
2026-11-29T16:31:03.825Z win2 click-move 398 ms ok=True round 21 gap 0 
2026-11-29T16:31:04.141Z active evaluate 264 ms ok=True round 22 gap 50 
2026-11-29T16:31:04.792Z active click-move 317 ms ok=True round 22 gap 50 
2026-11-29T16:31:05.469Z inactive locator-query 331 ms ok=True round 22 gap 50 
2026-11-29T16:31:05.788Z inactive locator-attr 319 ms ok=True round 22 gap 50 
2026-11-29T16:31:06.090Z inactive click-move 302 ms ok=True round 22 gap 50 
2026-11-29T16:31:07.920Z active click-move 337 ms ok=True round 23 gap 250 
2026-11-29T16:31:08.754Z inactive click-move 324 ms ok=True round 23 gap 250 
2026-11-29T16:31:09.559Z win2 click-move 331 ms ok=True round 23 gap 250 
2026-11-29T16:31:11.416Z active locator-attr 250 ms ok=True round 24 gap 1000 
2026-11-29T16:31:11.831Z active click-move 414 ms ok=True round 24 gap 1000 
2026-11-29T16:31:17.832Z inactive click-move 438 ms ok=True round 25 gap 3000 
2026-11-29T16:31:18.586Z win2 click-move 320 ms ok=True round 25 gap 3000 
2026-11-29T16:31:22.751Z inactive click-move 348 ms ok=True round 27 gap 50 
2026-11-29T16:31:23.581Z win2 click-move 262 ms ok=True round 27 gap 50 
2026-11-29T16:31:24.344Z active locator-query 260 ms ok=True round 28 gap 250 
2026-11-29T16:31:24.923Z active click-move 455 ms ok=True round 28 gap 250 
2026-11-29T16:31:25.839Z inactive click-move 302 ms ok=True round 28 gap 250 
2026-11-29T16:31:26.800Z win2 click-move 415 ms ok=True round 28 gap 250 
2026-11-29T16:31:28.107Z active evaluate 305 ms ok=True round 29 gap 1000 
2026-11-29T16:31:28.791Z active locator-query 531 ms ok=True round 29 gap 1000 
2026-11-29T16:31:29.698Z inactive locator-query 257 ms ok=True round 29 gap 1000 
2026-11-29T16:31:30.941Z win2 click-move 337 ms ok=True round 29 gap 1000 
2026-11-29T16:31:35.323Z inactive dom-query 306 ms ok=True round 30 gap 3000 
2026-11-29T16:31:36.314Z inactive click-move 520 ms ok=True round 30 gap 3000 
2026-11-29T16:31:37.297Z win2 click-move 404 ms ok=True round 30 gap 3000 
2026-11-29T16:31:38.504Z inactive evaluate 413 ms ok=True round 31 gap 0 
2026-11-29T16:31:39.132Z inactive dom-query 628 ms ok=True round 31 gap 0 
2026-11-29T16:31:39.663Z inactive locator-query 530 ms ok=True round 31 gap 0 
2026-11-29T16:31:41.736Z active click-move 320 ms ok=True round 32 gap 50 
2026-11-29T16:31:42.596Z inactive click-move 325 ms ok=True round 32 gap 50 
2026-11-29T16:31:43.347Z win2 click-move 322 ms ok=True round 32 gap 50 
2026-11-29T16:31:44.402Z active click-move 324 ms ok=True round 33 gap 250 
2026-11-29T16:31:45.489Z inactive click-move 493 ms ok=True round 33 gap 250 
2026-11-29T16:31:46.218Z win2 click-move 313 ms ok=True round 33 gap 250 
2026-11-29T16:31:48.099Z active click-move 419 ms ok=True round 34 gap 1000 
2026-11-29T16:31:53.292Z active locator-query 300 ms ok=True round 35 gap 3000 
2026-11-29T16:31:53.927Z inactive evaluate 277 ms ok=True round 35 gap 3000 
2026-11-29T16:31:55.300Z win2 click-move 264 ms ok=True round 35 gap 3000 
2026-11-29T16:31:55.620Z active evaluate 320 ms ok=True round 36 gap 0 
2026-11-29T16:31:56.478Z active click-move 541 ms ok=True round 36 gap 0 
2026-11-29T16:31:59.270Z inactive click-move 383 ms ok=True round 37 gap 50 
2026-11-29T16:32:00.791Z active evaluate 354 ms ok=True round 38 gap 250 
2026-11-29T16:32:01.412Z active click-move 262 ms ok=True round 38 gap 250 
2026-11-29T16:32:01.956Z inactive locator-query 347 ms ok=True round 38 gap 250 
2026-11-29T16:32:04.891Z active click-move 438 ms ok=True round 39 gap 1000 
2026-11-29T16:32:06.706Z win2 click-move 326 ms ok=True round 39 gap 1000 
2026-11-29T16:32:10.390Z active locator-query 321 ms ok=True round 40 gap 3000 
2026-11-29T16:32:10.981Z active click-move 352 ms ok=True round 40 gap 3000 
2026-11-29T16:32:12.081Z inactive click-move 281 ms ok=True round 40 gap 3000 
2026-11-29T16:32:13.037Z win2 click-move 332 ms ok=True round 40 gap 3000 
2026-11-29T16:32:14.652Z inactive click-move 339 ms ok=True round 41 gap 0 
2026-11-29T16:32:16.735Z inactive click-move 283 ms ok=True round 42 gap 50 
2026-11-29T16:32:17.585Z win2 locator-query 403 ms ok=True round 42 gap 50 
2026-11-29T16:32:19.180Z active click-move 340 ms ok=True round 43 gap 250 
2026-11-29T16:32:19.933Z inactive locator-attr 256 ms ok=True round 43 gap 250 
2026-11-29T16:32:20.234Z inactive click-move 301 ms ok=True round 43 gap 250 
2026-11-29T16:32:22.815Z active click-move 334 ms ok=True round 44 gap 1000 
2026-11-29T16:32:23.566Z inactive click-move 316 ms ok=True round 44 gap 1000 
2026-11-29T16:32:27.974Z active locator-query 296 ms ok=True round 45 gap 3000 
2026-11-29T16:32:28.793Z active click-move 600 ms ok=True round 45 gap 3000 
2026-11-29T16:32:29.717Z inactive click-move 317 ms ok=True round 45 gap 3000 
2026-11-29T16:32:30.143Z win2 evaluate 426 ms ok=True round 45 gap 3000 
2026-11-29T16:32:31.100Z win2 click-move 410 ms ok=True round 45 gap 3000 
2026-11-29T16:32:37.774Z win2 locator-query 4441 ms ok=True round 46 gap 0 
2026-11-29T16:32:38.076Z win2 locator-attr 302 ms ok=True round 46 gap 0 
2026-11-29T16:32:39.832Z inactive click-move 313 ms ok=True round 47 gap 50 
2026-11-29T16:32:40.457Z win2 click-move 312 ms ok=True round 47 gap 50 
2026-11-29T16:32:41.425Z active locator-query 317 ms ok=True round 48 gap 250 
2026-11-29T16:32:42.192Z active click-move 653 ms ok=True round 48 gap 250 
2026-11-29T16:32:43.730Z win2 locator-attr 327 ms ok=True round 48 gap 250 
2026-11-29T16:32:44.144Z win2 click-move 414 ms ok=True round 48 gap 250 
2026-11-29T16:32:45.987Z active click-move 330 ms ok=True round 49 gap 1000 
2026-11-29T16:32:46.981Z inactive click-move 443 ms ok=True round 49 gap 1000 
2026-11-29T16:32:47.815Z win2 click-move 307 ms ok=True round 49 gap 1000 
2026-11-29T16:32:52.221Z inactive click-move 311 ms ok=True round 50 gap 3000 
2026-11-29T16:32:53.472Z active locator-query 272 ms ok=True round 51 gap 0 
2026-11-29T16:32:53.912Z active click-move 335 ms ok=True round 51 gap 0 
2026-11-29T16:32:54.515Z inactive locator-query 261 ms ok=True round 51 gap 0 
2026-11-29T16:32:55.109Z inactive click-move 350 ms ok=True round 51 gap 0 
2026-11-29T16:32:56.750Z active click-move 419 ms ok=True round 52 gap 50 
2026-11-29T16:32:57.580Z inactive click-move 342 ms ok=True round 52 gap 50 
2026-11-29T16:32:58.381Z win2 click-move 268 ms ok=True round 52 gap 50 
2026-11-29T16:32:59.450Z active click-move 325 ms ok=True round 53 gap 250 
2026-11-29T16:33:00.504Z inactive click-move 636 ms ok=True round 53 gap 250 
2026-11-29T16:33:01.135Z win2 evaluate 630 ms ok=True round 53 gap 250 
2026-11-29T16:33:04.177Z inactive dom-query 352 ms ok=True round 54 gap 1000 
2026-11-29T16:33:10.081Z inactive click-move 322 ms ok=True round 55 gap 3000 
2026-11-29T16:33:11.519Z active dom-query 265 ms ok=True round 56 gap 0 
2026-11-29T16:33:12.310Z active click-move 414 ms ok=True round 56 gap 0 
2026-11-29T16:33:12.873Z inactive locator-query 330 ms ok=True round 56 gap 0 
2026-11-29T16:33:13.962Z win2 locator-attr 377 ms ok=True round 56 gap 0 
2026-11-29T16:33:15.029Z active dom-query 660 ms ok=True round 57 gap 50 
2026-11-29T16:33:15.550Z active click-move 311 ms ok=True round 57 gap 50 
2026-11-29T16:33:16.473Z inactive locator-attr 386 ms ok=True round 57 gap 50 
2026-11-29T16:33:16.797Z inactive click-move 324 ms ok=True round 57 gap 50 
2026-11-29T16:33:17.849Z win2 click-move 330 ms ok=True round 57 gap 50 
2026-11-29T16:33:19.383Z active locator-attr 1013 ms ok=True round 58 gap 250 
2026-11-29T16:33:19.719Z active click-move 336 ms ok=True round 58 gap 250 
2026-11-29T16:33:20.035Z inactive evaluate 314 ms ok=True round 58 gap 250 
2026-11-29T16:33:20.544Z inactive dom-query 502 ms ok=True round 58 gap 250 
2026-11-29T16:33:21.095Z inactive click-move 338 ms ok=True round 58 gap 250 
2026-11-29T16:33:22.099Z win2 click-move 331 ms ok=True round 58 gap 250 
2026-11-29T16:33:24.456Z inactive dom-query 251 ms ok=True round 59 gap 1000 
2026-11-29T16:33:25.090Z inactive click-move 421 ms ok=True round 59 gap 1000 
2026-11-29T16:33:25.941Z win2 click-move 313 ms ok=True round 59 gap 1000 
2026-11-29T16:33:29.292Z active evaluate 346 ms ok=True round 60 gap 3000 
2026-11-29T16:33:30.213Z active locator-attr 730 ms ok=True round 60 gap 3000 
2026-11-29T16:33:30.975Z active click-move 761 ms ok=True round 60 gap 3000 
2026-11-29T16:33:31.443Z inactive locator-query 259 ms ok=True round 60 gap 3000 
2026-11-29T16:33:32.000Z inactive click-move 327 ms ok=True round 60 gap 3000 
2026-11-29T16:33:32.578Z win2 locator-query 267 ms ok=True round 60 gap 3000 
2026-11-29T16:33:33.172Z win2 click-move 507 ms ok=True round 60 gap 3000 
2026-11-29T16:33:36.226Z active frames-2 529 ms ok=True round 1 gap 0 
2026-11-29T16:33:36.532Z active wheel 305 ms ok=True round 1 gap 0 
2026-11-29T16:33:37.098Z active screenshot 564 ms ok=True round 1 gap 0 
2026-11-29T16:33:37.808Z inactive screenshot 301 ms ok=True round 1 gap 0 
2026-11-29T16:33:38.424Z win2 frames-2 616 ms ok=True round 1 gap 0 
2026-11-29T16:33:38.850Z win2 wheel 426 ms ok=True round 1 gap 0 
2026-11-29T16:33:39.225Z win2 screenshot 374 ms ok=True round 1 gap 0 
2026-11-29T16:33:41.869Z active wheel 325 ms ok=True round 2 gap 0 
2026-11-29T16:33:42.835Z inactive screenshot 349 ms ok=True round 2 gap 0 
2026-11-29T16:33:43.137Z win2 frames-2 301 ms ok=True round 2 gap 0 
2026-11-29T16:33:43.474Z win2 wheel 337 ms ok=True round 2 gap 0 
2026-11-29T16:33:44.315Z active wheel 396 ms ok=True round 3 gap 0 
2026-11-29T16:33:44.715Z active screenshot 399 ms ok=True round 3 gap 0 
2026-11-29T16:33:45.217Z inactive wheel 318 ms ok=True round 3 gap 0 
2026-11-29T16:33:45.735Z inactive screenshot 517 ms ok=True round 3 gap 0 
2026-11-29T16:33:46.265Z win2 wheel 315 ms ok=True round 3 gap 0 
2026-11-29T16:33:46.633Z win2 screenshot 368 ms ok=True round 3 gap 0 
2026-11-29T16:33:47.159Z active frames-2 526 ms ok=True round 4 gap 0 
2026-11-29T16:33:47.530Z active wheel 371 ms ok=True round 4 gap 0 
2026-11-29T16:33:47.944Z active screenshot 413 ms ok=True round 4 gap 0 
2026-11-29T16:33:48.487Z inactive wheel 318 ms ok=True round 4 gap 0 
2026-11-29T16:33:49.225Z win2 wheel 304 ms ok=True round 4 gap 0 
2026-11-29T16:33:49.508Z win2 screenshot 282 ms ok=True round 4 gap 0 
2026-11-29T16:33:49.876Z active frames-2 368 ms ok=True round 5 gap 0 
2026-11-29T16:33:50.180Z active wheel 303 ms ok=True round 5 gap 0 
2026-11-29T16:33:50.493Z active screenshot 312 ms ok=True round 5 gap 0 
2026-11-29T16:33:51.252Z inactive wheel 530 ms ok=True round 5 gap 0 
2026-11-29T16:33:51.605Z inactive screenshot 353 ms ok=True round 5 gap 0 
2026-11-29T16:33:52.001Z win2 frames-2 396 ms ok=True round 5 gap 0 
2026-11-29T16:33:52.308Z win2 wheel 307 ms ok=True round 5 gap 0 
2026-11-29T16:33:52.568Z win2 screenshot 259 ms ok=True round 5 gap 0 
2026-11-29T16:33:53.061Z active frames-2 493 ms ok=True round 6 gap 0 
2026-11-29T16:33:53.536Z active screenshot 261 ms ok=True round 6 gap 0 
2026-11-29T16:33:53.796Z inactive frames-2 259 ms ok=True round 6 gap 0 
2026-11-29T16:33:54.110Z inactive wheel 314 ms ok=True round 6 gap 0 
2026-11-29T16:33:54.530Z inactive screenshot 419 ms ok=True round 6 gap 0 
2026-11-29T16:33:54.883Z win2 frames-2 353 ms ok=True round 6 gap 0 
2026-11-29T16:33:55.217Z win2 wheel 334 ms ok=True round 6 gap 0 
