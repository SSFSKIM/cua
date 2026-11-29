# abfix-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 383 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 1.8 | 41.4 | 41.4 | 41.4 | 0 | 0 |
| active | dom-query | 3 | 0 | 0.8 | 46.8 | 46.8 | 46.8 | 0 | 0 |
| active | locator-query | 3 | 0 | 1.1 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| active | locator-attr | 3 | 0 | 0.8 | 0.8 | 0.8 | 0.8 | 0 | 0 |
| active | click-move | 3 | 0 | 1.1 | 14.8 | 14.8 | 14.8 | 0 | 0 |
| active | click-press | 3 | 0 | 1.0 | 14.4 | 14.4 | 14.4 | 0 | 0 |
| active | click-release | 3 | 0 | 0.9 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| active | click-verify | 3 | 0 | 0.7 | 2.2 | 2.2 | 2.2 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 135.2 | 269.5 | 269.5 | 269.5 | 1 | 0 |
| inactive | dom-query | 3 | 0 | 144.1 | 235.6 | 235.6 | 235.6 | 0 | 0 |
| inactive | locator-query | 3 | 0 | 128.8 | 198.2 | 198.2 | 198.2 | 0 | 0 |
| inactive | locator-attr | 3 | 0 | 98.1 | 176.0 | 176.0 | 176.0 | 0 | 0 |
| inactive | click-move | 3 | 0 | 233.4 | 441.9 | 441.9 | 441.9 | 1 | 0 |
| inactive | click-press | 3 | 0 | 120.0 | 206.9 | 206.9 | 206.9 | 0 | 0 |
| inactive | click-release | 3 | 0 | 104.8 | 341.8 | 341.8 | 341.8 | 1 | 0 |
| inactive | click-verify | 3 | 0 | 106.2 | 120.6 | 120.6 | 120.6 | 0 | 0 |

clicks the page saw, per cell: active 3/3, inactive 3/3

window changes: none

## Fixes (a created, inactive tab; each remedy applied, four clicks, then 10 samples)

| remedy | applied | frames in 2 s | command | n | failed | p50 | max | >=250 ms |
|---|---|---|---|---|---|---|---|---|
| none | nothing | 27 | evaluate | 10 | 0 | 91.9 | 171.6 | 0 |
| none | nothing | 27 | click-move | 10 | 0 | 213.6 | 1018.0 | 3 |
| none | nothing | 27 | frames-2 | 10 | 0 | 318.6 | 649.7 | 6 |
| none | nothing | 27 | click-pipelined | 10 | 0 | 194.2 | 449.4 | 3 |
| lifecycle-active | ok | 32 | evaluate | 10 | 0 | 105.4 | 359.9 | 1 |
| lifecycle-active | ok | 32 | click-move | 10 | 0 | 224.1 | 437.9 | 4 |
| lifecycle-active | ok | 32 | frames-2 | 10 | 0 | 304.1 | 542.0 | 7 |
| lifecycle-active | ok | 32 | click-pipelined | 10 | 0 | 189.6 | 539.2 | 3 |
| focus-emulation-off-on | ok, ok | 21 | evaluate | 10 | 0 | 108.4 | 313.8 | 1 |
| focus-emulation-off-on | ok, ok | 21 | click-move | 10 | 0 | 235.0 | 538.9 | 5 |
| focus-emulation-off-on | ok, ok | 21 | frames-2 | 10 | 0 | 228.1 | 441.2 | 5 |
| focus-emulation-off-on | ok, ok | 21 | click-pipelined | 10 | 0 | 116.2 | 433.7 | 3 |
| overlay-enable | ok, ok | 27 | evaluate | 10 | 0 | 99.6 | 415.6 | 1 |
| overlay-enable | ok, ok | 27 | click-move | 10 | 0 | 197.5 | 430.7 | 2 |
| overlay-enable | ok, ok | 27 | frames-2 | 10 | 0 | 226.2 | 651.5 | 5 |
| overlay-enable | ok, ok | 27 | click-pipelined | 10 | 0 | 127.0 | 398.2 | 1 |
| screencast-kept | ok | 31 | evaluate | 10 | 0 | 208.0 | 418.2 | 3 |
| screencast-kept | ok | 31 | click-move | 10 | 0 | 209.6 | 427.4 | 5 |
| screencast-kept | ok | 31 | frames-2 | 10 | 0 | 408.2 | 755.1 | 7 |
| screencast-kept | ok | 31 | click-pipelined | 10 | 0 | 203.4 | 249.3 | 0 |
| with-screenshots | a screenshot after each click | 27 | evaluate | 10 | 0 | 34.5 | 359.6 | 1 |
| with-screenshots | a screenshot after each click | 27 | click-move | 10 | 0 | 228.5 | 595.9 | 5 |
| with-screenshots | a screenshot after each click | 27 | frames-2 | 10 | 0 | 293.2 | 639.8 | 6 |
| with-screenshots | a screenshot after each click | 27 | screenshot | 10 | 0 | 367.6 | 756.7 | 9 |
| with-screenshots | a screenshot after each click | 27 | click-pipelined | 10 | 0 | 117.3 | 224.7 | 0 |
| bring-to-front | ok | 121 | evaluate | 10 | 0 | 1.0 | 35.8 | 0 |
| bring-to-front | ok | 121 | click-move | 10 | 0 | 5.4 | 16.0 | 0 |
| bring-to-front | ok | 121 | frames-2 | 10 | 0 | 32.8 | 53.1 | 0 |
| bring-to-front | ok | 121 | screenshot | 10 | 0 | 22.3 | 74.8 | 0 |
| bring-to-front | ok | 121 | click-pipelined | 10 | 0 | 1.7 | 50.5 | 0 |
fix none: clicks seen 24, first window still active None, its title None
fix lifecycle-active: clicks seen 48, first window still active None, its title None
fix focus-emulation-off-on: clicks seen 72, first window still active None, its title None
fix overlay-enable: clicks seen 96, first window still active None, its title None
fix screencast-kept: clicks seen 120, first window still active None, its title None
fix with-screenshots: clicks seen 144, first window still active None, its title None
fix bring-to-front: clicks seen 168, first window still active None, its title None
fix screencast-kept: screencast frames received 0
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-none: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-lifecycle-active: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-focus-emulation-off-on: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-overlay-enable: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-screencast-kept: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-with-screenshots: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-bring-to-front: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 2, 19, 35, 52, 69] | 40 | 2003 |
| quiet-0 | inactive | visible | True | 22 | [355, 462, 463, 570, 570, 673] | 15 | 2107 |
| after-rounds | active | visible | True | 122 | [0, 5, 22, 39, 55, 72] | 40 | 2005 |
| after-rounds | inactive | visible | True | 24 | [105, 105, 316, 317, 317, 425] | 16 | 2043 |
| fix-none | fixes | visible | True | 27 | [110, 337, 444, 444, 550, 552] | 17 | 2069 |
| fix-lifecycle-active | fixes | visible | True | 32 | [106, 107, 212, 212, 317, 425] | 17 | 2034 |
| fix-focus-emulation-off-on | fixes | visible | True | 21 | [103, 315, 316, 316, 509, 617] | 16 | 2043 |
| fix-overlay-enable | fixes | visible | True | 27 | [111, 422, 526, 630, 630, 631] | 18 | 2029 |
| fix-screencast-kept | fixes | visible | True | 31 | [2, 212, 317, 425, 425, 575] | 17 | 2050 |
| fix-with-screenshots | fixes | visible | True | 27 | [213, 213, 317, 317, 439, 548] | 18 | 2079 |
| fix-bring-to-front | fixes | visible | True | 121 | [1, 21, 35, 51, 69, 92] | 40 | 2001 |
visibility log active: [[34, 'visible']] lifecycle []
visibility log inactive: [[35, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T15:39:26.372Z inactive evaluate 270 ms ok=True round 1 gap 0 
2026-11-29T15:39:27.434Z inactive click-release 342 ms ok=True round 1 gap 0 
2026-11-29T15:39:29.877Z inactive click-move 442 ms ok=True round 3 gap 250 
