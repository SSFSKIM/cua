# m157-fixes-cpu1 (Google Chrome for Testing 157.0.8103.78, setup product): 101 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 5 | 0 | 37.7 | 50.3 | 50.3 | 50.3 | 0 | 0 |
| active | dom-query | 5 | 0 | 4.8 | 43.4 | 43.4 | 43.4 | 0 | 0 |
| active | locator-query | 5 | 0 | 2.4 | 39.7 | 39.7 | 39.7 | 0 | 0 |
| active | locator-attr | 5 | 0 | 1.0 | 1.2 | 1.2 | 1.2 | 0 | 0 |
| active | click-move | 5 | 0 | 4.3 | 13.1 | 13.1 | 13.1 | 0 | 0 |
| active | click-press | 5 | 0 | 4.6 | 10.1 | 10.1 | 10.1 | 0 | 0 |
| active | click-release | 5 | 0 | 2.6 | 10.9 | 10.9 | 10.9 | 0 | 0 |
| active | click-verify | 5 | 0 | 1.1 | 5.5 | 5.5 | 5.5 | 0 | 0 |
| inactive | evaluate | 5 | 2 | 10201.2 | 30014.5 | 30014.5 | 30014.5 | 5 | 3 |
| inactive | dom-query | 5 | 2 | 3313.6 | 30008.2 | 30008.2 | 30008.2 | 4 | 3 |
| inactive | locator-query | 5 | 2 | 2012.3 | 30008.0 | 30008.0 | 30008.0 | 5 | 3 |
| inactive | locator-attr | 5 | 2 | 632.3 | 30022.0 | 30022.0 | 30022.0 | 4 | 2 |
| inactive | click-move | 5 | 1 | 1494.0 | 30008.2 | 30008.2 | 30008.2 | 5 | 3 |
| inactive | click-press | 5 | 1 | 2459.5 | 30003.5 | 30003.5 | 30003.5 | 5 | 4 |
| inactive | click-release | 5 | 1 | 1713.4 | 30007.6 | 30007.6 | 30007.6 | 5 | 4 |
| inactive | click-verify | 5 | 1 | 1147.9 | 30006.2 | 30006.2 | 30006.2 | 5 | 3 |

clicks the page saw, per cell: active 5/5, inactive 3/5

window changes: none

## Fixes (a created, inactive tab; each remedy applied, four clicks, then 10 samples)

| remedy | applied | frames in 2 s | command | n | failed | p50 | max | >=250 ms |
|---|---|---|---|---|---|---|---|---|
| none | None | None | evaluate | 2 | 0 | 9.7 | 1017.8 | 1 |
| none | None | None | click-move | 2 | 1 | 1380.7 | 30009.7 | 2 |
| none | None | None | frames-2 | 2 | 1 | 1379.5 | 30005.4 | 2 |
| none | None | None | click-pipelined | 2 | 1 | 2003.4 | 30005.5 | 2 |
fix none: clicks seen None, first window still active None, its title None
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes fix-none: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 107 | [1, 16, 49, 65, 82, 116] | 40 | 2007 |
| quiet-0 | inactive | FAILED Timed out after 30000ms waiting for CDP command Runtime.evaluate. | | | | | 30007 |
| after-rounds | active | visible | True | 108 | [0, 32, 48, 65, 82, 98] | 40 | 2004 |
| after-rounds | inactive | visible | True | 8 | [734, 735, 736, 1221, 1556, 1763] | 7 | 2609 |
| fix-none | fixes | visible | True | 7 | [108, 214, 214, 740, 1484, 1588] | 7 | 2013 |
visibility log active: [[15, 'visible']] lifecycle []
visibility log inactive: [[22, 'visible']] lifecycle []

## Samples at or over 250 ms

2026-11-29T08:54:50.509Z inactive evaluate 30015 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:55:20.515Z inactive dom-query 30005 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:55:50.524Z inactive locator-query 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:56:20.546Z inactive locator-attr 30022 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:56:50.556Z inactive click-move 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:57:20.560Z inactive click-press 30003 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:57:50.568Z inactive click-release 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:58:20.575Z inactive click-verify 30006 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:58:50.709Z inactive evaluate 30008 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:59:20.720Z inactive dom-query 30008 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:59:35.316Z inactive locator-query 14595 ms ok=False round 2 gap 50 {"code":-32602,"data":"Failed to deserialize params.nodeId - BINDINGS: mandatory field missing at position 21","message":"Invalid parameters"}
2026-11-29T08:59:35.911Z inactive locator-attr 595 ms ok=False round 2 gap 50 {"code":-32602,"data":"Failed to deserialize params.nodeId - BINDINGS: mandatory field missing at position 8","message":"Invalid parameters"}
2026-11-29T08:59:36.557Z inactive click-move 646 ms ok=True round 2 gap 50 
2026-11-29T08:59:36.987Z inactive click-press 425 ms ok=True round 2 gap 50 
2026-11-29T08:59:38.701Z inactive click-release 1713 ms ok=True round 2 gap 50 
2026-11-29T08:59:39.001Z inactive click-verify 300 ms ok=True round 2 gap 50 
2026-11-29T08:59:40.354Z inactive evaluate 970 ms ok=True round 3 gap 250 
2026-11-29T08:59:43.669Z inactive dom-query 3314 ms ok=True round 3 gap 250 
2026-11-29T08:59:45.681Z inactive locator-query 2012 ms ok=True round 3 gap 250 
2026-11-29T08:59:48.603Z inactive locator-attr 2922 ms ok=True round 3 gap 250 
2026-11-29T09:00:03.669Z inactive click-move 15066 ms ok=True round 3 gap 250 
2026-11-29T09:00:06.129Z inactive click-press 2460 ms ok=True round 3 gap 250 
2026-11-29T09:00:09.180Z inactive click-release 3051 ms ok=True round 3 gap 250 
2026-11-29T09:00:32.403Z inactive click-verify 23223 ms ok=True round 3 gap 250 
2026-11-29T09:00:43.627Z inactive evaluate 10201 ms ok=True round 4 gap 1000 
2026-11-29T09:00:44.582Z inactive dom-query 950 ms ok=True round 4 gap 1000 
2026-11-29T09:00:45.038Z inactive locator-query 456 ms ok=True round 4 gap 1000 
2026-11-29T09:00:46.089Z inactive click-move 960 ms ok=True round 4 gap 1000 
2026-11-29T09:01:13.677Z inactive click-press 27588 ms ok=True round 4 gap 1000 
2026-11-29T09:01:14.862Z inactive click-release 1185 ms ok=True round 4 gap 1000 
2026-11-29T09:01:16.011Z inactive click-verify 1148 ms ok=True round 4 gap 1000 
2026-11-29T09:01:19.587Z inactive evaluate 462 ms ok=True round 5 gap 3000 
2026-11-29T09:01:20.607Z inactive locator-query 931 ms ok=True round 5 gap 3000 
2026-11-29T09:01:21.240Z inactive locator-attr 632 ms ok=True round 5 gap 3000 
2026-11-29T09:01:22.734Z inactive click-move 1494 ms ok=True round 5 gap 3000 
2026-11-29T09:01:23.871Z inactive click-press 1136 ms ok=True round 5 gap 3000 
2026-11-29T09:01:24.618Z inactive click-release 747 ms ok=True round 5 gap 3000 
2026-11-29T09:01:24.921Z inactive click-verify 303 ms ok=True round 5 gap 3000 
