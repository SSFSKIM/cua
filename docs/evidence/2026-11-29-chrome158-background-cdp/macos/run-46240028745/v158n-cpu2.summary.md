# v158n-cpu2 (Google Chrome for Testing 158.0.8127.88, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.5 | 2.4 | 2.8 | 2.8 | 0 | 0 |
| active | dom-query | 25 | 0 | 0.9 | 1.6 | 4.6 | 4.6 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.3 | 2.6 | 6.4 | 6.4 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.7 | 1.7 | 2.0 | 2.0 | 0 | 0 |
| active | click-move | 25 | 0 | 1.2 | 2.3 | 3.8 | 3.8 | 0 | 0 |
| active | click-press | 25 | 0 | 1.1 | 2.6 | 4.2 | 4.2 | 0 | 0 |
| active | click-release | 25 | 0 | 1.1 | 2.9 | 4.1 | 4.1 | 0 | 0 |
| active | click-verify | 25 | 0 | 0.8 | 2.4 | 5.8 | 5.8 | 0 | 0 |
| active | frames-2 | 8 | 0 | 11.8 | 16.1 | 23.1 | 23.1 | 0 | 0 |
| active | wheel | 8 | 0 | 16.8 | 17.2 | 17.2 | 17.2 | 0 | 0 |
| active | screenshot | 8 | 0 | 44.2 | 54.1 | 137.5 | 137.5 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 96.1 | 148.9 | 819.5 | 819.5 | 1 | 0 |
| inactive | dom-query | 25 | 0 | 104.4 | 109.1 | 213.8 | 213.8 | 0 | 0 |
| inactive | locator-query | 25 | 0 | 104.8 | 107.9 | 526.9 | 526.9 | 1 | 0 |
| inactive | locator-attr | 25 | 0 | 105.1 | 106.2 | 729.9 | 729.9 | 2 | 0 |
| inactive | click-move | 25 | 0 | 210.9 | 315.3 | 319.5 | 319.5 | 6 | 0 |
| inactive | click-press | 25 | 0 | 104.6 | 211.4 | 314.8 | 314.8 | 2 | 0 |
| inactive | click-release | 25 | 0 | 106.6 | 322.2 | 523.3 | 523.3 | 4 | 0 |
| inactive | click-verify | 25 | 0 | 104.5 | 210.7 | 312.8 | 312.8 | 2 | 0 |
| inactive | frames-2 | 8 | 0 | 220.5 | 233.3 | 668.4 | 668.4 | 1 | 0 |
| inactive | wheel | 8 | 0 | 319.9 | 417.8 | 523.8 | 523.8 | 6 | 0 |
| inactive | screenshot | 8 | 0 | 237.4 | 266.5 | 363.9 | 363.9 | 3 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 4, 21, 38, 54, 71] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 16 | [623, 934, 934, 935, 1141, 1141] | 10 | 2495 |
| after-rounds | active | visible | True | 120 | [0, 5, 22, 38, 55, 72] | 40 | 2005 |
| after-rounds | inactive | visible | True | 14 | [111, 113, 216, 218, 325, 326] | 8 | 4106 |
| frame-round-1 | active | visible | True | 122 | [0, 12, 29, 45, 62, 78] | 40 | 2012 |
| frame-round-1 | inactive | visible | True | 23 | [105, 105, 213, 424, 631, 740] | 15 | 2023 |
| frame-round-8 | active | visible | True | 122 | [0, 6, 23, 40, 56, 73] | 40 | 2007 |
| frame-round-8 | inactive | visible | True | 33 | [108, 217, 217, 321, 321, 428] | 17 | 2053 |
visibility log active: [[27, 'visible']] lifecycle []
visibility log inactive: [[16, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:12:12.471Z inactive evaluate 819 ms ok=True round 1 gap 0 
2026-11-29T08:12:13.104Z inactive locator-query 527 ms ok=True round 1 gap 0 
2026-11-29T08:12:13.834Z inactive locator-attr 730 ms ok=True round 1 gap 0 
2026-11-29T08:12:14.359Z inactive click-press 314 ms ok=True round 1 gap 0 
2026-11-29T08:12:14.670Z inactive click-release 311 ms ok=True round 1 gap 0 
2026-11-29T08:12:19.052Z inactive click-move 315 ms ok=True round 4 gap 1000 
2026-11-29T08:12:23.101Z inactive click-move 318 ms ok=True round 5 gap 3000 
2026-11-29T08:12:23.623Z inactive click-verify 311 ms ok=True round 5 gap 3000 
2026-11-29T08:12:24.460Z inactive click-move 315 ms ok=True round 6 gap 0 
2026-11-29T08:12:27.025Z inactive click-move 315 ms ok=True round 8 gap 250 
2026-11-29T08:12:34.016Z inactive locator-attr 311 ms ok=True round 11 gap 0 
2026-11-29T08:12:34.326Z inactive click-move 310 ms ok=True round 11 gap 0 
2026-11-29T08:12:34.849Z inactive click-verify 313 ms ok=True round 11 gap 0 
2026-11-29T08:12:43.077Z inactive click-press 315 ms ok=True round 15 gap 3000 
2026-11-29T08:12:44.132Z inactive click-move 319 ms ok=True round 16 gap 0 
2026-11-29T08:12:45.703Z inactive click-release 421 ms ok=True round 17 gap 50 
2026-11-29T08:12:49.151Z inactive click-release 322 ms ok=True round 19 gap 1000 
2026-11-29T08:12:55.531Z inactive click-release 523 ms ok=True round 22 gap 50 
2026-11-29T08:13:08.351Z inactive frames-2 668 ms ok=True round 1 gap 0 
2026-11-29T08:13:08.766Z inactive wheel 415 ms ok=True round 1 gap 0 
2026-11-29T08:13:09.130Z inactive screenshot 364 ms ok=True round 1 gap 0 
2026-11-29T08:13:11.833Z inactive wheel 418 ms ok=True round 2 gap 0 
2026-11-29T08:13:12.568Z inactive wheel 320 ms ok=True round 3 gap 0 
2026-11-29T08:13:13.628Z inactive wheel 524 ms ok=True round 4 gap 0 
2026-11-29T08:13:14.630Z inactive screenshot 266 ms ok=True round 5 gap 0 
2026-11-29T08:13:15.239Z inactive wheel 315 ms ok=True round 6 gap 0 
2026-11-29T08:13:16.718Z inactive wheel 319 ms ok=True round 8 gap 0 
2026-11-29T08:13:16.969Z inactive screenshot 251 ms ok=True round 8 gap 0 
