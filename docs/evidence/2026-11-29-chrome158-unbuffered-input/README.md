# #620: Linux input without the frame wait (DOM.enable and Overlay.enable on each target)

#610's pre-flight (`docs/evidence/2026-11-29-chrome158-background-cdp/` on branch `610-preflight`) found the problem.
On Linux, Chromium sends a tab that is in no window's picture one frame a second once it stops being drawn, and a
mouse move or wheel waits in the renderer for the next frame. So every click (its `mouseMoved`) and every drag move
cost up to a second.

**The fix:** on Linux the browser service's controller (`src/browser-service/cdp.mjs`) sends `DOM.enable` and then
`Overlay.enable` to each target it readies:
- the tab, at every attachment;
- an out-of-process frame, as it auto-attaches and again when a caller resolves it, keeping the tab's debugger if
  either call stalls.

With the Overlay domain enabled, Blink dispatches input without waiting for a frame: `InspectorOverlayAgent::enable`
calls `SetNeedsUnbufferedInputForDebugger`, read at tag 158.0.8127.36, and Overlay needs DOM enabled first. The flag
belongs to the target's own widget, so a frame needs its own enables. The click still awaits each of its events.
Sending them back to back was tried first and dropped after review, because a press and release then landed after
a failed move.

## The run

`linux-158/`, 2026-11-29, on the Linux VM (8 cores, idle: load 0.3 to 0.9).
- **Browser:** Chrome for Testing 158.0.8127.36 (#610's download) on a private Xvfb display with openbox. The run had
  a scratch home and its own user-data directory, and cua's extension loaded unpacked, through the real host.
- **Harness:** `measure.mjs` is the browser service itself: a `BrowserSession` over the host's socket, with the
  service's own `cua_click`, `cua_scroll` and `cua_drag` and the product's budgets.
- **Order:** one pass on the person's own tab with the fix's service. Then, twice each, alternating origin/main's
  service (132689873, `before`) with the fix's (1f3487558, `after`): a hidden tab, and a hidden tab whose content is
  a cross-origin iframe.
- **Commands:** `bash run.sh <cft-tree> <out> <before-tree> <after-tree> 12` under the VM's lock;
  `python3 -I summarize.py linux-158/samples.jsonl` gives `linux-158/summary.md`; `xwd2png.py` turned the
  screenshots into PNGs.

### A hidden tab: a tab the host created, on a page that changes its DOM every 100 ms

All times are in ms: medians, with maxima in brackets. The click columns leave out each tab's first click, which
lands while the tab still draws at full rate.

| pass | frames in 2 s, before / after | click: move | click: whole | clicks reached / in order | wheel scroll: whole / wheel event | drag: whole / its 4 moves | DOM events | move after the host's detach (3 clicks) | person's window |
|---|---|---|---|---|---|---|---|---|---|
| before-1 | 14 / 1 | 754.6 (1015.8) | 762.4 (1022.1) | 15 / 15 of 15 | 2882.5 / 1008.6 | 4006.8 / 954, 1015, 1016, 1015 | 0 | 1006.7, 757.7, 1016.4 | unchanged |
| after-1 | 14 / 1 | **1.8** (2.8) | 251.6 (252.3) | 15 / 15 of 15 | 1631.2 / 601.9 | **8.2** / 1.3, 1.2, 1.2, 1.0 | 2 | **1.2, 2.6, 2.2** | unchanged |
| before-2 | 14 / 1 | 755.0 (1008.1) | 759.8 (1012.4) | 15 / 15 of 15 | 3048.2 / 1005.7 | 4061.4 / 1009, 1011, 1017, 1016 | 0 | 1012.4, 757.5, 1019.7 | unchanged |
| after-2 | 14 / 2 | **2.0** (3.1) | 251.4 (252.0) | 15 / 15 of 15 | 1680.6 / 601.6 | **13.0** / 2.0, 1.9, 1.9, 1.5 | 2 | **1.8, 1.8, 3.1** | unchanged |

- **The click.** The move dropped from about 0.75 s at the median, up to 1.02 s, to about 2 ms. Every click reached
  the page, which saw `pointermove`, `mousedown`, `mouseup`, `click` in order (60 of 60). The whole click is now
  250 ms, which is the click's wait to see whether a page load starts (`waitForPageLoadEvent`). That wait was already
  there and runs beside the events.
- **The drag.** It dropped from 4.0 s to 8 to 13 ms, with each move at 1 to 2 ms. The pad saw the held moves in every
  pass.
- **The wheel: improved, not removed.** The scroll dropped from 2.9 to 3.0 s to 1.6 to 1.7 s, and the wheel event
  from 1.0 s to 0.6 s. Overlay stops the renderer holding the wheel for a frame, but the wheel's answer and the
  service's read-back of its effect still need the throttled tab to draw. #610 had this by source only; this is the
  first measurement of it.
- **DOM events.** The page added a node every 100 ms for about 40 s. The service received 2 DOM events from the tab,
  both `DOM.documentUpdated`, from the navigation after the enables, and no mutation events. A DOM agent streams
  mutations only for nodes a client has asked for (`DOM.getDocument`, `DOM.requestNode`), and cua asks for none.
  Without the enables there were 0.
- **Frames.** 1 or 2 in 2 s after the clicks, with the enables on and with them off, so the enables add no
  rendering. "Before" is 14 in both: the changing page has already been drawn too rarely by the time it is measured.
- **The person's window.** The active window's id and title were the same before and after every pass.

### The host's own detach and the readying again

After the drag, each pass sent a command the host times out (`Runtime.evaluate` of a promise that never settles,
with a 300 ms limit). The host then detaches the tab, as it does for any command past its limit ("Timed out after
300ms waiting for CDP command Runtime.evaluate."). The next command, the click loop's read of the page, was refused
with "Debugger unattached", and the controller attached the tab again. These are the commands the service sent
before the next click's events, from `after-1`; `after-2` is identical:

`Runtime.evaluate (attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Runtime.evaluate`

The three clicks after it had their move at 1.2 to 3.1 ms. On origin/main they were 0.76 to 1.02 s.

### A hidden tab whose content is a cross-origin iframe

The page on 127.0.0.1 holds only an iframe from localhost, another site, so Chrome runs it out of process. Its
target auto-attached in every pass: `Target.attachedToTarget`, type `iframe`. The coordinate click lands on the
iframe's button (tab point 160, 100). The first click is the tab's first action after its load, with no DOM,
locator or frame lookup before it. The iframe's page counted each click and told the host page, which was read.

| pass | first click: move / whole | later clicks: move | later clicks: whole | clicks the iframe counted / in order | commands to the frame's session before the first click |
|---|---|---|---|---|---|
| frame-before-1 | 2.5 / 252.3 | 700.5 (971.4) | 707.0 (976.4) | 12 / 12 of 12 | none |
| frame-after-1 | 3.2 / 252.1 | **1.9** (3.1) | 251.1 (252.1) | 12 / 12 of 12 | `DOM.enable`, `Overlay.enable`, each kept on timeout |
| frame-before-2 | 2.7 / 252.1 | 698.3 (968.7) | 702.7 (976.1) | 12 / 12 of 12 | none |
| frame-after-2 | 2.3 / 252.1 | **2.5** (10.7) | 251.4 (252.2) | 12 / 12 of 12 | `DOM.enable`, `Overlay.enable`, each kept on timeout |

- The tab's own Overlay does not reach the iframe. Chrome routes the tab's mouse event into the frame's own widget,
  so before the fix the frame's moves still waited (0.70 s median, up to 0.97 s). They now take about 2 ms because
  the frame is readied as it auto-attaches.
- The first click was fast in every pass: the tab was still drawing at full rate.
- The person's window was unchanged in every pass.
- Beside the question: right after the auto-attach, Chrome reported `Page.frameDetached` with reason `swap` for the
  iframe's frame id, as the frame moved out of process. The controller (the vendor's port) then forgets the frame's
  session, though the target lives on, so by the code a frame read afterwards would attach the target again by its id (`targetForFrameOrAttach`). The enables
  had already been sent by then. That forgetting predates #620.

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
  both states alike, and the same sequence came up in an earlier run under load (3.8 to 5.1), so the enables don't
  change it.
- **Input.** The click's move took 3.1 ms, the whole click 252.1 ms, and the scroll 82.7 ms.
- **The person's window.** Its id and title were the same before and after.

## Not measured here

- **macOS.** The enables are not sent there. It draws such a tab at full rate, and #610 found these two calls change
  nothing in its starved-renderer case (shape C).
- **A stalled frame enable.** The real-host unit test covers it (the tab keeps its debugger); it was not provoked
  live.
- **Closing DevTools on the driven tab.** That clears the flag, and the frame wait returns until cua's next attach
  (`tech-debt-tracker.md`).
- **Branded Chrome,** and Chrome versions other than 158.0.8127.36.
