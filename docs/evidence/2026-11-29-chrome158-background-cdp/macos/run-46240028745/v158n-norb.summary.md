# v158n-norb (Google Chrome for Testing 158.0.8127.88, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.4 | 3.9 | 5.6 | 5.6 | 0 | 0 |
| active | dom-query | 40 | 0 | 1.9 | 3.1 | 4.1 | 4.1 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.2 | 3.7 | 5.1 | 5.1 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 2.4 | 3.8 | 3.8 | 0 | 0 |
| active | click-move | 40 | 0 | 2.4 | 4.5 | 13.0 | 13.0 | 0 | 0 |
| active | click-press | 40 | 0 | 2.1 | 2.8 | 7.3 | 7.3 | 0 | 0 |
| active | click-release | 40 | 0 | 1.9 | 3.1 | 6.3 | 6.3 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.4 | 2.4 | 15.0 | 15.0 | 0 | 0 |
| active | frames-2 | 20 | 0 | 16.4 | 32.3 | 36.0 | 36.0 | 0 | 0 |
| active | wheel | 20 | 0 | 17.8 | 19.9 | 20.8 | 20.8 | 0 | 0 |
| active | screenshot | 20 | 0 | 48.8 | 53.0 | 91.5 | 91.5 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.1 | 2.1 | 2.2 | 2.2 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.8 | 1.7 | 2.2 | 2.2 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.1 | 1.7 | 2.3 | 2.3 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.7 | 1.0 | 1.6 | 1.6 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.1 | 5.8 | 10.9 | 10.9 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.1 | 1.7 | 3.9 | 3.9 | 0 | 0 |
| inactive | click-release | 40 | 0 | 0.9 | 1.5 | 2.2 | 2.2 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.8 | 1.2 | 1.8 | 1.8 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 31.3 | 36.4 | 36.9 | 36.9 | 0 | 0 |
| inactive | wheel | 20 | 0 | 16.8 | 18.1 | 18.7 | 18.7 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 58.3 | 65.1 | 71.1 | 71.1 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [0, 13, 28, 43, 66, 80] | 40 | 2001 |
| quiet-0 | inactive | visible | True | 121 | [1, 13, 29, 43, 66, 80] | 40 | 2001 |
| quiet-10 | inactive | visible | True | 121 | [2, 17, 39, 53, 70, 87] | 40 | 2014 |
| quiet-10 | active | visible | True | 121 | [2, 17, 39, 53, 70, 87] | 40 | 2014 |
| after-rounds | active | visible | True | 120 | [6, 23, 44, 58, 77, 92] | 40 | 2011 |
| after-rounds | inactive | visible | True | 122 | [0, 6, 23, 44, 58, 77] | 40 | 2012 |
| frame-round-1 | inactive | visible | True | 120 | [14, 32, 46, 60, 83, 97] | 40 | 2010 |
| frame-round-1 | active | visible | True | 121 | [0, 14, 32, 46, 60, 83] | 40 | 2010 |
| frame-round-20 | inactive | visible | True | 121 | [17, 32, 50, 68, 68, 82] | 40 | 2007 |
| frame-round-20 | active | visible | True | 120 | [17, 32, 49, 68, 82, 102] | 40 | 2008 |
visibility log active: [[24, 'visible']] lifecycle []
visibility log inactive: [[13, 'visible']] lifecycle []

## Samples at or over 250 ms

