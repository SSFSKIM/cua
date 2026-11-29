# v157-anti (Google Chrome for Testing 157.0.8103.78, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.7 | 4.7 | 17.3 | 17.3 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.0 | 3.3 | 4.0 | 4.0 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.3 | 3.4 | 4.4 | 4.4 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 2.2 | 3.2 | 3.2 | 0 | 0 |
| active | click-move | 40 | 0 | 2.6 | 9.5 | 19.8 | 19.8 | 0 | 0 |
| active | click-press | 40 | 0 | 2.1 | 3.0 | 4.7 | 4.7 | 0 | 0 |
| active | click-release | 40 | 0 | 2.0 | 2.6 | 5.3 | 5.3 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.7 | 2.0 | 2.7 | 2.7 | 0 | 0 |
| active | frames-2 | 20 | 0 | 19.4 | 39.1 | 47.7 | 47.7 | 0 | 0 |
| active | wheel | 20 | 0 | 18.1 | 35.0 | 36.1 | 36.1 | 0 | 0 |
| active | screenshot | 20 | 0 | 50.4 | 56.7 | 90.1 | 90.1 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.2 | 2.0 | 2.7 | 2.7 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.9 | 1.7 | 1.8 | 1.8 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.1 | 2.0 | 2.5 | 2.5 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.8 | 1.2 | 2.1 | 2.1 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.1 | 7.9 | 15.8 | 15.8 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.2 | 2.0 | 3.2 | 3.2 | 0 | 0 |
| inactive | click-release | 40 | 0 | 1.0 | 1.6 | 2.3 | 2.3 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.9 | 1.3 | 2.0 | 2.0 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 15.9 | 34.6 | 48.9 | 48.9 | 0 | 0 |
| inactive | wheel | 20 | 0 | 20.4 | 34.8 | 46.0 | 46.0 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 55.6 | 61.5 | 98.9 | 98.9 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 88 | [1, 31, 67, 67, 86, 105] | 40 | 2029 |
| quiet-0 | inactive | visible | True | 89 | [0, 14, 31, 67, 67, 86] | 40 | 2029 |
| quiet-10 | inactive | visible | True | 80 | [1, 29, 48, 81, 112, 131] | 40 | 2002 |
| quiet-10 | active | visible | True | 80 | [1, 30, 48, 81, 112, 132] | 40 | 2009 |
| after-rounds | inactive | visible | True | 84 | [9, 43, 60, 80, 111, 127] | 40 | 2018 |
| after-rounds | active | visible | True | 86 | [0, 26, 43, 60, 81, 111] | 40 | 2018 |
| frame-round-1 | active | visible | True | 84 | [0, 0, 15, 33, 58, 81] | 40 | 2005 |
| frame-round-1 | inactive | visible | True | 81 | [15, 33, 59, 81, 113, 134] | 40 | 2024 |
| frame-round-20 | active | visible | True | 86 | [0, 12, 43, 60, 93, 112] | 40 | 2002 |
| frame-round-20 | inactive | visible | True | 86 | [12, 12, 27, 60, 93, 112] | 40 | 2002 |
visibility log inactive: [[28, 'visible']] lifecycle []
visibility log active: [[24, 'visible']] lifecycle []

## Samples at or over 250 ms

