<!-- The Chromium feature request as filled into issues.chromium.org's form on 2026-11-30 (scope option 1, the owner's choice). The title and the component went into the form's own fields; the body is everything below the rule. The issue's URL is added here once it is posted. -->

Title: Background tab driven through `chrome.debugger` runs at `kBestEffort` and stalls for seconds under CPU load on macOS; add a priority vote like `GlicActuationPriorityVoter`'s

---

**Type:** feature request. **Suggested components:** Internals>PerformanceManager, cc Platform>DevTools.

## Summary

When an extension automates a tab through `chrome.debugger` while the person works in another tab or another app,
that tab's renderer runs at `base::Process::Priority::kBestEffort`. On macOS, as soon as the CPU is busy, every CDP command
to that tab takes about 0.12 s where the tab in front takes 1 to 2 ms, about one command in six takes 0.25 s or
more, and single commands take 10 s and longer.

Chrome already solved this for its own built-in agent: a tab the agent acts in gets a priority vote
(`GlicActuationPriorityVoter`) whose stated purpose is to "prevent the priority of the tab from dropping to
BestEffort when it's not visible". A DevTools session has the other half of what the agent's tab gets (focus
emulation takes the same visible-capturer count), but no such vote.

**Request:** while a DevTools session has focus emulation on for a page (`Emulation.setFocusEmulationEnabled`),
vote `kUserVisible` for that page, as `GlicActuationPriorityVoter` does for `kActuatingOnBackgroundTab`.

**Earlier report.** Issue 344506503 asked for a way to stop background-tab throttling for test automation and was
closed as intended behaviour with the advice to use `Emulation.setFocusEmulationEnabled`. Focus emulation fixes what
the page sees (visibility, focus, painting), but not the renderer's process priority. A focus-emulated background tab
is still in the background band on macOS and still stalls. Every tab measured below had focus emulation on (see
"Why it happens", point 4). This request is the missing half. Related: issue 561974555, on priority voting
during the early lifecycle of frames and workers.

## The problem, measured

Setup: Chrome for Testing 157.0.8103.78 and 158.0.8127.36 on macOS 26.7.2 (arm64, 3 cores, a hosted CI runner), a
fresh profile, one busy-loop process per core. An extension creates a tab with `chrome.tabs.create({active:
false})`, attaches with `chrome.debugger.attach`, sends `Emulation.setFocusEmulationEnabled {enabled: true}`, and
then sends ordinary commands (`Runtime.evaluate`, `DOM.getDocument`, `DOM.querySelector`, `DOM.getAttributes`,
`Input.dispatchMouseEvent`) one after another. The same commands go to the tab in front for comparison. Times are
per command, from send to reply.

| Chrome | tab | commands | median | max | 250 ms or more | 1 s or more |
|---|---|---|---|---|---|---|
| 158.0.8127.36 | in front | 2,028 | 1.6 ms | 0.59 s | 1 | 0 |
| 158.0.8127.36 | background, debugged | 2,028 | 123 ms | 11.5 s | 346 (17.1%) | 31 |
| 157.0.8103.78 | in front | 2,028 | 1.4 ms | 0.42 s | 1 | 0 |
| 157.0.8103.78 | background, debugged | 2,028 | 122 ms | 30.0 s (no reply at the harness's limit) | 359 (17.7%) | 57 |

More of the same, all on macOS:

- Pooled over 16,440 commands to hidden tabs (the background tab above, and the covered and minimized windows
  below): median 0.12 s, p95 0.40 s, p99 1.1 s, p99.9 7.8 s. The tab in front under the same load never took more
  than 97 ms for a command that needs no frame (7,680 commands).
- Under heavier load (the machine busy with other work besides) 75 of 351 commands had no reply after 30 s, while
  the tab in front answered in 2 to 8 ms at the median in the same seconds.
- It is not only tabs behind another tab. The active tab of a window that is minimized, or fully covered by another
  application's window, is starved the same way: 954 commands each on 158, median 123 ms and 128 ms, 14.7% and 15.3%
  at 250 ms or more, slowest 9.8 s and 2.7 s. With a 22-point strip of the same window showing: median 1.3 ms, none
  at 250 ms or more.
- The page's own timers are starved with it: 13 to 20 of 40 expected 50 ms interval ticks in 2 s.
- With `--disable-renderer-backgrounding` it is gone: under two busy loops per core the background tab answers in
  0.8 to 1.3 ms at the median, at most 16 ms (175 commands per build), where without the switch it takes 104 to 105
  ms at the median and up to 1.2 s.
- `ps -o pri` shows that tab's renderer in the background band (priority 4) where the browser's other renderers are
  at the foreground value (20 on this runner; the number differs by machine); with the switch none is in the
  background band.
- On an idle machine nothing stalls. On Linux (Ubuntu 24.04, 8 cores, same builds) no command stalled for seconds
  at any load tried; there the best-effort renderer is at nice 5. Windows was not measured.

For an automation tool this is the difference between slow and broken: a click is three input events, a locator
query one to several commands, and clients put limits of a few seconds on each. In these rows three commands in a
row, which is one click, took 3 s or more one time in 76.

## Who meets it

Any extension that drives a tab through `chrome.debugger` in the person's own running browser while the person does
something else: agents and assistants that work in a tab alongside the person, test recorders and replayers,
accessibility and form-filling tools. They cannot bring their tab to the front without taking the person's tab, and
they cannot pass launch switches. Our case is an open-source computer-use tool
(https://github.com/SSFSKIM/cua) whose browser route is an extension with the `debugger` permission.

Tools that launch a browser of their own avoid this wholesale by passing `--disable-renderer-backgrounding`. An
extension attached to the person's browser has no equivalent, and a browser-wide switch would be the wrong size for
it anyway: the need is one tab, for the length of a session.

## Why it happens

All references are at tag 158.0.8127.36.

1. The performance manager takes a page's visibility from the `WebContents`' own visibility
   ([`performance_manager_tab_helper.cc` L385-391](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/performance_manager_tab_helper.cc#385)).
   A page that is neither visible nor mirrored has only not-visible frames
   ([`frame_visibility_decorator.cc` L21-27, L165-167](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/decorators/frame_visibility_decorator.cc#165)),
   and `FrameVisibilityVoter` votes `kMinValue`, which is `kBestEffort`, for those
   ([`frame_visibility_voter.cc` L23-39](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/frame_visibility_voter.cc#23)).
2. With no higher vote, the renderer's priority is `kBestEffort`
   ([`priority/README.md` L41-60](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/README.md#41)),
   applied through `SetPriorityOverride`
   ([`process_priority_policy.cc` L28-56](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/graph/policies/process_priority_policy.cc#28)).
   `--disable-renderer-backgrounding` drops that override
   ([`render_process_host_impl.cc` L1449-1464](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/content/browser/renderer_host/render_process_host_impl.cc#1449)),
   which is why the switch removes the stall.
3. On macOS `kBestEffort` is `TASK_BACKGROUND_APPLICATION` with the task suppression policy active (low-priority
   CPU, timer throttling at `LATENCY_QOS_TIER_5`, disk throttling, background sockets). `kUserVisible` is the same
   task role without the suppression policy; `kUserBlocking` is `TASK_FOREGROUND_APPLICATION`
   ([`process_mac.cc` L72-84, L182-200](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/base/process/process_mac.cc#182)).
   At this tag the middle level is not applied as such: a `kUserVisible` priority is treated as `kUserBlocking`
   unless the feature `UserVisibleProcessPriority` is on, and it is off by default
   ([`render_process_host_impl.cc` L1284-1287, L6112-6117](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/content/browser/renderer_host/render_process_host_impl.cc#6112)).
4. Focus emulation does not change any of this. `Emulation.setFocusEmulationEnabled` takes a visible-capturer count
   on the `WebContents`
   ([`emulation_handler.cc` L1051-1067](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/content/browser/devtools/protocol/emulation_handler.cc#1051)),
   so the page paints and reads `visibilityState === "visible"`
   ([`web_contents_impl.cc` L5295-5297](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/content/browser/web_contents/web_contents_impl.cc#5295)),
   but the `WebContents`' visibility, which is what the performance manager reads, stays hidden or occluded. The
   result is a page that says it is visible and focused in a process the OS has been told to suppress. Measured:
   every such tab read `visible` and `hasFocus() === true` while its renderer sat at the background priority.

## What Chrome does for its own agent

When the built-in agent takes control of a tab, `ActorTask::DidContentsEnterActorControl` does two things
([`actor_task.cc` L973-988](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/actor/actor_task.cc#973)):

```
state->actuation_runner =
    contents->IncrementCapturerCount(gfx::Size(),
                                     /*stay_hidden=*/false,
                                     /*stay_awake=*/true,
                                     /*is_activity=*/true);
// Notify the tracker that the tab is getting actuated on to influence the
// prioritization of the renderer process. This will prevent the priority of
// the tab from dropping to BestEffort when it's not visible. When it is
// visible, the tab's priority is already boosted.
glic::GlicPerfTraitsTracker::GetInstance()->NotifyActuationStateChanged(
    contents, glic::GlicActuationState::kActuatingOnBackgroundTab);
```

The state reaches the graph as `PageLiveStateDecorator`'s `GlicActuationState`
([`page_live_state_decorator_helper.cc` L397-404](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/performance_manager/decorators/helpers/page_live_state_decorator_helper.cc#397)),
and `GlicActuationPriorityVoter` votes on the page's main frame: `kUserBlocking` for `kActuatingOnVisibleTab`,
`kUserVisible` otherwise, and no vote for `kNone`
([`glic_actuation_priority_voter.cc` L112-130](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/glic_actuation_priority_voter.cc#112)).
The vote starts when the tab enters actor control and is withdrawn when it leaves
([`actor_task.cc` L1017-1021](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/actor/actor_task.cc#1017)).
The voter is on by default (`kGlicActuationPriorityVoter`,
[`features.cc` L341](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/features.cc#341);
registered at
[`performance_manager_lifetime.cc` L142-146](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/performance_manager_lifetime.cc#142)).

So the agent's background tab gets: a visible-capturer count, and a `kUserVisible` vote.

## What a DevTools session gets today

- The capturer count, if it asks for focus emulation: the same call as the agent's, with `stay_awake` false
  (`emulation_handler.cc`, above).
- A per-page flag in the performance manager. `PageLiveStateDecoratorHelper` observes `DevToolsAgentHost` and sets
  `IsDevToolsOpen` when the first client attaches to a page's agent host and clears it when the last detaches
  ([`page_live_state_decorator_helper.cc` L368-386](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/performance_manager/decorators/helpers/page_live_state_decorator_helper.cc#368);
  [`devtools_agent_host_impl.cc` L330-331, L373-376](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/content/browser/devtools/devtools_agent_host_impl.cc#330)).
  `chrome.debugger` attaches as such a client
  ([`debugger_api.cc` L710-714](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/extensions/api/debugger/debugger_api.cc#710)),
  so the flag is already set for it.
- That flag protects the page from discarding, with the reasoning "The user may be monitoring the page in the
  background with devtools"
  ([`discard_eligibility_policy.cc` L416-423](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc#416)),
  and through that it raises the page's process rank on Android
  ([`process_rank_policy_android.cc` L406-413](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/performance_manager/policies/process_rank_policy_android.cc#406)).
- No priority vote. None of the voters registered in `AddVoters`
  ([`performance_manager_lifetime.cc` L71-147](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/performance_manager_lifetime.cc#71))
  or in Chrome's own additions reads it. Measured on Linux, where `kBestEffort` shows as nice 5, through the remote
  debugging port: a background tab's renderer is at nice 5 once its load is over and stays there through
  `Target.attachToTarget`, `Emulation.setFocusEmulationEnabled` and a series of `Runtime.evaluate` (24 of 24 tabs,
  157 and 158), while the page reports `visible` and focused.

- The extension's own service worker does have a voter, `ExtensionServiceWorkerVoter`
  ([`extension_service_worker_voter.cc` L17-29](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/extension_service_worker_voter.cc#17)),
  off in the code's defaults and on in the field-trial testing config. Chromium has thus already decided that the
  worker that drives a tab should not be best-effort; the tab it drives is the half without a vote.

A page that is debugged in the background is therefore kept alive on purpose, made to paint on request, and then
scheduled as if nobody were waiting for it.

## Proposed behaviour

While a DevTools session has focus emulation on for a page (`Emulation.setFocusEmulationEnabled {enabled: true}`),
cast a `kUserVisible` priority vote for that page. Withdraw it when the session turns emulation off or detaches.
Nothing changes for a visible page, and nothing changes for a page no client has asked this of.

- **It is the vote the agent's tab gets, for the same state.** `EmulationHandler` already takes the capturer count
  that `ActorTask` takes. This adds the other half and releases it at the same moments.
- **It is opt-in.** The client has asked, page by page, for the page to be treated as the active one. A developer
  who opens DevTools on a background tab in order to watch how it behaves in the background is left alone.
- **It builds on what a DevTools session already has in the performance manager:** the capturer count, and the
  `IsDevToolsOpen` flag, which already tells the graph that a client is attached to this page and already changes
  what Chrome does with it. The new parts are one notification from `EmulationHandler` and a voter the shape of
  `GlicActuationPriorityVoter`.
- **The agent's vote is enough;** we are not asking for more than its tab gets. A hidden, debugged tab that held
  a `kUserVisible` vote ran at 1.1 to 2.2 ms a command beside neighbours at 124 to 182 ms (the measurement below).
- A vote on the `PageNode` (as `LoadingPageVoter` casts it) would also cover out-of-process frames, which automation
  drives too. The agent's voter votes on main frames only.

### The scope: three options

| | the vote is cast while | it covers |
|---|---|---|
| **1. Focus emulation (this request)** | a session has `Emulation.setFocusEmulationEnabled` on for the page | any DevTools client, and only the pages it asked this of |
| 2. Any attached session | `IsDevToolsOpen` is set and the page is not visible | every page a DevTools client is attached to, a DevTools window opened on a background tab included |
| 3. Extension sessions only | option 1 or 2 holds and the session is a `chrome.debugger` one | extensions only; `ExtensionDevToolsClientHost` is where such a session starts and ends (`debugger_api.cc`, above) |

We ask for option 1. Option 2 is the smallest change, a voter and nothing else
(`PageLiveStateObserver::OnIsDevToolsOpenChanged` exists), and broader than the need. Option 3 is the narrowest and
would serve our case as well.

### A vote is enough: a measurement

One vote of this kind can be held on a hidden, debugged tab today, and it was measured. `LoadingPageVoter` casts
`kUserVisible` for a background page while it loads
([`loading_page_voter.cc` L62-72](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/loading_page_voter.cc#62)),
so a tab whose load never ends (an image the server never answers) keeps that vote. On macOS, one busy-loop process
per core, the four tabs driven in turn through `chrome.debugger`, 240 commands each:

| build | the tab with the vote | two plain background tabs | the tab in front |
|---|---|---|---|
| 158.0.8127.36, `--enable-features=PMLoadingPageVoter` | **2.2 ms** median, at most 53 ms, **0** at 250 ms or more | 124 and 129 ms, 44 and 49 at 250 ms or more | 2.4 ms |
| 157.0.8103.78 | **1.1 ms**, at most 54 ms, **0** | 126 and 182 ms, 45 and 66 | 1.3 ms |

All four tabs had focus emulation on and read `visible` and focused. `sudo taskinfo` showed the voted tab's renderer in
`TASK_FOREGROUND_APPLICATION` with no suppression (`ps` priority 20 on this runner), and the two others in
`TASK_BACKGROUND_APPLICATION` with the suppression policy active (`ps` priority 4, the background band).

Two things follow. The vote alone decides it: same pass, same load, same commands, same focus emulation. And what
the vote buys at this tag is the foreground role, because `kUserVisible` is applied as `kUserBlocking` while
`UserVisibleProcessPriority` is off (above). That is also what the built-in agent's background tab gets today. The
middle level proper, the background role without suppression, was in use nowhere in our runs, and we have not
measured it.

The same vote explains the one difference we saw between 157 and 158. Chrome for Testing is not a Chrome-branded
build, so it applies the field-trial testing config
([`variations_field_trial_creator.cc` L143-155](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/variations/service/variations_field_trial_creator.cc#143)),
whose study `PMLoadingPageVoterV2` turns the voter on (it is off in the code's defaults). On 157 "loading" took in
the seconds after a load
([157's `loading_page_voter.cc` L117-130](https://chromium.googlesource.com/chromium/src/+/refs/tags/157.0.8103.78/components/performance_manager/execution_context_priority/loading_page_voter.cc#117));
on 158 it ends with the load
([L184-201](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/loading_page_voter.cc#184)).
So a tab driven straight after its load ran at 1.4 ms a command on 157 (1,440 commands, none at 250 ms or more) and
at 138 ms on 158 (1,272 commands, 23% at 250 ms or more), and with the voter's earlier form switched on, 158's new
tabs are fast again (192 commands, median 1.7 ms, none at 250 ms or more, against 57 without it).

## Abuse and resource considerations

- **Who can trigger it.** Only a DevTools client. For an extension that means the `debugger` permission, with its
  install warning, and Chrome's "started debugging this browser" infobar for as long as the session lasts
  ([`debugger_api.cc` L716-729](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/extensions/api/debugger/debugger_api.cc#716)).
  A client with that access can already do far more to the machine's resources than hold one renderer out of the
  background band.
- **How much it gets.** What the built-in agent's background tab gets, by the same vote. Today that vote is
  applied as `kUserBlocking`; once `UserVisibleProcessPriority` is on it is the middle level, on macOS the
  background task role without the suppression policy, and the tab in front keeps its higher role.
- **For how long.** From the session's focus-emulation request until it turns emulation off or detaches. Chrome
  already exempts the same pages from discarding for at least that span.
- **It is no more than a page can take by itself.** A frame that plays sound gets `kUserBlocking`
  ([`frame_audible_voter.cc` L18-23](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/frame_audible_voter.cc#18)),
  as does one capturing a media stream
  ([`frame_capturing_media_stream_voter.cc` L17-23](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/frame_capturing_media_stream_voter.cc#17)).
  Neither needs a permission warning or shows an infobar.
- **Energy.** A priority does not create work. An idle debugged tab costs what it costs today; a busy one gets the
  CPU share the built-in agent's background tab gets.
- **If a tighter bound is wanted:** withdraw the vote some seconds after the session's last command and cast it
  again on the next one, the way `LoadingPageVoter` bounds its own votes with `kActiveTabLoadTimeout`; or limit it
  to extension sessions (option 3).

## Alternatives considered, and why each falls short

| alternative | result |
|---|---|
| Launch switches (`--disable-renderer-backgrounding`) | Remove the stall (measured). Not available to an extension attaching to the person's running browser. |
| The enterprise policies `ForceForegroundPriorityForAllTabs` (146+) and `ForceForegroundPriorityForUrls` (149+) | They work, and on macOS a user's own `defaults write` in Chrome's policy domain is enough (taken at the recommended level): with the list naming one tab's site, that tab ran at 1.8 ms a command (none of 240 at 250 ms or more) beside an unlisted background tab at 126 ms (38 of 240); with the all-tabs policy both ran at 1.2 to 1.3 ms ([`force_foreground_voter.cc`](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/force_foreground_voter.cc#35), [`force_foreground_voter_for_urls.cc`](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/components/performance_manager/priority/force_foreground_voter_for_urls.cc#134)). They are the wrong size: Chrome policy, set outside the browser and never by an extension; keyed on URLs, where an agent's tab can be on any site; applied to every matching background tab at all times, at `kUserBlocking`, where the need is one tab for one session; and Chrome then tells the person their browser is managed by their organization. |
| `Page.bringToFront` | Works (1 to 4 ms). It takes the tab the person is looking at. |
| Per-tab CDP settings: `Page.setWebLifecycleState {state: "active"}`, focus emulation off and on again, `DOM.enable` + `Overlay.enable`, a 16×16 screencast kept running, a screenshot per action | No effect on macOS under load: `Runtime.evaluate` stays at 35 to 214 ms at the median and the renderer stays at the background priority. |
| `chrome.tabCapture` (a mirrored page counts as user-visible, `frame_visibility_decorator.cc` L165-167) | Cannot be started without the person's click on the extension's button for each page: "Extension has not been invoked for the current page (see activeTab permission)", 12 of 12 attempts, on 157 and 158 ([`tab_capture_api.cc` L257-264](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.36/chrome/browser/extensions/api/tab_capture/tab_capture_api.cc#257)). |
| Making the tab audible (`FrameAudibleVoter`) | By source it would work. It means playing sound in the person's browser, and a speaker icon on the tab. Not measured, and not something to ship. |
| A window of the extension's own, with the driven tab as its active tab | Works while any part of that window shows (0 of 954 commands at 250 ms or more). Starved again as soon as the window is fully covered by another application or minimized (above), which is the normal state of a window nobody is looking at. |
| Longer timeouts and retries in the client | A mitigation. Under heavier load commands outlast 30 s. |

## Reproduction

macOS, Chrome 158. Two files in one directory:

`manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Background tab CDP latency",
  "version": "1.0",
  "description": "Times Runtime.evaluate through chrome.debugger on the tab in front and on a background tab.",
  "permissions": ["debugger", "tabs"],
  "background": {"service_worker": "background.js"},
  "action": {"default_title": "Time CDP commands: front tab against background tab"}
}
```

`background.js`

```js
// Click the toolbar button while an http(s) page of another site than BACK_URL is the active tab. The extension
// opens BACK_URL in a background tab, attaches chrome.debugger to both, turns focus emulation on for the background
// one (as automation does), waits, then times the same trivial command on each in turn. Results go to this service
// worker's console (chrome://extensions, "service worker") and to the button's tooltip.
const BACK_URL = 'https://example.com/';   // another site than the tab in front, so the two cannot share a process
const ROUNDS = 200;          // commands per tab
const SETTLE_MS = 15000;     // after the background tab has loaded: past any loading boost
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function timed(tabId) {
  const started = performance.now();
  await chrome.debugger.sendCommand({tabId}, 'Runtime.evaluate', {expression: '1 + 1', returnByValue: true});
  return performance.now() - started;
}

function summary(ms) {
  const sorted = [...ms].sort((a, b) => a - b);
  const at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    n: sorted.length,
    'median ms': +at(0.5).toFixed(1),
    'p95 ms': +at(0.95).toFixed(1),
    'max ms': +sorted.at(-1).toFixed(1),
    '>= 250 ms': sorted.filter(v => v >= 250).length,
    '>= 1 s': sorted.filter(v => v >= 1000).length,
  };
}

async function run(front) {
  const back = await chrome.tabs.create({url: BACK_URL, active: false, windowId: front.windowId});
  while ((await chrome.tabs.get(back.id)).status !== 'complete') await sleep(100);
  for (const tabId of [front.id, back.id]) await chrome.debugger.attach({tabId}, '1.3');
  try {
    await chrome.debugger.sendCommand({tabId: back.id}, 'Emulation.setFocusEmulationEnabled', {enabled: true});
    await sleep(SETTLE_MS);
    const state = await chrome.debugger.sendCommand({tabId: back.id}, 'Runtime.evaluate',
      {expression: 'document.visibilityState + ", focused " + document.hasFocus()', returnByValue: true});
    const times = {front: [], background: []};
    for (let i = 0; i < ROUNDS; i++) {
      times.front.push(await timed(front.id));
      times.background.push(await timed(back.id));
    }
    const result = {front: summary(times.front), background: summary(times.background)};
    console.log(`background tab reads: ${state.result.value}`);
    console.table(result);
    await chrome.action.setTitle({title: JSON.stringify(result)});
    return result;
  } finally {
    for (const tabId of [front.id, back.id]) await chrome.debugger.detach({tabId}).catch(() => {});
    await chrome.tabs.remove(back.id).catch(() => {});
  }
}

chrome.action.onClicked.addListener(tab => { run(tab).catch(error => console.error(error)); });
globalThis.run = run;        // for a run without a click: run(await chrome.tabs.get(<id>)) from this console
```

Steps:

1. Load the directory at `chrome://extensions` (Developer mode, "Load unpacked") and open its "service worker"
   console.
2. Open `https://example.org/` and leave that tab in front. (The extension opens `https://example.com/` in the
   background: a different site, so the two tabs have a renderer each.)
3. Make the CPU busy, one process per core: `for i in $(seq $(sysctl -n hw.ncpu)); do yes > /dev/null & done`
   (afterwards: `killall yes`).
4. Click the extension's toolbar button. Within a minute the console shows two rows.

Expected: the two rows are alike.

Actual, on macOS 26.7.2 (arm64, 3 cores), Chrome for Testing 158.0.8127.36:

| | tab | median | p95 | max | 250 ms or more |
|---|---|---|---|---|---|
| as above | front | 12.6 ms | 20.5 ms | 49 ms | 0 of 200 |
| as above | background | **95.6 ms** | 195 ms | 315 ms | 3 of 200 |
| without step 3 (idle) | front | 0.4 ms | 0.9 ms | 3.9 ms | 0 |
| without step 3 (idle) | background | 0.4 ms | 0.9 ms | 3.0 ms | 0 |
| step 3, Chrome started with `--disable-renderer-backgrounding` | front | 0.5 ms | 1.7 ms | 83 ms | 0 |
| step 3, Chrome started with `--disable-renderer-backgrounding` | background | 0.5 ms | 1.6 ms | 5.4 ms | 0 |

The console's first line reports what the background tab says of itself; with focus emulation on, such tabs read
`visible` and focused in all our runs. While it runs, `ps -axo pid,pri,command | grep -- --type=renderer` shows the
background tab's renderer in the background band (priority 4) and the front tab's at the machine's foreground value
(20 on our runner; on another Mac we have seen 31 as the default and 47 boosted, so read the role, not the number);
`sudo taskinfo <pid>` gives the first `TASK_BACKGROUND_APPLICATION` with the suppression policy active and the
second `TASK_FOREGROUND_APPLICATION`. The renderer is in the background band on the idle machine too; it only costs
nothing there.

This one command is the mildest case. Commands that wait for a frame, and several commands in a row, do worse
(the first table).

## Versions and OS

- Chrome for Testing 157.0.8103.78, 158.0.8127.36 and 158.0.8127.88, macOS 26.7.2, arm64. The steady-state numbers
  are alike on all three.
- What differs between 157 and 158 is only the first seconds after a background tab's load, where the loading
  voter is on (above).
- **With the code's default feature state it is worse.** On Chrome for Testing started with
  `--disable-field-trial-config`, the process that hosts the extension's own service worker is in the background
  band as well, since `ExtensionServiceWorkerVoter` is then off, and every command slows down, to the tab in front
  too: in the reproduction 107 ms at the median to the front tab (14 of 200 at 250 ms or more, one of 5.5 s) and
  217 ms to the background tab (80 of 200), with one busy loop per core on 3 cores. A debugged tab needs both
  votes, the worker's and its own.
- **One Chrome-branded build, read once.** Chrome 158.0.8127.38 on a 10-core Mac busy with other work. Of its 10
  extension processes 4 were in the background band. The one whose CPU time rose while our extension answered 200
  calls was among them, so the extension's service worker very likely ran at the background priority there. Those
  200 round trips to the extension, which reach no tab's renderer, took 3.5 ms at the median, 14 ms at p95 and at
  most 33 ms, at a load of about 1.5 times the cores. There was no quiet run to compare with, and no command to a
  tab was timed on that build.
- Linux (Ubuntu 24.04, x86-64): the same priority decisions, visible as nice 5, and no stall of seconds at any load
  tried.
- Not measured: Windows; commands to a background tab on a Chrome-branded build, where field trials decide whether
  the loading voter and the extension service worker's voter are on.

## Evidence

The harness, the reproduction (`repro-ext/`), every run's rows and the tables are public, at a fixed commit:

- measurements and harness:
  https://github.com/SSFSKIM/cua/tree/9d4cbc30606a490d50e69cc2ea09905fb71484f3/docs/evidence/2026-11-29-chrome158-background-cdp
- the write-up:
  https://github.com/SSFSKIM/cua/blob/9d4cbc30606a490d50e69cc2ea09905fb71484f3/docs/doperpowers/specs/2026-11-29-chrome158-background-cdp.md

The harness sends its commands through the tool's own extension (`chrome.debugger.sendCommand`); the reproduction
above is that route reduced to two files.
