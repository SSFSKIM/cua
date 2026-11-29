# #623 live proof: a click and typing on a hidden, starved tab, main's limits against #623's

Task 189, rulings 1305 and 1306. The same actions, through cua's browser service, the real host and the real extension,
on a run-owned Chrome for Testing 158.0.8127.88 with a run-owned profile and home, on a private display (Xvfb with
openbox, never `:0`), once with main's tree (132689873) and once with #623's (67123c1b2). Each tree runs its own host
(registered by its own `cua chrome register`) and its own extension, loaded unpacked.

## What ran

`run.sh` is #610's pre-flight `run.sh` (610-preflight, `docs/evidence/2026-11-29-chrome158-background-cdp/`) with its
isolation unchanged, starting `drive.mjs` where that one starts `measure.mjs`. `drive.mjs` is the browser service of the
given tree under a fake node_repl runtime, as `test/browser-service/support/service-on-host.mjs` runs it, and times each
`executeCdp` and `attach` request at the host's socket. Every measured action is a task of its own (the tabs marked
`handoff` and the turn ended between them), so its first command attaches the tab again, as an agent's next task does.

1. The window's own tab claimed and opened on `showing.localhost`; a tab created (inactive, the product's default) and
   opened on `hidden.localhost`; the hidden tab's renderer found as the process whose CPU time grows while its page spins.
2. The stand-in for macOS's background band: one CPU burner per core (`burner.py`, always busy) and the hidden tab's
   renderer allowed to run 50 ms of every 2 s, every thread alike (`starver.py`, SIGSTOP and SIGCONT).
3. A first `cua_click` on the hidden tab's button: its press puts a tab no window shows into Chrome's one frame a second
   on Linux (#610's pre-flight, measured), after which a mouse move waits in the renderer for the next frame.
4. Six `cua_click`s on the hidden tab, three 10-character `pressSequentially`s into its field, then three of each on
   the tab that shows; the starving stopped; each page's own count of clicks and its field's value.

## Result

`python3 -I summarize.py runs/p1-main runs/p1-branch`:

| run | action | succeeded | each took (ms) | how the failures ended | slowest command (ms) |
|---|---|---|---|---|---|
| main | hidden click | 2 of 6 | 3012, 2571, 3009, 602, 3008, 3008 | Timed out after Nms waiting for CDP command Input.dispatchMouseEvent. | 1965 |
| main | hidden pressSequentially 10 | 0 of 3 | 5504, 5505, 5509 | Timed out after Nms waiting for CDP command Runtime.evaluate. | 1947.9 |
| main | showing click | 3 of 3 | 256, 253, 260 | - | 11.5 |
| main | showing pressSequentially 10 | 3 of 3 | 651, 660, 650 | - | 21.7 |
| #623 | hidden click | 6 of 6 | 3737, 3789, 3787, 3800, 3782, 3788 | - | 1987.5 |
| #623 | hidden pressSequentially 10 | 3 of 3 | 18013, 20001, 19988 | - | 1956.8 |
| #623 | showing click | 3 of 3 | 330, 290, 295 | - | 17.1 |
| #623 | showing pressSequentially 10 | 3 of 3 | 607, 637, 576 | - | 23.7 |

- The pages agree: on main the hidden page counted 3 clicks (the first one and the two that succeeded) and its field
  read `abc`; on #623 it counted 7 and read `abcdefghij`. The tab that shows counted 3 and read `abcdefghij` on both.
- Where the time goes, in every hidden click on both trees: the attach waits out the host's 1.5 s for its page guard
  (the sweep runs in the starved page), then the mouse move waits up to 2 s for a frame. On main both come out of the
  click's 3 s, so the move is cut off and the press is never sent; the typing ends at its 5 s a few characters in. On
  #623 the attach is the readying's (20 s) and the move the events' (15 s).
- The tab that shows is untouched: the same commands (9 a click, 32 a typing) on both trees, its slowest command 23.7 ms,
  every action under 0.7 s.

## Where the stand-in differs, and what was tried first

- On macOS the pre-flight measured the hidden tab at 0.12 s a command at the median, single ones in seconds. This
  stand-in is harsher and more regular: a command that needs the renderer waits up to 2 s for its next 50 ms.
- A renderer under SCHED_IDLE beside duty-cycled burners (`chrt --idle`) slowed only the commands that need its main
  thread (the typing's focus checks); the attach, its setup and a click's events went through at once, so main's click
  limit was never reached. On Linux a click's events to a hidden tab are answered without its renderer until the tab is
  in the one-frame-a-second state; then the move waits for a frame.
- Letting the renderer run 50 ms of every 1 s instead of 2 s, a click took 1.8 s on #623, inside main's 3 s too.
- What the service's own heavier first-use commands cost on a starved tab (the 301,595-byte locator engine, the
  attach's page guard) is here only as this stand-in has it, not as macOS's band would.
