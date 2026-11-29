# abfix-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 383 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 1.4 | 35.9 | 35.9 | 35.9 | 0 | 0 |
| active | dom-query | 3 | 0 | 1.1 | 7.4 | 7.4 | 7.4 | 0 | 0 |
| active | locator-query | 3 | 0 | 1.7 | 3.7 | 3.7 | 3.7 | 0 | 0 |
| active | locator-attr | 3 | 0 | 1.0 | 1.3 | 1.3 | 1.3 | 0 | 0 |
| active | click-move | 3 | 0 | 1.7 | 50.1 | 50.1 | 50.1 | 0 | 0 |
| active | click-press | 3 | 0 | 1.8 | 48.1 | 48.1 | 48.1 | 0 | 0 |
| active | click-release | 3 | 0 | 1.8 | 5.0 | 5.0 | 5.0 | 0 | 0 |
| active | click-verify | 3 | 0 | 1.1 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 259.2 | 315.1 | 315.1 | 315.1 | 2 | 0 |
| inactive | dom-query | 3 | 0 | 214.4 | 299.9 | 299.9 | 299.9 | 1 | 0 |
| inactive | locator-query | 3 | 0 | 214.3 | 328.3 | 328.3 | 328.3 | 1 | 0 |
| inactive | locator-attr | 3 | 0 | 90.0 | 203.2 | 203.2 | 203.2 | 0 | 0 |
| inactive | click-move | 3 | 0 | 236.2 | 854.9 | 854.9 | 854.9 | 1 | 0 |
| inactive | click-press | 3 | 0 | 109.7 | 1284.1 | 1284.1 | 1284.1 | 1 | 1 |
| inactive | click-release | 3 | 0 | 220.9 | 298.9 | 298.9 | 298.9 | 1 | 0 |
| inactive | click-verify | 3 | 0 | 210.8 | 655.8 | 655.8 | 655.8 | 1 | 0 |

clicks the page saw, per cell: active 3/3, inactive 3/3

window changes: none

## Fixes (a created, inactive tab; each remedy applied, four clicks, then 10 samples)

| remedy | applied | frames in 2 s | command | n | failed | p50 | max | >=250 ms |
|---|---|---|---|---|---|---|---|---|
| none | nothing | 30 | evaluate | 10 | 0 | 125.0 | 313.1 | 2 |
| none | nothing | 30 | click-move | 10 | 0 | 231.0 | 590.7 | 5 |
| none | nothing | 30 | frames-2 | 10 | 0 | 222.6 | 438.4 | 5 |
| none | nothing | 30 | click-pipelined | 10 | 0 | 127.5 | 265.9 | 1 |
| lifecycle-active | ok | 26 | evaluate | 10 | 0 | 101.6 | 337.9 | 2 |
| lifecycle-active | ok | 26 | click-move | 10 | 0 | 211.6 | 442.4 | 4 |
| lifecycle-active | ok | 26 | frames-2 | 10 | 0 | 327.9 | 430.4 | 7 |
| lifecycle-active | ok | 26 | click-pipelined | 10 | 0 | 108.2 | 224.9 | 0 |
| focus-emulation-off-on | ok, ok | 32 | evaluate | 10 | 0 | 115.2 | 447.3 | 2 |
| focus-emulation-off-on | ok, ok | 32 | click-move | 10 | 0 | 191.5 | 637.5 | 4 |
| focus-emulation-off-on | ok, ok | 32 | frames-2 | 10 | 0 | 307.2 | 5643.7 | 7 |
| focus-emulation-off-on | ok, ok | 32 | click-pipelined | 10 | 0 | 129.6 | 507.1 | 2 |
| overlay-enable | ok, ok | 24 | evaluate | 10 | 0 | 103.2 | 311.3 | 1 |
| overlay-enable | ok, ok | 24 | click-move | 10 | 0 | 124.4 | 455.1 | 2 |
| overlay-enable | ok, ok | 24 | frames-2 | 10 | 0 | 324.9 | 531.0 | 7 |
| overlay-enable | ok, ok | 24 | click-pipelined | 10 | 0 | 111.5 | 222.3 | 0 |
| screencast-kept | ok | 31 | evaluate | 10 | 0 | 116.8 | 418.7 | 2 |
| screencast-kept | ok | 31 | click-move | 10 | 0 | 213.6 | 386.6 | 5 |
| screencast-kept | ok | 31 | frames-2 | 10 | 0 | 322.0 | 447.6 | 8 |
| screencast-kept | ok | 31 | click-pipelined | 10 | 0 | 109.9 | 313.4 | 2 |
| with-screenshots | a screenshot after each click | 29 | evaluate | 10 | 0 | 46.2 | 232.4 | 0 |
| with-screenshots | a screenshot after each click | 29 | click-move | 10 | 0 | 229.0 | 451.1 | 4 |
| with-screenshots | a screenshot after each click | 29 | frames-2 | 10 | 0 | 295.2 | 540.1 | 6 |
| with-screenshots | a screenshot after each click | 29 | screenshot | 10 | 0 | 280.2 | 548.4 | 8 |
| with-screenshots | a screenshot after each click | 29 | click-pipelined | 10 | 0 | 128.8 | 327.3 | 2 |
| bring-to-front | ok | 112 | evaluate | 10 | 0 | 3.8 | 42.1 | 0 |
| bring-to-front | ok | 112 | click-move | 10 | 0 | 6.9 | 19.5 | 0 |
| bring-to-front | ok | 112 | frames-2 | 10 | 0 | 35.3 | 51.1 | 0 |
| bring-to-front | ok | 112 | screenshot | 10 | 0 | 20.0 | 162.5 | 0 |
| bring-to-front | ok | 112 | click-pipelined | 10 | 0 | 1.7 | 38.2 | 0 |
fix none: clicks seen 24, first window still active None, its title None
fix lifecycle-active: clicks seen 48, first window still active None, its title None
fix focus-emulation-off-on: clicks seen 72, first window still active None, its title None
fix overlay-enable: clicks seen 96, first window still active None, its title None
fix screencast-kept: clicks seen 120, first window still active None, its title None
fix with-screenshots: clicks seen 144, first window still active None, its title None
fix bring-to-front: clicks seen 168, first window still active None, its title None
fix screencast-kept: screencast frames received 0
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-none: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-lifecycle-active: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-focus-emulation-off-on: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-overlay-enable: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-screencast-kept: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-with-screenshots: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes fix-bring-to-front: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 107 | [1, 17, 50, 67, 84, 115] | 40 | 2007 |
| quiet-0 | inactive | visible | True | 6 | [739, 843, 1055, 1160, 1701, 2121] | 7 | 2289 |
| after-rounds | active | visible | True | 96 | [0, 4, 21, 38, 55, 77] | 40 | 2005 |
| after-rounds | inactive | visible | True | 30 | [214, 215, 322, 322, 424, 529] | 19 | 2228 |
| fix-none | fixes | visible | True | 30 | [213, 213, 319, 430, 430, 432] | 19 | 2107 |
| fix-lifecycle-active | fixes | visible | True | 26 | [210, 211, 319, 319, 534, 641] | 19 | 2223 |
| fix-focus-emulation-off-on | fixes | visible | True | 32 | [104, 104, 211, 212, 317, 424] | 18 | 2075 |
| fix-overlay-enable | fixes | visible | True | 24 | [225, 333, 437, 544, 544, 651] | 19 | 2064 |
| fix-screencast-kept | fixes | visible | True | 31 | [104, 105, 212, 319, 319, 425] | 19 | 2074 |
| fix-with-screenshots | fixes | visible | True | 29 | [111, 111, 218, 218, 336, 336] | 17 | 2005 |
| fix-bring-to-front | fixes | visible | True | 112 | [0, 26, 39, 55, 76, 99] | 40 | 2010 |
visibility log active: [[30, 'visible']] lifecycle []
visibility log inactive: [[31, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T15:38:53.034Z inactive evaluate 315 ms ok=True round 1 gap 0 
2026-11-29T15:38:53.334Z inactive dom-query 300 ms ok=True round 1 gap 0 
2026-11-29T15:38:53.662Z inactive locator-query 328 ms ok=True round 1 gap 0 
2026-11-29T15:38:54.608Z inactive click-move 855 ms ok=True round 1 gap 0 
2026-11-29T15:38:55.892Z inactive click-press 1284 ms ok=True round 1 gap 0 
2026-11-29T15:38:56.192Z inactive click-release 299 ms ok=True round 1 gap 0 
2026-11-29T15:38:56.848Z inactive click-verify 656 ms ok=True round 1 gap 0 
2026-11-29T15:38:58.738Z inactive evaluate 259 ms ok=True round 3 gap 250 
