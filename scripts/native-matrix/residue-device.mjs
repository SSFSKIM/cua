// The device side of M2b.1b's residue cells (./residue-checks.mjs names them; ./live.mjs runs them; ./live-device.mjs
// dispatches its commands here): route4, minimized-select, enablement and the cua lane and position reads of hscroll.
// The menu cell's cua lane is ./live-device.mjs menuCheck. Same discipline as the rest of the hold harness: cua's lane
// talks to the approved engine's socket, one connection per command unless a cell is about connections; every
// screenshot removed once its answer is in; nothing but booleans, ranges, scroll values, routes, error names and
// bounded sentences returned.
import * as fs from 'node:fs';
import {join} from 'node:path';
import {FIXTURE_ACCESSIBILITY_FILE} from './fixtures/electron-fixture.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {ownershipProblems} from './goldens-device.mjs';
import {activationsOf, attempt, getState, until} from './live-device.mjs';
import {enablementOf, minimizeButton, textArea} from './live-checks.mjs';
import {ROUTE4_AUTO_AFTER_FRONT_MS, ROUTE4_AUTO_ATTEMPTS, ROUTE4_AUTO_LANDS, ROUTE4_AUTO_PLAIN, ROUTE4_AUTO_PLAIN_PACE_MS, ROUTE4_AUTO_LETTER, ROUTE4_AUTO_PAGE_TITLE, ROUTE4_IDLE_CONTROL_TEXT, ROUTE4_IDLE_TYPED, SELECT_BEFORE, SELECT_MINIMIZED, hscrollStartProblem, hscrollVerticalStart, minimizedSelectRanges, modeAt, parseAccessibilityRecord, pageEventsOf, pageTarget, preparedEngineSettings, rangeOf, route4AutoProbeArgs} from './residue-checks.mjs';

// ---- `--probe text-view` -----------------------------------------------------------------------------------------

// The run's text view as the probe reads it (TextViewProbe.swift): of the process's windows, the one with a text area
// (the scene's only window), its minimized flag, selected range and scroll-bar values, and whether the app's focused
// element is that text area; whether the text area's midpoint shows (as an element scroll's preparation reads it).
// -> {minimized, range, horizontal, vertical, horizontalEnabled, midpointShows, focusedRole, focusedIsTextArea} or {error}.
export function textViewOf(answer) {
  if (!answer || answer.error) return {error: String(answer?.error ?? 'no answer').slice(0, 300)};
  const windows = Array.isArray(answer.windows) ? answer.windows : [];
  const index = windows.findIndex(w => w?.textArea);
  if (index < 0) return {error: 'no window of the process shows a text area'};
  const w = windows[index], bars = w.textArea.scrollBars ?? {};
  const number = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {minimized: w.minimized === true, range: w.textArea.selectedRange ?? null, horizontal: number(bars.horizontal), vertical: number(bars.vertical),
    horizontalEnabled: typeof bars.horizontalEnabled === 'boolean' ? bars.horizontalEnabled : null,
    midpointShows: typeof w.textArea.midpointShows === 'boolean' ? w.textArea.midpointShows : null, focusedRole: answer.focused?.role ?? null, focusedIsTextArea: answer.focused?.textAreaOfWindow === index};
}
const readTextView = (io, pid) => { try { return textViewOf(io.probe(['text-view', '--pid', String(pid)])); } catch (error) { return {error: String(error.message).slice(0, 300)}; } };

// ---- route4 ------------------------------------------------------------------------------------------------------

// Route 4 live without the owner's ~/.config/cua/engine.json: the engine reads its settings from $HOME/.config/cua/
// engine.json (Config.swift, HOME before NSHomeDirectory), and LaunchServices passes `open --env HOME=<dir>` to the app
// it launches, so the approved bundle is launched here under a prepared home (inside the run directory) whose
// engine.json gives the scene's TextEdit route 4, the owner's own peerPolicy and routes copied in (read, never
// written). `status.routes` must name it before anything is sent. The run's TextEdit is behind the run's Finder window:
// a selection is set by Accessibility (read back by `--probe text-view`), then a synthesized click on the text area (no
// AXPress: route 3's place, route 4 by the override) must collapse it to a caret the probe reads, by route 4, with Finder frontmost again, its window on top and the engine's read
// of Finder's key window the same as before (keyWindowRestored). The activation watcher records what route 4
// activated. The engine launched under the prepared home is shut down before the cell returns, whatever happened, so
// no later client meets it; the put-back's engine stop covers a cell that died.
export const ROUTE4_HOME = 'route4-home';
export async function route4Check({record, user, io, run, screenshots}) {
  const userInFront = () => io.frontmost()?.pid === user.pid;
  if (!userInFront()) return {problem: 'the user window (the run\'s Finder) is not in front; nothing was sent'};
  const home = join(run, ROUTE4_HOME), steps = {};
  fs.rmSync(home, {recursive: true, force: true});
  fs.mkdirSync(join(home, '.config/cua'), {recursive: true, mode: 0o700});
  fs.writeFileSync(join(home, '.config/cua/engine.json'), `${JSON.stringify(preparedEngineSettings(io.ownerEngineSettings(), record.bundleId ?? TEXTEDIT_BUNDLE_ID))}\n`, {mode: 0o600});
  let problem = null, client = null, watch = null;
  try {
    steps.engineStopBefore = await io.stop();
    client = io.clientUnderHome(home);
    const status = await client.status();
    steps.override = {read: status?.routes?.[record.bundleId ?? TEXTEDIT_BUNDLE_ID] === 4, routes: Object.keys(status?.routes ?? {}).length};
    if (!steps.override.read) return {problem: 'the engine launched under the prepared home did not read its route-4 override; nothing was sent', steps};
    watch = io.watch.start();
    const app = record.app, observe = () => getState(client, app, screenshots);
    let shot = await observe();
    const owned = ownershipProblems('textedit', shot, record);
    if (owned.length) return {problem: `the observation is not the run's TextEdit window (${owned.map(p => p.code).join(', ')}); nothing was sent`, steps};
    const expected = rangeOf(textArea(shot)?.value, SELECT_MINIMIZED);
    const selected = await attempt(() => client.execute('select_text', {app, element: textArea(shot).token, text: SELECT_MINIMIZED}, {lineage: shot.lineage}));
    steps.preparedRange = readTextView(io, record.pid).range ?? null;
    steps.prepared = selected.ok && expected !== null && steps.preparedRange?.location === expected.location && steps.preparedRange?.length === expected.length;
    shot = await observe();
    steps.userInFrontBefore = userInFront();
    const topBefore = io.frontWindow()?.topWindow ?? null;
    steps.topBeforeIsUser = topBefore?.ownerPid === user.pid && topBefore?.number === user.window.number;
    if (!steps.prepared || !steps.userInFrontBefore) return {steps};
    steps.click = await attempt(() => client.execute('click', {app, element: textArea(shot).token}, {lineage: shot.lineage}));
    const top = io.frontWindow()?.topWindow ?? null;
    steps.after = {frontRestored: userInFront(), topWindowRestored: top?.ownerPid === user.pid && top?.number === user.window.number};
    // Delivery is the caret the probe reads on the text area itself: the observation's selected text goes through the
    // focused element, whose failed read shows no selection as a collapsed one does.
    const landed = readTextView(io, record.pid);
    steps.landedRange = landed.range ?? null;
    if (landed.error) steps.landedError = landed.error;
  } catch (error) {
    problem = `the route4 check stopped: ${String(error.message).slice(0, 300)}`;
  } finally {
    if (watch) steps.activations = activationsOf(await io.watch.stop(watch), watch);
    client?.close();
    try { steps.engineStopAfter = await io.stop(); } catch (error) { steps.engineStopAfter = {error: String(error.message).slice(0, 300)}; problem ??= 'the engine launched under the prepared home could not be stopped'; }
    fs.rmSync(home, {recursive: true, force: true});
  }
  return {...(problem ? {problem} : {}), steps};
}

// ---- route4-idle (#655) -------------------------------------------------------------------------------------------

// The typing's schedule: the first piece this long after the probes are launched (their launches fit inside it), each
// next piece this much later, the click this long after the first piece; and how long the typing is left idle before
// the control, past route 4's bound.
export const ROUTE4_IDLE_TIMING = Object.freeze({leadMs: 6_000, spacingMs: 400, clickAfterMs: 250, quietMs: 2_000});

// An answer as the route4-idle and route4-auto verdicts read it: ok (with its note, a bounded sentence, when it has
// one) or the error's name, code and bounded sentence, and the input meta's route, interval, receipt, idle readings,
// interruption account and, for route 4, its reason, restore and press report (all value-free).
async function answered(fn) {
  const keep = meta => (meta ? {inputRoute: meta.inputRoute ?? null, startedAt: meta.startedAt ?? null, endedAt: meta.endedAt ?? null, receivedAt: meta.receivedAt ?? null,
    ...(meta.foregroundIdle ? {foregroundIdle: meta.foregroundIdle} : {}), ...(meta.interruption ? {interruption: meta.interruption} : {}),
    ...Object.fromEntries(['foregroundReason', 'foregroundRestored', 'foregroundPressedInFront'].filter(k => meta[k] !== undefined).map(k => [k, meta[k]]))} : null);
  try {
    const {result} = await fn();
    return {ok: true, meta: keep(result?.meta), ...(typeof result?.note === 'string' ? {note: result.note.slice(0, 600)} : {})};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, ...(Number.isInteger(error?.code) ? {code: error.code} : {}), message: String(error?.message ?? error).slice(0, 600), meta: keep(error?.meta)};
  }
}

// Route 4 while the person types (#655), on a hosted runner (./route4-idle-hosted.mjs supplies `io` and `record`): the
// person's TextEdit in front, the fixture app (./fixtures/route4-idle-fixture.swift, given route 4 by the prepared
// engine.json) behind it. The refusal: keystroke probes type ROUTE4_IDLE_TYPED into TextEdit at the HID tap, one piece
// every spacingMs, and a click on the fixture's text view is sent while they do; then whether anything reached the
// fixture (its own record of its text), whether TextEdit holds every piece and stayed in front. The control, once the
// typing has been idle for quietMs: an observation of the fixture, the engine's own type_text into TextEdit, a click on
// the fixture at once and a second as soon as it answers; then the fixture's text and the front again.
// record: {fixture: {app, bundleId, pid}, textEdit: {app, pid}}. io: {client, frontmost, frontWindow, probeLaunch,
// probeAwait, fixtureText, now, sleep}. Only booleans, times, readings, routes and bounded sentences are returned.
export async function route4IdleCheck({record, io, timing = ROUTE4_IDLE_TIMING}) {
  const steps = {}, {fixture, textEdit} = record;
  const observe = async app => (await io.client.execute('get_app_state', {app, includeScreenshot: false})).result;
  const textEditInFront = () => io.frontmost()?.pid === textEdit.pid;
  try {
    const status = await io.client.status();
    steps.override = status?.routes?.[fixture.bundleId] === 4;
    if (!steps.override) return {problem: 'the engine did not read the prepared route-4 override for the fixture; nothing was sent', steps};
    let shot = await observe(fixture.app);
    if (!textArea(shot)) return {problem: 'the fixture\'s observation shows no text area; nothing was sent', steps};
    const top = io.frontWindow()?.topWindow ?? null;
    steps.textEditInFront = textEditInFront() && top?.ownerPid === textEdit.pid;
    steps.namedBounds = top?.bounds ?? null;
    if (!steps.textEditInFront) return {steps};
    const b = top.bounds, first = io.now() + timing.leadMs;
    const handles = ROUTE4_IDLE_TYPED.map((piece, i) => io.probeLaunch(['keystroke', '--user-pid', String(textEdit.pid), '--user-bounds', `${b.x},${b.y},${b.width},${b.height}`,
      '--at', String(first + i * timing.spacingMs), piece]));
    steps.launchSlackMs = first - io.now();
    await io.sleep(Math.max(0, first + timing.clickAfterMs - io.now()));
    steps.refusal = await answered(() => io.client.execute('click', {app: fixture.app, element: textArea(shot).token}, {lineage: shot.lineage}));
    steps.probes = handles.map(handle => {
      try { const out = io.probeAwait(handle); return {exitStatus: out?.exitStatus ?? null, postedAt: out?.postedAt ?? null, units: out?.units ?? null, ...(out?.error ? {error: String(out.error).slice(0, 300)} : {}), ...(out?.refused ? {refused: String(out.refused).slice(0, 300)} : {})}; }
      catch (error) { return {exitStatus: null, error: String(error.message).slice(0, 300)}; }
    });
    // A probe stopped by its gate: the windows in front then, for the record (owner, pid and bounds only).
    if (steps.probes.some(p => p.exitStatus !== 0) && io.windowOrder) {
      try { steps.orderAfterTyping = (io.windowOrder() ?? []).slice(0, 4).map(w => ({ownerName: w.ownerName ?? null, ownerPid: w.ownerPid ?? null, bounds: w.bounds ?? null})); }
      catch (error) { steps.orderAfterTyping = {error: String(error.message).slice(0, 200)}; }
    }
    steps.fixtureUnchangedAfterTyping = io.fixtureText() === '';
    steps.textEditInFrontAfterTyping = textEditInFront();
    let person = await observe(textEdit.app);
    steps.textEditHoldsTyped = typeof textArea(person)?.value === 'string' && textArea(person).value.includes(ROUTE4_IDLE_TYPED.join(''));
    await io.sleep(timing.quietMs);
    shot = await observe(fixture.app);
    person = await observe(textEdit.app);
    steps.typeText = await answered(() => io.client.execute('type_text', {app: textEdit.app, text: ROUTE4_IDLE_CONTROL_TEXT}, {lineage: person.lineage}));
    // Both clicks on the one observation, the second sent as soon as the first answers: an observation between them
    // took the second past the bound of the first's events (run 47628514773).
    steps.controlClicks = [];
    for (let i = 0; i < 2; i++) steps.controlClicks.push(await answered(() => io.client.execute('click', {app: fixture.app, element: textArea(shot).token}, {lineage: shot.lineage})));
    steps.fixtureUnchangedAfterControl = io.fixtureText() === '';
    steps.textEditInFrontAfterControl = textEditInFront();
    return {steps};
  } catch (error) {
    return {problem: `the route4-idle check stopped: ${String(error.message).slice(0, 300)}`, steps};
  }
}

// ---- route4-auto (#654) -------------------------------------------------------------------------------------------

// The cell's pace: how long the machine is left without the cell's own presses before a click (past route 4's 1000 ms
// idle bound), how long the page's events are given to arrive after an answer, how long the page's web area is waited
// for in Chrome for Testing's observation, how far ahead of its start a keystroke probe is launched (its `open` and
// identification fit inside it), how long after that start the click goes, and how long the probe then waits for the
// page's window to come in front.
export const ROUTE4_AUTO_TIMING = Object.freeze({quietMs: 1_500, settleMs: 750, warmMs: 20_000, probeLeadMs: 2_500, afterAtMs: 150, awaitFrontMs: 5_000});

// A keystroke probe's answer as the cell keeps it: its exit, when its key went (unix ms), and its bounded sentence.
const probeOutcome = out => ({exitStatus: out?.exitStatus ?? null,
  outcome: out?.exitStatus === 0 ? 'typed' : out?.aborted ? 'aborted' : out?.refused ? 'refused' : out?.exitStatus === 4 ? 'not in front' : out?.error ? 'error' : 'unknown',
  ...(Number.isFinite(out?.sentAt) ? {sentAt: out.sentAt} : {}), ...(Number.isFinite(out?.sentDoneAt) ? {sentDoneAt: out.sentDoneAt} : {}),
  ...(out?.error ? {error: String(out.error).slice(0, 300)} : {}), ...(out?.refused ? {refused: String(out.refused).slice(0, 300)} : {})});

// Route 4 taken automatically (#654), on a hosted runner (./route4-auto-hosted.mjs supplies `io` and `record`): the
// person's TextEdit in front, Chrome for Testing behind it on the cell's loopback page (a full-page div with a click
// listener: no role, link or tabindex, which route 3 refuses to click in the background), the page reporting each trusted
// or untrusted click and key down to the cell's server. Each click is a coordinate click at the page's centre in the
// observation's screenshot (pageTarget), sent only with TextEdit frontmost and the machine left quiet of the cell's own
// presses past route 4's bound. Lands: the engine launched with no route entry for Chrome for Testing, three clicks.
// Key in front: ROUTE4_AUTO_ATTEMPTS attempts, each a keystroke probe naming the page's window (pid and bounds from the
// window list) that waits for it to come in front and types one letter at the HID tap, then the click; the probe's
// answer, the page's events since the click was sent, and whether TextEdit's text grew (its length only). Opted out:
// the engine relaunched with routes {<Chrome for Testing>: 3} and read back, one click. A phase whose precondition fails
// records it as its `problem` and sends nothing more; the next phase checks its own.
// record: {chrome: {app, bundleId}, textEdit: {app, pid}, pageTitle?, letter?}. io: {relaunch(routes) -> client (the
// engine stopped and started again on engine.json holding `routes`, or none), frontmost, chromeWindow -> {pid, bounds} |
// null, probeLaunch, probeAwait, events -> [page event] (the server's, in arrival order), screenshots, now, sleep}.
// Only booleans, counts, times, routes, error names and bounded sentences are returned.
export async function route4AutoCheck({record, io, timing = ROUTE4_AUTO_TIMING}) {
  const {chrome, textEdit} = record, letter = record.letter ?? ROUTE4_AUTO_LETTER, title = record.pageTitle ?? ROUTE4_AUTO_PAGE_TITLE;
  const steps = {lands: {clicks: []}, plainUse: {clicks: []}, keyInFront: {attempts: []}, optOut: {}};
  const stopped = (phase, error) => `the ${phase} phase stopped: ${String(error?.message ?? error).slice(0, 300)}`;
  const textEditInFront = () => io.frontmost()?.pid === textEdit.pid;
  // The cell's own last press (a click's button, a probe's key), which route 4's machine-wide idle reading counts.
  let lastOwn = io.now();
  const quiet = async () => { const wait = lastOwn + timing.quietMs - io.now(); if (wait > 0) await io.sleep(wait); return io.now() - lastOwn; };
  const aim = async client => { const shot = await getState(client, chrome.app, io.screenshots); return {shot, target: pageTarget(shot, title)}; };
  // The page's target found at one point in two observations in a row: Chrome builds its tree once asked, and a bar
  // that comes in later (Chrome for Testing's) moves the page.
  const steadyAim = async client => {
    let previous = null;
    for (const t0 = io.now(); ;) {
      const {shot, target} = await aim(client);
      if (target && previous && target.x === previous.x && target.y === previous.y) return {shot, target};
      if (io.now() - t0 >= timing.warmMs) return {shot, target: null};
      previous = target;
      await io.sleep(500);
    }
  };
  const click = (client, {shot, target}) => answered(() => client.execute('click', {app: chrome.app, x: target.x, y: target.y}, {lineage: shot.lineage}));
  const pageEvents = async (from, sentAt) => { await io.sleep(timing.settleMs); return pageEventsOf(io.events().slice(from), {from: sentAt, letter}); };
  const textLength = async client => {
    const value = textArea((await client.execute('get_app_state', {app: textEdit.app, includeScreenshot: false})).result)?.value;
    return typeof value === 'string' ? value.length : null;
  };

  let client = null;
  try {
    client = await io.relaunch(null);
    const routes = (await client.status())?.routes ?? {};
    steps.routesRead = {...routes};
    if (routes[chrome.bundleId] !== undefined) steps.lands.problem = steps.plainUse.problem = steps.keyInFront.problem = `the engine read route ${routes[chrome.bundleId]} for Chrome for Testing where it should have none; nothing was sent`;
  } catch (error) {
    steps.lands.problem = steps.plainUse.problem = steps.keyInFront.problem = `the engine could not be launched with no route entry: ${String(error.message).slice(0, 300)}`;
    client = null;
  }

  // Lands.
  const lands = steps.lands;
  if (!lands.problem) {
    try {
      const warm = await steadyAim(client);
      if (!warm.target) lands.problem = 'the page was not found at one point in Chrome for Testing\'s observations; nothing was sent';
      for (let i = 0; !lands.problem && i < ROUTE4_AUTO_LANDS; i++) {
        const aimed = i === 0 ? warm : await aim(client);
        if (!aimed.target) { lands.problem = `the page was not in the observation before click ${i + 1}; nothing more was sent`; break; }
        const quietMs = await quiet();
        if (!textEditInFront()) { lands.problem = `TextEdit was not frontmost before click ${i + 1}; nothing more was sent`; break; }
        const from = io.events().length, sentAt = io.now();
        const answer = await click(client, aimed);
        lastOwn = io.now();
        const frontAfter = textEditInFront();
        lands.clicks.push({quietMs, target: aimed.target, answer, frontAfter, events: await pageEvents(from, sentAt)});
      }
    } catch (error) { lands.problem = stopped('lands', error); }
  }

  // Plain use: clicks paced as a person's, no probe anywhere near, each observed first as the agent would.
  const plain = steps.plainUse;
  if (!plain.problem && lands.problem) plain.problem = 'the lands phase stopped; nothing was sent';
  if (!plain.problem) {
    try {
      await quiet();
      for (let i = 0; i < ROUTE4_AUTO_PLAIN; i++) {
        const paceMs = ROUTE4_AUTO_PLAIN_PACE_MS[i % ROUTE4_AUTO_PLAIN_PACE_MS.length];
        await io.sleep(paceMs);
        const aimed = await aim(client);
        if (!aimed.target) { plain.problem = `the page was not in the observation before plain click ${i + 1}; nothing more was sent`; break; }
        if (!textEditInFront()) { plain.problem = `TextEdit was not frontmost before plain click ${i + 1}; nothing more was sent`; break; }
        const from = io.events().length, sentAt = io.now();
        const answer = await click(client, aimed);
        const frontAfter = textEditInFront();
        plain.clicks.push({paceMs, answer, frontAfter, events: await pageEvents(from, sentAt)});
      }
      lastOwn = io.now();
    } catch (error) { plain.problem = stopped('plain-use', error); }
  }

  // A key while the app is in front.
  const key = steps.keyInFront;
  if (!key.problem) {
    try {
      const window = io.chromeWindow();
      if (!window) key.problem = 'Chrome for Testing\'s window was not in the window list; nothing was sent';
      else key.windowBounds = window.bounds;
      let length = key.problem ? null : await textLength(client);
      for (let i = 0; !key.problem && i < ROUTE4_AUTO_ATTEMPTS; i++) {
        const aimed = await aim(client);
        if (!aimed.target) { key.problem = `the page was not in the observation before attempt ${i + 1}; nothing more was sent`; break; }
        const from = io.events().length, at = io.now() + timing.probeLeadMs;
        const afterFrontMs = ROUTE4_AUTO_AFTER_FRONT_MS[i % ROUTE4_AUTO_AFTER_FRONT_MS.length];
        const handle = io.probeLaunch(route4AutoProbeArgs({pid: window.pid, bounds: window.bounds, at, awaitFrontMs: timing.awaitFrontMs, afterFrontMs, letter}));
        const collect = () => { try { return probeOutcome(io.probeAwait(handle)); } catch (error) { return {exitStatus: null, outcome: 'error', error: String(error.message).slice(0, 300)}; } };
        const launchSlackMs = at - io.now();
        if (handle?.pid == null) {
          const probe = collect();
          lastOwn = io.now();
          key.problem = `attempt ${i + 1}: the keystroke probe's process was not identified at its launch (${probe.outcome}); nothing more was sent`;
          break;
        }
        await io.sleep(Math.max(0, at + timing.afterAtMs - io.now()));
        const quietMs = await quiet();
        if (!textEditInFront()) {
          collect();
          lastOwn = io.now();
          key.problem = `TextEdit was not frontmost before attempt ${i + 1}'s click; nothing more was sent`;
          break;
        }
        const sentAt = io.now();
        const answer = await click(client, aimed);
        const frontAfter = textEditInFront();
        const probe = collect();
        lastOwn = io.now();
        const events = await pageEvents(from, sentAt);
        const now = await textLength(client);
        const textEditGotKey = Number.isInteger(now) && Number.isInteger(length) ? now > length : null;
        length = now;
        key.attempts.push({launchSlackMs, quietMs, sentAt, target: aimed.target, probe, answer, frontAfter, events, textEditGotKey});
      }
    } catch (error) { key.problem = stopped('key-in-front', error); }
  }

  // Opted out.
  const out = steps.optOut;
  try {
    client = await io.relaunch({[chrome.bundleId]: 3});
    out.routeRead = (await client.status())?.routes?.[chrome.bundleId] ?? null;
    if (out.routeRead !== 3) out.problem = `the relaunched engine read route ${out.routeRead} for Chrome for Testing, not 3; nothing was sent`;
    else {
      const aimed = await steadyAim(client);
      if (!aimed.target) out.problem = 'the page was not found at one point in Chrome for Testing\'s observations; nothing was sent';
      else {
        const quietMs = await quiet();
        if (!textEditInFront()) out.problem = 'TextEdit was not frontmost before the opted-out click; nothing was sent';
        else {
          const from = io.events().length, sentAt = io.now();
          const answer = await click(client, aimed);
          lastOwn = io.now();
          const frontAfter = textEditInFront();
          Object.assign(out, {quietMs, target: aimed.target, answer, frontAfter, events: await pageEvents(from, sentAt)});
        }
      }
    }
  } catch (error) { out.problem = stopped('opted-out', error); }
  return {steps};
}

// ---- minimized-select --------------------------------------------------------------------------------------------

// select_text into a minimized window, the write told from the read (the M2a.5 hold's item 2): a known selection set
// first (SELECT_BEFORE), the window minimized by its own button, select_text of SELECT_MINIMIZED, then the probe's
// AXSelectedTextRange on the text area itself and the engine's observation, each with the window read minimized
// before and after; then the window restored (AppKit's reopen, as the minimized check does) and both read again.
export async function minimizedSelectCheck({record, client, io, screenshots}) {
  const steps = {}, app = record.app, observe = () => getState(client, app, screenshots);
  const minimizedNow = () => io.windowOnScreen(record.pid, record.window.number) === false;
  let touched = false;
  try {
    let shot = await observe();
    const owned = ownershipProblems('textedit', shot, record);
    if (owned.length) return {problem: `the observation is not the run's TextEdit window (${owned.map(p => p.code).join(', ')}); nothing was sent`, steps};
    steps.expected = minimizedSelectRanges(textArea(shot)?.value);
    if (!steps.expected.before || !steps.expected.minimized) return {problem: 'the run\'s document does not hold the cell\'s two lines once each; nothing was sent', steps};
    const prior = await attempt(() => client.execute('select_text', {app, element: textArea(shot).token, text: SELECT_BEFORE}, {lineage: shot.lineage}));
    steps.prior = {...prior, range: readTextView(io, record.pid).range ?? null};
    shot = await observe();
    const button = minimizeButton(shot);
    if (!button) return {problem: 'the run\'s TextEdit window shows no minimize button; nothing more was sent', steps};
    touched = true;
    steps.minimize = await attempt(() => client.execute('click', {app, element: button.token}, {lineage: shot.lineage}));
    steps.minimize.minimized = steps.minimize.ok && await until(() => minimizedNow(), io);
    if (!steps.minimize.minimized) return {problem: 'the window did not minimize; no further input was sent', steps};
    const measure = async (name, fn) => {
      const minimizedBefore = minimizedNow();
      steps[name] = {...(minimizedBefore ? await fn() : {}), minimizedBefore, minimizedAfter: minimizedNow()};
      return steps[name].minimizedBefore && steps[name].minimizedAfter;
    };
    if (!await measure('select', () => attempt(() => client.execute('select_text', {app, element: textArea(shot).token, text: SELECT_MINIMIZED}, {lineage: shot.lineage})))) return {steps};
    if (!await measure('probeMinimized', async () => { const read = readTextView(io, record.pid); return {range: read.range ?? null, probeMinimized: read.minimized ?? null, focusedIsTextArea: read.focusedIsTextArea ?? null, ...(read.error ? {error: read.error} : {})}; })) return {steps};
    await measure('engineMinimized', async () => {
      shot = await observe();
      return {selectedText: shot.selectedText ?? null, engineSaysMinimized: shot.timings?.minimized === true, focusRead: shot.timings?.focusRead ?? null};
    });
    return {steps};
  } catch (error) {
    return {problem: `the minimized-select check stopped: ${String(error.message).slice(0, 300)}`, steps};
  } finally {
    if (touched) {
      const front = await io.activate('textedit');
      const onScreen = await until(() => io.windowOnScreen(record.pid, record.window.number) === true, io);
      steps.restore = {ok: front?.ok === true && onScreen, onScreen};
      if (onScreen) {
        const read = readTextView(io, record.pid);
        let selectedText = null;
        try { selectedText = (await observe()).selectedText ?? null; } catch {}
        steps.restored = {range: read.range ?? null, selectedText};
      }
    }
  }
}
// The selected text the restored read reports is the run's own document's, compared on the controller with the line the
// cell selected; it leaves only through the verdict (minimizedSelectVerdict), which keeps a Boolean.
export const stripRestoredText = check => {
  if (check?.steps?.restored) check.steps.restored = {range: check.steps.restored.range, selectedText: check.steps.restored.selectedText === SELECT_MINIMIZED ? SELECT_MINIMIZED : check.steps.restored.selectedText ? '(other)' : null};
  if (check?.steps?.engineMinimized && 'selectedText' in check.steps.engineMinimized) {
    const t = check.steps.engineMinimized.selectedText;
    check.steps.engineMinimized.selectedText = t === SELECT_MINIMIZED ? SELECT_MINIMIZED : t ? '(other)' : null;
  }
  return check;
};

// ---- enablement --------------------------------------------------------------------------------------------------

// How long the fixture's record is given to show the mode change after an observation, or after a connection closed
// (the engine releases on the close; Electron answers the attribute's write at once, and the fixture's poll is 100 ms).
export const MODE_WAIT_MS = 5_000;
// Enablement released, judged by Chromium's own mode as the run's Electron fixture records it (its
// app.isAccessibilitySupportEnabled and accessibility-support-changed, written to its user-data directory; the fixture
// enables nothing itself). Two connections one after the other, each observing the fixture and then closing; after each
// observation the record must show the mode on, after each close off again. The engine's own enablement diagnostics
// (the attribute's prior readback) are kept beside, never judged.
export async function enablementCheck({record, io, screenshots}) {
  const file = join(record.userDataDir, FIXTURE_ACCESSIBILITY_FILE);
  const log = () => parseAccessibilityRecord(io.readFile(file));
  const steps = {cycles: []};
  const waitFor = async (enabled, since) => {
    let at = null;
    await until(() => { const hit = log().find(r => r.at >= since && r.enabled === enabled); at = hit?.at ?? null; return at !== null; }, io, MODE_WAIT_MS);
    return at;
  };
  try {
    steps.initial = modeAt(log(), io.now());
    if (steps.initial !== false) return {steps};
    for (let i = 0; i < 2; i++) {
      const cycle = {};
      const client = io.client();
      try {
        const observedFrom = io.now();
        const shot = await getState(client, record.app, screenshots);
        if (shot?.app?.pid !== record.pid) throw new Error('the observation is not of the run\'s Electron fixture');
        cycle.engine = enablementOf(shot.timings);
        cycle.enabledAt = await waitFor(true, observedFrom - 50);
      } finally {
        cycle.closedAt = io.now();
        await client.close();
      }
      cycle.releasedAt = await waitFor(false, cycle.closedAt);
      steps.cycles.push(cycle);
      if (cycle.enabledAt === null || cycle.releasedAt === null) break;
    }
  } catch (error) {
    steps.problem = `the enablement check stopped: ${String(error.message).slice(0, 300)}`;
  }
  return {steps};
}

// ---- hscroll -----------------------------------------------------------------------------------------------------

// The scene's horizontal and vertical scroll-bar values (after `settleMs`, so a scroll's animation has ended) and whether
// its text area's midpoint shows, by the probe: what both lanes are judged by. With `start`, the probe writes both scroll
// bars (the harness's own AX path, neither lane's): the horizontal one to `start`, so a lane starts mid-way and a scroll
// either way shows, and the vertical one where the text area's midpoint shows, so an element scroll's preparation has
// nothing to move before the wheel. In TextEdit's page view zoomed in, the text area is the first page and its midpoint
// can be out of view at a mid-way vertical start (hold 2a, 2026-10-21: the gap between the pages showed); the probe
// tells only whether the midpoint shows, so each value of HSCROLL_VERTICAL_SCAN is written and read, and the last write
// takes the middle of the run where it showed (residue-checks.mjs hscrollVerticalStart), or mid-way when it showed at
// none (then refused by hscrollStartProblem). The reading carries whether the horizontal bar is enabled, the last write
// whether it moved the content, and `midpointShownAt`, the scanned values at which the midpoint showed.
export const HSCROLL_START = 0.5;
export const HSCROLL_VERTICAL_SCAN = Object.freeze(Array.from({length: 11}, (_, i) => i / 10));
export async function hscrollRead({record, io, settleMs = 0, start = null}) {
  if (settleMs > 0) await io.sleep(settleMs);
  const probe = (horizontal, vertical) => {
    const setting = horizontal === null ? [] : ['--set-horizontal', String(horizontal), '--set-vertical', String(vertical)];
    let answer = null, read;
    try {
      answer = io.probe(['text-view', '--pid', String(record.pid), ...setting]);
      read = textViewOf(answer);
    } catch (error) { read = {error: String(error.message).slice(0, 300)}; }
    return {answer, read};
  };
  let scan = null, vertical = null;
  if (start !== null) {
    scan = HSCROLL_VERTICAL_SCAN.map(v => ({vertical: v, midpointShows: probe(start, v).read.midpointShows === true}));
    vertical = hscrollVerticalStart(scan) ?? HSCROLL_START;
  }
  const {answer, read} = probe(start, vertical);
  const set = start === null ? {} : {set: answer?.set ?? null, midpointShownAt: scan.filter(s => s.midpointShows).map(s => s.vertical)};
  return read.error ? {error: read.error, ...set}
    : {horizontal: read.horizontal, vertical: read.vertical, horizontalEnabled: read.horizontalEnabled, midpointShows: read.midpointShows, ...set};
}
export const HSCROLL_SETTLE_MS = 1_000;

// cua's lane of the horizontal scroll: the run's wide-page TextEdit behind the run's Finder window, its text area
// started mid-way with its midpoint in view (hscrollRead with HSCROLL_START, by the probe), scrolled right by one page
// through the engine, read back by position before and after. A start that gives no evidence (hscrollStartProblem: no bar, not mid-way, no horizontally
// scrollable content, the midpoint hidden) sends nothing. A failed read after the scroll is kept as its error, never as
// a position.
export async function hscrollCheck({record, user, client, io, screenshots}) {
  const userInFront = () => io.frontmost()?.pid === user.pid;
  if (!userInFront()) return {problem: 'the user window (the run\'s Finder) is not in front; nothing was sent'};
  const app = record.app;
  const shot = await getState(client, app, screenshots);
  const owned = ownershipProblems('textedit', shot, record);
  if (owned.length) return {problem: `the observation is not the run's TextEdit window (${owned.map(p => p.code).join(', ')}); nothing was sent`};
  const before = await hscrollRead({record, io, start: HSCROLL_START});
  const unusable = hscrollStartProblem(before);
  if (unusable) return {problem: `${unusable}; nothing was sent`, before};
  const scroll = await attempt(() => client.execute('scroll', {app, element: textArea(shot).token, direction: 'right', pages: 1}, {lineage: shot.lineage}));
  const after = await hscrollRead({record, io, settleMs: HSCROLL_SETTLE_MS});
  return {before, scroll, after, userInFront: userInFront()};
}
