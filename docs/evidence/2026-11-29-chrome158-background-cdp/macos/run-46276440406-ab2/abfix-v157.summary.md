# abfix-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 383 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 1.6 | 25.5 | 25.5 | 25.5 | 0 | 0 |
| active | dom-query | 3 | 0 | 1.2 | 1.4 | 1.4 | 1.4 | 0 | 0 |
| active | locator-query | 3 | 0 | 1.6 | 5.4 | 5.4 | 5.4 | 0 | 0 |
| active | locator-attr | 3 | 0 | 0.8 | 0.8 | 0.8 | 0.8 | 0 | 0 |
| active | click-move | 3 | 0 | 1.5 | 4.2 | 4.2 | 4.2 | 0 | 0 |
| active | click-press | 3 | 0 | 2.6 | 3.8 | 3.8 | 3.8 | 0 | 0 |
| active | click-release | 3 | 0 | 1.9 | 5.1 | 5.1 | 5.1 | 0 | 0 |
| active | click-verify | 3 | 0 | 2.3 | 5.5 | 5.5 | 5.5 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 75.4 | 101.4 | 101.4 | 101.4 | 0 | 0 |
| inactive | dom-query | 3 | 0 | 122.2 | 825.7 | 825.7 | 825.7 | 1 | 0 |
| inactive | locator-query | 3 | 0 | 105.6 | 298.5 | 298.5 | 298.5 | 1 | 0 |
| inactive | locator-attr | 3 | 0 | 127.5 | 521.0 | 521.0 | 521.0 | 1 | 0 |
| inactive | click-move | 3 | 0 | 311.2 | 2779.5 | 2779.5 | 2779.5 | 2 | 1 |
| inactive | click-press | 3 | 0 | 212.3 | 214.7 | 214.7 | 214.7 | 0 | 0 |
| inactive | click-release | 3 | 0 | 212.9 | 1056.7 | 1056.7 | 1056.7 | 1 | 1 |
| inactive | click-verify | 3 | 0 | 103.2 | 214.0 | 214.0 | 214.0 | 0 | 0 |

clicks the page saw, per cell: active 3/3, inactive 3/3

window changes: none

## Fixes (a created, inactive tab; each remedy applied, four clicks, then 10 samples)

| remedy | applied | frames in 2 s | command | n | failed | p50 | max | >=250 ms |
|---|---|---|---|---|---|---|---|---|
| none | nothing | 26 | evaluate | 10 | 0 | 118.8 | 305.3 | 1 |
| none | nothing | 26 | click-move | 10 | 0 | 309.5 | 510.4 | 7 |
| none | nothing | 26 | frames-2 | 10 | 0 | 418.5 | 1162.7 | 7 |
| none | nothing | 26 | click-pipelined | 10 | 0 | 208.8 | 418.1 | 4 |
| lifecycle-active | ok | 32 | evaluate | 10 | 0 | 99.2 | 439.9 | 1 |
| lifecycle-active | ok | 32 | click-move | 10 | 0 | 218.2 | 367.4 | 2 |
| lifecycle-active | ok | 32 | frames-2 | 10 | 0 | 213.0 | 555.1 | 2 |
| lifecycle-active | ok | 32 | click-pipelined | 10 | 0 | 111.2 | 357.1 | 2 |
| focus-emulation-off-on | ok, ok | 20 | evaluate | 10 | 0 | 188.0 | 1406.7 | 3 |
| focus-emulation-off-on | ok, ok | 20 | click-move | 10 | 0 | 312.5 | 532.1 | 6 |
| focus-emulation-off-on | ok, ok | 20 | frames-2 | 10 | 0 | 410.2 | 758.4 | 8 |
| focus-emulation-off-on | ok, ok | 20 | click-pipelined | 10 | 0 | 129.3 | 1180.8 | 2 |
| overlay-enable | ok, ok | 28 | evaluate | 10 | 0 | 207.8 | 1377.3 | 3 |
| overlay-enable | ok, ok | 28 | click-move | 10 | 0 | 175.0 | 552.0 | 3 |
| overlay-enable | ok, ok | 28 | frames-2 | 10 | 0 | 302.4 | 1358.9 | 6 |
| overlay-enable | ok, ok | 28 | click-pipelined | 10 | 0 | 320.9 | 1193.0 | 6 |
| screencast-kept | ok | 28 | evaluate | 10 | 0 | 213.6 | 398.8 | 2 |
| screencast-kept | ok | 28 | click-move | 10 | 0 | 314.6 | 494.9 | 6 |
| screencast-kept | ok | 28 | frames-2 | 10 | 0 | 305.0 | 717.8 | 6 |
| screencast-kept | ok | 28 | click-pipelined | 10 | 0 | 106.6 | 323.5 | 2 |
| with-screenshots | a screenshot after each click | 29 | evaluate | 10 | 0 | 66.5 | 215.1 | 0 |
| with-screenshots | a screenshot after each click | 29 | click-move | 10 | 0 | 309.8 | 644.4 | 6 |
| with-screenshots | a screenshot after each click | 29 | frames-2 | 10 | 0 | 198.1 | 945.1 | 4 |
| with-screenshots | a screenshot after each click | 29 | screenshot | 10 | 0 | 266.8 | 475.0 | 8 |
| with-screenshots | a screenshot after each click | 29 | click-pipelined | 10 | 0 | 124.4 | 236.7 | 0 |
| bring-to-front | ok | 97 | evaluate | 10 | 0 | 0.8 | 4.1 | 0 |
| bring-to-front | ok | 97 | click-move | 10 | 0 | 9.8 | 13.0 | 0 |
| bring-to-front | ok | 97 | frames-2 | 10 | 0 | 33.8 | 54.7 | 0 |
| bring-to-front | ok | 97 | screenshot | 10 | 0 | 18.2 | 76.3 | 0 |
| bring-to-front | ok | 97 | click-pipelined | 10 | 0 | 1.5 | 39.0 | 0 |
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
| quiet-0 | active | visible | True | 109 | [1, 21, 38, 54, 71, 88] | 40 | 2010 |
| quiet-0 | inactive | visible | True | 7 | [312, 419, 526, 634, 635, 1895] | 9 | 2036 |
| after-rounds | active | visible | True | 105 | [8, 20, 37, 53, 70, 87] | 40 | 2003 |
| after-rounds | inactive | visible | True | 24 | [217, 217, 324, 324, 430, 535] | 14 | 2030 |
| fix-none | fixes | visible | True | 26 | [1, 105, 105, 209, 209, 313] | 16 | 2096 |
| fix-lifecycle-active | fixes | visible | True | 32 | [108, 108, 218, 219, 325, 434] | 16 | 2039 |
| fix-focus-emulation-off-on | fixes | visible | True | 20 | [1, 104, 104, 209, 314, 625] | 13 | 8053 |
| fix-overlay-enable | fixes | visible | True | 28 | [105, 106, 210, 210, 316, 316] | 15 | 2092 |
| fix-screencast-kept | fixes | visible | True | 28 | [105, 212, 212, 321, 321, 432] | 17 | 2250 |
| fix-with-screenshots | fixes | visible | True | 29 | [111, 111, 219, 219, 336, 336] | 17 | 2081 |
| fix-bring-to-front | fixes | visible | True | 97 | [0, 9, 35, 47, 84, 96] | 40 | 2007 |
visibility log active: [[22, 'visible']] lifecycle []
visibility log inactive: [[16, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T15:41:41.283Z inactive dom-query 826 ms ok=True round 1 gap 0 
2026-11-29T15:41:41.581Z inactive locator-query 298 ms ok=True round 1 gap 0 
2026-11-29T15:41:42.102Z inactive locator-attr 521 ms ok=True round 1 gap 0 
2026-11-29T15:41:44.882Z inactive click-move 2779 ms ok=True round 1 gap 0 
2026-11-29T15:41:46.154Z inactive click-release 1057 ms ok=True round 1 gap 0 
2026-11-29T15:41:48.578Z inactive click-move 311 ms ok=True round 3 gap 250 
