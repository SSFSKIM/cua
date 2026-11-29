# other-build-mock-keychain (Google Chrome for Testing 157.0.8103.78, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.9 | 6.0 | 28.2 | 28.2 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.0 | 4.3 | 11.2 | 11.2 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.2 | 5.5 | 8.8 | 8.8 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 3.1 | 4.0 | 4.0 | 0 | 0 |
| active | click-move | 40 | 0 | 2.3 | 7.6 | 31.3 | 31.3 | 0 | 0 |
| active | click-press | 40 | 0 | 1.8 | 3.7 | 21.9 | 21.9 | 0 | 0 |
| active | click-release | 40 | 0 | 1.4 | 2.9 | 8.1 | 8.1 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.1 | 2.2 | 3.3 | 3.3 | 0 | 0 |
| active | frames-2 | 20 | 0 | 18.0 | 47.7 | 65.5 | 65.5 | 0 | 0 |
| active | wheel | 20 | 0 | 18.4 | 34.7 | 36.4 | 36.4 | 0 | 0 |
| active | screenshot | 20 | 0 | 49.7 | 56.9 | 109.9 | 109.9 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 0.9 | 1.6 | 3.9 | 3.9 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.8 | 1.7 | 3.0 | 3.0 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.3 | 3.0 | 5.7 | 5.7 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.8 | 1.6 | 3.3 | 3.3 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.1 | 5.5 | 18.7 | 18.7 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.4 | 2.4 | 4.1 | 4.1 | 0 | 0 |
| inactive | click-release | 40 | 0 | 1.1 | 2.7 | 5.5 | 5.5 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.8 | 2.2 | 3.7 | 3.7 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 18.9 | 26.9 | 31.8 | 31.8 | 0 | 0 |
| inactive | wheel | 20 | 0 | 17.6 | 20.0 | 20.1 | 20.1 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 46.0 | 49.7 | 52.4 | 52.4 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 87 | [1, 16, 34, 68, 100, 117] | 40 | 2016 |
| quiet-0 | inactive | visible | True | 121 | [1, 16, 34, 55, 68, 88] | 40 | 2032 |
| quiet-10 | inactive | visible | True | 121 | [1, 11, 29, 46, 66, 77] | 40 | 2002 |
| quiet-10 | active | visible | True | 85 | [1, 30, 46, 78, 111, 129] | 40 | 2012 |
| after-rounds | active | visible | True | 85 | [0, 0, 16, 33, 49, 68] | 40 | 2000 |
| after-rounds | inactive | visible | True | 122 | [0, 0, 16, 33, 49, 68] | 40 | 2000 |
| frame-round-1 | inactive | visible | True | 120 | [5, 25, 38, 58, 72, 92] | 40 | 2003 |
| frame-round-1 | active | visible | True | 89 | [0, 21, 38, 72, 105, 139] | 40 | 2022 |
| frame-round-20 | inactive | visible | True | 119 | [22, 35, 55, 72, 72, 85] | 40 | 2002 |
| frame-round-20 | active | visible | True | 82 | [4, 37, 69, 101, 118, 135] | 40 | 2003 |
visibility log active: [[12, 'visible']] lifecycle []
visibility log inactive: [[14, 'visible']] lifecycle []

## Samples at or over 250 ms

