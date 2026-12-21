// cua's own macOS engine service (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Design "The service";
// #117): the module CUA_SKY_SERVICE names in place of @oai/sky's service, which the trusted wrapper src/services/sky.mjs
// delegates to. It exports handleRpc, as the vendor's does, and answers the facade (src/cua-api) unchanged:
//
//   {type: 'setup'}                          -> {target: 'mac', methods: METHODS}
//   {type: 'execute', method, args: [input]} -> what the vendor's method returns: list_apps its rows, get_app_state
//                                               {app, screenshot: {url} | null, text}, every input method undefined
//
// get_app_state takes cua's two view options beside the vendor's disableDiff (#658): `root` (an element index) and
// `depth` (levels below it or the window), which ./observations.mjs `read` renders over the observation's own
// numbering; and its answer carries `outline` when a plain observation's text is past OUTLINE_CAP (./view.mjs): what the
// facade shows the model in its place, while `text` stays the whole. disableDiff asks the service for the whole tree in
// place of the diff and is never sent to the engine (#708), so a full read keeps the lineage and its indexes.
//
// by forwarding to cua's engine (./client.mjs) at the bundle CUA_ENGINE_APP names. Every method but list_apps runs under
// the policy (./policy.mjs): the app resolved, refused when forbidden, approved by an elicitation on every call (the
// host remembers the answer per connection), and the action run on the resolved path. The service adds, around a request
// it otherwise forwards in the facade's shape:
//
// - App resolution once per (connection, app string) (the Decision Log's pre-flight entry as revised 2026-10-19): the
//   identity is kept and resolved again only when an observation names another pid than the kept one, or the engine
//   answers runningApplicationNotFound. The engine resolves for itself on every request and enforces the forbidden list
//   there, so the kept identity skips nothing that guards. An observation of another bundle than the approved one is
//   discarded and the call redone once (resolved, approved, observed), so no text of an unapproved app is returned.
// - Observation: get_app_state always asks for the screenshot, since the facade's getAXState and getScreenshot send the
//   same request and the vendor captures on every observation. The image goes to the directory the launcher names in
//   CUA_ENGINE_SCREENSHOTS, under the session's run directory, which the kernel may read; the engine creates it, outside
//   every sandbox and never through a symbolic link, since the worker writes nothing in the default mode. The Skyshot
//   becomes the model's text through ./observations.mjs: the numbering over the engine's tokens, the renderer, and the
//   diff per (connection, app). There is no text-only observation without Screen Recording (the Decision Log's M4
//   ruling of 2026-10-22): such an observation fails permissionsPending like a screenshot.
// - Permissions (the Decision Log's M4 contracts refresh): the engine's permissionsPending reaches the model with the
//   engine's sentence (the grant's by-hand steps and the bundle's path), and its `meta.permission` ("accessibility" |
//   "screenRecording") rides as cua/permission on that error, reset on every other call: result metadata, never model
//   text. Screen Recording's arms the client's relaunch on the next observation (./client.mjs); Accessibility's does
//   not, and neither relaunches on the failure itself.
// - Index translation: an element_index becomes `element`, the token the app's latest observation numbered so, and every
//   execute carries the lineage of that observation (coordinates and keys too), which the engine checks.
// - Index floors (#708, ./index-floors.mjs): an app's numbering starts no lower than the request metadata's
//   `cua/indexFloors` for it, and every observation shown reports each app's next index there in the result meta, which
//   the MCP connection keeps across a runtime's idle stop or a replaced worker, so no service reissues an index. A device
//   session's seed (`cua/indexSeed`, #712) is every app's floor at least, and every request that carries one says, as
//   `cua/indexSeedApplied`, the seed it numbered from, which the device's server checks on every result that reached
//   the engine. `indexSeedHonoured` (module and instance) declares it before any seeded work is handed here.
// - Result meta, per call (response meta merges by key across an execution's calls, so each call resets its keys and
//   one that does not set a key leaves no earlier call's value standing as its own): codex/toolSurface (the policy's);
//   cua/nativeEngine {engine, version, build} on every result; cua/engineMs, the client's time around the socket round
//   trip of the method's own request, null when it never reached the engine (a decline, an index the service refused);
//   cua/settle on an observation whose settle hit its cap; cua/observation on every observation: the focus it read (the
//   focused element's index and role, or focusedIndex null, #188) and whichever of the engine's own diagnostics the
//   harness reads its timings carry (OBSERVATION_DIAGNOSTICS: web enablement, the web area's wait, the clipping frames
//   read unplaced and their poll (#312), the settle's status, duration and counts, the focus read's failure; the
//   whitelist's scalars only), which, like every key here, rides in
//   the tool result's _meta and never in its content, the model's text; cua/screenshotOmitted on an observation whose screenshot the
//   engine did not take, with the reason ("windowMinimized": a minimized window is observed in place with no screenshot,
//   and the facade's getScreenshot then fails "Screenshot unavailable"; "windowOffScreen", "windowOnAnotherSpace": a
//   window off every display or on another Space, #367, whose observation's text carries a line saying so and whose
//   get_app_state result carries `screenshotUnavailable`, the reason and remedy the facade's error appends; "noWindow":
//   an app running with no window, #659, observed by its menu bar alone, the same way); on input results and input errors the engine's meta as
//   cua/inputRoute, cua/actionInterval {startedAt, endedAt}, cua/receivedAt, cua/hidIdleMs, and when the engine sends
//   them cua/activationGuardMs, cua/activationClick (what the inert-point rule decided at the window's activation
//   point: "posted" there, or why not), cua/activationClickKind (the click that consumed the activation's arm and
//   when, #187: {kind "activationPoint" | "inertOutside" with point | "action" | "skipped" with skippedReason, when
//   "early" | "release" | "consumedByAction"}), cua/activationJoin (how the request came by a held activation: "fresh" |
//   "shared" | "rearmed" | "replacedSpent"), cua/pointUnconfirmed, cua/intervention ("off": intervention detection is not running,
//   no Input Monitoring grant), cua/entered (the UTF-16 units a type_text entered, on its result and on the error that
//   stopped it; on an inputSourceChanged stop only 0, before any key down went out, #616), cua/enteredRange
//   ({low: 0, high: the whole text} in its place on an inputSourceChanged stop after a key down went out: no number,
//   #616), cua/beforeInput (true on an input error that stopped before any of its input went out, #602; the matrix's
//   mid-switch judge reads it, #616), cua/routeAdvice (the per-app route-4 override, once route 3's guard has failed three actions in a
//   row for the app) and cua/delivery (route 3's delivery guard after a pointer action's events, #200: the restores it
//   made, whether it brought the user's app back to the front, the latency of the first, its own time, the screen hold's,
//   whether it reached the hold's cap and left a raise, when the events were posted, the hold's real span to its
//   SLSReenableUpdate call, `frozenMs`, #324; a paste's too, and set_value's and select_text's fallback click's),
//   cua/elementClick (an
//   element click's plan, the ladder's reason and the hit-test's answer, #188), cua/coordinateClick (a coordinate
//   click's placement, #259: the screenshot point, the window-local point, the posted global and window locations, the
//   window frame used and the one read just before the events, numbers only), cua/pointerEstablish (#288: a left
//   click's establishment of a Chromium page tree not yet seen, {ms, webAreaFound, rehits}), and cua/stalePoint (#296: the
//   stale-point guard at a coordinate click's or drag's point, {verdict "kept" | "refused", reason, identity?,
//   recordedRole?, hitRole?, ms, rechecked?, afterActivation?}, roles only), and cua/overlayClick (#453: a coordinate
//   click on a row of the app's own overlay carried by the row's AXPress, {window, by, kind, route "action", confirmed,
//   row {role, frame}}, or why #452's refusal stood, {window, by, kind?, refused, row?, refusedBy? {role, reason}}), and
//   route 4's cua/foregroundReason ("override", the owner's routes entry, or "autoForeground", the engine's fallback for a
//   click route 3 refused with nothing posted, #654), cua/foregroundRestored (the person's app frontmost again, #655) and
//   cua/foregroundPressedInFront (a press by the person while the app was in front, #654). cua/afterActionRepairs rides on
//   input results and on observations alike once the connection's after-action watch has repaired (#200: the repairs
//   route 3's watch made after an action had answered, the connection's total and the last actions', each keyed by its
//   delivery's postedAt). cua/interruption rides on a userIntervened error (#212: {phase "beforeAction" | "inFlight",
//   effects}, where the intervention stopped the request and which of its steps may have taken effect, as the engine's
//   message also says, with the interrupted action's inputRoute, actionInterval, receivedAt, hidIdleMs and activation
//   data); unlike every other key it is not reset per call, so the latest interruption stays standing through the
//   rest of the execution (the observation its answer advises, in the same cell), and the host's fresh response meta
//   per execution keeps it from the next. cua/serviceMs is the wrapper's (src/services/sky.mjs).
// - The unknown secondary action's sentence: the vendor's ends with the decimal element index, which only the service
//   knows, so the engine's invalidSecondaryAction is answered as `<action> is not a valid secondary action for <index>`
//   (R/F-helper-logic.md §16.3), its code, name and meta kept.
// - The agent cursor (docs/doperpowers/specs/2026-10-30-macos-agent-cursor-design.md, "Lifecycle and identity"): the
//   session's `cursor` request (cursorParams), made from the three variables the launcher resolved on the trusted side
//   and put in the worker's environment (src/runtime/cursor-identity.mjs: CUA_CURSOR_LABEL, CUA_CURSOR_COLOR, and
//   CUA_CURSOR=0 for off), goes to the engine on every connection the client opens (./client.mjs); a turn-ended hook
//   (end_task) hides the cursor on the live connection. An engine without the method answers methodNotFound and the
//   session goes on without a cursor.
// - The device mode (#282): the session's CUA_DESKTOP_MODE (desktopMode), named in every connection's ping, so the
//   engine applies it to this session's connection alone. In `shared` mode the engine refuses a background left click,
//   double click or drag into a Chromium web page that would not take it (`backgroundClickRefused`, nothing posted) or
//   carries a plain click by the hit element's own action; in `dedicated` mode it lets the window come forward. A
//   pointer that may only have activated its window answers `clickUnconfirmed`. Both are input errors with the meta.
// - The stale point (#296): in either mode the engine refuses a coordinate click or drag, nothing posted, when what the
//   screenshot its coordinates came from showed at the point is gone, has moved off it, or has given way to another
//   interactive element (`screenChangedSinceScreenshot`, an input error with the meta, its sentence asking for a new
//   screenshot); a background page click #282 carries by an element's action is refused the same way, nothing pressed,
//   and presses only what the screenshot showed there.
// - The screenshot's bounds and the scroll's confirmation (#328): a click, scroll or drag at a point outside the
//   screenshot its coordinates came from is refused, nothing posted (`pointOutsideScreenshot`); a scroll answers success
//   only when the content under the point was seen to move, or with a note when it was already at its end, else
//   `scrollUnconfirmed`. Both are input errors with the meta; the scroll's record rides as cua/scroll.
// - Typed text's read-back (#354): a type_text, keyed or pasted (#361), answers success only once the focused field
//   reads its text in place of the selection, else `typeUnconfirmed`, an input error with the meta whose sentence (a mismatch's bounded
//   excerpt included) reaches the model as the engine wrote it; the record rides as cua/typeReadback. A password field
//   is confirmed by its length alone (#414): its record says `secure: true`, with `confirmation: "length"` once a length
//   check confirmed (keys alone confirm none), and that success's note, which says what a length proves and what it
//   cannot, reaches the tool result's text. A press_key that posted
//   carries cua/keyEffect "unconfirmed": it answers once its keys are sent.
// - The Show Menu's confirmation (#374): perform_secondary_action "Show Menu" answers success only once a menu was seen
//   to open within 1 s, else `menuUnconfirmed`, an input error with the meta; the confirmation's record rides as cua/menu.
// - set_value's re-check (#366, ruling 772): a value written and accepted whose field cannot be found again after the
//   write answers `valueUnconfirmed`, an input error with the meta, in place of elementNoLongerValid.
// - A target gone after the action (#665): a clickUnconfirmed whose control left the page, or a valueUnconfirmed whose
//   field was removed or replaced, says so in its sentence and as cua/targetGone ("removed" | "replaced").
import {EFFECT_PHRASES} from './interruption.mjs';
import {browserDiscoveryRequest, createEngineClient, createInputAdmission} from './client.mjs';
import {nativeRuntime} from './native-call.mjs';
import {checkGesture, checkGestureRequest, isHeldInput} from './held-input.mjs';
import {INDEX_FLOORS_META, INDEX_SEED_APPLIED_META, INDEX_SEED_PROTOCOL, floorOf, raiseFloors, seedOf} from './index-floors.mjs';
import {createObservations, publishedThrough} from './observations.mjs';
import {createPolicy, toolSurface} from './policy.mjs';
import {SkyComputerUseError} from './protocol.mjs';
import {screenshotUnavailable} from './render.mjs';
import {viewOptions} from './view.mjs';

export const METHODS = ['list_apps', 'get_app_state', 'click', 'drag', 'paste', 'perform_secondary_action', 'press_key', 'scroll', 'select_text', 'set_value', 'type_text',
  'modified_click', 'held_press_key'];
const APP_SCOPED = new Set(METHODS.filter(method => method !== 'list_apps'));
// The vendor's input fields per input method beyond `app` and `element_index` (R/sky-behaviour.md §1, R/A-contract.md
// §1.4), plus cua's gesture verbs (#721) and `concealed` on the methods the wrapper conceals (src/services/sky.mjs). Model code
// can call the raw methods with any keys, and the engine reads its spike switches from the same args: none is forwarded
// (bd1136f1; hold 3's route A/B exception was removed with that A/B, ruling 1108).
const FIELDS = {
  click: ['x', 'y', 'mouse_button', 'click_count'],
  modified_click: ['x', 'y', 'mouse_button', 'click_count', 'key', 'duration_ms'],
  drag: ['from_x', 'from_y', 'to_x', 'to_y'],
  paste: ['text', 'format', 'concealed'],
  perform_secondary_action: ['action'],
  press_key: ['key'],
  held_press_key: ['key', 'duration_ms'],
  scroll: ['direction', 'x', 'y', 'pages'],
  select_text: ['text', 'prefix', 'suffix', 'selection_type'],
  set_value: ['value', 'concealed'],
  type_text: ['text', 'concealed'],
};
// The keys a call sets only sometimes, reset at its start (all but cua/interruption, the execution's, #212).
const PER_CALL = {
  'cua/ownershipEffects': null, 'cua/engineMs': null, 'cua/settle': null, 'cua/screenshotOmitted': null, 'cua/inputRoute': null, 'cua/actionInterval': null, 'cua/receivedAt': null, 'cua/hidIdleMs': null,
  'cua/activationGuardMs': null, 'cua/activationClick': null, 'cua/activationClickKind': null, 'cua/activationJoin': null, 'cua/pointUnconfirmed': null, 'cua/intervention': null, 'cua/entered': null, 'cua/enteredRange': null, 'cua/beforeInput': null, 'cua/routeAdvice': null, 'cua/observation': null,
  'cua/delivery': null, 'cua/afterActionRepairs': null, 'cua/paste': null, 'cua/elementClick': null, 'cua/coordinateClick': null,
  'cua/pointerEstablish': null, 'cua/stalePoint': null, 'cua/scroll': null, 'cua/typeReadback': null, 'cua/keyEffect': null, 'cua/menu': null,
  'cua/overlayClick': null, 'cua/pointerRefusal': null, 'cua/approval': null, 'cua/permission': null, 'cua/keyTargetCutOff': null,
  'cua/foregroundReason': null, 'cua/foregroundRestored': null, 'cua/foregroundPressedInFront': null, 'cua/focusSettle': null,
  'cua/targetGone': null, 'cua/selectReadback': null,
};
// The grants a permissionsPending names in `meta.permission`, carried as cua/permission.
const PERMISSIONS = new Set(['accessibility', 'screenRecording']);
// The methods whose success may carry the engine's `note` (the paste route's unconfirmed paste, #187; a click into a
// background web page's text field that focused it instead, #283; a scroll whose content was already at its end, #328;
// a keyed type_text into a password field confirmed by its length alone, #414; keys whose remote-view panel check was
// cut off at its time budget, on press_key, type_text and paste, #582; a literal type_text into a focused element that
// is not a text field, whose text could not be read back, #587; a select_text whose field reports no selection to read
// back, #214), and its bound.
const NOTED_METHODS = new Set(['paste', 'type_text', 'press_key', 'held_press_key', 'click', 'modified_click', 'scroll', 'select_text']);
const NOTE_CHARS = 500;
// The engine's optional input meta keys, carried under cua/<key> when it sends them (`paste`: the paste route's
// value-free diagnostics, #187; `elementClick`: an element click's plan, the ladder's reason and the hit-test's answer,
// #188; `coordinateClick`: a coordinate click's placement from the screenshot point to the posted events, #259;
// `pointerEstablish`: a left click's establishment of a Chromium page tree not yet seen, {ms, webAreaFound, rehits}, #288;
// `stalePoint`: the stale-point guard's verdict at a coordinate pointer's point, #296; `scroll`: a scroll's confirmation,
// the container under the point read before and after the wheel, the move seen, the end, the fallback's bar write, #328;
// `typeReadback`: a type_text's read-back of the focused field (keyed or, #361, pasted), confirmed or why not, its
// cost, and on a mismatch both lengths, value-free, #354, and the read whose failure an unreadable reason answers,
// {phase, read, axError, retries?, msSinceLastKey?, role?, subrole?}, #590; `keyEffect`: "unconfirmed" on a press_key that posted, whose keys' effect is not
// confirmed, #354; `menu`: a Show Menu's confirmation, where the new menu was seen or that none was, and the wait, #374;
// `overlayClick`: a coordinate click on a row of the app's own overlay, carried by the row's AXPress and whether the
// overlay closed, or why #452's refusal stood, {window, by, kind?, route?, confirmed?, refused?, row? {role, frame},
// refusedBy? {role, reason}, ...}, #453; `pointerRefusal`: a shared pointer refused before its events because no route-3
// activation stood for it while another app was in front, {reason "keyFocusOnly", frontmostPid, keyFocusPid,
// keyFocusIsTarget}, on the refusal and on the element route that carried it instead, #538; `keyTargetCutOff`: {pid}, the
// process a press_key's, type_text's or paste's keys went to by ordinary routing when the check for a remote-view panel
// was cut off at its time budget, #582; `focusSettle`: {reads, ms, changed?, capped?, click?}, the settle of the app's
// focus a type_text or press_key ran before its first key after a focus-moving key or a control's click on the app, #663;
// `pressRoute`: "axpress", a background page's click carried by Chromium's own AXPress, `pressRouteDeclined` why that
// press was not taken, `pressSinceEnablementMs` the time from the engine's enablement write to its decision, #654 phase 2(b);
// `targetGone`: "removed" or "replaced", on a clickUnconfirmed or valueUnconfirmed whose control or field was seen gone
// just after the action, often the action's own effect, #665; `selectReadback`: select_text's read-back of its selection
// from the element, {route "range" | "markers", written? {location, length}, check "confirmed" | "mismatch" | "unread",
// reads, ms, lastRange?, markers? {start, end, startBuilt, endBuilt, beside, confirmedBy, caretBy, probes, steps, calls,
// buildMs}, rangeBecause?}, ranges, offsets and kinds only, never a text or a marker, #214 and #715).
const OPTIONAL_INPUT_META = ['activationGuardMs', 'activationClick', 'activationClickKind', 'activationJoin', 'pointUnconfirmed', 'intervention', 'entered', 'enteredRange', 'beforeInput', 'routeAdvice', 'delivery', 'afterActionRepairs', 'paste',
  'elementClick', 'coordinateClick', 'pointerEstablish', 'stalePoint', 'scroll', 'typeReadback', 'keyEffect', 'menu', 'overlayClick', 'pointerRefusal', 'keyTargetCutOff',
  'foregroundReason', 'foregroundRestored', 'foregroundPressedInFront', 'focusSettle', 'pressRoute', 'pressRouteDeclined', 'pressSinceEnablementMs', 'targetGone', 'selectReadback'];

// The Skyshot timings the native matrix keeps per call (scripts/native-matrix/lane.mjs engineMetaOf), so a row on a
// web-shaped app shows how its observations went: whether the app is web-shaped and Chromium's, the application
// element's role read before enablement (its cost, #244), what web enablement read before it touched the attribute and
// which attribute it set, whether it attempted the write and the AXError's code when it failed (#282: it fails on Chrome
// for Testing), whether the web area was seen or waited for (and how long), how many clipping frames read {0, 0, 0, 0}
// and were taken as cutting nothing and what the enabling observation's poll of one found, in how many reads and how
// long (#312: Firefox's web area on first contact), and each settle's status,
// duration and counts, and why the focus read named no element (`focusRead`: an AXError, notAnElement or outsideTheWalk).
// A bounded whitelist of scalars (a string of at most 64 characters), and the notification counts as at most 16 names
// to integers; never the text, the tree or the timings of every phase. Beside them the service adds the focus every
// observation read (./observations.mjs focus: the focused element's index and role, #188), which the trailer's selected
// text masks for the model and the harness.
const OBSERVATION_DIAGNOSTICS = ['launched', 'reopened', 'webShaped', 'appRoleReadMs', 'enablementPrior', 'enabled', 'enablementWrite', 'enablementWriteError', 'chromium', 'webAreaSeen', 'webAreaFound', 'webAreaWaitMs',
  'unplacedClips', 'clipReread', 'clipRereadReads', 'clipRereadMs',
  ...['openSettle', 'settle'].flatMap(prefix => ['', 'Ms', 'Notifications', 'NotificationCounts', 'BusyWalks', 'BusyVetoes', 'Observed', 'QuietAtMs'].map(part => prefix + part)),
  'settleTreeReused', 'focusRead'];
const DIAGNOSTIC_STRING_CHARS = 64, DIAGNOSTIC_COUNTS = 16;
const isScalar = value => typeof value === 'boolean' || Number.isFinite(value) || (typeof value === 'string' && value.length <= DIAGNOSTIC_STRING_CHARS);
const isCounts = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length <= DIAGNOSTIC_COUNTS
  && Object.entries(value).every(([name, n]) => name.length <= DIAGNOSTIC_STRING_CHARS && Number.isSafeInteger(n));
// -> the whitelisted diagnostics of `timings`, or null when it carries none.
function observationDiagnostics(timings) {
  if (timings === null || typeof timings !== 'object') return null;
  const kept = OBSERVATION_DIAGNOSTICS.filter(key => Object.hasOwn(timings, key) && (key.endsWith('NotificationCounts') ? isCounts(timings[key]) : isScalar(timings[key])))
    .map(key => [key, timings[key]]);
  return kept.length ? Object.fromEntries(kept) : null;
}

// The session's cursor request from the worker's environment: what the launcher wrote there, a label and a #rrggbb colour
// only when it is one, and the switch.
export function cursorParams(env) {
  const label = typeof env?.CUA_CURSOR_LABEL === 'string' && env.CUA_CURSOR_LABEL ? env.CUA_CURSOR_LABEL : null;
  const color = typeof env?.CUA_CURSOR_COLOR === 'string' && /^#[0-9a-fA-F]{6}$/.test(env.CUA_CURSOR_COLOR) ? env.CUA_CURSOR_COLOR : null;
  return {...(label ? {label} : {}), ...(color ? {color} : {}), enabled: env?.CUA_CURSOR !== '0'};
}
// The session's device mode (#282; the native engine's spec, the Decision Log's #282 entry): CUA_DESKTOP_MODE, which the
// launcher resolves as on Linux (src/runtime/launch.mjs desktopModeFor), `shared` when the launch names none; any
// other value fails the session's first engine-bound call, as the Linux service's start does.
const DESKTOP_MODES = ['shared', 'dedicated'];
export function desktopMode(env) {
  const desktop = env?.CUA_DESKTOP_MODE || 'shared';
  if (!DESKTOP_MODES.includes(desktop)) throw new Error(`cua: CUA_DESKTOP_MODE must be ${DESKTOP_MODES.join(' or ')} [invalid_setting]`);
  return desktop;
}
// Leave room for the client's 4 s native drain inside the public 5 s budget.
const TURN_ENDED_MS = 4_500;

// An observation of another bundle than the approved one (internal: the call is redone once).
class IdentityChanged extends Error {}

// The engine's input meta as result meta.
// A late ownership conflict is not a human intervention. Report only the fixed
// effect names, never a peer identity or unrecognised runtime text.
const ownershipEffects = [...Object.keys(EFFECT_PHRASES), 'enablement', 'launch'];

function ownershipMeta(meta) {
  return Array.isArray(meta.ownershipEffects) ? {'cua/ownershipEffects': ownershipEffects.filter(e => meta.ownershipEffects.includes(e))} : {};
}

function inputMeta(meta) {
  return {
    'cua/inputRoute': meta.inputRoute ?? null,
    'cua/actionInterval': {startedAt: meta.startedAt ?? null, endedAt: meta.endedAt ?? null},
    'cua/receivedAt': meta.receivedAt ?? null,
    'cua/hidIdleMs': meta.hidIdleMs ?? null,
    ...Object.fromEntries(OPTIONAL_INPUT_META.filter(key => meta[key] !== undefined).map(key => [`cua/${key}`, meta[key]])),
    ...ownershipMeta(meta),
    ...(meta.interruption ? {'cua/interruption': interruptedAction(meta)} : {}),
  };
}

// The interrupted action as the execution keeps it (#212): the engine's account, and the action's own receipt, route,
// interval and activation data, which the calls after it in the same execution reset under their per-call keys.
function interruptedAction(meta) {
  return {
    ...meta.interruption,
    inputRoute: meta.inputRoute ?? null, actionInterval: {startedAt: meta.startedAt ?? null, endedAt: meta.endedAt ?? null},
    receivedAt: meta.receivedAt ?? null, hidIdleMs: meta.hidIdleMs ?? null,
    activationGuardMs: meta.activationGuardMs ?? null, activationClick: meta.activationClick ?? null,
    activationClickKind: meta.activationClickKind ?? null, activationJoin: meta.activationJoin ?? null,
  };
}

// `nodeRepl` is the trusted worker's; `client` the engine client (one per connection, since the worker is the
// connection's), made from nodeRepl.env.CUA_ENGINE_APP when not given.
export function createService({nodeRepl, client = null}) {
  const identities = new Map();   // app string -> Promise of resolve_app's answer, kept for the connection
  const observations = createObservations();

  const setMeta = meta => nodeRepl?.setResponseMeta?.(meta);
  // Reserve before resolution or approval can defer a conflicting action. A busy call never reaches
  // policy or the engine, so reset the previous call's metadata here rather than borrowing its app.
  const admit = createInputAdmission(() => setMeta({...PER_CALL, ...toolSurface(null), 'cua/beforeInput': true}));
  const engine = () => {
    if (client) return client;
    const appPath = nodeRepl?.env?.CUA_ENGINE_APP;
    if (typeof appPath !== 'string' || !appPath.startsWith('/')) {
      throw new Error('cua: the native engine is not configured for this runtime: CUA_ENGINE_APP must name the engine bundle by absolute path [engine_not_configured]');
    }
    return (client = createEngineClient({nodeRepl, appPath, cursor: cursorParams(nodeRepl?.env), desktop: desktopMode(nodeRepl?.env)}));
  };
  // end_task: the cursor fades, the engine is told the task ended (its web enablement goes at once, #292), and the engine
  // connection closes, if this session's client ever reached the engine; the next engine-bound request reconnects
  // (client.mjs `release`, #237). A capable app pipe waits for its cleanup receipt.
  nodeRepl?.addTurnEndedHandler?.({timeoutMs: TURN_ENDED_MS, run: () => client?.release?.()});
  // A non-shipping build names its variant (#187's control build), so a sitting attests the half that answered.
  const nativeEngine = identity => ({engine: 'cua', version: identity.engineVersion, build: identity.build,
    ...(identity.appOwnership === 1 ? {appOwnership: 1} : {}), ...(identity.variant ? {variant: identity.variant} : {})});

  // One engine request; the engine's identity goes into the result meta, an input error's meta too, and the round trip
  // unless `own` is false (the policy's resolve_app, whose round trip is not the method's).
  async function call(method, args, options, {own = true} = {}) {
    const c = engine();
    try {
      const {result, engineMs} = await c.execute(method, args, options);
      setMeta({'cua/nativeEngine': nativeEngine(c.identity), ...(own ? {'cua/engineMs': Math.round(engineMs * 1000) / 1000} : {})});
      return result;
    } catch (error) {
      setMeta({...(c.identity ? {'cua/nativeEngine': nativeEngine(c.identity)} : {}), ...(own ? {'cua/engineMs': null} : {})});
      if (error?.name === 'SkyComputerUseError' && error.meta) {
        if (Object.hasOwn(FIELDS, method)) setMeta(inputMeta(error.meta));
        else if (method === 'get_app_state') setMeta(ownershipMeta(error.meta));
        if (error.errorName === 'permissionsPending' && PERMISSIONS.has(error.meta.permission)) setMeta({'cua/permission': error.meta.permission});
      }
      throw error;
    }
  }

  // The kept identity of `app`, resolved on first use; concurrent first calls share the one request.
  function identityFor(app) {
    let pending = identities.get(app);
    if (!pending) {
      pending = call('resolve_app', {app}, {suspend: false}, {own: false});
      identities.set(app, pending);
      pending.catch(() => forget(app, pending));
    }
    return pending;
  }
  const forget = (app, pending) => { if (identities.get(app) === pending) identities.delete(app); };

  const runtime = nativeRuntime(nodeRepl);
  const policy = createPolicy({nodeRepl, resolve: async app => {
    const scope = runtime?.current();
    const target = await identityFor(app);
    if (scope) {
      const {signal} = scope.controller;
      if (!scope.apps) {
        scope.apps = new Set();
        signal.addEventListener('abort', () => {
          for (const path of scope.apps) observations.invalidate(path);
        }, {once: true});
      }
      scope.apps.add(target.appPath);
      if (signal.aborted) observations.invalidate(target.appPath);
      signal.throwIfAborted();
    }
    return target;
  }});

  // The launcher's screenshot directory (src/runtime/launch.mjs), passed on for the engine to create: nothing here writes.
  function screenshotDirectory() {
    const dir = nodeRepl?.env?.CUA_ENGINE_SCREENSHOTS;
    if (typeof dir !== 'string' || !dir.startsWith('/')) {
      throw new Error('cua: the engine\'s screenshot directory is not configured for this runtime: CUA_ENGINE_SCREENSHOTS must name it by absolute path [engine_not_configured]');
    }
    return dir;
  }

  async function getAppState(given, input, target, outputDirectory) {
    // disableDiff is the service's (#708): it prints the whole tree in place of the diff, and never reaches the engine,
    // where it would end the app's lineage and with it every index the model holds, so an index kept from getApp keeps
    // its element across the next getApp. The engine re-reads the whole window on every observation, so a full read
    // on the kept lineage is as fresh as one on a new lineage. A view (#658: `root` or `depth`) prints its full scope
    // on the observation's own numbering, so disableDiff has nothing to do there.
    const {root, depth, view} = viewOptions(input);
    // A root the latest observation already refuses is refused before the engine observes anything (#658).
    if (root !== undefined) observations.checkRoot(target.appPath, root);
    const args = {app: target.appPath, includeScreenshot: true, outputDirectory};
    const skyshot = await call('get_app_state', args);
    runtime?.current();
    const seen = skyshot.app ?? {};
    if ((seen.bundleIdentifier ?? null) !== (target.bundleIdentifier ?? null) || (seen.pid ?? null) !== (target.pid ?? null)) {
      forget(given, identities.get(given));
      if ((seen.bundleIdentifier ?? null) !== (target.bundleIdentifier ?? null)) throw new IdentityChanged();
    }
    // The connection's floor for the app (#708): a service that started over (the runtime's idle stop, a replaced
    // worker) numbers on from what the connection's earlier one issued; and the floors go back for the next one.
    const floor = floorOf(nodeRepl?.requestMeta, target.appPath);
    const {text, outline, handoffReceipt} = observations.read(target.appPath, skyshot, view ? {root, depth, floor} : {disableDiff: input.disableDiff === true, floor});
    // The request's floors with this service's raised over them: a report never drops an app an earlier service numbered;
    // with a device session's seed, the seed it numbered from beside them (#712).
    const seed = seedOf(nodeRepl?.requestMeta);
    setMeta({[INDEX_FLOORS_META]: Object.fromEntries(raiseFloors(raiseFloors(new Map(), nodeRepl?.requestMeta?.[INDEX_FLOORS_META]), observations.floors())),
      ...(seed === null ? {} : {[INDEX_SEED_APPLIED_META]: seed})});
    if (skyshot.settle) setMeta({'cua/settle': skyshot.settle});
    if (skyshot.screenshotOmitted) setMeta({'cua/screenshotOmitted': skyshot.screenshotOmitted});
    if (skyshot.afterActionRepairs) setMeta({'cua/afterActionRepairs': skyshot.afterActionRepairs});
    setMeta({'cua/observation': {...observationDiagnostics(skyshot.timings), ...observations.focus(target.appPath)}});
    const screenshot = skyshot.screenshot?.url ? {url: skyshot.screenshot.url} : null;
    // A window off screen (#367) or no window (#659): the facade's getScreenshot names the reason and the remedy.
    const unavailable = screenshot === null ? screenshotUnavailable(skyshot) : null;
    return {app: target.appPath, screenshot, text, ...(handoffReceipt ? {handoffReceipt} : {}), ...(outline ? {outline} : {}), ...(unavailable ? {screenshotUnavailable: unavailable} : {})};
  }

  // Every other app-scoped method: forwarded in the facade's shape (the listed fields only) with the resolved path, the
  // element token for an element_index, and the lineage of the app's latest observation.
  async function act(method, input, target, admitted) {
    if (isHeldInput(method)) checkGesture(method, input, FIELDS[method]);
    const index = input.element_index;
    const args = {app: input.app};
    for (const field of FIELDS[method]) if (Object.hasOwn(input, field)) args[field] = input[field];
    // After a view refused once the engine had observed, nothing is sent until an observation succeeds (#658).
    observations.ready(target.appPath);
    let observedRevision;
    try { observedRevision = observations.revisionForInput(target.appPath, admitted); } catch (error) {
      setMeta(inputMeta(error.meta));
      throw error;
    }
    let lineage = observations.lineage(target.appPath);
    if (method === 'modified_click') args.observed_revision = observations.clickRevision(target.appPath, index === undefined);
    if (index !== undefined) {
      const element = observations.element(target.appPath, index);
      args.element = element.token;
      lineage = element.lineage;
    }
    let result;
    try {
      // A rendered lineage already pins the process. For first-use raw input keep the
      // incarnation resolved before approval instead; never take it from input args.
      result = await call(method, args, {lineage, observedRevision, resolvedProcess: lineage ? undefined : target.resolvedProcess ?? 'unavailable'});
    } catch (error) {
      if (method === 'perform_secondary_action' && error?.name === 'SkyComputerUseError' && error.errorName === 'invalidSecondaryAction') {
        throw new SkyComputerUseError({code: error.code, reason: `${String(input.action).slice(0, 256)} is not a valid secondary action for ${index}`,
          errorName: error.errorName, meta: error.meta});
      }
      throw error;
    }
    if (result?.meta) setMeta(inputMeta(result.meta));
    // The paste route's note on a success it could not confirm (#187), as text in the tool result: the facade returns
    // nothing of an input's result to model code, and _meta is not the model's text.
    if (NOTED_METHODS.has(method) && typeof result?.note === 'string' && result.note) nodeRepl?.emitContentItem?.(result.note.slice(0, NOTE_CHARS));
    return undefined;
  }

  async function appScoped(method, args, admitted, redo = false) {
    setMeta(PER_CALL);
    checkGestureRequest(method, args);
    const raw = Array.isArray(args) ? args[0] : undefined;
    const outputDirectory = method === 'get_app_state' ? screenshotDirectory() : null;
    let given = null;
    try {
      return await policy.withPolicy(method, raw, (input, target) => {
        given = raw.app;
        return method === 'get_app_state' ? getAppState(given, input, target, outputDirectory) : act(method, input, target, admitted);
      });
    } catch (error) {
      if (error instanceof IdentityChanged) {
        if (!redo) return appScoped(method, args, admitted, true);
        throw new Error(`Computer Use could not observe ${given}: the app it names changed during the call; retry`);
      }
      if (given !== null && error?.name === 'SkyComputerUseError' && error.errorName === 'runningApplicationNotFound') forget(given, identities.get(given));
      throw error;
    }
  }

  async function listApps(discovery) {
    setMeta(PER_CALL);
    setMeta(toolSurface(null));
    const rows = await call('list_apps', {}, {suspend: false, discovery});
    return rows.map(row => Object.fromEntries(Object.entries({id: row.id, displayName: row.displayName, isRunning: row.isRunning, lastUsedDate: row.lastUsedDate, useCount: row.useCount,
      windowsOnScreen: row.windowsOnScreen})
      .filter(([, value]) => value !== undefined)));
  }

  async function handleRpc(request, admitted = publishedThrough()) {
    // A device session's seed (#712), honoured by every numbering of this request (floorOf), attested on its result.
    const seed = seedOf(nodeRepl?.requestMeta);
    if (seed !== null) setMeta({[INDEX_SEED_APPLIED_META]: seed});
    switch (request?.type) {
      case 'setup': return {target: 'mac', methods: [...METHODS]};
      case 'observation_received':
        runtime?.current();
        return observations.received(request.app, request.receipt);
      case 'execute': {
        const method = request.method;
        if (method !== 'list_apps' && !APP_SCOPED.has(method)) throw new Error(`Sky runtime method is not available: ${method}`);
        if (browserDiscoveryRequest(method, request.args)) return listApps(true);
        return admit(method, () => method === 'list_apps' ? listApps(false) : appScoped(method, request.args, admitted));
      }
      default: throw new Error(`Unsupported sky request type: ${String(request?.type)}`);
    }
  }
  return {handleRpc, indexSeedHonoured};
}

// This service's declaration that it numbers on from a device session's seed (#712, ./index-floors.mjs): the trusted
// wrapper hands it seeded work only on it (src/services/sky.mjs).
export const indexSeedHonoured = () => INDEX_SEED_PROTOCOL;

// The service as the trusted worker loads it: one per worker (the worker is the connection's), on the worker's nodeRepl.
let service = null;
export function handleRpc(request, admitted) {
  service ??= createService({nodeRepl: globalThis.nodeRepl});
  return service.handleRpc(request, admitted);
}
