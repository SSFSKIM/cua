# abfix-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 38 rows, ended ok=None

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 30.4 | 43.2 | 43.2 | 43.2 | 0 | 0 |
| active | dom-query | 2 | 0 | 5.7 | 38.1 | 38.1 | 38.1 | 0 | 0 |
| active | locator-query | 2 | 0 | 3.7 | 3.9 | 3.9 | 3.9 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.8 | 1.9 | 1.9 | 1.9 | 0 | 0 |
| active | click-move | 2 | 0 | 5.5 | 6.5 | 6.5 | 6.5 | 0 | 0 |
| active | click-press | 2 | 0 | 6.1 | 9.6 | 9.6 | 9.6 | 0 | 0 |
| active | click-release | 2 | 0 | 2.3 | 4.5 | 4.5 | 4.5 | 0 | 0 |
| active | click-verify | 2 | 0 | 3.0 | 3.7 | 3.7 | 3.7 | 0 | 0 |
| inactive | evaluate | 2 | 2 | 30005.0 | 30008.6 | 30008.6 | 30008.6 | 2 | 2 |
| inactive | dom-query | 2 | 2 | 30009.3 | 30013.5 | 30013.5 | 30013.5 | 2 | 2 |
| inactive | locator-query | 2 | 2 | 30016.1 | 30016.6 | 30016.6 | 30016.6 | 2 | 2 |
| inactive | locator-attr | 2 | 2 | 30008.2 | 30009.1 | 30009.1 | 30009.1 | 2 | 2 |
| inactive | click-move | 2 | 2 | 30007.0 | 30010.1 | 30010.1 | 30010.1 | 2 | 2 |
| inactive | click-press | 2 | 2 | 30004.5 | 30009.9 | 30009.9 | 30009.9 | 2 | 2 |
| inactive | click-release | 1 | 1 | 30007.6 | 30007.6 | 30007.6 | 30007.6 | 1 | 1 |
| inactive | click-verify | 1 | 1 | 30010.3 | 30010.3 | 30010.3 | 30010.3 | 1 | 1 |

clicks the page saw, per cell: active 2/2, inactive 0/1

window changes: none
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 107 | [1, 26, 45, 66, 79, 95] | 40 | 2030 |
| quiet-0 | inactive | FAILED Timed out after 30000ms waiting for CDP command Runtime.evaluate. | | | | | 30026 |

## Samples at or over 250 ms

2026-11-29T15:44:50.960Z inactive evaluate 30009 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T15:45:20.983Z inactive dom-query 30014 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T15:45:51.003Z inactive locator-query 30017 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T15:46:21.017Z inactive locator-attr 30009 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T15:46:51.025Z inactive click-move 30007 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T15:47:21.036Z inactive click-press 30010 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T15:47:51.047Z inactive click-release 30008 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T15:48:21.058Z inactive click-verify 30010 ms ok=False round 1 gap 0 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T15:48:51.180Z inactive evaluate 30005 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Runtime.evaluate.
2026-11-29T15:49:21.193Z inactive dom-query 30009 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getDocument.
2026-11-29T15:49:51.215Z inactive locator-query 30016 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.querySelector.
2026-11-29T15:50:21.228Z inactive locator-attr 30008 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command DOM.getAttributes.
2026-11-29T15:50:51.239Z inactive click-move 30010 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
2026-11-29T15:51:21.245Z inactive click-press 30004 ms ok=False round 2 gap 50 Timed out after 30000ms waiting for CDP command Input.dispatchMouseEvent.
