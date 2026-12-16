// The device side of the native matrix (scripts/native-matrix.mjs; docs/doperpowers/specs/2026-10-18-own-native-engine-
// design.md, Verification system parts 4 and 5): run from the harness checkout on the Mac that shows the scenes, over
// ssh, one JSON line on stdout per command (exit 1 with {error} when it fails). The rest of the run's device steps are
// the live hold's (./live-device.mjs begin, watch, recover) and the scenes' (scripts/repl-parity/scenes-mac.mjs).
// Every command that reads or changes the screen answers `at`, the device clock around it, so the run charges each
// activation the watcher sees to the step it fell in (./oracle.mjs accountActivations).
//
//   compile --run <dir>
//       the window readers (scripts/accept/front-window.swift, ./system-windows.swift, and the key-window reading's
//       ../cursor-sitting/ax-state.swift) compiled once into the run directory and reused by every read after (an
//       interpreted read costs seconds)
//   read --run <dir> --watcher <pid> [--focus <pid,x,y,w,h>] [--approved-runtime <home> --approved-engine <bundle>]
//        [--electron-mode latest] [--with front-key,window-order,alert-bounds] [--key-window <scene> [--key-window-number <n>]]
//       the oracle's reading (./oracle.mjs ownedReading): the frontmost application and the top on-screen window, the
//       run's processes by pid and any other application by bundle id only; whether the activation watcher <pid> still
//       runs (`watch-activations` of the approved bundle), so a row's coverage is proven at both its ends; with --focus,
//       the approved bundle's `--probe focus` naming that window (one of the run's); with --electron-mode, the Electron
//       fixture's accessibility mode as its record last showed it, {enabled, at} or null (read after the window closes);
//       with front-key, the front and key applications' bundle ids (./front-key.mjs: the key from the focus probe, the
//       --focus one when given, else one naming no window); with window-order, every on-screen window front to back, the
//       run's own by pid and number, any other by bundle id and layer only (the window-order oracle, #485); with
//       alert-bounds, the alert windows' bounds, the run's own windows' and the displays', read afresh (the alert guard,
//       ./alert-guard.mjs alertBoundsOf; null when the window list was unread); with --key-window, whether the scene's
//       app holds its recorded window as its own key window (`ownKey`, ../hosted-sittings/key-window.mjs: the key-window
//       requirement of ruling 1169's addition, ../hosted-sittings/alert-guard.mjs keyWindowCause); with --key-window-number, for
//       that window of the scene's app instead: one the run opened for the case in force (./steps.mjs ownKeyWindowNumber)
//   place --run <dir> --scene <id> --frame <x,y,w,h> [--window <number>]
//       the scene's recorded window moved to the frame by the approved bundle's `--probe window-frame` (as Finder's frame
//       is pinned, ./goldens-device.mjs), read back -> {answer: {requested, readBack, matched, exitStatus}, at}: the run's
//       placement of a window clear of the alerts (./run.mjs placeScenes). With --scene openPanel or savePanel, the
//       panel's window of that number moved by the harness's own AX helper (./panel-ax.swift; ruling 1195) and read back
//       from the window list -> {answer: {requested, readBack, matched, exitStatus: null, pid, ax}, at} (./panels.mjs
//       placePanel). A move is a hosted-only write: off a GitHub-hosted runner (this process's RUNNER_ENVIRONMENT)
//       nothing is read or moved -> {answer: {requested, readBack: null, matched: false, exitStatus: null, refused}, at}
//       (../hosted-sittings/runner.mjs moveRefusal)
//   panel cancel --run <dir> --window <number>
//       the known panel's window cancelled by the same helper (its Cancel pressed by Accessibility: no pointer event)
//       and awaited gone from the window list -> {answer: {found, via, pressed, closed, pid}, at}: the run's last
//       close of a panel neither Escape nor its Cancel click closed (./panels.mjs closePanel; ruling 1195). Hosted only
//       -> {answer: {closed: false, refused}, at} off a runner. `state` says what the window list read after the press:
//       closed, open, or unread (never closed for a list it could not read)
//   panel state --run <dir> --window <number>
//       the known panel's window read from the window list, no write, anywhere -> {answer: {state: closed | open |
//       unread}, at}: what decides each step of a panel's close (./panels.mjs closePanel)
//   panel element --run <dir> --window <number> --element focused|search|name [--with hit]
//       the frame of the known panel's focused element (in that window) or its search field, read by the same helper
//       with no write -> {answer: {found, frame, inWindow, pid, focusedElement?, hit?}, at} (`frame` null when unread;
//       `focusedElement`, for focused: the app's focused element's role, subrole and AXIdentifier; `hit`, for a field
//       asked `--with hit`: the element at its centre, the post-refusal diagnostic's system-wide hit-test): where a key
//       case's input lands when its panel could not be placed in the strip (./steps.mjs elementGuardCause; ruling 1203's
//       fallback). Hosted only -> {answer: {frame: null, refused}, at} off a runner
//   field-frame --run <dir> --scene <scene> --role <AXRole>
//       the frame of the one element of <role> in the scene's window, in that window's points, read by Accessibility
//       outside either engine (../cursor-sitting/ax-state.swift field; fieldFrame): what Chrome's drag grounds its
//       points on (ruling 1226) -> {answer: {ok, window: {width, height}, field: {x, y, width, height}} | {ok: false,
//       reason}, at}: numbers only
//   document --run <dir> --scene <scene> --window <n>
//       whether the scene's window numbered <n> has a document on disk behind it and unsaved edits, read by Accessibility
//       at its bounds (documentState; #212's unsaved proof, ruling 1221), no folder read
//       -> {answer: {dirs}, at}
//   focused-text --run <dir> --scene <id>
//       the scene's focused text element right after a typeUnconfirmed (#590, ruling 1223), by the harness's own reader
//       (../cursor-sitting/ax-state.swift text), outside either engine -> {answer: {ok, role, characters, selected,
//       failed, errors} | {ok: false, reason}, at}: a role, numbers and AXErrors only
//   field-empty --run <dir> --scene textedit|chrome|electron
//       the user window's typing field emptied by the harness's own AX helper (./panel-ax.swift empty: its AXValue
//       written "" and read back), never the engine under test: the composing groups' setup, the same write on both
//       lanes (ruling 1229(b); ./unicode-run.mjs emptyFieldAt), and the web fields after the warm-up (ruling 1278 (b),
//       ./warm-up-run.mjs). The field is the one emptyField finds (./plan.mjs TEXT_FIELDS; USER_FIELDS) in the scene's
//       recorded window -> {answer: {emptied, count, settable, write, readBack, reads, reason?}, at}: numbers and
//       booleans only. Hosted only -> {answer: {emptied: false, refused}, at} off a runner
//   field-caret --run <dir> --scene <id>
//   field-reopen --run <dir> --scene textedit
//       TextEdit's document kept around the warm-up's typing (ruling 1278 (b)), by the same helper: the caret put at the
//       field's start, with the field's length and digest read and kept in the run directory (./panel-ax.swift caret)
//       -> {answer: {placed, count, write, caret, length, why?, reason?}, at}; then the document put back pristine
//       (ruling 1292): its window closed, the run's file written again and opened in the same TextEdit process, the new
//       window moved back to the old one's frame and recorded as the scene's (../repl-parity/scenes-mac.mjs
//       reopenTextEdit), and its field read back with the kept length and digest -> {answer: {restored, reopened,
//       pressed, moved, count, length, window: {number}, previous, why?, reason?}, at}. Numbers, booleans and a fixed
//       `why` code; the digest never leaves the device. Hosted only, as field-empty. Every field command's failure names
//       its `why` (FIELD_WHY)
//   readings --run <dir> --scene textedit
//       ruling 1292's probe readings, recorded and never judged, by the same helper (./panel-ax.swift readings), a read
//       and no write: the scene window's Accessibility element count, one timed AXValue read of its field, and the app's
//       Edit > Undo item by fixed codes -> {answer: {read: true, elements, capped, valueMs, valueLength, undo} | {read:
//       false, why, reason}, at}. Hosted only, as field-empty
//   text-range --run <dir> --scene <id>
//       the selected range of the scene's text field (the first text area of the scene's process) and whether the app's
//       focused element is that field, by the approved bundle's `--probe text-view`, outside either engine (the caret
//       cells of #258 and #259, ./caret.mjs) -> {answer: {range, focused} | {error}, at}: offsets and booleans only
//   electron-mode --run <dir>
//       the Electron fixture's whole accessibility record (its app.isAccessibilitySupportEnabled readings, written to
//       the scene's user-data directory: fixtures/electron/main.js), each line kept as {at, enabled, source} only
//       -> {records}, null while no Electron scene is up or it wrote none. The run exports it before the scene goes down
//   electron-counters --run <dir>
//       the Electron fixture's side-effect counters (fixtures/electron/counters.js: the app's did-become-active and
//       did-resign-active, the window's, the page's and the text field's focus and blur), read from the scene's user-data
//       directory -> {answer: {seq, at, counts} | null, at}; null while no Electron scene is up or it wrote none
//   step <scenes-mac.mjs arguments>
//       one scenes command (activate, down) timed on the device clock -> {answer, at}; an activation also answers its own
//       check (activationCheck), `frontKey` {front, key}: the bundle ids then front and key, inside the step's window
//   alerts baseline|check --run <dir>
//       the paste rows' system-alert watch (./live-checks.mjs alertWatch, the live paste check's): the screen's windows
//       at the baseline kept in the run directory (numbers and owners only), then each check against it -> {abort, export}
//       (sanitized: alert processes' bundle ids and layers, title keywords, counts); no alert's text is ever read. A check
//       given --approved-runtime <home> and --approved-engine <bundle> leaves out the windows of the engine under test
//       (enginePids: an owner whose executable lies inside either), as it does the run's own; --hosted yes (a hosted
//       run) holds replayd's capture alert instead of aborting on it (live-checks.mjs alertWatch)
//   launched intent <scene> --run <dir>
//       journaled before a launch row's act is sent: the scene's bundle id, the device's time and the pids of that
//       bundle running at that moment -> {at, pids}. A controller that dies during or after the act leaves this, and
//       `launched quit` takes any process of the bundle started at or after that time and not in the snapshot as the
//       run's (the scenes' preflight refuses a foreign instance of the fixture, so such a process is the run's)
//   launched record <scene> --run <dir> --since <unix ms>
//       the app a launch row's engine brought up, identified at once (a process of the scene's bundle id the run's
//       scenes do not record, launched at or after --since; exactly one) and journaled with its start time in the run
//       directory (LAUNCHED_FILE), replacing the scene's intent -> {recorded, pid, candidates}
//   launched quit --run <dir>
//       every journaled launch that is still the same process (pid and start time), and every process an intent names
//       now, sent SIGTERM and awaited; the journal keeps what did not quit and every intent (its request may still be in
//       flight) -> {quit, remaining, gone, pending}. The run calls it after each launch row and before the put-back.
//   launched settle --run <dir>
//       once the live hold's recovery has stopped the serve and the engine (the work that could still launch): what the
//       journal names quit as it appears until none has appeared for 3 s, then the intents cleared; one still appearing
//       after 20 s keeps its intent -> {quit, remaining, pending, waitedMs}. The run and `native-matrix.mjs cleanup`
//       call it after the recovery, so a controller that died before the launched app appeared never strands it.
//   probe keystroke --run <dir> --window <pid,x,y,w,h> --text <letters, digits, inner dashes> --lead <ms> [--mode ansiKeys]
//   probe input-source --run <dir> --source <id> --lead <ms>
//       a scheduled probe (UserProbe's `keystroke --at`, `input-source --at`) launched now with its time `--lead` ms
//       ahead on this clock, and not awaited: the action it must fall inside is sent meanwhile. A keystroke is gated on
//       one of the run's own windows. Its handle is kept in the run directory (PROBE_FILE); one at a time
//       -> {scheduled, pid}
//   probe finish --run <dir>
//       the pending probe awaited (./live-device.mjs awaitProbe: bounded, killed past its bound) -> {answer}: the
//       keystroke's post time, send times, presses and units (and `refused`, why, when its gate refused: the named
//       window not shown to hold the keyboard), or the switch's time and the sources it read
//   source state|save|current|select|per-context|restore --run <dir> [--source <id>] [--value on|off]
//       the input source for the Unicode matrix (part 6), through the live harness's record and probe: whether this
//       device may write it (`state`: a GitHub-hosted runner, ruling 1188), with the owner's source and per-context
//       preference as they read now; the owner's saved before the first switch (./live-device.mjs saveInputSource,
//       first record wins), a source selected through `--probe input-source` and read back, the preference written and
//       read back, and the saved ones restored with the record kept, so the put-back's input-source step verifies them
//       again. `state` also names the sources the runner's setup could not enable (`venueMissing`, ruling 1189), which
//       the run never selects. Off a hosted runner every write (save, select, per-context, a scheduled input-source probe) is refused
//       before it is made: the run reads the owner's values and leaves the rows they do not allow NO VERDICT
//   load --run <dir>
//       the Mac's load averages over 1, 5 and 15 minutes, its uptime and its core count (the run's record of the load it
//       ran under, before its work and after its put-back) -> {loadavg, uptimeS, cpus}
//   windowless up --run <dir>
//       the windowless app of the "app with no window" refusal: a stay-open AppleScript applet with no window and no
//       reopen handler (built once, ad hoc signed, its own bundle id), launched in the background and journaled as a
//       launch -> {pid, app}
//
// What leaves the device: the run's own pids, bounds and window numbers, other applications' bundle ids, booleans and
// counts. Never a title, a value, or another application's pid or window.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import {cpus, homedir, loadavg, uptime} from 'node:os';
import {basename, isAbsolute, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchOf, quitOwned} from '../accept/fixture-app.mjs';
import {AX_STATE_SCRIPT, axStateReader, ownKeyWindow, sceneWindowOf} from '../hosted-sittings/key-window.mjs';
import {decodeRawWindows} from '../hosted-sittings/neutral-front.mjs';
import {deviceRecord, isGithubHosted, MOVE_REFUSED_OFF_HOSTED, moveRefusal, readRunnerRecord, venueInputMissingOf} from '../hosted-sittings/runner.mjs';
import {inputWriteRefusal} from './hitoolbox.mjs';
import {FRONT_WINDOW_SCRIPT} from '../accept/key-guard.mjs';
import {defaultIo as scenesIo, main as scenesMain, readState, reopenTextEdit, SCENES} from '../repl-parity/scenes-mac.mjs';
import {alertBoundsOf, isPanelWindow} from './alert-guard.mjs';
import {fieldRange} from './caret.mjs';
import {alertWatch, bundlePids} from './live-checks.mjs';
import {defaultIo, PROBE_MS, processTable, restoreInputSource, saveInputSource} from './live-device.mjs';
import {FIXTURE_ACCESSIBILITY_FILE, FIXTURE_COUNTERS_FILE} from './fixtures/electron-fixture.mjs';
import {ownedReading} from './oracle.mjs';
import {probeArgsProblem} from './probe-args.mjs';
import {parseAccessibilityRecord} from './residue-checks.mjs';

const SCRIPT = fileURLToPath(import.meta.url);
const SYSTEM_WINDOWS_SCRIPT = fileURLToPath(new URL('./system-windows.swift', import.meta.url));
const PANEL_AX_SCRIPT = fileURLToPath(new URL('./panel-ax.swift', import.meta.url));
// The scenes the launch path covers (part 4: the engine can launch them into their fixed state).
// The scenes whose launch path the matrix runs: the Electron fixture alone. TextEdit's is not run on a shared Mac (the
// spec's Decision Log, M2b.2 review): its first observation would capture the owner's restored windows or its iCloud
// Open panel, and isolating it would mean changing the owner's TextEdit state.
export const LAUNCHABLE = Object.freeze(['textedit', 'electron']);
export const LAUNCHED_FILE = 'matrix-launched.json';
const ALERT_BASELINE_FILE = 'matrix-alert-baseline.json';
const LAUNCH_QUIT_MS = 5_000;
// The settle's quiet period, its bound and its poll: a launch the stopped engine had in flight appears within seconds.
const SETTLE_QUIET_MS = 3_000, SETTLE_MAX_MS = 20_000, SETTLE_POLL_MS = 250;
// The windowless app: a stay-open applet, its own bundle id, built under the harness's cache.
export const WINDOWLESS = Object.freeze({bundleId: 'io.github.ssfskim.cua.fixture.windowless', name: 'cua Windowless Fixture'});
const WINDOWLESS_SOURCE = ['on idle', 'return 3600', 'end idle'];
const WINDOWLESS_CACHE = join(homedir(), 'Library/Caches/cua-harness/windowless');

const run = (cmd, args, options = {}) => execFileSync(cmd, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, ...options});
const timed = async fn => { const from = Date.now(); const answer = await fn(); return {answer, at: [from, Date.now()]}; };

// ---- the journal of launches -------------------------------------------------------------------------------------------

export const readLaunched = dir => { try { return JSON.parse(fs.readFileSync(join(dir, LAUNCHED_FILE), 'utf8')); } catch { return []; } };
const writeLaunched = (dir, list) => fs.writeFileSync(join(dir, LAUNCHED_FILE), `${JSON.stringify(list)}\n`, {mode: 0o600});

// The run's processes: its scenes' and its journaled launches'. -> [pid].
export const ownedPids = (state, launches = []) => [...Object.values(state?.scenes ?? {}).map(record => record?.pid), ...launches.map(l => l.pid)].filter(Number.isInteger);

// ---- reads ---------------------------------------------------------------------------------------------------------------

// The focus probe's report as it may leave the device: the value's hash only for the named window, which read() names
// only when it is the run's own. When the named window was not the focused one, `unnamed` records why, never judged:
// the probe's own Accessibility grant, whether it read a focused application and window at all, whether each was the
// named window's pid, and (only when the focused window is that owned pid's) its frame minus the named bounds, per axis.
// Another app's pid or bounds never leave. -> {appOwned, appPid, named, valueHash, unnamed?}.
export function ownedFocus(report, owned, window = null) {
  const pid = report?.focusedApp?.pid ?? null;
  const mine = Number.isInteger(pid) && owned.includes(pid), named = report?.named === true;
  const hash = named && /^[0-9a-f]{64}$/.test(report?.valueHash ?? '') ? report.valueHash : null;
  // The named window's title as its hash (ruling 1362): the identity a keystroke probe on it is handed (probeStart).
  const title = named && /^[0-9a-f]{64}$/.test(report?.titleHash ?? '') ? {titleHash: report.titleHash} : {};
  // Ruling 1383, the run's own app alone: the focused window's role and, a sheet focused, whether its AXParent is the
  // named window, that parent's title as its hash only then (what the keystroke probe holds the keyboard through); null
  // when the parent was unread.
  const role = mine && typeof report?.focusedWindow?.role === 'string' ? {focusedRole: report.focusedWindow.role.slice(0, 40)} : {};
  const sp = report?.sheetParent, parentNamed = sp?.named === true;
  const parent = mine && sp !== undefined ? {sheetParent: sp && typeof sp === 'object'
    ? {named: parentNamed, ...(parentNamed && /^[0-9a-f]{64}$/.test(sp.titleHash ?? '') ? {titleHash: sp.titleHash} : {})} : null} : {};
  const out = {appOwned: mine, appPid: mine ? pid : null, named, valueHash: hash, ...title, ...role, ...parent};
  if (named || !window) return out;
  const focused = report?.focusedWindow ?? null, windowNamed = Number.isInteger(focused?.pid) && focused.pid === window.pid;
  const frame = focused?.bounds, axes = ['x', 'y', 'width', 'height'];
  const deltas = windowNamed && frame && axes.every(k => Number.isFinite(frame[k])) ? Object.fromEntries(axes.map(k => [k, frame[k] - window.bounds[k]])) : null;
  return {...out, unnamed: {accessibility: typeof report?.accessibility === 'boolean' ? report.accessibility : null, appRead: Number.isInteger(pid),
    appNamed: pid === window.pid, windowRead: Number.isInteger(focused?.pid), windowNamed, deltas}};
}

// `pid,x,y,w,h` as the window it names.
const windowOf = text => { const [pid, x, y, width, height] = text.split(',').map(Number); return {pid, bounds: {x, y, width, height}}; };

// The oracle's reading. An unowned top window also records `engine`, recorded and never judged (./oracle.mjs sameFront
// does not read it): whether its owner runs from the engine under test's roots (enginePids; the vendor engine's cursor
// overlay), false when it runs from elsewhere, null when unresolved or no roots were given; never its pid. Only the
// owner's raw pid is kept during the reading; its path is resolved (a `ps`) after `at` closes and after the focus probe,
// so the lookup never shifts the reading's timings. The approved engine's own windows (the agent cursor's display-wide
// panel, #235, which never takes a key or the front) are passed over, as the keystroke probe's gate and the composition
// guard pass over them: the processes running from `approvedEngine` (bundlePids, read before the reading opens) are
// skipped by the front-window probe, so a transient ordering never makes the panel the oracle's front window. The
// vendor's are passed over alike (ruling 1219): its overlay and helper (com.openai.sky.CUAService,
// SkyComputerUseService) run from `approvedRuntime`, so both roots of the engine under test are skipped, as the alert
// watch leaves out both. `frontWindow`: every window so passed over above the top one ({bundleId, number, layer}) and
// the top window the read names ({owned, bundleId, number, ownerPid, layer}; another app's number and pid only on a
// GitHub-hosted runner, null on an owner's Mac), recorded and never judged.
// With `frontKey`, the front application (the front-window probe's lsappinfo reading) and the key one (the system-wide
// focused application, the focus probe's), each a bundle id or null when unread (./front-key.mjs). With `windowOrder`,
// the on-screen windows front to back (windowOrderOf). With `alertBounds`, the alert guard's reading (alertBoundsOf of
// one screen read, null when unread). With `keyWindow` (a scene), whether the scene's app holds its recorded window as
// its own key window (sceneKeyWindow). All inside the reading's `at`.
// io: {enginePids(bundles), frontWindow({skipPids}), probe(args), state(), launched(), watcherRuns(pid), executablePaths(pids),
// electronRecord(), windows(), screen() ({windows, displays}), guardScreen() (the alert guard's, read raw), axState(pid, 'x,y,w,h')}.
export function read({focus = null, watcher = null, approvedRuntime = null, approvedEngine = null, electronMode = false, frontKey = false, windowOrder = false, alertBounds = false, keyWindow = null, keyWindowNumber = null}, io) {
  const roots = [approvedRuntime, approvedEngine].filter(Boolean);
  const skipPids = roots.length ? io.enginePids(roots) : [];
  const from = Date.now();
  const owned = ownedPids(io.state(), io.launched());
  const raw = io.frontWindow({skipPids});
  const out = {reading: ownedReading(raw, owned), watcher: Number.isSafeInteger(watcher) && io.watcherRuns(watcher), frontWindow: frontWindowNamed(raw, owned, io)};
  const unownedTop = out.reading.topWindow?.owned === false ? {pid: raw.topWindow.ownerPid} : null;
  let report = null;
  if (focus !== null) {
    if (!/^\d+,-?\d+(\.\d+)?,-?\d+(\.\d+)?,\d+(\.\d+)?,\d+(\.\d+)?$/.test(focus)) throw new Error('--focus needs pid,x,y,w,h');
    if (!owned.includes(Number(focus.split(',')[0]))) throw new Error('--focus names a window of a process the run does not own');
    report = io.probe(['focus', '--window', focus]);
    out.focus = ownedFocus(report, owned, windowOf(focus));
  }
  if (frontKey) out.frontKey = {front: bundleOf(raw?.frontmost?.bundleId), key: keyOf(report ?? unnamedFocus(io))};
  if (windowOrder) out.windowOrder = windowOrderOf(io.windows(), owned, skipPids);
  if (alertBounds) out.alertBounds = guardReading(io);
  if (keyWindow !== null) out.ownKey = sceneKeyWindow(keyWindow, io, keyWindowNumber);
  const at = [from, Date.now()];
  if (unownedTop) out.reading.topWindow.engine = engineOwns(unownedTop.pid, [approvedRuntime, approvedEngine], io);
  if (electronMode) {
    const latest = electronModeRecord(io).records?.at(-1) ?? null;
    out.electronMode = latest && {enabled: latest.enabled, at: latest.at};
  }
  return {...out, at};
}

// #212's unsaved proof (ruling 1221, F2): the scene's window numbered `window` read by Accessibility at its bounds
// (../cursor-sitting/ax-state.swift document): whether a document on disk is behind it (AXDocument) and whether its
// edits are unsaved (AXEdited), booleans only. No folder is read, so no protected folder is asked for. Not taken (ok
// false, with why) when the scene is not up, the window list was unread or the window is not on screen. io: {state,
// windows, axDocument(pid, 'x,y,w,h')}. -> {ok, number, found?, document?, edited?, editedFrom?, reason?}.
export function documentState({scene, window}, io) {
  if (!SCENES[scene]) throw new Error('document needs --scene <scene>');
  if (!/^\d+$/.test(String(window ?? ''))) throw new Error('document needs --window <number>');
  const number = Number(window), pid = io.state().scenes?.[scene]?.pid;
  if (!Number.isSafeInteger(pid)) return {ok: false, number, reason: 'the scene is not up in this run'};
  let windows = null;
  try { windows = io.windows(); } catch { windows = null; }
  if (!Array.isArray(windows)) return {ok: false, number, reason: 'the window list was unread'};
  const w = sceneWindowOf(windows, {pid, number});
  if (!w) return {ok: false, number, reason: `window ${number} is not on screen`};
  const a = io.axDocument(pid, [w.bounds.x, w.bounds.y, w.bounds.width, w.bounds.height].join(','));
  if (a?.trusted !== true) return {ok: false, number, reason: 'the reader is not trusted for Accessibility'};
  const read = {found: a.found === true, document: typeof a.document === 'boolean' ? a.document : null, edited: typeof a.edited === 'boolean' ? a.edited : null, editedFrom: a.editedFrom ?? null};
  if (a.ok !== true) return {ok: false, number, ...read, reason: a.found === false ? 'Accessibility lists no window at its bounds'
    : (a.failed ?? []).includes('ambiguous') ? `Accessibility lists ${a.atBounds ?? 'several'} windows at its bounds: which one is the run's cannot be told` : `a read failed: ${(a.failed ?? []).join(', ') || 'unnamed'}`};
  return {ok: true, number, ...read};
}

// The typing fields the harness writes outside either engine, as the engine's emptyField finds them (./plan.mjs
// TEXT_FIELDS): the composing groups' user windows (./unicode-plan.mjs UNICODE_USERS) and the warm-up's venues (ruling
// 1278 (b), ./warm-up-run.mjs): TextEdit's document text view by its identifier ("First Text View"), the Chrome page's
// textarea and the Electron fixture's by their aria-labels ("Scene notes", "Fixture text": AXDescription or AXTitle as
// Chromium names them).
export const USER_FIELDS = Object.freeze({textedit: {role: 'AXTextArea', name: 'First Text View'}, chrome: {role: 'AXTextArea', name: 'Scene notes'},
  electron: {role: 'AXTextArea', name: 'Fixture text'}});
// Why a field write did not hold, as a fixed code beside the reason's sentence (`why`): what a public record keeps
// (./warm-up-run.mjs), never the sentence.
export const FIELD_WHY = Object.freeze(['off-hosted', 'unbound', 'venue-unbound', 'scene-not-up', 'windows-unread', 'window-off-screen', 'untrusted', 'no-window', 'windows-ambiguous', 'no-field',
  'fields-ambiguous', 'not-empty', 'value-unread', 'caret-elsewhere', 'not-kept', 'not-own-text', 'close-failed', 'sheet-unanswered', 'still-open', 'relaunched', 'reopen-failed', 'frame-changed', 'window-unconfirmed']);
// A refused write's code: off a hosted runner, or on one whose runner record is not this VM's and boot's (#560).
const refusedWhy = refused => (refused.refused === MOVE_REFUSED_OFF_HOSTED ? 'off-hosted' : 'unbound');
// The one field the AX helper would write in `scene`'s recorded window, or why there is none to write (`fail`: the
// command's answer, `failed` with the reason or the refusal). Hosted only, as every helper write. -> {field, pid,
// bounds} | {fail}.
function userFieldOf(scene, io, command, failed) {
  const field = USER_FIELDS[scene];
  if (!field) throw new Error(`${command} names a user window's scene (${Object.keys(USER_FIELDS).join(', ')})`);
  const refused = moveRefusal(io, null);
  if (refused) return {fail: {...failed, why: refusedWhy(refused), refused: refused.refused}};
  const record = io.state().scenes?.[scene], pid = record?.pid, number = record?.window?.number;
  if (!Number.isSafeInteger(pid) || !Number.isSafeInteger(number)) return {fail: {...failed, why: 'scene-not-up', reason: 'the scene is not up in this run'}};
  let windows = null;
  try { windows = io.windows(); } catch { windows = null; }
  if (!Array.isArray(windows)) return {fail: {...failed, why: 'windows-unread', reason: 'the window list was unread'}};
  const w = sceneWindowOf(windows, {pid, number});
  if (!w) return {fail: {...failed, why: 'window-off-screen', reason: `window ${number} is not on screen`}};
  return {field, pid, bounds: rectArg(w.bounds)};
}
const num = v => (Number.isSafeInteger(v) ? v : null);
// What the helper's answer says of the window before anything of its field: null when it was trusted and found exactly
// one of the app's windows at the bounds, else the command's answer ({...failed, why, reason}).
function windowFound(a, failed) {
  if (a?.trusted !== true) return {...failed, why: 'untrusted', reason: 'the helper is not trusted for Accessibility'};
  if (a.found !== true || a.kind !== 'window') return {...failed, why: 'no-window', reason: 'Accessibility lists no window at the scene window\'s bounds'};
  // The helper writes only under exactly one of the app's windows at the bounds (./panel-ax.swift windowMatches).
  if (a.windowMatches !== 1) return {...failed, windowMatches: num(a.windowMatches), why: 'windows-ambiguous', reason: `Accessibility lists ${num(a.windowMatches) ?? 'an unread number of'} of the app's windows at the scene window's bounds: which one is the scene's cannot be told`};
  return null;
}
const countFailure = count => (count === 0 ? {why: 'no-field', reason: 'Accessibility lists no matching field in the window'}
  : {why: 'fields-ambiguous', reason: `Accessibility lists ${count} matching fields in the window: which one is the field cannot be told`});
// The user window's field emptied by the harness's AX helper (./panel-ax.swift empty), outside either engine (ruling
// 1229(b)): emptied only when exactly one field matched and its value read back empty. Hosted only, as every helper
// write. io: {state, windows, panelAx(args), env?, platform?}. -> {emptied, count, settable, write, readBack, reads, why?,
// reason?} | {emptied: false, why, reason} | {emptied: false, why, refused}.
export function emptyUserField({scene}, io) {
  const found = userFieldOf(scene, io, 'field-empty', {emptied: false});
  if (found.fail) return found.fail;
  const a = io.panelAx(['empty', String(found.pid), found.bounds, found.field.role, found.field.name]);
  const unfound = windowFound(a, {emptied: false});
  if (unfound) return unfound;
  const read = {count: num(a.count) ?? 0, settable: typeof a.settable === 'boolean' ? a.settable : null, write: num(a.write), readBack: num(a.readBack), reads: num(a.reads) ?? 0};
  if (read.count !== 1) return {emptied: false, ...read, ...countFailure(read.count)};
  if (read.readBack === 0) return {emptied: true, ...read};
  return {emptied: false, ...read, why: 'not-empty', reason: `the field's value read back ${read.readBack === null ? 'nothing' : `${read.readBack} characters`} after the write (AXError ${read.write ?? 'none'})`};
}

// TextEdit's document kept as the scene made it around the warm-up's typing (ruling 1278 (b), ./warm-up-run.mjs): it is
// the frontmost cases' fixed text, so it is never emptied. The harness's AX helper puts the caret at the field's start
// and reads the field's length and digest (./panel-ax.swift caret), which stay on the device, in the run directory
// (KEPT_FILE, mode 600); the warm-up types there through the lane's engine; then the document is put back pristine, a
// new document opened from the run's file (reopenUserDocument), and its field read back with that length and digest.
// The digest leaves neither the device nor any answer.
const DIGEST = /^[0-9a-f]{64}$/;
export const KEPT_FILE = scene => `field-${scene}.kept`;
// io as emptyUserField's, with `dir` (the run directory). -> {placed, count, write, caret, length, why?, reason?} |
// {placed: false, why, reason} | {placed: false, why, refused}.
export function caretUserField({scene}, io) {
  const kept = join(io.dir, KEPT_FILE(scene));
  fs.rmSync(kept, {force: true});
  const found = userFieldOf(scene, io, 'field-caret', {placed: false});
  if (found.fail) return found.fail;
  const a = io.panelAx(['caret', String(found.pid), found.bounds, found.field.role, found.field.name]);
  const unfound = windowFound(a, {placed: false});
  if (unfound) return unfound;
  const caret = Number.isSafeInteger(a.caret?.location) && Number.isSafeInteger(a.caret?.length) ? {location: a.caret.location, length: a.caret.length} : null;
  const read = {count: num(a.count) ?? 0, write: num(a.write), caret, length: num(a.length)};
  const digest = typeof a.digest === 'string' && DIGEST.test(a.digest) ? a.digest : null;
  if (read.count !== 1) return {placed: false, ...read, ...countFailure(read.count)};
  if (read.length === null || digest === null) return {placed: false, ...read, why: 'value-unread', reason: 'the field\'s value was unread'};
  if (caret?.location !== 0 || caret.length !== 0) return {placed: false, ...read, why: 'caret-elsewhere', reason: `the caret read back ${caret ? `at ${caret.location} (length ${caret.length})` : 'unread'} after the write (AXError ${read.write ?? 'none'}), not at the field's start`};
  fs.writeFileSync(kept, `${JSON.stringify({length: read.length, digest})}\n`, {mode: 0o600});
  return {placed: true, ...read};
}
// The field-caret answer kept for `scene`. -> {length, digest} | null.
function keptOf(io, scene) {
  try {
    const k = JSON.parse(fs.readFileSync(join(io.dir, KEPT_FILE(scene)), 'utf8'));
    return Number.isSafeInteger(k?.length) && k.length >= 0 && DIGEST.test(String(k?.digest ?? '')) ? k : null;
  } catch { return null; }
}
const near = (a, b) => ['x', 'y', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) <= 2);
// TextEdit's document put back pristine (ruling 1292): what the warm-up typed is not stripped from the document it typed
// into, whose undo history, layout and attribute runs the typing and a strip would leave changed, but the document
// replaced, without TextEdit ever having no window. The scenes' own step (../repl-parity/scenes-mac.mjs reopenTextEdit)
// opens a pristine copy of the run's file beside it in the same TextEdit process; here the copy's field is read as
// `caret` reads it, at the copy's own frame, and must give the kept length and digest (`verify`); only then is the edited
// window closed by the harness's AX helper (./panel-ax.swift close: its close button, a sheet the close raised all the
// same answered Don't Save, never Save; the scene's launch argument NSCloseAlwaysConfirmsChanges NO keeps the close
// from prompting), and the copy moved to the scene's frame, the one the edited window had at the first swap (AXPosition
// alone, as placement moves a panel; a size that differs, a move that does not take, or a window list that does not
// show it there, is `frame-changed`). The run's binds (./run.mjs bindScene) and every
// device read (the state's window and file) then name the copy. io as caretUserField's, with sceneIo() (the scenes'
// device reads: appWindows, runningApps, openApp, now, sleep). -> {restored, reopened, pressed, sheet, moved, count,
// length, window: {number}, previous} | {restored: false, reopened?, window?, why, reason, ...} (reopened and window
// together: the copy the scene's) | {restored: false, why, refused}.
const SHEETS = ['none', 'answered', 'unanswered'];
export async function reopenUserDocument({scene}, io) {
  if (scene !== 'textedit') throw new Error('field-reopen names the textedit scene: its document is the one the harness opens again');
  const refused = moveRefusal(io, null);
  if (refused) return {restored: false, why: refusedWhy(refused), refused: refused.refused};
  const kept = keptOf(io, scene);
  if (!kept) return {restored: false, why: 'not-kept', reason: 'no field-caret answer is kept for the scene: nothing was opened'};
  const {role, name} = USER_FIELDS.textedit;
  let moved = null, read = {count: 0, length: null};
  const verify = ({bounds}) => {
    const a = io.panelAx(['caret', String(io.state().scenes.textedit.pid), rectArg(bounds), role, name]);
    const unfound = windowFound(a, {});
    if (unfound) return {fail: unfound};
    read = {count: num(a.count) ?? 0, length: num(a.length)};
    if (read.count !== 1) return {fail: countFailure(read.count)};
    if (read.length === null || typeof a.digest !== 'string') return {fail: {why: 'value-unread', reason: 'the copy\'s value was unread'}};
    if (read.length !== kept.length || a.digest !== kept.digest) return {fail: {why: 'not-own-text', reason: 'the copy did not read as the text kept before the typing'}};
    return {ok: true};
  };
  // The edited window's close, and the copy's when a failure before that close takes it back (unedited: no prompt).
  const close = ({pid, bounds}) => {
    const a = io.panelAx(['close', String(pid), rectArg(bounds)]);
    const unfound = windowFound(a, {});
    return unfound ? {fail: unfound} : {pressed: num(a.pressed), sheet: SHEETS.includes(a.sheet) ? a.sheet : null};
  };
  const place = ({number, bounds}, from) => {
    if (near(bounds, from)) return {bounds};
    const a = io.panelAx(['move', String(io.state().scenes.textedit.pid), rectArg(bounds), rectArg(from)]);
    moved = num(a?.position);
    const back = a?.readBack;
    if (back && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(back[k])) && near(back, from)) return {bounds: {x: back.x, y: back.y, width: back.width, height: back.height}};
    return {why: 'frame-changed', reason: `window ${number} opened at ${rectArg(bounds)} and read back ${back ? rectArg(back) : 'unread'} after its move (AXError ${moved ?? 'none'}), not at the scene's ${rectArg(from)}`};
  };
  const opened = await reopenTextEdit({run: io.dir, io: io.sceneIo(), verify, close, place});
  const done = {pressed: opened.closed?.pressed ?? null, sheet: opened.closed?.sheet ?? null, moved, ...read};
  // A copy that became the scene's is named by its window, so the run binds what the state records.
  if (!opened.reopened) return {restored: false, ...(opened.window ? {reopened: true, window: {number: opened.window.number}} : {}), ...done, why: opened.why, reason: opened.reason};
  return {restored: true, reopened: true, ...done, window: {number: opened.window.number}, previous: opened.previous};
}

// Ruling 1292's probe readings of the scene's window, by the harness's AX helper (./panel-ax.swift readings), a read
// that writes nothing: recorded beside the rows, never judged (./probe-readings.mjs). Hosted only, as every helper call.
// io as emptyUserField's. -> {read: true, count, elements, capped, valueMs, valueLength, undo} | {read: false, why,
// reason} | {read: false, why, refused}.
const UNDO_ITEMS = ['undo', 'cantUndo', 'other'];
export function readingsOf({scene}, io) {
  const found = userFieldOf(scene, io, 'readings', {read: false});
  if (found.fail) return found.fail;
  const a = io.panelAx(['readings', String(found.pid), found.bounds, found.field.role, found.field.name]);
  const unfound = windowFound(a, {read: false});
  if (unfound) return unfound;
  const u = a.undo ?? {};
  const undo = {item: UNDO_ITEMS.includes(u.item) ? u.item : null, action: typeof u.action === 'string' ? u.action.slice(0, 40) : null, enabled: typeof u.enabled === 'boolean' ? u.enabled : null};
  return {read: true, count: num(a.count) ?? 0, elements: num(a.elements), capped: typeof a.capped === 'boolean' ? a.capped : null,
    valueMs: Number.isFinite(a.valueMs) ? a.valueMs : null, valueLength: num(a.valueLength), undo};
}

// The frame of the one element of `role` in the scene's window, in that window's points (top-left origin), read by
// Accessibility outside either engine (../cursor-sitting/ax-state.swift field): what Chrome's drag grounds its points on,
// the hosted Chrome for Testing window's toolbar and infobars being whatever they are (ruling 1226). Not taken (ok false,
// with why) when the scene is not up, its window is not on screen, the reader is untrusted, or the window holds not
// exactly one element of the role: a field that cannot be told is no ground. io: {state, windows, axField(pid,
// 'x,y,w,h', role)}. -> {ok, window?: {width, height}, field?: {x, y, width, height}, reason?}.
export function fieldFrame({scene, role}, io) {
  if (!SCENES[scene]) throw new Error('field-frame needs --scene <scene>');
  if (!/^AX[A-Za-z]+$/.test(String(role ?? ''))) throw new Error('--role takes an AX role (AXTextArea)');
  const record = io.state().scenes?.[scene], pid = record?.pid, number = record?.window?.number;
  if (!Number.isSafeInteger(pid) || !Number.isSafeInteger(number)) return {ok: false, reason: 'the scene is not up in this run'};
  let windows = null;
  try { windows = io.windows(); } catch { windows = null; }
  if (!Array.isArray(windows)) return {ok: false, reason: 'the window list was unread'};
  const w = sceneWindowOf(windows, {pid, number});
  if (!w) return {ok: false, reason: `window ${number} is not on screen`};
  const a = io.axField(pid, [w.bounds.x, w.bounds.y, w.bounds.width, w.bounds.height].join(','), role);
  if (a?.trusted !== true) return {ok: false, reason: 'the reader is not trusted for Accessibility'};
  if (a.found === false) return {ok: false, reason: 'Accessibility lists no window at its bounds'};
  if (a.ok !== true) return {ok: false, reason: `a read failed: ${(a.failed ?? []).join(', ') || 'unnamed'}`};
  if (a.count === 0) return {ok: false, reason: `Accessibility lists no element of role ${role} in the window`};
  if (a.count !== 1) return {ok: false, reason: `Accessibility lists ${a.count} elements of role ${role} in the window: which one is the field cannot be told`};
  const f = a.frame;
  if (![f?.x, f?.y, f?.width, f?.height].every(Number.isFinite) || f.width <= 0 || f.height <= 0) return {ok: false, reason: 'a read failed: frame'};
  return {ok: true, window: {width: w.bounds.width, height: w.bounds.height}, field: {x: f.x - w.bounds.x, y: f.y - w.bounds.y, width: f.width, height: f.height}};
}

// The front-window probe's top window and the windows it passed over (see read). -> {top, skipped}.
function frontWindowNamed(raw, owned, io) {
  const top = raw?.topWindow ?? null, mine = top !== null && owned.includes(top.ownerPid), shown = mine || isGithubHosted(io.env ?? process.env, io.platform ?? process.platform);
  const number = n => (Number.isSafeInteger(n) ? n : null);
  return {top: top && {owned: mine, bundleId: bundleOf(raw.topBundleId), number: shown ? number(top.number) : null, ownerPid: shown ? number(top.ownerPid) : null, layer: 0},
    skipped: (Array.isArray(raw?.skipped) ? raw.skipped : []).map(w => ({bundleId: bundleOf(w?.bundleId), number: number(w?.number), layer: number(w?.layer) ?? 0}))};
}

// The alert guard's reading: one read of the screen (io.guardScreen, guardScreenOf's raw one), an unreadable one unread
// (null), never a screen free of alerts.
function guardReading(io) {
  let screen = null;
  try { screen = io.guardScreen(); } catch { return null; }
  return alertBoundsOf(screen?.windows, io.state().scenes, screen?.displays ?? undefined);
}

// The key-window reading (../hosted-sittings/key-window.mjs) of a scene the run put up, at the window a cell acts in:
// its process's frontmost window when the run launched the process (a document ⌘N opened, a sheet on it counting as
// its window), the recorded one for Finder, whose process also shows the owner's windows. Not taken (ok false, with
// why) when the scene is not up or the window list was not read.
// `own`: the number of a window the run opened on the scene for the case in force (../native-matrix/steps.mjs
// ownKeyWindowNumber; pilot C-3), read for in place of the scene's own window while it is on screen; one no longer on
// screen (closed) is read as no window at all would be: the scene's own lookup, `ownGone` naming the number.
// The focused window the reading carries (`focused`) is named `of`: the run's own window ('own'), the scene's recorded
// window ('scene'), or neither; a sheet is its parent's, and a sheet of the window read (`focusedWindow` 'sheet'), or
// that window itself, is the read window's: the own window's when it was read for, else the scene's.
export function sceneKeyWindow(scene, io, own = null) {
  const reading = sceneKeyWindowReading(scene, io, own);
  const f = reading.focused;
  if (!f || typeof f !== 'object') return reading;
  const ownNumber = own !== null && /^\d+$/.test(String(own)) ? Number(own) : null, sceneNumber = io.state().scenes?.[scene]?.window?.number ?? null;
  // Only from a window positively resolved: the sheet's parent, the window itself, or (when its frame joined none) the
  // window read when Accessibility named that one focused.
  const n = f.role === 'AXSheet' ? (Number.isSafeInteger(f.parent) ? f.parent : null) : f.number ?? (reading.focusedWindow === 'run' ? reading.number : null);
  const of = n !== null && n === ownNumber ? 'own' : n !== null && n === sceneNumber ? 'scene' : 'neither';
  return {...reading, focused: {...f, of}};
}
function sceneKeyWindowReading(scene, io, own) {
  const record = io.state().scenes?.[scene];
  if (!Number.isSafeInteger(record?.pid) || !Number.isSafeInteger(record?.window?.number)) return {scene, number: null, trusted: null, ok: false, reason: 'the scene is not up in this run'};
  let windows = null;
  try { windows = io.windows(); } catch { windows = null; }
  if (!Array.isArray(windows)) return {scene, number: null, trusted: null, ok: false, reason: 'the window list was unread'};
  const ownNumber = own !== null && /^\d+$/.test(String(own)) ? Number(own) : null;
  if (ownNumber !== null && sceneWindowOf(windows, {pid: record.pid, number: ownNumber})) {
    return {...ownKeyWindow(windows, {scene, pid: record.pid, number: ownNumber}, io.axState), own: true};
  }
  const number = SCENES[scene]?.process === 'run' ? null : record.window.number;
  return {...ownKeyWindow(windows, {scene, pid: record.pid, number, expect: record.window.number}, io.axState), ...(own !== null ? {ownGone: ownNumber ?? String(own)} : {})};
}

// The run's placement of a scene window (`frame` "x,y,w,h"): its recorded window, moved by the frame probe and read
// back; or for a panel (`openPanel`, `savePanel`) the panel's window numbered `window` (panelWindowOf), moved by the
// harness's own AX helper (./panel-ax.swift: AXPosition alone, never the engine under test, whose probe moves Finder
// windows only) and read back from the window list, the frame the alert guard reads (rulings 1195, 1196).
// io: {state(), probe(args), screen(), panelAx(args), env?, platform?}. -> {requested, readBack, matched, exitStatus,
// pid?, ax?}. A move is a hosted-only write: off a GitHub-hosted runner (the device's own environment, process's by
// default) nothing is read or asked of the probe or the helper: {requested, readBack: null, matched: false, exitStatus:
// null, refused}.
export function placeScene({scene, frame, window = null}, io) {
  const parts = String(frame ?? '').split(',').map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite)) throw new Error('--frame needs x,y,w,h');
  const requested = Object.fromEntries(['x', 'y', 'width', 'height'].map((k, i) => [k, parts[i]]));
  const refused = moveRefusal(io, requested);
  if (refused) return refused;
  const matches = readBack => ['x', 'y', 'width', 'height'].every(k => readBack?.[k] === requested[k]);
  if (PANEL_SCENES.includes(scene)) {
    const shown = panelWindowOf(io, window);
    const ax = io.panelAx(['move', String(shown.ownerPid), rectArg(shown.bounds), parts.join(',')]);
    const readBack = panelWindowOf(io, window, {gone: true})?.bounds ?? null;
    return {requested, readBack, matched: matches(readBack), exitStatus: null, pid: shown.ownerPid,
      ax: {trusted: ax?.trusted === true, found: ax?.found === true, size: ax?.size ?? null, position: ax?.position ?? null, readBack: ax?.readBack ?? null,
        ...(ax?.kind === 'sheet' ? {kind: 'sheet', parentPosition: ax.parentPosition ?? null} : {})}};
  }
  const record = io.state().scenes?.[scene];
  if (!Number.isSafeInteger(record?.pid) || !Number.isSafeInteger(record?.window?.number)) throw new Error(`--scene names no scene of the run that is up (${scene})`);
  const out = io.probe(['window-frame', '--pid', String(record.pid), '--window', String(record.window.number), '--frame', parts.join(',')]);
  const readBack = out?.readBack ?? null;
  return {requested, readBack, matched: out?.matched === true && matches(readBack), exitStatus: out?.exitStatus ?? null};
}
// The matrix's panel targets (./plan.mjs): TextEdit's Open panel and its Save sheet.
export const PANEL_SCENES = Object.freeze(['openPanel', 'savePanel']);
const rectArg = b => [b.x, b.y, b.width, b.height].join(',');
// A panel's window on screen by its number: the Open and Save panel service's own, or a window of the run's TextEdit
// that is not its recorded document (macOS 27 lists the panel under TextEdit's pid: pilot C-2's "textedit window 994").
// `gone`: null when it is not on screen, else that is an error. -> the window-list entry.
function panelWindowOf(io, window, {gone = false} = {}) {
  const textedit = io.state().scenes?.textedit ?? null;
  const listed = io.screen()?.windows;
  if (!Array.isArray(listed)) throw new UnreadList('the window list was not read');
  const shown = listed.find(w => w.number === Number(window)
    && (isPanelWindow(w) || (Number.isSafeInteger(textedit?.pid) && w.ownerPid === textedit.pid && w.number !== textedit.window?.number)));
  if (shown || gone) return shown ?? null;
  throw new Error(`--window names no panel window on screen (${window}): the panel service's, or one of the run's TextEdit other than its document`);
}
// The known panel cancelled on the device by the harness's AX helper (./panel-ax.swift cancel: its AXCancelButton, a
// Cancel button under it, or its AXCancel action; no pointer event, nothing the alert guard refuses; ruling 1195), then
// awaited gone from the window list, up to PANEL_GONE_READS reads PANEL_GONE_MS apart. Hosted only, as every panel write.
// io: {state(), screen(), panelAx(args), sleep(ms), env?, platform?}. -> {found, via, pressed, closed, pid} | {found:
// false, closed: true} (already gone) | {closed: false, refused} off a hosted runner.
export const PANEL_GONE_READS = 10, PANEL_GONE_MS = 300;
export async function cancelPanel({window}, io) {
  const refused = moveRefusal(io, null);
  if (refused) return {closed: false, refused: refused.refused};
  const before = panelState({window}, io);
  if (before.state !== 'open') return {found: false, closed: before.state === 'closed', state: before.state};
  const ax = io.panelAx(['cancel', String(before.shown.ownerPid), rectArg(before.shown.bounds)]);
  let state = 'open';
  for (let n = 0; n < PANEL_GONE_READS && state !== 'closed'; n++) {
    if (n) await io.sleep(PANEL_GONE_MS);
    state = panelState({window}, io).state;
  }
  return {found: ax?.found === true, via: ax?.via ?? null, pressed: ax?.pressed ?? null, ...(ax?.kind ? {kind: ax.kind} : {}), closed: state === 'closed', state, pid: before.shown.ownerPid};
}
// The frame of an element of the known panel (ruling 1203's fallback: the panel clamped short of the strip, a key case's
// input checked where it lands): `element` 'focused' (the app's focused element, in the panel's window) or 'search' (its
// search field), read by the AX helper (./panel-ax.swift element), no write. Hosted only, as every helper command.
// `hit` (`--with hit`, a field's read only): the element Accessibility finds at the field's centre, a system-wide
// hit-test the post-refusal diagnostic alone asks for (ruling 1214; ./run.mjs deviceFocusOf), never the guard's read.
// io: {state(), screen(), panelAx(args), env?, platform?}. -> {found, frame, inWindow, pid, hit?} | {frame: null, refused}.
export function panelElement({window, element, hit: withHit = false}, io) {
  if (!['focused', 'search', 'name'].includes(element)) throw new Error('--element is focused, search or name');
  const refused = moveRefusal(io, null);
  if (refused) return {frame: null, refused: refused.refused};
  const shown = panelWindowOf(io, window);
  const ax = io.panelAx(['element', String(shown.ownerPid), rectArg(shown.bounds), element, ...(withHit ? ['hit'] : [])]);
  const frame = ax?.frame && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(ax.frame[k])) ? ax.frame : null;
  const named = v => (typeof v === 'string' ? v.slice(0, 80) : null);
  const el = ax?.focusedElement;
  const hit = ax?.hit;
  return {found: ax?.found === true, frame, inWindow: ax?.inWindow ?? null, pid: shown.ownerPid,
    ...(el && typeof el === 'object' ? {focusedElement: {role: named(el.role), subrole: named(el.subrole), identifier: named(el.identifier)}} : {}),
    ...(hit && typeof hit === 'object' ? {hit: {role: named(hit.role), subrole: named(hit.subrole), identifier: named(hit.identifier), isField: typeof hit.isField === 'boolean' ? hit.isField : null}} : {})};
}
// The window list read with no write (allowed anywhere, as the alert guard's reads are): whether the known panel's
// window is on screen (`open`), gone (`closed`), or the list was not read (`unread`), never gone for a list unread. The
// run's close is decided by this reading, not by a lane's observation (./panels.mjs closePanel). -> {state, shown?}.
class UnreadList extends Error {}
export function panelState({window}, io) {
  let shown;
  try { shown = panelWindowOf(io, window, {gone: true}); } catch { return {state: 'unread'}; }
  return shown ? {state: 'open', shown} : {state: 'closed'};
}

// A bundle id as it may leave the device, or null.
const bundleOf = value => (typeof value === 'string' && value.length > 0 && value.length <= 255 ? value : null);
// The focus probe naming no window: the system-wide focused application, or null when the probe failed.
const unnamedFocus = io => { try { return io.probe(['focus']); } catch { return null; } };
const keyOf = report => bundleOf(report?.focusedApp?.bundleId);
// The on-screen windows front to back (./system-windows.swift, every layer) as they may leave the device: the run's own
// by pid, number, bundle id and layer; any other application's by its bundle id and layer only, never its pid, number,
// bounds or title; the engine under test's own windows (`skipPids`: the agent cursor's panel) passed over, as the front
// window's reading passes them. A list the window server did not answer stays unread (null), never an empty screen.
// -> [{owned, pid?, number?, bundleId, layer}] or null.
export function windowOrderOf(windows, owned, skipPids = []) {
  if (!Array.isArray(windows)) return null;
  const mine = new Set(owned), skip = new Set(skipPids);
  return windows.filter(w => !skip.has(w.ownerPid)).map(w => (mine.has(w.ownerPid)
    ? {owned: true, pid: w.ownerPid, number: w.number ?? null, bundleId: bundleOf(w.ownerBundleId), layer: w.layer ?? 0}
    : {owned: false, bundleId: bundleOf(w.ownerBundleId), layer: w.layer ?? 0}));
}

// The activate step's own check (./front-key.mjs `activate`; rulings 1136 and 1141): after the scenes command activated
// `app`, the front and key applications read (bundle ids, null when unread), again up to `reads` times `waitMs` apart while
// either is not `app`, since the system's focused application follows the front one asynchronously. -> {front, key}.
export async function activationCheck(app, io, {reads = 4, waitMs = 250} = {}) {
  let seen = {front: null, key: null};
  for (let n = 0; n < reads; n++) {
    if (n) await io.sleep(waitMs);
    seen = {front: bundleOf(io.frontWindow({})?.frontmost?.bundleId), key: keyOf(unnamedFocus(io))};
    if (seen.front === app && seen.key === app) break;
  }
  return seen;
}

// The Electron fixture's accessibility record, parsed (./residue-checks.mjs parseAccessibilityRecord) and kept to its
// three fields. io: {electronRecord()}: the record's text, or null. -> {records: [{at, enabled, source}] | null}.
export function electronModeRecord(io) {
  const text = io.electronRecord();
  return {records: text === null ? null : parseAccessibilityRecord(text).map(({at, enabled, source}) => ({at, enabled, source: typeof source === 'string' ? source.slice(0, 16) : null}))};
}
// A file's text from the Electron scene's user-data directory in the run's scene state, or null.
function electronFileIn(dir, name) {
  const userDataDir = readState(dir).scenes?.electron?.userDataDir;
  if (typeof userDataDir !== 'string') return null;
  try { return fs.readFileSync(join(userDataDir, name), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
const electronRecordIn = dir => electronFileIn(dir, FIXTURE_ACCESSIBILITY_FILE);
// The fixture's counters, kept to their fields (the file is rewritten whole, so a read sees one complete count).
// -> {seq, at, counts} | null.
function electronCountersIn(dir) {
  const text = electronFileIn(dir, FIXTURE_COUNTERS_FILE);
  if (text === null) return null;
  const {seq, at, counts} = JSON.parse(text);
  return {seq, at, counts: Object.fromEntries(Object.entries(counts ?? {}).filter(([, n]) => Number.isSafeInteger(n)))};
}

// Whether `pid` runs from the roots: true, false, or null when it does not resolve or no roots were given.
function engineOwns(pid, roots, io) {
  const prefixes = rootPrefixes(roots);
  if (!prefixes.length || !Number.isInteger(pid)) return null;
  const path = (io.executablePaths ?? executablePaths)([pid]).get(pid);
  return typeof path === 'string' ? underRoots(path, prefixes) : null;
}

// The scene's focused text element as a type_text's read-back would find it, read right after a typeUnconfirmed (#590;
// ruling 1223, R5 ii) by the harness's own reader, outside either engine: its role, character count (its value's length;
// the reader never reads a value) and selected range, each read that failed named with its AXError. Where the reader
// read the marked range (ruling 1229: an input method's composition still open in the element), `marked` (markedOf)
// and the element's frame, which tells the composing groups' prepared field from another, come with it.
// -> {ok, role, characters, selected, failed, errors, marked?, frame?} | {ok: false, reason}.
export function focusedText({scene}, io) {
  const pid = io.state().scenes?.[scene]?.pid;
  if (!Number.isSafeInteger(pid)) return {ok: false, reason: 'the scene is not up in this run'};
  let a;
  try { a = io.axText(pid); } catch (error) { return {ok: false, reason: String(error.message).slice(0, 160)}; }
  if (a?.trusted !== true) return {ok: false, reason: 'the reader is not trusted for Accessibility'};
  return {ok: a.ok === true, role: a.role ?? null, characters: a.characters ?? null, selected: a.selected ?? null, failed: a.failed ?? [], errors: a.errors ?? {},
    ...(a.marked === undefined ? {} : {marked: markedOf(a.marked), frame: a.frame ?? null})};
}

// The reader's marked-range reads (../cursor-sitting/ax-state.swift `text`) as presence and length only: the Cocoa
// text system's AXTextInputMarkedRange, a web view's AXTextInputMarkedTextMarkerRange with its length. Open when either
// reads a length above 0; closed when one reads 0 or answers no value (kAXErrorNoValue: the element keeps a marked
// range and none is open); else not known, with each read's AXError. -> {open, length} | {open: null, length: null, errors}.
const AX_NO_VALUE = -25212;
export function markedOf({range, rangeError, markerLength, markerError}) {
  const lengths = [range?.length, markerLength].filter(Number.isSafeInteger);
  if (lengths.some(n => n > 0)) return {open: true, length: Math.max(...lengths)};
  if (lengths.length || rangeError === AX_NO_VALUE || markerError === AX_NO_VALUE) return {open: false, length: 0};
  return {open: null, length: null, errors: {range: rangeError ?? null, marker: markerError ?? null}};
}

// Whether `pid` is still the activation watcher (the approved bundle's `--probe watch-activations`).
export const isWatcher = (table, pid) => table.some(p => p.pid === pid && /\/cua-engine --probe watch-activations\b/.test(p.command));

// The selected range of one of the run's scenes' text field, by the approved bundle's `--probe text-view` (the caret
// cells of #258 and #259, ./caret.mjs fieldRange: the first text area of the scene's process, read outside either
// engine). A probe that failed is the reading's error, never the command's. -> {range, focused} | {error}.
export function textRange(scene, io) {
  const pid = io.state().scenes?.[scene]?.pid;
  if (!Number.isSafeInteger(pid)) throw new Error(`--scene names no scene of the run that is up (${scene})`);
  try { return fieldRange(io.probe(['text-view', '--pid', String(pid)])); } catch (error) { return {error: String(error.message).slice(0, 160)}; }
}

// ---- the scheduled probes -------------------------------------------------------------------------------------------------

export const PROBE_FILE = 'matrix-probe.json';
const WINDOW_ARG = /^\d+,-?\d+(\.\d+)?,-?\d+(\.\d+)?,\d+(\.\d+)?,\d+(\.\d+)?$/;
const MAX_LEAD_MS = 30_000;

// A scheduled probe launched now, its handle kept; none while an earlier one may still act (probeStuck). A keystroke is
// handed the window's title as the harness read it when it selected the window (`titleHash`, the focus probe's; ruling
// 1362), which its gate and every key down check, or it is not launched. io: {dir, state(), launched(), now(),
// probeLaunch(args), probeStuck()}.
// -> {scheduled (the device time it acts at), pid}.
export function probeStart({kind, window, titleHash, text, mode, id, lead}, io) {
  const file = join(io.dir, PROBE_FILE);
  const busy = io.probeStuck?.();
  if (busy) throw new Error(`an earlier probe may still act: ${busy}`);
  if (fs.existsSync(file)) {
    // A handle marked stuck whose probe has since exited, or one past the probe's bound (a run that died before its
    // finish; the recovery stopped the probe): dropped.
    const left = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!left.stuck && !(io.now() - left.launchedAt > PROBE_MS)) throw new Error('a probe is already pending: finish it first');
    fs.rmSync(left.scratch, {recursive: true, force: true});
    fs.rmSync(file, {force: true});
  }
  if (!Number.isSafeInteger(lead) || lead < 0 || lead > MAX_LEAD_MS) throw new Error(`--lead needs the milliseconds ahead, at most ${MAX_LEAD_MS}`);
  let args;
  if (kind === 'keystroke') {
    if (!WINDOW_ARG.test(window ?? '')) throw new Error('--window needs pid,x,y,w,h');
    const [pid, ...bounds] = window.split(',');
    if (!ownedPids(io.state(), io.launched()).includes(Number(pid))) throw new Error('--window names a window of a process the run does not own');
    // Letters and digits, dashes inside (Acceptance 3's witness types a run-owned file's name), never a leading one.
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,15}$/.test(text ?? '')) throw new Error('--text is a few letters or digits, dashes inside');
    if (mode !== undefined && mode !== 'ansiKeys') throw new Error('--mode is ansiKeys or absent');
    if (!/^[0-9a-f]{64}$/.test(titleHash ?? '')) throw new Error('--title-hash needs the SHA-256 of the window\'s title read when it was selected');
    args = ['keystroke', ...(mode === 'ansiKeys' ? ['--ansi-keys'] : []), '--user-pid', pid, '--user-bounds', bounds.join(','), '--user-title-hash', titleHash];
  } else if (kind === 'input-source') {
    if (!/^[A-Za-z0-9._-]+$/.test(id ?? '')) throw new Error('--source needs an input source id');
    const refused = inputRefusal(io);
    if (refused) throw new Error(`probe input-source: refused: ${refused}`);
    args = ['input-source', id];
  } else throw new Error('probe keystroke or input-source');
  const scheduled = io.now() + lead;
  args.push('--at', String(scheduled));
  if (kind === 'keystroke') args.push(text);
  const handle = io.probeLaunch(args);
  fs.writeFileSync(file, `${JSON.stringify(handle)}\n`, {mode: 0o600});
  return {scheduled, pid: handle.pid ?? null};
}

// The pending probe awaited, its handle removed once it answered or was stopped. A probe that would not exit (`stuck`)
// keeps its handle, marked: the run's journal shows it running to the next command (probeStuck), which neither starts
// another probe nor switches or restores the source until it has exited. io: {dir, probeAwait(handle)}. -> {answer}.
export function probeFinish(io) {
  const file = join(io.dir, PROBE_FILE);
  if (!fs.existsSync(file)) throw new Error('no probe is pending');
  const handle = JSON.parse(fs.readFileSync(file, 'utf8'));
  let answer;
  try { answer = io.probeAwait(handle); } catch (error) {
    if (error.stuck) fs.writeFileSync(file, `${JSON.stringify({...handle, stuck: String(error.message).slice(0, 300)})}\n`, {mode: 0o600});
    else fs.rmSync(file, {force: true});
    throw error;
  }
  fs.rmSync(file, {force: true});
  return {answer};
}

// ---- the input source ----------------------------------------------------------------------------------------------------

// A source reading as it leaves the device: the current source's id and the keyboard layout key events are translated
// with (the probe's `layout`): a 2-Set selection made while a field holds focus reads 2SetKorean with the layout still
// ABC, the input method not engaged (MAWS B2).
const reading = probed => ({current: probed?.id ?? null, layout: probed?.layout ?? null});

// Why this device may not write the input source (ruling 1188, ./hitoolbox.mjs), or null on a GitHub-hosted runner.
// `io.env` and `io.platform` are the device's, the process's when not given.
const inputRefusal = io => inputWriteRefusal({env: io.env ?? process.env, platform: io.platform ?? process.platform});

// io: {probe(args), probeStuck(), readPerContext(), writePerContext(value), saveInput(), restoreInput({keep}), env?,
// platform?} (the restore holds behind a probe that may still act itself: ./live-device.mjs restoreInputSource).
export async function source(action, {id, value} = {}, io) {
  const refused = inputRefusal(io);
  if (refused && ['save', 'select', 'per-context'].includes(action)) throw new Error(`source ${action}: refused: ${refused}`);
  switch (action) {
    // `venueMissing`: the sources this runner's setup could not enable (ruling 1189), never selected by the run.
    case 'state': return {writable: !refused, ...(refused ? {refused} : {}), ...reading(io.probe(['input-source', 'current'])), perContext: io.readPerContext(),
      venueMissing: io.venueInputMissing?.() ?? []};
    // A baseline the restore could not put back is refused by the save itself ({refused}): the run switches nothing.
    case 'save': { const out = io.saveInput(); return {kept: out.kept, ...(out.refused ? {refused: out.refused} : {}), saved: out.saved ? {source: out.saved.source?.id ?? null, perContext: out.saved.perContext ?? null} : null}; }
    case 'current': return reading(io.probe(['input-source', 'current']));
    case 'select': {
      if (!/^[A-Za-z0-9._-]+$/.test(id ?? '')) throw new Error('--source needs an input source id');
      const busy = io.probeStuck?.();
      if (busy) throw new Error(`an earlier probe may still act: ${busy}`);
      const out = io.probe(['input-source', id]);
      return {selected: out?.selected === true, ...reading(io.probe(['input-source', 'current']))};
    }
    case 'per-context':
      if (!['on', 'off'].includes(value)) throw new Error('--value is on or off');
      io.writePerContext(value === 'on');
      return {perContext: io.readPerContext()};
    case 'restore': return io.restoreInput({keep: true});
    default: throw new Error('source state|save|current|select|per-context|restore');
  }
}

// ---- the load ----------------------------------------------------------------------------------------------------------

// io: {loadavg(), uptime(), cpus()}. -> {loadavg: [1, 5, 15 min], uptimeS, cpus}.
export const deviceLoad = (io = {loadavg, uptime, cpus: () => cpus().length}) =>
  ({loadavg: io.loadavg().map(x => Math.round(x * 100) / 100), uptimeS: Math.round(io.uptime()), cpus: io.cpus()});

// ---- the alert watch -----------------------------------------------------------------------------------------------------

// The processes of the engine under test: an owner whose executable lies inside the approved runtime's home or the
// approved engine bundle (the vendor engine's own cursor overlay is an on-screen window of its own). Exact by path
// prefix with a trailing separator, so a sibling directory never matches; an owner whose path does not resolve is not
// the engine. -> [pid].
export function enginePids(pids, roots, pathsOf) {
  const prefixes = rootPrefixes(roots);
  if (!prefixes.length || !pids.length) return [];
  const paths = pathsOf(pids);
  return pids.filter(pid => underRoots(paths.get(pid), prefixes));
}
const rootPrefixes = roots => roots.filter(Boolean).flatMap(root => { try { return [root, fs.realpathSync(root)]; } catch { return [root]; } })
  .map(root => `${root.replace(/\/+$/, '')}/`);
const underRoots = (path, prefixes) => typeof path === 'string' && prefixes.some(p => path.startsWith(p));

// Each live pid's executable path (ps's comm, the full path on macOS); a pid that is gone is absent. -> Map pid -> path.
export function executablePaths(pids, {exec = execFileSync} = {}) {
  if (!pids.length) return new Map();
  let out;
  try { out = exec('/bin/ps', ['-o', 'pid=,comm=', '-p', pids.join(',')], {encoding: 'utf8', env: {...process.env, LC_ALL: 'C'}, timeout: 10_000}); }
  catch (error) { out = String(error.stdout ?? ''); }
  return new Map(String(out).split('\n').map(line => /^\s*(\d+) (.+)$/.exec(line)).filter(Boolean).map(m => [Number(m[1]), m[2]]));
}

// io: {windows(), state(), launched(), executablePaths(pids), dir}; roots: the engine under test's (enginePids), for a check.
export function alerts(action, io, {approvedRuntime = null, approvedEngine = null, hosted = false} = {}) {
  const file = join(io.dir, ALERT_BASELINE_FILE);
  // An unread window list (./system-windows.swift) proves no screen free of alerts.
  const read = () => { const windows = io.windows(); if (!Array.isArray(windows)) throw new Error('the on-screen windows could not be read: the alert watch has nothing to judge'); return windows; };
  if (action === 'baseline') {
    const kept = read().map(w => ({number: w.number}));
    fs.writeFileSync(file, `${JSON.stringify(kept)}\n`, {mode: 0o600});
    return {baseline: kept.length};
  }
  if (action !== 'check') throw new Error('alerts baseline|check');
  if (!fs.existsSync(file)) throw new Error('no alert baseline in the run directory: run alerts baseline first');
  const windows = read(), owned = ownedPids(io.state(), io.launched());
  const others = [...new Set(windows.map(w => w.ownerPid))].filter(pid => Number.isInteger(pid) && !owned.includes(pid));
  const engine = enginePids(others, [approvedRuntime, approvedEngine], pids => (io.executablePaths ?? executablePaths)(pids));
  const watch = alertWatch(JSON.parse(fs.readFileSync(file, 'utf8')), windows, {runPids: [...owned, ...engine], hosted});
  return {abort: watch.abort, export: watch.export};
}

// ---- launches ------------------------------------------------------------------------------------------------------------

const launchable = scene => { if (!LAUNCHABLE.includes(scene)) throw new Error(`launched covers ${LAUNCHABLE.join(' and ')}, not ${scene}`); return SCENES[scene].bundleId; };
// lsappinfo's launch time is to the second: a process started in the same second as `at` counts as after it.
const floorSecond = at => Math.floor(at / 1000) * 1000;

// io: {state(), launched(), writeLaunched(list), runningApps(bundleId), now()}. -> {at, pids}.
export function launchIntent({scene}, io) {
  const bundleId = launchable(scene);
  const at = io.now(), pids = io.runningApps(bundleId).map(p => p.pid);
  io.writeLaunched([...io.launched().filter(l => !(l.intent && l.scene === scene)), {intent: true, scene, bundleId, at, pids}]);
  return {at, pids};
}

// io: {state(), launched(), writeLaunched(list), runningApps(bundleId), launchOf(pid)}.
export function recordLaunch({scene, since}, io) {
  const bundleId = launchable(scene);
  if (!Number.isSafeInteger(since)) throw new Error('--since needs a unix time in ms');
  const journal = io.launched(), recorded = new Set(ownedPids(io.state(), journal));
  const found = io.runningApps(bundleId).map(p => ({pid: p.pid, at: io.launchOf(p.pid)})).filter(p => !recorded.has(p.pid) && p.at !== null && p.at >= floorSecond(since));
  if (found.length !== 1) return {recorded: false, pid: null, candidates: found.length};
  io.writeLaunched([...journal.filter(l => !(l.intent && l.scene === scene)), {scene, bundleId, pid: found[0].pid, at: found[0].at}]);
  return {recorded: true, pid: found[0].pid, candidates: 1};
}

// The journal's launches still the same process, and the processes its intents left name: of the intent's bundle,
// started at or after the intent, not in its snapshot, not one of the run's recorded processes. Each process with the
// start time it had when found, so the quit signals only that process.
function journaledProcesses(journal, io) {
  const records = journal.filter(l => !l.intent), intents = journal.filter(l => l.intent);
  const same = records.filter(l => io.launchOf(l.pid) === l.at);
  const known = new Set([...ownedPids(io.state(), records), ...intents.flatMap(i => i.pids)]);
  const fromIntents = intents.flatMap(i => io.runningApps(i.bundleId).map(p => ({scene: i.scene, bundleId: i.bundleId, pid: p.pid, at: io.launchOf(p.pid)}))
    .filter(p => !known.has(p.pid) && p.at !== null && p.at >= floorSecond(i.at)));
  return {processes: [...same, ...fromIntents], gone: records.length - same.length};
}

// Quits every process the journal names now. An intent is kept whatever it found: the request it covers may still be in
// flight (a controller that died before the app appeared), so only settleLaunches clears it, once the work that could
// launch is stopped. -> {quit, remaining, gone, pending (the intents kept)}.
export async function quitLaunched(io) {
  const journal = io.launched(), intents = journal.filter(l => l.intent);
  const {processes, gone} = journaledProcesses(journal, io);
  if (!processes.length) { io.writeLaunched(intents); return {quit: 0, remaining: 0, gone, pending: intents.length}; }
  const {quit, remaining} = await io.quit(processes.map(l => l.pid));
  io.writeLaunched([...intents, ...processes.filter(l => remaining.includes(l.pid)).map(({scene, bundleId, pid, at}) => ({scene, bundleId, pid, at}))]);
  return {quit: quit.length, remaining: remaining.length, gone, pending: intents.length};
}

// The intents' end, called once the work that could still launch (the serve, the engine) is stopped: the journal's
// processes quit as they appear, until none has appeared for `quietMs`; then the intents are cleared. A launch still
// appearing at `maxMs` keeps its intent for the next cleanup. io: quitLaunched's, now(), sleep(ms).
// -> {quit, remaining, pending, waitedMs}.
export async function settleLaunches({quietMs = SETTLE_QUIET_MS, maxMs = SETTLE_MAX_MS} = {}, io) {
  const t0 = io.now();
  let quit = 0, remaining = 0, lastSeen = t0;
  if (!io.launched().some(l => l.intent)) {
    const out = await quitLaunched(io);
    return {quit: out.quit, remaining: out.remaining, pending: 0, waitedMs: 0};
  }
  for (;;) {
    const out = await quitLaunched(io);
    quit += out.quit; remaining = out.remaining;
    if (out.quit || out.remaining) lastSeen = io.now();
    if (!out.remaining && io.now() - lastSeen >= quietMs) {
      io.writeLaunched(io.launched().filter(l => !l.intent));
      return {quit, remaining, pending: 0, waitedMs: io.now() - t0};
    }
    if (io.now() - t0 >= maxMs) return {quit, remaining, pending: io.launched().filter(l => l.intent).length, waitedMs: io.now() - t0};
    await io.sleep(SETTLE_POLL_MS);
  }
}

// The windowless applet, built once per source (its bundle id rewritten, then signed ad hoc). -> its path.
export function windowlessApp({cache = WINDOWLESS_CACHE, exec = run} = {}) {
  const hash = createHash('sha256').update(JSON.stringify({WINDOWLESS, WINDOWLESS_SOURCE})).digest('hex').slice(0, 12);
  const app = join(cache, hash, `${WINDOWLESS.name}.app`);
  if (fs.existsSync(join(app, 'Contents', 'Info.plist'))) return app;
  fs.mkdirSync(cache, {recursive: true, mode: 0o700});
  const staging = fs.mkdtempSync(join(cache, '.staging-'));
  try {
    const built = join(staging, `${WINDOWLESS.name}.app`);
    exec('/usr/bin/osacompile', ['-s', '-o', built, ...WINDOWLESS_SOURCE.flatMap(line => ['-e', line])]);
    exec('/usr/bin/plutil', ['-replace', 'CFBundleIdentifier', '-string', WINDOWLESS.bundleId, join(built, 'Contents', 'Info.plist')]);
    exec('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', built]);
    fs.mkdirSync(join(cache, hash), {recursive: true, mode: 0o700});
    fs.renameSync(built, app);
    return app;
  } finally { fs.rmSync(staging, {recursive: true, force: true}); }
}

// Launches the windowless app in the background and journals it. io: {app(), open(app), runningApps, launchOf, launched,
// writeLaunched, sleep, now}.
export async function windowlessUp(io) {
  const app = io.app();
  const before = io.runningApps(WINDOWLESS.bundleId).map(p => p.pid);
  if (before.length) throw new Error('a windowless fixture already runs: quit it (native-matrix.mjs cleanup) and re-run');
  const since = io.now();
  io.open(app);
  for (const end = io.now() + 10_000; io.now() < end; await io.sleep(100)) {
    const found = io.runningApps(WINDOWLESS.bundleId).map(p => ({pid: p.pid, at: io.launchOf(p.pid)})).filter(p => p.at !== null && p.at >= Math.floor(since / 1000) * 1000);
    if (found.length === 1) {
      io.writeLaunched([...io.launched(), {scene: 'windowless', bundleId: WINDOWLESS.bundleId, pid: found[0].pid, at: found[0].at}]);
      return {pid: found[0].pid, app};
    }
  }
  throw new Error('the windowless fixture did not come up within 10 s');
}

// ---- compiled readers ----------------------------------------------------------------------------------------------------

// A Swift script compiled once into the run directory (by its source's hash) and reused. -> the binary's path.
export function compiled(script, dir, {exec = run} = {}) {
  const hash = createHash('sha256').update(fs.readFileSync(script)).digest('hex').slice(0, 12);
  const bin = join(dir, 'bin', `${basename(script, '.swift')}-${hash}`);
  if (fs.existsSync(bin)) return bin;
  fs.mkdirSync(join(dir, 'bin'), {recursive: true, mode: 0o700});
  const staging = `${bin}.${process.pid}`;
  exec('/usr/bin/swiftc', ['-O', script, '-o', staging], {timeout: 300_000});
  fs.renameSync(staging, bin);
  return bin;
}

// ---- the CLI -------------------------------------------------------------------------------------------------------------

function parse(argv) {
  const [command, ...rest] = argv, flags = {}, positional = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) { flags[rest[i].slice(2)] = rest[i + 1]; i++; } else positional.push(rest[i]);
  }
  return {command, positional, flags};
}
// The key-window reader for the run's directory (../hosted-sittings/key-window.mjs axStateReader: the sheet's bounds
// forwarded when asked). -> axState(pid, bounds, sheet?).
export const axStateOf = (dir, {exec = run, compile = compiled} = {}) => axStateReader(args => exec(compile(AX_STATE_SCRIPT, dir), args));
// The alert guard's screen reader for the run's directory: the window list read raw (system-windows.swift --raw) and
// decoded by ../hosted-sittings/neutral-front.mjs decodeRawWindows, so a window whose bounds did not decode, an alert's
// above all, reaches the guard with its bounds unread (which it refuses) instead of being dropped as the default reading
// drops it (ruling 1342; the guard device's own, scalpel-2#4). A reading that is not the raw one decodes to no list
// (unread). -> screen() -> {windows, displays}.
export const guardScreenOf = (dir, {exec = run, compile = compiled} = {}) => () => {
  const read = JSON.parse(exec(compile(SYSTEM_WINDOWS_SCRIPT, dir), ['--raw']));
  return {windows: decodeRawWindows(read), displays: read?.displays ?? null};
};
// The readings `read --with` adds.
const READ_WITH = Object.freeze(['front-key', 'window-order', 'alert-bounds']);
const USAGE = 'usage: matrix-device.mjs compile|read|text-range|focused-text|field-empty|field-caret|field-reopen|readings|field-frame|document|place|panel|electron-mode|electron-counters|alerts|launched|probe|source|load|windowless --run <dir> … | step <scenes-mac.mjs arguments>';
const sleep = ms => new Promise(done => setTimeout(done, ms));

// The `probe keystroke` command's arguments against their one table (./probe-args.json, ruling 1370), checked before the
// CLI reads or launches anything. Throws the table's words.
export const checkProbeArgs = argv => { const why = probeArgsProblem('device', argv); if (why) throw new Error(why); };

export async function main(argv, {io: given = {}} = {}) {
  if (argv[0] === 'probe' && argv[1] === 'keystroke') checkProbeArgs(argv);
  const {command, positional, flags} = parse(argv);
  if (!flags.run || !isAbsolute(flags.run)) throw new Error('--run <absolute directory> is required');
  fs.mkdirSync(flags.run, {recursive: true, mode: 0o700});
  const dir = fs.realpathSync(flags.run);
  const live = defaultIo(dir);
  const io = {
    dir, state: () => readState(dir), launched: () => readLaunched(dir), writeLaunched: list => writeLaunched(dir, list),
    frontWindow: ({skipPids = []} = {}) => JSON.parse(run(compiled(FRONT_WINDOW_SCRIPT, dir), ['front', ...skipPids.flatMap(pid => ['--skip-pid', String(pid)])])),
    enginePids: bundles => bundlePids(processTable(), bundles.flatMap(bundle => { try { return [bundle, fs.realpathSync(bundle)]; } catch { return [bundle]; } })),
    windows: () => JSON.parse(run(compiled(SYSTEM_WINDOWS_SCRIPT, dir), [])).windows,
    screen: () => JSON.parse(run(compiled(SYSTEM_WINDOWS_SCRIPT, dir), [])),
    guardScreen: guardScreenOf(dir),
    axState: axStateOf(dir),
    axDocument: (pid, bounds) => JSON.parse(run(compiled(AX_STATE_SCRIPT, dir), ['document', String(pid), bounds])),
    axText: pid => JSON.parse(run(compiled(AX_STATE_SCRIPT, dir), ['text', String(pid)])),
    axField: (pid, bounds, role) => JSON.parse(run(compiled(AX_STATE_SCRIPT, dir), ['field', String(pid), bounds, role])),
    panelAx: args => JSON.parse(run(compiled(PANEL_AX_SCRIPT, dir), args)),
    // The scenes' device reads for the reopen of TextEdit's document (../repl-parity/scenes-mac.mjs reopenTextEdit).
    sceneIo: () => scenesIo(),
    // A background row's user window raised to the top when its activation's wait missed (ruling 1221, H2), hosted only
    // and only on the machine and in the boot the device's record names (#560, moveRefusal).
    raiseWindow: (pid, bounds) => {
      const refused = moveRefusal(io, null);
      if (refused) throw new Error(`the raise of the run's window: refused: ${refused.refused}`);
      return JSON.parse(run(compiled(PANEL_AX_SCRIPT, dir), ['raise', String(pid), bounds]));
    },
    watcherRuns: pid => isWatcher(processTable(), pid),
    probe: live.probe, runningApps: live.runningApps, launchOf: pid => launchOf(pid), quit: pids => quitOwned(pids, {waitMs: LAUNCH_QUIT_MS}),
    app: () => windowlessApp(), open: app => run('/usr/bin/open', ['-n', '-g', '-a', app]), sleep, now: Date.now,
    probeLaunch: live.probeLaunch, probeAwait: live.probeAwait, probeStuck: live.probeStuck, readPerContext: live.readPerContext, writePerContext: live.writePerContext,
    saveInput: () => saveInputSource({io: live}), restoreInput: ({keep}) => restoreInputSource({io: live, keep}),
    venueInputMissing: () => venueInputMissingOf(readRunnerRecord()) ?? [],
    electronRecord: () => electronRecordIn(dir),
    // The device's runner record bound to this VM and boot, which every write after setup needs (#560, moveRefusal).
    binding: () => deviceRecord(),
    ...given,
  };
  const roots = {approvedRuntime: flags['approved-runtime'] ?? null, approvedEngine: flags['approved-engine'] ?? null};
  if (flags.hosted !== undefined && flags.hosted !== 'yes') throw new Error('--hosted yes is the one value');
  switch (command) {
    case 'compile': return {front: basename(compiled(FRONT_WINDOW_SCRIPT, dir)), windows: basename(compiled(SYSTEM_WINDOWS_SCRIPT, dir)), axState: basename(compiled(AX_STATE_SCRIPT, dir)),
      panelAx: basename(compiled(PANEL_AX_SCRIPT, dir))};
    case 'read': {
      if (flags['electron-mode'] !== undefined && flags['electron-mode'] !== 'latest') throw new Error('--electron-mode latest is the one reading');
      const also = flags.with === undefined ? [] : flags.with.split(',');
      if (also.some(w => !READ_WITH.includes(w))) throw new Error(`--with names readings of ${READ_WITH.join(', ')}`);
      if (flags['key-window'] !== undefined && !SCENES[flags['key-window']]) throw new Error('--key-window names a scene');
      return read({focus: flags.focus ?? null, watcher: flags.watcher === undefined ? null : Number(flags.watcher), electronMode: flags['electron-mode'] === 'latest',
        frontKey: also.includes('front-key'), windowOrder: also.includes('window-order'), alertBounds: also.includes('alert-bounds'), keyWindow: flags['key-window'] ?? null, keyWindowNumber: flags['key-window-number'] ?? null, ...roots}, io);
    }
    case 'electron-mode': return electronModeRecord(io);
    case 'text-range': return timed(() => textRange(flags.scene, io));
    case 'focused-text': return timed(() => focusedText({scene: flags.scene}, io));
    case 'place': return timed(() => placeScene({scene: flags.scene, frame: flags.frame, window: flags.window ?? null}, io));
    case 'panel':
      if (positional[0] === 'cancel') return timed(() => cancelPanel({window: flags.window}, io));
      if (positional[0] === 'state') return timed(() => { const {state} = panelState({window: flags.window}, io); return {state}; });
      if (positional[0] === 'element') {
        if (flags.with !== undefined && (flags.with !== 'hit' || flags.element === 'focused')) throw new Error('--with hit is the one reading of a field\'s panel element (search or name)');
        return timed(() => panelElement({window: flags.window, element: flags.element, hit: flags.with === 'hit'}, io));
      }
      throw new Error(USAGE);
    case 'electron-counters': return timed(() => electronCountersIn(dir));
    case 'step': {
      const from = Date.now();
      // The engine under test's processes by both roots (fix wave I5), as `read` passes them over, and the harness's raise.
      const engineRoots = [roots.approvedRuntime, roots.approvedEngine].filter(Boolean);
      const answer = await (io.scenes ?? scenesMain)(argv.slice(1), {raiseWindow: io.raiseWindow, ...(engineRoots.length ? {enginePids: () => io.enginePids(engineRoots)} : {})});
      const frontKey = positional[0] === 'activate' && SCENES[positional[1]] ? await activationCheck(SCENES[positional[1]].bundleId, io) : null;
      return {answer, at: [from, Date.now()], ...(frontKey ? {frontKey} : {})};
    }
    case 'alerts': return {...alerts(positional[0], io, {...roots, hosted: flags.hosted === 'yes'}), at: [Date.now(), Date.now()]};
    case 'launched':
      if (positional[0] === 'intent') return launchIntent({scene: positional[1]}, io);
      if (positional[0] === 'record') return recordLaunch({scene: positional[1], since: Number(flags.since)}, io);
      if (positional[0] === 'quit') return quitLaunched(io);
      if (positional[0] === 'settle') return settleLaunches({}, io);
      throw new Error(USAGE);
    case 'probe':
      if (positional[0] === 'finish') return timed(() => probeFinish(io));
      return timed(() => probeStart({kind: positional[0], window: flags.window, titleHash: flags['title-hash'], text: flags.text, mode: flags.mode, id: flags.source, lead: Number(flags.lead)}, io));
    case 'source': return timed(() => source(positional[0], {id: flags.source, value: flags.value}, io));
    case 'load': return timed(() => deviceLoad());
    case 'document': return timed(() => documentState({scene: flags.scene, window: flags.window}, io));
    case 'field-frame': return timed(() => fieldFrame({scene: flags.scene, role: flags.role}, io));
    case 'field-empty': return timed(() => emptyUserField({scene: flags.scene}, io));
    case 'field-caret': return timed(() => caretUserField({scene: flags.scene}, io));
    case 'field-reopen': return timed(() => reopenUserDocument({scene: flags.scene}, io));
    case 'readings': return timed(() => readingsOf({scene: flags.scene}, io));
    case 'windowless':
      if (positional[0] === 'up') return timed(() => windowlessUp(io));
      throw new Error(USAGE);
    default: throw new Error(USAGE);
  }
}

if (process.argv[1] && SCRIPT === fs.realpathSync(process.argv[1])) {
  main(process.argv.slice(2)).then(
    out => { process.stdout.write(JSON.stringify(out) + '\n'); },
    error => { process.stdout.write(JSON.stringify({error: error.message}) + '\n'); process.exitCode = 1; });
}
