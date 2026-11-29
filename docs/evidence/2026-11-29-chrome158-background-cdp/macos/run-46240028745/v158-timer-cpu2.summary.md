# v158-timer-cpu2 (Google Chrome for Testing 158.0.8127.36, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.4 | 2.1 | 2.8 | 2.8 | 0 | 0 |
| active | dom-query | 25 | 0 | 0.8 | 1.1 | 2.4 | 2.4 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.2 | 1.6 | 2.0 | 2.0 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.7 | 1.0 | 1.5 | 1.5 | 0 | 0 |
| active | click-move | 25 | 0 | 1.0 | 2.0 | 4.6 | 4.6 | 0 | 0 |
| active | click-press | 25 | 0 | 1.0 | 2.8 | 3.8 | 3.8 | 0 | 0 |
| active | click-release | 25 | 0 | 0.9 | 2.0 | 2.3 | 2.3 | 0 | 0 |
| active | click-verify | 25 | 0 | 0.7 | 1.4 | 2.6 | 2.6 | 0 | 0 |
| active | frames-2 | 8 | 0 | 10.6 | 11.8 | 19.1 | 19.1 | 0 | 0 |
| active | wheel | 8 | 0 | 18.1 | 18.6 | 19.7 | 19.7 | 0 | 0 |
| active | screenshot | 8 | 0 | 43.2 | 54.3 | 103.4 | 103.4 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 92.3 | 189.3 | 202.4 | 202.4 | 0 | 0 |
| inactive | dom-query | 25 | 0 | 103.8 | 108.9 | 214.9 | 214.9 | 0 | 0 |
| inactive | locator-query | 25 | 0 | 104.9 | 210.5 | 214.6 | 214.6 | 0 | 0 |
| inactive | locator-attr | 25 | 0 | 104.6 | 210.1 | 212.2 | 212.2 | 0 | 0 |
| inactive | click-move | 25 | 0 | 212.4 | 318.5 | 422.4 | 422.4 | 10 | 0 |
| inactive | click-press | 25 | 0 | 105.0 | 205.9 | 209.3 | 209.3 | 0 | 0 |
| inactive | click-release | 25 | 0 | 208.8 | 316.4 | 419.2 | 419.2 | 5 | 0 |
| inactive | click-verify | 25 | 0 | 103.8 | 107.9 | 425.0 | 425.0 | 1 | 0 |
| inactive | frames-2 | 8 | 0 | 229.3 | 351.9 | 5273.3 | 5273.3 | 2 | 1 |
| inactive | wheel | 8 | 0 | 212.8 | 415.0 | 418.6 | 418.6 | 3 | 0 |
| inactive | screenshot | 8 | 0 | 320.0 | 334.9 | 342.5 | 342.5 | 4 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [0, 9, 26, 43, 59, 76] | 40 | 2006 |
| quiet-0 | inactive | visible | True | 18 | [103, 103, 211, 211, 526, 943] | 11 | 2094 |
| after-rounds | active | visible | True | 122 | [0, 4, 21, 37, 54, 71] | 40 | 2004 |
| after-rounds | inactive | visible | True | 35 | [105, 105, 209, 315, 317, 317] | 19 | 2108 |
| frame-round-1 | active | visible | True | 122 | [0, 10, 27, 44, 61, 77] | 40 | 2011 |
| frame-round-1 | inactive | visible | True | 30 | [209, 209, 314, 314, 418, 418] | 18 | 2001 |
| frame-round-8 | active | visible | True | 122 | [0, 4, 21, 37, 54, 71] | 40 | 2004 |
| frame-round-8 | inactive | visible | True | 31 | [106, 107, 212, 212, 316, 316] | 19 | 2031 |
visibility log active: [[16, 'visible']] lifecycle []
visibility log inactive: [[21, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:15:48.953Z inactive click-move 419 ms ok=True round 2 gap 50 
2026-11-29T08:15:50.422Z inactive click-move 316 ms ok=True round 3 gap 250 
2026-11-29T08:15:50.839Z inactive click-release 311 ms ok=True round 3 gap 250 
2026-11-29T08:15:57.963Z inactive click-release 318 ms ok=True round 6 gap 0 
2026-11-29T08:15:59.961Z inactive click-move 317 ms ok=True round 8 gap 250 
2026-11-29T08:16:02.328Z inactive click-move 312 ms ok=True round 9 gap 1000 
2026-11-29T08:16:06.477Z inactive click-move 316 ms ok=True round 10 gap 3000 
2026-11-29T08:16:06.999Z inactive click-release 419 ms ok=True round 10 gap 3000 
2026-11-29T08:16:07.942Z inactive click-move 315 ms ok=True round 11 gap 0 
2026-11-29T08:16:09.734Z inactive click-verify 425 ms ok=True round 12 gap 50 
2026-11-29T08:16:12.846Z inactive click-move 314 ms ok=True round 14 gap 1000 
2026-11-29T08:16:17.011Z inactive click-move 319 ms ok=True round 15 gap 3000 
2026-11-29T08:16:19.435Z inactive click-release 316 ms ok=True round 17 gap 50 
2026-11-29T08:16:27.690Z inactive click-move 312 ms ok=True round 21 gap 0 
2026-11-29T08:16:28.107Z inactive click-release 311 ms ok=True round 21 gap 0 
2026-11-29T08:16:30.519Z inactive click-move 422 ms ok=True round 23 gap 250 
2026-11-29T08:16:44.748Z inactive frames-2 5273 ms ok=True round 1 gap 0 
2026-11-29T08:16:45.163Z inactive wheel 415 ms ok=True round 1 gap 0 
2026-11-29T08:16:48.103Z inactive wheel 317 ms ok=True round 2 gap 0 
2026-11-29T08:16:48.439Z inactive screenshot 335 ms ok=True round 2 gap 0 
2026-11-29T08:16:50.507Z inactive wheel 419 ms ok=True round 5 gap 0 
2026-11-29T08:16:51.555Z inactive screenshot 320 ms ok=True round 6 gap 0 
2026-11-29T08:16:52.395Z inactive screenshot 324 ms ok=True round 7 gap 0 
2026-11-29T08:16:52.810Z inactive frames-2 352 ms ok=True round 8 gap 0 
2026-11-29T08:16:53.362Z inactive screenshot 342 ms ok=True round 8 gap 0 
