# v157-norb (Google Chrome for Testing 157.0.8103.78, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.5 | 4.2 | 8.7 | 8.7 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.0 | 3.2 | 3.5 | 3.5 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.3 | 3.8 | 4.6 | 4.6 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.6 | 2.4 | 3.0 | 3.0 | 0 | 0 |
| active | click-move | 40 | 0 | 2.4 | 4.5 | 13.2 | 13.2 | 0 | 0 |
| active | click-press | 40 | 0 | 2.2 | 3.3 | 20.9 | 20.9 | 0 | 0 |
| active | click-release | 40 | 0 | 2.0 | 3.1 | 7.0 | 7.0 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.5 | 2.5 | 8.0 | 8.0 | 0 | 0 |
| active | frames-2 | 20 | 0 | 18.5 | 34.3 | 43.8 | 43.8 | 0 | 0 |
| active | wheel | 20 | 0 | 25.2 | 36.9 | 46.7 | 46.7 | 0 | 0 |
| active | screenshot | 20 | 0 | 50.6 | 56.1 | 128.1 | 128.1 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.3 | 3.4 | 4.3 | 4.3 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 1.1 | 1.9 | 3.3 | 3.3 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.4 | 2.9 | 5.0 | 5.0 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 1.0 | 1.4 | 3.1 | 3.1 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.5 | 10.3 | 20.3 | 20.3 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.5 | 2.1 | 3.6 | 3.6 | 0 | 0 |
| inactive | click-release | 40 | 0 | 1.3 | 2.6 | 3.9 | 3.9 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 1.1 | 2.0 | 3.9 | 3.9 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 18.7 | 37.5 | 46.3 | 46.3 | 0 | 0 |
| inactive | wheel | 20 | 0 | 32.2 | 36.8 | 47.9 | 47.9 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 52.1 | 60.8 | 64.1 | 64.1 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 87 | [1, 20, 36, 55, 84, 112] | 40 | 2001 |
| quiet-0 | inactive | visible | True | 87 | [1, 20, 37, 55, 85, 112] | 40 | 2008 |
| quiet-10 | active | visible | True | 84 | [2, 14, 37, 64, 84, 114] | 40 | 2002 |
| quiet-10 | inactive | visible | True | 84 | [2, 13, 36, 64, 84, 114] | 40 | 2002 |
| after-rounds | active | visible | True | 79 | [17, 38, 58, 89, 124, 142] | 40 | 2003 |
| after-rounds | inactive | visible | True | 80 | [0, 17, 38, 58, 89, 124] | 40 | 2004 |
| frame-round-1 | inactive | visible | True | 81 | [15, 35, 64, 99, 136, 166] | 40 | 2003 |
| frame-round-1 | active | visible | True | 84 | [0, 0, 15, 35, 64, 99] | 40 | 2003 |
| frame-round-20 | active | visible | True | 91 | [1, 13, 31, 64, 84, 107] | 40 | 2002 |
| frame-round-20 | inactive | visible | True | 93 | [13, 31, 64, 64, 84, 107] | 40 | 2002 |
visibility log active: [[14, 'visible']] lifecycle []
visibility log inactive: [[14, 'visible']] lifecycle []

## Samples at or over 250 ms

