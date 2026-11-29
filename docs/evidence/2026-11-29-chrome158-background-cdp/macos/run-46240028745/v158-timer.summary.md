# v158-timer (Google Chrome for Testing 158.0.8127.36, setup product): 795 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 3.4 | 6.3 | 11.9 | 11.9 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.0 | 3.1 | 5.1 | 5.1 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.6 | 4.2 | 11.1 | 11.1 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.9 | 2.3 | 2.9 | 2.9 | 0 | 0 |
| active | click-move | 40 | 0 | 2.3 | 5.4 | 17.7 | 17.7 | 0 | 0 |
| active | click-press | 40 | 0 | 2.2 | 3.1 | 10.6 | 10.6 | 0 | 0 |
| active | click-release | 40 | 0 | 2.1 | 3.5 | 12.2 | 12.2 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.8 | 2.7 | 4.2 | 4.2 | 0 | 0 |
| active | frames-2 | 20 | 0 | 17.6 | 29.5 | 34.1 | 34.1 | 0 | 0 |
| active | wheel | 20 | 0 | 17.3 | 18.7 | 19.8 | 19.8 | 0 | 0 |
| active | screenshot | 20 | 0 | 49.4 | 59.4 | 121.8 | 121.8 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.7 | 2.5 | 8.7 | 8.7 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 1.3 | 2.1 | 6.4 | 6.4 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.9 | 3.7 | 8.7 | 8.7 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 1.2 | 2.6 | 5.7 | 5.7 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.8 | 5.8 | 19.3 | 19.3 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.3 | 3.1 | 4.4 | 4.4 | 0 | 0 |
| inactive | click-release | 40 | 0 | 1.4 | 3.2 | 4.1 | 4.1 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 1.0 | 2.0 | 3.3 | 3.3 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 16.5 | 29.8 | 33.0 | 33.0 | 0 | 0 |
| inactive | wheel | 20 | 0 | 17.1 | 17.8 | 20.9 | 20.9 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 48.4 | 56.3 | 64.4 | 64.4 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 121 | [2, 10, 29, 46, 62, 81] | 40 | 2007 |
| quiet-0 | active | visible | True | 122 | [1, 10, 29, 46, 62, 81] | 40 | 2010 |
| quiet-10 | active | visible | True | 121 | [5, 23, 34, 54, 68, 84] | 40 | 2006 |
| quiet-10 | inactive | visible | True | 120 | [7, 25, 36, 56, 70, 86] | 40 | 2008 |
| hunt-0 | hunt | visible | True | 121 | [2, 16, 32, 50, 69, 86] | 40 | 2004 |
| hunt-after-evaluate | hunt | visible | True | 120 | [1, 19, 35, 56, 71, 91] | 40 | 2006 |
| hunt-after-dom-query | hunt | visible | True | 118 | [4, 21, 40, 59, 75, 87] | 40 | 2005 |
| hunt-after-moved | hunt | visible | True | 120 | [11, 29, 45, 66, 80, 98] | 40 | 2004 |
| hunt-after-pressed | hunt | visible | True | 120 | [10, 26, 44, 60, 77, 92] | 40 | 2002 |
| hunt-after-released | hunt | visible | True | 118 | [6, 23, 45, 56, 73, 95] | 40 | 2004 |
| hunt-10s-later | hunt | visible | True | 121 | [11, 12, 31, 46, 59, 82] | 40 | 2004 |
| after-rounds | active | visible | True | 121 | [1, 6, 24, 44, 59, 76] | 40 | 2009 |
| after-rounds | inactive | visible | True | 120 | [6, 24, 43, 59, 76, 91] | 40 | 2009 |
| frame-round-1 | active | visible | True | 121 | [0, 13, 27, 47, 62, 76] | 40 | 2000 |
| frame-round-1 | inactive | visible | True | 120 | [13, 27, 47, 62, 76, 97] | 40 | 2000 |
| frame-round-20 | inactive | visible | True | 121 | [11, 28, 44, 58, 58, 79] | 40 | 2005 |
| frame-round-20 | active | visible | True | 122 | [0, 11, 28, 44, 58, 79] | 40 | 2009 |
hunt: evaluate (Runtime.evaluate) answered ok=True in 3.5 ms
hunt: dom-query (DOM.getDocument) answered ok=True in 3.5 ms
hunt: moved (Input.dispatchMouseEvent) answered ok=True in 17.8 ms
hunt: pressed (Input.dispatchMouseEvent) answered ok=True in 7.3 ms
hunt: released (Input.dispatchMouseEvent) answered ok=True in 29.5 ms
visibility log active: [[48, 'visible']] lifecycle []
visibility log inactive: [[45, 'visible']] lifecycle []

## Samples at or over 250 ms

