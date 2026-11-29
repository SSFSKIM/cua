# arr-covered-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 97.5 | 159.2 | 248.2 | 316.1 | 1 | 0 |
| active | dom-query | 60 | 0 | 121.8 | 218.2 | 240.8 | 241.7 | 0 | 0 |
| active | locator-query | 60 | 0 | 127.8 | 268.1 | 392.9 | 449.1 | 7 | 0 |
| active | locator-attr | 60 | 0 | 119.1 | 227.9 | 343.5 | 2406.6 | 2 | 1 |
| active | click-move | 60 | 0 | 238.7 | 384.7 | 561.1 | 1684.1 | 20 | 1 |
| active | frames-2 | 6 | 0 | 242.4 | 330.2 | 346.5 | 346.5 | 3 | 0 |
| active | wheel | 6 | 0 | 312.9 | 331.6 | 399.9 | 399.9 | 5 | 0 |
| active | screenshot | 6 | 0 | 270.0 | 282.7 | 517.7 | 517.7 | 4 | 0 |
| inactive | evaluate | 60 | 0 | 107.4 | 223.5 | 425.0 | 434.5 | 5 | 0 |
| inactive | dom-query | 60 | 0 | 108.8 | 156.6 | 235.3 | 428.0 | 1 | 0 |
| inactive | locator-query | 60 | 0 | 130.6 | 236.6 | 250.7 | 310.8 | 2 | 0 |
| inactive | locator-attr | 60 | 0 | 120.6 | 221.6 | 606.3 | 655.5 | 3 | 0 |
| inactive | click-move | 60 | 0 | 230.9 | 355.4 | 497.6 | 684.5 | 19 | 0 |
| inactive | frames-2 | 6 | 0 | 255.5 | 305.7 | 475.1 | 475.1 | 4 | 0 |
| inactive | wheel | 6 | 0 | 314.7 | 335.1 | 418.3 | 418.3 | 4 | 0 |
| inactive | screenshot | 6 | 0 | 283.5 | 290.2 | 350.5 | 350.5 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 106.9 | 211.9 | 560.2 | 1034.1 | 3 | 1 |
| win2 | dom-query | 60 | 0 | 121.7 | 231.1 | 311.8 | 420.6 | 2 | 0 |
| win2 | locator-query | 60 | 0 | 131.0 | 235.3 | 419.0 | 568.7 | 5 | 0 |
| win2 | locator-attr | 60 | 0 | 118.3 | 209.7 | 243.4 | 303.2 | 1 | 0 |
| win2 | click-move | 60 | 0 | 230.7 | 348.1 | 452.2 | 575.6 | 23 | 0 |
| win2 | frames-2 | 6 | 0 | 190.4 | 266.1 | 521.8 | 521.8 | 2 | 0 |
| win2 | wheel | 6 | 0 | 400.2 | 438.2 | 780.4 | 780.4 | 6 | 0 |
| win2 | screenshot | 6 | 0 | 272.9 | 320.8 | 330.3 | 330.3 | 4 | 0 |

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
| quiet-0 | win2 | visible | True | 26 | [105, 213, 214, 476, 579, 580] | 18 | 2054 |
| quiet-0 | inactive | visible | True | 27 | [106, 215, 215, 477, 581, 581] | 18 | 2056 |
| quiet-0 | active | visible | True | 27 | [106, 214, 214, 477, 580, 580] | 18 | 2055 |
| after-rounds | inactive | visible | True | 32 | [216, 216, 325, 325, 445, 445] | 19 | 2078 |
| after-rounds | active | visible | True | 34 | [108, 108, 217, 217, 325, 325] | 19 | 2078 |
| after-rounds | win2 | visible | True | 35 | [108, 108, 217, 217, 325, 325] | 19 | 2079 |
| frame-round-1 | win2 | visible | True | 33 | [109, 109, 217, 217, 329, 329] | 18 | 2065 |
| frame-round-1 | active | visible | True | 34 | [1, 109, 109, 217, 217, 329] | 18 | 2065 |
| frame-round-1 | inactive | visible | True | 34 | [108, 109, 109, 217, 217, 329] | 18 | 2065 |
| frame-round-6 | inactive | visible | True | 32 | [112, 112, 221, 221, 332, 332] | 19 | 2096 |
| frame-round-6 | win2 | visible | True | 32 | [112, 113, 221, 221, 332, 332] | 18 | 2096 |
| frame-round-6 | active | visible | True | 32 | [112, 112, 221, 221, 332, 332] | 19 | 2096 |
visibility log inactive: [[10, 'visible']] lifecycle []
visibility log active: [[98, 'visible']] lifecycle []
visibility log win2: [[18, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:34:19.219Z active click-move 336 ms ok=True round 1 gap 0 
2026-11-29T16:34:21.004Z win2 click-move 337 ms ok=True round 1 gap 0 
2026-11-29T16:34:22.579Z inactive click-move 327 ms ok=True round 2 gap 50 
2026-11-29T16:34:24.407Z inactive evaluate 266 ms ok=True round 3 gap 250 
2026-11-29T16:34:27.932Z inactive locator-attr 319 ms ok=True round 4 gap 1000 
2026-11-29T16:34:28.229Z inactive click-move 297 ms ok=True round 4 gap 1000 
2026-11-29T16:34:32.645Z active click-move 356 ms ok=True round 5 gap 3000 
2026-11-29T16:34:33.070Z inactive evaluate 425 ms ok=True round 5 gap 3000 
2026-11-29T16:34:35.380Z active click-move 561 ms ok=True round 6 gap 0 
2026-11-29T16:34:36.164Z inactive click-move 264 ms ok=True round 6 gap 0 
2026-11-29T16:34:36.724Z win2 evaluate 560 ms ok=True round 6 gap 0 
2026-11-29T16:34:37.389Z win2 locator-query 419 ms ok=True round 6 gap 0 
2026-11-29T16:34:38.654Z active click-move 337 ms ok=True round 7 gap 50 
2026-11-29T16:34:38.955Z inactive evaluate 301 ms ok=True round 7 gap 50 
2026-11-29T16:34:39.369Z inactive locator-query 311 ms ok=True round 7 gap 50 
2026-11-29T16:34:39.975Z inactive locator-attr 606 ms ok=True round 7 gap 50 
2026-11-29T16:34:40.660Z inactive click-move 685 ms ok=True round 7 gap 50 
2026-11-29T16:34:41.390Z win2 locator-query 327 ms ok=True round 7 gap 50 
2026-11-29T16:34:42.505Z active locator-query 449 ms ok=True round 8 gap 250 
2026-11-29T16:34:43.789Z inactive click-move 402 ms ok=True round 8 gap 250 
2026-11-29T16:34:44.501Z win2 locator-query 290 ms ok=True round 8 gap 250 
2026-11-29T16:34:45.019Z win2 click-move 398 ms ok=True round 8 gap 250 
2026-11-29T16:34:46.675Z active locator-attr 343 ms ok=True round 9 gap 1000 
2026-11-29T16:34:46.989Z active click-move 313 ms ok=True round 9 gap 1000 
2026-11-29T16:34:47.982Z inactive locator-attr 655 ms ok=True round 9 gap 1000 
2026-11-29T16:34:48.299Z inactive click-move 316 ms ok=True round 9 gap 1000 
2026-11-29T16:34:49.440Z win2 click-move 452 ms ok=True round 9 gap 1000 
2026-11-29T16:34:53.083Z active locator-query 320 ms ok=True round 10 gap 3000 
2026-11-29T16:34:53.621Z active click-move 444 ms ok=True round 10 gap 3000 
2026-11-29T16:34:54.692Z win2 dom-query 312 ms ok=True round 10 gap 3000 
2026-11-29T16:34:55.261Z win2 locator-query 569 ms ok=True round 10 gap 3000 
2026-11-29T16:34:55.965Z active evaluate 316 ms ok=True round 11 gap 0 
2026-11-29T16:34:56.453Z active locator-query 338 ms ok=True round 11 gap 0 
2026-11-29T16:34:58.701Z active locator-query 393 ms ok=True round 12 gap 50 
2026-11-29T16:34:59.493Z inactive evaluate 434 ms ok=True round 12 gap 50 
2026-11-29T16:34:59.921Z inactive dom-query 428 ms ok=True round 12 gap 50 
2026-11-29T16:35:00.548Z inactive click-move 353 ms ok=True round 12 gap 50 
2026-11-29T16:35:01.395Z win2 click-move 338 ms ok=True round 12 gap 50 
2026-11-29T16:35:07.783Z active locator-attr 2407 ms ok=True round 14 gap 1000 
2026-11-29T16:35:09.467Z active click-move 1684 ms ok=True round 14 gap 1000 
2026-11-29T16:35:09.781Z inactive evaluate 314 ms ok=True round 14 gap 1000 
2026-11-29T16:35:10.828Z win2 locator-query 316 ms ok=True round 14 gap 1000 
2026-11-29T16:35:11.378Z win2 click-move 337 ms ok=True round 14 gap 1000 
2026-11-29T16:35:15.228Z active click-move 437 ms ok=True round 15 gap 3000 
2026-11-29T16:35:16.104Z inactive click-move 332 ms ok=True round 15 gap 3000 
2026-11-29T16:35:16.898Z win2 click-move 332 ms ok=True round 15 gap 3000 
2026-11-29T16:35:21.863Z active locator-query 285 ms ok=True round 18 gap 250 
2026-11-29T16:35:25.280Z active click-move 351 ms ok=True round 19 gap 1000 
2026-11-29T16:35:26.095Z inactive click-move 343 ms ok=True round 19 gap 1000 
2026-11-29T16:35:26.867Z win2 locator-attr 303 ms ok=True round 19 gap 1000 
2026-11-29T16:35:33.636Z inactive click-move 317 ms ok=True round 21 gap 0 
2026-11-29T16:35:38.740Z inactive click-move 360 ms ok=True round 23 gap 250 
2026-11-29T16:35:39.531Z win2 click-move 319 ms ok=True round 23 gap 250 
2026-11-29T16:35:41.077Z active locator-query 270 ms ok=True round 24 gap 1000 
2026-11-29T16:35:48.405Z win2 click-move 266 ms ok=True round 25 gap 3000 
2026-11-29T16:35:50.134Z inactive click-move 355 ms ok=True round 26 gap 0 
2026-11-29T16:35:50.447Z win2 evaluate 313 ms ok=True round 26 gap 0 
2026-11-29T16:35:51.173Z win2 click-move 256 ms ok=True round 26 gap 0 
2026-11-29T16:35:53.021Z inactive click-move 439 ms ok=True round 27 gap 50 
2026-11-29T16:35:58.094Z inactive locator-query 251 ms ok=True round 29 gap 1000 
2026-11-29T16:36:03.894Z inactive click-move 498 ms ok=True round 30 gap 3000 
2026-11-29T16:36:04.928Z win2 evaluate 1034 ms ok=True round 30 gap 3000 
2026-11-29T16:36:05.349Z win2 dom-query 421 ms ok=True round 30 gap 3000 
2026-11-29T16:36:08.292Z win2 click-move 445 ms ok=True round 31 gap 0 
2026-11-29T16:36:08.811Z active locator-query 268 ms ok=True round 32 gap 50 
2026-11-29T16:36:09.461Z active click-move 529 ms ok=True round 32 gap 50 
2026-11-29T16:36:10.418Z inactive click-move 442 ms ok=True round 32 gap 50 
2026-11-29T16:36:11.292Z win2 click-move 338 ms ok=True round 32 gap 50 
2026-11-29T16:36:12.432Z active click-move 332 ms ok=True round 33 gap 250 
2026-11-29T16:36:17.339Z win2 click-move 328 ms ok=True round 34 gap 1000 
2026-11-29T16:36:21.194Z active click-move 350 ms ok=True round 35 gap 3000 
2026-11-29T16:36:22.698Z win2 click-move 311 ms ok=True round 35 gap 3000 
2026-11-29T16:36:26.048Z active click-move 341 ms ok=True round 37 gap 50 
2026-11-29T16:36:31.441Z active click-move 341 ms ok=True round 39 gap 1000 
2026-11-29T16:36:32.399Z inactive click-move 349 ms ok=True round 39 gap 1000 
2026-11-29T16:36:33.444Z win2 click-move 326 ms ok=True round 39 gap 1000 
2026-11-29T16:36:38.634Z inactive click-move 337 ms ok=True round 40 gap 3000 
2026-11-29T16:36:39.410Z win2 click-move 291 ms ok=True round 40 gap 3000 
2026-11-29T16:36:40.207Z active click-move 332 ms ok=True round 41 gap 0 
2026-11-29T16:36:53.873Z inactive click-move 350 ms ok=True round 45 gap 3000 
2026-11-29T16:36:55.372Z active click-move 315 ms ok=True round 46 gap 0 
2026-11-29T16:36:57.910Z active click-move 350 ms ok=True round 47 gap 50 
2026-11-29T16:36:59.554Z win2 click-move 417 ms ok=True round 47 gap 50 
2026-11-29T16:37:01.992Z win2 click-move 348 ms ok=True round 48 gap 250 
2026-11-29T16:37:04.886Z win2 click-move 326 ms ok=True round 49 gap 1000 
2026-11-29T16:37:10.385Z win2 click-move 337 ms ok=True round 50 gap 3000 
2026-11-29T16:37:12.971Z win2 click-move 576 ms ok=True round 51 gap 0 
2026-11-29T16:37:16.440Z active click-move 449 ms ok=True round 53 gap 250 
2026-11-29T16:37:18.103Z win2 click-move 434 ms ok=True round 53 gap 250 
2026-11-29T16:37:20.696Z inactive click-move 278 ms ok=True round 54 gap 1000 
2026-11-29T16:37:21.699Z win2 click-move 331 ms ok=True round 54 gap 1000 
2026-11-29T16:37:29.645Z active click-move 313 ms ok=True round 57 gap 50 
2026-11-29T16:37:31.245Z win2 click-move 339 ms ok=True round 57 gap 50 
2026-11-29T16:37:35.591Z active click-move 385 ms ok=True round 59 gap 1000 
2026-11-29T16:37:45.031Z active wheel 400 ms ok=True round 1 gap 0 
2026-11-29T16:37:45.549Z active screenshot 518 ms ok=True round 1 gap 0 
2026-11-29T16:37:45.855Z inactive frames-2 306 ms ok=True round 1 gap 0 
2026-11-29T16:37:46.335Z inactive screenshot 284 ms ok=True round 1 gap 0 
2026-11-29T16:37:46.602Z win2 frames-2 266 ms ok=True round 1 gap 0 
2026-11-29T16:37:47.016Z win2 wheel 414 ms ok=True round 1 gap 0 
2026-11-29T16:37:47.311Z win2 screenshot 294 ms ok=True round 1 gap 0 
2026-11-29T16:37:49.920Z active wheel 312 ms ok=True round 2 gap 0 
2026-11-29T16:37:50.203Z active screenshot 283 ms ok=True round 2 gap 0 
2026-11-29T16:37:50.678Z inactive frames-2 475 ms ok=True round 2 gap 0 
2026-11-29T16:37:51.222Z inactive screenshot 351 ms ok=True round 2 gap 0 
2026-11-29T16:37:51.728Z win2 wheel 315 ms ok=True round 2 gap 0 
2026-11-29T16:37:52.049Z win2 screenshot 321 ms ok=True round 2 gap 0 
2026-11-29T16:37:52.379Z active frames-2 330 ms ok=True round 3 gap 0 
2026-11-29T16:37:52.692Z active wheel 313 ms ok=True round 3 gap 0 
2026-11-29T16:37:52.970Z active screenshot 278 ms ok=True round 3 gap 0 
2026-11-29T16:37:53.240Z inactive frames-2 270 ms ok=True round 3 gap 0 
2026-11-29T16:37:53.659Z inactive wheel 418 ms ok=True round 3 gap 0 
2026-11-29T16:37:53.936Z inactive screenshot 277 ms ok=True round 3 gap 0 
2026-11-29T16:37:54.882Z win2 wheel 780 ms ok=True round 3 gap 0 
2026-11-29T16:37:55.213Z win2 screenshot 330 ms ok=True round 3 gap 0 
2026-11-29T16:37:55.517Z active frames-2 304 ms ok=True round 4 gap 0 
2026-11-29T16:37:55.849Z active wheel 332 ms ok=True round 4 gap 0 
2026-11-29T16:37:56.119Z active screenshot 270 ms ok=True round 4 gap 0 
2026-11-29T16:37:56.375Z inactive frames-2 255 ms ok=True round 4 gap 0 
2026-11-29T16:37:56.710Z inactive wheel 335 ms ok=True round 4 gap 0 
2026-11-29T16:37:57.001Z inactive screenshot 290 ms ok=True round 4 gap 0 
2026-11-29T16:37:57.645Z win2 wheel 400 ms ok=True round 4 gap 0 
2026-11-29T16:37:58.402Z active wheel 326 ms ok=True round 5 gap 0 
2026-11-29T16:37:59.126Z inactive wheel 317 ms ok=True round 5 gap 0 
2026-11-29T16:37:59.416Z inactive screenshot 290 ms ok=True round 5 gap 0 
2026-11-29T16:38:00.008Z win2 wheel 438 ms ok=True round 5 gap 0 
2026-11-29T16:38:00.281Z win2 screenshot 273 ms ok=True round 5 gap 0 
2026-11-29T16:38:00.628Z active frames-2 346 ms ok=True round 6 gap 0 
2026-11-29T16:38:01.461Z inactive wheel 315 ms ok=True round 6 gap 0 
2026-11-29T16:38:02.205Z win2 frames-2 522 ms ok=True round 6 gap 0 
2026-11-29T16:38:02.526Z win2 wheel 321 ms ok=True round 6 gap 0 
