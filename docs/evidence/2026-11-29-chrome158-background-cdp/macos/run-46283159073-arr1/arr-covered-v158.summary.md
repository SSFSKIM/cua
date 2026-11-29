# arr-covered-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 82.1 | 262.3 | 1173.5 | 4606.1 | 7 | 2 |
| active | dom-query | 60 | 0 | 109.7 | 224.8 | 344.6 | 350.2 | 6 | 0 |
| active | locator-query | 60 | 0 | 118.9 | 229.9 | 441.4 | 919.4 | 4 | 0 |
| active | locator-attr | 60 | 0 | 103.4 | 203.2 | 353.3 | 403.4 | 4 | 0 |
| active | click-move | 60 | 0 | 220.0 | 538.1 | 955.7 | 2046.2 | 19 | 1 |
| active | frames-2 | 6 | 0 | 338.0 | 447.0 | 639.2 | 639.2 | 4 | 0 |
| active | wheel | 6 | 0 | 413.2 | 436.2 | 519.3 | 519.3 | 5 | 0 |
| active | screenshot | 6 | 0 | 269.1 | 555.1 | 1085.6 | 1085.6 | 4 | 1 |
| inactive | evaluate | 60 | 0 | 106.8 | 243.1 | 1155.1 | 5408.5 | 6 | 2 |
| inactive | dom-query | 60 | 0 | 107.2 | 215.2 | 529.6 | 6199.7 | 3 | 1 |
| inactive | locator-query | 60 | 0 | 117.3 | 221.1 | 521.7 | 1887.0 | 5 | 1 |
| inactive | locator-attr | 60 | 0 | 104.1 | 200.0 | 715.0 | 1448.4 | 4 | 1 |
| inactive | click-move | 60 | 0 | 226.6 | 437.5 | 1425.2 | 2752.7 | 21 | 2 |
| inactive | frames-2 | 6 | 0 | 282.6 | 375.3 | 392.2 | 392.2 | 4 | 0 |
| inactive | wheel | 6 | 0 | 315.0 | 327.3 | 433.2 | 433.2 | 4 | 0 |
| inactive | screenshot | 6 | 0 | 325.6 | 375.9 | 451.3 | 451.3 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 105.8 | 218.8 | 633.2 | 834.1 | 5 | 0 |
| win2 | dom-query | 60 | 0 | 106.8 | 212.6 | 420.8 | 878.5 | 3 | 0 |
| win2 | locator-query | 60 | 0 | 128.5 | 220.8 | 241.6 | 316.1 | 1 | 0 |
| win2 | locator-attr | 60 | 0 | 99.3 | 210.0 | 309.0 | 1620.1 | 4 | 1 |
| win2 | click-move | 60 | 0 | 222.0 | 333.6 | 955.4 | 2655.3 | 16 | 1 |
| win2 | frames-2 | 6 | 0 | 213.5 | 305.4 | 520.4 | 520.4 | 3 | 0 |
| win2 | wheel | 6 | 0 | 331.5 | 635.2 | 645.0 | 645.0 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 305.2 | 419.0 | 461.7 | 461.7 | 5 | 0 |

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
| quiet-0 | active | visible | True | 15 | [736, 737, 737, 948, 1054, 1055] | 9 | 2162 |
| quiet-0 | win2 | visible | True | 19 | [314, 315, 315, 526, 632, 632] | 13 | 2270 |
| quiet-0 | inactive | visible | True | 20 | [210, 211, 420, 422, 528, 528] | 12 | 2166 |
| after-rounds | win2 | visible | True | 23 | [322, 635, 740, 842, 843, 951] | 18 | 2406 |
| after-rounds | inactive | visible | True | 22 | [420, 627, 628, 737, 737, 845] | 16 | 2191 |
| after-rounds | active | visible | True | 23 | [315, 420, 522, 522, 631, 631] | 17 | 2189 |
| frame-round-1 | win2 | visible | True | 26 | [108, 227, 331, 332, 437, 437] | 17 | 2047 |
| frame-round-1 | active | visible | True | 27 | [108, 108, 227, 331, 331, 436] | 16 | 2047 |
| frame-round-1 | inactive | visible | True | 27 | [108, 227, 331, 331, 436, 436] | 17 | 2046 |
| frame-round-6 | win2 | visible | True | 29 | [107, 108, 213, 213, 323, 323] | 15 | 2064 |
| frame-round-6 | inactive | visible | True | 28 | [107, 107, 213, 213, 323, 323] | 16 | 2064 |
| frame-round-6 | active | visible | True | 29 | [107, 107, 213, 213, 323, 323] | 16 | 2064 |
visibility log win2: [[31, 'visible']] lifecycle []
visibility log inactive: [[15, 'visible']] lifecycle []
visibility log active: [[198, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:34:22.622Z active dom-query 335 ms ok=True round 1 gap 0 
2026-11-29T16:34:23.463Z active click-move 531 ms ok=True round 1 gap 0 
2026-11-29T16:34:23.979Z inactive evaluate 516 ms ok=True round 1 gap 0 
2026-11-29T16:34:24.844Z inactive click-move 417 ms ok=True round 1 gap 0 
2026-11-29T16:34:25.478Z win2 evaluate 633 ms ok=True round 1 gap 0 
2026-11-29T16:34:28.306Z win2 click-move 330 ms ok=True round 2 gap 50 
2026-11-29T16:34:29.271Z active locator-attr 307 ms ok=True round 3 gap 250 
2026-11-29T16:34:29.706Z active click-move 435 ms ok=True round 3 gap 250 
2026-11-29T16:34:30.386Z inactive click-move 274 ms ok=True round 3 gap 250 
2026-11-29T16:34:31.840Z win2 click-move 835 ms ok=True round 3 gap 250 
2026-11-29T16:34:35.302Z active click-move 2046 ms ok=True round 4 gap 1000 
2026-11-29T16:34:40.711Z inactive evaluate 5409 ms ok=True round 4 gap 1000 
2026-11-29T16:34:41.241Z inactive dom-query 530 ms ok=True round 4 gap 1000 
2026-11-29T16:34:41.629Z inactive locator-query 387 ms ok=True round 4 gap 1000 
2026-11-29T16:34:42.345Z inactive locator-attr 715 ms ok=True round 4 gap 1000 
2026-11-29T16:34:43.770Z inactive click-move 1425 ms ok=True round 4 gap 1000 
2026-11-29T16:34:44.604Z win2 evaluate 834 ms ok=True round 4 gap 1000 
2026-11-29T16:34:44.881Z win2 dom-query 276 ms ok=True round 4 gap 1000 
2026-11-29T16:34:47.861Z win2 click-move 2655 ms ok=True round 4 gap 1000 
2026-11-29T16:34:55.471Z active evaluate 4606 ms ok=True round 5 gap 3000 
2026-11-29T16:34:55.821Z active dom-query 350 ms ok=True round 5 gap 3000 
2026-11-29T16:34:56.741Z active locator-query 919 ms ok=True round 5 gap 3000 
2026-11-29T16:34:57.095Z active locator-attr 353 ms ok=True round 5 gap 3000 
2026-11-29T16:34:58.051Z active click-move 956 ms ok=True round 5 gap 3000 
2026-11-29T16:34:59.206Z inactive evaluate 1155 ms ok=True round 5 gap 3000 
2026-11-29T16:34:59.661Z inactive dom-query 455 ms ok=True round 5 gap 3000 
2026-11-29T16:35:00.148Z inactive locator-attr 391 ms ok=True round 5 gap 3000 
2026-11-29T16:35:00.790Z inactive click-move 641 ms ok=True round 5 gap 3000 
2026-11-29T16:35:01.438Z win2 dom-query 421 ms ok=True round 5 gap 3000 
2026-11-29T16:35:01.969Z win2 locator-attr 309 ms ok=True round 5 gap 3000 
2026-11-29T16:35:02.924Z win2 click-move 955 ms ok=True round 5 gap 3000 
2026-11-29T16:35:03.448Z active evaluate 524 ms ok=True round 6 gap 0 
2026-11-29T16:35:04.205Z active click-move 422 ms ok=True round 6 gap 0 
2026-11-29T16:35:10.595Z inactive dom-query 6200 ms ok=True round 6 gap 0 
2026-11-29T16:35:12.483Z inactive locator-query 1887 ms ok=True round 6 gap 0 
2026-11-29T16:35:13.932Z inactive locator-attr 1448 ms ok=True round 6 gap 0 
2026-11-29T16:35:16.684Z inactive click-move 2753 ms ok=True round 6 gap 0 
2026-11-29T16:35:17.002Z win2 evaluate 318 ms ok=True round 6 gap 0 
2026-11-29T16:35:17.881Z win2 dom-query 879 ms ok=True round 6 gap 0 
2026-11-29T16:35:18.198Z win2 locator-query 316 ms ok=True round 6 gap 0 
2026-11-29T16:35:18.743Z win2 click-move 335 ms ok=True round 6 gap 0 
2026-11-29T16:35:20.016Z active click-move 533 ms ok=True round 7 gap 50 
2026-11-29T16:35:20.746Z inactive locator-query 297 ms ok=True round 7 gap 50 
2026-11-29T16:35:21.264Z inactive click-move 414 ms ok=True round 7 gap 50 
2026-11-29T16:35:23.364Z active click-move 544 ms ok=True round 8 gap 250 
2026-11-29T16:35:24.439Z inactive click-move 440 ms ok=True round 8 gap 250 
2026-11-29T16:35:25.076Z win2 locator-attr 305 ms ok=True round 8 gap 250 
2026-11-29T16:35:25.391Z win2 click-move 315 ms ok=True round 8 gap 250 
2026-11-29T16:35:27.094Z active click-move 307 ms ok=True round 9 gap 1000 
2026-11-29T16:35:36.009Z active locator-attr 290 ms ok=True round 12 gap 50 
2026-11-29T16:35:46.222Z active dom-query 313 ms ok=True round 15 gap 3000 
2026-11-29T16:35:49.351Z inactive click-move 269 ms ok=True round 16 gap 0 
2026-11-29T16:35:50.102Z win2 click-move 326 ms ok=True round 16 gap 0 
2026-11-29T16:35:52.235Z win2 click-move 315 ms ok=True round 17 gap 50 
2026-11-29T16:35:52.767Z active evaluate 279 ms ok=True round 18 gap 250 
2026-11-29T16:35:54.150Z inactive click-move 442 ms ok=True round 18 gap 250 
2026-11-29T16:35:57.309Z active click-move 743 ms ok=True round 19 gap 1000 
2026-11-29T16:35:57.741Z inactive evaluate 431 ms ok=True round 19 gap 1000 
2026-11-29T16:35:58.241Z inactive locator-query 413 ms ok=True round 19 gap 1000 
2026-11-29T16:35:58.647Z inactive locator-attr 406 ms ok=True round 19 gap 1000 
2026-11-29T16:35:58.947Z inactive click-move 299 ms ok=True round 19 gap 1000 
2026-11-29T16:35:59.782Z win2 click-move 315 ms ok=True round 19 gap 1000 
2026-11-29T16:36:03.888Z active click-move 605 ms ok=True round 20 gap 3000 
2026-11-29T16:36:04.865Z inactive locator-query 522 ms ok=True round 20 gap 3000 
2026-11-29T16:36:05.395Z inactive click-move 426 ms ok=True round 20 gap 3000 
2026-11-29T16:36:05.715Z win2 evaluate 320 ms ok=True round 20 gap 3000 
2026-11-29T16:36:06.654Z active evaluate 262 ms ok=True round 21 gap 0 
2026-11-29T16:36:07.200Z active locator-query 339 ms ok=True round 21 gap 0 
2026-11-29T16:36:07.604Z active locator-attr 403 ms ok=True round 21 gap 0 
2026-11-29T16:36:08.552Z inactive click-move 306 ms ok=True round 21 gap 0 
2026-11-29T16:36:15.163Z active click-move 319 ms ok=True round 24 gap 1000 
2026-11-29T16:36:19.993Z active evaluate 515 ms ok=True round 25 gap 3000 
2026-11-29T16:36:20.310Z active dom-query 316 ms ok=True round 25 gap 3000 
2026-11-29T16:36:20.699Z active locator-query 388 ms ok=True round 25 gap 3000 
2026-11-29T16:36:21.304Z active click-move 402 ms ok=True round 25 gap 3000 
2026-11-29T16:36:22.156Z inactive click-move 312 ms ok=True round 25 gap 3000 
2026-11-29T16:36:26.772Z win2 click-move 334 ms ok=True round 27 gap 50 
2026-11-29T16:36:27.959Z active click-move 332 ms ok=True round 28 gap 250 
2026-11-29T16:36:35.821Z active locator-query 441 ms ok=True round 30 gap 3000 
2026-11-29T16:36:37.493Z win2 click-move 316 ms ok=True round 30 gap 3000 
2026-11-29T16:36:39.252Z win2 evaluate 320 ms ok=True round 31 gap 0 
2026-11-29T16:36:40.111Z win2 click-move 299 ms ok=True round 31 gap 0 
2026-11-29T16:36:40.986Z active click-move 323 ms ok=True round 32 gap 50 
2026-11-29T16:36:52.220Z inactive click-move 330 ms ok=True round 35 gap 3000 
2026-11-29T16:36:53.016Z win2 click-move 392 ms ok=True round 35 gap 3000 
2026-11-29T16:36:55.261Z win2 click-move 424 ms ok=True round 36 gap 0 
2026-11-29T16:36:56.664Z inactive click-move 338 ms ok=True round 37 gap 50 
2026-11-29T16:36:58.934Z inactive click-move 295 ms ok=True round 38 gap 250 
2026-11-29T16:37:12.051Z active evaluate 269 ms ok=True round 43 gap 250 
2026-11-29T16:37:13.222Z inactive click-move 319 ms ok=True round 43 gap 250 
2026-11-29T16:37:21.012Z inactive evaluate 414 ms ok=True round 45 gap 3000 
2026-11-29T16:37:23.970Z inactive click-move 667 ms ok=True round 46 gap 0 
2026-11-29T16:37:28.605Z win2 click-move 311 ms ok=True round 48 gap 250 
2026-11-29T16:37:31.292Z inactive click-move 437 ms ok=True round 49 gap 1000 
2026-11-29T16:37:35.334Z active dom-query 345 ms ok=True round 50 gap 3000 
2026-11-29T16:37:36.044Z active click-move 416 ms ok=True round 50 gap 3000 
2026-11-29T16:37:40.044Z active click-move 269 ms ok=True round 52 gap 50 
2026-11-29T16:37:53.756Z win2 locator-attr 292 ms ok=True round 56 gap 0 
2026-11-29T16:37:55.039Z active click-move 631 ms ok=True round 57 gap 50 
2026-11-29T16:37:55.891Z inactive click-move 310 ms ok=True round 57 gap 50 
2026-11-29T16:37:57.173Z active dom-query 312 ms ok=True round 58 gap 250 
2026-11-29T16:37:59.002Z win2 click-move 331 ms ok=True round 58 gap 250 
2026-11-29T16:38:01.180Z active evaluate 1174 ms ok=True round 59 gap 1000 
2026-11-29T16:38:01.908Z active click-move 415 ms ok=True round 59 gap 1000 
2026-11-29T16:38:02.220Z inactive evaluate 311 ms ok=True round 59 gap 1000 
2026-11-29T16:38:04.898Z win2 locator-attr 1620 ms ok=True round 59 gap 1000 
2026-11-29T16:38:09.177Z active click-move 538 ms ok=True round 60 gap 3000 
2026-11-29T16:38:09.920Z inactive click-move 257 ms ok=True round 60 gap 3000 
2026-11-29T16:38:14.485Z active frames-2 639 ms ok=True round 1 gap 0 
2026-11-29T16:38:14.814Z active wheel 328 ms ok=True round 1 gap 0 
2026-11-29T16:38:15.901Z active screenshot 1086 ms ok=True round 1 gap 0 
2026-11-29T16:38:16.245Z inactive frames-2 343 ms ok=True round 1 gap 0 
2026-11-29T16:38:16.678Z inactive wheel 433 ms ok=True round 1 gap 0 
2026-11-29T16:38:17.130Z inactive screenshot 451 ms ok=True round 1 gap 0 
2026-11-29T16:38:17.435Z win2 frames-2 305 ms ok=True round 1 gap 0 
2026-11-29T16:38:18.071Z win2 wheel 635 ms ok=True round 1 gap 0 
2026-11-29T16:38:18.412Z win2 screenshot 340 ms ok=True round 1 gap 0 
2026-11-29T16:38:21.190Z active wheel 434 ms ok=True round 2 gap 0 
2026-11-29T16:38:21.745Z active screenshot 555 ms ok=True round 2 gap 0 
2026-11-29T16:38:22.138Z inactive frames-2 392 ms ok=True round 2 gap 0 
2026-11-29T16:38:22.465Z inactive wheel 327 ms ok=True round 2 gap 0 
2026-11-29T16:38:22.841Z inactive screenshot 376 ms ok=True round 2 gap 0 
2026-11-29T16:38:23.146Z win2 frames-2 305 ms ok=True round 2 gap 0 
2026-11-29T16:38:23.572Z win2 wheel 425 ms ok=True round 2 gap 0 
2026-11-29T16:38:24.034Z win2 screenshot 462 ms ok=True round 2 gap 0 
2026-11-29T16:38:24.431Z active frames-2 396 ms ok=True round 3 gap 0 
2026-11-29T16:38:24.950Z active wheel 519 ms ok=True round 3 gap 0 
2026-11-29T16:38:25.573Z inactive frames-2 375 ms ok=True round 3 gap 0 
2026-11-29T16:38:25.895Z inactive wheel 322 ms ok=True round 3 gap 0 
2026-11-29T16:38:26.230Z inactive screenshot 335 ms ok=True round 3 gap 0 
2026-11-29T16:38:27.061Z win2 wheel 645 ms ok=True round 3 gap 0 
2026-11-29T16:38:27.366Z win2 screenshot 305 ms ok=True round 3 gap 0 
2026-11-29T16:38:27.814Z active frames-2 447 ms ok=True round 4 gap 0 
2026-11-29T16:38:28.227Z active wheel 413 ms ok=True round 4 gap 0 
2026-11-29T16:38:28.496Z active screenshot 269 ms ok=True round 4 gap 0 
2026-11-29T16:38:28.967Z inactive wheel 315 ms ok=True round 4 gap 0 
2026-11-29T16:38:29.724Z win2 wheel 331 ms ok=True round 4 gap 0 
2026-11-29T16:38:30.012Z win2 screenshot 288 ms ok=True round 4 gap 0 
2026-11-29T16:38:30.768Z active screenshot 306 ms ok=True round 5 gap 0 
2026-11-29T16:38:31.401Z inactive screenshot 277 ms ok=True round 5 gap 0 
2026-11-29T16:38:31.874Z win2 wheel 324 ms ok=True round 5 gap 0 
2026-11-29T16:38:32.294Z win2 screenshot 419 ms ok=True round 5 gap 0 
2026-11-29T16:38:32.632Z active frames-2 338 ms ok=True round 6 gap 0 
2026-11-29T16:38:33.068Z active wheel 436 ms ok=True round 6 gap 0 
2026-11-29T16:38:33.592Z inactive frames-2 283 ms ok=True round 6 gap 0 
2026-11-29T16:38:34.144Z inactive screenshot 326 ms ok=True round 6 gap 0 
2026-11-29T16:38:34.665Z win2 frames-2 520 ms ok=True round 6 gap 0 
