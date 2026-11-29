# abfix-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 383 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 40.8 | 42.0 | 42.0 | 42.0 | 0 | 0 |
| active | dom-query | 3 | 0 | 35.4 | 37.1 | 37.1 | 37.1 | 0 | 0 |
| active | locator-query | 3 | 0 | 42.3 | 46.2 | 46.2 | 46.2 | 0 | 0 |
| active | locator-attr | 3 | 0 | 1.3 | 1.3 | 1.3 | 1.3 | 0 | 0 |
| active | click-move | 3 | 0 | 1.3 | 6.5 | 6.5 | 6.5 | 0 | 0 |
| active | click-press | 3 | 0 | 1.1 | 7.2 | 7.2 | 7.2 | 0 | 0 |
| active | click-release | 3 | 0 | 1.3 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| active | click-verify | 3 | 0 | 0.9 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 147.7 | 182.7 | 182.7 | 182.7 | 0 | 0 |
| inactive | dom-query | 3 | 0 | 105.1 | 117.3 | 117.3 | 117.3 | 0 | 0 |
| inactive | locator-query | 3 | 0 | 153.3 | 426.8 | 426.8 | 426.8 | 1 | 0 |
| inactive | locator-attr | 3 | 0 | 122.7 | 239.1 | 239.1 | 239.1 | 0 | 0 |
| inactive | click-move | 3 | 0 | 197.6 | 327.5 | 327.5 | 327.5 | 1 | 0 |
| inactive | click-press | 3 | 0 | 315.3 | 335.5 | 335.5 | 335.5 | 2 | 0 |
| inactive | click-release | 3 | 0 | 107.9 | 211.0 | 211.0 | 211.0 | 0 | 0 |
| inactive | click-verify | 3 | 0 | 105.4 | 222.8 | 222.8 | 222.8 | 0 | 0 |

clicks the page saw, per cell: active 3/3, inactive 3/3

window changes: none

## Fixes (a created, inactive tab; each remedy applied, four clicks, then 10 samples)

| remedy | applied | frames in 2 s | command | n | failed | p50 | max | >=250 ms |
|---|---|---|---|---|---|---|---|---|
| none | nothing | 35 | evaluate | 10 | 0 | 123.7 | 356.5 | 2 |
| none | nothing | 35 | click-move | 10 | 0 | 227.7 | 737.3 | 5 |
| none | nothing | 35 | frames-2 | 10 | 0 | 235.0 | 523.0 | 5 |
| none | nothing | 35 | click-pipelined | 10 | 0 | 196.7 | 324.9 | 2 |
| lifecycle-active | ok | 22 | evaluate | 10 | 0 | 130.9 | 945.8 | 2 |
| lifecycle-active | ok | 22 | click-move | 10 | 0 | 233.5 | 4609.8 | 5 |
| lifecycle-active | ok | 22 | frames-2 | 10 | 0 | 304.6 | 743.3 | 6 |
| lifecycle-active | ok | 22 | click-pipelined | 10 | 0 | 182.6 | 419.2 | 2 |
| focus-emulation-off-on | ok, ok | 30 | evaluate | 10 | 0 | 104.7 | 222.2 | 0 |
| focus-emulation-off-on | ok, ok | 30 | click-move | 10 | 0 | 210.7 | 447.0 | 3 |
| focus-emulation-off-on | ok, ok | 30 | frames-2 | 10 | 0 | 300.4 | 558.0 | 6 |
| focus-emulation-off-on | ok, ok | 30 | click-pipelined | 10 | 0 | 112.6 | 229.8 | 0 |
| overlay-enable | ok, ok | 25 | evaluate | 10 | 0 | 201.1 | 318.8 | 1 |
| overlay-enable | ok, ok | 25 | click-move | 10 | 0 | 106.7 | 233.7 | 0 |
| overlay-enable | ok, ok | 25 | frames-2 | 10 | 0 | 329.9 | 753.9 | 9 |
| overlay-enable | ok, ok | 25 | click-pipelined | 10 | 0 | 145.0 | 306.2 | 2 |
| screencast-kept | ok | 19 | evaluate | 10 | 0 | 118.8 | 302.1 | 1 |
| screencast-kept | ok | 19 | click-move | 10 | 0 | 224.9 | 1796.2 | 4 |
| screencast-kept | ok | 19 | frames-2 | 10 | 0 | 326.4 | 811.7 | 8 |
| screencast-kept | ok | 19 | click-pipelined | 10 | 0 | 109.7 | 642.1 | 1 |
| with-screenshots | a screenshot after each click | 25 | evaluate | 10 | 0 | 81.5 | 334.3 | 1 |
| with-screenshots | a screenshot after each click | 25 | click-move | 10 | 0 | 207.6 | 430.5 | 4 |
| with-screenshots | a screenshot after each click | 25 | frames-2 | 10 | 0 | 311.7 | 525.4 | 9 |
| with-screenshots | a screenshot after each click | 25 | screenshot | 10 | 0 | 388.4 | 534.9 | 9 |
| with-screenshots | a screenshot after each click | 25 | click-pipelined | 10 | 0 | 221.4 | 305.4 | 1 |
| bring-to-front | ok | 122 | evaluate | 10 | 0 | 1.2 | 3.7 | 0 |
| bring-to-front | ok | 122 | click-move | 10 | 0 | 10.8 | 34.6 | 0 |
| bring-to-front | ok | 122 | frames-2 | 10 | 0 | 33.0 | 70.5 | 0 |
| bring-to-front | ok | 122 | screenshot | 10 | 0 | 24.3 | 83.9 | 0 |
| bring-to-front | ok | 122 | click-pipelined | 10 | 0 | 2.4 | 44.9 | 0 |
fix none: clicks seen 24, first window still active None, its title None
fix lifecycle-active: clicks seen 48, first window still active None, its title None
fix focus-emulation-off-on: clicks seen 72, first window still active None, its title None
fix overlay-enable: clicks seen 96, first window still active None, its title None
fix screencast-kept: clicks seen 120, first window still active None, its title None
fix with-screenshots: clicks seen 144, first window still active None, its title None
fix bring-to-front: clicks seen 168, first window still active None, its title None
fix screencast-kept: screencast frames received 0
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-none: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-lifecycle-active: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-focus-emulation-off-on: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-overlay-enable: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-screencast-kept: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-with-screenshots: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-bring-to-front: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [0, 17, 33, 50, 71, 85] | 40 | 2000 |
| quiet-0 | inactive | visible | True | 22 | [220, 364, 364, 471, 578, 578] | 16 | 2121 |
| after-rounds | active | visible | True | 122 | [0, 12, 28, 45, 61, 81] | 40 | 2016 |
| after-rounds | inactive | visible | True | 30 | [107, 108, 359, 359, 466, 467] | 19 | 2082 |
| fix-none | fixes | visible | True | 35 | [212, 212, 323, 323, 436, 542] | 20 | 2204 |
| fix-lifecycle-active | fixes | visible | True | 22 | [218, 327, 431, 431, 674, 779] | 16 | 2079 |
| fix-focus-emulation-off-on | fixes | visible | True | 30 | [108, 216, 217, 426, 532, 534] | 18 | 2208 |
| fix-overlay-enable | fixes | visible | True | 25 | [213, 320, 428, 429, 645, 754] | 19 | 2055 |
| fix-screencast-kept | fixes | visible | True | 19 | [213, 321, 703, 808, 808, 1024] | 16 | 2086 |
| fix-with-screenshots | fixes | visible | True | 25 | [108, 425, 528, 529, 638, 638] | 16 | 2050 |
| fix-bring-to-front | fixes | visible | True | 122 | [0, 9, 25, 44, 62, 79] | 40 | 2016 |
visibility log active: [[24, 'visible']] lifecycle []
visibility log inactive: [[19, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T15:41:29.143Z inactive click-move 327 ms ok=True round 1 gap 0 
2026-11-29T15:41:29.479Z inactive click-press 336 ms ok=True round 1 gap 0 
2026-11-29T15:41:30.539Z inactive locator-query 427 ms ok=True round 2 gap 50 
2026-11-29T15:41:31.169Z inactive click-press 315 ms ok=True round 2 gap 50 
