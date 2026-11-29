# m157-norb-churn-cpu2 (Google Chrome for Testing 157.0.8103.78, setup product): 875 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 3.6 | 4.5 | 4.5 | 4.5 | 0 | 0 |
| active | dom-query | 5 | 0 | 1.9 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.3 | 2.5 | 2.5 | 2.5 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.3 | 1.9 | 1.9 | 1.9 | 0 | 0 |
| active | click-move | 5 | 0 | 2.3 | 4.0 | 4.0 | 4.0 | 0 | 0 |
| active | click-press | 5 | 0 | 2.0 | 5.7 | 5.7 | 5.7 | 0 | 0 |
| active | click-release | 5 | 0 | 2.2 | 4.5 | 4.5 | 4.5 | 0 | 0 |
| active | click-verify | 5 | 0 | 1.5 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 1.3 | 2.5 | 2.5 | 2.5 | 0 | 0 |
| inactive | dom-query | 5 | 0 | 1.5 | 3.7 | 3.7 | 3.7 | 0 | 0 |
| inactive | locator-query | 5 | 0 | 2.5 | 6.7 | 6.7 | 6.7 | 0 | 0 |
| inactive | locator-attr | 5 | 0 | 1.3 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| inactive | click-move | 5 | 0 | 1.7 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| inactive | click-press | 5 | 0 | 1.5 | 3.8 | 3.8 | 3.8 | 0 | 0 |
| inactive | click-release | 5 | 0 | 2.1 | 3.1 | 3.1 | 3.1 | 0 | 0 |
| inactive | click-verify | 5 | 0 | 1.8 | 29.0 | 29.0 | 29.0 | 0 | 0 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 90 | 0 | 1.8 | 12.0 | 25.1 | 52.4 | 0 | 0 |
| churn | dom-query | 90 | 0 | 1.1 | 3.8 | 22.3 | 30.3 | 0 | 0 |
| churn | locator-query | 90 | 0 | 1.6 | 3.9 | 11.3 | 16.9 | 0 | 0 |
| churn | locator-attr | 90 | 0 | 0.8 | 1.9 | 4.7 | 14.5 | 0 | 0 |
| churn | click-move | 90 | 0 | 7.5 | 20.1 | 26.9 | 28.2 | 0 | 0 |
| churn | click-press | 90 | 0 | 1.7 | 4.7 | 17.3 | 24.2 | 0 | 0 |
| churn | click-release | 90 | 0 | 1.5 | 4.5 | 11.8 | 15.8 | 0 | 0 |
| churn | click-verify | 90 | 0 | 1.1 | 3.5 | 8.7 | 73.3 | 0 | 0 |

churn: 30 of 30 tabs opened and driven; create median 63 ms, max 120 ms; attach median 21 ms, max 85 ms; navigate median 21 ms, max 100 ms; load median 49 ms, max 94 ms; close median 17 ms, max 57 ms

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
| quiet-0 | inactive | visible | True | 109 | [2, 26, 43, 59, 76, 108] | 40 | 2009 |
| quiet-0 | active | visible | True | 109 | [2, 26, 43, 60, 76, 109] | 40 | 2010 |
| after-rounds | active | visible | True | 99 | [0, 17, 34, 51, 83, 101] | 40 | 2002 |
| after-rounds | inactive | visible | True | 101 | [0, 16, 33, 49, 81, 99] | 40 | 2002 |
visibility log active: [[31, 'visible']] lifecycle []
visibility log inactive: [[32, 'visible']] lifecycle []

## Samples at or over 250 ms

