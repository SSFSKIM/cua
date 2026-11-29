# v158-bare (Google Chrome for Testing 158.0.8127.36, setup bare): 519 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 3.8 | 6.1 | 12.5 | 12.5 | 0 | 0 |
| active | dom-query | 30 | 0 | 2.7 | 3.7 | 4.5 | 4.5 | 0 | 0 |
| active | locator-query | 30 | 0 | 3.3 | 4.1 | 6.7 | 6.7 | 0 | 0 |
| active | locator-attr | 30 | 0 | 2.2 | 2.5 | 2.7 | 2.7 | 0 | 0 |
| active | click-move | 30 | 0 | 2.7 | 4.3 | 6.9 | 6.9 | 0 | 0 |
| active | click-press | 30 | 0 | 2.6 | 3.1 | 22.2 | 22.2 | 0 | 0 |
| active | click-release | 30 | 0 | 2.2 | 3.4 | 7.0 | 7.0 | 0 | 0 |
| active | click-verify | 30 | 0 | 1.9 | 2.5 | 6.9 | 6.9 | 0 | 0 |
| active | frames-2 | 3 | 0 | 8.5 | 21.9 | 21.9 | 21.9 | 0 | 0 |
| active | wheel | 3 | 0 | 22.2 | 22.2 | 22.2 | 22.2 | 0 | 0 |
| active | screenshot | 3 | 0 | 43.2 | 108.9 | 108.9 | 108.9 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 1.8 | 3.4 | 4.0 | 4.0 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 1.6 | 2.7 | 3.5 | 3.5 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 2.2 | 4.4 | 13.2 | 13.2 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 1.6 | 2.9 | 3.4 | 3.4 | 0 | 0 |
| inactive | click-move | 30 | 0 | 5009.3 | 5013.9 | 5017.0 | 5017.0 | 30 | 30 |
| inactive | click-press | 30 | 0 | 3.2 | 4.6 | 7.1 | 7.1 | 0 | 0 |
| inactive | click-release | 30 | 0 | 1.9 | 2.7 | 3.2 | 3.2 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 2.4 | 3.1 | 3.5 | 3.5 | 0 | 0 |
| inactive | frames-2 | 3 | 0 | 5849.5 | 5915.5 | 5915.5 | 5915.5 | 3 | 3 |
| inactive | wheel | 3 | 3 | 30005.1 | 30013.2 | 30013.2 | 30013.2 | 3 | 3 |
| inactive | screenshot | 3 | 0 | 2111.4 | 2157.3 | 2157.3 | 2157.3 | 3 | 3 |

clicks the page saw, per cell: active 30/30, inactive 0/30

window changes: none

screenshots by route, per cell: active screencast 3; inactive capture 3
two-frame waits cut at the 5 s cap, per cell: active 0/3, inactive 3/3
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | False | 121 | [1, 13, 29, 47, 67, 83] | 40 | 2014 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2637 |
| quiet-10 | active | visible | False | 122 | [1, 6, 26, 41, 55, 75] | 40 | 2005 |
| quiet-10 | inactive | hidden | False | 0 | [] | 3 | 2974 |
| after-rounds | active | visible | True | 121 | [0, 16, 34, 47, 67, 82] | 40 | 2003 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2422 |
| frame-round-1 | active | visible | True | 122 | [1, 6, 23, 40, 57, 73] | 40 | 2014 |
| frame-round-1 | inactive | hidden | True | 0 | [] | 3 | 2835 |
| frame-round-3 | active | visible | True | 121 | [1, 22, 37, 56, 75, 89] | 40 | 2006 |
| frame-round-3 | inactive | hidden | True | 0 | [] | 3 | 2875 |
visibility log active: [[28, 'visible']] lifecycle []
visibility log inactive: [[20, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T07:59:38.570Z inactive click-move 5012 ms ok=True round 1 gap 0 
2026-11-29T07:59:43.674Z inactive click-move 5009 ms ok=True round 2 gap 50 
2026-11-29T07:59:49.007Z inactive click-move 5011 ms ok=True round 3 gap 250 
2026-11-29T07:59:55.085Z inactive click-move 5008 ms ok=True round 4 gap 1000 
2026-11-29T08:00:03.150Z inactive click-move 5009 ms ok=True round 5 gap 3000 
2026-11-29T08:00:08.193Z inactive click-move 5008 ms ok=True round 6 gap 0 
2026-11-29T08:00:13.310Z inactive click-move 5009 ms ok=True round 7 gap 50 
2026-11-29T08:00:18.606Z inactive click-move 5004 ms ok=True round 8 gap 250 
2026-11-29T08:00:24.662Z inactive click-move 5013 ms ok=True round 9 gap 1000 
2026-11-29T08:00:32.721Z inactive click-move 5017 ms ok=True round 10 gap 3000 
2026-11-29T08:00:37.775Z inactive click-move 5016 ms ok=True round 11 gap 0 
2026-11-29T08:00:42.884Z inactive click-move 5011 ms ok=True round 12 gap 50 
2026-11-29T08:00:48.200Z inactive click-move 5014 ms ok=True round 13 gap 250 
2026-11-29T08:00:54.272Z inactive click-move 5009 ms ok=True round 14 gap 1000 
2026-11-29T08:01:02.333Z inactive click-move 5008 ms ok=True round 15 gap 3000 
2026-11-29T08:01:07.360Z inactive click-move 5010 ms ok=True round 16 gap 0 
2026-11-29T08:01:12.464Z inactive click-move 5005 ms ok=True round 17 gap 50 
2026-11-29T08:01:17.755Z inactive click-move 5005 ms ok=True round 18 gap 250 
2026-11-29T08:01:23.801Z inactive click-move 5004 ms ok=True round 19 gap 1000 
2026-11-29T08:01:31.875Z inactive click-move 5006 ms ok=True round 20 gap 3000 
2026-11-29T08:01:36.917Z inactive click-move 5010 ms ok=True round 21 gap 0 
2026-11-29T08:01:42.019Z inactive click-move 5007 ms ok=True round 22 gap 50 
2026-11-29T08:01:47.326Z inactive click-move 5011 ms ok=True round 23 gap 250 
2026-11-29T08:01:53.403Z inactive click-move 5016 ms ok=True round 24 gap 1000 
2026-11-29T08:02:01.446Z inactive click-move 5010 ms ok=True round 25 gap 3000 
2026-11-29T08:02:06.490Z inactive click-move 5010 ms ok=True round 26 gap 0 
2026-11-29T08:02:11.584Z inactive click-move 5008 ms ok=True round 27 gap 50 
2026-11-29T08:02:16.886Z inactive click-move 5005 ms ok=True round 28 gap 250 
2026-11-29T08:02:22.925Z inactive click-move 5012 ms ok=True round 29 gap 1000 
2026-11-29T08:02:30.996Z inactive click-move 5011 ms ok=True round 30 gap 3000 
2026-11-29T08:02:39.468Z inactive frames-2 5849 ms ok=True round 1 gap 0 
2026-11-29T08:03:09.482Z inactive wheel 30013 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:03:11.640Z inactive screenshot 2157 ms ok=True round 1 gap 0 
2026-11-29T08:03:20.480Z inactive frames-2 5915 ms ok=True round 2 gap 0 
2026-11-29T08:03:50.486Z inactive wheel 30005 ms ok=False round 2 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:03:52.593Z inactive screenshot 2107 ms ok=True round 2 gap 0 
2026-11-29T08:03:58.481Z inactive frames-2 5816 ms ok=True round 3 gap 0 
2026-11-29T08:04:28.484Z inactive wheel 30003 ms ok=False round 3 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:04:30.596Z inactive screenshot 2111 ms ok=True round 3 gap 0 
