# m157-fixes-cpu2 (Google Chrome for Testing 157.0.8103.78, setup product): 67 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 4 | 0 | 17.4 | 21.3 | 21.3 | 21.3 | 0 | 0 |
| active | dom-query | 4 | 0 | 2.6 | 3.0 | 3.0 | 3.0 | 0 | 0 |
| active | locator-query | 4 | 0 | 4.3 | 6.7 | 6.7 | 6.7 | 0 | 0 |
| active | locator-attr | 4 | 0 | 1.7 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| active | click-move | 4 | 0 | 7.3 | 9.0 | 9.0 | 9.0 | 0 | 0 |
| active | click-press | 4 | 0 | 11.7 | 12.7 | 12.7 | 12.7 | 0 | 0 |
| active | click-release | 4 | 0 | 8.3 | 8.4 | 8.4 | 8.4 | 0 | 0 |
| active | click-verify | 4 | 0 | 2.3 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| inactive | evaluate | 4 | 3 | 30003.9 | 30005.8 | 30005.8 | 30005.8 | 4 | 3 |
| inactive | dom-query | 4 | 2 | 30003.0 | 30003.9 | 30003.9 | 30003.9 | 4 | 4 |
| inactive | locator-query | 4 | 2 | 30004.8 | 30008.3 | 30008.3 | 30008.3 | 4 | 4 |
| inactive | locator-attr | 3 | 2 | 30005.9 | 30006.7 | 30006.7 | 30006.7 | 3 | 3 |
| inactive | click-move | 3 | 2 | 30003.4 | 30015.3 | 30015.3 | 30015.3 | 3 | 3 |
| inactive | click-press | 3 | 2 | 30003.5 | 30005.8 | 30005.8 | 30005.8 | 3 | 3 |
| inactive | click-release | 3 | 2 | 30006.8 | 30007.5 | 30007.5 | 30007.5 | 3 | 3 |
| inactive | click-verify | 3 | 2 | 30007.5 | 30008.4 | 30008.4 | 30008.4 | 3 | 3 |

clicks the page saw, per cell: active 4/4, inactive 0/3

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 109 | [1, 27, 44, 61, 78, 105] | 40 | 2011 |
| quiet-0 | inactive | FAILED Timed out after 30000ms waiting for CDP command Runtime.evaluate. | | | | | 30006 |

## Samples at or over 250 ms

2026-11-29T08:33:38.127Z inactive evaluate 30003 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:34:08.132Z inactive dom-query 30004 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:34:38.141Z inactive locator-query 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:35:08.147Z inactive locator-attr 30006 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:35:38.163Z inactive click-move 30015 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:36:08.168Z inactive click-press 30003 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:36:38.176Z inactive click-release 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:37:08.185Z inactive click-verify 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:37:38.300Z inactive evaluate 30004 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:38:08.304Z inactive dom-query 30003 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:38:38.309Z inactive locator-query 30005 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:39:08.316Z inactive locator-attr 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:39:38.321Z inactive click-move 30003 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:40:08.327Z inactive click-press 30006 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:40:38.335Z inactive click-release 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:41:08.344Z inactive click-verify 30008 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:41:38.686Z inactive evaluate 30006 ms ok=False round 3 gap 250 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:41:48.649Z inactive dom-query 9962 ms ok=True round 3 gap 250 
2026-11-29T08:41:53.771Z inactive locator-query 5122 ms ok=True round 3 gap 250 
2026-11-29T08:42:04.040Z inactive locator-attr 10268 ms ok=True round 3 gap 250 
2026-11-29T08:42:11.337Z inactive click-move 7296 ms ok=True round 3 gap 250 
2026-11-29T08:42:17.946Z inactive click-press 6609 ms ok=True round 3 gap 250 
2026-11-29T08:42:22.839Z inactive click-release 4892 ms ok=True round 3 gap 250 
2026-11-29T08:42:23.997Z inactive click-verify 1158 ms ok=True round 3 gap 250 
2026-11-29T08:42:25.468Z inactive evaluate 445 ms ok=True round 4 gap 1000 
2026-11-29T08:42:29.561Z inactive dom-query 4092 ms ok=True round 4 gap 1000 
2026-11-29T08:42:31.445Z inactive locator-query 1884 ms ok=True round 4 gap 1000 
