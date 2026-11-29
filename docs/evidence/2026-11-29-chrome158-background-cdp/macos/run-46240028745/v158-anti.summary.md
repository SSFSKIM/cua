# v158-anti (Google Chrome for Testing 158.0.8127.36, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 3.3 | 4.7 | 7.5 | 7.5 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.5 | 3.3 | 4.2 | 4.2 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.7 | 3.7 | 4.4 | 4.4 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.8 | 2.3 | 2.4 | 2.4 | 0 | 0 |
| active | click-move | 40 | 0 | 2.4 | 10.0 | 27.4 | 27.4 | 0 | 0 |
| active | click-press | 40 | 0 | 2.2 | 2.7 | 11.6 | 11.6 | 0 | 0 |
| active | click-release | 40 | 0 | 1.9 | 3.2 | 4.4 | 4.4 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.6 | 2.2 | 2.6 | 2.6 | 0 | 0 |
| active | frames-2 | 20 | 0 | 19.7 | 26.9 | 35.7 | 35.7 | 0 | 0 |
| active | wheel | 20 | 0 | 16.5 | 17.0 | 20.8 | 20.8 | 0 | 0 |
| active | screenshot | 20 | 0 | 45.6 | 57.5 | 113.5 | 113.5 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.2 | 1.8 | 3.7 | 3.7 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.8 | 1.5 | 2.5 | 2.5 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.0 | 1.8 | 3.1 | 3.1 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.7 | 1.2 | 2.1 | 2.1 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.0 | 8.8 | 16.5 | 16.5 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.0 | 1.6 | 4.2 | 4.2 | 0 | 0 |
| inactive | click-release | 40 | 0 | 0.9 | 1.8 | 5.3 | 5.3 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.8 | 1.5 | 2.5 | 2.5 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 19.7 | 26.8 | 36.4 | 36.4 | 0 | 0 |
| inactive | wheel | 20 | 0 | 16.7 | 17.1 | 20.2 | 20.2 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 46.2 | 56.3 | 60.4 | 60.4 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 122 | [1, 3, 23, 39, 53, 76] | 40 | 2007 |
| quiet-0 | active | visible | True | 122 | [1, 3, 23, 39, 53, 76] | 40 | 2007 |
| quiet-10 | inactive | visible | True | 120 | [1, 21, 40, 55, 73, 89] | 40 | 2005 |
| quiet-10 | active | visible | True | 121 | [1, 21, 40, 56, 73, 89] | 40 | 2006 |
| after-rounds | inactive | visible | True | 120 | [18, 35, 55, 71, 88, 105] | 40 | 2001 |
| after-rounds | active | visible | True | 121 | [0, 18, 35, 54, 71, 88] | 40 | 2001 |
| frame-round-1 | inactive | visible | True | 121 | [1, 20, 41, 55, 70, 87] | 40 | 2007 |
| frame-round-1 | active | visible | True | 122 | [0, 1, 20, 41, 55, 70] | 40 | 2007 |
| frame-round-20 | inactive | visible | True | 121 | [11, 27, 47, 60, 60, 79] | 40 | 2003 |
| frame-round-20 | active | visible | True | 122 | [0, 12, 27, 47, 60, 79] | 40 | 2009 |
visibility log inactive: [[14, 'visible']] lifecycle []
visibility log active: [[28, 'visible']] lifecycle []

## Samples at or over 250 ms

