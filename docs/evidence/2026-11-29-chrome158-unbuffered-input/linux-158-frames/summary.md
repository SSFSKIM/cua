
## A hidden tab whose content is a cross-origin iframe: coordinate clicks into the iframe, the first one the tab's first action

| pass | out of process | first click: move / whole | later clicks: move | later clicks: whole | clicks the iframe counted / in order | person's window unchanged |
|---|---|---|---|---|---|---|
| frame-before-1 | True | 3.194 / 252.6 | 701.6 (max 967.6) | 707.7 (max 972.4) | 12 / 12 of 12 | yes |
| frame-after-1 | True | 4.856 / 252.0 | 1.9 (max 3.0) | 251.1 (max 251.8) | 12 / 12 of 12 | yes |
| frame-before-2 | True | 3.124 / 252.7 | 701.2 (max 970.3) | 707.1 (max 975.2) | 12 / 12 of 12 | yes |
| frame-after-2 | True | 7.799 / 252.9 | 2.1 (max 2.8) | 251.3 (max 252.0) | 12 / 12 of 12 | yes |

Commands the service sent to the frame's session before the first click, and during it:

- frame-before-1: before `(none)`; during the first click `(none)`; during the later clicks, 0 commands
- frame-after-1: before `(none)`; during the first click `DOM.enable@frame (kept on timeout) Overlay.enable@frame (kept on timeout)`; during the later clicks, 0 commands
- frame-before-2: before `(none)`; during the first click `(none)`; during the later clicks, 0 commands
- frame-after-2: before `(none)`; during the first click `DOM.enable@frame (kept on timeout) Overlay.enable@frame (kept on timeout)`; during the later clicks, 0 commands
