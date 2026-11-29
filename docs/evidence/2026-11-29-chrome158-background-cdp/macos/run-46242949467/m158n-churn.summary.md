# m158n-churn (Google Chrome for Testing 158.0.8127.88, setup product): 1136 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 4.8 | 6.0 | 6.0 | 6.0 | 0 | 0 |
| active | dom-query | 5 | 0 | 2.0 | 13.4 | 13.4 | 13.4 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.1 | 5.7 | 5.7 | 5.7 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.8 | 2.2 | 2.2 | 2.2 | 0 | 0 |
| active | click-move | 5 | 0 | 2.0 | 29.3 | 29.3 | 29.3 | 0 | 0 |
| active | click-press | 5 | 0 | 2.2 | 16.1 | 16.1 | 16.1 | 0 | 0 |
| active | click-release | 5 | 0 | 2.2 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| active | click-verify | 5 | 0 | 1.3 | 7.1 | 7.1 | 7.1 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 2.9 | 5.9 | 5.9 | 5.9 | 0 | 0 |
| inactive | dom-query | 5 | 0 | 3.6 | 7.9 | 7.9 | 7.9 | 0 | 0 |
| inactive | locator-query | 5 | 0 | 3.0 | 11.8 | 11.8 | 11.8 | 0 | 0 |
| inactive | locator-attr | 5 | 0 | 1.8 | 2.5 | 2.5 | 2.5 | 0 | 0 |
| inactive | click-move | 5 | 0 | 2.1 | 3.5 | 3.5 | 3.5 | 0 | 0 |
| inactive | click-press | 5 | 0 | 1.4 | 3.4 | 3.4 | 3.4 | 0 | 0 |
| inactive | click-release | 5 | 0 | 2.0 | 5.3 | 5.3 | 5.3 | 0 | 0 |
| inactive | click-verify | 5 | 0 | 2.7 | 6.3 | 6.3 | 6.3 | 0 | 0 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 120 | 0 | 1.8 | 15.1 | 107.3 | 158.5 | 0 | 0 |
| churn | dom-query | 120 | 0 | 1.8 | 6.4 | 17.8 | 350.0 | 1 | 0 |
| churn | locator-query | 120 | 0 | 2.4 | 5.5 | 15.5 | 20.7 | 0 | 0 |
| churn | locator-attr | 120 | 0 | 1.6 | 3.2 | 10.5 | 35.2 | 0 | 0 |
| churn | click-move | 120 | 0 | 8.7 | 16.6 | 227.9 | 405.7 | 1 | 0 |
| churn | click-press | 120 | 0 | 2.7 | 4.6 | 108.8 | 111.4 | 0 | 0 |
| churn | click-release | 120 | 0 | 2.2 | 3.0 | 7.8 | 9.7 | 0 | 0 |
| churn | click-verify | 120 | 0 | 1.5 | 2.9 | 7.1 | 132.1 | 0 | 0 |

churn: 40 of 40 tabs opened and driven; create median 36 ms, max 166 ms; attach median 41 ms, max 547 ms; navigate median 13 ms, max 30 ms; load median 27 ms, max 49 ms; close median 12 ms, max 40 ms

clicks the page saw, per cell: active 5/5, inactive 5/5

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes churn-10: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2
processes churn-20: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2
processes churn-30: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2
processes churn-40: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x12; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 117 | [1, 11, 28, 49, 61, 80] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 96 | [267, 305, 309, 314, 328, 344] | 35 | 2014 |
| after-rounds | active | visible | True | 117 | [1, 13, 29, 46, 63, 79] | 40 | 2003 |
| after-rounds | inactive | visible | True | 116 | [1, 12, 30, 46, 63, 79] | 39 | 2002 |
visibility log active: [[193, 'visible']] lifecycle []
visibility log inactive: [[28, 'visible']] lifecycle []

## Samples at or over 250 ms

