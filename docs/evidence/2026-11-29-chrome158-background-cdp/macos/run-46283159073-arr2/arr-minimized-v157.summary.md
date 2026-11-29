# arr-minimized-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 25.1 | 45.0 | 49.2 | 55.6 | 0 | 0 |
| active | dom-query | 60 | 0 | 1.9 | 37.6 | 41.0 | 43.3 | 0 | 0 |
| active | locator-query | 60 | 0 | 2.0 | 31.1 | 49.6 | 65.8 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.9 | 3.5 | 41.0 | 45.2 | 0 | 0 |
| active | click-move | 60 | 0 | 1.5 | 3.4 | 18.0 | 45.0 | 0 | 0 |
| active | frames-2 | 6 | 0 | 23.4 | 27.9 | 33.3 | 33.3 | 0 | 0 |
| active | wheel | 6 | 0 | 16.8 | 28.1 | 61.3 | 61.3 | 0 | 0 |
| active | screenshot | 6 | 0 | 53.5 | 114.4 | 197.5 | 197.5 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 68.3 | 179.4 | 372.4 | 3031.7 | 3 | 1 |
| inactive | dom-query | 60 | 0 | 116.5 | 222.4 | 1048.5 | 2028.2 | 5 | 2 |
| inactive | locator-query | 60 | 0 | 112.0 | 208.9 | 629.6 | 1500.0 | 5 | 1 |
| inactive | locator-attr | 60 | 0 | 104.2 | 210.6 | 844.6 | 874.9 | 3 | 0 |
| inactive | click-move | 60 | 0 | 223.6 | 326.4 | 435.8 | 1599.0 | 19 | 1 |
| inactive | frames-2 | 6 | 0 | 252.1 | 276.0 | 283.0 | 283.0 | 4 | 0 |
| inactive | wheel | 6 | 0 | 308.1 | 325.2 | 424.0 | 424.0 | 5 | 0 |
| inactive | screenshot | 6 | 0 | 285.8 | 305.5 | 430.4 | 430.4 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 106.6 | 185.1 | 529.6 | 2886.6 | 4 | 1 |
| win2 | dom-query | 60 | 0 | 108.2 | 213.8 | 398.8 | 422.6 | 5 | 0 |
| win2 | locator-query | 60 | 0 | 117.7 | 258.0 | 753.7 | 1148.0 | 7 | 1 |
| win2 | locator-attr | 60 | 0 | 102.7 | 207.3 | 227.6 | 312.9 | 1 | 0 |
| win2 | click-move | 60 | 0 | 216.6 | 413.3 | 1000.0 | 7992.5 | 18 | 1 |
| win2 | frames-2 | 6 | 0 | 201.4 | 242.8 | 247.6 | 247.6 | 0 | 0 |
| win2 | wheel | 6 | 0 | 290.1 | 320.8 | 437.6 | 437.6 | 4 | 0 |
| win2 | screenshot | 6 | 0 | 266.7 | 306.8 | 419.8 | 419.8 | 4 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 100 | [1, 25, 41, 75, 108, 125] | 40 | 2018 |
| quiet-0 | win2 | visible | True | 6 | [317, 422, 632, 1053, 1470, 2414] | 7 | 2414 |
| quiet-0 | inactive | visible | True | 6 | [317, 422, 632, 841, 1470, 2414] | 7 | 2414 |
| after-rounds | active | visible | True | 108 | [0, 6, 26, 43, 62, 79] | 40 | 2006 |
| after-rounds | inactive | visible | True | 36 | [106, 106, 211, 211, 316, 316] | 19 | 2067 |
| after-rounds | win2 | visible | True | 35 | [211, 211, 316, 316, 422, 422] | 20 | 2174 |
| frame-round-1 | active | visible | True | 110 | [1, 2, 19, 36, 53, 69] | 40 | 2019 |
| frame-round-1 | inactive | visible | True | 23 | [109, 422, 631, 739, 739, 845] | 14 | 2012 |
| frame-round-1 | win2 | visible | True | 23 | [108, 423, 631, 739, 739, 845] | 14 | 2012 |
| frame-round-6 | active | visible | True | 110 | [1, 8, 25, 42, 58, 75] | 40 | 2008 |
| frame-round-6 | win2 | visible | True | 28 | [107, 107, 210, 319, 319, 638] | 17 | 2025 |
| frame-round-6 | inactive | visible | True | 30 | [107, 107, 211, 319, 319, 638] | 17 | 2025 |
visibility log active: [[184, 'visible']] lifecycle []
visibility log inactive: [[18, 'visible']] lifecycle []
visibility log win2: [[22, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:55:25.461Z inactive dom-query 1048 ms ok=True round 1 gap 0 
2026-11-29T16:55:26.091Z inactive locator-query 630 ms ok=True round 1 gap 0 
2026-11-29T16:55:26.936Z inactive locator-attr 845 ms ok=True round 1 gap 0 
2026-11-29T16:55:27.372Z inactive click-move 436 ms ok=True round 1 gap 0 
2026-11-29T16:55:27.862Z win2 dom-query 283 ms ok=True round 1 gap 0 
2026-11-29T16:55:28.487Z win2 click-move 306 ms ok=True round 1 gap 0 
2026-11-29T16:55:29.169Z inactive dom-query 351 ms ok=True round 2 gap 50 
2026-11-29T16:55:30.453Z win2 locator-query 644 ms ok=True round 2 gap 50 
2026-11-29T16:55:31.073Z win2 click-move 422 ms ok=True round 2 gap 50 
2026-11-29T16:55:31.821Z inactive dom-query 350 ms ok=True round 3 gap 250 
2026-11-29T16:55:33.054Z win2 locator-attr 313 ms ok=True round 3 gap 250 
2026-11-29T16:55:33.368Z win2 click-move 314 ms ok=True round 3 gap 250 
2026-11-29T16:55:34.993Z inactive locator-query 344 ms ok=True round 4 gap 1000 
2026-11-29T16:55:36.422Z win2 click-move 327 ms ok=True round 4 gap 1000 
2026-11-29T16:55:40.325Z win2 evaluate 264 ms ok=True round 5 gap 3000 
2026-11-29T16:55:40.665Z win2 locator-query 258 ms ok=True round 5 gap 3000 
2026-11-29T16:55:41.737Z inactive locator-query 318 ms ok=True round 6 gap 0 
2026-11-29T16:55:42.145Z inactive click-move 316 ms ok=True round 6 gap 0 
2026-11-29T16:55:42.979Z win2 click-move 410 ms ok=True round 6 gap 0 
2026-11-29T16:55:44.537Z win2 click-move 290 ms ok=True round 7 gap 50 
2026-11-29T16:55:45.578Z inactive click-move 309 ms ok=True round 8 gap 250 
2026-11-29T16:55:45.905Z win2 evaluate 327 ms ok=True round 8 gap 250 
2026-11-29T16:55:47.412Z win2 click-move 1000 ms ok=True round 8 gap 250 
2026-11-29T16:55:48.881Z inactive dom-query 316 ms ok=True round 9 gap 1000 
2026-11-29T16:55:49.412Z inactive click-move 320 ms ok=True round 9 gap 1000 
2026-11-29T16:55:49.846Z win2 dom-query 332 ms ok=True round 9 gap 1000 
2026-11-29T16:55:54.417Z win2 locator-query 320 ms ok=True round 10 gap 3000 
2026-11-29T16:55:56.716Z inactive click-move 315 ms ok=True round 12 gap 50 
2026-11-29T16:55:58.281Z inactive click-move 311 ms ok=True round 13 gap 250 
2026-11-29T16:55:59.117Z win2 click-move 424 ms ok=True round 13 gap 250 
2026-11-29T16:56:00.951Z inactive click-move 323 ms ok=True round 14 gap 1000 
2026-11-29T16:56:05.436Z inactive click-move 272 ms ok=True round 15 gap 3000 
2026-11-29T16:56:05.966Z win2 evaluate 530 ms ok=True round 15 gap 3000 
2026-11-29T16:56:06.388Z win2 dom-query 423 ms ok=True round 15 gap 3000 
2026-11-29T16:56:07.050Z win2 locator-query 662 ms ok=True round 15 gap 3000 
2026-11-29T16:56:19.040Z win2 click-move 7992 ms ok=True round 18 gap 250 
2026-11-29T16:56:23.091Z inactive evaluate 3032 ms ok=True round 19 gap 1000 
2026-11-29T16:56:25.121Z inactive dom-query 2028 ms ok=True round 19 gap 1000 
2026-11-29T16:56:26.622Z inactive locator-query 1500 ms ok=True round 19 gap 1000 
2026-11-29T16:56:27.497Z inactive locator-attr 875 ms ok=True round 19 gap 1000 
2026-11-29T16:56:29.096Z inactive click-move 1599 ms ok=True round 19 gap 1000 
2026-11-29T16:56:31.984Z win2 evaluate 2887 ms ok=True round 19 gap 1000 
2026-11-29T16:56:32.383Z win2 dom-query 399 ms ok=True round 19 gap 1000 
2026-11-29T16:56:33.532Z win2 locator-query 1148 ms ok=True round 19 gap 1000 
2026-11-29T16:56:34.261Z win2 click-move 519 ms ok=True round 19 gap 1000 
2026-11-29T16:56:38.864Z win2 click-move 285 ms ok=True round 20 gap 3000 
2026-11-29T16:56:40.809Z inactive evaluate 303 ms ok=True round 22 gap 50 
2026-11-29T16:56:41.269Z inactive locator-query 356 ms ok=True round 22 gap 50 
2026-11-29T16:56:43.354Z inactive click-move 326 ms ok=True round 23 gap 250 
2026-11-29T16:56:50.251Z inactive click-move 336 ms ok=True round 25 gap 3000 
2026-11-29T16:56:51.939Z inactive click-move 288 ms ok=True round 26 gap 0 
2026-11-29T16:56:55.116Z inactive click-move 403 ms ok=True round 28 gap 250 
2026-11-29T16:56:56.019Z win2 click-move 317 ms ok=True round 28 gap 250 
2026-11-29T16:57:01.659Z inactive evaluate 372 ms ok=True round 30 gap 3000 
2026-11-29T16:57:02.305Z inactive click-move 316 ms ok=True round 30 gap 3000 
2026-11-29T16:57:04.528Z win2 click-move 437 ms ok=True round 31 gap 0 
2026-11-29T16:57:06.764Z inactive locator-attr 296 ms ok=True round 33 gap 250 
2026-11-29T16:57:10.080Z win2 click-move 294 ms ok=True round 34 gap 1000 
2026-11-29T16:57:17.387Z win2 click-move 338 ms ok=True round 37 gap 50 
2026-11-29T16:57:20.694Z inactive click-move 305 ms ok=True round 39 gap 1000 
2026-11-29T16:57:26.398Z inactive click-move 366 ms ok=True round 41 gap 0 
2026-11-29T16:57:30.251Z win2 click-move 266 ms ok=True round 43 gap 250 
2026-11-29T16:57:39.225Z inactive click-move 330 ms ok=True round 47 gap 50 
2026-11-29T16:57:40.289Z win2 locator-query 754 ms ok=True round 47 gap 50 
2026-11-29T16:57:41.922Z win2 dom-query 261 ms ok=True round 48 gap 250 
2026-11-29T16:57:44.703Z win2 locator-query 314 ms ok=True round 49 gap 1000 
2026-11-29T16:57:45.222Z win2 click-move 413 ms ok=True round 49 gap 1000 
2026-11-29T16:57:49.011Z inactive click-move 320 ms ok=True round 50 gap 3000 
2026-11-29T16:57:51.751Z inactive click-move 317 ms ok=True round 52 gap 50 
2026-11-29T16:58:07.460Z win2 click-move 266 ms ok=True round 59 gap 1000 
2026-11-29T16:58:14.803Z inactive frames-2 252 ms ok=True round 1 gap 0 
2026-11-29T16:58:15.129Z inactive wheel 325 ms ok=True round 1 gap 0 
2026-11-29T16:58:15.559Z inactive screenshot 430 ms ok=True round 1 gap 0 
2026-11-29T16:58:16.216Z win2 screenshot 283 ms ok=True round 1 gap 0 
2026-11-29T16:58:18.688Z inactive frames-2 283 ms ok=True round 2 gap 0 
2026-11-29T16:58:18.993Z inactive wheel 305 ms ok=True round 2 gap 0 
2026-11-29T16:58:19.295Z inactive screenshot 302 ms ok=True round 2 gap 0 
2026-11-29T16:58:19.828Z win2 wheel 290 ms ok=True round 2 gap 0 
2026-11-29T16:58:20.095Z win2 screenshot 267 ms ok=True round 2 gap 0 
2026-11-29T16:58:21.298Z win2 wheel 304 ms ok=True round 3 gap 0 
2026-11-29T16:58:21.605Z win2 screenshot 307 ms ok=True round 3 gap 0 
2026-11-29T16:58:21.944Z inactive frames-2 266 ms ok=True round 4 gap 0 
2026-11-29T16:58:22.368Z inactive wheel 424 ms ok=True round 4 gap 0 
2026-11-29T16:58:22.633Z inactive screenshot 265 ms ok=True round 4 gap 0 
2026-11-29T16:58:23.611Z inactive frames-2 276 ms ok=True round 5 gap 0 
2026-11-29T16:58:23.935Z inactive wheel 324 ms ok=True round 5 gap 0 
2026-11-29T16:58:24.241Z inactive screenshot 305 ms ok=True round 5 gap 0 
2026-11-29T16:58:24.906Z win2 wheel 438 ms ok=True round 5 gap 0 
2026-11-29T16:58:25.734Z inactive wheel 308 ms ok=True round 6 gap 0 
2026-11-29T16:58:26.020Z inactive screenshot 286 ms ok=True round 6 gap 0 
2026-11-29T16:58:26.589Z win2 wheel 321 ms ok=True round 6 gap 0 
2026-11-29T16:58:27.009Z win2 screenshot 420 ms ok=True round 6 gap 0 
