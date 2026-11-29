# #610 pre-flight: CDP commands to tabs the person is not looking at, on Chrome 157 and 158 (task 187, ruling 1296)

Base: origin/main bf594e1e7. Nothing here is built and no product file changes. Everything ran on a Chrome for
Testing the run itself started, on a profile and a home of its own: on the Linux VM on private displays, and on
GitHub's hosted macOS runner from a probe branch that was never merged. The harness, every run's rows and every table
are in `docs/evidence/2026-11-29-chrome158-background-cdp/`; its `README.md` has the tables and says where the harness
differs from the product.

Each claim carries a mark. **M** means measured, and names the run (a directory under that evidence directory). **S**
means read in the source: Chromium's at the tag named, or cua's at this base. **U** means unverified.

## The answer

**Yes, on macOS, whenever the Mac's CPU is busy. Chrome 158 did not bring the stall; it took away the grace a new tab
had.**

- **The tab cua opens for an agent has its renderer in the background band.** Under one CPU burner per core a
  command to it takes 0.12 s at the median where the tab in front takes 1.4 to 1.6 ms; 17% take 0.25 s or more, 1.5 to 2.8%
  take a second or more, and single commands took up to 11 s on 158 and 30 s on 157 (M: `macos/run-46276440406-ab2`,
  `-ab3`: 2028 commands per build). Loaded harder, command after command went unanswered at the measurement's 30 s
  limit, on 157 and on 158 (M: `macos/run-46242949467`, `-ab1`). The product gives a command 10 s and then detaches
  the tab (S: `src/chrome/host.mjs:70`, `:556-565`).
- **What 158 changed is a tab's first seconds.** The two builds in turn on the same runners, same load: a tab
  created just now and driven at once is fast on 157 (0 of 1440 commands at 250 ms or more, 6 of 6 passes) and
  starved from its first command on 158.0.8127.36 (292 of 1272, 6 of 6 passes; slowest 4.4 s) (M: `-ab2`, `-ab3`).
  A tab created minutes ago is starved alike on both.
- **On an idle machine nothing stalls**, on 157.0.8103.78, 158.0.8127.36 or 158.0.8127.88, on macOS or Linux (M:
  `macos/run-46240028745`, `linux/157-product`, `158-product`, `158new-product`).
- **On Linux no command stalled for seconds at any load tried**, with Chrome allowed to lower its renderers too (M:
  `linux/*-cpu2`, `*-nice-cpu2`). What Linux has instead, on both builds, is a wait of up to one second for anything
  that needs a frame from such a tab: a click's `mouseMoved`, a mouse wheel (M: `linux/157-product`, `158-product`,
  `157-more`, `158-more`).

So #610's first question is answered: cua is affected, on every Chrome measured, and 158 widens it from tabs that
have been open a while to every tab from its first command.

## The product path

The browser service (`src/browser-service`) reaches Chrome through the host's backend socket
(`src/chrome/host.mjs`), native messaging and `extension/background.js`, whose `chrome.debugger` sends each CDP
command (S). A tab an agent opens comes from the host's `createTab` (S: `host.mjs:457-460`), which the extension
makes with `active: false` (S: `extension/background.js:270-273`): the design creates agent tabs inactive "so the
user's focus is not taken" (S: `docs/doperpowers/specs/2026-10-07-own-chrome-extension-design.md:176`). After
attaching, the service turns on focus emulation (S: `src/browser-service/cdp.mjs:596-610`, `:641-649`).

#606's "scratch tab" was that same tab: a parity case opens with `cua.createBrowserTab` or `browser.tabs.new()`
(S: `scripts/repl-parity/browser-api.mjs:12-13`). The hosted gate differs from the product in the browser it launches,
not in the route.

No Linux path existed that isolates this, so the measurement is a run-owned client of the host's socket, in the
browser service's place (`measure.mjs`): the service's own requests, the service's setup after attach, the service's
click and screenshot, through the real host and the real extension. It differs in sending one command at a time with
a 30 s limit, in the browser (Chrome for Testing, unpacked extension, fresh profile) and in the page (a static
fixture, one site per tab).

## Why

**macOS: the priority of the tab's process.** With the service's setup the created tab reads `visible`, keeps its
timers and draws 118 to 122 frames in 2 s on an idle runner (M: `macos/run-46240028745`), yet `ps` shows its renderer
at priority 4 where the others sit at 20 (M: every hosted pass; about one renderer at 4 per created tab). Focus
emulation makes the page visible to itself; it does not make the process a foreground one. Chromium's performance
manager sets the process priority from the tab's real visibility (S: `components/performance_manager/
performance_manager_tab_helper.cc:385-389`, `decorators/frame_visibility_decorator.cc:166`,
`graph/policies/process_priority_policy.cc:28-52` at 158.0.8127.36), and `--disable-renderer-backgrounding` drops
that override (S: `content/browser/renderer_host/render_process_host_impl.cc:1449-1464`). With that flag, under two
burners per core, the created tab is as fast as the one in front on all three builds (M: `macos/run-46240028745`,
`run-46242949467`): the priority is the cause. This is #384's starvation; here it is measured per command, on both
versions, and without any load from a test suite.

**Why a new tab was spared on 157 and is not on 158: U.** The priority code read above is the same at both tags
(S: `performance_manager_tab_helper.cc`, `frame_visibility_decorator.cc`, `child_process_launcher.cc` and
`base/process/process_mac.cc` are byte-identical; `process_priority_policy.cc` lost one early return). The one
frame-timing default that changed, `UseDisplayRefreshRateForTimer`, set the other way on each build, changed nothing
(M: `macos/run-46240028745`). The change was not found in the source; the measurement stands without it.

**Linux: one frame a second.** A tab the host created is in no window's picture. Once it has submitted more than 3
frames that nobody drew, Chromium sends it one frame a second (S: `components/viz/service/frame_sinks/
compositor_frame_sink_support.cc:1525-1526, 1546-1549, 1619`, `compositor_frame_sink_support.h:86`), and a mouse
move or wheel waits in the renderer for the next frame, 5 s at most (S: `third_party/blink/renderer/platform/
widget/input/main_thread_event_queue.cc:42, 890-907`, identical at both tags). Measured: 120 frames in 2 s until the
first `mousePressed`, 2 after it and from then on; the `mouseMoved` sent straight after a click takes 1.01 s, 10 of
10 (M: `linux/157-product`, `158-product`). macOS has no such throttle (M: 118 to 122 frames after a press).

**What focus emulation already buys.** Without it the created tab is hidden on both platforms and all builds: a
`mouseMoved` takes the full 5 s every time, a wheel was unanswered after 30 s, and a click never reached the page (0
of 30 on macOS, 0 of 56 or 57 on Linux) (M: `macos/run-46240028745` `*-bare`, `linux/157-bare`, `158-bare`).

## What #606 saw

- Single commands to the inactive tab at 3 to 6 s beside fast neighbours: the measured stalls are of that size
  (3.7, 4.1, 4.4, 7.3 s) and the tab in front stays at 1 to 2 ms in the same seconds (M).
- 158 with the anti-throttling flags passed: `--disable-renderer-backgrounding` alone removes the stall (M).
- 157 passed where 158 failed on the same image: a parity case opens a tab and drives it for a few seconds, which
  on 157 falls inside the new tab's grace and on 158 does not (M for the grace; that it covers a whole parity case
  is U, the grace's length was not measured).
- The gate's own logs agree: on image 20261123.0526.1, first attempts with 158.0.8127.36 failed in four runs, and
  the 18 first attempts since the pin to 157.0.8103.78 all passed (M: the jobs' logs, read 2026-11-29; README).

## Fix shapes (the ruling is the coordinator's; nothing is built)

| shape | measured on 158 | cost to the person's browser | open |
|---|---|---|---|
| **A. A window of cua's own; the tab being driven is its active tab** | macOS under load: 0 of 2028 commands at 250 ms or more, at most 116 ms, beside a created tab at 0.12 s a command; 0 of 80 at load 37 to 124 (M: `-ab2`, `-ab3`, `-ab1`, cell `win2`). Linux: full frame rate and a 2 ms `mouseMoved` in the active tab of a covered and of a minimized window (M: `linux/158-product`). | One more Chrome window while a session has tabs; gone with them. **On Linux a click in it raises it and takes the keyboard focus, and restores it if minimized** (M: 60 of 60 rounds, both builds). | U on macOS: the window fully covered or minimized (see below); whether a click raises it. What was measured is a window's own tab that the session claimed, behind a second window as macOS cascades it. |
| B. Bring the tab to the front of the person's window (`Page.bringToFront`) | macOS under load: `Runtime.evaluate` 1.0 to 1.2 ms from about 100, `mouseMoved` 5 to 11 ms, 121 to 122 frames (M: `-ab2`, `-ab3`, `abfix-v158`). Linux: full frame rate (M). | **Takes the tab the person is looking at** (M on Linux: the window's title became the agent's tab). Against the design's line 176. | |
| C. A per-tab CDP setting: `Page.setWebLifecycleState {state: "active"}`, focus emulation again, `DOM.enable` + `Overlay.enable`, a 16×16 screencast kept running, a screenshot per action | macOS under load: none helps; `Runtime.evaluate` stays at 35 to 214 ms, where the tab in front takes 1 to 2, and the renderer at priority 4 (M: `abfix-v158`, two runners). | none | Ruled out for macOS. |
| D. Linux only, the frame wait: send a click's three events without awaiting each | the whole click in 2 to 3 ms where the awaited `mouseMoved` alone takes 1.01 s; every click reached the page (M: `linux/158-product`, 10 of 10 under every remedy) | none | Clicks only. For the wheel and the rest: a screencast kept while the tab is driven restores 60 Hz (M: `mouseMoved` 9.5 ms, two frames 33 ms), or `Overlay.enable` stops input waiting for frames (M for `mouseMoved`: 1.1 ms; the wheel by source only). |
| E. Longer limits, a retry | none: under harder load commands outlast 30 s (M) | none | A mitigation, not a fix. |
| F. Launch flags | removes it (M) | not available: cua attaches to the person's Chrome | Ruled out by 1296. |

**Recommended: A for macOS, after its open point is measured, and D's first line for Linux as a small change of its
own.** A is the only shape that removed the starvation without taking the person's tab, and it held at every load
tried. Its weak points are known and narrow: what a fully covered or minimized window does on macOS, and the focus a
click takes on Linux, where the starvation A cures was not measured at all. So A may be right for macOS only, with
Linux left on inactive tabs plus D. If a window of cua's own is not acceptable, there is no measured alternative:
the next candidate is marking the tab as captured (`chrome.tabCapture`), which Chromium's priority code counts as
visible (S: `frame_visibility_decorator.cc:166`), at the price of a new extension permission and Chrome's sharing
indicator on the tab (U: not measured).

## Not verified, and what would settle each

- **A window of cua's own, fully covered or minimized, on macOS** (settled in the follow-up below: it is starved).
  Chromium has an occlusion check on macOS, and a
  fully covered window's tab may count as hidden again (U; `--disable-backgrounding-occluded-windows` exists for
  that). The hosted run could not arrange windows. To settle it there: `hosted-macos.sh` plan `ab158` with one step
  added after the second window opens, `osascript -e 'tell application "Google Chrome for Testing" to set bounds of
  window 1 to {0, 0, 1600, 1000}'` for covered and `... to set minimized of window 2 to true` for minimized, and
  the same cells read again. Whether a hosted runner lets `osascript` send Chrome that event is itself U; if not,
  this one step needs a Mac with a desktop.
- **Whether a click in the active tab of a background window raises it on macOS** (settled in the follow-up below:
  it does not).
- **How long 157 spares a new tab**, and so why a whole parity case passed on it: `measure.mjs --churn` with a pause
  between a tab's load and its commands, 1 to 60 s, on a loaded runner.
- **The Chromium change between 157.0.8103.78 and 158.0.8127.36.** Not found; not needed for the fix.
- **A person's branded Chrome** was not measured; Chrome for Testing of the same versions was. Branded Chrome takes
  field trials, which can set these features differently (U).
- **Resolution.** A cell here holds 60 to 2028 commands. A stall rarer than about one command in a thousand on an
  idle machine would not show.
- **Occlusion on Linux:** the tab of a fully covered window read `hidden` without focus emulation, so Chrome saw the
  cover on Xvfb with openbox (M); which code does that on X11 was not read (U).

## The pin and the gate

- The pin to 157 stays until the product keeps its tab out of the background band. With A built, the ticket's own
  test applies: the gate on the current stable build, green without reruns. On 157 the gate passes because of the
  new tab's grace, not because the product is unaffected: a case that drives one tab for long enough would stall on
  157 too (M: the tab created minutes ago).
- The gate must not get `--disable-renderer-backgrounding`: it would pass and hide exactly this
  (`scripts/repl-parity/hosted/hosted.sh`'s header already says so).
- For whoever runs two Chrome for Testing builds on one macOS runner: the second build never finishes its first
  navigation unless both are started with `--use-mock-keychain` (M: `macos/run-46235405800`, where all 5 passes of
  the second build stalled and all 6 of the first ran; `run-46240028745`, `other-build` against
  `other-build-mock-keychain`). It waits on the first build's Keychain
  item. This cost the first hosted run and is unrelated to #610.

## Beside the question

- **A click in a claimed tab that is in front of a window the person is not using takes their focus, on Linux.**
  `mousePressed` made the covered window active and restored the minimized one, 60 of 60 rounds on both builds; in a
  tab the host created it never did (M: `linux/157-product`, `158-product`). That is today's product, whenever an
  agent claims such a tab.
- **A failure of `Emulation.setFocusEmulationEnabled` is swallowed** (S: `src/browser-service/cdp.mjs:641-649`), and
  without it clicks in the created tab are lost silently (M, above). It did not fail in any run here.
- The first commands to a tab left alone for 40 s took 0.1 to 0.8 s on an otherwise fast, busy runner, on all three
  builds (M: `macos/run-46240028745`, the hunt).

## Follow-up (ruling 1302)

Ruling 1302 took the answer above as the record, sent shape A to the owner and approved D. It asked two things more.
Both are measured; the tables and how the windows were arranged are in the evidence README's "Follow-up".

### 1. Shape A's open point: the window fully covered, and minimized (hosted macOS only)

**A window of cua's own is starved like an inactive tab as soon as it is fully covered or minimized, on 157 as on
158.** Run 46283159073: three hosted runners, the two builds in turn, one burner per core; cell `win2` is the active
tab of the window that is not in use (M: `macos/run-46283159073-arr1`, `-arr2`, `-arr3`; 954 commands per row).

| cua's window | Chrome | commands | median | max | 250 ms or more | 1 s or more |
|---|---|---|---|---|---|---|
| as left behind the window in use, 22 points of it showing | 157 | 954 | 1.4 ms | 0.12 s | 0 | 0 |
| as left behind the window in use, 22 points of it showing | 158 | 954 | 1.3 ms | 0.15 s | 0 | 0 |
| (a) fully covered by another application's window | 157 | 954 | 131 ms | 4.4 s | 156 (16.4%) | 6 |
| (a) fully covered by another application's window | 158 | 954 | 128 ms | 2.7 s | 146 (15.3%) | 4 |
| fully covered by the Chrome window in use | 157 | 954 | 136 ms | 8.9 s | 201 (21.1%) | 6 |
| fully covered by the Chrome window in use | 158 | 954 | 123 ms | 4.1 s | 148 (15.5%) | 6 |
| (b) minimized | 157 | 954 | 123 ms | 10.0 s | 131 (13.7%) | 6 |
| (b) minimized | 158 | 954 | 123 ms | 9.8 s | 140 (14.7%) | 11 |

- **The arrangements held.** Each was read back from the window server (the windows on screen, front to back, with
  owners and bounds) and from Chrome, after it was made, after the first round, after the rounds and after the frame
  rounds: held at every check in 24 of 24 loaded passes. And Chrome saw them: with nothing sent after attach, the
  page's own `visibilityState` read `visible` as left (3 of 3 runners) and `hidden` in the three other arrangements
  (9 of 9) (M).
- **The hosted runner could arrange windows**, without `osascript`: windows were moved and minimized through the
  run's own Chrome's DevTools port, and the other application was a window of the job's own. No Apple event, no
  Accessibility permission. The rounds left the press out so that the measurement could not undo an arrangement.
- **The person's own front tab is starved too once another application covers Chrome** (157: 138 ms median, 20.0%
  at 250 ms or more; 158: 127 ms, 17.2%) (M). Chrome keeps a tab fast only while its window shows.
- **On macOS a click does not raise or restore the window**: the arrangement was unchanged after a click in 36 of
  36 passes (M). The cost A has on Linux is not there on macOS.

**What this does to the fix shapes.** A helps only while part of cua's window shows, and the person covering Chrome
with the application they work in ends that, for cua's window and for their own tabs alike. No arrangement of
windows that cua can make survives it. A is therefore a partial remedy: worth having when the person keeps the
browser in view, no help when they do not. What is left unmeasured is the tab-capture route (shape A's alternative
above), which acts on the priority and not on the window: it needs a run-owned build of the extension with the
`tabCapture` permission, measured with this same harness on the hosted runner under the covered arrangement.

### 2. Does the vendor's route take the focus on Linux as well?

**The vendor's lane cannot run on Linux; the focus is taken by Chrome itself, so the vendor's route does it too.**

- The parity harness's vendor lane is refused on Linux: `cua serve` does not serve the vendor host there
  (S: `src/runtime/launch.mjs:440-441`, `repl_host_refused`, retired by #115 after #135; M: the function called on
  this VM with `CUA_REPL_HOST=vendor` answers that refusal), and repl-parity names cua's own host "the only one Linux
  serves" (S: `scripts/repl-parity.mjs:58`).
- Measured instead, with none of cua's code in the route: Chrome for Testing 158.0.8127.36 without any extension,
  driven through its own DevTools port. A click (moved, pressed, released) in the own tab of a covered, unfocused
  window took the focus in 30 of 30 trials with focus emulation off and 30 of 30 with it on, and restored a minimized
  window 30 of 30 and 30 of 30. `Runtime.evaluate` and `mouseMoved` alone: 0 of 30 in every cell (M:
  `linux/focus-158`, 360 trials).
- So it is Chrome's answer to a CDP press, whoever sends it. The earlier 60 of 60 was measured below both services.
  The vendor's service sends a click as the same events: cua's click is a port of it (S:
  `src/browser-service/input.mjs:1-12`). That the vendor's route does the same on Linux is inferred from this; the
  vendor's host itself was not run (U).
- To measure the vendor's own lane: on Linux the retired host would have to be served again for a harness, against
  #135; on macOS, where it runs, the press does not raise the window on cua's route at all (above).

Parity on this point therefore holds: it is not a difference between cua's service and the vendor's, and a fix would
be cua's own improvement over both.

## Tab capture (ruling 1304)

Ruling 1304 took the two follow-up answers, registered the focus steal as #622, restated A as "helps only while part
of Chrome shows", and asked for tab capture to be measured: hosted macOS, a run-owned build of the extension, the
same rows as A's table.

**Chrome does not let the product start a tab capture, so there is nothing to measure under one.** The measurement
stopped at the first step, as the ruling says to.

- **What was asked, and how.** A run-owned build of cua's extension (the repository's `extension/` with the
  `tabCapture` and `offscreen` permissions, under a key made in the job; the owner's key was not read and nothing was
  packed) called `chrome.tabCapture.getMediaStreamId({targetTabId})` from its service worker, with no click of
  anybody's: the only way the product could ask (M: `macos/run-46288611309-cap`).
- **What failed.** Every request, 12 of 12: for the tab the host created, for the active tab of a window of cua's
  own, and for the tab in front, on 157.0.8103.78 and on 158.0.8127.36, and again after `chrome.action.openPopup()`
  from code, which opened the popup and changed nothing. Chrome's words: "Extension has not been invoked for the
  current page (see activeTab permission). Chrome pages cannot be captured." (M)
- **What Chrome requires.** The person's click on cua's toolbar button for that page, or the extension named on
  Chrome's command line: "Make sure either we have been granted permission to capture through an extension icon
  click or our extension is allowlisted" (S: `chrome/browser/extensions/api/tab_capture/tab_capture_api.cc:257-264`,
  the switch at `:117-121`, at 158.0.8127.36). A hosted run cannot give that click, and a click the job synthesized
  would be a route the product does not have.
- **What the person would see.** From the request: nothing. No prompt, no sharing indicator, no change to the page
  (M: the screenshots in that directory). From `chrome.action.openPopup()`: cua's popup open over their window.

### A and tab capture, side by side

| | A. A window of cua's own, the driven tab its active tab | Tab capture |
|---|---|---|
| Can the product start it? | Yes, with no click and no prompt: the extension already opens windows (`windows.create`, S: `extension/background.js`) | **No.** Chrome refuses until the person has clicked cua's toolbar button on that page (M: 12 of 12) |
| (i) a strip of its window showing | 158: 954 commands, 1.3 ms median, 0.15 s max, 0 at 250 ms or more, 0 at 1 s. 157: 1.4 ms, 0.12 s, 0, 0 (M) | not measured: no capture |
| (ii) the whole Chrome covered by another app's window | 158: 954, 128 ms, 2.7 s, 146 (15.3%), 4. 157: 131 ms, 4.4 s, 156 (16.4%), 6: starved (M) | not measured: no capture |
| (iii) minimized | 158: 954, 123 ms, 9.8 s, 140 (14.7%), 11. 157: 123 ms, 10.0 s, 131 (13.7%), 6: starved (M) | not measured: no capture |
| the person's own front tab in (ii) | 158: 954, 127 ms, 4.6 s, 164 (17.2%), 8. 157: 138 ms, 1.0 s, 191 (20.0%), 3 (M) | the same tab: nothing of cua's acts on it |
| What the person sees | One more Chrome window while a session has tabs. On macOS a click in it does not raise it (M: 36 of 36); on Linux it does (#622) | As it stands, nothing, because nothing starts. To use it at all: their click on cua's button in each tab the agent drives; Chrome's capture indicator on that tab (U: none could be produced); a permission added to the extension (U: whether Chrome asks again on the update) |
| Its own cost | None measured beyond the window | Not measurable. CPU while held and any change to the page: U |

**Where that leaves #610.** Nothing measured keeps cua's tab out of the background band once Chrome is covered or
minimized, except the launch flag the product cannot use: A stops at the cover, no per-tab CDP setting helps, and tab
capture cannot be started. What cua can do is narrower:

- **A**, for the time part of the browser shows (the owner's call, with the window as its cost).
- **D** on Linux (approved).
- **Expect the stall where neither helps**: with the machine busy and Chrome out of view, a command to cua's tab
  takes 0.12 s at the median and one in six takes 0.25 s or more, single ones up to 10 s and, loaded harder, past
  30 s (M, above). Limits and retries sized to that are a mitigation (shape E), and so is saying so to the model.
- Not measured, by source only: Chromium raises a tab's priority while it is audible (S: `components/
  performance_manager/priority/frame_audible_voter.cc`, present at both tags), which would mean sound and the
  speaker icon on the tab; and while Chrome's own built-in agent acts in it (S: `glic_actuation_priority_voter.cc`),
  which extensions are not offered. The second is an argument for asking Chromium for the same for a debugged tab.
