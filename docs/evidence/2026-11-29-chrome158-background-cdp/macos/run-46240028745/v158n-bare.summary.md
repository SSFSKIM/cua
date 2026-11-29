# v158n-bare (Google Chrome for Testing 158.0.8127.88, setup bare): 519 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 3.8 | 6.4 | 13.9 | 13.9 | 0 | 0 |
| active | dom-query | 30 | 0 | 3.1 | 3.8 | 8.4 | 8.4 | 0 | 0 |
| active | locator-query | 30 | 0 | 4.0 | 5.1 | 13.1 | 13.1 | 0 | 0 |
| active | locator-attr | 30 | 0 | 2.2 | 2.7 | 3.1 | 3.1 | 0 | 0 |
| active | click-move | 30 | 0 | 3.1 | 5.8 | 24.4 | 24.4 | 0 | 0 |
| active | click-press | 30 | 0 | 3.1 | 6.5 | 15.8 | 15.8 | 0 | 0 |
| active | click-release | 30 | 0 | 3.0 | 4.2 | 14.1 | 14.1 | 0 | 0 |
| active | click-verify | 30 | 0 | 2.1 | 3.6 | 4.2 | 4.2 | 0 | 0 |
| active | frames-2 | 3 | 0 | 16.6 | 21.5 | 21.5 | 21.5 | 0 | 0 |
| active | wheel | 3 | 0 | 19.6 | 20.2 | 20.2 | 20.2 | 0 | 0 |
| active | screenshot | 3 | 0 | 61.4 | 131.2 | 131.2 | 131.2 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 2.3 | 6.5 | 19.9 | 19.9 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 2.2 | 4.3 | 11.6 | 11.6 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 2.6 | 11.5 | 14.2 | 14.2 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 2.0 | 3.4 | 8.1 | 8.1 | 0 | 0 |
| inactive | click-move | 30 | 0 | 5012.6 | 5020.5 | 5030.7 | 5030.7 | 30 | 30 |
| inactive | click-press | 30 | 0 | 3.9 | 8.0 | 13.1 | 13.1 | 0 | 0 |
| inactive | click-release | 30 | 0 | 2.2 | 3.6 | 7.7 | 7.7 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 2.5 | 4.7 | 8.0 | 8.0 | 0 | 0 |
| inactive | frames-2 | 3 | 0 | 5819.7 | 5921.8 | 5921.8 | 5921.8 | 3 | 3 |
| inactive | wheel | 3 | 3 | 30009.0 | 30020.3 | 30020.3 | 30020.3 | 3 | 3 |
| inactive | screenshot | 3 | 0 | 2128.3 | 2265.2 | 2265.2 | 2265.2 | 3 | 3 |

clicks the page saw, per cell: active 30/30, inactive 0/30

window changes: none

screenshots by route, per cell: active screencast 3; inactive capture 3
two-frame waits cut at the 5 s cap, per cell: active 0/3, inactive 3/3
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | False | 122 | [1, 6, 27, 40, 61, 71] | 40 | 2009 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2643 |
| quiet-10 | active | visible | False | 121 | [2, 17, 37, 52, 67, 84] | 40 | 2021 |
| quiet-10 | inactive | hidden | False | 0 | [] | 3 | 2992 |
| after-rounds | active | visible | True | 122 | [1, 4, 23, 42, 59, 76] | 40 | 2004 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2833 |
| frame-round-1 | active | visible | True | 122 | [2, 15, 32, 48, 64, 79] | 40 | 2020 |
| frame-round-1 | inactive | hidden | True | 0 | [] | 3 | 2704 |
| frame-round-3 | active | visible | True | 122 | [1, 11, 33, 47, 62, 78] | 40 | 2010 |
| frame-round-3 | inactive | hidden | True | 0 | [] | 3 | 2879 |
visibility log active: [[32, 'visible']] lifecycle []
visibility log inactive: [[23, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T07:59:40.842Z inactive click-move 5017 ms ok=True round 1 gap 0 
2026-11-29T07:59:45.961Z inactive click-move 5008 ms ok=True round 2 gap 50 
2026-11-29T07:59:51.285Z inactive click-move 5018 ms ok=True round 3 gap 250 
2026-11-29T07:59:57.371Z inactive click-move 5019 ms ok=True round 4 gap 1000 
2026-11-29T08:00:05.487Z inactive click-move 5014 ms ok=True round 5 gap 3000 
2026-11-29T08:00:10.578Z inactive click-move 5015 ms ok=True round 6 gap 0 
2026-11-29T08:00:15.733Z inactive click-move 5030 ms ok=True round 7 gap 50 
2026-11-29T08:00:21.075Z inactive click-move 5015 ms ok=True round 8 gap 250 
2026-11-29T08:00:27.137Z inactive click-move 5005 ms ok=True round 9 gap 1000 
2026-11-29T08:00:35.195Z inactive click-move 5010 ms ok=True round 10 gap 3000 
2026-11-29T08:00:40.286Z inactive click-move 5030 ms ok=True round 11 gap 0 
2026-11-29T08:00:45.485Z inactive click-move 5031 ms ok=True round 12 gap 50 
2026-11-29T08:00:50.848Z inactive click-move 5011 ms ok=True round 13 gap 250 
2026-11-29T08:00:56.940Z inactive click-move 5015 ms ok=True round 14 gap 1000 
2026-11-29T08:01:05.038Z inactive click-move 5011 ms ok=True round 15 gap 3000 
2026-11-29T08:01:10.084Z inactive click-move 5013 ms ok=True round 16 gap 0 
2026-11-29T08:01:15.214Z inactive click-move 5020 ms ok=True round 17 gap 50 
2026-11-29T08:01:20.537Z inactive click-move 5012 ms ok=True round 18 gap 250 
2026-11-29T08:01:26.602Z inactive click-move 5009 ms ok=True round 19 gap 1000 
2026-11-29T08:01:34.682Z inactive click-move 5005 ms ok=True round 20 gap 3000 
2026-11-29T08:01:39.738Z inactive click-move 5016 ms ok=True round 21 gap 0 
2026-11-29T08:01:44.857Z inactive click-move 5007 ms ok=True round 22 gap 50 
2026-11-29T08:01:50.178Z inactive click-move 5013 ms ok=True round 23 gap 250 
2026-11-29T08:01:56.239Z inactive click-move 5010 ms ok=True round 24 gap 1000 
2026-11-29T08:02:04.302Z inactive click-move 5008 ms ok=True round 25 gap 3000 
2026-11-29T08:02:09.353Z inactive click-move 5013 ms ok=True round 26 gap 0 
2026-11-29T08:02:14.472Z inactive click-move 5016 ms ok=True round 27 gap 50 
2026-11-29T08:02:19.776Z inactive click-move 5004 ms ok=True round 28 gap 250 
2026-11-29T08:02:25.850Z inactive click-move 5015 ms ok=True round 29 gap 1000 
2026-11-29T08:02:33.902Z inactive click-move 5006 ms ok=True round 30 gap 3000 
2026-11-29T08:02:42.810Z inactive frames-2 5820 ms ok=True round 1 gap 0 
2026-11-29T08:03:12.846Z inactive wheel 30020 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:03:15.114Z inactive screenshot 2265 ms ok=True round 1 gap 0 
2026-11-29T08:03:23.836Z inactive frames-2 5922 ms ok=True round 2 gap 0 
2026-11-29T08:03:53.859Z inactive wheel 30008 ms ok=False round 2 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:03:55.989Z inactive screenshot 2128 ms ok=True round 2 gap 0 
2026-11-29T08:04:01.847Z inactive frames-2 5755 ms ok=True round 3 gap 0 
2026-11-29T08:04:31.872Z inactive wheel 30009 ms ok=False round 3 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:04:33.979Z inactive screenshot 2105 ms ok=True round 3 gap 0 
