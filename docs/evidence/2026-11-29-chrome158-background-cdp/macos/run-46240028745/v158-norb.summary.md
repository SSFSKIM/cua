# v158-norb (Google Chrome for Testing 158.0.8127.36, setup product): 782 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.6 | 4.4 | 13.3 | 13.3 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.0 | 3.1 | 5.5 | 5.5 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.4 | 3.2 | 3.8 | 3.8 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 2.1 | 3.3 | 3.3 | 0 | 0 |
| active | click-move | 40 | 0 | 2.2 | 5.9 | 16.6 | 16.6 | 0 | 0 |
| active | click-press | 40 | 0 | 2.1 | 2.7 | 4.4 | 4.4 | 0 | 0 |
| active | click-release | 40 | 0 | 2.0 | 3.2 | 3.7 | 3.7 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.8 | 2.7 | 3.0 | 3.0 | 0 | 0 |
| active | frames-2 | 20 | 0 | 15.7 | 34.5 | 37.7 | 37.7 | 0 | 0 |
| active | wheel | 20 | 0 | 16.4 | 20.5 | 24.6 | 24.6 | 0 | 0 |
| active | screenshot | 20 | 0 | 51.7 | 58.5 | 131.1 | 131.1 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.6 | 2.7 | 2.9 | 2.9 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 1.5 | 2.5 | 3.4 | 3.4 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.7 | 2.9 | 3.8 | 3.8 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 1.3 | 2.5 | 2.9 | 2.9 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.7 | 9.5 | 17.2 | 17.2 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.4 | 2.2 | 3.7 | 3.7 | 0 | 0 |
| inactive | click-release | 40 | 0 | 1.3 | 1.9 | 3.6 | 3.6 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 1.1 | 1.9 | 2.2 | 2.2 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 19.4 | 27.8 | 35.8 | 35.8 | 0 | 0 |
| inactive | wheel | 20 | 0 | 16.5 | 18.3 | 18.8 | 18.8 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 53.9 | 58.3 | 59.0 | 59.0 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x6; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 122 | [1, 3, 22, 38, 54, 70] | 40 | 2003 |
| quiet-0 | active | visible | True | 122 | [1, 3, 22, 38, 54, 70] | 40 | 2003 |
| quiet-10 | inactive | visible | True | 121 | [1, 7, 29, 41, 57, 72] | 40 | 2005 |
| quiet-10 | active | visible | True | 121 | [1, 7, 29, 41, 58, 73] | 40 | 2006 |
| after-rounds | active | visible | True | 121 | [1, 2, 18, 35, 53, 69] | 40 | 2003 |
| after-rounds | inactive | visible | True | 122 | [1, 2, 18, 35, 53, 69] | 40 | 2004 |
| frame-round-1 | active | visible | True | 121 | [0, 13, 31, 47, 64, 78] | 40 | 2009 |
| frame-round-1 | inactive | visible | True | 121 | [13, 31, 47, 64, 78, 92] | 40 | 2009 |
| frame-round-20 | active | visible | True | 121 | [0, 11, 25, 44, 60, 76] | 40 | 2011 |
| frame-round-20 | inactive | visible | True | 122 | [11, 25, 43, 60, 61, 76] | 40 | 2012 |
visibility log active: [[26, 'visible']] lifecycle []
visibility log inactive: [[30, 'visible']] lifecycle []

## Samples at or over 250 ms

