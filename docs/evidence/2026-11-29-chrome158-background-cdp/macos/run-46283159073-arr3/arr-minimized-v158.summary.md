# arr-minimized-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 987 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 60 | 0 | 13.4 | 41.6 | 45.5 | 46.6 | 0 | 0 |
| active | dom-query | 60 | 0 | 1.1 | 39.0 | 44.3 | 48.7 | 0 | 0 |
| active | locator-query | 60 | 0 | 1.1 | 19.4 | 45.3 | 45.8 | 0 | 0 |
| active | locator-attr | 60 | 0 | 0.7 | 1.0 | 2.2 | 41.0 | 0 | 0 |
| active | click-move | 60 | 0 | 0.9 | 1.3 | 2.3 | 47.5 | 0 | 0 |
| active | frames-2 | 6 | 0 | 11.4 | 14.0 | 54.6 | 54.6 | 0 | 0 |
| active | wheel | 6 | 0 | 16.7 | 16.9 | 50.7 | 50.7 | 0 | 0 |
| active | screenshot | 6 | 0 | 42.0 | 43.6 | 95.2 | 95.2 | 0 | 0 |
| inactive | evaluate | 60 | 0 | 63.2 | 112.7 | 162.9 | 171.7 | 0 | 0 |
| inactive | dom-query | 60 | 0 | 118.0 | 127.8 | 236.8 | 377.8 | 1 | 0 |
| inactive | locator-query | 60 | 0 | 113.8 | 191.2 | 231.8 | 258.8 | 1 | 0 |
| inactive | locator-attr | 60 | 0 | 102.6 | 126.6 | 200.3 | 206.5 | 0 | 0 |
| inactive | click-move | 60 | 0 | 218.4 | 312.5 | 329.1 | 389.2 | 9 | 0 |
| inactive | frames-2 | 6 | 0 | 200.5 | 307.5 | 311.9 | 311.9 | 2 | 0 |
| inactive | wheel | 6 | 0 | 328.4 | 439.7 | 450.9 | 450.9 | 6 | 0 |
| inactive | screenshot | 6 | 0 | 300.7 | 319.5 | 431.3 | 431.3 | 4 | 0 |
| win2 | evaluate | 60 | 0 | 106.1 | 121.0 | 195.7 | 225.9 | 0 | 0 |
| win2 | dom-query | 60 | 0 | 106.0 | 126.0 | 334.7 | 347.1 | 2 | 0 |
| win2 | locator-query | 60 | 0 | 109.3 | 133.5 | 234.9 | 620.1 | 1 | 0 |
| win2 | locator-attr | 60 | 0 | 103.5 | 165.0 | 310.1 | 3449.7 | 3 | 1 |
| win2 | click-move | 60 | 0 | 217.2 | 305.1 | 434.5 | 1059.9 | 10 | 1 |
| win2 | frames-2 | 6 | 0 | 232.0 | 349.1 | 540.2 | 540.2 | 3 | 0 |
| win2 | wheel | 6 | 0 | 316.8 | 416.5 | 431.2 | 431.2 | 4 | 0 |
| win2 | screenshot | 6 | 0 | 323.9 | 435.2 | 445.2 | 445.2 | 5 | 0 |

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
| quiet-0 | active | visible | True | 122 | [0, 3, 19, 36, 53, 69] | 40 | 2003 |
| quiet-0 | inactive | visible | True | 36 | [112, 112, 221, 221, 328, 328] | 19 | 2038 |
| quiet-0 | win2 | visible | True | 36 | [112, 112, 221, 221, 328, 328] | 19 | 2038 |
| after-rounds | active | visible | True | 122 | [0, 8, 25, 41, 61, 79] | 40 | 2008 |
| after-rounds | win2 | visible | True | 31 | [105, 106, 218, 218, 327, 439] | 19 | 2098 |
| after-rounds | inactive | visible | True | 31 | [105, 106, 217, 217, 327, 439] | 19 | 2098 |
| frame-round-1 | active | visible | True | 122 | [0, 1, 18, 35, 51, 68] | 40 | 2005 |
| frame-round-1 | win2 | visible | True | 30 | [0, 107, 107, 215, 215, 328] | 17 | 2084 |
| frame-round-1 | inactive | visible | True | 31 | [106, 107, 215, 215, 328, 328] | 17 | 2084 |
| frame-round-6 | active | visible | True | 122 | [0, 13, 29, 46, 64, 84] | 40 | 2013 |
| frame-round-6 | win2 | visible | True | 31 | [111, 111, 225, 225, 332, 441] | 17 | 2059 |
| frame-round-6 | inactive | visible | True | 32 | [111, 111, 223, 225, 332, 441] | 18 | 2059 |
visibility log active: [[109, 'visible']] lifecycle []
visibility log win2: [[9, 'visible']] lifecycle []
visibility log inactive: [[20, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:48:02.416Z inactive click-move 389 ms ok=True round 5 gap 3000 
2026-11-29T16:48:04.443Z win2 click-move 302 ms ok=True round 6 gap 0 
2026-11-29T16:48:14.777Z inactive click-move 313 ms ok=True round 11 gap 0 
2026-11-29T16:48:16.130Z inactive click-move 282 ms ok=True round 12 gap 50 
2026-11-29T16:48:16.903Z win2 click-move 325 ms ok=True round 12 gap 50 
2026-11-29T16:48:25.168Z win2 locator-attr 297 ms ok=True round 15 gap 3000 
2026-11-29T16:48:25.484Z win2 click-move 316 ms ok=True round 15 gap 3000 
2026-11-29T16:48:37.385Z inactive click-move 315 ms ok=True round 21 gap 0 
2026-11-29T16:48:40.807Z win2 dom-query 335 ms ok=True round 23 gap 250 
2026-11-29T16:48:41.427Z win2 locator-query 620 ms ok=True round 23 gap 250 
2026-11-29T16:48:44.882Z win2 locator-attr 3450 ms ok=True round 23 gap 250 
2026-11-29T16:48:45.942Z win2 click-move 1060 ms ok=True round 23 gap 250 
2026-11-29T16:48:55.271Z win2 click-move 435 ms ok=True round 27 gap 50 
2026-11-29T16:49:17.665Z inactive click-move 319 ms ok=True round 38 gap 250 
2026-11-29T16:49:18.535Z win2 click-move 427 ms ok=True round 38 gap 250 
2026-11-29T16:49:26.870Z inactive dom-query 378 ms ok=True round 42 gap 50 
2026-11-29T16:49:29.657Z win2 click-move 321 ms ok=True round 43 gap 250 
2026-11-29T16:49:35.651Z inactive click-move 276 ms ok=True round 45 gap 3000 
2026-11-29T16:49:37.900Z win2 click-move 305 ms ok=True round 46 gap 0 
2026-11-29T16:49:38.757Z inactive click-move 329 ms ok=True round 47 gap 50 
2026-11-29T16:49:41.013Z win2 click-move 302 ms ok=True round 48 gap 250 
2026-11-29T16:49:43.396Z win2 click-move 299 ms ok=True round 49 gap 1000 
2026-11-29T16:50:01.042Z inactive click-move 316 ms ok=True round 57 gap 50 
2026-11-29T16:50:02.768Z inactive click-move 329 ms ok=True round 58 gap 250 
2026-11-29T16:50:03.388Z win2 locator-attr 310 ms ok=True round 58 gap 250 
2026-11-29T16:50:05.209Z inactive locator-query 259 ms ok=True round 59 gap 1000 
2026-11-29T16:50:10.399Z win2 dom-query 347 ms ok=True round 60 gap 3000 
2026-11-29T16:50:13.898Z inactive wheel 321 ms ok=True round 1 gap 0 
2026-11-29T16:50:14.661Z win2 wheel 317 ms ok=True round 1 gap 0 
2026-11-29T16:50:14.927Z win2 screenshot 265 ms ok=True round 1 gap 0 
2026-11-29T16:50:17.732Z inactive wheel 417 ms ok=True round 2 gap 0 
2026-11-29T16:50:18.046Z inactive screenshot 314 ms ok=True round 2 gap 0 
2026-11-29T16:50:18.934Z win2 screenshot 435 ms ok=True round 2 gap 0 
2026-11-29T16:50:19.319Z inactive frames-2 312 ms ok=True round 3 gap 0 
2026-11-29T16:50:19.770Z inactive wheel 451 ms ok=True round 3 gap 0 
2026-11-29T16:50:20.071Z inactive screenshot 301 ms ok=True round 3 gap 0 
2026-11-29T16:50:20.401Z win2 frames-2 330 ms ok=True round 3 gap 0 
2026-11-29T16:50:20.722Z win2 wheel 321 ms ok=True round 3 gap 0 
2026-11-29T16:50:21.082Z win2 screenshot 359 ms ok=True round 3 gap 0 
2026-11-29T16:50:21.793Z inactive wheel 440 ms ok=True round 4 gap 0 
2026-11-29T16:50:22.225Z inactive screenshot 431 ms ok=True round 4 gap 0 
2026-11-29T16:50:22.873Z win2 wheel 417 ms ok=True round 4 gap 0 
2026-11-29T16:50:23.635Z inactive wheel 317 ms ok=True round 5 gap 0 
2026-11-29T16:50:24.230Z win2 frames-2 349 ms ok=True round 5 gap 0 
2026-11-29T16:50:24.661Z win2 wheel 431 ms ok=True round 5 gap 0 
2026-11-29T16:50:24.985Z win2 screenshot 324 ms ok=True round 5 gap 0 
2026-11-29T16:50:25.362Z inactive frames-2 308 ms ok=True round 6 gap 0 
2026-11-29T16:50:25.691Z inactive wheel 328 ms ok=True round 6 gap 0 
2026-11-29T16:50:26.010Z inactive screenshot 319 ms ok=True round 6 gap 0 
2026-11-29T16:50:26.551Z win2 frames-2 540 ms ok=True round 6 gap 0 
2026-11-29T16:50:27.199Z win2 screenshot 445 ms ok=True round 6 gap 0 
