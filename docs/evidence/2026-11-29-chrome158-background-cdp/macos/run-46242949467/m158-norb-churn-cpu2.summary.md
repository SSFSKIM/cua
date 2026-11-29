# m158-norb-churn-cpu2 (Google Chrome for Testing 158.0.8127.36, setup product): 875 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 2.1 | 7.3 | 7.3 | 7.3 | 0 | 0 |
| active | dom-query | 5 | 0 | 2.1 | 3.6 | 3.6 | 3.6 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.8 | 7.3 | 7.3 | 7.3 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.4 | 3.2 | 3.2 | 3.2 | 0 | 0 |
| active | click-move | 5 | 0 | 2.2 | 23.9 | 23.9 | 23.9 | 0 | 0 |
| active | click-press | 5 | 0 | 2.2 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| active | click-release | 5 | 0 | 2.5 | 3.4 | 3.4 | 3.4 | 0 | 0 |
| active | click-verify | 5 | 0 | 2.1 | 5.3 | 5.3 | 5.3 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 1.8 | 2.5 | 2.5 | 2.5 | 0 | 0 |
| inactive | dom-query | 5 | 0 | 2.1 | 3.5 | 3.5 | 3.5 | 0 | 0 |
| inactive | locator-query | 5 | 0 | 2.8 | 3.8 | 3.8 | 3.8 | 0 | 0 |
| inactive | locator-attr | 5 | 0 | 1.6 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| inactive | click-move | 5 | 0 | 3.0 | 5.1 | 5.1 | 5.1 | 0 | 0 |
| inactive | click-press | 5 | 0 | 3.2 | 5.1 | 5.1 | 5.1 | 0 | 0 |
| inactive | click-release | 5 | 0 | 2.9 | 4.1 | 4.1 | 4.1 | 0 | 0 |
| inactive | click-verify | 5 | 0 | 1.8 | 2.2 | 2.2 | 2.2 | 0 | 0 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 90 | 0 | 2.0 | 17.1 | 36.0 | 47.6 | 0 | 0 |
| churn | dom-query | 90 | 0 | 1.7 | 7.3 | 13.5 | 24.8 | 0 | 0 |
| churn | locator-query | 90 | 0 | 2.3 | 5.8 | 22.5 | 23.2 | 0 | 0 |
| churn | locator-attr | 90 | 0 | 1.4 | 3.3 | 8.2 | 12.6 | 0 | 0 |
| churn | click-move | 90 | 0 | 6.5 | 16.1 | 21.5 | 29.2 | 0 | 0 |
| churn | click-press | 90 | 0 | 2.4 | 5.4 | 21.6 | 25.0 | 0 | 0 |
| churn | click-release | 90 | 0 | 2.3 | 4.5 | 24.4 | 43.2 | 0 | 0 |
| churn | click-verify | 90 | 0 | 1.6 | 3.4 | 32.2 | 42.8 | 0 | 0 |

churn: 30 of 30 tabs opened and driven; create median 84 ms, max 173 ms; attach median 30 ms, max 114 ms; navigate median 15 ms, max 101 ms; load median 57 ms, max 117 ms; close median 21 ms, max 60 ms

clicks the page saw, per cell: active 5/5, inactive 5/5

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x9; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x9; utility nice -10 pri 20 threads [] x2
processes churn-10: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x19; utility nice -10 pri 20 threads [] x2
processes churn-20: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x19; utility nice -10 pri 20 threads [] x2
processes churn-30: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x19; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 121 | [1, 5, 22, 38, 59, 72] | 40 | 2005 |
| quiet-0 | active | visible | True | 122 | [1, 5, 22, 38, 60, 72] | 40 | 2005 |
| after-rounds | inactive | visible | True | 121 | [1, 10, 26, 43, 59, 76] | 40 | 2009 |
| after-rounds | active | visible | True | 122 | [1, 10, 26, 43, 59, 76] | 40 | 2010 |
visibility log inactive: [[39, 'visible']] lifecycle []
visibility log active: [[51, 'visible']] lifecycle []

## Samples at or over 250 ms

