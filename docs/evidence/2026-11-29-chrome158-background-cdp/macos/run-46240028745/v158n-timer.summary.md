# v158n-timer (Google Chrome for Testing 158.0.8127.88, setup product): 795 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 40 | 0 | 2.9 | 4.2 | 5.1 | 5.1 | 0 | 0 |
| active | dom-query | 40 | 0 | 2.0 | 3.0 | 3.7 | 3.7 | 0 | 0 |
| active | locator-query | 40 | 0 | 2.3 | 3.6 | 4.3 | 4.3 | 0 | 0 |
| active | locator-attr | 40 | 0 | 1.7 | 2.3 | 2.8 | 2.8 | 0 | 0 |
| active | click-move | 40 | 0 | 2.2 | 4.5 | 15.4 | 15.4 | 0 | 0 |
| active | click-press | 40 | 0 | 2.0 | 2.6 | 3.4 | 3.4 | 0 | 0 |
| active | click-release | 40 | 0 | 1.8 | 2.9 | 4.4 | 4.4 | 0 | 0 |
| active | click-verify | 40 | 0 | 1.3 | 2.2 | 2.7 | 2.7 | 0 | 0 |
| active | frames-2 | 20 | 0 | 29.0 | 34.9 | 37.4 | 37.4 | 0 | 0 |
| active | wheel | 20 | 0 | 17.0 | 18.5 | 19.9 | 19.9 | 0 | 0 |
| active | screenshot | 20 | 0 | 48.8 | 63.4 | 93.0 | 93.0 | 0 | 0 |
| inactive | evaluate | 40 | 0 | 1.1 | 2.1 | 3.5 | 3.5 | 0 | 0 |
| inactive | dom-query | 40 | 0 | 0.9 | 1.7 | 2.8 | 2.8 | 0 | 0 |
| inactive | locator-query | 40 | 0 | 1.1 | 1.9 | 4.7 | 4.7 | 0 | 0 |
| inactive | locator-attr | 40 | 0 | 0.7 | 1.4 | 3.0 | 3.0 | 0 | 0 |
| inactive | click-move | 40 | 0 | 1.0 | 3.1 | 13.2 | 13.2 | 0 | 0 |
| inactive | click-press | 40 | 0 | 1.0 | 1.4 | 2.1 | 2.1 | 0 | 0 |
| inactive | click-release | 40 | 0 | 0.9 | 1.2 | 2.0 | 2.0 | 0 | 0 |
| inactive | click-verify | 40 | 0 | 0.7 | 1.0 | 3.4 | 3.4 | 0 | 0 |
| inactive | frames-2 | 20 | 0 | 22.4 | 35.5 | 38.4 | 38.4 | 0 | 0 |
| inactive | wheel | 20 | 0 | 16.4 | 17.6 | 20.8 | 20.8 | 0 | 0 |
| inactive | screenshot | 20 | 0 | 51.8 | 57.5 | 64.3 | 64.3 | 0 | 0 |

clicks the page saw, per cell: active 40/40, inactive 40/40

window changes: none

screenshots by route, per cell: active screencast 20; inactive screencast 20
two-frame waits cut at the 5 s cap, per cell: active 0/20, inactive 0/20
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [0, 16, 35, 52, 69, 85] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 120 | [1, 16, 35, 52, 69, 85] | 40 | 2004 |
| quiet-10 | inactive | visible | True | 121 | [2, 10, 27, 47, 64, 82] | 40 | 2002 |
| quiet-10 | active | visible | True | 121 | [2, 10, 27, 47, 64, 82] | 40 | 2009 |
| hunt-0 | hunt | visible | True | 121 | [2, 15, 31, 48, 69, 81] | 40 | 2005 |
| hunt-after-evaluate | hunt | visible | True | 120 | [0, 19, 40, 55, 71, 85] | 40 | 2008 |
| hunt-after-dom-query | hunt | visible | True | 119 | [0, 15, 39, 51, 66, 85] | 40 | 2003 |
| hunt-after-moved | hunt | visible | True | 120 | [6, 23, 40, 57, 76, 90] | 40 | 2005 |
| hunt-after-pressed | hunt | visible | True | 120 | [6, 24, 42, 57, 79, 94] | 40 | 2005 |
| hunt-after-released | hunt | visible | True | 120 | [6, 25, 45, 56, 80, 89] | 40 | 2006 |
| hunt-10s-later | hunt | visible | True | 121 | [1, 2, 19, 42, 52, 73] | 40 | 2009 |
| after-rounds | active | visible | True | 121 | [0, 14, 34, 52, 68, 80] | 40 | 2002 |
| after-rounds | inactive | visible | True | 121 | [0, 14, 34, 52, 68, 80] | 40 | 2002 |
| frame-round-1 | inactive | visible | True | 119 | [17, 34, 51, 67, 79, 101] | 40 | 2001 |
| frame-round-1 | active | visible | True | 121 | [0, 17, 33, 51, 67, 79] | 40 | 2002 |
| frame-round-20 | inactive | visible | True | 120 | [14, 32, 50, 65, 66, 83] | 40 | 2002 |
| frame-round-20 | active | visible | True | 121 | [0, 14, 32, 49, 66, 83] | 40 | 2002 |
hunt: evaluate (Runtime.evaluate) answered ok=True in 2.4 ms
hunt: dom-query (DOM.getDocument) answered ok=True in 4.6 ms
hunt: moved (Input.dispatchMouseEvent) answered ok=True in 16.9 ms
hunt: pressed (Input.dispatchMouseEvent) answered ok=True in 7.4 ms
hunt: released (Input.dispatchMouseEvent) answered ok=True in 6.8 ms
visibility log active: [[17, 'visible']] lifecycle []
visibility log inactive: [[12, 'visible']] lifecycle []

## Samples at or over 250 ms

