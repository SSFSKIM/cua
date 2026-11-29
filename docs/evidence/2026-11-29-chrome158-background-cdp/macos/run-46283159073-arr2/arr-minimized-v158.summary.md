# arr-minimized-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 28.2 | 47.2 | 52.6 | 60.2 | 0 | 0 |
| active | dom-query | 60 | 0 | 2.9 | 38.3 | 45.5 | 46.0 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.5 | 26.2 | 50.2 | 55.5 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.2 | 4.4 | 37.7 | 50.2 | 0 | 0 |
| active | click-move | 60 | 0 | 1.7 | 4.9 | 15.6 | 28.9 | 0 | 0 |
| active | frames-2 | 6 | 0 | 10.8 | 20.9 | 60.1 | 60.1 | 0 | 0 |
| active | wheel | 6 | 0 | 18.2 | 34.6 | 55.8 | 55.8 | 0 | 0 |
| active | screenshot | 6 | 0 | 55.4 | 134.2 | 237.3 | 237.3 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 106.1 | 291.7 | 527.9 | 590.2 | 8 | 0 |
| inactive | dom-query | 60 | 0 | 122.0 | 228.5 | 336.9 | 416.8 | 5 | 0 |
| inactive | locator-query | 60 | 0 | 126.3 | 321.5 | 595.5 | 760.4 | 7 | 0 |
| inactive | locator-attr | 60 | 0 | 119.7 | 224.5 | 327.9 | 334.5 | 3 | 0 |
| inactive | click-move | 60 | 0 | 240.1 | 449.5 | 637.4 | 699.1 | 27 | 0 |
| inactive | frames-2 | 6 | 0 | 203.1 | 433.4 | 446.3 | 446.3 | 2 | 0 |
| inactive | wheel | 6 | 0 | 420.8 | 425.4 | 439.5 | 439.5 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 327.6 | 443.8 | 533.6 | 533.6 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 110.0 | 272.7 | 606.4 | 852.6 | 8 | 0 |
| win2 | dom-query | 60 | 0 | 117.2 | 223.1 | 305.2 | 417.8 | 2 | 0 |
| win2 | locator-query | 60 | 0 | 126.1 | 240.5 | 968.9 | 9809.5 | 6 | 1 |
| win2 | locator-attr | 60 | 0 | 106.6 | 145.6 | 227.0 | 1348.9 | 1 | 1 |
| win2 | click-move | 60 | 0 | 238.9 | 519.8 | 1851.6 | 2515.8 | 27 | 4 |
| win2 | frames-2 | 6 | 0 | 312.3 | 380.3 | 497.1 | 497.1 | 4 | 0 |
| win2 | wheel | 6 | 0 | 323.4 | 333.0 | 429.7 | 429.7 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 389.5 | 545.0 | 555.5 | 555.5 | 5 | 0 |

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
| quiet-0 | active | visible | True | 122 | [2, 10, 27, 44, 61, 78] | 40 | 2011 |
| quiet-0 | win2 | visible | True | 2 | [1399, 3598] | 4 | 3727 |
| quiet-0 | inactive | visible | True | 10 | [523, 1148, 1361, 1466, 1574, 1574] | 8 | 2002 |
| after-rounds | active | visible | True | 122 | [1, 10, 26, 43, 60, 76] | 40 | 2010 |
| after-rounds | inactive | visible | True | 27 | [104, 104, 209, 209, 317, 317] | 15 | 2065 |
| after-rounds | win2 | visible | True | 30 | [103, 104, 208, 209, 316, 317] | 15 | 2065 |
| frame-round-1 | active | visible | True | 122 | [1, 4, 20, 37, 55, 70] | 40 | 2004 |
| frame-round-1 | inactive | visible | True | 28 | [208, 209, 423, 423, 528, 529] | 18 | 2024 |
| frame-round-1 | win2 | visible | True | 29 | [104, 105, 319, 425, 425, 532] | 17 | 2135 |
| frame-round-6 | active | visible | True | 121 | [0, 17, 33, 50, 67, 83] | 40 | 2009 |
| frame-round-6 | win2 | visible | True | 28 | [110, 214, 214, 321, 321, 432] | 17 | 2088 |
| frame-round-6 | inactive | visible | True | 30 | [110, 214, 214, 321, 321, 432] | 17 | 2088 |
visibility log active: [[195, 'visible']] lifecycle []
visibility log inactive: [[34, 'visible']] lifecycle []
visibility log win2: [[29, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:51:45.582Z inactive evaluate 399 ms ok=True round 1 gap 0 
2026-11-29T16:51:45.911Z inactive dom-query 329 ms ok=True round 1 gap 0 
2026-11-29T16:51:46.829Z inactive click-move 699 ms ok=True round 1 gap 0 
2026-11-29T16:51:47.682Z win2 evaluate 853 ms ok=True round 1 gap 0 
2026-11-29T16:51:48.859Z win2 locator-query 969 ms ok=True round 1 gap 0 
2026-11-29T16:51:50.294Z win2 click-move 1354 ms ok=True round 1 gap 0 
2026-11-29T16:51:50.929Z inactive evaluate 506 ms ok=True round 2 gap 50 
2026-11-29T16:51:51.783Z inactive locator-query 760 ms ok=True round 2 gap 50 
2026-11-29T16:51:52.509Z inactive click-move 637 ms ok=True round 2 gap 50 
2026-11-29T16:51:53.342Z win2 click-move 409 ms ok=True round 2 gap 50 
2026-11-29T16:51:54.198Z inactive locator-query 326 ms ok=True round 3 gap 250 
2026-11-29T16:51:54.607Z inactive click-move 309 ms ok=True round 3 gap 250 
2026-11-29T16:51:55.220Z win2 dom-query 418 ms ok=True round 3 gap 250 
2026-11-29T16:51:55.848Z win2 locator-query 627 ms ok=True round 3 gap 250 
2026-11-29T16:51:56.472Z win2 click-move 520 ms ok=True round 3 gap 250 
2026-11-29T16:51:58.042Z inactive evaluate 528 ms ok=True round 4 gap 1000 
2026-11-29T16:51:58.813Z inactive click-move 351 ms ok=True round 4 gap 1000 
2026-11-29T16:52:03.700Z inactive click-move 345 ms ok=True round 5 gap 3000 
2026-11-29T16:52:06.295Z win2 click-move 297 ms ok=True round 6 gap 0 
2026-11-29T16:52:07.139Z inactive click-move 315 ms ok=True round 7 gap 50 
2026-11-29T16:52:08.074Z win2 click-move 399 ms ok=True round 7 gap 50 
2026-11-29T16:52:08.938Z inactive evaluate 590 ms ok=True round 8 gap 250 
2026-11-29T16:52:09.566Z inactive locator-attr 309 ms ok=True round 8 gap 250 
2026-11-29T16:52:09.885Z inactive click-move 319 ms ok=True round 8 gap 250 
2026-11-29T16:52:19.921Z win2 locator-query 9809 ms ok=True round 8 gap 250 
2026-11-29T16:52:21.271Z win2 locator-attr 1349 ms ok=True round 8 gap 250 
2026-11-29T16:52:23.123Z win2 click-move 1852 ms ok=True round 8 gap 250 
2026-11-29T16:52:24.488Z inactive evaluate 291 ms ok=True round 9 gap 1000 
2026-11-29T16:52:25.236Z inactive click-move 317 ms ok=True round 9 gap 1000 
2026-11-29T16:52:29.914Z inactive click-move 459 ms ok=True round 10 gap 3000 
2026-11-29T16:52:32.160Z win2 click-move 431 ms ok=True round 11 gap 0 
2026-11-29T16:52:38.407Z win2 click-move 397 ms ok=True round 14 gap 1000 
2026-11-29T16:52:46.207Z win2 click-move 908 ms ok=True round 17 gap 50 
2026-11-29T16:52:47.737Z win2 click-move 267 ms ok=True round 18 gap 250 
2026-11-29T16:52:55.457Z inactive evaluate 292 ms ok=True round 21 gap 0 
2026-11-29T16:52:56.005Z inactive locator-attr 328 ms ok=True round 21 gap 0 
2026-11-29T16:52:56.317Z inactive click-move 311 ms ok=True round 21 gap 0 
2026-11-29T16:52:58.220Z inactive click-move 340 ms ok=True round 22 gap 50 
2026-11-29T16:52:59.092Z win2 click-move 328 ms ok=True round 22 gap 50 
2026-11-29T16:52:59.883Z inactive dom-query 337 ms ok=True round 23 gap 250 
2026-11-29T16:53:01.112Z win2 evaluate 606 ms ok=True round 23 gap 250 
2026-11-29T16:53:01.882Z win2 click-move 346 ms ok=True round 23 gap 250 
2026-11-29T16:53:03.774Z inactive click-move 349 ms ok=True round 24 gap 1000 
2026-11-29T16:53:04.732Z win2 click-move 447 ms ok=True round 24 gap 1000 
2026-11-29T16:53:09.785Z inactive click-move 316 ms ok=True round 26 gap 0 
2026-11-29T16:53:10.383Z win2 locator-query 281 ms ok=True round 26 gap 0 
2026-11-29T16:53:10.785Z win2 click-move 317 ms ok=True round 26 gap 0 
2026-11-29T16:53:14.571Z win2 click-move 2516 ms ok=True round 27 gap 50 
2026-11-29T16:53:15.255Z inactive evaluate 325 ms ok=True round 28 gap 250 
2026-11-29T16:53:15.672Z inactive locator-query 326 ms ok=True round 28 gap 250 
2026-11-29T16:53:16.227Z inactive click-move 339 ms ok=True round 28 gap 250 
2026-11-29T16:53:23.649Z inactive click-move 450 ms ok=True round 30 gap 3000 
2026-11-29T16:53:24.679Z win2 click-move 341 ms ok=True round 30 gap 3000 
2026-11-29T16:53:27.234Z inactive click-move 450 ms ok=True round 32 gap 50 
2026-11-29T16:53:29.742Z win2 dom-query 305 ms ok=True round 33 gap 250 
2026-11-29T16:53:31.763Z inactive dom-query 417 ms ok=True round 34 gap 1000 
2026-11-29T16:53:32.583Z win2 evaluate 312 ms ok=True round 34 gap 1000 
2026-11-29T16:53:36.943Z inactive click-move 334 ms ok=True round 35 gap 3000 
2026-11-29T16:53:38.064Z win2 click-move 447 ms ok=True round 35 gap 3000 
2026-11-29T16:53:41.689Z inactive dom-query 251 ms ok=True round 38 gap 250 
2026-11-29T16:53:44.581Z inactive click-move 331 ms ok=True round 39 gap 1000 
2026-11-29T16:53:48.872Z inactive locator-query 358 ms ok=True round 40 gap 3000 
2026-11-29T16:53:49.528Z win2 evaluate 292 ms ok=True round 40 gap 3000 
2026-11-29T16:53:50.286Z win2 click-move 377 ms ok=True round 40 gap 3000 
2026-11-29T16:53:51.221Z inactive click-move 359 ms ok=True round 41 gap 0 
2026-11-29T16:53:52.310Z inactive evaluate 339 ms ok=True round 42 gap 50 
2026-11-29T16:53:53.035Z inactive click-move 282 ms ok=True round 42 gap 50 
2026-11-29T16:53:55.964Z win2 click-move 735 ms ok=True round 43 gap 250 
2026-11-29T16:53:57.668Z inactive locator-query 339 ms ok=True round 44 gap 1000 
2026-11-29T16:53:58.139Z inactive click-move 355 ms ok=True round 44 gap 1000 
2026-11-29T16:53:58.784Z win2 locator-query 332 ms ok=True round 44 gap 1000 
2026-11-29T16:54:03.309Z inactive click-move 336 ms ok=True round 45 gap 3000 
2026-11-29T16:54:03.629Z win2 evaluate 319 ms ok=True round 45 gap 3000 
2026-11-29T16:54:04.196Z win2 click-move 260 ms ok=True round 45 gap 3000 
2026-11-29T16:54:04.842Z inactive locator-query 321 ms ok=True round 46 gap 0 
2026-11-29T16:54:05.438Z inactive click-move 457 ms ok=True round 46 gap 0 
2026-11-29T16:54:06.988Z inactive locator-query 596 ms ok=True round 47 gap 50 
2026-11-29T16:54:09.669Z win2 click-move 251 ms ok=True round 48 gap 250 
2026-11-29T16:54:12.372Z win2 click-move 307 ms ok=True round 49 gap 1000 
2026-11-29T16:54:16.471Z inactive click-move 339 ms ok=True round 50 gap 3000 
2026-11-29T16:54:16.744Z win2 evaluate 273 ms ok=True round 50 gap 3000 
2026-11-29T16:54:18.231Z inactive click-move 331 ms ok=True round 51 gap 0 
2026-11-29T16:54:21.244Z inactive locator-attr 334 ms ok=True round 53 gap 250 
2026-11-29T16:54:22.253Z win2 click-move 291 ms ok=True round 53 gap 250 
2026-11-29T16:54:24.327Z inactive click-move 569 ms ok=True round 54 gap 1000 
2026-11-29T16:54:29.076Z win2 evaluate 259 ms ok=True round 55 gap 3000 
2026-11-29T16:54:29.801Z win2 click-move 346 ms ok=True round 55 gap 3000 
2026-11-29T16:54:32.021Z inactive click-move 334 ms ok=True round 57 gap 50 
2026-11-29T16:54:32.786Z win2 click-move 342 ms ok=True round 57 gap 50 
2026-11-29T16:54:33.544Z inactive dom-query 254 ms ok=True round 58 gap 250 
2026-11-29T16:54:34.691Z win2 locator-query 261 ms ok=True round 58 gap 250 
2026-11-29T16:54:38.530Z win2 click-move 1311 ms ok=True round 59 gap 1000 
2026-11-29T16:54:42.755Z win2 evaluate 338 ms ok=True round 60 gap 3000 
2026-11-29T16:54:43.538Z win2 click-move 310 ms ok=True round 60 gap 3000 
2026-11-29T16:54:46.677Z inactive wheel 421 ms ok=True round 1 gap 0 
2026-11-29T16:54:47.211Z inactive screenshot 534 ms ok=True round 1 gap 0 
2026-11-29T16:54:47.592Z win2 frames-2 380 ms ok=True round 1 gap 0 
2026-11-29T16:54:47.925Z win2 wheel 333 ms ok=True round 1 gap 0 
2026-11-29T16:54:48.471Z win2 screenshot 545 ms ok=True round 1 gap 0 
2026-11-29T16:54:51.685Z inactive wheel 439 ms ok=True round 2 gap 0 
2026-11-29T16:54:51.997Z inactive screenshot 312 ms ok=True round 2 gap 0 
2026-11-29T16:54:52.326Z win2 frames-2 329 ms ok=True round 2 gap 0 
2026-11-29T16:54:53.090Z win2 screenshot 556 ms ok=True round 2 gap 0 
2026-11-29T16:54:53.596Z inactive frames-2 433 ms ok=True round 3 gap 0 
2026-11-29T16:54:53.910Z inactive wheel 314 ms ok=True round 3 gap 0 
2026-11-29T16:54:54.623Z win2 frames-2 497 ms ok=True round 3 gap 0 
2026-11-29T16:54:54.932Z win2 wheel 309 ms ok=True round 3 gap 0 
2026-11-29T16:54:55.202Z win2 screenshot 269 ms ok=True round 3 gap 0 
2026-11-29T16:54:55.819Z inactive wheel 260 ms ok=True round 4 gap 0 
2026-11-29T16:54:56.250Z inactive screenshot 431 ms ok=True round 4 gap 0 
2026-11-29T16:54:56.763Z win2 wheel 324 ms ok=True round 4 gap 0 
2026-11-29T16:54:57.160Z win2 screenshot 397 ms ok=True round 4 gap 0 
2026-11-29T16:54:57.853Z inactive wheel 425 ms ok=True round 5 gap 0 
2026-11-29T16:54:58.297Z inactive screenshot 444 ms ok=True round 5 gap 0 
2026-11-29T16:54:58.610Z win2 frames-2 312 ms ok=True round 5 gap 0 
2026-11-29T16:54:59.040Z win2 wheel 430 ms ok=True round 5 gap 0 
2026-11-29T16:54:59.430Z win2 screenshot 389 ms ok=True round 5 gap 0 
2026-11-29T16:54:59.966Z inactive frames-2 446 ms ok=True round 6 gap 0 
2026-11-29T16:55:00.388Z inactive wheel 422 ms ok=True round 6 gap 0 
2026-11-29T16:55:00.716Z inactive screenshot 328 ms ok=True round 6 gap 0 
2026-11-29T16:55:01.261Z win2 wheel 323 ms ok=True round 6 gap 0 
