# arr-minimized-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 33.1 | 42.2 | 45.2 | 82.6 | 0 | 0 |
| active | dom-query | 60 | 0 | 3.7 | 38.2 | 44.5 | 48.9 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.2 | 22.2 | 43.9 | 48.7 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 1.2 | 3.0 | 9.0 | 0 | 0 |
| active | click-move | 60 | 0 | 1.0 | 1.7 | 4.5 | 4.5 | 0 | 0 |
| active | frames-2 | 6 | 0 | 15.3 | 33.0 | 78.0 | 78.0 | 0 | 0 |
| active | wheel | 6 | 0 | 16.8 | 17.5 | 31.4 | 31.4 | 0 | 0 |
| active | screenshot | 6 | 0 | 39.9 | 44.4 | 116.0 | 116.0 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 96.3 | 143.4 | 234.8 | 330.3 | 1 | 0 |
| inactive | dom-query | 60 | 0 | 119.8 | 215.1 | 229.0 | 234.7 | 0 | 0 |
| inactive | locator-query | 60 | 0 | 129.8 | 234.6 | 307.5 | 509.7 | 4 | 0 |
| inactive | locator-attr | 60 | 0 | 120.3 | 202.7 | 254.8 | 291.6 | 2 | 0 |
| inactive | click-move | 60 | 0 | 230.7 | 358.4 | 474.8 | 564.5 | 19 | 0 |
| inactive | frames-2 | 6 | 0 | 172.4 | 445.7 | 782.4 | 782.4 | 3 | 0 |
| inactive | wheel | 6 | 0 | 315.0 | 440.4 | 549.8 | 549.8 | 4 | 0 |
| inactive | screenshot | 6 | 0 | 300.1 | 397.8 | 468.4 | 468.4 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 104.6 | 221.1 | 308.5 | 331.0 | 3 | 0 |
| win2 | dom-query | 60 | 0 | 118.0 | 226.0 | 236.2 | 3530.2 | 1 | 1 |
| win2 | locator-query | 60 | 0 | 127.5 | 242.2 | 360.7 | 995.4 | 3 | 0 |
| win2 | locator-attr | 60 | 0 | 117.2 | 212.5 | 349.3 | 349.9 | 2 | 0 |
| win2 | click-move | 60 | 0 | 236.6 | 353.7 | 456.7 | 553.7 | 23 | 0 |
| win2 | frames-2 | 6 | 0 | 238.0 | 346.2 | 400.0 | 400.0 | 3 | 0 |
| win2 | wheel | 6 | 0 | 324.1 | 397.7 | 469.4 | 469.4 | 5 | 0 |
| win2 | screenshot | 6 | 0 | 289.5 | 341.8 | 435.7 | 435.7 | 5 | 0 |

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
| quiet-0 | active | visible | True | 99 | [1, 23, 39, 72, 89, 121] | 40 | 2009 |
| quiet-0 | inactive | visible | True | 19 | [311, 521, 625, 732, 835, 836] | 12 | 2007 |
| quiet-0 | win2 | visible | True | 16 | [105, 312, 522, 625, 732, 733] | 12 | 2007 |
| after-rounds | active | visible | True | 113 | [0, 17, 34, 50, 75, 88] | 40 | 2006 |
| after-rounds | inactive | visible | True | 29 | [210, 210, 317, 317, 431, 536] | 18 | 2047 |
| after-rounds | win2 | visible | True | 30 | [105, 105, 212, 212, 325, 431] | 18 | 2047 |
| frame-round-1 | active | visible | True | 103 | [0, 13, 34, 52, 67, 86] | 40 | 2003 |
| frame-round-1 | inactive | visible | True | 4 | [106, 107, 1045, 2410] | 4 | 2411 |
| frame-round-1 | win2 | visible | True | 5 | [107, 108, 941, 1357, 2412] | 5 | 2412 |
| frame-round-6 | active | visible | True | 103 | [0, 26, 43, 59, 77, 109] | 40 | 2009 |
| frame-round-6 | inactive | visible | True | 34 | [105, 106, 214, 214, 318, 319] | 19 | 2035 |
| frame-round-6 | win2 | visible | True | 34 | [106, 106, 214, 214, 318, 318] | 19 | 2035 |
visibility log active: [[206, 'visible']] lifecycle []
visibility log inactive: [[9, 'visible']] lifecycle []
visibility log win2: [[20, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:44:42.959Z inactive click-move 449 ms ok=True round 1 gap 0 
2026-11-29T16:44:43.931Z win2 click-move 448 ms ok=True round 1 gap 0 
2026-11-29T16:44:44.789Z inactive click-move 329 ms ok=True round 2 gap 50 
2026-11-29T16:44:46.213Z inactive locator-query 308 ms ok=True round 3 gap 250 
2026-11-29T16:44:47.431Z win2 click-move 325 ms ok=True round 3 gap 250 
2026-11-29T16:44:50.231Z win2 click-move 354 ms ok=True round 4 gap 1000 
2026-11-29T16:44:54.025Z inactive click-move 303 ms ok=True round 5 gap 3000 
2026-11-29T16:44:55.009Z win2 click-move 447 ms ok=True round 5 gap 3000 
2026-11-29T16:44:55.954Z inactive click-move 343 ms ok=True round 6 gap 0 
2026-11-29T16:44:57.447Z inactive click-move 445 ms ok=True round 7 gap 50 
2026-11-29T16:44:58.227Z win2 click-move 316 ms ok=True round 7 gap 50 
2026-11-29T16:45:00.231Z win2 click-move 343 ms ok=True round 8 gap 250 
2026-11-29T16:45:02.027Z inactive locator-query 510 ms ok=True round 9 gap 1000 
2026-11-29T16:45:02.571Z inactive click-move 337 ms ok=True round 9 gap 1000 
2026-11-29T16:45:09.605Z win2 click-move 315 ms ok=True round 11 gap 0 
2026-11-29T16:45:11.169Z win2 click-move 331 ms ok=True round 12 gap 50 
2026-11-29T16:45:12.395Z inactive click-move 337 ms ok=True round 13 gap 250 
2026-11-29T16:45:13.210Z win2 click-move 295 ms ok=True round 13 gap 250 
2026-11-29T16:45:20.059Z win2 click-move 285 ms ok=True round 15 gap 3000 
2026-11-29T16:45:21.202Z inactive click-move 565 ms ok=True round 16 gap 0 
2026-11-29T16:45:22.055Z win2 click-move 364 ms ok=True round 16 gap 0 
2026-11-29T16:45:31.262Z inactive locator-query 275 ms ok=True round 20 gap 3000 
2026-11-29T16:45:31.725Z inactive click-move 417 ms ok=True round 20 gap 3000 
2026-11-29T16:45:32.056Z win2 evaluate 331 ms ok=True round 20 gap 3000 
2026-11-29T16:45:35.592Z win2 dom-query 3530 ms ok=True round 20 gap 3000 
2026-11-29T16:45:36.587Z win2 locator-query 995 ms ok=True round 20 gap 3000 
2026-11-29T16:45:36.938Z win2 locator-attr 350 ms ok=True round 20 gap 3000 
2026-11-29T16:45:37.263Z win2 click-move 326 ms ok=True round 20 gap 3000 
2026-11-29T16:45:38.835Z win2 click-move 418 ms ok=True round 21 gap 0 
2026-11-29T16:45:39.727Z inactive click-move 328 ms ok=True round 22 gap 50 
2026-11-29T16:45:42.376Z win2 click-move 554 ms ok=True round 23 gap 250 
2026-11-29T16:45:50.881Z win2 click-move 309 ms ok=True round 26 gap 0 
2026-11-29T16:45:52.328Z win2 locator-attr 349 ms ok=True round 27 gap 50 
2026-11-29T16:45:53.564Z inactive click-move 260 ms ok=True round 28 gap 250 
2026-11-29T16:45:56.292Z inactive click-move 322 ms ok=True round 29 gap 1000 
2026-11-29T16:46:00.740Z inactive locator-query 255 ms ok=True round 30 gap 3000 
2026-11-29T16:46:04.259Z win2 locator-query 361 ms ok=True round 32 gap 50 
2026-11-29T16:46:05.862Z win2 evaluate 307 ms ok=True round 33 gap 250 
2026-11-29T16:46:15.764Z inactive click-move 414 ms ok=True round 37 gap 50 
2026-11-29T16:46:16.072Z win2 evaluate 308 ms ok=True round 37 gap 50 
2026-11-29T16:46:18.587Z win2 click-move 319 ms ok=True round 38 gap 250 
2026-11-29T16:46:26.781Z win2 click-move 457 ms ok=True round 41 gap 0 
2026-11-29T16:46:27.201Z inactive evaluate 330 ms ok=True round 42 gap 50 
2026-11-29T16:46:27.891Z inactive click-move 358 ms ok=True round 42 gap 50 
2026-11-29T16:46:28.756Z win2 click-move 319 ms ok=True round 42 gap 50 
2026-11-29T16:46:36.686Z inactive click-move 328 ms ok=True round 45 gap 3000 
2026-11-29T16:46:37.438Z win2 click-move 326 ms ok=True round 45 gap 3000 
2026-11-29T16:46:40.781Z win2 click-move 342 ms ok=True round 47 gap 50 
2026-11-29T16:46:42.708Z win2 click-move 251 ms ok=True round 48 gap 250 
2026-11-29T16:46:45.387Z win2 click-move 332 ms ok=True round 49 gap 1000 
2026-11-29T16:46:50.540Z inactive locator-attr 292 ms ok=True round 51 gap 0 
2026-11-29T16:46:50.878Z inactive click-move 337 ms ok=True round 51 gap 0 
2026-11-29T16:46:54.144Z inactive locator-attr 255 ms ok=True round 53 gap 250 
2026-11-29T16:46:54.489Z inactive click-move 345 ms ok=True round 53 gap 250 
2026-11-29T16:46:55.521Z win2 click-move 339 ms ok=True round 53 gap 250 
2026-11-29T16:47:03.636Z inactive click-move 475 ms ok=True round 56 gap 0 
2026-11-29T16:47:04.206Z win2 locator-query 253 ms ok=True round 56 gap 0 
2026-11-29T16:47:07.222Z inactive click-move 336 ms ok=True round 58 gap 250 
2026-11-29T16:47:18.439Z inactive frames-2 446 ms ok=True round 1 gap 0 
2026-11-29T16:47:18.755Z inactive wheel 315 ms ok=True round 1 gap 0 
2026-11-29T16:47:19.094Z inactive screenshot 339 ms ok=True round 1 gap 0 
2026-11-29T16:47:19.408Z win2 frames-2 314 ms ok=True round 1 gap 0 
2026-11-29T16:47:19.806Z win2 wheel 398 ms ok=True round 1 gap 0 
2026-11-29T16:47:20.242Z win2 screenshot 436 ms ok=True round 1 gap 0 
2026-11-29T16:47:23.784Z inactive screenshot 398 ms ok=True round 2 gap 0 
2026-11-29T16:47:24.347Z win2 wheel 324 ms ok=True round 2 gap 0 
2026-11-29T16:47:24.665Z win2 screenshot 318 ms ok=True round 2 gap 0 
2026-11-29T16:47:25.243Z inactive wheel 338 ms ok=True round 3 gap 0 
2026-11-29T16:47:25.543Z inactive screenshot 300 ms ok=True round 3 gap 0 
2026-11-29T16:47:25.890Z win2 frames-2 346 ms ok=True round 3 gap 0 
2026-11-29T16:47:26.189Z win2 wheel 299 ms ok=True round 3 gap 0 
2026-11-29T16:47:26.455Z win2 screenshot 265 ms ok=True round 3 gap 0 
2026-11-29T16:47:27.296Z inactive frames-2 782 ms ok=True round 4 gap 0 
2026-11-29T16:47:27.736Z inactive wheel 440 ms ok=True round 4 gap 0 
2026-11-29T16:47:28.205Z inactive screenshot 468 ms ok=True round 4 gap 0 
2026-11-29T16:47:29.226Z inactive frames-2 274 ms ok=True round 5 gap 0 
2026-11-29T16:47:29.682Z inactive screenshot 255 ms ok=True round 5 gap 0 
2026-11-29T16:47:30.083Z win2 frames-2 400 ms ok=True round 5 gap 0 
2026-11-29T16:47:30.552Z win2 wheel 469 ms ok=True round 5 gap 0 
2026-11-29T16:47:30.842Z win2 screenshot 290 ms ok=True round 5 gap 0 
2026-11-29T16:47:31.637Z inactive wheel 550 ms ok=True round 6 gap 0 
2026-11-29T16:47:32.387Z win2 wheel 335 ms ok=True round 6 gap 0 
2026-11-29T16:47:32.729Z win2 screenshot 342 ms ok=True round 6 gap 0 
