# v158-anti (Google Chrome for Testing 158.0.8127.36, setup product): 795 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 3.0 | 4.7 | 11.6 | 11.6 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.6 | 4.7 | 6.0 | 6.0 | 0 | 0 |
| active | locator-query | 40 | 0 | 3.1 | 4.9 | 9.0 | 9.0 | 0 | 0 |
| active | locator-attr | 40 | 0 | 2.3 | 3.9 | 7.1 | 7.1 | 0 | 0 |
| active | click-move | 40 | 0 | 3.1 | 13.2 | 22.7 | 22.7 | 0 | 0 |
| active | click-press | 40 | 0 | 2.8 | 4.3 | 6.2 | 6.2 | 0 | 0 |
| active | click-release | 40 | 0 | 2.6 | 5.0 | 13.0 | 13.0 | 0 | 0 |
| active | click-verify | 40 | 0 | 2.0 | 4.5 | 12.6 | 12.6 | 0 | 0 |
| active | frames-2 | 20 | 0 | 20.9 | 29.1 | 38.8 | 38.8 | 0 | 0 |
| active | wheel | 20 | 0 | 17.8 | 19.9 | 21.6 | 21.6 | 0 | 0 |
| active | screenshot | 20 | 0 | 45.7 | 58.4 | 137.4 | 137.4 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.8 | 3.0 | 6.5 | 6.5 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 1.7 | 2.9 | 5.4 | 5.4 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 3.0 | 5.1 | 9.9 | 9.9 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 2.0 | 3.2 | 8.8 | 8.8 | 0 | 0 |
| inactive | click-move | 40 | 0 | 2.8 | 6.0 | 17.9 | 17.9 | 0 | 0 |
| inactive | click-press | 40 | 0 | 2.5 | 3.4 | 3.8 | 3.8 | 0 | 0 |
| inactive | click-release | 40 | 0 | 2.1 | 3.6 | 6.7 | 6.7 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 1.6 | 3.3 | 4.9 | 4.9 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 19.8 | 25.5 | 37.5 | 37.5 | 0 | 0 |
| inactive | wheel | 20 | 0 | 17.4 | 20.1 | 20.8 | 20.8 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 44.8 | 57.2 | 58.6 | 58.6 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x9; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [1, 14, 31, 49, 67, 83] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 121 | [1, 14, 31, 49, 67, 83] | 40 | 2004 |
| quiet-10 | active | visible | True | 121 | [2, 17, 34, 49, 67, 84] | 40 | 2007 |
| quiet-10 | inactive | visible | True | 122 | [1, 17, 34, 49, 67, 83] | 40 | 2014 |
| hunt-0 | hunt | visible | True | 122 | [1, 9, 29, 44, 60, 75] | 40 | 2011 |
| hunt-after-evaluate | hunt | visible | True | 121 | [2, 22, 38, 55, 71, 87] | 40 | 2003 |
| hunt-after-dom-query | hunt | visible | True | 119 | [9, 24, 40, 56, 74, 90] | 40 | 2009 |
| hunt-after-moved | hunt | visible | True | 121 | [3, 23, 36, 55, 74, 89] | 40 | 2003 |
| hunt-after-pressed | hunt | visible | True | 121 | [5, 22, 39, 55, 72, 89] | 40 | 2009 |
| hunt-after-released | hunt | visible | True | 120 | [12, 33, 48, 66, 83, 99] | 40 | 2004 |
| hunt-10s-later | hunt | visible | True | 121 | [1, 13, 28, 47, 63, 81] | 40 | 2003 |
| after-rounds | inactive | visible | True | 121 | [1, 17, 36, 51, 65, 84] | 40 | 2001 |
| after-rounds | active | visible | True | 121 | [1, 16, 36, 51, 65, 83] | 40 | 2001 |
| frame-round-1 | inactive | visible | True | 121 | [0, 14, 35, 48, 65, 84] | 40 | 2008 |
| frame-round-1 | active | visible | True | 121 | [0, 14, 35, 48, 65, 84] | 40 | 2009 |
| frame-round-20 | inactive | visible | True | 122 | [10, 25, 44, 58, 58, 76] | 40 | 2012 |
| frame-round-20 | active | visible | True | 122 | [0, 10, 25, 44, 58, 76] | 40 | 2012 |
hunt: evaluate (Runtime.evaluate) answered ok=True in 5.3 ms
hunt: dom-query (DOM.getDocument) answered ok=True in 4.4 ms
hunt: moved (Input.dispatchMouseEvent) answered ok=True in 15.9 ms
hunt: pressed (Input.dispatchMouseEvent) answered ok=True in 7.3 ms
hunt: released (Input.dispatchMouseEvent) answered ok=True in 8.4 ms
visibility log inactive: [[32, 'visible']] lifecycle []
visibility log active: [[67, 'visible']] lifecycle []

## Samples at or over 250 ms

