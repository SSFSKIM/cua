# m157-churn-cpu1 (Google Chrome for Testing 157.0.8103.78, setup product): 36 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 12.4 | 22.8 | 22.8 | 22.8 | 0 | 0 |
| active | dom-query | 2 | 0 | 3.1 | 8.3 | 8.3 | 8.3 | 0 | 0 |
| active | locator-query | 2 | 0 | 4.7 | 8.2 | 8.2 | 8.2 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.0 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| active | click-move | 2 | 0 | 4.6 | 27.5 | 27.5 | 27.5 | 0 | 0 |
| active | click-press | 2 | 0 | 13.1 | 15.1 | 15.1 | 15.1 | 0 | 0 |
| active | click-release | 2 | 0 | 6.2 | 8.4 | 8.4 | 8.4 | 0 | 0 |
| active | click-verify | 2 | 0 | 3.4 | 9.9 | 9.9 | 9.9 | 0 | 0 |
| inactive | evaluate | 2 | 2 | 30006.9 | 30010.5 | 30010.5 | 30010.5 | 2 | 2 |
| inactive | dom-query | 2 | 2 | 30006.6 | 30009.9 | 30009.9 | 30009.9 | 2 | 2 |
| inactive | locator-query | 2 | 2 | 30005.8 | 30006.0 | 30006.0 | 30006.0 | 2 | 2 |
| inactive | locator-attr | 2 | 2 | 30004.2 | 30021.0 | 30021.0 | 30021.0 | 2 | 2 |
| inactive | click-move | 2 | 2 | 30009.0 | 30022.8 | 30022.8 | 30022.8 | 2 | 2 |
| inactive | click-press | 1 | 1 | 30010.3 | 30010.3 | 30010.3 | 30010.3 | 1 | 1 |
| inactive | click-release | 1 | 1 | 30014.1 | 30014.1 | 30014.1 | 30014.1 | 1 | 1 |
| inactive | click-verify | 1 | 1 | 30017.7 | 30017.7 | 30017.7 | 30017.7 | 1 | 1 |

clicks the page saw, per cell: active 2/2, inactive 0/1

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x1; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 110 | [1, 28, 48, 65, 91, 99] | 40 | 2011 |
| quiet-0 | inactive | visible | True | 2 | [1175, 4002] | 4 | 5273 |

## Samples at or over 250 ms

2026-11-29T08:43:22.724Z inactive evaluate 30011 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:43:52.739Z inactive dom-query 30010 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:44:22.750Z inactive locator-query 30006 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:44:52.755Z inactive locator-attr 30004 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:45:22.764Z inactive click-move 30009 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:45:52.775Z inactive click-press 30010 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:46:22.790Z inactive click-release 30014 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T08:46:52.809Z inactive click-verify 30018 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:47:22.924Z inactive evaluate 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T08:47:52.931Z inactive dom-query 30007 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T08:48:22.940Z inactive locator-query 30006 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T08:48:52.961Z inactive locator-attr 30021 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T08:49:22.985Z inactive click-move 30023 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
