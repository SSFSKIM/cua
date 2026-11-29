# m158-fixes-cpu1 (Google Chrome for Testing 158.0.8127.36, setup product): 19 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 1 | 0 | 2.8 | 2.8 | 2.8 | 2.8 | 0 | 0 |
| active | dom-query | 1 | 0 | 3.3 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| active | locator-query | 1 | 0 | 16.5 | 16.5 | 16.5 | 16.5 | 0 | 0 |
| active | locator-attr | 1 | 0 | 1.7 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| active | click-move | 1 | 0 | 5.2 | 5.2 | 5.2 | 5.2 | 0 | 0 |
| active | click-press | 1 | 0 | 10.8 | 10.8 | 10.8 | 10.8 | 0 | 0 |
| active | click-release | 1 | 0 | 8.1 | 8.1 | 8.1 | 8.1 | 0 | 0 |
| active | click-verify | 1 | 0 | 2.1 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| inactive | evaluate | 1 | 0 | 2843.9 | 2843.9 | 2843.9 | 2843.9 | 1 | 1 |
| inactive | dom-query | 1 | 0 | 13560.9 | 13560.9 | 13560.9 | 13560.9 | 1 | 1 |
| inactive | locator-query | 1 | 1 | 30011.9 | 30011.9 | 30011.9 | 30011.9 | 1 | 1 |

clicks the page saw, per cell: active 1/1

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 20, 20, 41, 58, 80] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 0 | [] | 3 | 6081 |

## Samples at or over 250 ms

2026-11-29T09:06:18.184Z inactive evaluate 2844 ms ok=True round 1 gap 0 
2026-11-29T09:06:31.745Z inactive dom-query 13561 ms ok=True round 1 gap 0 
2026-11-29T09:07:01.758Z inactive locator-query 30012 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.querySelector.
