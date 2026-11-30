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
had in a Chrome for Testing.**

- **The tab cua opens for an agent has its renderer in the background band.** Under one CPU burner per core a
  command to it takes 0.12 s at the median where the tab in front takes 1.4 to 1.6 ms; 17% take 0.25 s or more, 1.5 to 2.8%
  take a second or more, and single commands took up to 11 s on 158 and 30 s on 157 (M: `macos/run-46276440406-ab2`,
  `-ab3`: 2028 commands per build). Loaded harder, command after command went unanswered at the measurement's 30 s
  limit, on 157 and on 158 (M: `macos/run-46242949467`, `-ab1`). The product gives a command 10 s and then detaches
  the tab (S: `src/chrome/host.mjs:70`, `:556-565`).
- **What 158 changed is a tab's first seconds.** The two builds in turn on the same runners, same load: a tab
  created just now and driven at once is fast on 157 (0 of 1440 commands at 250 ms or more, 6 of 6 passes) and
  starved from its first command on 158.0.8127.36 (292 of 1272, 6 of 6 passes; slowest 4.4 s) (M: `-ab2`, `-ab3`).
  A tab created minutes ago is starved alike on both. Corrected under ruling 1314: that grace is Chromium's loading
  voter, which is on only through the field-trial testing config a Chrome for Testing applies. A person's branded
  Chrome has it only if a field trial gives it; where it is off, a new tab is exposed from its first command on
  157 as on 158 (S, and M on Linux: "Why", below).
- **On an idle machine nothing stalls**, on 157.0.8103.78, 158.0.8127.36 or 158.0.8127.88, on macOS or Linux (M:
  `macos/run-46240028745`, `linux/157-product`, `158-product`, `158new-product`).
- **On Linux no command stalled for seconds at any load tried**, with Chrome allowed to lower its renderers too (M:
  `linux/*-cpu2`, `*-nice-cpu2`). What Linux has instead, on both builds, is a wait of up to one second for anything
  that needs a frame from such a tab: a click's `mouseMoved`, a mouse wheel (M: `linux/157-product`, `158-product`,
  `157-more`, `158-more`).

So #610's first question is answered: cua is affected, on every Chrome measured, and where the loading voter is
on 158 widens it from tabs that have been open a while to every tab from its first command.

One thing found later makes the answer larger where it applies (ruling 1314, at the end): everything above was
measured with the field-trial testing config a Chrome for Testing applies, and that config also keeps the
extension's own process out of the background band. With Chromium's code defaults that process is starved as
well, and every command is slow, 0.22 s at the median to the tab in front (M). One branded Chrome 158, read on
2026-11-30, is very likely in that second state, and at its lighter load a round trip to the extension took 3.5 ms
at the median (rulings 1330 and 1331, at the end); no command to a tab was timed there.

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
in the background band, priority 4, where the others sit at the foreground value, 20 on the hosted runner (M: every
hosted pass; about one renderer at 4 per created tab). The 4 is the band's value wherever it was read; the
foreground value is the machine's (another Mac showed 31 by default and 47 boosted; ruling 1330, at the end), so
these numbers are to be read as roles. Focus
emulation makes the page visible to itself; it does not make the process a foreground one. Chromium's performance
manager sets the process priority from the tab's real visibility (S: `components/performance_manager/
performance_manager_tab_helper.cc:385-389`, `decorators/frame_visibility_decorator.cc:166`,
`graph/policies/process_priority_policy.cc:28-52` at 158.0.8127.36), and `--disable-renderer-backgrounding` drops
that override (S: `content/browser/renderer_host/render_process_host_impl.cc:1449-1464`). With that flag, under two
burners per core, the created tab is as fast as the one in front on all three builds (M: `macos/run-46240028745`,
`run-46242949467`): the priority is the cause. This is #384's starvation; here it is measured per command, on both
versions, and without any load from a test suite.

**Why a new tab was spared on 157 and is not on 158: the loading voter, where the field-trial testing config is
applied** (found under ruling 1314; this paragraph said "U" before). Where `LoadingPageVoter` is on, a background
page holds a `kUserVisible` vote while it loads (S: `components/performance_manager/priority/
loading_page_voter.cc:62-72` at 158.0.8127.36). On 157 "loading" took in the time after the load, until the page has
been quiet for a second and a minute at most (S: 157.0.8103.78 `components/performance_manager/
execution_context_priority/loading_page_voter.cc:117-130`; `decorators/page_load_tracker_decorator.h:71-86`); on 158
it ends with the load (S: `loading_page_voter.cc:184-201`). Both of the voter's features are off in the code at both
tags (S: `components/performance_manager/features.cc:195-197`). `PMLoadingPageVoterV2` is on only through
`testing/variations/fieldtrial_testing_config.json`, which a build that is not Chrome-branded applies unless it is
started with `--disable-field-trial-config` (S: `components/variations/service/
variations_field_trial_creator.cc:143-155`), and a Chrome for Testing cannot be Chrome-branded (S: `build/config/
chrome_build.gni:81-82`). No run before ruling 1314's passed that switch, and the parity gate does not pass it, so
all of them ran with the voter on.

Read off the renderer on Linux, where `kBestEffort` is nice 5: with the config, 157 lowers a new background tab's
renderer 4.3 to 5.0 s after the tab is created and 158 at 0.44 s, as the load ends; with
`--disable-field-trial-config` both lower it at 0.43 to 0.45 s; the one feature alone brings the config's behaviour
back (M: `linux/prio-*`, three trials each; README, "Ruling 1314"). On macOS the voter's first form gives 158's
new tabs the grace back: 0 of 192 commands at 250 ms or more, against 57 of 192 without it (M:
`macos/run-46362740359-fr1`). So the grace is the testing config's. It is real
on a Chrome for Testing 157 and gone on 158. A branded Chrome has it only if a field trial turns the voter on, which
was not measured (U). The steady-state stall, which is what #610 is about, does not depend on it.

What was ruled out before stands: the priority code is the same at both tags (S: `performance_manager_tab_helper.cc`,
`frame_visibility_decorator.cc`, `child_process_launcher.cc` and `base/process/process_mac.cc` are byte-identical;
`process_priority_policy.cc` lost one early return), and the one frame-timing default that changed,
`UseDisplayRefreshRateForTimer`, set the other way on each build, changed nothing (M: `macos/run-46240028745`).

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
  on 157 falls inside the new tab's grace and on 158 does not (M for the grace). The grace's length is the loading
  voter's: until the page has been quiet for a second after its load, a minute at most (S; about 4 s on an idle
  Linux VM, M: `linux/prio-v157-default`). The gate's Chrome is a Chrome for Testing, so it has the voter.
- The gate's own logs agree: on image 20261123.0526.1, first attempts with 158.0.8127.36 failed in four runs, and
  the 18 first attempts since the pin to 157.0.8103.78 all passed (M: the jobs' logs, read 2026-11-29; README).

## Fix shapes (the ruling is the coordinator's; nothing is built)

| shape | measured on 158 | cost to the person's browser | open |
|---|---|---|---|
| **A. A window of cua's own; the tab being driven is its active tab** | macOS under load: 0 of 2028 commands at 250 ms or more, at most 116 ms, beside a created tab at 0.12 s a command; 0 of 80 at load 37 to 124 (M: `-ab2`, `-ab3`, `-ab1`, cell `win2`). Linux: full frame rate and a 2 ms `mouseMoved` in the active tab of a covered and of a minimized window (M: `linux/158-product`). | One more Chrome window while a session has tabs; gone with them. **On Linux a click in it raises it and takes the keyboard focus, and restores it if minimized** (M: 60 of 60 rounds, both builds). | U on macOS: the window fully covered or minimized (see below); whether a click raises it. What was measured is a window's own tab that the session claimed, behind a second window as macOS cascades it. |
| B. Bring the tab to the front of the person's window (`Page.bringToFront`) | macOS under load: `Runtime.evaluate` 1.0 to 1.2 ms from about 100, `mouseMoved` 5 to 11 ms, 121 to 122 frames (M: `-ab2`, `-ab3`, `abfix-v158`). Linux: full frame rate (M). | **Takes the tab the person is looking at** (M on Linux: the window's title became the agent's tab). Against the design's line 176. | |
| C. A per-tab CDP setting: `Page.setWebLifecycleState {state: "active"}`, focus emulation again, `DOM.enable` + `Overlay.enable`, a 16×16 screencast kept running, a screenshot per action | macOS under load: none helps; `Runtime.evaluate` stays at 35 to 214 ms, where the tab in front takes 1 to 2, and the renderer in the background band (M: `abfix-v158`, two runners). | none | Ruled out for macOS. |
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
- **How long 157 spares a new tab** (settled under ruling 1314, by the source: until the page has been quiet for a
  second after its load, a minute at most; see "Why").
- **The Chromium change between 157.0.8103.78 and 158.0.8127.36** (found under ruling 1314: the loading voter
  stopped counting the time after a load; see "Why").
- **A person's branded Chrome** was not measured; Chrome for Testing of the same versions was. Branded Chrome takes
  field trials, which can set these features differently (U). One of them is now named: the loading voter, on in
  every run here and off in the code's defaults. Whether a person's Chrome spares a new tab at all, on any
  version, is that field trial's decision. A second one is the vote that keeps an extension's own process up
  (`ExtensionServiceWorkerVoter`): without it the whole route is slow under the runner's load (ruling 1314, at the
  end). One branded Chrome 158 was read since, on 2026-11-30: the process that very likely hosts cua's worker was
  in the background band, and a round trip to it took 3.5 ms at the median under a lighter load (rulings 1330 and
  1331, at the end). No command to a tab was timed there.
- **Resolution.** A cell here holds 60 to 2028 commands. A stall rarer than about one command in a thousand on an
  idle machine would not show.
- **Occlusion on Linux:** the tab of a fully covered window read `hidden` without focus emulation, so Chrome saw the
  cover on Xvfb with openbox (M); which code does that on X11 was not read (U).

## The pin and the gate

- The pin to 157 stays until the product keeps its tab out of the background band. With A built, the ticket's own
  test applies: the gate on the current stable build, green without reruns. On 157 the gate passes because of the
  new tab's grace, not because the product is unaffected: a case that drives one tab for long enough would stall on
  157 too (M: the tab created minutes ago).
- That grace is the field-trial testing config's (ruling 1314; "Why", above). The pin holds for the gate, whose
  Chrome for Testing applies the config on every run. It is no statement about a person's Chrome, where the
  loading voter is on only by field trial.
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
  The limits are sized in "Limits (ruling 1305)" below.
- Not measured, by source only: Chromium raises a tab's priority while it is audible (S: `components/
  performance_manager/priority/frame_audible_voter.cc`, present at both tags), which would mean sound and the
  speaker icon on the tab; and while Chrome's own built-in agent acts in it (S: `glic_actuation_priority_voter.cc`),
  which extensions are not offered. The second is an argument for asking Chromium for the same for a debugged tab.

## Limits (ruling 1305)

Ruling 1305 asked for the browser service's time limits to be sized from the measured stalls, so that a covered or
minimized Chrome on a busy Mac reads as slow and not as failed. This is a proposal: nothing is built, and no run was
added. Every number is computed from rows already committed, by `limits.py` in the evidence directory (its output is
`limits.md`). Line numbers are origin/main's at 132689873; the route's files (`src/browser-service`, `src/chrome`,
`extension`, `src/cua-api`, `src/repl-host`, `src/mcp`) are the same there as at this branch's base (S: `git diff
bf594e1e7 origin/main` is empty for them).

"Hidden" below is a tab whose renderer Chrome keeps in the background band: the tab the host creates, and the active
tab of a window that is fully covered or minimized. The rows: 17,412 commands to hidden tabs under one CPU burner per
core (M: `macos/run-46283159073-arr1` to `-arr3`, `run-46276440406-ab2`, `-ab3`), 399 under harder load (M:
`run-46242949467`, `run-46276440406-ab1`), and 9,780 to the tab in front under the same one burner per core.

### The position

**The 10 s limit is not where a hidden tab fails today. Three smaller ones are, and one of them is not a number.**

- **An action's 3 s also pay for readying Chrome.** A click at a point has 3 s for its three input events (S:
  `src/browser-service/input.mjs:27`, `:183-204`), and the first action of a task spends the same 3 s on attaching
  first. On a hidden tab that ends 72 of 5,472 clicks at a point (1.3%), 85 of 2,736 first clicks of a task (3.1%)
  and 81 of 1,644 first locator clicks of a task (4.9%) (M: `limits.md`, the actions table).
- **Typing key by key has 5 s for the whole string, whatever the caller asks** (S: `actions.mjs:438`). A character
  is three commands; ten characters end at the limit 340 times in 540 (63%), twenty 270 times in 270 (M).
- **A limit that runs out detaches the debugger.** Every budget is handed to the host as the command's own limit,
  and the host detaches the tab when it expires unless the call asked to keep it (S: `src/chrome/host.mjs:560-564`,
  `src/browser-service/cdp.mjs:277-284`). A click's events, key events, a navigation's and a screenshot's calls do
  not ask, and neither do the object releases the service sends with a limit of 100 ms: of the 13,440 measured
  commands that need no frame, 10,407 took 100 ms or more (77%) (M). The next action then attaches again, on the
  same starved tab.

**Proposed: time Chrome apart from the page, for every tab, and let only the host's own limit detach.**

- The page keeps its numbers: 3 s for an action, 5 s for typing key by key, 10 s for a load. They are the vendor's,
  and a selector that is not there still fails after 3 s.
- Chrome gets its own: 20 s to be made ready (attach, a document's first use of the locator engine), 15 s for a
  click's events, 10 s more for a locator command already sent when its 3 s end, 20 s for a screenshot, and 25 s for
  any action in all, so that the action's own sentence comes before the cell's 30 s.
- The host's own per-command limit goes from 10 s to 20 s, and it alone detaches.

What that does to whole actions, their commands taken as that many measured commands in a row to a hidden tab (M:
`limits.md`; what it leaves out is under "Not verified"):

| action on a hidden tab, one burner per core | commands | ended by a limit today | with the proposed limits |
|---|---|---|---|
| click at a point | 3 | 72 of 5,472 (1.32%, one in 76) | 5 (0.09%, one in 1,094) |
| click at a point, first in a task | 6 | 85 of 2,736 (3.11%, one in 32) | 2 (0.07%, one in 1,368) |
| locator read (`count`, `isVisible`, `textContent`) | 1 | 56 of 16,440 (0.34%, one in 294) | 4 (0.02%, one in 4,110) |
| locator read, first in a task and a document | 7 | 89 of 2,304 (3.86%, one in 26) | 4 (0.17%, one in 576) |
| locator click | 4 | 61 of 4,110 (1.48%, one in 67) | 3 (0.07%, one in 1,370) |
| locator click, first in a task and a document | 10 | 81 of 1,644 (4.93%, one in 20) | 3 (0.18%, one in 548) |
| screenshot | 5 | 7 of 3,288 (0.21%): a command at the host's 10 s | 2 (0.06%, one in 1,644) |
| `goto`, up to the navigation | 5 | 17 of 3,288 (0.52%, one in 193) | 7 (0.21%, one in 470) |
| `pressSequentially`, 5 characters | 15 | 70 of 1,092 (6.4%, one in 16) | 3 (0.27%, one in 364) |
| `pressSequentially`, 10 characters | 30 | 340 of 540 (63%) | 6 (1.1%, one in 90) |
| `pressSequentially`, 20 characters | 60 | 270 of 270 | 7 of 270 (2.6%, one in 39) |

The price is in part 4: an action that will fail takes up to 25 s to say so where it takes 3 to 10 s today. Under the
harder load, where a fifth of the commands had no answer in 30 s, no limit helps, and these make the failure slower.

### 1. Today's limits

Corrections to the ruling's list first (S, each line re-read):

- `backend.mjs:376` (`timeoutMs: 4000`) is not an observation's limit. It bounds the handler that runs at a task's
  end and detaches the task's tabs.
- `exports.mjs:30` (`observationTimeoutMs: 4000`) is the YouTube transcript's wait, inside the page, for the caption
  request (`:216`).
- `index.mjs:195` (`timeoutMs: 12000`) bounds the hook that adds browser notifications after a cell (`:196-201`). It
  is not a command's limit.
- An observation, as the facade has it, is `getAXState`, `getScreenshot` and `getAXStateAndScreenshot` (S:
  `src/cua-api/bind-tab.mjs:15-32`): a DOM snapshot with the action budget of 3 s, and a screenshot with no budget
  of its own.
- `HOST_CDP_TIMEOUT_MS`, `DEFAULT_CDP_TIMEOUT_MS`, `BACKEND_INFO_TIMEOUT_MS` and `LOAD_MS` are as the ruling has
  them. `BACKEND_INFO_TIMEOUT_MS` bounds discovery's `getInfo` only (`backend.mjs:437-441`) and no command to a tab.

Every limit on the way from a facade call to Chrome's reply and back (S; paths under `src/browser-service/` unless
they say otherwise):

| limit | where | today | what it bounds, and what happens when it runs out |
|---|---|---|---|
| the host's per-command limit | `src/chrome/host.mjs:70`, used `:543`, `:555` | 10 s, or the `timeoutMs` the command carries | The host detaches the tab unless the call carries `preserveDebuggerOnTimeout` (`:560-564`), then answers `Timed out after <n>ms waiting for CDP command <method>.` (`:565`) |
| the extension | `extension/background.js:332-340` | none | It hands the command to `chrome.debugger.sendCommand` and ignores `timeoutMs` (`host.mjs:57`); its own timers are the connection's |
| the service's wait for the host, no budget | `backend.mjs:27`, `:28`, `:242-246` | 10 s + 1 s | The same sentence, the command not sent again |
| the service's wait, with a budget | `budgets.mjs:47-51`, `cdp.mjs:53-54`, `:277-284`, `backend.mjs:103` | what is left of the budget, at least 1 ms | The service stops waiting; the host, given the same number as the command's limit, detaches unless the call keeps the debugger |
| which calls keep the debugger | `selectors.mjs:343-345`, `injected.mjs:131-133`, `evaluate.mjs:375`, `screenshot.mjs:131`, `cdp.mjs:207`, `waits.mjs:70`, `wheel-scroll.mjs:119`, `downloads.mjs:43`, `clipboard-bridge.mjs:215` | locator commands, the script of `playwright.evaluate`, `Page.captureScreenshot`, raw CDP, the network-idle wait, the wheel's probe, the releases of paused requests, the removal of a stranded clipboard | Everything else detaches: input events (`input.mjs:194`, `:207-215`, `keyboard.mjs:342`, `:352`), navigation (`navigation.mjs:89`, `:110`), a screenshot's other calls, the attach's setup (`cdp.mjs:643`, `:657`, `:661`), the releases below |
| the attach request | `backend.mjs:262`; the host's `host.mjs:471-494`, `:269-272` | none of its own; a caller's budget races it (`cdp.mjs:267`) | The host waits up to 1.5 s for its page guard (`host.mjs:72`, `:256-265`), then for `debugger.attach` without a limit |
| the default action budget | `budgets.mjs:19-21` | 3 s; the caller's `timeoutMs` up to 120 s | Each phase of a locator action gets a fresh one (`actions.mjs:37`, `:40`, `:266-267`, `:341`, `:359-361`); `count` and `isVisible` always 3 s (`reads.mjs:33`); the snapshot (`snapshot.mjs:131`); `playwright.evaluate` (`evaluate.mjs:407`); the load-state and URL waits (`waits.mjs:165`, `:179`) |
| a click's budget | `input.mjs:27`, `:183-204`, `:304-310` | 3 s, fixed for a click at a point (the facade sends none: `src/cua-api/browser-client.mjs:3878-3891`) | One budget for the cursor's acknowledgment, the three input events and the wait for a load the click starts |
| the wait to see a load start | `cdp.mjs:29`, `:407-446` | 250 ms, then what is left of the click's budget | Ends quietly; the click does not fail on it |
| the gap between a locator's attempts | `selectors.mjs:39`, `:413-431` | 100 ms | `Timed out after <budget>ms waiting for selector <sel>: <the last failure>` (`:425`) |
| typing key by key | `budgets.mjs:19`, `actions.mjs:438`, `:31` | 5 s for the whole string, whatever the caller asks; 50 ms between characters | The key event's timeout sentence, part of the text typed |
| a load | `budgets.mjs:20`; `navigation.mjs:70`, `:83`; `input.mjs:295`, `:228` | 10 s: `goto` (the facade sends no budget: `browser-client.mjs:5267-5282`), a paste or typed text, a listed node's point | `Timed out waiting for tab <id> to navigate to <url>.` (`navigation.mjs:106`) |
| a screenshot | `screenshot.mjs:14-16`, `:60-64`, `:130-133` | 2 s for a fresh screencast frame, then 5 s for `Page.captureScreenshot`; its other calls (`:21`, `:73`, `:86`, `:89`, `:122`) have no budget, so the host's 10 s each | No frame in 2 s falls back to the capture. The 2 s for device mode is not reachable: the one caller asks for `css` (`:140`) |
| raw CDP | `rawcdp.mjs:22`, `:143` | 3 s, or the caller's | The host's sentence; the debugger kept |
| object releases after a command | `evaluate.mjs:34`, `:395`, `:400`; `paste.mjs:287`, `:318`, `:433`; `visible-dom.mjs:24`, `:401`, `:416` | 100 ms, 100 ms, 500 ms | The failure is swallowed, the tab is detached. The same releases at `injected.mjs:246`, `selectors.mjs:548` (100 ms), `wheel-scroll.mjs:121` (1 s) and `actions.mjs:453` (500 ms) keep the debugger |
| the wheel | `wheel-scroll.mjs:118`, `:125`, `:150`, `:148` | 3 s for the probe, 3 s for the effect; the wheel event itself has no budget | |
| paused document responses | `downloads.mjs:51` | 3 s, three times | |
| after a failed locator action | `src/cua-api/browser-client.mjs:3082-3102` | 1 s | The client reads the matches for the error's diagnostics, with `evaluateAll`, which ends in the 100 ms release above (`evaluate.mjs:357`) |
| the client's own timeout field | `browser-client.mjs:5890-5895` | sent with every command | Nothing in the service, the REPL host or the MCP server reads `client_timeout_ms` |
| a `js` cell | `src/repl-host/tools.mjs:21`, `:72`, `:163` | 30 s, or the model's `timeout_ms` (no maximum) | `js execution timed out; kernel reset, rerun your request` (`src/repl-host/supervisor.mjs:111`): the kernel's bindings are gone |
| a task's end | `backend.mjs:376`, `:307-320`; `session.mjs:63`, `tabs.mjs:69` | 4 s | Every tab of the task is detached, so the first command to a tab in each task attaches again |
| waits for the person or the page | `budgets.mjs:19-20`: dialog 60 s, download and file chooser up to 120 s | | Not Chrome's replies; not sized here |

The service cannot read whether a tab is hidden from the page: under its focus emulation every tab said `visible`
and focused, covered and minimized ones too (M: 108 of 108 readings in `macos/run-46283159073`'s covered and
minimized passes on 158). Nothing in the service, the host or the extension reads `visibilityState`.

### 2. How an action maps onto them

Commands to a tab that is already attached, in the order sent (S: the lines named; the counts are of the main frame,
an element in an out-of-process frame adds commands for each frame crossed, `actions.mjs:284-320`):

| action | CDP commands | its budget today |
|---|---|---|
| `tab.cua.click({x, y})` | 3: `Input.dispatchMouseEvent` moved, pressed, released, after one request to the host for the cursor (`input.mjs:193-198`) | 3 s for all of it |
| `locator.count()`, `isVisible()`, `textContent()` | 1 `Runtime.evaluate`; again every 100 ms while the element is not ready (`injected.mjs:156-193`) | 3 s |
| `locator.click()` | 4: one `Runtime.evaluate` that finds the element and waits two to ten frames in the page for it to hold still (`actions.mjs:57-95`, `:263-269`), then the click's 3 | 3 s to find and aim, then a fresh 3 s for the click; 1 s more for diagnostics when it fails |
| `locator.pressSequentially(text)` | 1, then 3 a character: a focus check and a key down and up (`actions.mjs:440-449`) | 5 s for the whole |
| `playwright.evaluate(script)` | 1; with a locator a few more, the last a release at 100 ms that does not keep the debugger (`evaluate.mjs:304-335`, `:399-401`) | 3 s, or the caller's |
| `tab.screenshot()` | 5: `Runtime.evaluate` (the pixel ratio), `Page.getLayoutMetrics`, `Page.startScreencast`, then after a frame `Page.stopScreencast` and `Page.screencastFrameAck` (`screenshot.mjs:19-24`, `:58-100`, `:120-126`) | none for the whole; 10 s a command |
| `getAXStateAndScreenshot()` | 1 (the snapshot) beside the screenshot's 5 (`bind-tab.mjs:25-28`) | 3 s for the snapshot |
| `tab.goto(url)` | 5: `Runtime.evaluate`, `Page.enable`, `Page.getFrameTree`, `Page.navigate`, then `Fetch.continueResponse` for the paused document (`navigation.mjs:78-129`) | 10 s for the commands and the load |
| first use of a tab in a task | the attach request, then `Emulation.setFocusEmulationEnabled`, then `Page.enable` and `Target.setAutoAttach`, with `Runtime.enable` and `Fetch.enable` beside them: 3 commands deep, 5 in all (`cdp.mjs:596-667`, `:139-142`, `:577-581`) | the budget of the action that needed the tab |
| a locator's first use in a document | 3 more: `Page.getFrameTree`, `Page.createIsolatedWorld`, and a `Runtime.evaluate` that installs the locator engine, 301,595 bytes (`injected.mjs:197-240`) | the same |

So the first locator click of a task is about 10 commands, 7 of them inside the first 3 s. A detach puts the next
action back there: the service attaches again once (`cdp.mjs:286-289`) and forgets the tab's locator worlds
(`injected.mjs:119`).

How a command's stall adds up, as the sum of k measured commands in a row to one hidden tab (M: `limits.md`; blocks
do not overlap; the stalls come in runs, which sums of real neighbours keep and independent draws would not):

| k | blocks | median | p95 | p99 | 3 s or more | 10 s or more | 15 s or more | 20 s or more | 25 s or more |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 16,440 | 0.12 s | 0.40 s | 1.1 s | 0.34% | 0.05% | 0.02% | 0.01% | 0.01% |
| 3 | 5,472 | 0.44 s | 0.95 s | 4.3 s | 1.32% | 0.22% | 0.09% | 0.04% | 0.02% |
| 4 | 4,110 | 0.60 s | 1.3 s | 5.3 s | 2.00% | 0.36% | 0.17% | 0.05% | 0.02% |
| 5 | 3,288 | 0.76 s | 1.6 s | 6.8 s | 2.46% | 0.52% | 0.18% | 0.06% | 0.03% |
| 7 | 2,304 | 1.1 s | 2.3 s | 7.4 s | 3.86% | 0.69% | 0.39% | 0.17% | 0.13% |
| 10 | 1,644 | 1.6 s | 3.8 s | 11.2 s | 6.20% | 1.16% | 0.61% | 0.43% | 0.12% |
| 30 | 540 | 4.8 s | 11.8 s | 26.5 s | 100% | 7.04% | 2.78% | 1.48% | 1.11% |

Single commands against a limit (M: all 17,412): 3 s or more 59 (one in 295), 5 s 35, 10 s 9 (one in 1,935), 13 s 4,
15 s 3, 20 s 2, 30 s 1. The tab in front, same load: commands that need no frame at most 97 ms (7,680), those that
wait for a frame at most 632 ms (2,100), eight in a row at most 278 ms (480).

### 3. The proposed limits

| limit | where | today | proposed | reason, from the rows |
|---|---|---|---|---|
| what an expired limit does to the debugger | `src/chrome/host.mjs:560-564`, `cdp.mjs:282` | detaches, unless the call keeps it | only the host's own limit (next row) detaches; a limit that comes from a caller's budget never does: the rule #168 made for locators (`selectors.mjs:340-342`), for every call | A release at 100 ms meets a command that takes 100 ms or more 77% of the time (10,407 of 13,440); one at 500 ms, 2.4% (319). A click that runs out of its 3 s leaves the tab detached. After a detach the next action is the 6 or 7 commands of a first use: 3.1 to 3.9% of those spend 3 s |
| the host's own per-command limit | `src/chrome/host.mjs:70`; `backend.mjs:27` (the 1 s of `:28` stays) | 10 s | **20 s** | 10 s leaves 9 commands of 17,412 over it (one in 1,935), each a detach; 20 s leaves 2. Not 30 s: it would tie with the cell and the cell's sentence would win |
| readying Chrome: the attach and its setup, a document's first use of the locator engine | `cdp.mjs:267`, `:596-667`; `injected.mjs:197-240`; `backend.mjs:262` | inside the action's budget (3 s); the attach request itself unbounded when the caller has no budget | a budget of its own, **20 s**, spent before the action's starts; the attach request bounded by it | Six commands in a row reach 3 s 3.11% of the time and 20 s 0.15%. Every task detaches its tabs at its end, so each task's first action pays this |
| a locator command already sent when its budget ends (finding an element, a read, the snapshot) | `budgets.mjs:47-51`, `backend.mjs:103`; `selectors.mjs:413-431` | abandoned at the budget | the budget still decides when no further attempt starts; the one already sent is waited for up to **10 s** more | One command takes 3 s or more 59 times in 17,412 and 13 s or more 4 times. On a tab that shows, an attempt answers in milliseconds, so a missing element fails at 3 s as now. Not for the script of `playwright.evaluate`: how long it runs is the page's, and its budget the caller's |
| a click's events | `input.mjs:27`, `:183-204`; `actions.mjs:359-361` | 3 s for the cursor, the three events and the load wait | **15 s** for the cursor and the events; the wait for a load the click starts keeps its 3 s | Three in a row reach 3 s 72 times in 5,472 and 15 s 5 times. Of 9 presses answered after 3.6 to 27.6 s, the 8 whose page could be read afterwards had the click 7 times: today's limit calls clicks failed that then land. The vendor names 10 s here and its own clamp cuts it to 3 (`input.mjs:26`) |
| typing key by key | `budgets.mjs:19`, `actions.mjs:438` | 5 s for the whole | the 5 s keep bounding the field's readiness; the characters run until the action's 25 s | A character costs 0.44 s at the median (three commands). Ten characters: 340 of 540 over 5 s, 6 over 25 s. Twenty: 270 of 270, and 7 |
| an action in all | new | none: phases add up, and a screenshot's commands | **25 s** when the caller named no budget; the caller's budget plus 22 s otherwise | So that one action ends with its own sentence before the cell's 30 s. Ten commands in a row reach 25 s 0.12% of the time |
| a screenshot | `screenshot.mjs:21`, `:73`, `:86`, `:89`, `:122` | no budget: the host's 10 s a command, each a detach | **20 s** for the whole; the 2 s for a frame and the capture's 5 s as they are, inside it | Five in a row: one of them at 10 s or more 7 times in 3,288; their sum at 20 s or more twice |
| `goto` | `budgets.mjs:20`, `navigation.mjs:83-90` | 10 s for three commands, the navigation and the load | the three commands on the 20 s for readying Chrome; the page's 10 s from `Page.navigate`; 25 s in all | 17 of 3,288 end before the navigation today, 7 then. The load itself is not in the rows (U) |
| raw CDP | `rawcdp.mjs:22` | 3 s by default | **10 s** by default | One command: one in 295 over 3 s, one in 1,935 over 10 s. It keeps the debugger already |
| the releases | `evaluate.mjs:34`, `paste.mjs:287`, `visible-dom.mjs:24` | 100 ms, 100 ms, 500 ms | unchanged, and kept from detaching by the first row | Waiting longer for a release would add to every action; the release still runs in the page after the service stops waiting |
| everything else | `budgets.mjs:19-21`, `selectors.mjs:39`, `screenshot.mjs:14-15`, `host.mjs:72-76`, `backend.mjs:31`, `:376`, `index.mjs:195`, `exports.mjs:30`, `src/repl-host/tools.mjs:21` | | unchanged | They time the page, the person, or something that goes ahead when the wait ends |

**For every tab, not for hidden ones.** `visibilityState` cannot be the switch: the service's own focus emulation
makes every tab read `visible` (M, above). What the extension knows (the tab is not its window's active one, the
window is minimized) is close to every tab cua opens, and misses a Chrome covered by another app's window, where the
person's own front tab was starved as well (M: the follow-up). And hidden is not the condition: on an idle Mac a
hidden tab's commands did not stall (M: `macos/run-46240028745`). A longer limit binds only when Chrome is slow,
whatever made it slow, and a tab that shows never comes near these (M: at most 97 ms a command, 632 ms with a frame).
The cost on a tab that shows is one case: a page whose main thread is busy for seconds, or a stuck debugger, is
reported after 13 to 25 s where it is reported after 3 to 10 s today. If a switch is wanted anyway, the one that can
be built is the tab's own recent reply time (the median command takes 2 ms in front and 113 ms hidden under load);
it is not needed for these numbers.

**What still fails, and with which sentence.** All of them are today's sentences; the numbers in them move.

- At one burner per core, the tail in the table at the top: between one action in 470 and one in 4,100, and typing
  ten characters key by key one time in 90.
  - Chrome not ready in 20 s, or a click's events not through in 15 s: `Timed out after <n>ms waiting for CDP
    command <method>.` (`backend.mjs:244`), `n` what was left of that budget. From a locator the client adds
    `waiting on click for selector <sel>` and its diagnostics (`browser-client.mjs:2694`, `:3103-3111`).
  - A locator command past its budget and 10 s more: `Timed out after 3000ms waiting for selector <sel>: Timed out
    after <n>ms waiting for CDP command Runtime.evaluate.` (`selectors.mjs:425`).
  - The action's 25 s between two commands: `CDP operation exceeded its deadline before command dispatch`
    (`errors.mjs:34`).
  - A command with no budget at 20 s: `Timed out after 20000ms waiting for CDP command <method>.`, and the tab is
    detached; the next command attaches again.
- Under the harder load nothing covers it: 159 of 351 commands took a second or more, 85 took 10 s or more, and 75
  had no answer in 30 s (M). There an action ends at its 25 s where it ends at 3 s today, and a cell with two such
  actions ends at the cell's limit with `js execution timed out; kernel reset, rerun your request`, the kernel's
  bindings lost. That is the proposal's cost, and the reason for 25 s and no more.
- Typing key by key past about 45 characters: at half a second a character and 50 ms between them, the string does
  not fit in 25 s at the median. `fill` and `tab.cua.type` send the text in a few commands.
- One sentence is worth adding, and is a separate decision because it changes a vendor sentence that parity cells
  may hold: a timeout of a command that was sent should say so, as `playwright.evaluate` does already ("The script
  was sent to the page once and may have run there; it was not run again.", `evaluate.mjs:36-37`). A press answered
  late had landed 7 times in 8 (M); a model that reads "timed out" clicks again.
- Linux needs none of this: its hidden tabs wait up to a second for a frame and no command stalled for seconds (M).

### 4. What a person waits in the worst case

The longest an action can take before it fails, where it would otherwise have succeeded slowly (S for today's,
arithmetic for the proposed):

| action | today | proposed |
|---|---|---|
| `tab.cua.click({x, y})` | 3 s, the tab detached | 15 s, and 3 s more if the click starts a load; 25 s when it is the tab's first use in the task |
| `locator.count()`, `isVisible()`, `textContent()`; `getAXState()` | 3 s | 13 s; 25 s at a first use |
| `locator.click()` | 6 s (3 s to find and aim, 3 s to click), 12 s through an out-of-process frame, and 1 s of diagnostics | 25 s, and the same 1 s |
| `locator.pressSequentially(text)` | 5 s, part of the text typed | 25 s, part of the text typed |
| `playwright.evaluate(script)` | 3 s, or the caller's | the same once the tab is ready; up to 20 s more at a first use |
| `tab.screenshot()`, `getScreenshot()`, `getAXStateAndScreenshot()` | no limit of its own: five commands at 11 s each and a capture at 6 s, more after each detach; in practice the cell's 30 s and a reset kernel | 20 s; 25 s at a first use |
| `tab.goto(url)` | 10 s | 25 s: up to 20 s before the navigation, the page's 10 s, 25 s in all |
| a key press, a mouse move, a wheel (no budget today) | 11 s a command | 21 s a command, 25 s the action |
| raw CDP (`tab.cdp.send`) | 3 s, or the caller's | 10 s, or the caller's |
| the cell | 30 s, or the model's `timeout_ms` | the same |

On a tab that shows none of these waits happens unless the page or the debugger is stuck: its commands answer in
under 0.1 s, under 0.7 s with a frame (M).

### Not verified

- **The trials are measured commands in a row, not the service's own.** A round here is a small `Runtime.evaluate`,
  three DOM calls and a click's events. The service's own heavier commands were not timed on a hidden tab: the
  301,595-byte install, the in-page wait for frames, the attach request with its page guard, a detach. The "first
  in a task" rows count the three setup commands and not the attach request (U; they understate today and the
  proposal alike).
- **Whether a click abandoned at its budget still lands once the host has detached the tab** (U). Measured is the
  other half: with the debugger kept, a press answered late had landed 7 times in 8. A run that reads the page's
  click counter after a press given a 3 s limit would settle it.
- **What a command the service stopped waiting for does to the next one** (U). It stays in Chrome's queue for that
  tab, with the debugger kept as with it detached; locator commands have left theirs there since #168. Whether a
  re-attach gets past it sooner than the next command would was not measured.
- **A page's load in a starved renderer** (U): the rows hold commands, not loads, so `LOAD_MS` is not sized here.
- **One load level.** The numbers are one burner per core on a 3-core hosted runner, and one harder level. A
  person's Mac between idle and that is not in the rows.
- **Which parity cells hold a limit's number or sentence** was not read; the 3 s, 5 s and 10 s that the vendor's
  sentences name do not change, the click's 3 s (the vendor's 10 s clamped) does.
- **A release is taken to be a command that needs no frame**; `Runtime.releaseObject` itself was not among the
  commands measured (U).

## Ruling 1314: Chrome's own agent, a vote measured, Chromium's defaults, and a route found

Ruling 1314 had a feature request to Chromium drafted from this evidence. It is a draft and has not been filed.
Reading Chromium for it settled what 158 changed ("Why", above), and one hosted macOS run measured the four things
below (M: `macos/run-46362740359-fr1`; the README's "Ruling 1314" has every table). One runner, one burner per core,
240 commands a cell, Chrome for Testing 158.0.8127.36 unless it says 157. Chromium's references are at tag
158.0.8127.36.

**What Chromium gives the tab its own agent acts in.** Two things: a visible-capturer count on the tab, and a
priority vote whose comment says why, "This will prevent the priority of the tab from dropping to BestEffort when
it's not visible" (S: `chrome/browser/actor/actor_task.cc:973-988`). The vote is `kUserVisible` for a tab in the
background (S: `components/performance_manager/priority/glic_actuation_priority_voter.cc:112-130`). A DevTools
session gets the first of the two when it asks for focus emulation, as cua's service does at attach (S:
`content/browser/devtools/protocol/emulation_handler.cc:1051-1067`), and never the second: no voter reads a
DevTools session (S: `components/performance_manager/performance_manager_lifetime.cc:71-147`), and on Linux a
session with focus emulation moved none of 24 lowered renderers (M: `linux/prio-*`). That is #610's cause on macOS in
one line: the page is made to paint and to say it is visible, in a process the system has been told to suppress.
The request drafted is the missing half: a `kUserVisible` vote while a session has focus emulation on.

**A vote is enough (M).** A tab whose load never ends keeps the loading voter's `kUserVisible` vote for as long as
that voter votes for it. In the same pass and under the same load as two plain background tabs:

| pass | the tab with the vote | the two without | new tabs (churn) |
|---|---|---|---|
| 158 with the voter's first form (`--enable-features=PMLoadingPageVoter`) | 2.2 ms median, at most 53 ms, 0 of 240 at 250 ms or more | 124 and 129 ms, 44 and 49 of 240 | 1.7 ms, 0 of 192 |
| 157 | 1.1 ms, at most 54 ms, 0 of 240 | 126 and 182 ms, 45 and 66 of 240 | 1.3 ms, 0 of 192 |
| 158 | no vote for it: 133 ms, 50 of 240 | 128 and 126 ms, 41 and 44 of 240 | 202 ms, 57 of 192 |

The voted tab's renderer had the foreground task role (`ps` priority 20 on this runner); the others the background
role with the suppression policy active (priority 4, the background band); all of them said `visible` and focused.
At this tag a `kUserVisible`
priority is applied as `kUserBlocking` unless the feature `UserVisibleProcessPriority` is on, which it is not, in
the code or in the testing config (S: `content/browser/renderer_host/render_process_host_impl.cc:1284-1287`,
`:6112-6117`). So the middle level itself, a background role without suppression, was in use nowhere and is not
measured (U). The same run confirms the grace on macOS as the loading voter's: its first form gives 158's new tabs
back what 157's have. Why 158's own form cast no vote for the never-loading tab here, as it did on Linux through
the DevTools port and as 157's did in this run, was not established (U). The harness navigates through
`chrome.debugger`, which Chromium counts as started by the extension and not by the browser (S:
`chrome/browser/extensions/api/debugger/debugger_api.cc:1132-1138`), and the voter in this form wants the load
started by the user or the browser; but 157 has that rule too (S: 157,
`components/performance_manager/execution_context_priority/loading_page_voter.cc:143-157`) and voted, under the
same config and harness. What 158 adds is that a background page gets no vote while a load in an active tab is
under 30 s old (S: `components/performance_manager/priority/loading_page_voter.cc:214-218`,
`loading_page_voter.h:50`).

**With Chromium's own defaults the extension itself is starved (M, and new for #610).** Started with
`--disable-field-trial-config`, the process that hosts cua's extension's service worker, through which every
command passes, is in the background band like a background tab's (`ps` priority 4), and every command is slow, to
the tab in front too:

| | the extension's process | tab in front | a background tab |
|---|---|---|---|
| 158, `--disable-field-trial-config` | background band (priority 4) | 222 ms median, 56 of 144 at 250 ms or more, slowest 2.3 s | 415 to 421 ms, 391 of 418 |
| 157, `--disable-field-trial-config` | background band (priority 4) | 221 ms, 54 of 133, slowest 5.1 s | 410 to 422 ms, 348 of 384 |
| either, as every earlier run | foreground (priority 20 on this runner) | 1.3 to 2.5 ms, 0 of 240 | 126 to 128 ms |

What keeps that process up in every other run here is another vote, `ExtensionServiceWorkerVoter` (S:
`components/performance_manager/priority/extension_service_worker_voter.cc:17-29`): off in the code (S:
`components/performance_manager/features.cc:324`), on through the testing config. So every number in this document
before this section was measured with the extension's own process protected. A person's branded Chrome is in one
state or the other by field trial. Where it is unprotected #610 is larger than this document says: under the
runner's load the whole route slows, not only commands to hidden tabs, and a window of cua's own (shape A) does not
help with that part. Both passes were cut at their caps after 16 to 18 of 30 rounds. The runner's load was one
burner per core on 3 cores, a load average of 8 to 13.

**One branded Chrome, read on 2026-11-30 (M, rulings 1330 and 1331: two read-only checks outside this harness;
their rows are not in the evidence directory).** Chrome 158.0.8127.38, Chrome-branded, on a 10-core Mac busy with
other work:

- **`ps` priorities are roles, and only the background band's number carries over.** Of 10 `--extension-process`
  processes four were at priority 4, two at 31 (nice 5) and four at 47, with load averages of about 17, 33 and 44.
  On that Mac 31 is the default, 47 boosted and 4 the background band; the hosted runner's foreground value is 20.
  So on a branded Chrome under heavy load some extension processes sit in the background band. `lsof` showed no
  extension path on any of them, so the listing alone does not tell which is cua's.
- **cua's worker very likely runs in the background band there.** Over 200 tab listings through cua, one extension
  process's CPU time rose by 0.17 s, and it was at priority 4; two others rose by 0.01 and 0.04 s, at 47, which is
  noise.
- **What that cost at that load.** The 200 round trips to the extension took 3.5 ms at the median, 14 ms at p95,
  33.2 ms at most, none at 100 ms or more. The load average was about 15.7 over the run (27 and 40 over the longer
  windows), about 1.5 times the cores. No quiet run was taken for comparison, and a tab's own renderer was not
  measured there.

So the one branded Chrome read is, very likely, in the unprotected state, and at about 1.5 times its cores the
route's own share cost single-digit milliseconds, where the runner's Chrome for Testing without the testing config
took 0.22 s to the tab in front at 3 to 4 times its cores. The two differ in load, in machine and in what was timed
(a tab listing reaches no tab's renderer), so neither says what the other's case costs, and what lies between was
not measured (U).

**A route found: Chrome's own force-foreground policies (M).** Chrome has two enterprise policies that vote
`kUserBlocking` for background content: `ForceForegroundPriorityForAllTabs` (Chrome 146 on) for every frame, and
`ForceForegroundPriorityForUrls` (149 on) for the frames of a list of sites (S: `components/policy/resources/
templates/policy_definitions/Miscellaneous/`; `components/performance_manager/priority/force_foreground_voter.cc`,
`force_foreground_voter_for_urls.cc`).

| pass | the tab of the listed site | a background tab of another site |
|---|---|---|
| no policy | 130 ms median, 42 of 240 at 250 ms or more, slowest 7.9 s | 123 ms, 48 of 240 |
| `ForceForegroundPriorityForUrls` for that one site, by the user's `defaults write` | **1.8 ms, at most 27 ms, 0 of 240** | 126 ms, 38 of 240, slowest 8.8 s |
| `ForceForegroundPriorityForAllTabs`, by the user's `defaults write` | **1.3 ms, at most 16 ms, 0 of 240** | **1.2 ms, at most 17 ms, 0 of 240** |

- **What it takes on a Mac: one `defaults write` by the user, no administrator** (M). Chrome reads policy from a
  preferences domain, `com.google.Chrome`, and `com.google.ChromeForTesting` for a Chrome for Testing, where this
  was measured (S: `chrome/browser/policy/chrome_browser_policy_connector.cc:329-347`). macOS reported the value as
  present and not forced; Chrome listed the policy as "Platform, Current user, Recommended, OK", and acted on it
  (M). That it would is in the source: a value that is not forced is taken at the recommended level (S:
  `components/policy/core/common/policy_loader_mac.mm:118-141`), and both prefs are read without asking whether
  they are managed (S: `components/performance_manager/user_tuning/prefs.cc:22-27`; `chrome/browser/
  performance_manager/user_tuning/profile_force_foreground_priority_list_helper.cc:67-78`). The policy was in place
  before Chrome started; a running Chrome reloads policy every 15 minutes (S: `components/policy/core/common/
  async_policy_loader.cc:30`), and the all-tabs policy is read at start only.
- **The managed form was not measured.** A configuration profile or a file under `/Library/Managed Preferences`
  makes the value forced and the policy mandatory, and needs an administrator (S). On the runner the write there
  with `sudo -n` failed for both policies, though `sudo -n` worked for other commands of the same job, so those
  passes did not run. A file placed there by hand may simply not be accepted on this macOS (U).
- **What it costs.** Every background tab of a listed site, the person's own included, runs at foreground priority
  at all times, whether an agent is driving it or not; with the all-tabs policy every background tab does, and the
  policy's own text says that this "may slightly impact the responsiveness of the active tab". And Chrome then
  tells the person "Your browser is managed by your organization" (M: `chrome://management`, both policy passes).
- **What it does not need.** No change in Chromium, no window of cua's own, no launch flag. It does nothing for the
  extension's own process where that is in the background band (above).

**The question for the owner:** whether cua should ever point a person to this, for instance by documenting
`ForceForegroundPriorityForUrls` for the sites an agent works on. It is the one route measured that lifts cua's tab
on a person's own Chrome today. By the source the vote goes by the tab's address and not by whether its window
shows, so it should hold with Chrome covered or minimized too; that was not measured (U). Its price is the
"managed" notice and the listed sites' tabs at full priority. Neither cua's code nor its documentation offers it
until the owner decides.
