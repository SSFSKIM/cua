# v158-bare (Google Chrome for Testing 158.0.8127.36, setup bare): 531 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 30 | 0 | 4.4 | 10.9 | 29.3 | 29.3 | 0 | 0 |
| active | dom-query | 30 | 0 | 2.8 | 7.0 | 11.9 | 11.9 | 0 | 0 |
| active | locator-query | 30 | 0 | 4.8 | 14.8 | 21.7 | 21.7 | 0 | 0 |
| active | locator-attr | 30 | 0 | 2.2 | 5.4 | 14.3 | 14.3 | 0 | 0 |
| active | click-move | 30 | 0 | 5.7 | 10.7 | 59.8 | 59.8 | 0 | 0 |
| active | click-press | 30 | 0 | 5.3 | 7.4 | 86.0 | 86.0 | 0 | 0 |
| active | click-release | 30 | 0 | 4.5 | 10.8 | 38.7 | 38.7 | 0 | 0 |
| active | click-verify | 30 | 0 | 3.1 | 8.1 | 18.7 | 18.7 | 0 | 0 |
| active | frames-2 | 5 | 0 | 21.5 | 22.4 | 22.4 | 22.4 | 0 | 0 |
| active | wheel | 5 | 0 | 19.5 | 28.1 | 28.1 | 28.1 | 0 | 0 |
| active | screenshot | 5 | 0 | 56.6 | 445.0 | 445.0 | 445.0 | 1 | 0 |
| inactive | evaluate | 30 | 0 | 4.7 | 16.1 | 40.0 | 40.0 | 0 | 0 |
| inactive | dom-query | 30 | 0 | 3.9 | 13.3 | 50.7 | 50.7 | 0 | 0 |
| inactive | locator-query | 30 | 0 | 5.6 | 11.3 | 16.1 | 16.1 | 0 | 0 |
| inactive | locator-attr | 30 | 0 | 3.2 | 5.4 | 9.2 | 9.2 | 0 | 0 |
| inactive | click-move | 30 | 0 | 5018.5 | 5035.5 | 5082.9 | 5082.9 | 30 | 30 |
| inactive | click-press | 30 | 0 | 8.4 | 13.4 | 64.4 | 64.4 | 0 | 0 |
| inactive | click-release | 30 | 0 | 2.4 | 4.2 | 11.4 | 11.4 | 0 | 0 |
| inactive | click-verify | 30 | 0 | 3.7 | 7.0 | 10.0 | 10.0 | 0 | 0 |
| inactive | frames-2 | 5 | 0 | 5790.3 | 5915.2 | 5915.2 | 5915.2 | 5 | 5 |
| inactive | wheel | 5 | 5 | 30009.1 | 30009.9 | 30009.9 | 30009.9 | 5 | 5 |
| inactive | screenshot | 5 | 0 | 2113.8 | 2234.6 | 2234.6 | 2234.6 | 5 | 5 |

clicks the page saw, per cell: active 30/30, inactive 0/30

window changes: none

screenshots by route, per cell: active screencast 5; inactive capture 5
two-frame waits cut at the 5 s cap, per cell: active 0/5, inactive 5/5
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | False | 118 | [1, 6, 23, 41, 56, 73] | 40 | 2001 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2878 |
| quiet-10 | active | visible | False | 120 | [5, 24, 26, 43, 59, 76] | 40 | 2010 |
| quiet-10 | inactive | hidden | False | 0 | [] | 3 | 2952 |
| after-rounds | active | visible | True | 117 | [2, 3, 23, 37, 53, 70] | 39 | 2011 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2157 |
| frame-round-1 | active | visible | True | 121 | [1, 22, 40, 58, 74, 89] | 40 | 2008 |
| frame-round-1 | inactive | hidden | True | 0 | [] | 3 | 2741 |
| frame-round-5 | active | visible | True | 121 | [1, 20, 40, 55, 76, 87] | 40 | 2003 |
| frame-round-5 | inactive | hidden | True | 0 | [] | 3 | 2875 |
visibility log active: [[41, 'visible']] lifecycle []
visibility log inactive: [[36, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T07:01:26.763Z inactive click-move 5083 ms ok=True round 1 gap 0 
2026-11-29T07:01:31.894Z inactive click-move 5011 ms ok=True round 2 gap 50 
2026-11-29T07:01:37.224Z inactive click-move 5010 ms ok=True round 3 gap 250 
2026-11-29T07:01:43.337Z inactive click-move 5016 ms ok=True round 4 gap 1000 
2026-11-29T07:01:51.460Z inactive click-move 5027 ms ok=True round 5 gap 3000 
2026-11-29T07:01:56.563Z inactive click-move 5015 ms ok=True round 6 gap 0 
2026-11-29T07:02:01.856Z inactive click-move 5072 ms ok=True round 7 gap 50 
2026-11-29T07:02:07.212Z inactive click-move 5023 ms ok=True round 8 gap 250 
2026-11-29T07:02:13.384Z inactive click-move 5023 ms ok=True round 9 gap 1000 
2026-11-29T07:02:21.642Z inactive click-move 5013 ms ok=True round 10 gap 3000 
2026-11-29T07:02:26.719Z inactive click-move 5007 ms ok=True round 11 gap 0 
2026-11-29T07:02:31.832Z inactive click-move 5022 ms ok=True round 12 gap 50 
2026-11-29T07:02:37.321Z inactive click-move 5059 ms ok=True round 13 gap 250 
2026-11-29T07:02:43.517Z inactive click-move 5020 ms ok=True round 14 gap 1000 
2026-11-29T07:02:51.641Z inactive click-move 5026 ms ok=True round 15 gap 3000 
2026-11-29T07:02:56.706Z inactive click-move 5017 ms ok=True round 16 gap 0 
2026-11-29T07:03:01.870Z inactive click-move 5019 ms ok=True round 17 gap 50 
2026-11-29T07:03:07.189Z inactive click-move 5005 ms ok=True round 18 gap 250 
2026-11-29T07:03:13.297Z inactive click-move 5008 ms ok=True round 19 gap 1000 
2026-11-29T07:03:21.359Z inactive click-move 5011 ms ok=True round 20 gap 3000 
2026-11-29T07:03:26.417Z inactive click-move 5012 ms ok=True round 21 gap 0 
2026-11-29T07:03:31.664Z inactive click-move 5031 ms ok=True round 22 gap 50 
2026-11-29T07:03:37.171Z inactive click-move 5021 ms ok=True round 23 gap 250 
2026-11-29T07:03:43.282Z inactive click-move 5018 ms ok=True round 24 gap 1000 
2026-11-29T07:03:51.404Z inactive click-move 5013 ms ok=True round 25 gap 3000 
2026-11-29T07:03:56.504Z inactive click-move 5015 ms ok=True round 26 gap 0 
2026-11-29T07:04:01.645Z inactive click-move 5032 ms ok=True round 27 gap 50 
2026-11-29T07:04:07.014Z inactive click-move 5035 ms ok=True round 28 gap 250 
2026-11-29T07:04:13.128Z inactive click-move 5023 ms ok=True round 29 gap 1000 
2026-11-29T07:04:21.221Z inactive click-move 5014 ms ok=True round 30 gap 3000 
2026-11-29T07:04:24.011Z active screenshot 445 ms ok=True round 1 gap 0 
2026-11-29T07:04:29.533Z inactive frames-2 5519 ms ok=True round 1 gap 0 
2026-11-29T07:04:59.558Z inactive wheel 30010 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T07:05:01.793Z inactive screenshot 2235 ms ok=True round 1 gap 0 
2026-11-29T07:05:10.539Z inactive frames-2 5915 ms ok=True round 2 gap 0 
2026-11-29T07:05:40.548Z inactive wheel 30009 ms ok=False round 2 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T07:05:42.662Z inactive screenshot 2112 ms ok=True round 2 gap 0 
2026-11-29T07:05:48.538Z inactive frames-2 5773 ms ok=True round 3 gap 0 
2026-11-29T07:06:18.548Z inactive wheel 30009 ms ok=False round 3 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T07:06:20.663Z inactive screenshot 2114 ms ok=True round 3 gap 0 
2026-11-29T07:06:26.538Z inactive frames-2 5792 ms ok=True round 4 gap 0 
2026-11-29T07:06:56.544Z inactive wheel 30005 ms ok=False round 4 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T07:06:58.646Z inactive screenshot 2102 ms ok=True round 4 gap 0 
2026-11-29T07:07:04.535Z inactive frames-2 5790 ms ok=True round 5 gap 0 
2026-11-29T07:07:34.542Z inactive wheel 30006 ms ok=False round 5 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T07:07:36.661Z inactive screenshot 2118 ms ok=True round 5 gap 0 
