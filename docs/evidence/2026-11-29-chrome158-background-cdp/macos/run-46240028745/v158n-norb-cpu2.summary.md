# v158n-norb-cpu2 (Google Chrome for Testing 158.0.8127.88, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.5 | 2.0 | 3.5 | 3.5 | 0 | 0 |
| active | dom-query | 25 | 0 | 1.0 | 2.0 | 5.0 | 5.0 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.6 | 2.6 | 4.5 | 4.5 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.8 | 1.6 | 3.0 | 3.0 | 0 | 0 |
| active | click-move | 25 | 0 | 1.2 | 7.9 | 13.0 | 13.0 | 0 | 0 |
| active | click-press | 25 | 0 | 1.1 | 1.9 | 2.4 | 2.4 | 0 | 0 |
| active | click-release | 25 | 0 | 0.9 | 2.0 | 4.1 | 4.1 | 0 | 0 |
| active | click-verify | 25 | 0 | 0.8 | 1.7 | 4.2 | 4.2 | 0 | 0 |
| active | frames-2 | 8 | 0 | 24.8 | 26.5 | 33.7 | 33.7 | 0 | 0 |
| active | wheel | 8 | 0 | 17.2 | 17.4 | 18.3 | 18.3 | 0 | 0 |
| active | screenshot | 8 | 0 | 54.4 | 55.9 | 123.0 | 123.0 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 0.8 | 1.7 | 6.8 | 6.8 | 0 | 0 |
| inactive | dom-query | 25 | 0 | 0.8 | 1.8 | 5.3 | 5.3 | 0 | 0 |
| inactive | locator-query | 25 | 0 | 1.4 | 1.9 | 2.3 | 2.3 | 0 | 0 |
| inactive | locator-attr | 25 | 0 | 0.8 | 1.9 | 4.0 | 4.0 | 0 | 0 |
| inactive | click-move | 25 | 0 | 1.3 | 2.5 | 15.4 | 15.4 | 0 | 0 |
| inactive | click-press | 25 | 0 | 1.1 | 2.0 | 2.7 | 2.7 | 0 | 0 |
| inactive | click-release | 25 | 0 | 0.9 | 1.9 | 8.3 | 8.3 | 0 | 0 |
| inactive | click-verify | 25 | 0 | 0.8 | 2.6 | 4.0 | 4.0 | 0 | 0 |
| inactive | frames-2 | 8 | 0 | 27.2 | 27.5 | 27.6 | 27.6 | 0 | 0 |
| inactive | wheel | 8 | 0 | 16.8 | 17.9 | 17.9 | 17.9 | 0 | 0 |
| inactive | screenshot | 8 | 0 | 54.1 | 56.1 | 58.0 | 58.0 | 0 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 121 | [0, 15, 32, 48, 65, 82] | 40 | 2010 |
| quiet-0 | active | visible | True | 121 | [0, 15, 32, 48, 65, 82] | 40 | 2015 |
| after-rounds | inactive | visible | True | 121 | [1, 16, 33, 49, 66, 83] | 40 | 2007 |
| after-rounds | active | visible | True | 121 | [1, 16, 33, 49, 66, 83] | 40 | 2007 |
| frame-round-1 | inactive | visible | True | 120 | [10, 27, 44, 60, 77, 94] | 40 | 2002 |
| frame-round-1 | active | visible | True | 122 | [0, 10, 27, 44, 60, 77] | 40 | 2010 |
| frame-round-8 | inactive | visible | True | 122 | [7, 23, 40, 58, 58, 73] | 40 | 2007 |
| frame-round-8 | active | visible | True | 121 | [7, 23, 40, 58, 74, 91] | 40 | 2007 |
visibility log inactive: [[62, 'visible']] lifecycle []
visibility log active: [[61, 'visible']] lifecycle []

## Samples at or over 250 ms

