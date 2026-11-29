# v157-timer-cpu2 (Google Chrome for Testing 157.0.8103.78, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.3 | 1.9 | 2.6 | 2.6 | 0 | 0 |
| active | dom-query | 25 | 0 | 0.8 | 1.1 | 1.4 | 1.4 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.1 | 1.6 | 2.3 | 2.3 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.6 | 0.8 | 1.1 | 1.1 | 0 | 0 |
| active | click-move | 25 | 0 | 0.9 | 1.4 | 2.0 | 2.0 | 0 | 0 |
| active | click-press | 25 | 0 | 1.0 | 1.5 | 6.0 | 6.0 | 0 | 0 |
| active | click-release | 25 | 0 | 0.8 | 1.0 | 3.5 | 3.5 | 0 | 0 |
| active | click-verify | 25 | 0 | 0.6 | 0.7 | 1.6 | 1.6 | 0 | 0 |
| active | frames-2 | 8 | 0 | 17.6 | 19.1 | 34.7 | 34.7 | 0 | 0 |
| active | wheel | 8 | 0 | 17.0 | 17.6 | 33.2 | 33.2 | 0 | 0 |
| active | screenshot | 8 | 0 | 45.0 | 50.8 | 119.6 | 119.6 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 95.1 | 210.2 | 311.3 | 311.3 | 2 | 0 |
| inactive | dom-query | 25 | 0 | 105.3 | 108.1 | 310.8 | 310.8 | 1 | 0 |
| inactive | locator-query | 25 | 0 | 106.0 | 208.9 | 215.5 | 215.5 | 0 | 0 |
| inactive | locator-attr | 25 | 0 | 104.2 | 207.9 | 214.3 | 214.3 | 0 | 0 |
| inactive | click-move | 25 | 0 | 213.0 | 315.2 | 427.9 | 427.9 | 8 | 0 |
| inactive | click-press | 25 | 0 | 105.5 | 214.2 | 314.1 | 314.1 | 1 | 0 |
| inactive | click-release | 25 | 0 | 205.8 | 312.1 | 319.5 | 319.5 | 3 | 0 |
| inactive | click-verify | 25 | 0 | 104.0 | 208.8 | 312.3 | 312.3 | 1 | 0 |
| inactive | frames-2 | 8 | 0 | 258.1 | 366.6 | 506.2 | 506.2 | 4 | 0 |
| inactive | wheel | 8 | 0 | 318.8 | 429.1 | 3864.3 | 3864.3 | 6 | 1 |
| inactive | screenshot | 8 | 0 | 253.8 | 329.9 | 743.0 | 743.0 | 5 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 94 | [0, 22, 39, 56, 89, 106] | 40 | 2006 |
| quiet-0 | inactive | visible | True | 13 | [211, 314, 416, 624, 625, 625] | 9 | 2400 |
| after-rounds | active | visible | True | 113 | [0, 5, 22, 39, 55, 72] | 40 | 2005 |
| after-rounds | inactive | visible | True | 33 | [215, 319, 319, 423, 423, 533] | 18 | 2045 |
| frame-round-1 | active | visible | True | 110 | [0, 12, 28, 45, 62, 78] | 40 | 2012 |
| frame-round-1 | inactive | visible | True | 30 | [104, 208, 209, 417, 526, 635] | 18 | 2040 |
| frame-round-8 | active | visible | True | 104 | [0, 16, 32, 49, 67, 99] | 40 | 2008 |
| frame-round-8 | inactive | visible | True | 30 | [107, 213, 213, 316, 421, 421] | 18 | 2032 |
visibility log active: [[11, 'visible']] lifecycle []
visibility log inactive: [[11, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:14:23.431Z inactive evaluate 294 ms ok=True round 1 gap 0 
2026-11-29T08:14:24.262Z inactive click-move 307 ms ok=True round 1 gap 0 
2026-11-29T08:14:24.781Z inactive click-release 312 ms ok=True round 1 gap 0 
2026-11-29T08:14:29.252Z inactive click-move 428 ms ok=True round 4 gap 1000 
2026-11-29T08:14:36.892Z inactive click-move 313 ms ok=True round 8 gap 250 
2026-11-29T08:14:46.131Z inactive evaluate 311 ms ok=True round 13 gap 250 
2026-11-29T08:14:46.442Z inactive dom-query 311 ms ok=True round 13 gap 250 
2026-11-29T08:14:46.968Z inactive click-move 315 ms ok=True round 13 gap 250 
2026-11-29T08:14:53.296Z inactive click-move 315 ms ok=True round 15 gap 3000 
2026-11-29T08:14:55.402Z inactive click-press 314 ms ok=True round 17 gap 50 
2026-11-29T08:14:56.605Z inactive click-move 313 ms ok=True round 18 gap 250 
2026-11-29T08:14:59.089Z inactive click-release 320 ms ok=True round 19 gap 1000 
2026-11-29T08:15:04.536Z inactive click-release 313 ms ok=True round 21 gap 0 
2026-11-29T08:15:06.735Z inactive click-move 312 ms ok=True round 23 gap 250 
2026-11-29T08:15:07.360Z inactive click-verify 312 ms ok=True round 23 gap 250 
2026-11-29T08:15:13.166Z inactive click-move 324 ms ok=True round 25 gap 3000 
2026-11-29T08:15:16.254Z inactive frames-2 258 ms ok=True round 1 gap 0 
2026-11-29T08:15:20.119Z inactive wheel 3864 ms ok=True round 1 gap 0 
2026-11-29T08:15:20.862Z inactive screenshot 743 ms ok=True round 1 gap 0 
2026-11-29T08:15:23.527Z inactive frames-2 367 ms ok=True round 2 gap 0 
2026-11-29T08:15:24.364Z inactive frames-2 309 ms ok=True round 3 gap 0 
2026-11-29T08:15:24.794Z inactive wheel 429 ms ok=True round 3 gap 0 
2026-11-29T08:15:25.124Z inactive screenshot 330 ms ok=True round 3 gap 0 
2026-11-29T08:15:25.668Z inactive wheel 314 ms ok=True round 4 gap 0 
2026-11-29T08:15:25.923Z inactive screenshot 255 ms ok=True round 4 gap 0 
2026-11-29T08:15:26.517Z inactive frames-2 506 ms ok=True round 5 gap 0 
2026-11-29T08:15:27.471Z inactive wheel 319 ms ok=True round 6 gap 0 
2026-11-29T08:15:27.724Z inactive screenshot 253 ms ok=True round 6 gap 0 
2026-11-29T08:15:28.312Z inactive wheel 310 ms ok=True round 7 gap 0 
2026-11-29T08:15:28.566Z inactive screenshot 254 ms ok=True round 7 gap 0 
2026-11-29T08:15:29.266Z inactive wheel 422 ms ok=True round 8 gap 0 
