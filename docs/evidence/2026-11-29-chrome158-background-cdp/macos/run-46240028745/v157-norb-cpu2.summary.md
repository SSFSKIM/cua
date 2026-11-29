# v157-norb-cpu2 (Google Chrome for Testing 157.0.8103.78, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.9 | 2.9 | 7.7 | 7.7 | 0 | 0 |
| active | dom-query | 25 | 0 | 1.1 | 2.2 | 3.9 | 3.9 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.6 | 2.2 | 3.0 | 3.0 | 0 | 0 |
| active | locator-attr | 25 | 0 | 1.0 | 2.1 | 6.4 | 6.4 | 0 | 0 |
| active | click-move | 25 | 0 | 1.5 | 7.0 | 15.8 | 15.8 | 0 | 0 |
| active | click-press | 25 | 0 | 1.4 | 3.4 | 6.7 | 6.7 | 0 | 0 |
| active | click-release | 25 | 0 | 1.1 | 2.2 | 3.9 | 3.9 | 0 | 0 |
| active | click-verify | 25 | 0 | 1.0 | 2.5 | 6.8 | 6.8 | 0 | 0 |
| active | frames-2 | 8 | 0 | 27.2 | 49.1 | 65.6 | 65.6 | 0 | 0 |
| active | wheel | 8 | 0 | 16.9 | 17.6 | 35.6 | 35.6 | 0 | 0 |
| active | screenshot | 8 | 0 | 50.3 | 52.2 | 136.0 | 136.0 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 1.2 | 2.7 | 4.3 | 4.3 | 0 | 0 |
| inactive | dom-query | 25 | 0 | 1.0 | 2.2 | 4.3 | 4.3 | 0 | 0 |
| inactive | locator-query | 25 | 0 | 1.6 | 2.7 | 4.2 | 4.2 | 0 | 0 |
| inactive | locator-attr | 25 | 0 | 1.0 | 1.6 | 5.3 | 5.3 | 0 | 0 |
| inactive | click-move | 25 | 0 | 1.6 | 4.1 | 21.3 | 21.3 | 0 | 0 |
| inactive | click-press | 25 | 0 | 1.7 | 2.4 | 16.4 | 16.4 | 0 | 0 |
| inactive | click-release | 25 | 0 | 1.4 | 3.7 | 8.1 | 8.1 | 0 | 0 |
| inactive | click-verify | 25 | 0 | 1.3 | 2.7 | 5.7 | 5.7 | 0 | 0 |
| inactive | frames-2 | 8 | 0 | 22.4 | 29.6 | 40.0 | 40.0 | 0 | 0 |
| inactive | wheel | 8 | 0 | 17.6 | 19.5 | 32.9 | 32.9 | 0 | 0 |
| inactive | screenshot | 8 | 0 | 42.9 | 44.8 | 52.5 | 52.5 | 0 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 102 | [1, 14, 31, 47, 64, 81] | 40 | 2014 |
| quiet-0 | active | visible | True | 102 | [1, 14, 31, 47, 64, 81] | 40 | 2014 |
| after-rounds | active | visible | True | 110 | [1, 25, 59, 76, 93, 109] | 40 | 2010 |
| after-rounds | inactive | visible | True | 110 | [1, 25, 59, 76, 93, 109] | 40 | 2010 |
| frame-round-1 | active | visible | True | 100 | [0, 11, 28, 44, 61, 94] | 40 | 2022 |
| frame-round-1 | inactive | visible | True | 100 | [11, 28, 44, 61, 94, 111] | 40 | 2028 |
| frame-round-8 | active | visible | True | 114 | [5, 21, 38, 55, 71, 88] | 40 | 2005 |
| frame-round-8 | inactive | visible | True | 115 | [0, 21, 38, 55, 71, 71] | 40 | 2005 |
visibility log active: [[31, 'visible']] lifecycle []
visibility log inactive: [[20, 'visible']] lifecycle []

## Samples at or over 250 ms

