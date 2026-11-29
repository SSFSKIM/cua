# v158-norb (Google Chrome for Testing 158.0.8127.36, setup product): 795 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.8 | 4.9 | 7.3 | 7.3 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.3 | 3.8 | 5.5 | 5.5 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.7 | 4.0 | 9.9 | 9.9 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.8 | 3.8 | 4.1 | 4.1 | 0 | 0 |
| active | click-move | 40 | 0 | 2.3 | 4.5 | 14.9 | 14.9 | 0 | 0 |
| active | click-press | 40 | 0 | 2.4 | 3.7 | 14.2 | 14.2 | 0 | 0 |
| active | click-release | 40 | 0 | 1.8 | 4.5 | 8.8 | 8.8 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.3 | 2.7 | 5.1 | 5.1 | 0 | 0 |
| active | frames-2 | 20 | 0 | 18.1 | 26.8 | 39.5 | 39.5 | 0 | 0 |
| active | wheel | 20 | 0 | 16.9 | 18.1 | 19.5 | 19.5 | 0 | 0 |
| active | screenshot | 20 | 0 | 48.7 | 60.6 | 125.8 | 125.8 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.4 | 2.6 | 8.4 | 8.4 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 1.1 | 2.5 | 4.5 | 4.5 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.6 | 3.5 | 4.1 | 4.1 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 1.0 | 1.9 | 2.7 | 2.7 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.5 | 3.1 | 5.0 | 5.0 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.6 | 3.3 | 3.9 | 3.9 | 0 | 0 |
| inactive | click-release | 40 | 0 | 1.6 | 2.6 | 4.1 | 4.1 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 1.1 | 1.8 | 2.9 | 2.9 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 17.9 | 25.3 | 26.2 | 26.2 | 0 | 0 |
| inactive | wheel | 20 | 0 | 17.7 | 18.6 | 20.4 | 20.4 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 50.3 | 57.0 | 60.8 | 60.8 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x9; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 121 | [0, 14, 30, 45, 64, 81] | 40 | 2001 |
| quiet-0 | active | visible | True | 121 | [0, 14, 30, 45, 64, 81] | 40 | 2002 |
| quiet-10 | inactive | visible | True | 121 | [2, 16, 33, 50, 67, 83] | 40 | 2003 |
| quiet-10 | active | visible | True | 121 | [3, 17, 33, 50, 67, 83] | 40 | 2004 |
| hunt-0 | hunt | visible | True | 122 | [1, 6, 23, 39, 56, 76] | 40 | 2009 |
| hunt-after-evaluate | hunt | visible | True | 121 | [3, 23, 38, 56, 73, 89] | 40 | 2006 |
| hunt-after-dom-query | hunt | visible | True | 119 | [6, 26, 42, 55, 75, 90] | 40 | 2025 |
| hunt-after-moved | hunt | visible | True | 121 | [4, 24, 41, 58, 74, 91] | 40 | 2008 |
| hunt-after-pressed | hunt | visible | True | 120 | [17, 36, 53, 68, 87, 103] | 40 | 2009 |
| hunt-after-released | hunt | visible | True | 120 | [19, 33, 52, 70, 86, 99] | 40 | 2001 |
| hunt-10s-later | hunt | visible | True | 121 | [4, 22, 39, 52, 69, 88] | 40 | 2006 |
| after-rounds | active | visible | True | 121 | [1, 10, 27, 47, 64, 77] | 40 | 2007 |
| after-rounds | inactive | visible | True | 121 | [1, 10, 27, 47, 64, 77] | 40 | 2007 |
| frame-round-1 | active | visible | True | 122 | [0, 1, 18, 39, 55, 71] | 40 | 2006 |
| frame-round-1 | inactive | visible | True | 121 | [1, 18, 39, 55, 71, 88] | 40 | 2006 |
| frame-round-20 | active | visible | True | 121 | [0, 15, 28, 48, 65, 80] | 40 | 2003 |
| frame-round-20 | inactive | visible | True | 121 | [15, 28, 47, 65, 65, 80] | 40 | 2005 |
hunt: evaluate (Runtime.evaluate) answered ok=True in 4.3 ms
hunt: dom-query (DOM.getDocument) answered ok=True in 4.2 ms
hunt: moved (Input.dispatchMouseEvent) answered ok=True in 15.9 ms
hunt: pressed (Input.dispatchMouseEvent) answered ok=True in 7.6 ms
hunt: released (Input.dispatchMouseEvent) answered ok=True in 3.9 ms
visibility log active: [[24, 'visible']] lifecycle []
visibility log inactive: [[27, 'visible']] lifecycle []

## Samples at or over 250 ms

