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
- the covers: `mac-cover.swift`, #610's, which can now leave a strip.

The gate's definition is `ci-kit-gates.yml`. It ran on branch `626-macos-probe` only, which is never merged.

| run | probe commit | checks held | what failed |
|---|---|---|---|
| [46335722684](https://github.com/SSFSKIM/cua/actions/runs/46335722684) | 91c78e06b | 25 of 30 | harness: the strip never had a window over cua's (see run 3); the cover was filtered out by its layer; restoring cua's minimized window before the close made it Chrome's key window |
| [46338754848](https://github.com/SSFSKIM/cua/actions/runs/46338754848) | 07c10c29b | 28 of 31 | the new check "cua's window opens behind the window in front" (product, below); the strip again (`Target.activateTarget` does not reorder Chrome's windows on the runner) |
| [46344543495](https://github.com/SSFSKIM/cua/actions/runs/46344543495) | f86a0b39b | 30 of 31 | "cua's window opens behind the window in front" (product, below) |

Each run's probe output is `runs/run-<id>.txt`, and its rows are `runs/run-<id>.jsonl.gz` (fixture data, window numbers, bounds and timings only).

## 1. Opening the session's first tab

In all three runs, `createTab` (0.8 to 1.1 s) opened one window of cua's in the normal state, not Chrome's focused window. It held the session's tab alone, as its active tab: the New Tab page was removed.

Right after the window opened, and 1.5 s later, nothing else had changed:
- the frontmost application (Chrome for Testing) and Chrome's focused window (B);
- for every other window on the window server: its number, bounds, whether it is on screen, and its order;
- for each of the person's Chrome windows: bounds, state (C stayed minimized), tabs and active tab;
- `document.hasFocus()` in A and B.

**cua's window opens in front of the person's windows, unfocused** (3 of 3 runs). The window server lists it first, at Chrome's cascade position (0,31 980x630 on the runner's display, 768 points high), over B (44,75 980x630). B stays the key window, and the other windows keep their order behind it. Chrome opens a `focused: false` window ordered front without making it key, and the extension API has no way to open a window behind another or to lower one. So until the person clicks their own window, cua's window covers most of it.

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

In runs 46335722684 and 46338754848, cua's window was in front of the person's window, mostly showing, rather than behind it with a strip:

| run | cua's window | driven: median / max / 250 ms or more | control: median / max / 250 ms or more |
|---|---|---|---|
| 46335722684 | showing | 1.68 ms / 68 ms / 0 of 200 | 128 ms / 12.94 s / 44 (22.0%) |
| 46335722684 | covered | 117 ms / 889 ms / 22 (11.0%) | 119 ms / 522 ms / 23 (11.5%) |
| 46335722684 | minimized | 121 ms / 2.14 s / 30 (15.0%) | 119 ms / 2.11 s / 23 (11.5%) |
| 46338754848 | showing | 1.83 ms / 61 ms / 0 of 200 | 140 ms / 3.35 s / 42 (21.0%) |
| 46338754848 | covered | 118 ms / 3.91 s / 36 (18.0%) | 120 ms / 1.03 s / 34 (17.0%) |
| 46338754848 | minimized | 125 ms / 1.54 s / 25 (12.5%) | 118 ms / 896 ms / 27 (13.5%) |

While part of cua's window shows, the driven tab answers in 1.1 to 1.8 ms at the median, with none of 600 commands at 250 ms or more. Fully covered or minimized, it is starved like the background tab: 109 to 125 ms at the median, 4.5 to 18% at 250 ms or more, up to 3.9 s here. #610 measured up to 10 s with more commands (954 per row).

## 3. Switching the driven tab

There were four switches between the session's two tabs. Each made the tab cua's window's active tab in Chrome's own account. Each left cua's window unfocused, in the same bounds and the same position, and changed nothing in the person's windows, their order or their focus (3 of 3 runs).

## 4. Closing

- The turn's end closed both tabs and cua's window with them. The host's log reads "window … of cua's closes with its last tab", and no New Tab page was added. The person's windows were unchanged, and the claimed tab was released open in B.
- A second session's window also got a tab of the person's, opened there with `chrome.tabs.create` in the extension's worker through the DevTools port, standing in for Cmd-T. When the session's tab closed, that window stayed open holding the person's tab alone (3 of 3 runs).

## Beside the question

- The host's attach-time guard sweep of a created `about:blank` tab is refused ("Cannot access contents of url about:blank"); it then goes ahead after the refusal. This comes from the sweep, not from the window, and was not changed here.
- `Target.activateTarget` from the DevTools port does not bring a Chrome window over another on the hosted runner (run 46338754848). The strip is therefore another application's window.
