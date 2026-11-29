# #620: Linux input without the frame wait (DOM.enable and Overlay.enable on each target)

#610's pre-flight (`docs/evidence/2026-11-29-chrome158-background-cdp/` on branch `610-preflight`) found the problem.
On Linux, Chromium sends a tab that is in no window's picture one frame a second once it stops being drawn, and a
mouse move or wheel waits in the renderer for the next frame. So every click (its `mouseMoved`) and every drag move
cost up to a second.

**The fix:** on Linux the browser service's controller (`src/browser-service/cdp.mjs`) sends `DOM.enable` and then
`Overlay.enable` to each target it readies. With the Overlay domain enabled, Blink dispatches input without waiting
for a frame: `InspectorOverlayAgent::enable` calls `SetNeedsUnbufferedInputForDebugger`, read at tag 158.0.8127.36,
and Overlay needs DOM enabled first. The click still awaits each of its events. Sending them back to back was tried
first and dropped after review, because a press and release then landed after a failed move.

## The run

`linux-158/`, 2026-11-29, on the Linux VM (8 cores; load 3.8 rising to 5.1, other sessions' work beside it).
- **Browser:** Chrome for Testing 158.0.8127.36 (#610's download) on a private Xvfb display with openbox. The run had
  a scratch home and its own user-data directory, and cua's extension loaded unpacked, through the real host.
- **Harness:** `measure.mjs` is the browser service itself: a `BrowserSession` over the host's socket, with the
  service's own `cua_click`, `cua_scroll` and `cua_drag` and the product's budgets.
- **Order:** one pass on the person's own tab with the fix's service, then a hidden tab four times, alternating
  origin/main's service (132689873, `before`) with the fix's (39e5bc0e9, `after`).
- **Commands:** `bash run.sh <cft-tree> <out> <before-tree> <after-tree> 12` under the VM's lock;
  `python3 -I summarize.py linux-158/samples.jsonl` gives `linux-158/summary.md`.

### A hidden tab: a tab the host created, on a page that changes its DOM every 100 ms

All times are in ms: medians, with maxima in brackets. The click columns leave out each tab's first click, which
lands while the tab still draws at full rate.

| pass | frames in 2 s, before / after | click: move | click: whole | clicks reached / in order | wheel scroll: whole / wheel event | drag: whole / its 4 moves | DOM events | move after the host's detach (3 clicks) | person's window |
|---|---|---|---|---|---|---|---|---|---|
| before-1 | 14 / 1 | 755.9 (1012.6) | 764.8 (1019.7) | 15 / 15 of 15 | 2882.7 / 1002.5 | 4012.1 / 978, 987, 1018, 1015 | 0 | 1002.1, 719.7, 1036.6 | unchanged |
| after-1 | 14 / 2 | **1.9** (6.8) | 250.8 (252.1) | 15 / 15 of 15 | 1688.3 / 610.7 | **10.2** / 1.6, 1.5, 1.3, 1.5 | 2 | **3.0, 2.1, 1.7** | unchanged |
| before-2 | 14 / 1 | 755.5 (1020.2) | 761.2 (1026.2) | 15 / 15 of 15 | 2865.2 / 1008.6 | 4031.9 / 981, 1010, 1019, 1014 | 0 | 15.7, 518.4, 1024.3 | unchanged |
| after-2 | 14 / 2 | **2.6** (3.3) | 251.1 (252.5) | 15 / 15 of 15 | 1661.2 / 593.0 | **28.4** / 2.7, 4.7, 7.1, 5.5 | 2 | **2.0, 2.1, 2.1** | unchanged |

- **The click.** The move dropped from about 0.76 s at the median, up to 1.02 s, to 2 to 3 ms. Every click reached
  the page, which saw `pointermove`, `mousedown`, `mouseup`, `click` in order (60 of 60). The whole click is now
  250 ms, which is the click's wait to see whether a page load starts (`waitForPageLoadEvent`). That wait was already
  there and runs beside the events.
- **The drag.** It dropped from 4.0 s to 10 to 28 ms, with each move at 1 to 7 ms. The pad saw the held moves in
  every pass.
- **The wheel: improved, not removed.** The scroll dropped from 2.9 s to 1.7 s, and the wheel event from 1.0 s to
  about 0.6 s. The rest of the scroll is the service's read-back of the scroll's effect, which waits for the tab to
  show it. Overlay stops the renderer holding the wheel for a frame, but the wheel's answer and its effect still
  need the throttled tab to draw. #610 had this by source only ("the wheel by source only"); this is the first
  measurement of it.
- **DOM events.** The page added a node every 100 ms for about 40 s. The service received 2 DOM events from the tab,
  both `DOM.documentUpdated`, from the navigation after the enables, and no mutation events. A DOM agent streams
  mutations only for nodes a client has asked for (`DOM.getDocument`, `DOM.requestNode`), and cua asks for none.
  Without the enables there were 0.
- **Frames.** 1 or 2 in 2 s after the clicks with the enables on and with them off, so the enables add no rendering.
  "Before" is 14 or 15 in both: the changing page has already been drawn too rarely by the time it is measured.
- **The person's window.** The active window's id and title were the same before and after every pass.

### The host's own detach and the readying again

After the drag, each pass sent a command the host times out (`Runtime.evaluate` of a promise that never settles,
with a 300 ms limit). The host then detaches the tab, as it does for any command past its limit ("Timed out after
300ms waiting for CDP command Runtime.evaluate."). The next command, the click loop's read of the page, was refused
with "Debugger unattached", and the controller attached the tab again. These are the commands the service sent
before the next click's events, from `after-1`; `after-2` is identical:

`Runtime.evaluate (attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Runtime.evaluate`

The three clicks after it had their move at 1.7 to 3.0 ms. On origin/main they were 0.5 to 1.0 s, except where a
click landed just after a frame.

### The person's own tab, showing (`show-after`)

This is the window's front tab, which the run opened on the page before any session existed. The fix's service
claimed it, attached and readied it, and drove it.

- **Screenshots.** The window was captured with `xwd`, and the PNGs are in `linux-158/shots/`.
  - Enables on against Overlay and DOM disabled on the same session: **0 pixels differ** in the viewport.
  - Disabled against enabled again: **0 pixels differ**.
  - A click: 15,990 pixels differ, inside the button (viewport 44..243 by 40..119: its label went to "clicks: 1",
    and it looks pressed and focused).
  - A wheel scroll: 18,095 pixels differ, inside the scroll box and the button (viewport 44..601 by 40..234: the box
    scrolled by 200 px, and the button lost its hover look as the pointer moved off it).
  - Nothing else changed. The only change from the untouched window is Chrome's '"cua" started debugging this
    browser' bar, which the debugger's attach shows with or without the enables, and which moves the page down
    (`a-untouched.png` against `b-enables-on.png`).
- **Frames in 2 s,** interleaved on, off, on, off, on, off: 121, 120, 119, 59, 30, 30. The rate falls over time in
  both states alike, while the machine's load rose, so the enables don't change it. An earlier run (`u1`, not kept)
  read 121, 121 and 87.
- **Input.** The click's move took 12.4 ms, the whole click 251.6 ms, and the scroll 94.5 ms.
- **The person's window.** Its id and title were the same before and after.

## Not measured here

- **macOS.** The enables are not sent there. It draws such a tab at full rate, and #610 found these two calls change
  nothing in its starved-renderer case (shape C).
- **An out-of-process frame's target.** Unit tests cover its readying; it was not measured live.
- **Branded Chrome,** and Chrome versions other than 158.0.8127.36.
