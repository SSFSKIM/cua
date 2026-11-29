# v157-bare (Google Chrome for Testing 157.0.8103.78, setup bare): 519 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 3.3 | 7.3 | 10.9 | 10.9 | 0 | 0 |
| active | dom-query | 30 | 0 | 2.4 | 3.7 | 10.3 | 10.3 | 0 | 0 |
| active | locator-query | 30 | 0 | 2.9 | 5.8 | 7.4 | 7.4 | 0 | 0 |
| active | locator-attr | 30 | 0 | 2.1 | 2.8 | 6.1 | 6.1 | 0 | 0 |
| active | click-move | 30 | 0 | 3.0 | 5.9 | 13.7 | 13.7 | 0 | 0 |
| active | click-press | 30 | 0 | 3.2 | 4.7 | 20.0 | 20.0 | 0 | 0 |
| active | click-release | 30 | 0 | 2.3 | 3.4 | 9.5 | 9.5 | 0 | 0 |
| active | click-verify | 30 | 0 | 1.8 | 2.8 | 11.0 | 11.0 | 0 | 0 |
| active | frames-2 | 3 | 0 | 27.3 | 37.6 | 37.6 | 37.6 | 0 | 0 |
| active | wheel | 3 | 0 | 36.2 | 36.9 | 36.9 | 36.9 | 0 | 0 |
| active | screenshot | 3 | 0 | 78.9 | 157.3 | 157.3 | 157.3 | 0 | 0 |
| inactive | evaluate | 30 | 0 | 1.6 | 2.8 | 5.5 | 5.5 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 1.5 | 3.3 | 5.2 | 5.2 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 1.9 | 4.9 | 10.1 | 10.1 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 1.2 | 3.1 | 4.7 | 4.7 | 0 | 0 |
| inactive | click-move | 30 | 0 | 5012.0 | 5037.6 | 5049.9 | 5049.9 | 30 | 30 |
| inactive | click-press | 30 | 0 | 3.6 | 10.5 | 21.5 | 21.5 | 0 | 0 |
| inactive | click-release | 30 | 0 | 1.9 | 4.1 | 4.7 | 4.7 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 2.3 | 4.1 | 13.2 | 13.2 | 0 | 0 |
| inactive | frames-2 | 3 | 0 | 5782.6 | 5900.5 | 5900.5 | 5900.5 | 3 | 3 |
| inactive | wheel | 3 | 3 | 30016.8 | 30033.0 | 30033.0 | 30033.0 | 3 | 3 |
| inactive | screenshot | 3 | 0 | 2147.4 | 2168.8 | 2168.8 | 2168.8 | 3 | 3 |

clicks the page saw, per cell: active 30/30, inactive 0/30

window changes: none

screenshots by route, per cell: active screencast 3; inactive capture 3
two-frame waits cut at the 5 s cap, per cell: active 0/3, inactive 3/3
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | False | 88 | [1, 21, 38, 68, 86, 104] | 40 | 2005 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2784 |
| quiet-10 | active | visible | False | 93 | [6, 25, 47, 71, 72, 88] | 40 | 2015 |
| quiet-10 | inactive | hidden | False | 0 | [] | 3 | 2968 |
| after-rounds | active | visible | True | 85 | [1, 29, 59, 78, 113, 139] | 40 | 2014 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2936 |
| frame-round-1 | active | visible | True | 82 | [1, 16, 38, 70, 97, 114] | 40 | 2001 |
| frame-round-1 | inactive | hidden | True | 0 | [] | 3 | 2790 |
| frame-round-3 | active | visible | True | 83 | [1, 15, 34, 69, 103, 133] | 40 | 2016 |
| frame-round-3 | inactive | hidden | True | 0 | [] | 3 | 2830 |
visibility log active: [[49, 'visible']] lifecycle []
visibility log inactive: [[23, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T07:59:42.814Z inactive click-move 5038 ms ok=True round 1 gap 0 
2026-11-29T07:59:47.938Z inactive click-move 5018 ms ok=True round 2 gap 50 
2026-11-29T07:59:53.271Z inactive click-move 5009 ms ok=True round 3 gap 250 
2026-11-29T07:59:59.372Z inactive click-move 5046 ms ok=True round 4 gap 1000 
2026-11-29T08:00:07.508Z inactive click-move 5050 ms ok=True round 5 gap 3000 
2026-11-29T08:00:12.595Z inactive click-move 5022 ms ok=True round 6 gap 0 
2026-11-29T08:00:17.748Z inactive click-move 5003 ms ok=True round 7 gap 50 
2026-11-29T08:00:23.050Z inactive click-move 5011 ms ok=True round 8 gap 250 
2026-11-29T08:00:29.106Z inactive click-move 5005 ms ok=True round 9 gap 1000 
2026-11-29T08:00:37.156Z inactive click-move 5010 ms ok=True round 10 gap 3000 
2026-11-29T08:00:42.196Z inactive click-move 5006 ms ok=True round 11 gap 0 
2026-11-29T08:00:47.330Z inactive click-move 5037 ms ok=True round 12 gap 50 
2026-11-29T08:00:52.688Z inactive click-move 5032 ms ok=True round 13 gap 250 
2026-11-29T08:00:58.837Z inactive click-move 5048 ms ok=True round 14 gap 1000 
2026-11-29T08:01:06.960Z inactive click-move 5023 ms ok=True round 15 gap 3000 
2026-11-29T08:01:12.023Z inactive click-move 5016 ms ok=True round 16 gap 0 
2026-11-29T08:01:17.126Z inactive click-move 5012 ms ok=True round 17 gap 50 
2026-11-29T08:01:22.427Z inactive click-move 5006 ms ok=True round 18 gap 250 
2026-11-29T08:01:28.484Z inactive click-move 5022 ms ok=True round 19 gap 1000 
2026-11-29T08:01:36.566Z inactive click-move 5010 ms ok=True round 20 gap 3000 
2026-11-29T08:01:41.607Z inactive click-move 5011 ms ok=True round 21 gap 0 
2026-11-29T08:01:46.714Z inactive click-move 5004 ms ok=True round 22 gap 50 
2026-11-29T08:01:52.021Z inactive click-move 5015 ms ok=True round 23 gap 250 
2026-11-29T08:01:58.078Z inactive click-move 5012 ms ok=True round 24 gap 1000 
2026-11-29T08:02:06.134Z inactive click-move 5008 ms ok=True round 25 gap 3000 
2026-11-29T08:02:11.172Z inactive click-move 5008 ms ok=True round 26 gap 0 
2026-11-29T08:02:16.274Z inactive click-move 5012 ms ok=True round 27 gap 50 
2026-11-29T08:02:21.586Z inactive click-move 5014 ms ok=True round 28 gap 250 
2026-11-29T08:02:27.629Z inactive click-move 5011 ms ok=True round 29 gap 1000 
2026-11-29T08:02:35.696Z inactive click-move 5016 ms ok=True round 30 gap 3000 
2026-11-29T08:02:44.704Z inactive frames-2 5783 ms ok=True round 1 gap 0 
2026-11-29T08:03:14.738Z inactive wheel 30033 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:03:16.908Z inactive screenshot 2169 ms ok=True round 1 gap 0 
2026-11-29T08:03:25.705Z inactive frames-2 5900 ms ok=True round 2 gap 0 
2026-11-29T08:03:55.717Z inactive wheel 30011 ms ok=False round 2 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:03:57.852Z inactive screenshot 2131 ms ok=True round 2 gap 0 
2026-11-29T08:04:03.709Z inactive frames-2 5715 ms ok=True round 3 gap 0 
2026-11-29T08:04:33.726Z inactive wheel 30017 ms ok=False round 3 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:04:35.875Z inactive screenshot 2147 ms ok=True round 3 gap 0 
