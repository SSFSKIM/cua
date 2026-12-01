# #626: a window of cua's own on macOS, through the product (hosted macOS)

What #626 (ruling 1314) asks to be shown live, on GitHub's hosted macOS runner only. The setup:
- Chrome for Testing 158.0.8127.36, #610's pin (`pins/`), on a fresh profile;
- cua's real native host, registered by `cua chrome register`;
- cua's extension 0.4.0 from the checkout, loaded unpacked;
- one CPU burner per core for proof 2.

`probe.mjs` is the browser service's place on the host socket: it sends the service's requests and the service's setup after attach. Everything it reads, it reads apart from the route under test:
- the window server (`mac-windows.swift`: #610's tool plus the frontmost application and the windows not on screen);
- Chrome's own account of its windows and tabs (`chrome.windows.getAll` in the extension's worker, read only, through Chrome's DevTools port);
- `document.hasFocus()` in the person's pages.

The person's windows, and the covers, are arranged by the harness, never by the product:
- the person's windows: A (the launch window), B (opened as a person opens one; Chrome's focused window), C (minimized), and a background tab of theirs in B (`control`, claimed: how a created tab ran before #626);
- the covers: `mac-cover.swift`, #610's, which can now leave a strip;
- another application the person works in: `mac-app.swift`, an ordinary app with one titled window, launched with `open` (`front.mjs`, `hosted-macos.sh front`).

The gates' definitions are `ci-kit-gates.yml`. They ran on branch `626-macos-probe` only, which is never merged.

Runs 1 to 3 ran the code as first built. The review's fix wave changed how the window opens (`windows.create {url}` answers the session's first tab: no placeholder) and how a tab is made active (`tabs.highlight` by window and index). Run 46391323237 ran the whole proof again on that code, and run 46388949499 the front-ordering cases.

| run | probe commit | checks held | what failed |
|---|---|---|---|
| [46335722684](https://github.com/SSFSKIM/cua/actions/runs/46335722684) | 91c78e06b | 25 of 30 | harness: the strip never had a window over cua's (see run 3); the cover was filtered out by its layer; restoring cua's minimized window before the close made it Chrome's key window |
| [46338754848](https://github.com/SSFSKIM/cua/actions/runs/46338754848) | 07c10c29b | 28 of 31 | the new check "cua's window opens behind the window in front" (product, below); the strip again (`Target.activateTarget` does not reorder Chrome's windows on the runner) |
| [46344543495](https://github.com/SSFSKIM/cua/actions/runs/46344543495) | f86a0b39b | 30 of 31 | "cua's window opens behind the window in front" (product, below) |
| [46391323237](https://github.com/SSFSKIM/cua/actions/runs/46391323237) (the fix wave's code) | af15337ab | 30 of 31 | "cua's window opens behind the window in front" (product, below) |
| [46388949499](https://github.com/SSFSKIM/cua/actions/runs/46388949499) (front-ordering, the fix wave's code) | af15337ab | both cases ran (it records; it judges nothing) | the job's second half, the whole proof again, could not register the host a second time in one job; it ran as 46391323237 |

Each run's probe output is `runs/run-<id>.txt`, and its rows are `runs/run-<id>.jsonl.gz` (fixture data, window numbers, bounds and timings only).

## 1. Opening the session's first tab

In all four runs, `createTab` (0.3 to 1.1 s) opened one window of cua's in the normal state, not Chrome's focused window. It held the session's tab alone, as its active tab. In runs 1 to 3 a New Tab page was removed; on the fix wave's code (46391323237) the window opens on the session's tab itself.

Right after the window opened, and 1.5 s later, nothing else had changed:
- the frontmost application (Chrome for Testing) and Chrome's focused window (B);
- for every other window on the window server: its number, bounds, whether it is on screen, and its order;
- for each of the person's Chrome windows: bounds, state (C stayed minimized), tabs and active tab;
- `document.hasFocus()` in A and B.

**cua's window opens in front of the person's windows, unfocused** (4 of 4 runs). The window server lists it first, at Chrome's cascade position (0,31 980x630 on the runner's display, 768 points high), over B (44,75 980x630). B stays the key window, and the other windows keep their order behind it. Chrome opens a `focused: false` window ordered front without making it key, and the extension API has no way to open a window behind another or to lower one. So until the person clicks their own window, cua's window covers most of it.

That is the window server's list. Screenshots taken in a later run (46410016977) never showed cua's window over the front one, and on a real Mac the window opened behind the person's (Real-Mac look, below). So which of the two a person sees is not settled by these runs.

Runs 1 to 4 had Chrome as the frontmost application, the person's Chrome window key, and no other application's window on screen.

### Where it lands while another application is in front (run 46388949499, the fix wave's code)

| case | before | 1.5 s after the session's first tab |
|---|---|---|
| another app frontmost, the person working in its window (`cua626fixture`, key and main, the active app) | frontmost: the fixture app; on screen, front to back: the fixture's window (100,88 760x512), Chrome B (44,75 980x630), Chrome A (22,53 980x630) | frontmost: the fixture app, its window still key and main, the app still active; **on screen: cua's window (0,31 980x630) first, then the fixture's window, B, A** |
| Chrome the active app, every window of the person's minimized | frontmost: Chrome; no window on screen | frontmost: Chrome; cua's window (0,31 980x630) the only one on screen, not Chrome's focused window |

Right after `createTab` answered (0.39 s and 0.26 s), the order was already the one 1.5 s later. So with another application in front, cua's window opens over that application's window: here its bounds contain the fixture's window entirely. It takes neither the focus nor the active application from it, and the person's typing still goes to their app. The fixture app's own report (`key … main … active …`) shows no change after cua's window opened. Its last line in the second case was written before it was quit.

## 2. The benefit, under one burner per core (3 cores)

40 rounds per arrangement. Each round sends, to the driven tab and to the control tab in turn:
- `Runtime.evaluate`;
- `DOM.getDocument`, `DOM.querySelector` and `DOM.getAttributes`;
- `Input.dispatchMouseEvent` (mouseMoved).

The idle gaps cycle 0, 50 and 250 ms. The driven tab is the second of the session's two tabs, made active by `tabs.activate`. Each arrangement was read back from the window server before and after its rounds.

Run 46344543495. The strip is another application's window over everything left of x = 900, so 60 points of cua's window show:

| cua's window | tab | commands | median | p90 | max | 250 ms or more | 1 s or more |
|---|---|---|---|---|---|---|---|
| a strip showing | driven | 200 | 1.08 ms | 37 ms | 41 ms | 0 | 0 |
| a strip showing | control | 200 | 110 ms | 301 ms | 11.95 s | 20 (10.0%) | 2 |
| fully covered by another app | driven | 200 | 109 ms | 231 ms | 628 ms | 14 (7.0%) | 0 |
| fully covered by another app | control | 200 | 114 ms | 250 ms | 1.26 s | 20 (10.0%) | 2 |
| minimized | driven | 200 | 109 ms | 224 ms | 471 ms | 9 (4.5%) | 0 |
| minimized | control | 200 | 111 ms | 231 ms | 636 ms | 13 (6.5%) | 0 |

Run 46391323237, the fix wave's code, the same arrangements:

| cua's window | tab | commands | median | p90 | max | 250 ms or more | 1 s or more |
|---|---|---|---|---|---|---|---|
| a strip showing | driven | 200 | 1.75 ms | 33 ms | 49 ms | 0 | 0 |
| a strip showing | control | 200 | 125 ms | 337 ms | 2.27 s | 32 (16.0%) | 3 |
| fully covered by another app | driven | 200 | 124 ms | 310 ms | 603 ms | 23 (11.5%) | 0 |
| fully covered by another app | control | 200 | 124 ms | 303 ms | 743 ms | 22 (11.0%) | 0 |
| minimized | driven | 200 | 118 ms | 308 ms | 856 ms | 26 (13.0%) | 0 |
| minimized | control | 200 | 119 ms | 298 ms | 684 ms | 24 (12.0%) | 0 |

In runs 46335722684 and 46338754848, cua's window was in front of the person's window, mostly showing, rather than behind it with a strip:

| run | cua's window | driven: median / max / 250 ms or more | control: median / max / 250 ms or more |
|---|---|---|---|
| 46335722684 | showing | 1.68 ms / 68 ms / 0 of 200 | 128 ms / 12.94 s / 44 (22.0%) |
| 46335722684 | covered | 117 ms / 889 ms / 22 (11.0%) | 119 ms / 522 ms / 23 (11.5%) |
| 46335722684 | minimized | 121 ms / 2.14 s / 30 (15.0%) | 119 ms / 2.11 s / 23 (11.5%) |
| 46338754848 | showing | 1.83 ms / 61 ms / 0 of 200 | 140 ms / 3.35 s / 42 (21.0%) |
| 46338754848 | covered | 118 ms / 3.91 s / 36 (18.0%) | 120 ms / 1.03 s / 34 (17.0%) |
| 46338754848 | minimized | 125 ms / 1.54 s / 25 (12.5%) | 118 ms / 896 ms / 27 (13.5%) |

While part of cua's window shows, the driven tab answers in 1.1 to 1.8 ms at the median, with none of 800 commands at 250 ms or more. Fully covered or minimized, it is starved like the background tab: 109 to 125 ms at the median, 4.5 to 18% at 250 ms or more, up to 3.9 s here. #610 measured up to 10 s with more commands (954 per row).

## 3. Switching the driven tab

There were four switches between the session's two tabs. Each made the tab cua's window's active tab in Chrome's own account. Each left cua's window unfocused, in the same bounds and the same position, and changed nothing in the person's windows, their order or their focus. That held in 4 of 4 runs: with `tabs.update {active}` in runs 1 to 3, and with the fix wave's `tabs.highlight` by window and index in 46391323237.

## 4. Closing

- The turn's end closed both tabs and cua's window with them. The host's log reads "window … of cua's closes with its last tab", and no New Tab page was added. The person's windows were unchanged, and the claimed tab was released open in B.
- A second session's window also got a tab of the person's, opened there with `chrome.tabs.create` in the extension's worker through the DevTools port, standing in for Cmd-T. When the session's tab closed, that window stayed open holding the person's tab alone (4 of 4 runs).

## Real-Mac look (2026-11-30)

The hosted runs above left one question open: whether a person sees cua's window come up over their work. On the runner the window server's list put cua's new window first, but in a later run on the probe branch (46410016977, evidence on `626-macos-probe`), the screenshots never showed it over the front window, though the list put it first at 7 of 9 moments. So the owner ran a look on their own MacBook (ruling 1349, 12:37 to 12:39 UTC).

The kit is commit 28ddbd73d on branch `626-look-kit`, in `docs/evidence/2026-11-30-real-mac-look-626/` there, and is not merged.
- `look.sh` starts Chrome for Testing 158.0.8127.88 in the background with no window, on a profile of its own, with the kit's extension loaded (`open -g -n … --no-startup-window`). It activates nothing.
- The extension opens a stand-in for the person's window at +5 s and cua's window at +15 s. Both are opened with `chrome.windows.create {focused: false, url}` and no bounds, as #626 opens its window.
- At four moments (before, stand-in +1 s, cua +1 s, cua +5 s) the kit recorded:
  - the frontmost application;
  - the window list, front to back;
  - each page's last `document.visibilityState`;
  - a screenshot.

The owner's own Chrome and profiles were not touched.

**The result:**
- **Focus:** the person's Google Chrome was the frontmost application throughout, at 0,33 1512x898, and nothing took the focus from it.
- **Where both windows opened:** the stand-in and cua's window opened at the very back, at positions 11 and 12. That put them behind all 11 of the person's on-screen windows, and they stayed there at +1 s and +5 s.
- **Size and position:** 22,55 and 44,77, 1200x855 each. That is Chrome's cascade when no bounds are given.
- **Screen and list agree:** the screenshots show the person's Chrome unchanged and no Chrome for Testing window, only its Dock icon. The screenshots stay on the owner's Mac and are not in this repository.
- **Visibility:** Chrome reported `visible` for both pages the whole time, though both windows were fully covered. A window born at the back is not marked occluded.

The record at cua +5 s, with the person's other windows summarized (redacted by the coordinator):

```
  0. Google Chrome (person, frontmost) | layer 0 | 0,33 1512x898
  1-10. person app windows | layer 0
  11. Chrome for Testing | VS=visible person | 22,55 1200x855
  12. Chrome for Testing | VS=visible cua | 44,77 1200x855
```

**What this does not cover:**
- **The window's source app.** The windows here came from a background application, Chrome for Testing, other than the front one. In #626, cua's window comes from the person's own Chrome, which may itself be the front application, as it was here. That case is unmeasured, and there the window may come up in front.
- **Speed.** It was not measured on the real Mac. Chrome counted the covered windows as visible, but whether the tab then runs at full speed there is unknown.
- **cua itself.** Neither cua's host nor its extension ran; the kit's extension opened the windows the same way #626's does.

## Beside the question

- The host's attach-time guard sweep of a created `about:blank` tab is refused ("Cannot access contents of url about:blank"); it then goes ahead after the refusal. This comes from the sweep, not from the window, and was not changed here.
- `Target.activateTarget` from the DevTools port does not bring a Chrome window over another on the hosted runner (run 46338754848). The strip is therefore another application's window.
