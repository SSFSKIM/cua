# m157-churn (Google Chrome for Testing 157.0.8103.78, setup product): 1136 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 2.3 | 7.8 | 7.8 | 7.8 | 0 | 0 |
| active | dom-query | 5 | 0 | 2.3 | 9.6 | 9.6 | 9.6 | 0 | 0 |
| active | locator-query | 5 | 0 | 3.1 | 5.8 | 5.8 | 5.8 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.4 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| active | click-move | 5 | 0 | 1.9 | 42.6 | 42.6 | 42.6 | 0 | 0 |
| active | click-press | 5 | 0 | 4.8 | 64.8 | 64.8 | 64.8 | 0 | 0 |
| active | click-release | 5 | 0 | 2.5 | 10.0 | 10.0 | 10.0 | 0 | 0 |
| active | click-verify | 5 | 0 | 1.3 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 1.7 | 5.5 | 5.5 | 5.5 | 0 | 0 |
| inactive | dom-query | 5 | 0 | 2.3 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| inactive | locator-query | 5 | 0 | 2.5 | 7.4 | 7.4 | 7.4 | 0 | 0 |
| inactive | locator-attr | 5 | 0 | 1.9 | 9.5 | 9.5 | 9.5 | 0 | 0 |
| inactive | click-move | 5 | 0 | 3.0 | 9.5 | 9.5 | 9.5 | 0 | 0 |
| inactive | click-press | 5 | 0 | 6.0 | 11.1 | 11.1 | 11.1 | 0 | 0 |
| inactive | click-release | 5 | 0 | 4.4 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| inactive | click-verify | 5 | 0 | 2.1 | 3.7 | 3.7 | 3.7 | 0 | 0 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 120 | 0 | 2.2 | 9.4 | 20.1 | 33.1 | 0 | 0 |
| churn | dom-query | 120 | 0 | 1.6 | 3.3 | 8.2 | 10.8 | 0 | 0 |
| churn | locator-query | 120 | 0 | 2.3 | 4.7 | 20.2 | 33.6 | 0 | 0 |
| churn | locator-attr | 120 | 0 | 1.6 | 3.0 | 8.1 | 10.3 | 0 | 0 |
| churn | click-move | 120 | 0 | 8.8 | 20.8 | 31.3 | 448.6 | 1 | 0 |
| churn | click-press | 120 | 0 | 2.6 | 4.9 | 12.3 | 14.8 | 0 | 0 |
| churn | click-release | 120 | 0 | 2.4 | 4.6 | 19.4 | 20.0 | 0 | 0 |
| churn | click-verify | 120 | 0 | 1.6 | 2.9 | 7.2 | 18.0 | 0 | 0 |

churn: 40 of 40 tabs opened and driven; create median 40 ms, max 136 ms; attach median 23 ms, max 59 ms; navigate median 21 ms, max 73 ms; load median 29 ms, max 91 ms; close median 13 ms, max 45 ms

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
| quiet-0 | active | visible | True | 94 | [1, 23, 43, 73, 91, 123] | 39 | 2005 |
| quiet-0 | inactive | visible | True | 109 | [1, 22, 42, 61, 72, 90] | 40 | 2004 |
| after-rounds | active | visible | True | 91 | [0, 18, 37, 71, 103, 138] | 40 | 2006 |
| after-rounds | inactive | visible | True | 114 | [1, 4, 22, 37, 54, 71] | 39 | 2008 |
visibility log active: [[148, 'visible']] lifecycle []
visibility log inactive: [[26, 'visible']] lifecycle []

## Samples at or over 250 ms

