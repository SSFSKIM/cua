# m158-churn (Google Chrome for Testing 158.0.8127.36, setup product): 1136 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 1.9 | 4.3 | 4.3 | 4.3 | 0 | 0 |
| active | dom-query | 5 | 0 | 1.7 | 6.8 | 6.8 | 6.8 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.0 | 4.6 | 4.6 | 4.6 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.1 | 1.9 | 1.9 | 1.9 | 0 | 0 |
| active | click-move | 5 | 0 | 1.9 | 28.8 | 28.8 | 28.8 | 0 | 0 |
| active | click-press | 5 | 0 | 2.0 | 20.9 | 20.9 | 20.9 | 0 | 0 |
| active | click-release | 5 | 0 | 2.7 | 13.1 | 13.1 | 13.1 | 0 | 0 |
| active | click-verify | 5 | 0 | 2.3 | 5.4 | 5.4 | 5.4 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 2.1 | 13.0 | 13.0 | 13.0 | 0 | 0 |
| inactive | dom-query | 5 | 0 | 1.8 | 2.7 | 2.7 | 2.7 | 0 | 0 |
| inactive | locator-query | 5 | 0 | 1.8 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| inactive | locator-attr | 5 | 0 | 1.2 | 2.2 | 2.2 | 2.2 | 0 | 0 |
| inactive | click-move | 5 | 0 | 1.5 | 12.2 | 12.2 | 12.2 | 0 | 0 |
| inactive | click-press | 5 | 0 | 1.7 | 7.0 | 7.0 | 7.0 | 0 | 0 |
| inactive | click-release | 5 | 0 | 1.8 | 4.6 | 4.6 | 4.6 | 0 | 0 |
| inactive | click-verify | 5 | 0 | 2.3 | 16.1 | 16.1 | 16.1 | 0 | 0 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 120 | 0 | 1.1 | 10.8 | 84.0 | 161.7 | 0 | 0 |
| churn | dom-query | 120 | 0 | 1.0 | 5.0 | 8.8 | 21.9 | 0 | 0 |
| churn | locator-query | 120 | 0 | 1.4 | 4.2 | 7.7 | 12.0 | 0 | 0 |
| churn | locator-attr | 120 | 0 | 0.9 | 2.2 | 7.5 | 10.9 | 0 | 0 |
| churn | click-move | 120 | 0 | 7.8 | 15.6 | 21.6 | 263.5 | 1 | 0 |
| churn | click-press | 120 | 0 | 2.0 | 3.5 | 11.0 | 13.9 | 0 | 0 |
| churn | click-release | 120 | 0 | 1.6 | 2.4 | 6.9 | 9.8 | 0 | 0 |
| churn | click-verify | 120 | 0 | 1.0 | 1.7 | 21.7 | 28.9 | 0 | 0 |

churn: 40 of 40 tabs opened and driven; create median 30 ms, max 47 ms; attach median 23 ms, max 242 ms; navigate median 13 ms, max 29 ms; load median 22 ms, max 60 ms; close median 9 ms, max 16 ms

clicks the page saw, per cell: active 5/5, inactive 5/5

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes churn-10: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2
processes churn-20: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2
processes churn-30: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2
processes churn-40: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 114 | [1, 47, 60, 78, 89, 106] | 40 | 2002 |
| quiet-0 | active | visible | True | 118 | [1, 6, 23, 39, 60, 78] | 40 | 2006 |
| after-rounds | active | visible | True | 112 | [1, 6, 21, 40, 56, 79] | 40 | 2005 |
| after-rounds | inactive | visible | True | 104 | [109, 146, 149, 158, 174, 190] | 37 | 2115 |
visibility log active: [[93, 'visible']] lifecycle []
visibility log inactive: [[21, 'visible']] lifecycle []

## Samples at or over 250 ms

