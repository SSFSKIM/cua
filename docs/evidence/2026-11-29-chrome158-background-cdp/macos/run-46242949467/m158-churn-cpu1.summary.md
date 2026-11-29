# m158-churn-cpu1 (Google Chrome for Testing 158.0.8127.36, setup product): 34 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 1.1 | 37.2 | 37.2 | 37.2 | 0 | 0 |
| active | dom-query | 2 | 0 | 3.1 | 37.6 | 37.6 | 37.6 | 0 | 0 |
| active | locator-query | 2 | 0 | 1.9 | 3.4 | 3.4 | 3.4 | 0 | 0 |
| active | locator-attr | 2 | 0 | 0.7 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| active | click-move | 2 | 0 | 3.9 | 11.2 | 11.2 | 11.2 | 0 | 0 |
| active | click-press | 2 | 0 | 3.2 | 11.3 | 11.3 | 11.3 | 0 | 0 |
| active | click-release | 2 | 0 | 1.5 | 7.3 | 7.3 | 7.3 | 0 | 0 |
| active | click-verify | 2 | 0 | 0.7 | 3.7 | 3.7 | 3.7 | 0 | 0 |
| inactive | evaluate | 2 | 1 | 582.6 | 30008.4 | 30008.4 | 30008.4 | 2 | 1 |
| inactive | dom-query | 2 | 1 | 835.5 | 30005.0 | 30005.0 | 30005.0 | 2 | 1 |
| inactive | locator-query | 2 | 2 | 30003.3 | 30003.9 | 30003.9 | 30003.9 | 2 | 2 |
| inactive | locator-attr | 1 | 1 | 30003.2 | 30003.2 | 30003.2 | 30003.2 | 1 | 1 |
| inactive | click-move | 1 | 1 | 30002.6 | 30002.6 | 30002.6 | 30002.6 | 1 | 1 |
| inactive | click-press | 1 | 1 | 30004.9 | 30004.9 | 30004.9 | 30004.9 | 1 | 1 |
| inactive | click-release | 1 | 1 | 30016.3 | 30016.3 | 30016.3 | 30016.3 | 1 | 1 |
| inactive | click-verify | 1 | 1 | 30004.5 | 30004.5 | 30004.5 | 30004.5 | 1 | 1 |

clicks the page saw, per cell: active 2/2, inactive 0/1

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 122 | [1, 20, 20, 37, 54, 70] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 5 | [1043, 1441, 1862, 1965, 2069] | 7 | 2069 |

## Samples at or over 250 ms

2026-11-29T08:44:34.128Z inactive evaluate 583 ms ok=True round 1 gap 0 
2026-11-29T08:44:34.964Z inactive dom-query 835 ms ok=True round 1 gap 0 
2026-11-29T08:45:04.967Z inactive locator-query 30003 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:45:34.971Z inactive locator-attr 30003 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:46:04.975Z inactive click-move 30003 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:46:34.982Z inactive click-press 30005 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:47:05.000Z inactive click-release 30016 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:47:35.010Z inactive click-verify 30004 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:48:05.163Z inactive evaluate 30008 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:48:35.168Z inactive dom-query 30005 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:49:05.173Z inactive locator-query 30004 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.querySelector.
