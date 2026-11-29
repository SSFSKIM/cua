# m158n-churn-cpu1 (Google Chrome for Testing 158.0.8127.88, setup product): 48 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 40.4 | 42.6 | 42.6 | 42.6 | 0 | 0 |
| active | dom-query | 3 | 0 | 37.2 | 40.6 | 40.6 | 40.6 | 0 | 0 |
| active | locator-query | 3 | 0 | 2.4 | 54.1 | 54.1 | 54.1 | 0 | 0 |
| active | locator-attr | 3 | 0 | 0.8 | 46.4 | 46.4 | 46.4 | 0 | 0 |
| active | click-move | 3 | 0 | 3.6 | 43.4 | 43.4 | 43.4 | 0 | 0 |
| active | click-press | 3 | 0 | 6.4 | 15.3 | 15.3 | 15.3 | 0 | 0 |
| active | click-release | 3 | 0 | 3.6 | 5.3 | 5.3 | 5.3 | 0 | 0 |
| active | click-verify | 3 | 0 | 1.4 | 3.7 | 3.7 | 3.7 | 0 | 0 |
| inactive | evaluate | 3 | 1 | 19630.6 | 30005.4 | 30005.4 | 30005.4 | 3 | 3 |
| inactive | dom-query | 2 | 1 | 3575.0 | 30006.4 | 30006.4 | 30006.4 | 2 | 2 |
| inactive | locator-query | 2 | 1 | 2198.7 | 30004.0 | 30004.0 | 30004.0 | 2 | 2 |
| inactive | locator-attr | 2 | 1 | 4307.4 | 30007.3 | 30007.3 | 30007.3 | 2 | 2 |
| inactive | click-move | 2 | 1 | 18810.8 | 30006.6 | 30006.6 | 30006.6 | 2 | 2 |
| inactive | click-press | 2 | 1 | 4949.8 | 30011.5 | 30011.5 | 30011.5 | 2 | 2 |
| inactive | click-release | 2 | 1 | 14743.1 | 30021.9 | 30021.9 | 30021.9 | 2 | 2 |
| inactive | click-verify | 2 | 1 | 2627.4 | 30007.1 | 30007.1 | 30007.1 | 2 | 2 |

clicks the page saw, per cell: active 3/3, inactive 1/2

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [5, 21, 38, 55, 71, 88] | 40 | 2004 |
| quiet-0 | inactive | FAILED Timed out after 30000ms waiting for CDP command Runtime.evaluate. | | | | | 30005 |

## Samples at or over 250 ms

2026-11-29T08:44:49.695Z inactive evaluate 19631 ms ok=True round 1 gap 0 
2026-11-29T08:44:53.271Z inactive dom-query 3575 ms ok=True round 1 gap 0 
2026-11-29T08:44:55.470Z inactive locator-query 2199 ms ok=True round 1 gap 0 
2026-11-29T08:44:59.777Z inactive locator-attr 4307 ms ok=True round 1 gap 0 
2026-11-29T08:45:18.588Z inactive click-move 18811 ms ok=True round 1 gap 0 
2026-11-29T08:45:23.538Z inactive click-press 4950 ms ok=True round 1 gap 0 
2026-11-29T08:45:38.282Z inactive click-release 14743 ms ok=True round 1 gap 0 
2026-11-29T08:45:40.910Z inactive click-verify 2627 ms ok=True round 1 gap 0 
2026-11-29T08:45:47.665Z inactive evaluate 6607 ms ok=True round 2 gap 50 
2026-11-29T08:46:17.671Z inactive dom-query 30006 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:46:47.676Z inactive locator-query 30004 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:47:17.684Z inactive locator-attr 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:47:47.691Z inactive click-move 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:48:17.703Z inactive click-press 30012 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:48:47.727Z inactive click-release 30022 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:49:17.735Z inactive click-verify 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:49:48.032Z inactive evaluate 30005 ms ok=False round 3 gap 250 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
