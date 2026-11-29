# #620: a click in a background tab on Linux, before and after its events go out back to back

#610's pre-flight (`docs/evidence/2026-11-29-chrome158-background-cdp/` on branch `610-preflight`, fix shape D) found
the problem. On Linux, a tab the host created is in no window's picture, and once it stops being drawn Chromium sends
it one frame a second. A mouse event to it waits in the renderer for the next frame. cua's click awaited its
`mouseMoved` before it sent `mousePressed`, so the click waited for that frame. The fix (`src/browser-service/input.mjs`
`clickPoint`) sends the click's events back to back and then awaits them together.

## The run

`linux-158/`, 2026-11-29, on the Linux VM (8 cores, idle: load 0.6). Chrome for Testing 158.0.8127.36 (#610's
download) ran on a private Xvfb display with openbox, with a scratch home, its own user-data directory, and cua's
extension loaded unpacked. The route is the product's, through the real host and extension. `click-measure.mjs` is the
browser service itself: a `BrowserSession` over the host's socket. It uses a tab the host creates (inactive, in the
person's window) and the service's attach (focus emulation and its attach handlers). Each click is the `cua_click`
command with its 3 s budget. Four passes ran on the same Chrome, alternating origin/main's service (`before`,
b3b778ebc) with the fix's (`after`, 3f6b68f4d). Each pass made 20 clicks, with idle gaps cycling 0, 250, 1000 and
3000 ms.
`bash run.sh <cft-tree> <out> <before-tree> <after-tree> 20`, under the VM's lock; `python3 -I summarize.py
linux-158/samples.jsonl` gives the table.

| pass | frames in 2 s, before / after the clicks | first click: Input events | later clicks: Input events | later clicks: whole click | reached the page | page saw move, down, up, click in order |
|---|---|---|---|---|---|---|
| before-1 | 120 / 1 | 23.2 ms | median 761.5 ms, min 11.3, max 1024.4 | median 761.9 ms, min 251.2, max 1024.8 | 20 of 20 | 20 of 20 |
| after-1 | 120 / 2 | 3.6 ms | median 2.5 ms, min 2.0, max 4.2 | median 251.4 ms, min 249.9, max 252.3 | 20 of 20 | 20 of 20 |
| before-2 | 120 / 1 | 19.9 ms | median 760.8 ms, min 4.4, max 1023.5 | median 761.1 ms, min 250.6, max 1023.9 | 20 of 20 | 20 of 20 |
| after-2 | 121 / 2 | 3.8 ms | median 2.6 ms, min 2.1, max 3.9 | median 251.3 ms, min 250.4, max 252.1 | 20 of 20 | 20 of 20 |

- **Before:** the `mouseMoved` takes the wait. One row reads `mouseMoved` 756 ms, then `mousePressed` 2.3 ms and
  `mouseReleased` 1.7 ms, each sent only when the one before it had answered. The wait is the time until the tab's
  next frame, up to about 1.02 s. It depends on where the click falls in the one-second cycle, so the idle gap moves
  it.
- **After:** all three events are sent within 0.2 ms and answered within 2 to 4 ms. Every click reached the page, and
  the page saw `pointermove`, `mousedown`, `mouseup`, `click` in that order in all 80 clicks.
- **The whole click after the fix is 250 ms.** That is not the frame. It is the click's wait to see whether a page
  load starts (`cdp.mjs` `waitForPageLoadEvent`'s classification window), which runs beside the events. It is the same
  before the fix: the shortest whole click in the `before` passes is 250.6 ms, where the events took 4.4 ms.
- The first click of each tab lands while the tab still draws at full rate (120 frames in 2 s). Linux throttles the
  tab from that click on: 1 or 2 frames in 2 s after the clicks, in every pass.

## Not measured here

- macOS. It has no such throttle (#610: 118 to 122 frames after a press), so there the change only removes two round
  trips. The macOS starvation of a background tab's renderer is #610's shape A, not this.
- Branded Chrome, and Chrome versions other than 158.0.8127.36.
- A loaded machine. This run was on an idle VM.
