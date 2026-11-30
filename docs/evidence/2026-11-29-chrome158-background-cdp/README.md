# CDP commands to tabs the person is not looking at: Chrome for Testing 157 and 158 (#610), 2026-11-29

#606 saw single CDP commands to the parity harness's inactive tab stall for 3 to 6 s on GitHub's macOS image 20261123,
whose Chrome for Testing is 158.0.8127.36, and #608 pinned the gate to 157.0.8103.78. #610 asks whether that happens to
cua's browser service in the product. This directory is the measurement: a harness that drives cua's extension the way
the browser service does, its runs on the Linux VM (ruling 1296: Linux first) and on GitHub's hosted macOS runner, and
their tables. What follows from them is in
[the pre-flight](../../doperpowers/specs/2026-11-29-chrome158-background-cdp.md).

A latency cell below reads **median / maximum in ms [how many of n took 250 ms or more]**. "No frame" pools the
commands that need no frame from the tab: `Runtime.evaluate`, `DOM.getDocument`, `DOM.querySelector`,
`DOM.getAttributes`, and `Input.dispatchMouseEvent` pressed and released. `mouseMoved` is the click's first event,
which waits for the tab's next frame.

## In short

- **Idle machine:** nothing stalls, on Linux or macOS, on 157.0.8103.78, 158.0.8127.36 or 158.0.8127.88.
- **macOS with the CPU busy:** the tab the host creates for an agent has its renderer in the background band. A
  command to it takes about 0.12 s where the tab in front takes 1 to 2 ms, one in six takes 0.25 s or more, and single
  commands take seconds, up to more than 30 s when the machine is loaded harder. That is so on 157 and on 158.
- **What 158 changed:** on 157 a tab created just now is fast for its first seconds (0 of 1440 commands at 250 ms
  or more); on 158 it is starved from its first command (292 of 1272), the two builds in turn on the same runners.
  That grace is Chromium's loading voter, which is on only through the field-trial testing config a Chrome for
  Testing applies ("Ruling 1314", at the end).
- **With Chromium's own defaults it is worse:** started with `--disable-field-trial-config`, the process that hosts
  the extension's service worker is in the background band too, and every command is slow, 0.22 s at the median to
  the tab in front ("Ruling 1314"). Which state a person's Chrome is in is a field trial's decision.
- **What lifts a background tab without a window or a launch flag:** a priority vote. A hidden, debugged tab that
  holds one runs at 1 to 2 ms beside neighbours at 0.12 s; and Chrome's own policy `ForceForegroundPriorityForUrls`,
  set by the user's `defaults write`, does that for a listed site ("Ruling 1314").
- **What helps on macOS:** the tab being the active tab of a window that shows, its own included (0 of 2028 at 250 ms
  or more), or `--disable-renderer-backgrounding`. No per-tab CDP setting tried helps. Once that window is fully
  covered or minimized it is starved like an inactive tab (the follow-up at the end). Tab capture, the one
  candidate that might have survived that, cannot be started by the product: Chrome wants the person's click on
  cua's toolbar button for each page ("Tab capture", at the end).
- **Linux:** no command stalls for seconds at any load tried. A tab the host created draws one frame a second once
  the page has changed, so what waits for a frame (a click's `mouseMoved`, a wheel) takes up to 1 s, on both builds.

## The route

The product's route is browser service (`src/browser-service`) → the host's backend socket (`src/chrome/host.mjs`) →
native messaging → `extension/background.js` → `chrome.debugger`. #606's "scratch tab" was already on it: a parity
case opens with `cua.createBrowserTab` or `browser.tabs.new()` (`scripts/repl-parity/browser-api.mjs:12-13`), which
reaches the host's `createTab` (`src/chrome/host.mjs:457-460`), and the extension creates every such tab inactive
(`extension/background.js:270-273`, `active: false`). The hosted gate differs from the product in the browser it
launches (Chrome for Testing with `--load-extension`, `scripts/repl-parity/hosted/hosted.sh:176-177`), not in the route.

`measure.mjs` is a client of the host's socket, in the browser service's place. It sends the service's own requests
(`createTab`, `claimUserTab`, `attach`, `executeCdp`, `turnEnded`) and, after `attach`, what the service sends
(`src/browser-service/cdp.mjs:596-610`, held by `test/browser-service/cdp.test.mjs:92`):
`Emulation.setFocusEmulationEnabled`, `Page.enable`, `Target.setAutoAttach`. That is setup `product`; setup `bare`
sends nothing after `attach`. Its click is the service's (`src/browser-service/input.mjs:183-200`): `mouseMoved`,
`mousePressed`, `mouseReleased`, each awaited. Its screenshot is the service's (`src/browser-service/screenshot.mjs`):
the first fresh frame of a screencast, waited for 2 s, else `Page.captureScreenshot` with 5 s.

Tab states (cells), held at once so that the rounds interleave them:

| cell | the tab | its window |
|---|---|---|
| `active` | the window's own tab, claimed (`claimUserTab`) | focused |
| `inactive` | created by the host (`createTab`): **the product's default tab** | focused |
| `win2` | the window's own tab, claimed | unfocused, fully covered by the first |
| `win2-inactive` | created by the host | the same |
| `minimized` | the window's own tab, claimed | minimized |
| `minimized-inactive` | created by the host | the same |

On macOS, with no window manager to arrange windows with, the first two only (`--windows none`).

### Where it differs from the product

- **The client.** `measure.mjs` stands for the browser service and everything above it (the REPL host, MCP). It sends
  one command at a time and gives each 30 s, keeping the debugger on timeout, so that a stall is measured; the service
  gives a command 10 s by default and the host then detaches the tab (`src/chrome/host.mjs:70`, `:556-565`).
- **The browser.** Chrome for Testing, not a person's Chrome; the extension loaded unpacked; a fresh profile per run.
- **The page.** A static fixture on loopback, one site per tab (`<cell>.localhost`), so no two cells share a renderer.
- **Linux only:** Xvfb 21.1.12 (1600×1000) with openbox 3.6.1, software compositing; no session bus and
  `--password-store=basic`, so the run's Chrome asks no keyring; windows arranged with xdotool, the second and third
  opened by a second launch of the run's own Chrome. Every process of the run sits at nice 5, the calling shell's, with
  `RLIMIT_NICE` 0, so Chrome cannot lower a renderer (`base/process/process_linux.cc:149` at 158.0.8127.36); two runs
  raise the limit.
- **macOS only:** `cua chrome register` under the runner's real HOME, as `hosted.sh` does; no `cua install`; one
  Chrome build per runner (see "The second build on a runner").

Nothing of the person's was touched: the Linux runs used a scratch HOME under `/tmp`, their own Chrome, profile and
private display under the host lock, and signalled only their own Xvfb, openbox, burners and Chrome process group.

## Linux (dc-linux171-1e68: Ubuntu 24.04.4, kernel 6.8.0-138, x86-64, 8 cores)

Chrome for Testing linux64 157.0.8103.78, 158.0.8127.36 and 158.0.8127.88, each checked against the storage
bucket's published size and MD5 before it was unzipped (`downloads/`, `fetch-cft.sh`). `linux-batch.sh` ran at
972b6b136 (ten runs, `linux/`), `linux-followup.sh` with the later `measure.mjs` (four runs). 60 rounds per cell in a
main run, so 60 samples per command and cell and 420 pooled.

### 157 and 158, the service's setup, idle machine

| cell | 157: no frame | 157: mouseMoved | 158: no frame | 158: mouseMoved |
|---|---|---|---|---|
| active | 1.9 / 4.1 [0 of 420] | 2.2 / 3.4 [0 of 60] | 1.8 / 5.3 [0 of 420] | 1.9 / 3.3 [0 of 60] |
| inactive | 1.7 / 4.8 [0 of 420] | 1.9 / 990 [2 of 60] | 1.6 / 3.4 [0 of 420] | 1.8 / 1002 [2 of 60] |
| win2 | 2.1 / 11.4 [0 of 420] | 2.0 / 3.6 [0 of 60] | 2.0 / 9.0 [0 of 420] | 1.8 / 3.1 [0 of 60] |
| win2-inactive | 1.9 / 5.3 [0 of 420] | 913 / 942 [59 of 60] | 1.9 / 3.4 [0 of 420] | 916 / 939 [59 of 60] |
| minimized | 2.2 / 18.3 [0 of 420] | 1.9 / 3.3 [0 of 60] | 2.2 / 15.7 [0 of 420] | 1.9 / 4.7 [0 of 60] |
| minimized-inactive | 1.8 / 4.6 [0 of 420] | 957 / 982 [59 of 60] | 1.8 / 4.4 [0 of 420] | 962 / 979 [59 of 60] |

158.0.8127.88 reads the same (`linux/158new-product.summary.md`: no frame at most 14.1 ms; `mouseMoved` 1, 59 and 59
of 60 in the three created tabs). The five-minute dwell after the rounds (each tab left alone 1 to 20 s, then one
`Runtime.evaluate` and one `mouseMoved`): `Runtime.evaluate` at most 4.3 ms in every cell on both builds;
`mouseMoved` at most 1013 ms, and only in the created tabs (157: 6, 3 and 4 of 39; 158: 3, 2 and 1 of 40).

**No command stalled for seconds, and 158 is 157.** What is slow on both is `mouseMoved` in a tab the host created:
up to one second, because such a tab draws one frame a second (next section). It never passed 1.02 s. The wait is
what is left of the second since the tab's last frame, which is why the three created tabs differ: a round comes
back to `inactive` about two seconds after its last frame (2 of 60 slow) and to the other two about one second after
theirs (59 of 60). Sent straight after a click, as an agent's next click is, it is slow every time (the remedies'
"none" row below: 10 of 10 at 1.01 s).

### What each page says of itself

Each probe runs 2 s in the page: `document.visibilityState`, animation frames (120 at 60 Hz), 50 ms timer ticks (40
unthrottled). Both builds alike (`linux/157-product.summary.md`, `linux/158-product.summary.md`, "States"):

- With the service's setup every tab reads `visible` with all 40 ticks, and for its first 25 s, with nothing sent to
  it, draws 118 to 121 frames in 2 s, the created tabs included.
- The hunt (one command, then a probe) finds the command that changes that: after `Runtime.evaluate`,
  `DOM.getDocument` and `mouseMoved` the created tab still draws 118 to 121 frames; after the first `mousePressed` it
  draws 2, a second apart (`[4, 1022]` ms), and still does 10 s later and at the end of the five-minute dwell.
- The windows' own tabs keep 120 frames, covered and minimized too.
- One reading is unexplained: at the 30 s probe every tab of both builds, the active one included, drew 58 or 59
  frames.

The one frame a second is Chromium's throttle of a frame sink that has submitted more than 3 frames nobody drew
(`components/viz/service/frame_sinks/compositor_frame_sink_support.cc:1525-1526, 1546-1549, 1619`,
`compositor_frame_sink_support.h:86` at 158.0.8127.36); a mouse move, a wheel and a touch move wait in the renderer
for the next frame, 5 s at most (`third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc:42,
890-907`, the same file at both tags). The source reading is the research agent's, with these lines re-read here.

### Without the service's focus emulation (`bare`)

| cell | 157: no frame | 157: mouseMoved | 158: no frame | 158: mouseMoved |
|---|---|---|---|---|
| active | 1.9 / 6.2 [0 of 399] | 1.9 / 3.1 [0 of 57] | 1.8 / 4.9 [0 of 399] | 2.0 / 3.8 [0 of 57] |
| inactive | 1.7 / 3.8 [0 of 399] | 5003 / 5006 [57 of 57] | 1.8 / 4.5 [0 of 399] | 5002 / 5005 [57 of 57] |
| win2 | 2.2 / 13.4 [0 of 399] | 5003 / 5004 [57 of 57] | 2.0 / 14.7 [0 of 399] | 5002 / 5004 [57 of 57] |
| win2-inactive | 1.9 / 4.1 [0 of 396] | 5003 / 5006 [56 of 56] | 1.8 / 4.0 [0 of 396] | 5002 / 5004 [56 of 56] |
| minimized | 2.2 / 21.5 [0 of 392] | 5003 / 5004 [56 of 56] | 2.0 / 17.1 [0 of 392] | 5003 / 5004 [56 of 56] |
| minimized-inactive | 1.9 / 5.5 [0 of 392] | 5003 / 5004 [56 of 56] | 1.8 / 4.3 [0 of 392] | 5002 / 5005 [56 of 56] |

Both runs were cut at their 25 minutes in round 57, because five cells took 5 s a round. Without focus emulation the
five tabs nobody looks at read `hidden`, draw no frame, and their timers run once a second (3 ticks in 2.3 to 3.0 s).
`mouseMoved` then answers after exactly the 5 s fallback, every time. A click in a created tab never reaches the page
(0 of 56 or 57 in each of the three, both builds); in the covered and the minimized window's own tab it does, because
the press raises the window.

**Visibility and occlusion on Xvfb with openbox behave as on a desktop for these states:** the inactive tab, the
minimized window's tab and the fully covered window's tab are all hidden. That the covered window's tab is hidden
means Chrome saw the occlusion here; the research agent read the native occlusion tracker as Windows-only, so which
code does it on X11 is unverified.

### Load, launch flags, priority

| cell | 157, 16 burners: no frame | mouseMoved | 158, 16 burners: no frame | mouseMoved |
|---|---|---|---|---|
| active | 6.8 / 28.0 [0 of 420] | 7.6 / 20.5 [0 of 60] | 7.2 / 25.6 [0 of 420] | 7.4 / 24.1 [0 of 60] |
| inactive | 4.6 / 32.6 [0 of 420] | 7.4 / 27.3 [0 of 60] | 5.9 / 30.1 [0 of 420] | 7.1 / 1012 [2 of 60] |
| win2 | 7.2 / 30.2 [0 of 420] | 5.8 / 22.3 [0 of 60] | 7.6 / 34.1 [0 of 420] | 6.2 / 22.4 [0 of 60] |
| win2-inactive | 5.9 / 27.1 [0 of 420] | 878 / 928 [59 of 60] | 6.6 / 39.8 [0 of 420] | 866 / 920 [58 of 60] |
| minimized | 7.8 / 54.2 [0 of 420] | 7.1 / 24.3 [0 of 60] | 9.3 / 39.0 [0 of 420] | 5.8 / 23.1 [0 of 60] |
| minimized-inactive | 7.1 / 26.9 [0 of 420] | 900 / 944 [59 of 60] | 7.3 / 25.7 [0 of 420] | 902 / 945 [59 of 60] |

- **Two burners per core:** a few milliseconds more, nothing over 55 ms but the same `mouseMoved`.
- **#606's anti-throttling launch flags on 158** (`linux/158-product-flags.summary.md`): no change. The created tabs
  still drop to one frame a second after the first press, and `mouseMoved` takes 250 ms or more in 3, 59 and 59 of 60.
- **Chrome allowed to lower a renderer** (`RLIMIT_NICE` raised, two burners per core): it does, to nice 5 (7
  renderers, where the default run has all of them at the shell's value), and nothing changes: no frame at most
  45.9 ms on 157 and 27.9 ms on 158. Linux's nice 5 is a mild share, not macOS's background band.

### A tab's first seconds (churn) and the wheel (`linux-followup.sh`)

30 tabs each created, attached, navigated, sent the rounds' commands three times at once, and closed with their turn:

| command | 157 | 158 | 157, 16 burners |
|---|---|---|---|
| no frame (worst of the seven) | 1.8 / 10.9 [0 of 90] | 1.9 / 10.4 [0 of 90] | 9.8 / 27.2 [0 of 90] |
| mouseMoved | 7.9 / 1000 [6 of 90] | 6.9 / 1005 [6 of 90] | 27.1 / 1018 [45 of 90] |

Opening one takes 19 ms to create, 10 to attach, 8 to navigate, 14 to load and 10 to close at the median, on both.
A mouse wheel, the service's scroll, waits for a frame as a mouse move does: 16.9 ms at the median in every cell, and
1017 ms once in 50 in each created tab; the screenshot before it in each frame round resets the throttle (below).

### Remedies tried on a created tab (each applied, four clicks, then 10 samples)

| remedy | frames in 2 s | mouseMoved after a click, 157 / 158 | two animation frames, 157 / 158 | cost to the person's browser |
|---|---|---|---|---|
| none | 2 | 1009 / 1011, 10 of 10 slow | 2033 / 2033, 10 of 10 | |
| `Page.setWebLifecycleState {state: "active"}` | 2 | 1009 / 1011, 10 of 10 | 2033 / 2033, 10 of 10 | none; no effect |
| focus emulation off and on again | 2 | 1011 / 1011, 10 of 10 | 2033 / 2033, 10 of 10 | none; no effect |
| `DOM.enable` + `Overlay.enable` | 2 | **1.4 / 1.1**, 0 of 10 | 2026 / 2026, 10 of 10 | none seen; input stops waiting for frames, frames stay rare |
| a 16×16 screencast kept running | 121 | **11.9 / 9.5**, 0 of 10 | **33.4 / 33.4**, 0 of 10 | the tab draws every frame while it is driven |
| the service's screenshot after each click | 2 | 10.0 / 8.3, 1 of 10 slow | 33.3 / 33.5, 1 of 10 | none; resets the count, which then runs up again |
| `Page.bringToFront` | 121 | 8.1 / 5.3, 0 of 10 | 33.6 / 33.7, 0 of 10 | **the agent's tab replaces the tab the person had in front** |
| the click's three events sent without awaiting each | (any) | whole click **2.0 to 3.2**, 0 of 10, under every remedy | | none |

The click sent as one burst lands every time (the page's click counter rose by 24 per remedy: 4 + 10 + 10). Cells are
medians in ms; `linux/157-product.summary.md` and `linux/158-product.summary.md`, "Fixes", hold the maxima.

### What a click does to the windows

Recorded after every command of the first two rounds and after every cell's turn (both builds, every run):

- `mousePressed` in the **own tab of the unfocused, covered window** made that window the active one: 60 of 60 rounds.
- `mousePressed` in the **own tab of the minimized window** restored it and made it active: 60 of 60 rounds.
- A press in a tab the host created never changed a window (0 of 180).

So a click in a claimed tab that is in front of a window the person is not using takes the person's focus, on Linux.
That is a finding beside #610's question; macOS was not measured for it.

## Hosted macOS (macOS 26.7.2, arm64, 3 cores, image macos26 20261123.0526.1)

`hosted-macos.sh`, as dispatch-only gates on a local branch `610-macos-probe` that was never merged
(`ci-kit-gates.yml` holds the gates; the builds are pinned by SHA-256 in `pins/`). Every pass has a fresh profile.
Four runs:

| run | commit | what it ran | where |
|---|---|---|---|
| 46235405800 | 58b89b76f | both builds on each runner | `macos/run-46235405800/`; it taught the harness two things (last section) |
| 46240028745 | 281732b42 | one build per runner: idle, the controls, then load | `macos/run-46240028745/` |
| 46242949467 | af08a4be4 | one build per runner, burners from the job's third minute | `macos/run-46242949467/` |
| 46276440406 | f03b5746b | **157.0.8103.78 and 158.0.8127.36 in turn on each of three runners**, one burner per core | `macos/run-46276440406-ab1/`, `-ab2/`, `-ab3/` |

### Idle runner, the service's setup (run 46240028745)

| cell | 157: no frame | 157: mouseMoved | 158.0.8127.36: no frame | mouseMoved | 158.0.8127.88: no frame | mouseMoved |
|---|---|---|---|---|---|---|
| active, first pass | 2.3 / 51.8 [0 of 420] | 2.7 / 39.8 [0 of 60] | 1.9 / 45.0 [0 of 420] | 2.3 / 25.3 [0 of 60] | 2.3 / 44.8 [0 of 420] | 2.7 / 32.1 [0 of 60] |
| inactive, first pass | 2.1 / 111 [0 of 420] | 2.3 / 57.3 [0 of 60] | 1.6 / 98.1 [0 of 420] | 2.4 / 69.4 [0 of 60] | 2.5 / 164 [0 of 420] | 3.0 / 38.2 [0 of 60] |
| active, later pass | 2.0 / 7.8 [0 of 280] | 2.5 / 20.2 [0 of 40] | 2.1 / 23.2 [0 of 280] | 2.6 / 27.5 [0 of 40] | 2.0 / 24.3 [0 of 280] | 2.4 / 19.0 [0 of 40] |
| inactive, later pass | 0.9 / 5.0 [0 of 280] | 1.0 / 23.0 [0 of 40] | 1.1 / 10.0 [0 of 280] | 1.2 / 11.0 [0 of 40] | 0.9 / 4.8 [0 of 280] | 1.0 / 14.3 [0 of 40] |

The first pass ran while the runner was still busy with its own start (load averages of 13 to 17 over five minutes on
3 cores); a third pass per build reads like the second. **On an idle runner nothing stalls on any of the three
builds.** 40 tabs each opened, driven at once and closed (run 46242949467, idle): 960 commands per build, median 1.5
to 2.2 ms, at most 449 ms, 1 or 2 at 250 ms or more.

- **Frames:** the created tab draws 118 to 122 frames in 2 s in the later idle passes (65 to 122 in the first, busy
  one), after a press and after the two-minute dwell too: there is no one-frame-a-second throttle on macOS, where an
  inactive tab has a compositor of its own (the research agent's reading of `browser_compositor_view_mac.mm`; the
  frames are measured, the reason is not).
- **Priority:** `ps` shows about one of the run's renderers at priority 4 per created tab (1 with the created tab
  alone, 4 with the three of a full pass) and the rest at 20; 1 or 2 with `bare`; none with
  `--disable-renderer-backgrounding`. Focus emulation does not keep the created tab's renderer out of the background
  band.
- **Without focus emulation** the created tab is hidden on all three builds: `mouseMoved` 5.01 to 5.04 s, 30 of 30;
  the two animation frames cut at the 5 s cap, 3 of 3; a mouse wheel unanswered after 30 s, 3 of 3; the screenshot
  through `Page.captureScreenshot` after the screencast gave no frame, 2.1 to 2.3 s; clicks 0 of 30.
- **The frame-timing feature whose default changed** (`UseDisplayRefreshRateForTimer`, off at 157 and on at 158,
  `components/viz/common/features.cc:223`): on for 157 and off for 158 changed nothing, idle or loaded.
- **The first commands to a tab left alone for 40 s** (the hunt) took 107 to 845 ms on every build
  (`DOM.getDocument` 123 to 174 ms, `mouseMoved` 558 to 664 ms, `mousePressed` 273 to 845 ms), where the rounds'
  commands take 1 to 3 ms. This was in the first, busy pass.

### Under CPU burners, one build per runner (run 46240028745)

25 rounds per pass, so 175 pooled no-frame samples and 25 mouse moves per cell. These passes came a quarter of an
hour into each job.

| pass | cell | 157 | 158.0.8127.36 | 158.0.8127.88 |
|---|---|---|---|---|
| 1 burner per core | active, no frame | 1.8 / 88.5 [0 of 175] | 1.1 / 48.0 [0 of 175] | 1.5 / 43.4 [0 of 175] |
| | **inactive, no frame** | **121 / 7268 [27 of 175]** | **120 / 1024 [18 of 175]** | **121 / 3701 [16 of 175]** |
| | inactive, mouseMoved | 244 / 911 [12 of 25] | 318 / 3740 [17 of 25] | 242 / 456 [11 of 25] |
| 2 burners per core | active, no frame | 1.3 / 6.3 [0 of 175] | 0.9 / 6.5 [0 of 175] | 1.1 / 6.4 [0 of 175] |
| | **inactive, no frame** | **104 / 1247 [9 of 175]** | **105 / 315 [5 of 175]** | **105 / 819 [12 of 175]** |
| | inactive, mouseMoved | 211 / 420 [6 of 25] | 211 / 321 [8 of 25] | 211 / 319 [6 of 25] |
| 2 burners, `--disable-renderer-backgrounding` | inactive, no frame | 1.3 / 16.4 [0 of 175] | 0.8 / 6.2 [0 of 175] | 0.9 / 8.3 [0 of 175] |
| | inactive, mouseMoved | 1.6 / 21.3 [0 of 25] | 1.0 / 12.5 [0 of 25] | 1.3 / 15.4 [0 of 25] |
| 2 burners, the frame-timing feature the other way | inactive, no frame | 105 / 320 [8 of 175] | 105 / 425 [6 of 175] | 105 / 625 [8 of 175] |

**Under load every command to the created tab takes about 0.1 s where the tab in front takes 1 to 2 ms, and single
commands take seconds, on 157 as on 158.** The stalls of a second or more, all in the created tab: 157:
`DOM.getAttributes` 2.45 s, `mousePressed` 1.13 s, `Runtime.evaluate` 7.27 s, `DOM.querySelector` 1.25 s, a wheel
1.04 s; 158.0.8127.36: `mouseMoved` 3.74 s, `mousePressed` 1.02 s, a wheel 4.07 s; 158.0.8127.88:
`DOM.querySelector` 1.10 s, `Runtime.evaluate` 3.70 s. The created tab draws 1 to 36 frames in 2 s there, and the
commands that wait for a frame take 0.15 to 0.42 s at the median (two animation frames, a wheel, the screenshot).
`--disable-renderer-backgrounding` removes all of it (no renderer at priority 4, 100 to 122 frames), which names the
cause: the created tab's renderer runs in the background band. That is #384's finding, here with single commands and
on both versions.

### The two builds in turn on one runner (run 46276440406)

One build per runner cannot tell a difference of versions from a difference of runners. Here each runner waited for
its own start to settle, then ran 157.0.8103.78 and 158.0.8127.36 alternately, three passes each, under one burner per
core, every pass with `--use-mock-keychain` (last section) and a second window. A pass is 40 rounds, 6 frame rounds
and 10 tabs each opened, driven at once and closed (the churn). Cell `win2` is the first window's own tab once the
second window has opened in front of it: the active tab of a window that is not the one in use. Every command is
counted (`stalls.py`), those that wait for a frame too. Two runners settled (`-ab2`, `-ab3`); pooled, six passes per
build:

| Chrome | cell | n | median ms | max ms | 250 ms or more | 1 s or more | 10 s or more |
|---|---|---|---|---|---|---|---|
| 157.0.8103.78 | active | 2028 | 1.4 | 416 | 1 (0.0%) | 0 | 0 |
| 158.0.8127.36 | active | 2028 | 1.6 | 585 | 1 (0.0%) | 0 | 0 |
| 157.0.8103.78 | inactive (created minutes ago) | 2028 | 122.4 | 30013 | 359 (17.7%) | 57 (2.8%) | 6 |
| 158.0.8127.36 | inactive (created minutes ago) | 2028 | 122.9 | 11485 | 346 (17.1%) | 31 (1.5%) | 2 |
| **157.0.8103.78** | **churn (created just now)** | **1440** | **1.4** | **52** | **0** | **0** | **0** |
| **158.0.8127.36** | **churn (created just now)** | **1272** | **138.3** | **4414** | **292 (23.0%)** | **12 (0.9%)** | **0** |
| 157.0.8103.78 | win2 | 2028 | 1.4 | 159 | 0 | 0 | 0 |
| 158.0.8127.36 | win2 | 2028 | 1.4 | 116 | 0 | 0 | 0 |

**This is the difference between the versions.** A tab the host created minutes ago is starved alike on both. A tab
created just now is fast on 157 (0 of 1440 commands at 250 ms or more, in 6 of 6 passes: median 1.1 to 1.8 ms, at
most 52 ms) and starved from its first command on 158 (6 of 6 passes: median 122 to 196 ms, 51 to 59 of a pass's 240
commands at 250 ms or more, the slowest command of each pass 0.9 to 4.4 s). One 158 pass was cut at its cap in its
fourth churn tab (21 of its 72 commands at 250 ms or more). How long 157 keeps a new tab fast was not measured:
longer than the half second a churn tab is driven, shorter than the minutes after which the rounds find it starved.

**The active tab of the window behind (`win2`) is not starved, on either build:** 0 of 2028 commands at 250 ms or
more, at most 159 ms, beside a created tab at 0.12 s a command in the same seconds.

The third runner (`-ab1`) never settled: its one-minute load dipped under 4 once, the plan went ahead, and the load
then stood at 37 to 124. All eight passes were cut at their caps. What they left agrees: the created tab at 30 s a
command on 157 (22 of 96 unanswered at the limit) and up to 15 s on 158, the tab in front at 1 to 2 ms, and `win2` at
1.3 to 6.3 ms a pass, at most 42 ms (0 of 168 at 250 ms or more).

#### Remedies under that load (two runners, both builds; a created tab, each remedy applied, four clicks, 10 samples)

Medians in ms of a plain `Runtime.evaluate` / the `mouseMoved` after a click / two animation frames, the four passes'
lowest and highest:

| remedy | evaluate | mouseMoved | two frames | frames in 2 s | timer ticks of 40 |
|---|---|---|---|---|---|
| none | 92 to 125 | 214 to 309 | 223 to 418 | 26 to 35 | 16 to 20 |
| `Page.setWebLifecycleState {state: "active"}` | 99 to 131 | 212 to 233 | 213 to 328 | 22 to 32 | 16 to 19 |
| focus emulation off and on again | 105 to 188 | 191 to 313 | 228 to 410 | 20 to 32 | 13 to 18 |
| `DOM.enable` + `Overlay.enable` | 100 to 208 | 107 to 198 | 226 to 330 | 24 to 28 | 15 to 19 |
| a 16×16 screencast kept running | 117 to 214 | 210 to 315 | 305 to 408 | 19 to 31 | 16 to 19 |
| the service's screenshot after each click | 35 to 82 | 208 to 310 | 198 to 312 | 25 to 29 | 16 to 18 |
| **`Page.bringToFront`** | **0.8 to 3.8** | **5.4 to 10.8** | **33 to 35** | **97 to 122** | **40** |

Only being the tab in front helps. Nothing that leaves the tab behind another lifts it out of the background band:
the count of renderers at priority 4 stays the same through every remedy (through `Page.bringToFront` too, where the
tab that was in front takes the place of the one brought forward). The page's own timers are starved with it: 13 to
20 of 40 ticks.

### Heavier load (run 46242949467)

Burners went on in each job's third minute, while the runner was still busy with its own start (load averages 28
to 90). The loaded passes were cut at their caps on every build. In the rows they left, a command to the created tab
went unanswered at this measurement's 30 s limit again and again, while the tab in front answered in 2 to 8 ms at
the median in the same seconds:

| pass | Chrome | created tab: n | median ms | 10 s or more | unanswered at 30 s | tab in front: median / max ms |
|---|---|---|---|---|---|---|
| 2 burners per core | 157.0.8103.78 | 27 | 30004 | 18 | 17 | 3.8 / 21 |
| 1 burner per core | 157.0.8103.78 | 13 | 30010 | 13 | 13 | 8.3 / 28 |
| 1 burner per core | 158.0.8127.36 | 11 | 30004 | 9 | 9 | 3.4 / 38 |
| 1 burner per core | 158.0.8127.88 | 17 | 19631 | 11 | 8 | 3.7 / 54 |
| 2 burners, `--disable-renderer-backgrounding` | all three | 40 each | 0.9 to 2.3 | 0 | 0 | 1.1 to 2.1 / 6 to 24 |

With `--disable-renderer-backgrounding` the same pass ran through on each build, its 30 churn tabs too (720 commands
each, at most 73 ms). The product gives a command 10 s and then detaches the tab (`src/chrome/host.mjs:70`,
`:556-565`), so each of these would have been a timeout and a detach. In this run too a 157 pass under two burners
per core drove 30 new tabs at 1.4 ms a command (0 of 720 at 250 ms or more) while its long-created tab took 0.6 s a
command, and a 158.0.8127.88 pass got through 2 new tabs at 0.28 s a command.

### The second build on a runner (the harness's own, not #610's)

Run 46235405800 ran both builds on each runner. Whichever build ran second never finished its first navigation to
the fixture (`Page.navigate` unanswered after 30 s): 158 after 157 in one job, 157 after 158 in the other, 5 of 5
and 6 of 6 passes by that rule (`macos/run-46235405800/`). Run 46240028745 repeated it on purpose after the 158
passes: 157 as it is stalled again, 157 with `--use-mock-keychain` ran its 40 rounds. So the second build waits on
the first build's Keychain item; Chrome for Testing builds are signed ad hoc, each with its own identity. A harness
that runs two Chrome for Testing builds on one macOS runner needs that flag or two runners. A person's Chrome,
signed by one developer identity across versions, is not in that position (inferred, not measured).

In the same run the job that put burners on from the runner's first launch made no progress for 52 minutes and was
cancelled; a pass prints only when it ends, so where it stood is unknown. Since then every pass is cut at a cap and
its rows so far kept.

### What the gate's own history says

Read from the `parity-browser` jobs' logs (`gh api`, 2026-11-29): on image 20261123.0526.1 with the image's
158.0.8127.36, first attempts failed on CDP timeouts in runs 46072228763, 46100958048, 46103868033 (twice) and
46111734225; with the pin to 157.0.8103.78 on the same image, the 18 first attempts between 2026-11-28 19:50 and
2026-11-29 07:42 UTC all passed (the three opened, 46200889190, 46231193888 and 46236991217, name the image and the
pinned build). The image is the same; the build is what differs. That agrees with the table above: a parity case
opens a tab and drives it for a few seconds.

## Follow-up (ruling 1302)

### A window of cua's own, fully covered and minimized, on macOS (run 46283159073)

Fix shape A's open point: the active tab of a window that is not the one in use was fast under load when measured
before, but that window had only been left behind a second one as macOS cascades it. Here the same cell (`win2`) is
measured in four arrangements, under the same load (one burner per core), 157.0.8103.78 and 158.0.8127.36 in turn on
each of three hosted runners (`hosted-macos.sh arr157` and `arr158`, commit 0fed4e1cd on the probe branch;
`macos/run-46283159073-arr1/`, `-arr2/`, `-arr3/`).

**How the windows were arranged, and how that was checked.** No Apple event and no Accessibility permission was
asked of the runner. The run's Chrome is started with `--remote-debugging-port=0`, and `measure.mjs --arrange` moves,
sizes and minimizes its windows through that port (`Browser.setWindowBounds`). The other application is a window of
the job's own (`mac-cover.swift`: opaque, borderless, over the whole 1024×768 screen, at an ordinary window's level).
The arrangement is read back from the window server (`mac-windows.swift`: the windows on screen, front to back, with
their owners and bounds) and from Chrome (`Browser.getWindowBounds`), after it is made, after the first round, after
the rounds and after the frame rounds. The rounds leave the press out (`--no-press 1`), since on Linux a press undid
such arrangements; one click is sent at the very end.

| arrangement | what the window server showed |
|---|---|
| as left | two Chrome windows, 980×630 at +44+75 (in use, in front) and at +22+53 (`win2`'s): 22 points of it show at the left and the top |
| covered by another application | `mac-cover` 1024×768+0+0 first front to back, both Chrome windows behind it and inside it |
| covered by the Chrome window in use | in use 1040×677+80+31 in front, `win2`'s 800×560+160+140 behind it and inside it |
| minimized | Chrome reports `minimized`; one Chrome window on screen |

**Every arrangement held at every check in 24 of 24 loaded passes** (6 per arrangement) and in the 12 idle ones.
Before any load, each arrangement ran once per runner on 158 with nothing sent after attach, where the page's own
`document.visibilityState` says what Chrome makes of it: `win2` read `visible` as left (3 of 3 runners) and `hidden`
when covered by another application, covered by Chrome's own window, and minimized (9 of 9). So the cover was there
and Chrome saw it.

Under one burner per core, pooled over the three runners (954 commands per row: 60 rounds of `Runtime.evaluate`,
`DOM.getDocument`, `DOM.querySelector`, `DOM.getAttributes` and `mouseMoved`, and 6 rounds of two animation frames, a
wheel and a screenshot, per pass):

| `win2`'s window | Chrome | commands | median | max | 250 ms or more | 1 s or more |
|---|---|---|---|---|---|---|
| as left, 22 points showing | 157.0.8103.78 | 954 | 1.4 ms | 0.12 s | 0 | 0 |
| as left, 22 points showing | 158.0.8127.36 | 954 | 1.3 ms | 0.15 s | 0 | 0 |
| **(a) fully covered by another application's window** | 157.0.8103.78 | 954 | 131 ms | 4.4 s | 156 (16.4%) | 6 |
| **(a) fully covered by another application's window** | 158.0.8127.36 | 954 | 128 ms | 2.7 s | 146 (15.3%) | 4 |
| fully covered by the Chrome window in use | 157.0.8103.78 | 954 | 136 ms | 8.9 s | 201 (21.1%) | 6 |
| fully covered by the Chrome window in use | 158.0.8127.36 | 954 | 123 ms | 4.1 s | 148 (15.5%) | 6 |
| **(b) minimized** | 157.0.8103.78 | 954 | 123 ms | 10.0 s | 131 (13.7%) | 6 |
| **(b) minimized** | 158.0.8127.36 | 954 | 123 ms | 9.8 s | 140 (14.7%) | 11 |

For comparison in the same passes: the tab the host created (inactive) had a median of 119 to 134 ms with 12.6 to
19.5% at 250 ms or more; the tab in front of the window in use had 1.3 to 2.1 ms, except under the other
application's cover, where it was starved as well (157: 138 ms, 20.0% at 250 ms or more; 158: 127 ms, 17.2%).

**A window of cua's own is starved like an inactive tab as soon as it is fully covered or minimized, on 157 as on
158.** It was fast only while a strip of it showed. And the same holds for the person's own front tab: with another
application over Chrome, every tab is in the background band. `stalls.py --by version` over the `arr-*` rows gives the
table; each pass's `.summary.md` has its arrangement lines.

**A click does not raise or restore the window on macOS.** The one click at the end of each pass left the arrangement
as it was in 36 of 36 passes: the minimized window stayed minimized, the covered one stayed behind (on Linux the same
press restored and raised it, 60 of 60). In the 12 idle passes the page saw that click (12 of 12). In the 24 loaded
passes it did not, for a reason of the harness: the frame rounds' wheel had scrolled the button away from the point
clicked.

Where this differs from the product: the window is one a second launch of the run's Chrome opened and the session
claimed, not one the host created; the windows are moved through a DevTools port the product does not open; the
builds ran with `--use-mock-keychain` (two builds on one runner); the screen is the runner's 1024×768.

### The click that takes the focus on Linux, with none of cua's code in the route

The parity harness's vendor lane does not run on Linux. `cua serve` refuses the vendor host there
(`src/runtime/launch.mjs:440-441`: `repl_host_refused`, "the vendor host there is retired (#115), because its
node_repl ran JavaScript cells unconfined when its sandbox launcher failed (#135), and cua's own sandbox does not
serve it"; the function called on this VM with `CUA_REPL_HOST=vendor` answers exactly that), and repl-parity calls
cua's own host "the only one Linux serves" (`scripts/repl-parity.mjs:58`). So the vendor's service could not be
driven here.

What can be measured is whether the behaviour needs cua at all. `focus-linux.sh` drives Chrome for Testing
158.0.8127.36 through Chrome's own DevTools port: no extension, no host, no browser service. Three windows, A active
and in front, B unfocused and fully covered by A, C minimized; per trial the arrangement is made and read, one action
is sent to B's or C's own tab, and the active window and C's map state are read 400 ms later
(`linux/focus-158.table.md`, 360 trials, every one starting from the arrangement as made):

| action | focus emulation | covered window took the focus | minimized window restored and took the focus | the page saw a click |
|---|---|---|---|---|
| `Runtime.evaluate` | off / on | 0 of 30 / 0 of 30 | 0 of 30 / 0 of 30 | |
| `mouseMoved` alone | off / on | 0 of 30 / 0 of 30 | 0 of 30 / 0 of 30 | |
| **a click: moved, pressed, released** | off / on | **30 of 30 / 30 of 30** | **30 of 30 / 30 of 30** | 60 of 60 / 60 of 60 |

**It is Chrome's own answer to a CDP press**, with or without focus emulation, and with no extension in the browser.
Any route that delivers `Input.dispatchMouseEvent` `mousePressed` to the active tab of such a window gets it. The
earlier 60 of 60 was itself measured below both services, in a client of the host's socket. The vendor's service
sends a click as the same three events: cua's `clickPoint` is a port of it, and the only input difference the port
declares is the scroll (`src/browser-service/input.mjs:1-12`). So the vendor's route does the same on Linux. That is
inferred from where the behaviour sits; the vendor's host itself was not run.

What a measurement of the vendor's own lane would need: on Linux, the retired vendor host served again for a harness,
which means lifting the refusal above and confining its `node_repl` some other way, against #135; on macOS, where
parity's vendor lane runs, the hosted runner with `mac-windows.swift` reading the windows' order before and after a
click. On macOS the press did not raise the window on cua's route (above), so there is nothing there for the vendor's
to match.

## Tab capture (ruling 1304): Chrome does not let the product start one (run 46288611309)

The candidate: a tab under tab capture counts as shown for Chrome's priority code
(`components/performance_manager/decorators/frame_visibility_decorator.cc:166`), so a capture held while a tab is
driven might keep its renderer out of the background band with Chrome covered or minimized.

**It could not be started.** The product would have to ask from the extension's service worker, with no click of
the person's. A run-owned build of cua's extension did exactly that on the hosted macOS runner (`capture-ext.mjs`:
the repository's `extension/` copied, the `tabCapture` and `offscreen` permissions added, a key made in the job whose
private half is never written; loaded unpacked; `hosted-macos.sh cap`, commit 84f45aa6e on the probe branch;
`macos/run-46288611309-cap/`). `chrome.tabCapture.getMediaStreamId({targetTabId})`:

| asked for | 157.0.8103.78 | 158.0.8127.36 |
|---|---|---|
| the tab the host created (inactive: the product's tab) | refused | refused |
| the active tab of a window of cua's own (`win2`) | refused | refused |
| the tab in front of the window in use | refused | refused |
| the same three, after `chrome.action.openPopup()` from code (it opened: `ok`) | refused, 3 of 3 | refused, 3 of 3 |

Every refusal, 12 of 12, in Chrome's words: **"Extension has not been invoked for the current page (see activeTab
permission). Chrome pages cannot be captured."** `chrome.tabCapture.getCapturedTabs()` stayed empty. The build had
the API (`typeof chrome.tabCapture.getMediaStreamId` and `chrome.offscreen.createDocument` both `function`), so the
refusal is the rule and not a missing permission.

What Chrome requires, in its source at 158.0.8127.36 (`chrome/browser/extensions/api/tab_capture/tab_capture_api.cc:
257-264`): "Make sure either we have been granted permission to capture through an extension icon click or our
extension is allowlisted." The first is the person clicking cua's toolbar button on that page; the second is the
launch switch `--allowlisted-extension-id` (`:117-121`), which the person's Chrome is not started with. Opening the
popup from code is not that click.

**What the person would see** (`cap-try-v158-asked.jpg`, `cap-try-v158-popup.jpg`, and the same for 157): nothing
from the request. No prompt, no sharing indicator on any tab, no change to the page. After
`chrome.action.openPopup()` the extension's popup stands open over the window in use, and still nothing is
captured. The bar "started debugging this browser" in both pictures is `chrome.debugger`'s, there today.

So there are no rows for a tab under capture, no cost of a capture to record and no indicator to show: per the
ruling the measurement stops here. Not tried, because the product could not use them: the launch switch, and a
click synthesized by the job. The harness was tried on the Linux VM first and Chrome answered the same there, 6 of 6
(`linux/capture-try-158.summary.md`).

Beside this, read in the source and not measured: Chromium raises a tab's priority while it is audible
(`components/performance_manager/priority/frame_audible_voter.cc`) and while Chrome's own built-in agent acts in it
(`glic_actuation_priority_voter.cc`); both files exist at 157 and 158. The first would put the speaker icon on the
tab; the second is not offered to extensions.

## Limits (ruling 1305): the stall distribution, no new run

`python3 -I limits.py` (from this directory) prints `limits.md` from the hosted macOS rows above. It pools the
commands to tabs Chrome held in the background band under one burner per core: cell `win2` of run 46283159073's
covered, covered-by-Chrome and minimized passes, and cell `inactive` of that run and of run 46276440406's two settled
runners; 17,412 commands. Beside them, the 399 under harder load (run 46242949467's loaded passes without
`--disable-renderer-backgrounding`, run 46276440406's third runner) and the 9,780 to the tab in front.

| what | |
|---|---|
| one command, needing no frame (13,440) | median 113 ms, p95 320 ms, p99 1.0 s, p99.9 7.0 s, slowest 30.0 s (the one with no answer) |
| one command, waiting for a frame (3,972) | median 240 ms, p95 540 ms, p99 1.4 s, p99.9 9.4 s, slowest 11.2 s |
| over a limit, of 17,412 | 100 ms: 14,366; 250 ms: 2,839; 500 ms: 586; 1 s: 199; 3 s: 59; 5 s: 35; 10 s: 9; 15 s: 3; 20 s: 2; 30 s: 1 |
| three in a row (5,472) | median 0.44 s, p99 4.3 s; 3 s or more 1.32%, 15 s or more 0.09% |
| ten in a row (1,644) | median 1.6 s, p99 11.2 s; 3 s or more 6.2%, 25 s or more 0.12% |
| the tab in front, same load | needing no frame at most 97 ms (7,680); waiting for a frame at most 632 ms (2,100) |
| harder load, needing no frame (351) | median 0.74 s; 1 s or more 159; 10 s or more 85; no answer in 30 s 75 |

The same file judges whole actions by today's limits and by the proposed ones, an action's commands taken as that
many measured commands in a row to one hidden tab, and lists every press of 3 s or more with what the page's click
counter read afterwards (9 answered late, of which 7 had the click, 1 had not and 1 could not be read; 10 with no
answer in 30 s). The proposal and its tables are in the pre-flight's "Limits (ruling 1305)". What the trials leave
out: the attach request, a page's load, and the service's own heavier commands, none of which the rows hold.

## Ruling 1314: the loading voter, a DevTools session, the reproduction, two policies

Ruling 1314 asked for a Chromium feature request to be drafted from this evidence, and the reading of Chromium's
source for it found what the measurements above had left open: why a tab created just now was fast on 157 and not on
158. Chromium's references are at tag 158.0.8127.36 unless they say otherwise.

**What the source says.** A background page can hold a priority vote while it loads: `LoadingPageVoter` votes
`kUserVisible` for it (`components/performance_manager/priority/loading_page_voter.cc:62-72`). On 157 "loading" took
in the seconds after the load, until the page has been quiet for a second and a minute at most (`kLoadedBusy`; 157:
`components/performance_manager/execution_context_priority/loading_page_voter.cc:117-130`); on 158 it ends with the
load (`loading_page_voter.cc:184-201`). The voter's two features are off in the code's defaults
(`components/performance_manager/features.cc:195-197`, both tags). `PMLoadingPageVoterV2` is on only through the
field-trial testing config (`testing/variations/fieldtrial_testing_config.json`, both tags), which a build that is
not Chrome-branded applies unless it is told not to
(`components/variations/service/variations_field_trial_creator.cc:143-155`), and a Chrome for Testing cannot be
Chrome-branded (`build/config/chrome_build.gni:81-82`). No run before this ruling's passed
`--disable-field-trial-config`, so every measurement above ran with that config, as the parity gate's Chrome does.

### Read off the process on Linux (`prio-linux.sh`, `prio-linux.mjs`, `prio-table.py`)

On Linux Chrome sets nice 5 for `kBestEffort` and nice 0 for anything higher (`base/process/process_linux.cc:112`,
`:197-200`), so a renderer's standing can be read from `/proc`. Through Chrome's own DevTools port, with no extension
and none of cua's code, on an idle VM: a background tab is created (`Target.createTarget {background: true}`), its
renderer's nice value is read every 50 ms, and after 6 s a session attaches, turns focus emulation on and sends
five `Runtime.evaluate`. The page's own script ends about 0.43 s after the tab is created. `plain` is a page that
finishes loading; `hang` has an image the fixture never answers, so its load never ends. Three trials each
(`linux/prio-<run>.jsonl`, `.run.txt`).

| Chrome and switches | plain page: lowered to nice 5 at | page whose load never ends |
|---|---|---|
| 157.0.8103.78, as every run above | 4.31 to 5.03 s | not lowered |
| 157.0.8103.78, `--disable-field-trial-config` | 0.43 to 0.45 s | 0.43 to 0.44 s |
| 158.0.8127.36, as every run above | 0.44 s | not lowered |
| 158.0.8127.36, `--disable-field-trial-config` | 0.43 to 0.44 s | 0.43 to 0.44 s |
| 158.0.8127.36, `--disable-field-trial-config --enable-features=PMLoadingPageVoterV2` | 0.43 to 0.44 s | not lowered |
| 158.0.8127.36, `--enable-features=PMLoadingPageVoter` (the voter's first form) | 2.42 to 5.03 s | not lowered |

- **The grace is the loading voter, and the testing config turns it on.** With the config, 157 keeps a new background
  tab's renderer up for four seconds after its load and 158 lowers it the moment the load ends; without the config
  both lower it as soon as the page's first script is done, a page that is still loading included; the one feature
  alone brings the config's behaviour back; the voter's first form on 158 behaves as 157 does.
- **A DevTools session changes nothing.** In all 24 trials where the renderer was at nice 5 when the session
  attached, it stayed at 5 through the attach, `Emulation.setFocusEmulationEnabled` and the commands, while the page
  said `visible` and focused (`prio-table.py`'s last line).

### The reduced reproduction on Linux (`repro-ext/`, `repro-run.mjs`, `repro-linux.sh`)

`repro-ext/` is the two files the feature-request draft prints: an extension that opens `https://example.com/` in a
background tab, attaches `chrome.debugger` to it and to the tab in front, turns focus emulation on for the
background one, waits 15 s and times 200 `Runtime.evaluate` on each in turn. `repro-run.mjs` calls its `run()` as a
click on its button does, and reads which renderer each tab runs in. On the VM, Chrome for Testing 158.0.8127.36,
one burner per core, a local page in front (`linux/repro-v158-cpu1.jsonl`): the background tab ran in a renderer of
its own at nice 5 (`ps` priority 14), the front tab's at nice 0 (19); both rows read 0.4 ms at the median, at most
3.9 and 4.5 ms. The extension works as written and puts its tab in the state in question; Linux is not where the
stall is.

### On hosted macOS (run 46362740359, plan `fr1`, one runner)

macOS 26.7.2, arm64, 3 cores, image macos26 20261123.0526.1; the runner's own start took 295 s to settle and its
load stood at 8 to 13 through the passes. Every pass on a fresh profile, one burner per core unless it says idle,
Chrome for Testing 158.0.8127.36 unless it says 157, started with `--use-mock-keychain` and a DevTools port. Rows
and each pass's summary are in `macos/run-46362740359-fr1/`; `tables.md` there is `fr-table.py`'s output and holds
every number below. After its rounds a pass tells its cells' renderers apart (the tab spins for 400 ms; the renderer
whose CPU time grew is its own) and reads each one's `ps` priority and `taskinfo`'s requested role (through
`sudo -n`; asked plainly it gave nothing). The `ps` numbers are to be read as roles: 4 is the background band
wherever it was read, and the foreground value is the machine's, 20 on this runner (31 by default and 47 boosted on
another Mac; the pre-flight, rulings 1330 and 1331). Two passes, both
without the testing config, were cut at their 300 s caps with half their rounds done, and the two
`/Library/Managed Preferences` passes did not run (below).

#### The reproduction, as the draft prints it

200 `Runtime.evaluate` per tab, sent in turn by the extension itself (`repro-ext/`), `https://example.org/` in front
and `https://example.com/` opened in the background; ms.

| pass | tab | median | p95 | max | 250 ms or more | its renderer |
|---|---|---|---|---|---|---|
| idle | front | 0.4 | 0.9 | 3.9 | 0 | priority 20, `TASK_FOREGROUND_APPLICATION` |
| idle | background | 0.4 | 0.9 | 3.0 | 0 | priority 4, `TASK_BACKGROUND_APPLICATION`, suppression active |
| **under load** | **front** | **12.6** | 20.5 | 49 | 0 | priority 20, foreground role |
| **under load** | **background** | **95.6** | 195 | 315 | 3 | priority 4, background role, suppression active |
| under load, `--disable-renderer-backgrounding` | front | 0.5 | 1.7 | 83 | 0 | priority 20, foreground role |
| under load, `--disable-renderer-backgrounding` | background | 0.5 | 1.6 | 5.4 | 0 | priority 20, foreground role |
| under load, `--enable-features=PMLoadingPageVoter` | front | 12.6 | 20.9 | 42 | 0 | priority 20, foreground role |
| under load, `--enable-features=PMLoadingPageVoter` | background | 95.3 | 197 | 422 | 4 | priority 4, background role, suppression active |
| under load, `--disable-field-trial-config` | front | 107.4 | 316 | 5512 | 14 | priority 20, foreground role |
| under load, `--disable-field-trial-config` | background | 216.5 | 526 | 2220 | 80 | not told apart |

The reproduction reproduces on a Mac: under load the background tab's command takes 95.6 ms where the front tab's
takes 12.6 ms, with the two alike when idle (0.4 ms) and alike under load with the switch (0.5 ms). Its background
tab's renderer is in the background band whether the machine is busy or not. The loading voter's first form changes
nothing here, because the extension waits 15 s before it measures.

#### A tab that holds a priority vote, beside tabs that do not

The harness's rounds (240 commands a cell) with two more tabs the host created: `other`, a second plain one, and
`hang`, whose load never ends, so that it keeps the loading voter's `kUserVisible` vote for as long as that voter
votes for it at all. ms; the last column is the cell's renderer after the rounds.

| pass | cell | median | p95 | max | 250 ms or more | renderer |
|---|---|---|---|---|---|---|
| 158, `--enable-features=PMLoadingPageVoter` | active | 2.4 | 36 | 61 | 0 | 20, foreground role |
| | inactive | 123.9 | 553 | 2281 | 44 (18.3%) | 4, background role, suppression active |
| | other | 128.6 | 442 | 10843 | 49 (20.4%) | 4, background role, suppression active |
| | **hang** | **2.2** | 40 | 53 | **0** | **20, foreground role** |
| | churn (new tabs) | 1.7 | 17 | 43 | 0 of 192 | |
| 157 | active | 1.3 | 35 | 50 | 0 | 20, foreground role |
| | inactive | 125.8 | 454 | 1784 | 45 (18.8%) | 4, background role, suppression active |
| | other | 182.4 | 447 | 4183 | 66 (27.5%) | 4, background role, suppression active |
| | **hang** | **1.1** | 26 | 54 | **0** | **20, foreground role** |
| | churn (new tabs) | 1.3 | 12 | 51 | 0 of 192 | |
| 158 | active | 2.5 | 33 | 64 | 0 | 20, foreground role |
| | inactive | 127.7 | 363 | 585 | 41 (17.1%) | 4, background role, suppression active |
| | other | 126.1 | 411 | 621 | 44 (18.3%) | 4, background role, suppression active |
| | hang | 133.2 | 427 | 5638 | 50 (20.8%) | 4, background role, suppression active |
| | churn (new tabs) | 201.9 | 804 | 1746 | 57 of 192 (29.7%) | |

- **A hidden, debugged tab that holds a vote runs like the tab in front, in the same pass and under the same load as
  its neighbours that do not:** 2.2 ms against 124 and 129 ms on 158 with the voter's first form, 1.1 ms against 126
  and 182 ms on 157. All four tabs say `visible` and focused; the two kinds differ in the vote and in nothing else
  the harness does.
- **The vote is `kUserVisible` and the process gets the foreground role.** At this tag a `kUserVisible` priority is
  applied as `kUserBlocking` unless the feature `UserVisibleProcessPriority` is on, and it is off in the code and
  absent from the testing config (`content/browser/renderer_host/render_process_host_impl.cc:1284-1287`,
  `:6112-6117`; 157 has the same feature and check). So the middle level, a background role without the suppression policy
  (`base/process/process_mac.cc:192-195`), was in use nowhere in this run and was not measured.
- **The new tab's grace on macOS is the loading voter's.** With the voter's first form 158's new tabs are fast again
  (0 of 192 at 250 ms or more, as on 157), and with 158's own form they are starved (57 of 192).
- **158's form of the voter cast no vote for the `hang` tab here,** though on Linux through the DevTools port it did
  for such a page, and though 157 did here. Why was not established. The harness navigates through
  `chrome.debugger`, which Chromium treats as initiated by the extension's origin and not by the browser
  (`chrome/browser/extensions/api/debugger/debugger_api.cc:1132-1138`), and the voter in this form votes only for
  loads the user or the browser started. That cannot be all of it: 157 has the same rule
  (157: `components/performance_manager/execution_context_priority/loading_page_voter.cc:143-157`), ran under the
  same config and the same harness, and voted. What 158 adds is that a background page gets no vote while a load in
  an active tab is under 30 s old (`components/performance_manager/priority/loading_page_voter.cc:214-218`,
  `loading_page_voter.h:50`); whether that decided it was not isolated.

#### Without the field-trial testing config, the extension itself is in the background band

| pass | the extension's process, `ps` priority | active | inactive | hang | other |
|---|---|---|---|---|---|
| 158, `--disable-field-trial-config` | 4 | 222 ms median, 56 of 144 at 250 ms or more, max 2.3 s | 421 ms, 135 of 144 | 415 ms, 132 of 138 | 420 ms, 124 of 136, max 9.6 s |
| 157, `--disable-field-trial-config` | 4 | 221 ms, 54 of 133, max 5.1 s | 410 ms, 114 of 128 | 422 ms, 116 of 128 | 416 ms, 118 of 128 |
| 158 and 157 with the config (above) | 20 | 2.5 and 1.3 ms, 0 of 240 | 128 and 126 ms | | |

With the code's own defaults every command is slow, the tab in front included: 0.22 s at the median to the active
tab, 0.41 to 0.42 s to a background one. The process that hosts the extension's service worker, which every
`chrome.debugger` command passes through, is then at priority 4 itself; the reproduction shows the same (front
107 ms, all three extension processes at 4). The vote that keeps it up otherwise is `ExtensionServiceWorkerVoter`
(`components/performance_manager/priority/extension_service_worker_voter.cc:17-29`), off in the code
(`components/performance_manager/features.cc:324`) and on through the testing config's study of that name. Both
passes ran out of time at their caps after 16 to 18 of 30 rounds, so they have no churn and no renderer reading.
A branded Chrome is in one state or the other by field trial, which was not measured.

#### The two force-foreground policies

Set in the domain a Chrome for Testing reads, `com.google.ChromeForTesting` (a branded Chrome reads
`com.google.Chrome`: `chrome/browser/policy/chrome_browser_policy_connector.cc:329-347`). The runner is not enrolled
in device management (`profiles status`: no to both). `policy-probe.swift` asks macOS what Chrome's loader asks;
`chrome://policy`, `chrome://prefs-internals` and `chrome://management` are read at each pass's end. Cells as above,
without `hang`; ms.

| pass | how it was set | macOS says | `chrome://policy` | inactive (the listed site) | other (not listed) |
|---|---|---|---|---|---|
| none | | no value | none set | 129.5 median, 42 of 240 at 250 ms or more, max 7.9 s; renderer 4 | 122.7, 48 of 240; renderer 4 |
| `ForceForegroundPriorityForUrls` = `inactive.localhost` | the user's `defaults write`, no administrator | a value, not forced | Platform, Current user, **Recommended**, OK | **1.8** median, p95 7.1, max 27, **0 of 240**; renderer 20, foreground role | 126.1, 38 of 240, max 8.8 s; renderer 4 |
| `ForceForegroundPriorityForAllTabs` = true | the user's `defaults write`, no administrator | a value, not forced | Platform, Current user, **Recommended**, OK | **1.3**, max 16, **0 of 240**; renderer 20 | **1.2**, max 17, **0 of 240**; renderer 20 |
| the all-tabs feature by launch flag | `--enable-features=ForceForegroundPriorityForAllTabs` | no value | none set | 1.5, max 20, 0 of 240; renderer 20 | 1.5, max 8, 0 of 240; renderer 20 |

- **A user's own `defaults write` is enough.** Chrome takes it at the recommended level and both policies act on
  it: the listed site's tab runs at 1.8 ms beside an unlisted one at 126 ms in the same pass, and with the all-tabs
  policy both run at 1.2 to 1.3 ms. The list's pref reads `recommended` in `chrome://prefs-internals`.
- **Chrome then says the browser is managed.** `chrome://management` begins "Your browser is managed by your
  organization" in both policy passes, and "This browser is not managed by a company or other organization" in the
  others.
- **The managed route was not measured.** Writing the same key under `/Library/Managed Preferences` with the
  runner's `sudo -n` failed for both policies (the error stayed in the withheld stderr, one line), so those two
  passes did not run. `sudo -n` itself worked in the same job (`taskinfo` answered only through it), so it was
  the write that macOS refused. By the source such a value is forced and so mandatory
  (`components/policy/core/common/policy_loader_mac.mm:118-141`).
- The policies were in place before Chrome started. That a running Chrome picks the list up within 15 minutes is by
  the source only (`components/policy/core/common/async_policy_loader.cc:30`).

## Files

| file | what it is |
|---|---|
| `measure.mjs` | the host socket's client: the cells, the phases, the rows |
| `run.sh`, `linux-batch.sh`, `linux-followup.sh` | one Linux run in isolation; the lists of runs |
| `hosted-macos.sh`, `ci-kit-gates.yml`, `pins/` | the hosted macOS form, the gates it ran as, the builds' pins |
| `fetch-cft.sh`, `verify-archive.py`, `downloads/` | placing a build; each archive's published size and MD5 against the download, and its SHA-256 |
| `summarize.py`, `compare.py`, `condense.py`, `stalls.py` | one run's tables; runs side by side; the short tables above; every command per cell, per pass or pooled by version |
| `pack-log.py`, `collect.sh` | a hosted run's rows out of its log; runs into this directory |
| `limits.py`, `limits.md` | ruling 1305: the stall distribution of commands to hidden tabs, whole actions under today's limits and the proposed ones; its output |
| `prio-linux.sh`, `prio-linux.mjs`, `prio-table.py`, `linux/prio-<run>.jsonl`, `.run.txt` | ruling 1314: when Chrome lowers a background tab's renderer on Linux, with and without the field-trial testing config, and through a DevTools session; its table; its rows |
| `repro-ext/`, `repro-run.mjs`, `repro-linux.sh`, `linux/repro-v158-cpu1.jsonl` | ruling 1314: the reduced reproduction the feature-request draft prints; the driver that calls its `run()` and reads its tabs' renderers; its Linux run |
| `policy-probe.swift` | ruling 1314: what macOS tells Chrome of a policy key (whether it has a value, and whether that value is forced) |
| `fr-table.py`, `macos/run-46362740359-fr1/` (`tables.md`, rows, summaries, the gate's lines) | ruling 1314: the hosted run with the reproduction, the loading voter and the policies; its tables |
| `capture-ext.mjs`, `allow-origin.py` | ruling 1304's run-owned build of the extension that may ask for a tab capture; its id added to a run's own native-messaging manifest |
| `mac-windows.swift`, `mac-cover.swift` | the follow-up's window tools on macOS: the windows on screen front to back; another application's window over the screen |
| `focus-linux.sh`, `focus-linux.mjs`, `focus-table.py` | the follow-up's click through Chrome's own DevTools port, with no extension; its table |
| `linux/<run>.jsonl.gz`, `.summary.md`, `.run.txt` | each Linux run's rows, tables and log |
| `macos/run-<id>/<pass>.jsonl.gz`, `.summary.md`, `<gate>.lines.txt` | each hosted pass's rows and tables; each gate's own lines |

`measure.mjs` grew between runs: the Linux batch ran it at 972b6b136; runs 46235405800 and 46240028745 with a mouse
wheel in the frame rounds (58b89b76f, 281732b42); the follow-up and run 46242949467 with the churn and a plain
`Runtime.evaluate` among the remedies' samples (af08a4be4); run 46276440406 with the second window (f03b5746b); run
46283159073 with the arrangements (0fed4e1cd); run 46288611309 with the capture attempt (84f45aa6e); run
46362740359 with the extra cells, the renderers told apart and the policy pages read (48b6189aa). The
earlier phases did not change. Those commits were on the probe branch, which was not pushed; the scripts here
are its last, and adding `ci-kit-gates.yml`'s gates to `.github/ci-kit.yml` on a branch runs them again.

To read a run again: `python3 -I summarize.py linux/158-product.jsonl.gz --states --slow 250`.
