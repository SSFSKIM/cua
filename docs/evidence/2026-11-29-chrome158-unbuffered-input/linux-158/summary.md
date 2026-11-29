## A hidden tab (a tab the host created), origin/main's service against the fix's

Medians in ms, maxima in brackets. "later clicks" leaves out each tab's first click, which lands while the tab still draws at full rate.

| pass | frames in 2 s, before / after | later clicks: move | later clicks: whole click | clicks reached, in order | wheel scroll: whole / wheel event | drag: whole / moves | DOM events | after the host's detach: move | person's window unchanged |
|---|---|---|---|---|---|---|---|---|---|
| before-1 | 14 / 1 | 754.6 (max 1015.8) | 762.4 (max 1022.1) | 15 / 15 of 15 | 2882.5 / 1008.6 (moved 200) | 4006.8 / 953.9, 1015.3, 1016.1, 1015.3 (3 seen) | 0  | 1006.7, 757.7, 1016.4 | yes |
| after-1 | 14 / 1 | 1.8 (max 2.8) | 251.6 (max 252.3) | 15 / 15 of 15 | 1631.2 / 601.9 (moved 200) | 8.2 / 1.3, 1.2, 1.2, 1.0 (3 seen) | 2 {'DOM.documentUpdated': 2} | 1.2, 2.6, 2.2 | yes |
| before-2 | 14 / 1 | 755.0 (max 1008.1) | 759.8 (max 1012.4) | 15 / 15 of 15 | 3048.2 / 1005.7 (moved 200) | 4061.4 / 1008.9, 1011.3, 1017.4, 1015.5 (3 seen) | 0  | 1012.4, 757.5, 1019.7 | yes |
| after-2 | 14 / 2 | 2.0 (max 3.1) | 251.4 (max 252.0) | 15 / 15 of 15 | 1680.6 / 601.6 (moved 200) | 13.0 / 2.0, 1.9, 1.9, 1.5 (3 seen) | 2 {'DOM.documentUpdated': 2} | 1.8, 1.8, 3.1 | yes |

The tab's readying at its first attach, and after the host's detach (the commands the service sent before the next click's events):

- before-1: attach `(attach) Emulation.setFocusEmulationEnabled Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Page.navigate`; reattach `Runtime.evaluate (attach) Emulation.setFocusEmulationEnabled Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Runtime.evaluate` (host: Timed out after 300ms waiting for CDP command Runtime.evaluate.)
- after-1: attach `(attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Page.navigate`; reattach `Runtime.evaluate (attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Runtime.evaluate` (host: Timed out after 300ms waiting for CDP command Runtime.evaluate.)
- before-2: attach `(attach) Emulation.setFocusEmulationEnabled Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Page.navigate`; reattach `Runtime.evaluate (attach) Emulation.setFocusEmulationEnabled Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Runtime.evaluate` (host: Timed out after 300ms waiting for CDP command Runtime.evaluate.)
- after-2: attach `(attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Page.navigate`; reattach `Runtime.evaluate (attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach Runtime.evaluate` (host: Timed out after 300ms waiting for CDP command Runtime.evaluate.)

## The person's own tab, showing (show-after)

- attach: `(attach) Emulation.setFocusEmulationEnabled DOM.enable Overlay.enable Page.enable Runtime.enable Fetch.enable Target.setAutoAttach`
- frames in 2 s, enables on: 121, 119, 30 (visible, focus True)
- frames in 2 s, enables off: 120, 59, 30 (visible, focus True)
- screenshot attached, enables on against untouched: 114278 pixels differ in the whole window, box {'left': 4, 'top': 143, 'right': 1275, 'bottom': 599} (the debugging bar moves the page)
- screenshot Overlay and DOM disabled against enables on: 0 pixels differ in the viewport
- screenshot DOM and Overlay enabled again against enables off: 0 pixels differ in the viewport
- screenshot clicked against enables on again: 15990 pixels differ in the viewport, box {'left': 44, 'top': 40, 'right': 243, 'bottom': 119}; expected: the button, left 40..240, top 40..120 (its label and its pressed and focused look)
- screenshot scrolled against clicked: 18095 pixels differ in the viewport, box {'left': 44, 'top': 40, 'right': 601, 'bottom': 234}; expected: the scroll box, left 300..602, top 40..242, and the button the pointer left (its hover look)
- click: 252.1 ms, move 3.135 ms, page counted 1; scroll: 82.7 ms, scrollTop 200
- person's window before {'id': '4194306', 'title': 'cua620-person - Google Chrome for Testing'}, after {'id': '4194306', 'title': 'cua620-person - Google Chrome for Testing'}

## A hidden tab whose content is a cross-origin iframe: coordinate clicks into the iframe, the first one the tab's first action

| pass | out of process | first click: move / whole | later clicks: move | later clicks: whole | clicks the iframe counted / in order | person's window unchanged |
|---|---|---|---|---|---|---|
| frame-before-1 | True | 2.507 / 252.3 | 700.5 (max 971.4) | 707.0 (max 976.4) | 12 / 12 of 12 | yes |
| frame-after-1 | True | 3.212 / 252.1 | 1.9 (max 3.1) | 251.1 (max 252.1) | 12 / 12 of 12 | yes |
| frame-before-2 | True | 2.69 / 252.1 | 698.3 (max 968.7) | 702.7 (max 976.1) | 12 / 12 of 12 | yes |
| frame-after-2 | True | 2.273 / 252.1 | 2.5 (max 10.7) | 251.4 (max 252.2) | 12 / 12 of 12 | yes |

Commands the service sent to the frame's session before the first click:

- frame-before-1: `(none)`
- frame-after-1: `DOM.enable@frame (kept on timeout) Overlay.enable@frame (kept on timeout)`
- frame-before-2: `(none)`
- frame-after-2: `DOM.enable@frame (kept on timeout) Overlay.enable@frame (kept on timeout)`
