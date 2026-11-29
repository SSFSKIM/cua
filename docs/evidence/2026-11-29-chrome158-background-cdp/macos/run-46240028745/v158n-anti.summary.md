# v158n-anti (Google Chrome for Testing 158.0.8127.88, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.3 | 4.2 | 7.0 | 7.0 | 0 | 0 |
| active | dom-query | 40 | 0 | 1.8 | 3.0 | 4.4 | 4.4 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.4 | 3.7 | 4.1 | 4.1 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 2.1 | 2.9 | 2.9 | 0 | 0 |
| active | click-move | 40 | 0 | 2.4 | 8.4 | 16.0 | 16.0 | 0 | 0 |
| active | click-press | 40 | 0 | 2.0 | 2.7 | 4.0 | 4.0 | 0 | 0 |
| active | click-release | 40 | 0 | 1.8 | 3.2 | 3.5 | 3.5 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.2 | 2.2 | 4.7 | 4.7 | 0 | 0 |
| active | frames-2 | 20 | 0 | 22.4 | 32.2 | 37.5 | 37.5 | 0 | 0 |
| active | wheel | 20 | 0 | 16.9 | 19.1 | 20.8 | 20.8 | 0 | 0 |
| active | screenshot | 20 | 0 | 51.2 | 61.1 | 101.0 | 101.0 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.0 | 2.1 | 3.4 | 3.4 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.8 | 1.5 | 2.4 | 2.4 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.0 | 1.8 | 2.7 | 2.7 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.7 | 1.4 | 2.5 | 2.5 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.0 | 3.7 | 9.7 | 9.7 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.0 | 1.8 | 3.2 | 3.2 | 0 | 0 |
| inactive | click-release | 40 | 0 | 0.9 | 1.6 | 2.4 | 2.4 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.7 | 1.2 | 1.7 | 1.7 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 31.9 | 37.0 | 37.9 | 37.9 | 0 | 0 |
| inactive | wheel | 20 | 0 | 17.3 | 18.0 | 24.3 | 24.3 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 58.5 | 64.4 | 67.2 | 67.2 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 11, 27, 44, 61, 78] | 40 | 2011 |
| quiet-0 | inactive | visible | True | 122 | [1, 11, 27, 44, 61, 78] | 40 | 2011 |
| quiet-10 | active | visible | True | 122 | [2, 7, 24, 40, 57, 75] | 40 | 2007 |
| quiet-10 | inactive | visible | True | 122 | [2, 7, 24, 40, 57, 75] | 40 | 2007 |
| after-rounds | active | visible | True | 120 | [13, 28, 44, 59, 83, 96] | 40 | 2014 |
| after-rounds | inactive | visible | True | 122 | [0, 13, 28, 44, 59, 83] | 40 | 2014 |
| frame-round-1 | inactive | visible | True | 120 | [11, 27, 44, 61, 77, 94] | 40 | 2005 |
| frame-round-1 | active | visible | True | 121 | [0, 11, 27, 44, 61, 77] | 40 | 2012 |
| frame-round-20 | inactive | visible | True | 121 | [9, 29, 45, 65, 66, 77] | 40 | 2013 |
| frame-round-20 | active | visible | True | 121 | [9, 29, 46, 66, 77, 98] | 40 | 2014 |
visibility log active: [[17, 'visible']] lifecycle []
visibility log inactive: [[15, 'visible']] lifecycle []

## Samples at or over 250 ms

