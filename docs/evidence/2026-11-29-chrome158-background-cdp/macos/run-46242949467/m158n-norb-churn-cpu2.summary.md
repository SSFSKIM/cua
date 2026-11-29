# m158n-norb-churn-cpu2 (Google Chrome for Testing 158.0.8127.88, setup product): 875 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 1.3 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| active | dom-query | 5 | 0 | 0.8 | 1.1 | 1.1 | 1.1 | 0 | 0 |
| active | locator-query | 5 | 0 | 1.2 | 1.6 | 1.6 | 1.6 | 0 | 0 |
| active | locator-attr | 5 | 0 | 0.7 | 0.7 | 0.7 | 0.7 | 0 | 0 |
| active | click-move | 5 | 0 | 1.0 | 12.6 | 12.6 | 12.6 | 0 | 0 |
| active | click-press | 5 | 0 | 0.9 | 3.2 | 3.2 | 3.2 | 0 | 0 |
| active | click-release | 5 | 0 | 1.1 | 2.4 | 2.4 | 2.4 | 0 | 0 |
| active | click-verify | 5 | 0 | 0.7 | 1.9 | 1.9 | 1.9 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 0.7 | 2.4 | 2.4 | 2.4 | 0 | 0 |
| inactive | dom-query | 5 | 0 | 0.7 | 1.2 | 1.2 | 1.2 | 0 | 0 |
| inactive | locator-query | 5 | 0 | 1.0 | 3.5 | 3.5 | 3.5 | 0 | 0 |
| inactive | locator-attr | 5 | 0 | 0.7 | 2.2 | 2.2 | 2.2 | 0 | 0 |
| inactive | click-move | 5 | 0 | 1.1 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| inactive | click-press | 5 | 0 | 1.1 | 2.5 | 2.5 | 2.5 | 0 | 0 |
| inactive | click-release | 5 | 0 | 0.9 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| inactive | click-verify | 5 | 0 | 1.0 | 1.0 | 1.0 | 1.0 | 0 | 0 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 90 | 0 | 0.7 | 8.7 | 32.3 | 50.0 | 0 | 0 |
| churn | dom-query | 90 | 0 | 0.7 | 2.8 | 11.2 | 41.3 | 0 | 0 |
| churn | locator-query | 90 | 0 | 0.9 | 2.4 | 14.1 | 31.4 | 0 | 0 |
| churn | locator-attr | 90 | 0 | 0.6 | 1.3 | 9.1 | 10.2 | 0 | 0 |
| churn | click-move | 90 | 0 | 9.7 | 16.2 | 32.5 | 37.3 | 0 | 0 |
| churn | click-press | 90 | 0 | 1.4 | 3.2 | 10.0 | 13.4 | 0 | 0 |
| churn | click-release | 90 | 0 | 1.1 | 2.4 | 7.2 | 37.5 | 0 | 0 |
| churn | click-verify | 90 | 0 | 0.7 | 1.1 | 3.1 | 6.6 | 0 | 0 |

churn: 30 of 30 tabs opened and driven; create median 35 ms, max 97 ms; attach median 19 ms, max 51 ms; navigate median 16 ms, max 54 ms; load median 26 ms, max 55 ms; close median 10 ms, max 36 ms

clicks the page saw, per cell: active 5/5, inactive 5/5

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes churn-10: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x18; utility nice -10 pri 20 threads [] x2
processes churn-20: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x18; utility nice -10 pri 20 threads [] x2
processes churn-30: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x18; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 8, 25, 41, 58, 75] | 40 | 2008 |
| quiet-0 | inactive | visible | True | 122 | [1, 8, 24, 41, 58, 74] | 40 | 2008 |
| after-rounds | inactive | visible | True | 121 | [0, 13, 30, 47, 63, 80] | 40 | 2008 |
| after-rounds | active | visible | True | 122 | [0, 13, 30, 47, 63, 80] | 40 | 2013 |
visibility log inactive: [[35, 'visible']] lifecycle []
visibility log active: [[70, 'visible']] lifecycle []

## Samples at or over 250 ms

