# arr-covered-chrome-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 17.7 | 42.7 | 50.3 | 62.4 | 0 | 0 |
| active | dom-query | 60 | 0 | 5.0 | 41.4 | 45.6 | 51.9 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.8 | 25.7 | 45.2 | 54.4 | 0 | 0 |
| active | locator-attr | 60 | 0 | 1.1 | 3.3 | 4.6 | 34.3 | 0 | 0 |
| active | click-move | 60 | 0 | 1.7 | 3.1 | 11.8 | 47.2 | 0 | 0 |
| active | frames-2 | 6 | 0 | 15.3 | 21.8 | 62.7 | 62.7 | 0 | 0 |
| active | wheel | 6 | 0 | 17.8 | 19.1 | 19.4 | 19.4 | 0 | 0 |
| active | screenshot | 6 | 0 | 58.7 | 86.4 | 284.2 | 284.2 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 71.4 | 242.8 | 1131.7 | 9573.1 | 6 | 3 |
| inactive | dom-query | 60 | 0 | 119.9 | 234.9 | 732.3 | 1341.5 | 5 | 1 |
| inactive | locator-query | 60 | 0 | 118.3 | 225.8 | 551.5 | 724.7 | 4 | 0 |
| inactive | locator-attr | 60 | 0 | 104.3 | 230.7 | 642.5 | 1373.7 | 5 | 1 |
| inactive | click-move | 60 | 0 | 222.1 | 540.7 | 954.1 | 1178.5 | 19 | 1 |
| inactive | frames-2 | 6 | 0 | 199.6 | 2448.9 | 9402.5 | 9402.5 | 3 | 2 |
| inactive | wheel | 6 | 0 | 325.8 | 426.4 | 773.7 | 773.7 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 340.1 | 1305.1 | 1847.4 | 1847.4 | 5 | 2 |
| win2 | evaluate | 60 | 0 | 108.8 | 283.7 | 874.8 | 957.3 | 7 | 0 |
| win2 | dom-query | 60 | 0 | 107.2 | 203.8 | 231.9 | 421.4 | 1 | 0 |
| win2 | locator-query | 60 | 0 | 108.6 | 222.1 | 495.6 | 543.2 | 3 | 0 |
| win2 | locator-attr | 60 | 0 | 104.0 | 205.3 | 410.3 | 435.6 | 4 | 0 |
| win2 | click-move | 60 | 0 | 235.0 | 348.4 | 543.5 | 4145.9 | 25 | 1 |
| win2 | frames-2 | 6 | 0 | 298.1 | 457.0 | 595.9 | 595.9 | 4 | 0 |
| win2 | wheel | 6 | 0 | 314.2 | 534.2 | 1288.0 | 1288.0 | 4 | 1 |
| win2 | screenshot | 6 | 0 | 371.5 | 451.8 | 1514.6 | 1514.6 | 5 | 1 |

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
| quiet-0 | active | visible | True | 120 | [1, 12, 29, 46, 62, 79] | 40 | 2013 |
| quiet-0 | inactive | visible | True | 0 | [] | 2 | 2536 |
| quiet-0 | win2 | visible | True | 0 | [] | 2 | 2026 |
| after-rounds | active | visible | True | 121 | [1, 14, 31, 47, 64, 81] | 40 | 2014 |
| after-rounds | win2 | visible | True | 29 | [106, 106, 318, 456, 584, 584] | 17 | 2054 |
| after-rounds | inactive | visible | True | 29 | [106, 107, 319, 584, 584, 584] | 18 | 2054 |
| frame-round-1 | active | visible | True | 122 | [0, 6, 23, 40, 56, 76] | 40 | 2012 |
| frame-round-1 | win2 | visible | True | 20 | [106, 214, 214, 316, 317, 426] | 13 | 2252 |
| frame-round-1 | inactive | visible | True | 21 | [105, 213, 214, 316, 317, 425] | 13 | 2252 |
| frame-round-6 | active | visible | True | 121 | [0, 10, 32, 47, 64, 85] | 40 | 2013 |
| frame-round-6 | inactive | visible | True | 21 | [211, 395, 684, 788, 788, 895] | 14 | 2056 |
| frame-round-6 | win2 | visible | True | 21 | [211, 394, 683, 788, 788, 895] | 14 | 2056 |
visibility log active: [[112, 'visible']] lifecycle []
visibility log win2: [[29, 'visible']] lifecycle []
visibility log inactive: [[15, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:43:38.812Z inactive evaluate 1132 ms ok=True round 1 gap 0 
2026-11-29T16:43:39.062Z inactive dom-query 250 ms ok=True round 1 gap 0 
2026-11-29T16:43:40.565Z inactive click-move 1178 ms ok=True round 1 gap 0 
2026-11-29T16:43:41.604Z win2 click-move 403 ms ok=True round 1 gap 0 
2026-11-29T16:43:42.766Z inactive locator-attr 643 ms ok=True round 2 gap 50 
2026-11-29T16:43:44.022Z win2 click-move 426 ms ok=True round 2 gap 50 
2026-11-29T16:43:46.138Z win2 evaluate 957 ms ok=True round 3 gap 250 
2026-11-29T16:43:47.086Z win2 click-move 422 ms ok=True round 3 gap 250 
2026-11-29T16:43:49.363Z inactive click-move 695 ms ok=True round 4 gap 1000 
2026-11-29T16:43:49.714Z win2 evaluate 350 ms ok=True round 4 gap 1000 
2026-11-29T16:43:50.419Z win2 locator-attr 410 ms ok=True round 4 gap 1000 
2026-11-29T16:43:54.565Z win2 click-move 4146 ms ok=True round 4 gap 1000 
2026-11-29T16:43:58.205Z inactive dom-query 407 ms ok=True round 5 gap 3000 
2026-11-29T16:43:58.757Z inactive locator-query 551 ms ok=True round 5 gap 3000 
2026-11-29T16:43:59.397Z inactive click-move 459 ms ok=True round 5 gap 3000 
2026-11-29T16:44:00.272Z win2 evaluate 875 ms ok=True round 5 gap 3000 
2026-11-29T16:44:00.923Z win2 locator-query 543 ms ok=True round 5 gap 3000 
2026-11-29T16:44:01.309Z win2 locator-attr 386 ms ok=True round 5 gap 3000 
2026-11-29T16:44:02.129Z inactive evaluate 611 ms ok=True round 6 gap 0 
2026-11-29T16:44:03.845Z win2 click-move 544 ms ok=True round 6 gap 0 
2026-11-29T16:44:05.027Z inactive click-move 555 ms ok=True round 7 gap 50 
2026-11-29T16:44:05.755Z win2 evaluate 727 ms ok=True round 7 gap 50 
2026-11-29T16:44:06.177Z win2 dom-query 421 ms ok=True round 7 gap 50 
2026-11-29T16:44:07.535Z inactive evaluate 658 ms ok=True round 8 gap 250 
2026-11-29T16:44:08.266Z inactive click-move 290 ms ok=True round 8 gap 250 
2026-11-29T16:44:09.100Z win2 click-move 312 ms ok=True round 8 gap 250 
2026-11-29T16:44:11.020Z inactive click-move 541 ms ok=True round 9 gap 1000 
2026-11-29T16:44:11.732Z win2 click-move 282 ms ok=True round 9 gap 1000 
2026-11-29T16:44:31.320Z inactive evaluate 9573 ms ok=True round 14 gap 1000 
2026-11-29T16:44:32.662Z inactive dom-query 1341 ms ok=True round 14 gap 1000 
2026-11-29T16:44:33.387Z inactive locator-query 725 ms ok=True round 14 gap 1000 
2026-11-29T16:44:34.761Z inactive locator-attr 1374 ms ok=True round 14 gap 1000 
2026-11-29T16:44:35.715Z inactive click-move 954 ms ok=True round 14 gap 1000 
2026-11-29T16:44:36.032Z win2 evaluate 316 ms ok=True round 14 gap 1000 
2026-11-29T16:44:36.698Z win2 locator-attr 313 ms ok=True round 14 gap 1000 
2026-11-29T16:44:37.015Z win2 click-move 317 ms ok=True round 14 gap 1000 
2026-11-29T16:44:42.124Z inactive evaluate 599 ms ok=True round 16 gap 0 
2026-11-29T16:44:44.139Z inactive click-move 310 ms ok=True round 17 gap 50 
2026-11-29T16:44:44.876Z win2 click-move 321 ms ok=True round 17 gap 50 
2026-11-29T16:44:54.591Z win2 click-move 305 ms ok=True round 21 gap 0 
2026-11-29T16:44:57.749Z win2 click-move 286 ms ok=True round 23 gap 250 
2026-11-29T16:44:59.226Z inactive locator-query 319 ms ok=True round 24 gap 1000 
2026-11-29T16:45:00.366Z win2 click-move 274 ms ok=True round 24 gap 1000 
2026-11-29T16:45:04.299Z inactive click-move 321 ms ok=True round 25 gap 3000 
2026-11-29T16:45:06.093Z inactive click-move 745 ms ok=True round 26 gap 0 
2026-11-29T16:45:06.377Z win2 evaluate 284 ms ok=True round 26 gap 0 
2026-11-29T16:45:07.208Z win2 click-move 431 ms ok=True round 26 gap 0 
2026-11-29T16:45:08.191Z inactive locator-attr 392 ms ok=True round 27 gap 50 
2026-11-29T16:45:10.358Z inactive evaluate 1036 ms ok=True round 28 gap 250 
2026-11-29T16:45:11.091Z inactive dom-query 732 ms ok=True round 28 gap 250 
2026-11-29T16:45:12.205Z inactive click-move 889 ms ok=True round 28 gap 250 
2026-11-29T16:45:13.000Z win2 locator-query 496 ms ok=True round 28 gap 250 
2026-11-29T16:45:13.436Z win2 locator-attr 436 ms ok=True round 28 gap 250 
2026-11-29T16:45:13.748Z win2 click-move 312 ms ok=True round 28 gap 250 
2026-11-29T16:45:15.607Z inactive click-move 339 ms ok=True round 29 gap 1000 
2026-11-29T16:45:16.447Z win2 click-move 333 ms ok=True round 29 gap 1000 
2026-11-29T16:45:20.428Z inactive locator-attr 300 ms ok=True round 30 gap 3000 
2026-11-29T16:45:20.750Z inactive click-move 322 ms ok=True round 30 gap 3000 
2026-11-29T16:45:21.490Z win2 click-move 306 ms ok=True round 30 gap 3000 
2026-11-29T16:45:22.342Z inactive locator-attr 330 ms ok=True round 31 gap 0 
2026-11-29T16:45:23.895Z inactive click-move 314 ms ok=True round 32 gap 50 
2026-11-29T16:45:24.764Z win2 click-move 317 ms ok=True round 32 gap 50 
2026-11-29T16:45:28.224Z inactive click-move 281 ms ok=True round 34 gap 1000 
2026-11-29T16:45:33.699Z inactive dom-query 326 ms ok=True round 36 gap 0 
2026-11-29T16:45:34.227Z inactive click-move 325 ms ok=True round 36 gap 0 
2026-11-29T16:45:34.980Z win2 click-move 348 ms ok=True round 36 gap 0 
2026-11-29T16:45:45.357Z inactive locator-query 311 ms ok=True round 41 gap 0 
2026-11-29T16:45:46.367Z win2 click-move 268 ms ok=True round 41 gap 0 
2026-11-29T16:45:49.249Z win2 locator-query 268 ms ok=True round 43 gap 250 
2026-11-29T16:45:51.584Z inactive click-move 536 ms ok=True round 44 gap 1000 
2026-11-29T16:45:57.452Z inactive click-move 317 ms ok=True round 46 gap 0 
2026-11-29T16:45:59.494Z win2 click-move 283 ms ok=True round 47 gap 50 
2026-11-29T16:46:01.306Z win2 click-move 288 ms ok=True round 48 gap 250 
2026-11-29T16:46:08.341Z win2 click-move 305 ms ok=True round 50 gap 3000 
2026-11-29T16:46:12.143Z win2 evaluate 305 ms ok=True round 53 gap 250 
2026-11-29T16:46:14.528Z inactive click-move 287 ms ok=True round 54 gap 1000 
2026-11-29T16:46:21.094Z win2 click-move 339 ms ok=True round 56 gap 0 
2026-11-29T16:46:26.452Z win2 click-move 271 ms ok=True round 59 gap 1000 
2026-11-29T16:46:31.074Z win2 click-move 324 ms ok=True round 60 gap 3000 
2026-11-29T16:46:33.635Z active screenshot 284 ms ok=True round 1 gap 0 
2026-11-29T16:46:34.152Z inactive wheel 318 ms ok=True round 1 gap 0 
2026-11-29T16:46:34.539Z inactive screenshot 387 ms ok=True round 1 gap 0 
2026-11-29T16:46:38.025Z inactive wheel 326 ms ok=True round 2 gap 0 
2026-11-29T16:46:38.318Z inactive screenshot 292 ms ok=True round 2 gap 0 
2026-11-29T16:46:38.847Z win2 wheel 314 ms ok=True round 2 gap 0 
2026-11-29T16:46:39.189Z win2 screenshot 341 ms ok=True round 2 gap 0 
2026-11-29T16:46:48.744Z inactive frames-2 9403 ms ok=True round 3 gap 0 
2026-11-29T16:46:49.519Z inactive wheel 774 ms ok=True round 3 gap 0 
2026-11-29T16:46:50.824Z inactive screenshot 1305 ms ok=True round 3 gap 0 
2026-11-29T16:46:51.421Z win2 frames-2 596 ms ok=True round 3 gap 0 
2026-11-29T16:46:52.709Z win2 wheel 1288 ms ok=True round 3 gap 0 
2026-11-29T16:46:54.224Z win2 screenshot 1515 ms ok=True round 3 gap 0 
2026-11-29T16:46:56.784Z inactive frames-2 2449 ms ok=True round 4 gap 0 
2026-11-29T16:46:57.201Z inactive wheel 416 ms ok=True round 4 gap 0 
2026-11-29T16:46:59.049Z inactive screenshot 1847 ms ok=True round 4 gap 0 
2026-11-29T16:46:59.397Z win2 frames-2 348 ms ok=True round 4 gap 0 
2026-11-29T16:47:00.058Z win2 screenshot 452 ms ok=True round 4 gap 0 
2026-11-29T16:47:00.881Z inactive screenshot 340 ms ok=True round 5 gap 0 
2026-11-29T16:47:01.339Z win2 frames-2 457 ms ok=True round 5 gap 0 
2026-11-29T16:47:01.871Z win2 wheel 532 ms ok=True round 5 gap 0 
2026-11-29T16:47:02.265Z win2 screenshot 394 ms ok=True round 5 gap 0 
2026-11-29T16:47:03.259Z inactive frames-2 902 ms ok=True round 6 gap 0 
2026-11-29T16:47:03.686Z inactive wheel 426 ms ok=True round 6 gap 0 
2026-11-29T16:47:04.228Z win2 frames-2 298 ms ok=True round 6 gap 0 
2026-11-29T16:47:04.762Z win2 wheel 534 ms ok=True round 6 gap 0 
2026-11-29T16:47:05.134Z win2 screenshot 371 ms ok=True round 6 gap 0 
