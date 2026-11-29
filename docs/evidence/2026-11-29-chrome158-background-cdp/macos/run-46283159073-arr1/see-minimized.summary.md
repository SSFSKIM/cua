# see-minimized (Google Chrome for Testing 158.0.8127.36, setup bare): 50 rows, ended ok=True

## Rounds

| cell | command | n | failed | p50 | p90 | p99 | max | >=250 ms | >=1 s |
|---|---|---|---|---|---|---|---|---|---|
| active | evaluate | 2 | 0 | 3.8 | 5.1 | 5.1 | 5.1 | 0 | 0 |
| active | dom-query | 2 | 0 | 1.6 | 5.0 | 5.0 | 5.0 | 0 | 0 |
| active | locator-query | 2 | 0 | 3.2 | 7.8 | 7.8 | 7.8 | 0 | 0 |
| active | locator-attr | 2 | 0 | 1.3 | 3.0 | 3.0 | 3.0 | 0 | 0 |
| active | click-move | 2 | 0 | 3.2 | 9.8 | 9.8 | 9.8 | 0 | 0 |
| inactive | evaluate | 2 | 0 | 3.0 | 14.8 | 14.8 | 14.8 | 0 | 0 |
| inactive | dom-query | 2 | 0 | 2.3 | 2.4 | 2.4 | 2.4 | 0 | 0 |
| inactive | locator-query | 2 | 0 | 2.8 | 4.6 | 4.6 | 4.6 | 0 | 0 |
| inactive | locator-attr | 2 | 0 | 1.3 | 4.0 | 4.0 | 4.0 | 0 | 0 |
| inactive | click-move | 2 | 0 | 5008.4 | 5022.9 | 5022.9 | 5022.9 | 2 | 2 |
| win2 | evaluate | 2 | 0 | 4.6 | 8.7 | 8.7 | 8.7 | 0 | 0 |
| win2 | dom-query | 2 | 0 | 2.8 | 5.8 | 5.8 | 5.8 | 0 | 0 |
| win2 | locator-query | 2 | 0 | 3.5 | 3.5 | 3.5 | 3.5 | 0 | 0 |
| win2 | locator-attr | 2 | 0 | 1.2 | 2.2 | 2.2 | 2.2 | 0 | 0 |
| win2 | click-move | 2 | 0 | 5011.5 | 5014.0 | 5014.0 | 5014.0 | 2 | 2 |

window changes: none

arrangement minimized: held at every check: True
  after-arrange: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-round-1: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-rounds: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
  after-press: held=True (Chrome says minimized; 1 Chrome window(s) on screen); cover None; Chrome says win2's window is minimized; on screen front to back: Google Chrome for Testing 980x630+44+75
press test (minimized): the page saw the click: True; the arrangement after it: held=True (Chrome says minimized; 1 Chrome window(s) on screen)
processes before: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x7; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2
processes after-rounds: browser nice -10 pri 20 threads [] x4; gpu-process nice -10 pri 20 threads [] x1; renderer nice -10 pri 20 threads [] x5; renderer nice -10 pri 4 threads [] x3; utility nice -10 pri 20 threads [] x2

## States (each page over 2 s: visibility, focus, animation frames, 50 ms timer ticks of 40)

| when | cell | visibility | focus | frames | first frames at (ms) | ticks | elapsed |
|---|---|---|---|---|---|---|---|
| quiet-0 | active | visible | True | 121 | [2, 18, 35, 51, 68, 85] | 40 | 2005 |
| quiet-0 | inactive | hidden | False | 0 | [] | 3 | 2304 |
| quiet-0 | win2 | hidden | False | 0 | [] | 3 | 2301 |
| after-rounds | active | visible | True | 121 | [4, 18, 35, 51, 69, 85] | 40 | 2002 |
| after-rounds | inactive | hidden | True | 0 | [] | 3 | 2589 |
| after-rounds | win2 | hidden | True | 0 | [] | 3 | 2591 |
visibility log active: [[182, 'visible']] lifecycle []
visibility log inactive: [[32, 'hidden']] lifecycle []
visibility log win2: [[42, 'visible'], [848, 'hidden']] lifecycle []

## Samples at or over 250 ms

2026-11-29T16:21:33.498Z inactive click-move 5023 ms ok=True round 1 gap 0 
2026-11-29T16:21:38.533Z win2 click-move 5011 ms ok=True round 1 gap 0 
2026-11-29T16:21:43.651Z inactive click-move 5008 ms ok=True round 2 gap 50 
2026-11-29T16:21:48.697Z win2 click-move 5014 ms ok=True round 2 gap 50 
