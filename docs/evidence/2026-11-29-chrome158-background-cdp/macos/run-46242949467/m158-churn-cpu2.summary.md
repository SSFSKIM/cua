# m158-churn-cpu2 (Google Chrome for Testing 158.0.8127.36, setup product): 55 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 1.6 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| active | dom-query | 3 | 0 | 1.5 | 1.9 | 1.9 | 1.9 | 0 | 0 |
| active | locator-query | 3 | 0 | 1.7 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| active | locator-attr | 3 | 0 | 1.1 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| active | click-move | 3 | 0 | 2.8 | 5.8 | 5.8 | 5.8 | 0 | 0 |
| active | click-press | 3 | 0 | 2.2 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| active | click-release | 3 | 0 | 2.3 | 9.2 | 9.2 | 9.2 | 0 | 0 |
| active | click-verify | 3 | 0 | 1.7 | 6.0 | 6.0 | 6.0 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 255.2 | 2866.1 | 2866.1 | 2866.1 | 2 | 1 |
| inactive | dom-query | 3 | 0 | 108.0 | 635.7 | 635.7 | 635.7 | 1 | 0 |
| inactive | locator-query | 3 | 0 | 314.9 | 630.9 | 630.9 | 630.9 | 2 | 0 |
| inactive | locator-attr | 3 | 0 | 209.9 | 522.3 | 522.3 | 522.3 | 1 | 0 |
| inactive | click-move | 3 | 0 | 312.2 | 420.3 | 420.3 | 420.3 | 3 | 0 |
| inactive | click-press | 3 | 0 | 211.8 | 416.0 | 416.0 | 416.0 | 1 | 0 |
| inactive | click-release | 3 | 0 | 208.8 | 1262.3 | 1262.3 | 1262.3 | 1 | 1 |
| inactive | click-verify | 3 | 0 | 104.6 | 106.8 | 106.8 | 106.8 | 0 | 0 |

clicks the page saw, per cell: active 3/3, inactive 3/3

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 3, 20, 37, 53, 70] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 11 | [625, 834, 1042, 1353, 1355, 1459] | 8 | 2605 |

## Samples at or over 250 ms

2026-11-29T08:56:21.480Z inactive evaluate 2866 ms ok=True round 1 gap 0 
2026-11-29T08:56:22.116Z inactive dom-query 636 ms ok=True round 1 gap 0 
2026-11-29T08:56:22.747Z inactive locator-query 631 ms ok=True round 1 gap 0 
2026-11-29T08:56:23.270Z inactive locator-attr 522 ms ok=True round 1 gap 0 
2026-11-29T08:56:23.583Z inactive click-move 312 ms ok=True round 1 gap 0 
2026-11-29T08:56:25.058Z inactive click-release 1262 ms ok=True round 1 gap 0 
2026-11-29T08:56:25.692Z inactive locator-query 315 ms ok=True round 2 gap 50 
2026-11-29T08:56:26.322Z inactive click-move 420 ms ok=True round 2 gap 50 
2026-11-29T08:56:26.739Z inactive click-press 416 ms ok=True round 2 gap 50 
2026-11-29T08:56:27.578Z inactive evaluate 255 ms ok=True round 3 gap 250 
2026-11-29T08:56:28.205Z inactive click-move 311 ms ok=True round 3 gap 250 
