# v158n-cpu1 (Google Chrome for Testing 158.0.8127.88, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 21.8 | 39.2 | 39.5 | 39.5 | 0 | 0 |
| active | dom-query | 25 | 0 | 2.4 | 40.7 | 42.4 | 42.4 | 0 | 0 |
| active | locator-query | 25 | 0 | 2.2 | 20.7 | 43.4 | 43.4 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.9 | 5.2 | 8.6 | 8.6 | 0 | 0 |
| active | click-move | 25 | 0 | 1.2 | 5.6 | 7.7 | 7.7 | 0 | 0 |
| active | click-press | 25 | 0 | 1.3 | 3.3 | 17.6 | 17.6 | 0 | 0 |
| active | click-release | 25 | 0 | 1.2 | 3.6 | 18.8 | 18.8 | 0 | 0 |
| active | click-verify | 25 | 0 | 1.2 | 2.9 | 18.9 | 18.9 | 0 | 0 |
| active | frames-2 | 8 | 0 | 14.4 | 25.3 | 67.8 | 67.8 | 0 | 0 |
| active | wheel | 8 | 0 | 18.1 | 29.8 | 44.5 | 44.5 | 0 | 0 |
| active | screenshot | 8 | 0 | 59.3 | 106.1 | 196.8 | 196.8 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 97.6 | 312.1 | 3700.6 | 3700.6 | 3 | 1 |
| inactive | dom-query | 25 | 0 | 125.8 | 413.9 | 857.1 | 857.1 | 5 | 0 |
| inactive | locator-query | 25 | 0 | 132.1 | 227.3 | 1095.8 | 1095.8 | 2 | 1 |
| inactive | locator-attr | 25 | 0 | 117.6 | 223.6 | 297.1 | 297.1 | 1 | 0 |
| inactive | click-move | 25 | 0 | 241.6 | 339.9 | 455.9 | 455.9 | 11 | 0 |
| inactive | click-press | 25 | 0 | 119.5 | 216.0 | 337.7 | 337.7 | 1 | 0 |
| inactive | click-release | 25 | 0 | 205.5 | 253.4 | 319.9 | 319.9 | 3 | 0 |
| inactive | click-verify | 25 | 0 | 109.5 | 225.1 | 687.5 | 687.5 | 1 | 0 |
| inactive | frames-2 | 8 | 0 | 323.2 | 483.4 | 487.5 | 487.5 | 5 | 0 |
| inactive | wheel | 8 | 0 | 312.6 | 455.2 | 671.3 | 671.3 | 5 | 0 |
| inactive | screenshot | 8 | 0 | 348.2 | 381.0 | 399.6 | 399.6 | 6 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 8, 25, 42, 60, 76] | 40 | 2012 |
| quiet-0 | inactive | visible | True | 1 | [1054] | 2 | 2007 |
| after-rounds | active | visible | True | 122 | [1, 4, 21, 38, 62, 75] | 40 | 2005 |
| after-rounds | inactive | visible | True | 34 | [105, 214, 214, 319, 319, 424] | 18 | 2105 |
| frame-round-1 | inactive | visible | True | 20 | [105, 217, 326, 433, 433, 540] | 15 | 2005 |
| frame-round-1 | active | visible | True | 122 | [0, 8, 25, 42, 59, 75] | 40 | 2009 |
| frame-round-8 | active | visible | True | 122 | [0, 10, 27, 43, 60, 77] | 40 | 2010 |
| frame-round-8 | inactive | visible | True | 32 | [2, 104, 104, 207, 208, 208] | 17 | 2024 |
visibility log active: [[36, 'visible']] lifecycle []
visibility log inactive: [[35, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:10:43.946Z inactive evaluate 385 ms ok=True round 1 gap 0 
2026-11-29T08:10:44.362Z inactive dom-query 416 ms ok=True round 1 gap 0 
2026-11-29T08:10:45.103Z inactive click-move 430 ms ok=True round 1 gap 0 
2026-11-29T08:10:46.743Z inactive click-move 456 ms ok=True round 2 gap 50 
2026-11-29T08:10:48.526Z inactive click-move 335 ms ok=True round 3 gap 250 
2026-11-29T08:10:48.952Z inactive click-release 320 ms ok=True round 3 gap 250 
2026-11-29T08:10:49.641Z inactive click-verify 688 ms ok=True round 3 gap 250 
2026-11-29T08:10:51.062Z inactive evaluate 312 ms ok=True round 4 gap 1000 
2026-11-29T08:10:51.476Z inactive dom-query 414 ms ok=True round 4 gap 1000 
2026-11-29T08:10:52.003Z inactive click-move 314 ms ok=True round 4 gap 1000 
2026-11-29T08:10:57.345Z inactive click-move 328 ms ok=True round 6 gap 0 
2026-11-29T08:10:58.879Z inactive click-move 340 ms ok=True round 7 gap 50 
2026-11-29T08:11:00.991Z inactive locator-query 1096 ms ok=True round 8 gap 250 
2026-11-29T08:11:01.288Z inactive locator-attr 297 ms ok=True round 8 gap 250 
2026-11-29T08:11:07.672Z inactive click-move 335 ms ok=True round 10 gap 3000 
2026-11-29T08:11:17.854Z inactive dom-query 306 ms ok=True round 15 gap 3000 
2026-11-29T08:11:19.674Z inactive click-press 338 ms ok=True round 16 gap 0 
2026-11-29T08:11:21.599Z inactive locator-query 278 ms ok=True round 18 gap 250 
2026-11-29T08:11:28.650Z inactive click-release 253 ms ok=True round 20 gap 3000 
2026-11-29T08:11:29.580Z inactive click-move 335 ms ok=True round 21 gap 0 
2026-11-29T08:11:33.868Z inactive evaluate 3701 ms ok=True round 22 gap 50 
2026-11-29T08:11:34.725Z inactive dom-query 857 ms ok=True round 22 gap 50 
2026-11-29T08:11:35.437Z inactive click-move 314 ms ok=True round 22 gap 50 
2026-11-29T08:11:36.656Z inactive dom-query 253 ms ok=True round 23 gap 250 
2026-11-29T08:11:39.518Z inactive click-move 325 ms ok=True round 24 gap 1000 
2026-11-29T08:11:40.053Z inactive click-release 319 ms ok=True round 24 gap 1000 
2026-11-29T08:11:44.189Z inactive click-move 320 ms ok=True round 25 gap 3000 
2026-11-29T08:11:47.728Z inactive frames-2 483 ms ok=True round 1 gap 0 
2026-11-29T08:11:48.400Z inactive wheel 671 ms ok=True round 1 gap 0 
2026-11-29T08:11:48.800Z inactive screenshot 400 ms ok=True round 1 gap 0 
2026-11-29T08:11:51.464Z inactive wheel 310 ms ok=True round 2 gap 0 
2026-11-29T08:11:51.832Z inactive screenshot 368 ms ok=True round 2 gap 0 
2026-11-29T08:11:52.590Z inactive screenshot 324 ms ok=True round 3 gap 0 
2026-11-29T08:11:53.142Z inactive frames-2 487 ms ok=True round 4 gap 0 
2026-11-29T08:11:54.230Z inactive wheel 313 ms ok=True round 5 gap 0 
2026-11-29T08:11:54.611Z inactive screenshot 381 ms ok=True round 5 gap 0 
2026-11-29T08:11:55.096Z inactive frames-2 408 ms ok=True round 6 gap 0 
2026-11-29T08:11:55.552Z inactive wheel 455 ms ok=True round 6 gap 0 
2026-11-29T08:11:55.901Z inactive screenshot 348 ms ok=True round 6 gap 0 
2026-11-29T08:11:56.311Z inactive frames-2 323 ms ok=True round 7 gap 0 
2026-11-29T08:11:56.652Z inactive wheel 340 ms ok=True round 7 gap 0 
2026-11-29T08:11:57.282Z inactive frames-2 281 ms ok=True round 8 gap 0 
2026-11-29T08:11:57.765Z inactive screenshot 277 ms ok=True round 8 gap 0 
