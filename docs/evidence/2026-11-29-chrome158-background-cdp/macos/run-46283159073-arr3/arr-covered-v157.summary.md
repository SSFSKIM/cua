# arr-covered-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 118.1 | 207.0 | 293.9 | 477.3 | 3 | 0 |
| active | dom-query | 60 | 0 | 116.6 | 145.1 | 214.5 | 221.4 | 0 | 0 |
| active | locator-query | 60 | 0 | 137.7 | 249.7 | 417.5 | 522.9 | 6 | 0 |
| active | locator-attr | 60 | 0 | 121.7 | 214.4 | 335.3 | 387.7 | 3 | 0 |
| active | click-move | 60 | 0 | 246.2 | 410.1 | 646.8 | 825.0 | 28 | 0 |
| active | frames-2 | 6 | 0 | 238.7 | 324.5 | 367.4 | 367.4 | 3 | 0 |
| active | wheel | 6 | 0 | 319.7 | 324.4 | 432.3 | 432.3 | 5 | 0 |
| active | screenshot | 6 | 0 | 287.8 | 422.8 | 523.6 | 523.6 | 6 | 0 |
| inactive | evaluate | 60 | 0 | 107.8 | 211.1 | 312.4 | 3366.1 | 3 | 1 |
| inactive | dom-query | 60 | 0 | 122.2 | 222.8 | 435.2 | 477.3 | 2 | 0 |
| inactive | locator-query | 60 | 0 | 124.5 | 218.5 | 320.3 | 345.4 | 3 | 0 |
| inactive | locator-attr | 60 | 0 | 120.8 | 234.5 | 308.0 | 326.0 | 4 | 0 |
| inactive | click-move | 60 | 0 | 233.8 | 334.3 | 417.4 | 481.2 | 20 | 0 |
| inactive | frames-2 | 6 | 0 | 328.1 | 454.0 | 457.9 | 457.9 | 4 | 0 |
| inactive | wheel | 6 | 0 | 310.4 | 342.9 | 428.0 | 428.0 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 272.0 | 296.9 | 408.1 | 408.1 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 105.0 | 213.6 | 237.2 | 250.2 | 1 | 0 |
| win2 | dom-query | 60 | 0 | 121.4 | 230.5 | 332.1 | 445.2 | 4 | 0 |
| win2 | locator-query | 60 | 0 | 127.7 | 234.9 | 245.2 | 253.2 | 1 | 0 |
| win2 | locator-attr | 60 | 0 | 116.9 | 218.2 | 492.2 | 1294.4 | 3 | 1 |
| win2 | click-move | 60 | 0 | 229.5 | 402.9 | 549.4 | 614.8 | 21 | 0 |
| win2 | frames-2 | 6 | 0 | 249.9 | 376.9 | 390.4 | 390.4 | 3 | 0 |
| win2 | wheel | 6 | 0 | 316.4 | 423.1 | 430.9 | 430.9 | 4 | 0 |
| win2 | screenshot | 6 | 0 | 293.9 | 342.5 | 393.1 | 393.1 | 5 | 0 |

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
| quiet-0 | inactive | visible | True | 33 | [109, 216, 217, 320, 320, 423] | 18 | 2035 |
| quiet-0 | active | visible | True | 32 | [109, 217, 217, 320, 321, 423] | 18 | 2036 |
| quiet-0 | win2 | visible | True | 33 | [216, 217, 320, 320, 422, 423] | 18 | 2140 |
| after-rounds | win2 | visible | True | 32 | [102, 103, 215, 215, 318, 318] | 19 | 2034 |
| after-rounds | active | visible | True | 34 | [103, 103, 215, 215, 318, 318] | 19 | 2140 |
| after-rounds | inactive | visible | True | 34 | [102, 103, 215, 215, 318, 318] | 18 | 3795 |
| frame-round-1 | active | visible | True | 35 | [1, 134, 134, 241, 241, 348] | 19 | 2105 |
| frame-round-1 | win2 | visible | True | 35 | [2, 134, 134, 241, 241, 348] | 19 | 2105 |
| frame-round-1 | inactive | visible | True | 35 | [1, 134, 134, 241, 241, 347] | 19 | 2105 |
| frame-round-6 | active | visible | True | 33 | [103, 104, 237, 343, 343, 453] | 18 | 2071 |
| frame-round-6 | win2 | visible | True | 33 | [103, 103, 237, 342, 343, 453] | 18 | 2071 |
| frame-round-6 | inactive | visible | True | 33 | [103, 103, 237, 343, 343, 453] | 18 | 2071 |
visibility log win2: [[15, 'visible']] lifecycle []
visibility log active: [[125, 'visible']] lifecycle []
visibility log inactive: [[8, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:30:10.746Z active locator-query 255 ms ok=True round 1 gap 0 
2026-11-29T16:30:11.151Z active click-move 289 ms ok=True round 1 gap 0 
2026-11-29T16:30:11.915Z inactive locator-attr 262 ms ok=True round 1 gap 0 
2026-11-29T16:30:12.200Z inactive click-move 285 ms ok=True round 1 gap 0 
2026-11-29T16:30:16.621Z active click-move 326 ms ok=True round 3 gap 250 
2026-11-29T16:30:16.934Z inactive evaluate 312 ms ok=True round 3 gap 250 
2026-11-29T16:30:21.567Z win2 click-move 338 ms ok=True round 4 gap 1000 
2026-11-29T16:30:24.864Z active evaluate 294 ms ok=True round 5 gap 3000 
2026-11-29T16:30:26.083Z active click-move 825 ms ok=True round 5 gap 3000 
2026-11-29T16:30:27.038Z inactive click-move 334 ms ok=True round 5 gap 3000 
2026-11-29T16:30:27.289Z win2 evaluate 250 ms ok=True round 5 gap 3000 
2026-11-29T16:30:27.995Z win2 click-move 267 ms ok=True round 5 gap 3000 
2026-11-29T16:30:30.623Z active locator-attr 311 ms ok=True round 7 gap 50 
2026-11-29T16:30:30.947Z active click-move 324 ms ok=True round 7 gap 50 
2026-11-29T16:30:31.516Z inactive dom-query 477 ms ok=True round 7 gap 50 
2026-11-29T16:30:31.862Z inactive locator-query 345 ms ok=True round 7 gap 50 
2026-11-29T16:30:32.437Z inactive click-move 342 ms ok=True round 7 gap 50 
2026-11-29T16:30:34.273Z win2 locator-attr 1294 ms ok=True round 7 gap 50 
2026-11-29T16:30:34.888Z win2 click-move 615 ms ok=True round 7 gap 50 
2026-11-29T16:30:36.074Z active locator-attr 388 ms ok=True round 8 gap 250 
2026-11-29T16:30:36.721Z active click-move 647 ms ok=True round 8 gap 250 
2026-11-29T16:30:37.403Z inactive click-move 257 ms ok=True round 8 gap 250 
2026-11-29T16:30:37.814Z win2 dom-query 310 ms ok=True round 8 gap 250 
2026-11-29T16:30:39.742Z active evaluate 265 ms ok=True round 9 gap 1000 
2026-11-29T16:30:40.143Z active locator-query 295 ms ok=True round 9 gap 1000 
2026-11-29T16:30:40.479Z active locator-attr 335 ms ok=True round 9 gap 1000 
2026-11-29T16:30:40.903Z active click-move 424 ms ok=True round 9 gap 1000 
2026-11-29T16:30:46.100Z active click-move 430 ms ok=True round 10 gap 3000 
2026-11-29T16:30:46.757Z inactive locator-attr 326 ms ok=True round 10 gap 3000 
2026-11-29T16:30:47.384Z win2 dom-query 332 ms ok=True round 10 gap 3000 
2026-11-29T16:30:48.642Z active locator-query 523 ms ok=True round 11 gap 0 
2026-11-29T16:30:49.243Z active click-move 513 ms ok=True round 11 gap 0 
2026-11-29T16:30:50.172Z inactive click-move 481 ms ok=True round 11 gap 0 
2026-11-29T16:30:50.987Z win2 locator-attr 492 ms ok=True round 11 gap 0 
2026-11-29T16:30:51.502Z win2 click-move 515 ms ok=True round 11 gap 0 
2026-11-29T16:30:52.030Z active evaluate 477 ms ok=True round 12 gap 50 
2026-11-29T16:30:52.553Z active locator-query 418 ms ok=True round 12 gap 50 
2026-11-29T16:30:54.666Z win2 click-move 549 ms ok=True round 12 gap 50 
2026-11-29T16:30:56.066Z inactive evaluate 305 ms ok=True round 13 gap 250 
2026-11-29T16:30:57.390Z win2 dom-query 445 ms ok=True round 13 gap 250 
2026-11-29T16:30:57.644Z win2 locator-query 253 ms ok=True round 13 gap 250 
2026-11-29T16:30:58.282Z win2 click-move 427 ms ok=True round 13 gap 250 
2026-11-29T16:30:59.881Z active locator-query 305 ms ok=True round 14 gap 1000 
2026-11-29T16:31:03.662Z inactive evaluate 3366 ms ok=True round 14 gap 1000 
2026-11-29T16:31:04.097Z inactive dom-query 435 ms ok=True round 14 gap 1000 
2026-11-29T16:31:04.393Z inactive locator-query 296 ms ok=True round 14 gap 1000 
2026-11-29T16:31:05.017Z inactive click-move 417 ms ok=True round 14 gap 1000 
2026-11-29T16:31:09.567Z active click-move 341 ms ok=True round 15 gap 3000 
2026-11-29T16:31:11.842Z active click-move 336 ms ok=True round 16 gap 0 
2026-11-29T16:31:13.471Z win2 click-move 341 ms ok=True round 16 gap 0 
2026-11-29T16:31:15.200Z inactive click-move 350 ms ok=True round 17 gap 50 
2026-11-29T16:31:15.576Z win2 dom-query 267 ms ok=True round 17 gap 50 
2026-11-29T16:31:16.292Z win2 click-move 403 ms ok=True round 17 gap 50 
2026-11-29T16:31:26.404Z inactive locator-attr 308 ms ok=True round 20 gap 3000 
2026-11-29T16:31:31.844Z win2 click-move 330 ms ok=True round 22 gap 50 
2026-11-29T16:31:32.936Z active click-move 351 ms ok=True round 23 gap 250 
2026-11-29T16:31:33.711Z inactive click-move 310 ms ok=True round 23 gap 250 
2026-11-29T16:31:34.467Z win2 click-move 290 ms ok=True round 23 gap 250 
2026-11-29T16:31:37.257Z inactive click-move 320 ms ok=True round 24 gap 1000 
2026-11-29T16:31:41.771Z active click-move 346 ms ok=True round 25 gap 3000 
2026-11-29T16:31:42.483Z inactive click-move 278 ms ok=True round 25 gap 3000 
2026-11-29T16:31:44.046Z active click-move 446 ms ok=True round 26 gap 0 
2026-11-29T16:31:45.122Z inactive click-move 323 ms ok=True round 26 gap 0 
2026-11-29T16:31:48.105Z win2 click-move 340 ms ok=True round 27 gap 50 
2026-11-29T16:31:54.093Z win2 click-move 336 ms ok=True round 29 gap 1000 
2026-11-29T16:31:57.820Z active click-move 322 ms ok=True round 30 gap 3000 
2026-11-29T16:31:59.865Z active locator-query 299 ms ok=True round 31 gap 0 
2026-11-29T16:32:04.697Z active click-move 329 ms ok=True round 33 gap 250 
2026-11-29T16:32:06.238Z win2 click-move 355 ms ok=True round 33 gap 250 
2026-11-29T16:32:08.953Z inactive click-move 329 ms ok=True round 34 gap 1000 
2026-11-29T16:32:13.609Z active click-move 340 ms ok=True round 35 gap 3000 
2026-11-29T16:32:15.562Z active click-move 308 ms ok=True round 36 gap 0 
2026-11-29T16:32:17.971Z active click-move 250 ms ok=True round 37 gap 50 
2026-11-29T16:32:19.529Z win2 click-move 449 ms ok=True round 37 gap 50 
2026-11-29T16:32:20.643Z active click-move 315 ms ok=True round 38 gap 250 
2026-11-29T16:32:22.252Z win2 click-move 298 ms ok=True round 38 gap 250 
2026-11-29T16:32:24.647Z inactive click-move 334 ms ok=True round 39 gap 1000 
2026-11-29T16:32:31.099Z win2 click-move 425 ms ok=True round 40 gap 3000 
2026-11-29T16:32:31.958Z active click-move 410 ms ok=True round 41 gap 0 
2026-11-29T16:32:32.824Z inactive click-move 399 ms ok=True round 41 gap 0 
2026-11-29T16:32:34.440Z active click-move 362 ms ok=True round 42 gap 50 
2026-11-29T16:32:35.270Z inactive click-move 334 ms ok=True round 42 gap 50 
2026-11-29T16:32:39.959Z active click-move 355 ms ok=True round 44 gap 1000 
2026-11-29T16:32:41.618Z win2 click-move 304 ms ok=True round 44 gap 1000 
2026-11-29T16:32:49.736Z active click-move 325 ms ok=True round 47 gap 50 
2026-11-29T16:32:51.186Z win2 click-move 325 ms ok=True round 47 gap 50 
2026-11-29T16:32:52.272Z active click-move 335 ms ok=True round 48 gap 250 
2026-11-29T16:32:53.086Z inactive click-move 259 ms ok=True round 48 gap 250 
2026-11-29T16:32:56.962Z win2 locator-attr 250 ms ok=True round 49 gap 1000 
2026-11-29T16:33:01.742Z inactive click-move 326 ms ok=True round 50 gap 3000 
2026-11-29T16:33:04.686Z win2 click-move 334 ms ok=True round 51 gap 0 
2026-11-29T16:33:06.365Z inactive click-move 339 ms ok=True round 52 gap 50 
2026-11-29T16:33:08.207Z active click-move 405 ms ok=True round 53 gap 250 
2026-11-29T16:33:09.755Z win2 click-move 326 ms ok=True round 53 gap 250 
2026-11-29T16:33:16.628Z active click-move 357 ms ok=True round 55 gap 3000 
2026-11-29T16:33:17.248Z inactive locator-attr 251 ms ok=True round 55 gap 3000 
2026-11-29T16:33:18.276Z win2 click-move 340 ms ok=True round 55 gap 3000 
2026-11-29T16:33:19.131Z active click-move 334 ms ok=True round 56 gap 0 
2026-11-29T16:33:20.092Z inactive click-move 332 ms ok=True round 56 gap 0 
2026-11-29T16:33:23.863Z active click-move 328 ms ok=True round 58 gap 250 
2026-11-29T16:33:24.406Z inactive locator-query 320 ms ok=True round 58 gap 250 
2026-11-29T16:33:24.775Z inactive click-move 257 ms ok=True round 58 gap 250 
2026-11-29T16:33:38.731Z active frames-2 318 ms ok=True round 1 gap 0 
2026-11-29T16:33:39.056Z active wheel 324 ms ok=True round 1 gap 0 
2026-11-29T16:33:39.580Z active screenshot 524 ms ok=True round 1 gap 0 
2026-11-29T16:33:39.909Z inactive frames-2 328 ms ok=True round 1 gap 0 
2026-11-29T16:33:40.219Z inactive wheel 310 ms ok=True round 1 gap 0 
2026-11-29T16:33:40.506Z inactive screenshot 287 ms ok=True round 1 gap 0 
2026-11-29T16:33:41.187Z win2 wheel 431 ms ok=True round 1 gap 0 
2026-11-29T16:33:41.530Z win2 screenshot 343 ms ok=True round 1 gap 0 
2026-11-29T16:33:44.280Z active wheel 320 ms ok=True round 2 gap 0 
2026-11-29T16:33:44.533Z active screenshot 253 ms ok=True round 2 gap 0 
2026-11-29T16:33:45.140Z inactive wheel 428 ms ok=True round 2 gap 0 
2026-11-29T16:33:45.412Z inactive screenshot 272 ms ok=True round 2 gap 0 
2026-11-29T16:33:46.629Z active wheel 432 ms ok=True round 3 gap 0 
2026-11-29T16:33:46.917Z active screenshot 288 ms ok=True round 3 gap 0 
2026-11-29T16:33:47.542Z inactive screenshot 297 ms ok=True round 3 gap 0 
2026-11-29T16:33:48.028Z win2 wheel 316 ms ok=True round 3 gap 0 
2026-11-29T16:33:48.352Z win2 screenshot 324 ms ok=True round 3 gap 0 
2026-11-29T16:33:48.677Z active frames-2 324 ms ok=True round 4 gap 0 
2026-11-29T16:33:48.996Z active wheel 320 ms ok=True round 4 gap 0 
2026-11-29T16:33:49.358Z active screenshot 361 ms ok=True round 4 gap 0 
2026-11-29T16:33:49.762Z inactive frames-2 404 ms ok=True round 4 gap 0 
2026-11-29T16:33:50.066Z inactive wheel 304 ms ok=True round 4 gap 0 
2026-11-29T16:33:50.332Z inactive screenshot 266 ms ok=True round 4 gap 0 
2026-11-29T16:33:50.709Z win2 frames-2 377 ms ok=True round 4 gap 0 
2026-11-29T16:33:51.054Z win2 wheel 344 ms ok=True round 4 gap 0 
2026-11-29T16:33:51.447Z win2 screenshot 393 ms ok=True round 4 gap 0 
2026-11-29T16:33:52.329Z active screenshot 423 ms ok=True round 5 gap 0 
2026-11-29T16:33:52.784Z inactive frames-2 454 ms ok=True round 5 gap 0 
2026-11-29T16:33:53.127Z inactive wheel 343 ms ok=True round 5 gap 0 
2026-11-29T16:33:53.648Z win2 frames-2 283 ms ok=True round 5 gap 0 
2026-11-29T16:33:54.071Z win2 wheel 423 ms ok=True round 5 gap 0 
2026-11-29T16:33:54.348Z win2 screenshot 277 ms ok=True round 5 gap 0 
2026-11-29T16:33:54.716Z active frames-2 367 ms ok=True round 6 gap 0 
2026-11-29T16:33:55.022Z active wheel 306 ms ok=True round 6 gap 0 
2026-11-29T16:33:55.272Z active screenshot 250 ms ok=True round 6 gap 0 
2026-11-29T16:33:55.730Z inactive frames-2 458 ms ok=True round 6 gap 0 
2026-11-29T16:33:56.065Z inactive wheel 334 ms ok=True round 6 gap 0 
2026-11-29T16:33:56.473Z inactive screenshot 408 ms ok=True round 6 gap 0 
2026-11-29T16:33:56.863Z win2 frames-2 390 ms ok=True round 6 gap 0 
2026-11-29T16:33:57.360Z win2 screenshot 294 ms ok=True round 6 gap 0 
