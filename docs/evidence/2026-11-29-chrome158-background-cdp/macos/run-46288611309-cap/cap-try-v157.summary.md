# cap-try-v157 (Google Chrome for Testing 157.0.8103.78, setup product): 69 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 3 | 0 | 2.6 | 2.8 | 2.8 | 2.8 | 0 | 0 |
| active | dom-query | 3 | 0 | 7.5 | 8.9 | 8.9 | 8.9 | 0 | 0 |
| active | locator-query | 3 | 0 | 4.9 | 6.2 | 6.2 | 6.2 | 0 | 0 |
| active | locator-attr | 3 | 0 | 2.2 | 5.3 | 5.3 | 5.3 | 0 | 0 |
| active | click-move | 3 | 0 | 3.3 | 27.1 | 27.1 | 27.1 | 0 | 0 |
| inactive | evaluate | 3 | 0 | 4.3 | 4.9 | 4.9 | 4.9 | 0 | 0 |
| inactive | dom-query | 3 | 0 | 3.4 | 6.3 | 6.3 | 6.3 | 0 | 0 |
| inactive | locator-query | 3 | 0 | 6.9 | 9.4 | 9.4 | 9.4 | 0 | 0 |
| inactive | locator-attr | 3 | 0 | 1.9 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| inactive | click-move | 3 | 0 | 2.7 | 7.8 | 7.8 | 7.8 | 0 | 0 |
| win2 | evaluate | 3 | 0 | 2.4 | 6.0 | 6.0 | 6.0 | 0 | 0 |
| win2 | dom-query | 3 | 0 | 1.5 | 2.0 | 2.0 | 2.0 | 0 | 0 |
| win2 | locator-query | 3 | 0 | 3.2 | 3.3 | 3.3 | 3.3 | 0 | 0 |
| win2 | locator-attr | 3 | 0 | 2.1 | 2.3 | 2.3 | 2.3 | 0 | 0 |
| win2 | click-move | 3 | 0 | 2.8 | 3.5 | 3.5 | 3.5 | 0 | 0 |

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
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x8; renderer nice -10 pri 4 threads [] x2; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 96 | [1, 17, 49, 66, 83, 102] | 40 | 2005 |
| quiet-0 | inactive | visible | True | 108 | [2, 17, 34, 50, 66, 83] | 36 | 2005 |
| quiet-0 | win2 | visible | True | 96 | [1, 17, 48, 65, 83, 102] | 39 | 2007 |
| after-rounds | inactive | visible | True | 119 | [1, 18, 35, 51, 67, 85] | 40 | 2001 |
| after-rounds | win2 | visible | True | 99 | [18, 49, 67, 85, 117, 133] | 40 | 2005 |
| after-rounds | active | visible | True | 100 | [0, 18, 49, 67, 85, 117] | 40 | 2017 |
visibility log inactive: [[18, 'visible']] lifecycle []
visibility log win2: [[43, 'visible']] lifecycle []
visibility log active: [[128, 'visible']] lifecycle []

## Samples at or over 250 ms

