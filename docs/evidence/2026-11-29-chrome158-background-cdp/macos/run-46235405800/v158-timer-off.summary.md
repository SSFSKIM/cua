# v158-timer-off (Google Chrome for Testing 158.0.8127.36, setup product): 795 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.9 | 6.2 | 12.2 | 12.2 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.4 | 4.0 | 5.6 | 5.6 | 0 | 0 |
| active | locator-query | 40 | 0 | 3.2 | 4.1 | 8.4 | 8.4 | 0 | 0 |
| active | locator-attr | 40 | 0 | 2.1 | 3.0 | 4.5 | 4.5 | 0 | 0 |
| active | click-move | 40 | 0 | 2.9 | 7.1 | 15.6 | 15.6 | 0 | 0 |
| active | click-press | 40 | 0 | 2.7 | 4.2 | 8.3 | 8.3 | 0 | 0 |
| active | click-release | 40 | 0 | 2.3 | 4.4 | 11.3 | 11.3 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.9 | 3.6 | 5.5 | 5.5 | 0 | 0 |
| active | frames-2 | 20 | 0 | 19.6 | 33.4 | 36.5 | 36.5 | 0 | 0 |
| active | wheel | 20 | 0 | 17.5 | 19.0 | 20.3 | 20.3 | 0 | 0 |
| active | screenshot | 20 | 0 | 50.8 | 61.9 | 134.6 | 134.6 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 2.0 | 3.5 | 8.5 | 8.5 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 2.0 | 3.4 | 6.5 | 6.5 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 2.6 | 4.3 | 6.0 | 6.0 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 2.0 | 3.3 | 7.8 | 7.8 | 0 | 0 |
| inactive | click-move | 40 | 0 | 2.7 | 5.5 | 20.7 | 20.7 | 0 | 0 |
| inactive | click-press | 40 | 0 | 2.3 | 3.8 | 10.5 | 10.5 | 0 | 0 |
| inactive | click-release | 40 | 0 | 2.3 | 3.6 | 5.9 | 5.9 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 1.8 | 2.9 | 3.5 | 3.5 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 16.9 | 35.1 | 37.4 | 37.4 | 0 | 0 |
| inactive | wheel | 20 | 0 | 17.4 | 20.4 | 21.2 | 21.2 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 46.8 | 59.8 | 65.4 | 65.4 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 119 | [1, 19, 33, 53, 70, 83] | 40 | 2003 |
| quiet-0 | inactive | visible | True | 120 | [1, 19, 33, 52, 70, 83] | 40 | 2003 |
| quiet-10 | inactive | visible | True | 120 | [2, 18, 31, 49, 64, 85] | 40 | 2003 |
| quiet-10 | active | visible | True | 121 | [1, 19, 31, 50, 65, 85] | 40 | 2006 |
| hunt-0 | hunt | visible | True | 121 | [1, 16, 26, 44, 62, 75] | 40 | 2003 |
| hunt-after-evaluate | hunt | visible | True | 120 | [17, 31, 47, 67, 84, 98] | 40 | 2001 |
| hunt-after-dom-query | hunt | visible | True | 118 | [0, 13, 30, 47, 63, 80] | 40 | 2002 |
| hunt-after-moved | hunt | visible | True | 120 | [0, 20, 25, 78, 84, 93] | 40 | 2004 |
| hunt-after-pressed | hunt | visible | True | 121 | [1, 11, 28, 47, 62, 81] | 40 | 2001 |
| hunt-after-released | hunt | visible | True | 120 | [9, 45, 45, 62, 79, 95] | 40 | 2004 |
| hunt-10s-later | hunt | visible | True | 121 | [11, 15, 32, 49, 66, 82] | 40 | 2002 |
| after-rounds | active | visible | True | 122 | [0, 3, 23, 40, 57, 73] | 40 | 2003 |
| after-rounds | inactive | visible | True | 121 | [1, 3, 23, 40, 57, 73] | 40 | 2004 |
| frame-round-1 | inactive | visible | True | 121 | [1, 12, 33, 46, 64, 82] | 40 | 2003 |
| frame-round-1 | active | visible | True | 122 | [0, 12, 33, 46, 64, 82] | 40 | 2015 |
| frame-round-20 | active | visible | True | 121 | [0, 14, 31, 45, 64, 81] | 40 | 2001 |
| frame-round-20 | inactive | visible | True | 121 | [15, 31, 45, 64, 64, 82] | 40 | 2002 |
hunt: evaluate (Runtime.evaluate) answered ok=True in 3.0 ms
hunt: dom-query (DOM.getDocument) answered ok=True in 109.8 ms
hunt: moved (Input.dispatchMouseEvent) answered ok=True in 283.7 ms
hunt: pressed (Input.dispatchMouseEvent) answered ok=True in 242.7 ms
hunt: released (Input.dispatchMouseEvent) answered ok=True in 95.8 ms
visibility log active: [[85, 'visible']] lifecycle []
visibility log inactive: [[31, 'visible']] lifecycle []

## Samples at or over 250 ms

