# v158n-timer-cpu2 (Google Chrome for Testing 158.0.8127.88, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.6 | 2.4 | 3.0 | 3.0 | 0 | 0 |
| active | dom-query | 25 | 0 | 1.1 | 1.4 | 1.6 | 1.6 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.4 | 2.2 | 3.7 | 3.7 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.8 | 1.6 | 1.7 | 1.7 | 0 | 0 |
| active | click-move | 25 | 0 | 1.2 | 1.7 | 2.6 | 2.6 | 0 | 0 |
| active | click-press | 25 | 0 | 1.2 | 2.1 | 10.4 | 10.4 | 0 | 0 |
| active | click-release | 25 | 0 | 0.9 | 2.8 | 3.6 | 3.6 | 0 | 0 |
| active | click-verify | 25 | 0 | 0.8 | 3.7 | 5.3 | 5.3 | 0 | 0 |
| active | frames-2 | 8 | 0 | 12.2 | 15.8 | 16.4 | 16.4 | 0 | 0 |
| active | wheel | 8 | 0 | 17.1 | 17.6 | 18.0 | 18.0 | 0 | 0 |
| active | screenshot | 8 | 0 | 45.6 | 55.2 | 120.4 | 120.4 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 91.8 | 149.3 | 202.8 | 202.8 | 0 | 0 |
| inactive | dom-query | 25 | 0 | 106.2 | 213.3 | 313.6 | 313.6 | 1 | 0 |
| inactive | locator-query | 25 | 0 | 104.8 | 218.6 | 314.3 | 314.3 | 2 | 0 |
| inactive | locator-attr | 25 | 0 | 104.4 | 105.8 | 624.7 | 624.7 | 1 | 0 |
| inactive | click-move | 25 | 0 | 214.1 | 429.8 | 521.7 | 521.7 | 9 | 0 |
| inactive | click-press | 25 | 0 | 105.8 | 211.4 | 313.6 | 313.6 | 1 | 0 |
| inactive | click-release | 25 | 0 | 107.4 | 308.9 | 319.5 | 319.5 | 3 | 0 |
| inactive | click-verify | 25 | 0 | 104.5 | 202.1 | 210.8 | 210.8 | 0 | 0 |
| inactive | frames-2 | 8 | 0 | 190.8 | 203.7 | 685.5 | 685.5 | 1 | 0 |
| inactive | wheel | 8 | 0 | 315.6 | 417.8 | 424.6 | 424.6 | 6 | 0 |
| inactive | screenshot | 8 | 0 | 251.7 | 359.9 | 364.8 | 364.8 | 4 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 5, 24, 38, 55, 72] | 40 | 2005 |
| quiet-0 | inactive | visible | True | 7 | [208, 522, 730, 833, 1041, 1354] | 8 | 2918 |
| after-rounds | active | visible | True | 120 | [0, 12, 29, 46, 62, 79] | 40 | 2013 |
| after-rounds | inactive | visible | True | 2 | [1363, 2825] | 3 | 2826 |
| frame-round-1 | active | visible | True | 121 | [0, 12, 29, 45, 62, 79] | 40 | 2000 |
| frame-round-1 | inactive | visible | True | 30 | [104, 105, 210, 210, 313, 313] | 18 | 2038 |
| frame-round-8 | active | visible | True | 121 | [0, 11, 28, 44, 61, 78] | 40 | 2011 |
| frame-round-8 | inactive | visible | True | 32 | [107, 107, 215, 215, 428, 533] | 19 | 2077 |
visibility log active: [[16, 'visible']] lifecycle []
visibility log inactive: [[17, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:14:11.501Z inactive locator-query 314 ms ok=True round 1 gap 0 
2026-11-29T08:14:12.126Z inactive locator-attr 625 ms ok=True round 1 gap 0 
2026-11-29T08:14:12.546Z inactive click-move 420 ms ok=True round 1 gap 0 
2026-11-29T08:14:15.015Z inactive click-move 316 ms ok=True round 3 gap 250 
2026-11-29T08:14:17.397Z inactive click-move 430 ms ok=True round 4 gap 1000 
2026-11-29T08:14:21.553Z inactive click-move 313 ms ok=True round 5 gap 3000 
2026-11-29T08:14:22.811Z inactive click-move 318 ms ok=True round 6 gap 0 
2026-11-29T08:14:31.133Z inactive locator-query 313 ms ok=True round 10 gap 3000 
2026-11-29T08:14:33.008Z inactive click-move 522 ms ok=True round 11 gap 0 
2026-11-29T08:14:33.434Z inactive click-release 320 ms ok=True round 11 gap 0 
2026-11-29T08:14:35.705Z inactive click-move 321 ms ok=True round 13 gap 250 
2026-11-29T08:14:38.083Z inactive click-press 314 ms ok=True round 14 gap 1000 
2026-11-29T08:14:44.637Z inactive click-release 309 ms ok=True round 17 gap 50 
2026-11-29T08:14:52.458Z inactive dom-query 314 ms ok=True round 21 gap 0 
2026-11-29T08:14:55.160Z inactive click-move 311 ms ok=True round 23 gap 250 
2026-11-29T08:15:01.475Z inactive click-move 431 ms ok=True round 25 gap 3000 
2026-11-29T08:15:02.001Z inactive click-release 314 ms ok=True round 25 gap 3000 
2026-11-29T08:15:07.218Z inactive frames-2 686 ms ok=True round 1 gap 0 
2026-11-29T08:15:07.528Z inactive wheel 310 ms ok=True round 1 gap 0 
2026-11-29T08:15:07.780Z inactive screenshot 252 ms ok=True round 1 gap 0 
2026-11-29T08:15:10.719Z inactive wheel 316 ms ok=True round 2 gap 0 
2026-11-29T08:15:12.293Z inactive wheel 418 ms ok=True round 4 gap 0 
2026-11-29T08:15:13.137Z inactive wheel 425 ms ok=True round 5 gap 0 
2026-11-29T08:15:13.870Z inactive wheel 317 ms ok=True round 6 gap 0 
2026-11-29T08:15:14.230Z inactive screenshot 360 ms ok=True round 6 gap 0 
2026-11-29T08:15:14.810Z inactive wheel 315 ms ok=True round 7 gap 0 
2026-11-29T08:15:15.160Z inactive screenshot 350 ms ok=True round 7 gap 0 
2026-11-29T08:15:16.014Z inactive screenshot 365 ms ok=True round 8 gap 0 
