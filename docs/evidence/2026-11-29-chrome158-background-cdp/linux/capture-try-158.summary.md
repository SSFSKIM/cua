# smoke12-cap (Google Chrome for Testing 158.0.8127.36, setup product): 54 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 2.1 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| active | dom-query | 2 | 0 | 1.8 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| active | locator-query | 2 | 0 | 2.2 | 2.6 | 2.6 | 2.6 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.7 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| active | click-move | 2 | 0 | 2.1 | 15.6 | 15.6 | 15.6 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 1.9 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 1.8 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 2.4 | 2.4 | 2.4 | 2.4 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.4 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| inactive | click-move | 2 | 0 | 1.8 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| win2 | evaluate | 2 | 0 | 1.6 | 1.8 | 1.8 | 1.8 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 1.4 | 1.5 | 1.5 | 1.5 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 2.0 | 2.1 | 2.1 | 2.1 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.5 | 1.7 | 1.7 | 1.7 | 0 | 0 |
| win2 | click-move | 2 | 0 | 1.6 | 16.0 | 16.0 | 16.0 | 0 | 0 |

window changes: none

capture build fcpcboeieeaiaifiokpieemidcchfclb: {'getMediaStreamId': 'function', 'offscreen': 'function', 'probe': 'function'}
capture asked inactive: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked win2: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked active: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
chrome.action.openPopup(): ok=True 
capture asked-after-openPopup inactive: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked-after-openPopup win2: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked-after-openPopup active: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
chrome.tabCapture.getCapturedTabs(): []
processes before: browser nice 5 pri 14 threads [5] x2; gpu-process nice 5 pri 14 threads [5, 19] x1; renderer nice 5 pri 14 threads [5] x9; utility nice 5 pri 14 threads [5] x2; zygote nice 5 pri 14 threads [5] x3
processes after-rounds: browser nice 5 pri 14 threads [5] x2; gpu-process nice 5 pri 14 threads [5, 19] x1; renderer nice 5 pri 14 threads [5] x9; utility nice 5 pri 14 threads [5] x2; zygote nice 5 pri 14 threads [5] x3

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [1, 10, 27, 43, 60, 77] | 40 | 2000 |
| quiet-0 | inactive | visible | True | 121 | [0, 10, 27, 43, 60, 76] | 40 | 2000 |
| quiet-0 | win2 | visible | True | 121 | [0, 10, 27, 43, 60, 76] | 40 | 2000 |
| after-rounds | active | visible | True | 121 | [1, 11, 28, 45, 61, 78] | 40 | 2000 |
| after-rounds | inactive | visible | True | 121 | [0, 11, 28, 44, 61, 78] | 40 | 2000 |
| after-rounds | win2 | visible | True | 121 | [1, 11, 28, 44, 61, 78] | 40 | 2000 |
visibility log active: [[29, 'visible']] lifecycle []
visibility log inactive: [[13, 'visible']] lifecycle []
visibility log win2: [[13, 'visible']] lifecycle []

## Samples at or over 250 ms

