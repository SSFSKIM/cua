# v157-timer (Google Chrome for Testing 157.0.8103.78, setup product): 795 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.8 | 4.4 | 5.1 | 5.1 | 0 | 0 |
| active | dom-query | 40 | 0 | 1.9 | 3.2 | 6.6 | 6.6 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.7 | 3.5 | 4.6 | 4.6 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 2.7 | 7.1 | 7.1 | 0 | 0 |
| active | click-move | 40 | 0 | 2.7 | 14.3 | 19.8 | 19.8 | 0 | 0 |
| active | click-press | 40 | 0 | 2.2 | 2.8 | 3.2 | 3.2 | 0 | 0 |
| active | click-release | 40 | 0 | 2.0 | 2.6 | 4.8 | 4.8 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.7 | 2.1 | 3.8 | 3.8 | 0 | 0 |
| active | frames-2 | 20 | 0 | 16.5 | 30.4 | 49.7 | 49.7 | 0 | 0 |
| active | wheel | 20 | 0 | 19.1 | 35.5 | 38.7 | 38.7 | 0 | 0 |
| active | screenshot | 20 | 0 | 49.4 | 57.9 | 99.7 | 99.7 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.1 | 1.7 | 2.4 | 2.4 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.8 | 1.3 | 6.0 | 6.0 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.1 | 1.8 | 3.5 | 3.5 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.8 | 1.2 | 1.6 | 1.6 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.1 | 1.4 | 8.9 | 8.9 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.0 | 1.8 | 2.8 | 2.8 | 0 | 0 |
| inactive | click-release | 40 | 0 | 0.9 | 1.4 | 2.9 | 2.9 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.8 | 1.4 | 1.5 | 1.5 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 17.2 | 33.6 | 34.8 | 34.8 | 0 | 0 |
| inactive | wheel | 20 | 0 | 18.1 | 19.7 | 21.2 | 21.2 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 51.1 | 56.3 | 59.2 | 59.2 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | inactive | visible | True | 120 | [0, 26, 46, 57, 77, 92] | 40 | 2007 |
| quiet-0 | active | visible | True | 98 | [0, 26, 57, 92, 126, 155] | 40 | 2014 |
| quiet-10 | active | visible | True | 107 | [1, 15, 35, 50, 69, 86] | 40 | 2002 |
| quiet-10 | inactive | visible | True | 121 | [1, 15, 35, 49, 69, 85] | 40 | 2001 |
| hunt-0 | hunt | visible | True | 121 | [1, 6, 26, 45, 65, 74] | 40 | 2005 |
| hunt-after-evaluate | hunt | visible | True | 121 | [1, 11, 28, 45, 63, 78] | 40 | 2001 |
| hunt-after-dom-query | hunt | visible | True | 118 | [4, 19, 37, 54, 71, 88] | 40 | 2004 |
| hunt-after-moved | hunt | visible | True | 120 | [3, 22, 42, 56, 75, 92] | 40 | 2004 |
| hunt-after-pressed | hunt | visible | True | 120 | [7, 23, 39, 59, 77, 95] | 40 | 2006 |
| hunt-after-released | hunt | visible | True | 120 | [6, 23, 42, 61, 78, 95] | 40 | 2002 |
| hunt-10s-later | hunt | visible | True | 120 | [1, 17, 42, 49, 64, 84] | 40 | 2005 |
| after-rounds | inactive | visible | True | 121 | [0, 15, 35, 55, 67, 86] | 40 | 2003 |
| after-rounds | active | visible | True | 105 | [0, 15, 35, 67, 86, 100] | 40 | 2016 |
| frame-round-1 | active | visible | True | 102 | [0, 0, 16, 36, 53, 84] | 40 | 2003 |
| frame-round-1 | inactive | visible | True | 120 | [16, 36, 53, 75, 84, 102] | 40 | 2003 |
| frame-round-20 | inactive | visible | True | 121 | [8, 27, 42, 62, 63, 78] | 40 | 2006 |
| frame-round-20 | active | visible | True | 97 | [0, 8, 43, 62, 78, 98] | 40 | 2008 |
hunt: evaluate (Runtime.evaluate) answered ok=True in 2.9 ms
hunt: dom-query (DOM.getDocument) answered ok=True in 1.8 ms
hunt: moved (Input.dispatchMouseEvent) answered ok=True in 6.6 ms
hunt: pressed (Input.dispatchMouseEvent) answered ok=True in 6.5 ms
hunt: released (Input.dispatchMouseEvent) answered ok=True in 5.8 ms
visibility log inactive: [[15, 'visible']] lifecycle []
visibility log active: [[22, 'visible']] lifecycle []

## Samples at or over 250 ms

