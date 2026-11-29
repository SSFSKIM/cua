# cap-try-v158 (Google Chrome for Testing 158.0.8127.36, setup product): 69 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 6.6 | 24.4 | 24.4 | 24.4 | 0 | 0 |
| active | dom-query | 3 | 0 | 2.4 | 15.9 | 15.9 | 15.9 | 0 | 0 |
| active | locator-query | 3 | 0 | 4.4 | 11.1 | 11.1 | 11.1 | 0 | 0 |
| active | locator-attr | 3 | 0 | 2.0 | 3.8 | 3.8 | 3.8 | 0 | 0 |
| active | click-move | 3 | 0 | 4.9 | 37.3 | 37.3 | 37.3 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 2.3 | 15.9 | 15.9 | 15.9 | 0 | 0 |
| inactive | dom-query | 3 | 0 | 2.9 | 4.9 | 4.9 | 4.9 | 0 | 0 |
| inactive | locator-query | 3 | 0 | 2.7 | 3.1 | 3.1 | 3.1 | 0 | 0 |
| inactive | locator-attr | 3 | 0 | 2.0 | 4.5 | 4.5 | 4.5 | 0 | 0 |
| inactive | click-move | 3 | 0 | 2.8 | 5.1 | 5.1 | 5.1 | 0 | 0 |
| win2 | evaluate | 3 | 0 | 2.5 | 2.9 | 2.9 | 2.9 | 0 | 0 |
| win2 | dom-query | 3 | 0 | 4.7 | 8.8 | 8.8 | 8.8 | 0 | 0 |
| win2 | locator-query | 3 | 0 | 3.7 | 4.4 | 4.4 | 4.4 | 0 | 0 |
| win2 | locator-attr | 3 | 0 | 1.7 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| win2 | click-move | 3 | 0 | 2.8 | 3.0 | 3.0 | 3.0 | 0 | 0 |

window changes: none

capture build definoncnbpgpmhgeejineihclmejacp: {'getMediaStreamId': 'function', 'offscreen': 'function', 'probe': 'function'}
capture asked inactive: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked win2: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked active: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
chrome.action.openPopup(): ok=True 
capture asked-after-openPopup inactive: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked-after-openPopup win2: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
capture asked-after-openPopup active: NOT started; step chrome.tabCapture.getMediaStreamId; Chrome said: Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.
chrome.tabCapture.getCapturedTabs(): []
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | win2 | visible | True | 121 | [2, 6, 20, 37, 53, 70] | 40 | 2005 |
| quiet-0 | active | visible | True | 121 | [2, 5, 19, 38, 53, 70] | 40 | 2004 |
| quiet-0 | inactive | visible | True | 120 | [7, 20, 37, 53, 70, 87] | 40 | 2004 |
| after-rounds | inactive | visible | True | 121 | [1, 5, 22, 39, 59, 71] | 40 | 2001 |
| after-rounds | active | visible | True | 122 | [1, 5, 23, 38, 59, 71] | 40 | 2005 |
| after-rounds | win2 | visible | True | 122 | [1, 5, 22, 38, 59, 71] | 40 | 2005 |
visibility log inactive: [[116, 'visible']] lifecycle []
visibility log active: [[591, 'visible']] lifecycle []
visibility log win2: [[1584, 'visible']] lifecycle []

## Samples at or over 250 ms

