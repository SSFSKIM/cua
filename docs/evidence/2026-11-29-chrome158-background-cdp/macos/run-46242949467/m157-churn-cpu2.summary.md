# m157-churn-cpu2 (Google Chrome for Testing 157.0.8103.78, setup product): 875 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 2.3 | 5.6 | 5.6 | 5.6 | 0 | 0 |
| active | dom-query | 5 | 0 | 1.5 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.1 | 2.4 | 2.4 | 2.4 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.4 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| active | click-move | 5 | 0 | 2.2 | 5.8 | 5.8 | 5.8 | 0 | 0 |
| active | click-press | 5 | 0 | 2.2 | 10.3 | 10.3 | 10.3 | 0 | 0 |
| active | click-release | 5 | 0 | 2.3 | 8.5 | 8.5 | 8.5 | 0 | 0 |
| active | click-verify | 5 | 0 | 1.0 | 4.0 | 4.0 | 4.0 | 0 | 0 |
| inactive | evaluate | 5 | 0 | 455.5 | 29155.7 | 29155.7 | 29155.7 | 3 | 2 |
| inactive | dom-query | 5 | 0 | 735.0 | 5347.7 | 5347.7 | 5347.7 | 3 | 2 |
| inactive | locator-query | 5 | 1 | 730.4 | 30005.4 | 30005.4 | 30005.4 | 3 | 2 |
| inactive | locator-attr | 5 | 1 | 313.9 | 30003.7 | 30003.7 | 30003.7 | 3 | 2 |
| inactive | click-move | 5 | 0 | 832.8 | 12269.0 | 12269.0 | 12269.0 | 4 | 2 |
| inactive | click-press | 5 | 0 | 417.1 | 1560.4 | 1560.4 | 1560.4 | 3 | 1 |
| inactive | click-release | 5 | 0 | 519.2 | 5994.5 | 5994.5 | 5994.5 | 4 | 2 |
| inactive | click-verify | 5 | 0 | 735.4 | 3228.4 | 3228.4 | 3228.4 | 4 | 2 |

## Churn (a new tab each time: created, attached, navigated, driven at once, closed)

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| churn | evaluate | 90 | 0 | 1.1 | 10.9 | 44.0 | 93.4 | 0 | 0 |
| churn | dom-query | 90 | 0 | 0.9 | 2.9 | 7.8 | 14.8 | 0 | 0 |
| churn | locator-query | 90 | 0 | 1.2 | 3.1 | 7.5 | 20.3 | 0 | 0 |
| churn | locator-attr | 90 | 0 | 0.7 | 1.8 | 4.3 | 6.4 | 0 | 0 |
| churn | click-move | 90 | 0 | 8.9 | 20.3 | 29.5 | 29.6 | 0 | 0 |
| churn | click-press | 90 | 0 | 1.8 | 4.0 | 5.7 | 6.5 | 0 | 0 |
| churn | click-release | 90 | 0 | 1.5 | 3.3 | 4.3 | 12.7 | 0 | 0 |
| churn | click-verify | 90 | 0 | 0.9 | 2.1 | 3.7 | 10.2 | 0 | 0 |

churn: 30 of 30 tabs opened and driven; create median 63 ms, max 115 ms; attach median 21 ms, max 82 ms; navigate median 17 ms, max 89 ms; load median 40 ms, max 71 ms; close median 11 ms, max 30 ms

clicks the page saw, per cell: active 5/5, inactive 5/5

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2
processes churn-10: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x11; utility nice -10 pri 20 threads [] x2
processes churn-20: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x11; utility nice -10 pri 20 threads [] x2
processes churn-30: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x11; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 102 | [0, 26, 42, 59, 76, 109] | 40 | 2009 |
| quiet-0 | inactive | FAILED Timed out after 30000ms waiting for CDP command Runtime.evaluate. | | | | | 30006 |
| after-rounds | active | visible | True | 104 | [5, 11, 27, 44, 60, 77] | 40 | 2010 |
| after-rounds | inactive | visible | True | 7 | [518, 519, 519, 519, 622, 830] | 6 | 2292 |
visibility log active: [[38, 'visible']] lifecycle []
visibility log inactive: [[20, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:50:45.225Z inactive evaluate 29156 ms ok=True round 1 gap 0 
2026-11-29T08:50:47.421Z inactive dom-query 2190 ms ok=True round 1 gap 0 
2026-11-29T08:50:48.152Z inactive locator-query 730 ms ok=True round 1 gap 0 
2026-11-29T08:50:49.085Z inactive click-move 833 ms ok=True round 1 gap 0 
2026-11-29T08:50:49.502Z inactive click-press 417 ms ok=True round 1 gap 0 
2026-11-29T08:50:50.022Z inactive click-release 519 ms ok=True round 1 gap 0 
2026-11-29T08:50:50.442Z inactive click-verify 419 ms ok=True round 1 gap 0 
2026-11-29T08:50:50.965Z inactive evaluate 456 ms ok=True round 2 gap 50 
2026-11-29T08:50:51.700Z inactive dom-query 735 ms ok=True round 2 gap 50 
2026-11-29T08:51:00.592Z inactive locator-query 8892 ms ok=True round 2 gap 50 
2026-11-29T08:51:14.193Z inactive locator-attr 13601 ms ok=True round 2 gap 50 
2026-11-29T08:51:18.368Z inactive click-move 4173 ms ok=True round 2 gap 50 
2026-11-29T08:51:18.992Z inactive click-press 624 ms ok=True round 2 gap 50 
2026-11-29T08:51:19.304Z inactive click-release 311 ms ok=True round 2 gap 50 
2026-11-29T08:51:20.040Z inactive click-verify 735 ms ok=True round 2 gap 50 
2026-11-29T08:51:20.982Z inactive click-move 316 ms ok=True round 3 gap 250 
2026-11-29T08:51:23.288Z inactive locator-attr 314 ms ok=True round 4 gap 1000 
2026-11-29T08:51:25.380Z inactive click-release 1674 ms ok=True round 4 gap 1000 
2026-11-29T08:51:26.731Z inactive click-verify 1351 ms ok=True round 4 gap 1000 
2026-11-29T08:51:32.380Z inactive evaluate 2629 ms ok=True round 5 gap 3000 
2026-11-29T08:51:37.728Z inactive dom-query 5348 ms ok=True round 5 gap 3000 
2026-11-29T08:52:07.734Z inactive locator-query 30005 ms ok=False round 5 gap 3000 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:52:37.739Z inactive locator-attr 30004 ms ok=False round 5 gap 3000 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:52:50.008Z inactive click-move 12269 ms ok=True round 5 gap 3000 
2026-11-29T08:52:51.569Z inactive click-press 1560 ms ok=True round 5 gap 3000 
2026-11-29T08:52:57.564Z inactive click-release 5994 ms ok=True round 5 gap 3000 
2026-11-29T08:53:00.794Z inactive click-verify 3228 ms ok=True round 5 gap 3000 
