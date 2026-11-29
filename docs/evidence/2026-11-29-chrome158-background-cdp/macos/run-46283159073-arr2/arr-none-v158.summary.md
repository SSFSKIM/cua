# arr-none-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 1.7 | 39.4 | 44.8 | 46.8 | 0 | 0 |
| active | dom-query | 60 | 0 | 0.9 | 38.1 | 44.9 | 49.1 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.0 | 44.3 | 48.9 | 49.3 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 4.5 | 13.1 | 49.0 | 0 | 0 |
| active | click-move | 60 | 0 | 0.9 | 1.6 | 18.6 | 24.9 | 0 | 0 |
| active | frames-2 | 6 | 0 | 9.0 | 18.9 | 49.8 | 49.8 | 0 | 0 |
| active | wheel | 6 | 0 | 17.5 | 19.9 | 55.0 | 55.0 | 0 | 0 |
| active | screenshot | 6 | 0 | 98.2 | 114.5 | 439.6 | 439.6 | 1 | 0 |
| inactive | evaluate | 60 | 0 | 86.3 | 201.5 | 347.0 | 971.6 | 3 | 0 |
| inactive | dom-query | 60 | 0 | 118.4 | 206.5 | 229.7 | 929.4 | 1 | 0 |
| inactive | locator-query | 60 | 0 | 117.2 | 218.3 | 309.7 | 356.7 | 3 | 0 |
| inactive | locator-attr | 60 | 0 | 109.3 | 138.5 | 338.9 | 627.9 | 3 | 0 |
| inactive | click-move | 60 | 0 | 230.4 | 358.8 | 523.0 | 1594.3 | 20 | 1 |
| inactive | frames-2 | 6 | 0 | 262.7 | 437.2 | 466.6 | 466.6 | 4 | 0 |
| inactive | wheel | 6 | 0 | 330.2 | 420.0 | 443.8 | 443.8 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 308.2 | 412.0 | 695.1 | 695.1 | 5 | 0 |
| win2 | evaluate | 60 | 0 | 24.7 | 38.1 | 45.0 | 49.2 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 1.0 | 38.3 | 41.1 | 44.5 | 0 | 0 |
| win2 | locator-query | 60 | 0 | 1.1 | 13.4 | 29.1 | 45.6 | 0 | 0 |
| win2 | locator-attr | 60 | 0 | 0.6 | 1.1 | 5.0 | 32.6 | 0 | 0 |
| win2 | click-move | 60 | 0 | 0.9 | 1.7 | 5.4 | 27.9 | 0 | 0 |
| win2 | frames-2 | 6 | 0 | 12.8 | 18.1 | 20.1 | 20.1 | 0 | 0 |
| win2 | wheel | 6 | 0 | 16.7 | 17.1 | 19.4 | 19.4 | 0 | 0 |
| win2 | screenshot | 6 | 0 | 41.5 | 44.3 | 57.0 | 57.0 | 0 | 0 |

window changes: none

screenshots by route, per cell: active screencast 6; inactive screencast 6; win2 screencast 6
two-frame waits cut at the 5 s cap, per cell: active 0/6, inactive 0/6, win2 0/6

arrangement none: held at every check: True
  after-arrange: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-round-1: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-rounds: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-frames: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
  after-press: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows); cover None; Chrome says win2's window is normal; on screen front to back: Google Chrome for Testing 980x630+44+75; Google Chrome for Testing 980x630+22+53
press test (none): the page saw the click: False; the arrangement after it: held=True (on screen front to back: the window in use 1, win2's 2 of 2 Chrome windows)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [1, 17, 33, 50, 71, 87] | 40 | 2004 |
| quiet-0 | win2 | visible | True | 121 | [1, 17, 34, 50, 71, 87] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 12 | [105, 105, 211, 525, 735, 1050] | 11 | 2006 |
| after-rounds | win2 | visible | True | 121 | [1, 13, 34, 53, 67, 84] | 40 | 2009 |
| after-rounds | active | visible | True | 121 | [1, 13, 34, 53, 67, 84] | 40 | 2009 |
| after-rounds | inactive | visible | True | 31 | [211, 314, 316, 420, 420, 526] | 17 | 2012 |
| frame-round-1 | win2 | visible | True | 121 | [8, 25, 41, 62, 78, 91] | 40 | 2012 |
| frame-round-1 | active | visible | True | 122 | [0, 8, 25, 41, 62, 78] | 40 | 2012 |
| frame-round-1 | inactive | visible | True | 24 | [0, 216, 216, 216, 329, 437] | 16 | 2065 |
| frame-round-6 | active | visible | True | 121 | [0, 5, 22, 38, 55, 72] | 40 | 2005 |
| frame-round-6 | win2 | visible | True | 122 | [0, 21, 38, 55, 72, 72] | 40 | 2008 |
| frame-round-6 | inactive | visible | True | 33 | [103, 104, 211, 315, 315, 418] | 19 | 2078 |
visibility log win2: [[37, 'visible']] lifecycle []
visibility log active: [[140, 'visible']] lifecycle []
visibility log inactive: [[25, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:29:37.071Z inactive locator-attr 628 ms ok=True round 1 gap 0 
2026-11-29T16:29:38.761Z inactive click-move 338 ms ok=True round 3 gap 250 
2026-11-29T16:29:40.647Z inactive click-move 324 ms ok=True round 4 gap 1000 
2026-11-29T16:29:52.617Z inactive click-move 393 ms ok=True round 10 gap 3000 
2026-11-29T16:30:00.544Z inactive click-move 311 ms ok=True round 15 gap 3000 
2026-11-29T16:30:10.230Z inactive click-move 1594 ms ok=True round 21 gap 0 
2026-11-29T16:30:11.383Z inactive evaluate 972 ms ok=True round 22 gap 50 
2026-11-29T16:30:12.313Z inactive dom-query 929 ms ok=True round 22 gap 50 
2026-11-29T16:30:12.728Z inactive locator-attr 313 ms ok=True round 22 gap 50 
2026-11-29T16:30:13.147Z inactive click-move 418 ms ok=True round 22 gap 50 
2026-11-29T16:30:27.607Z inactive click-move 458 ms ok=True round 30 gap 3000 
2026-11-29T16:30:28.356Z inactive locator-attr 339 ms ok=True round 31 gap 0 
2026-11-29T16:30:30.653Z inactive click-move 357 ms ok=True round 33 gap 250 
2026-11-29T16:30:32.566Z inactive click-move 265 ms ok=True round 34 gap 1000 
2026-11-29T16:30:38.981Z inactive click-move 342 ms ok=True round 38 gap 250 
2026-11-29T16:30:40.880Z inactive click-move 315 ms ok=True round 39 gap 1000 
2026-11-29T16:30:45.799Z inactive click-move 523 ms ok=True round 41 gap 0 
2026-11-29T16:30:53.113Z inactive click-move 332 ms ok=True round 45 gap 3000 
2026-11-29T16:30:53.916Z inactive click-move 338 ms ok=True round 46 gap 0 
2026-11-29T16:30:54.827Z inactive click-move 359 ms ok=True round 47 gap 50 
2026-11-29T16:30:55.759Z inactive locator-query 357 ms ok=True round 48 gap 250 
2026-11-29T16:30:56.190Z inactive click-move 337 ms ok=True round 48 gap 250 
2026-11-29T16:31:04.476Z inactive locator-query 265 ms ok=True round 53 gap 250 
2026-11-29T16:31:10.294Z inactive click-move 330 ms ok=True round 55 gap 3000 
2026-11-29T16:31:10.715Z inactive evaluate 324 ms ok=True round 56 gap 0 
2026-11-29T16:31:11.357Z inactive click-move 316 ms ok=True round 56 gap 0 
2026-11-29T16:31:15.475Z inactive click-move 390 ms ok=True round 59 gap 1000 
2026-11-29T16:31:18.886Z inactive evaluate 347 ms ok=True round 60 gap 3000 
2026-11-29T16:31:19.301Z inactive locator-query 310 ms ok=True round 60 gap 3000 
2026-11-29T16:31:19.848Z inactive click-move 346 ms ok=True round 60 gap 3000 
2026-11-29T16:31:22.540Z active screenshot 440 ms ok=True round 1 gap 0 
2026-11-29T16:31:22.803Z inactive frames-2 263 ms ok=True round 1 gap 0 
2026-11-29T16:31:23.151Z inactive wheel 343 ms ok=True round 1 gap 0 
2026-11-29T16:31:23.460Z inactive screenshot 308 ms ok=True round 1 gap 0 
2026-11-29T16:31:26.271Z inactive wheel 330 ms ok=True round 2 gap 0 
2026-11-29T16:31:26.966Z inactive screenshot 695 ms ok=True round 2 gap 0 
2026-11-29T16:31:27.644Z inactive frames-2 467 ms ok=True round 3 gap 0 
2026-11-29T16:31:27.973Z inactive wheel 329 ms ok=True round 3 gap 0 
2026-11-29T16:31:28.240Z inactive screenshot 267 ms ok=True round 3 gap 0 
2026-11-29T16:31:29.035Z inactive wheel 420 ms ok=True round 4 gap 0 
2026-11-29T16:31:29.359Z inactive screenshot 323 ms ok=True round 4 gap 0 
2026-11-29T16:31:30.005Z inactive frames-2 437 ms ok=True round 5 gap 0 
2026-11-29T16:31:30.449Z inactive wheel 444 ms ok=True round 5 gap 0 
2026-11-29T16:31:30.862Z inactive screenshot 412 ms ok=True round 5 gap 0 
2026-11-29T16:31:31.504Z inactive frames-2 426 ms ok=True round 6 gap 0 
2026-11-29T16:31:31.834Z inactive wheel 329 ms ok=True round 6 gap 0 
