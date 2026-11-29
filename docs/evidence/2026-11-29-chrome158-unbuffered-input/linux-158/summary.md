## A hidden tab (a tab the host created), origin/main's service against the fix's

Medians in ms, maxima in brackets. "later clicks" leaves out each tab's first click, which lands while the tab still draws at full rate.

| pass | frames in 2 s, before / after | later clicks: move | later clicks: whole click | clicks reached, in order | wheel scroll: whole / wheel event | drag: whole / moves | DOM events | after the host's detach: move | person's window unchanged |
|---|---|---|---|---|---|---|---|---|---|
| before-1 | 14 / 1 | 755.9 (max 1012.6) | 764.8 (max 1019.7) | 15 / 15 of 15 | 2882.7 / 1002.5 (moved 200) | 4012.1 / 978.0, 987.3, 1017.9, 1015.3 (3 seen) | 0  | 1002.1, 719.7, 1036.6 | yes |
| after-1 | 14 / 2 | 1.9 (max 6.8) | 250.8 (max 252.1) | 15 / 15 of 15 | 1688.3 / 610.7 (moved 200) | 10.2 / 1.6, 1.5, 1.3, 1.5 (3 seen) | 2 {'DOM.documentUpdated': 2} | 3.0, 2.1, 1.7 | yes |
| before-2 | 14 / 1 | 755.5 (max 1020.2) | 761.2 (max 1026.2) | 15 / 15 of 15 | 2865.2 / 1008.6 (moved 200) | 4031.9 / 981.4, 1009.5, 1019.1, 1013.5 (3 seen) | 0  | 15.7, 518.4, 1024.3 | yes |
| after-2 | 14 / 2 | 2.6 (max 3.3) | 251.1 (max 252.5) | 15 / 15 of 15 | 1661.2 / 593.0 (moved 200) | 28.4 / 2.7, 4.7, 7.1, 5.5 (3 seen) | 2 {'DOM.documentUpdated': 2} | 2.0, 2.1, 2.1 | yes |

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
- click: 251.6 ms, move 12.445 ms, page counted 1; scroll: 94.5 ms, scrollTop 200
- person's window before {'id': '4194306', 'title': 'cua620-person - Google Chrome for Testing'}, after {'id': '4194306', 'title': 'cua620-person - Google Chrome for Testing'}
