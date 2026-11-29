# v158-norb-cpu2 (Google Chrome for Testing 158.0.8127.36, setup product): 466 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 25 | 0 | 1.2 | 3.0 | 4.7 | 4.7 | 0 | 0 |
| active | dom-query | 25 | 0 | 0.8 | 1.9 | 3.3 | 3.3 | 0 | 0 |
| active | locator-query | 25 | 0 | 1.3 | 2.3 | 2.8 | 2.8 | 0 | 0 |
| active | locator-attr | 25 | 0 | 0.7 | 1.4 | 6.2 | 6.2 | 0 | 0 |
| active | click-move | 25 | 0 | 1.1 | 7.8 | 12.1 | 12.1 | 0 | 0 |
| active | click-press | 25 | 0 | 1.2 | 2.3 | 4.9 | 4.9 | 0 | 0 |
| active | click-release | 25 | 0 | 0.9 | 2.4 | 3.2 | 3.2 | 0 | 0 |
| active | click-verify | 25 | 0 | 0.9 | 1.8 | 3.1 | 3.1 | 0 | 0 |
| active | frames-2 | 8 | 0 | 27.1 | 32.4 | 33.2 | 33.2 | 0 | 0 |
| active | wheel | 8 | 0 | 16.9 | 17.7 | 17.7 | 17.7 | 0 | 0 |
| active | screenshot | 8 | 0 | 45.2 | 54.8 | 95.9 | 95.9 | 0 | 0 |
| inactive | evaluate | 25 | 0 | 0.8 | 1.3 | 1.5 | 1.5 | 0 | 0 |
| inactive | dom-query | 25 | 0 | 0.7 | 1.3 | 1.5 | 1.5 | 0 | 0 |
| inactive | locator-query | 25 | 0 | 1.1 | 1.6 | 4.6 | 4.6 | 0 | 0 |
| inactive | locator-attr | 25 | 0 | 0.7 | 1.6 | 6.2 | 6.2 | 0 | 0 |
| inactive | click-move | 25 | 0 | 1.0 | 6.3 | 12.5 | 12.5 | 0 | 0 |
| inactive | click-press | 25 | 0 | 1.0 | 3.0 | 5.4 | 5.4 | 0 | 0 |
| inactive | click-release | 25 | 0 | 0.8 | 2.9 | 4.3 | 4.3 | 0 | 0 |
| inactive | click-verify | 25 | 0 | 0.7 | 1.9 | 3.4 | 3.4 | 0 | 0 |
| inactive | frames-2 | 8 | 0 | 8.0 | 27.6 | 34.8 | 34.8 | 0 | 0 |
| inactive | wheel | 8 | 0 | 17.1 | 17.4 | 18.1 | 18.1 | 0 | 0 |
| inactive | screenshot | 8 | 0 | 44.6 | 54.9 | 55.5 | 55.5 | 0 | 0 |

clicks the page saw, per cell: active 25/25, inactive 25/25

window changes: none

screenshots by route, per cell: active screencast 8; inactive screencast 8
two-frame waits cut at the 5 s cap, per cell: active 0/8, inactive 0/8
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 121 | [1, 12, 29, 45, 62, 79] | 40 | 2005 |
| quiet-0 | active | visible | True | 122 | [1, 12, 29, 45, 62, 79] | 40 | 2012 |
| after-rounds | inactive | visible | True | 121 | [1, 18, 35, 51, 68, 85] | 40 | 2001 |
| after-rounds | active | visible | True | 122 | [0, 1, 18, 35, 51, 68] | 40 | 2002 |
| frame-round-1 | inactive | visible | True | 120 | [2, 19, 36, 52, 69, 86] | 40 | 2001 |
| frame-round-1 | active | visible | True | 122 | [0, 2, 19, 36, 52, 69] | 40 | 2002 |
| frame-round-8 | active | visible | True | 122 | [0, 2, 19, 35, 52, 68] | 40 | 2002 |
| frame-round-8 | inactive | visible | True | 122 | [0, 19, 35, 52, 69, 69] | 40 | 2002 |
visibility log inactive: [[33, 'visible']] lifecycle []
visibility log active: [[13, 'visible']] lifecycle []

## Samples at or over 250 ms

