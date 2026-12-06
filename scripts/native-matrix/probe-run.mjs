// The probe cells of a matrix run (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Verification system
// part 5; the rules and cells in ./probe-plan.mjs): concurrent use on Finder and Chrome for Testing with TextEdit's
// document as the user window, its sheet variant on TextEdit with the Electron fixture's field as the user window,
// intervention fires and the pre-action refusal on TextEdit in front, intervention fires on cua's paste route on Chrome in
// front (ruling 1341), and #212's save sheet there (a cell of its own,
// outside the full matrix). Each is one row per run (section `concurrent` or
// `intervention`, the run's number its sample), from up to PROBE_ATTEMPTS attempts: an attempt whose probe fell outside
// the window that makes it valid is retried, aimed from its own times, and only the last is kept (its predecessors'
// reasons in `outcome.retries`); the last one invalid leaves the row invalid.
//
// The user window's value is read back only through the focus probe (`read --focus`, its valueHash), never through
// either engine. Every key or typing act goes under the key guard (the user window's case, or the driven scene in
// front), and every typing act between two alert checks, as the method rows' do. The probe's keys are a user's to the
// engine: before the run drives a scene the probe typed into, it waits the debounce out and observes it (./steps.mjs
// quiet). Every attempt whose act was sent records its front/key readings (./front-key.mjs, `frontKey`): the activate step
// that put its window in front, the reading just before the act and one after its check; an attempt whose activation
// did not take front and key sends no act, its readings saying so. The background cells' oracle reads the window order
// around the act too (#485).
import {sha256Hex} from './matrix-text.mjs';
import {userWindowOf} from './oracle.mjs';
import {noteProbe, probeKeyBeforeReceipt} from './witness.mjs';
import {
  CLOSE_UNTITLED_CELL, CONCURRENT_TYPING, FIRES_PASTE_OBSERVATION, FIRES_PASTE_TEXT, firesPasteJudgment, firesPasteValidity, keysAfterProbe, probeSendOf, concurrentCheckCell, concurrentPrepareCell, EMPTY_HASH, emptyFieldCell, endsWithCell, intervalOf, LONG_TEXT, MAY_HAVE_TAKEN_EFFECT,
  NEW_DOCUMENT_CELL, nextPreMs, overlapValidity, preArmValidity, PRE_ACTION_DELAY_MS, PRE_MS, PROBE_ATTEMPTS, PROBE_LEAD_MS, PROBE_TEXT, probeProblem, receiptValidity, refusedWith,
  SAVE_SHEET_CANCEL_CELL, SAVE_SHEET_CHECK_CELL, SAVE_SHEET_DESTINATION_CELL, SAVE_SHEET_OPEN_CELL, SAVE_SHEET_PROBE_BEFORE_MS, saveSheetActCell, saveSheetFindings, scheduledActCell, SHEET_EXPECTED,
  SHEET_FOLLOW_MS, SHEET_PROBE_BEFORE_MS, SHEET_TYPE_CELL, sheetCheckCell, sheetFollowCell, sheetOpenCell, STILL_INTERACTING, STOPPED_PART_WAY, USER_CHANGED,
} from './probe-plan.mjs';
import {ABC} from './live-checks.mjs';
import {requeryCell} from './matrix-cells.mjs';
import {ownerInputCause, ownerInputNow, readOnlyMarks, venueInputCause, venueInputMarks} from './owner-input.mjs';
import {typeIntoList} from './plan.mjs';
import {SCENES} from '../repl-parity/scenes-mac.mjs';
import {activate, activateToTop, activated, activationOf, AlertGuarded, AlertHeld, alertCheck, device, errorNameOf, focusOf, js, keyReading, mark, notActivated, push, quiet, read, readKey, sendKeys,
  ownWindowClosed, ownWindowOpened, probeWindowArgs, readbackOf, sceneWindowNumbers, selectedWindow, skippedReadings, Stop, userFront, waitQuiet, frontSeen, userWindowSeen} from './steps.mjs';

const j = JSON.stringify;
const USER_HASH = sha256Hex(PROBE_TEXT);
// The ids, stable across runs and engines.
export const PROBE_ROWS = Object.freeze({
  concurrent: driven => ({section: 'concurrent', id: `${driven}/concurrent@textedit`, scene: driven, user: 'textedit', regime: 'background', method: 'typeText', case: 'concurrent'}),
  sheet: {section: 'concurrent', id: 'textedit/concurrent.sheet@electron', scene: 'textedit', user: 'electron', regime: 'background', method: 'pressKey', case: 'sheet'},
  fires: {section: 'intervention', id: 'textedit/intervention.fires', scene: 'textedit', regime: 'frontmost', method: 'typeText', case: 'fires'},
  // Ruling 1341: intervention fires on cua's paste route (Chrome, a text outside the BMP; ./probe-plan.mjs FIRES_PASTE_TEXT).
  // An observation, never judged (rulings 1355 and 1358): every row of it carries why (`observation`).
  firesPaste: {section: 'intervention', id: 'chrome/intervention.firesPaste', scene: 'chrome', regime: 'frontmost', method: 'typeText', case: 'firesPaste', observation: FIRES_PASTE_OBSERVATION},
  preAction: {section: 'intervention', id: 'textedit/intervention.preAction', scene: 'textedit', regime: 'frontmost', method: 'typeText', case: 'preAction'},
  saveSheet: {section: 'intervention', id: 'textedit/intervention.saveSheet', scene: 'textedit', regime: 'frontmost', method: 'setValue', case: 'saveSheet'},
});
// Whether a row (by section and id) qualifies by overlap, its probe's keystroke inside the action's interval (ruling 1362,
// overlapValidity): concurrent use behind a driven scene and intervention fires. -> boolean.
export const isOverlapRow = ({section, id}) => (section === 'concurrent' && /^\w+\/concurrent@textedit$/.test(id)) || (section === 'intervention' && id === PROBE_ROWS.fires.id);
// Whether a row (by section and id) is an observation's (./observations.mjs, ruling 1362: its cell, never its mark).
export {isObservationRow} from './observations.mjs';
// Every row a plan's probe cells write. -> [{section, id}].
export const probeRowsOf = plan => [...(plan.concurrent ?? []).map(PROBE_ROWS.concurrent), ...(plan.sheet ? [PROBE_ROWS.sheet] : []),
  ...(plan.intervention ?? []).map(kind => PROBE_ROWS[kind])].map(({section, id}) => ({section, id}));

// The probe cells of `plan` (its concurrent, sheet and intervention entries), in that order.
export async function probeCells(ctx, plan) {
  for (const driven of plan.concurrent ?? []) await sampled(ctx, PROBE_ROWS.concurrent(driven), a => concurrentAttempt(ctx, driven, a));
  if (plan.sheet) await sampled(ctx, PROBE_ROWS.sheet, a => sheetAttempt(ctx, a));
  if (plan.intervention?.includes('fires')) await sampled(ctx, PROBE_ROWS.fires, a => firesAttempt(ctx, a));
  if (plan.intervention?.includes('firesPaste')) await sampled(ctx, PROBE_ROWS.firesPaste, a => firesPasteAttempt(ctx, a));
  if (plan.intervention?.includes('preAction')) await sampled(ctx, PROBE_ROWS.preAction, a => preActionAttempt(ctx, a));
  if (plan.intervention?.includes('saveSheet')) await sampled(ctx, PROBE_ROWS.saveSheet, a => saveSheetAttempt(ctx, a));
  await resetHeldFixture(ctx);
}

// A fixture an attempt made (its untitled document) whose cleanup the capture alert held (I3b, ruling 1141): nothing more
// is collected until it is reset. Before the next sample, and once the probe cells end, its scene is activated ("alert up,
// scene activated first") and the cleanup run again; one that still does not run stops the run, so no evidence is taken
// from a scene left dirty. Each such fixture is kept in `meta.fixturesHeld` ({row, sample, scene, reset}).
async function resetHeldFixture(ctx) {
  const held = ctx.heldFixture;
  if (!held) return;
  ctx.heldFixture = null;
  let failed;
  ctx.caseOwner = held.entry.row;
  try { activate(ctx, held.scene); failed = await cleanedUp({cleanup: held.cleanup}); } catch (error) { failed = error; } finally {
    ctx.caseOwner = null;
    ownWindowClosed(ctx);
  }
  held.entry.reset = !failed;
  if (held.row) sheetOnRow(ctx, held.row, held.key);
  // The guard's own cause when it refused the cleanup (./steps.mjs AlertGuarded: `alert` or `unread`), else the held key's.
  if (failed instanceof AlertHeld) held.entry.blockedBy = failed.guard?.category ?? 'alert';
  if (!failed) return;
  const reason = String(failed.message ?? failed).slice(0, 300);
  const message = `${stuckGoTo(held.row)}the ${held.scene} fixture ${held.entry.row} left (its cleanup ${heldByText(held.heldBy)}) could not be reset: ${reason}; the run stopped collecting evidence`;
  if (held.entry.blockedBy) throw new ResetBlocked(message, {category: held.entry.blockedBy, detail: `the ${held.scene} fixture ${held.entry.row}'s reset was held (${reason})`});
  throw new Stop(message);
}
// #212's Go To dialog that survived every step its destination cell took (ruling 1221): the one way a dialog left up can
// stop the run, named with each step and its result. It leads the stop's text (fix wave M7), which a CellResult bounds
// (cell-result.mjs). The Save sheet's cancel is not reachable while the dialog holds the focus (probe-plan.mjs, I7).
function stuckGoTo(row) {
  const g = row?.outcome?.goTo;
  if (!g || g.closed !== false) return '';
  return `the Go To dialog stayed up through each step its cell tried (Escape ${g.escapes}x, still up; CloseButton ${g.closeClicked ? 'clicked, still up' : 'not found'}; the Save sheet's cancel unreachable behind it): `;
}
// The guard that held a fixture's cleanup, from the held cause's category (ruling 1219, s2: C-5's key-window refusal was
// named the capture alert's).
const heldByText = category => (category === 'keyWindow' ? 'refused by the key-window guard'
  : category === 'unread' ? 'refused by the alert guard, its reading unread'
  : category && category !== 'alert' ? `refused by the alert guard (${category})` : 'held by the capture alert');
// A stop because a held fixture's reset was itself held by the alert or refused by the guard (`guard`: {category
// 'alert' | 'unread', detail}): ./run.mjs runOnce records every sample its plan still had to take NO VERDICT by that
// cause (recordUnrun), so none vanishes (T8e review, Minor 2).
export class ResetBlocked extends Stop {
  constructor(message, guard) { super(message); this.guard = guard; }
}

// One sample from up to PROBE_ATTEMPTS attempts. An attempt answers {row, retry?, lead?, oracle?, cleanup?, key}:
// `retry` when its probe fell outside its window, `lead` the next attempt's aim, `cleanup` what it left to undo. The
// kept row is recorded before its cleanup runs (#212: a cleanup can throw, and the row must outlast it), and a cleanup
// that throws keeps the attempt it followed, its failure on the row's `outcome.cleanupFailed` and then thrown, so the
// run stops with it among its problems. The kept row is judged by the oracle when it carries one, else charged its
// activations.
// The case in force (ctx.caseOwner) is the row's for its attempts and cleanups, so a window an attempt opened is the key
// window the guard reads for its cells alone (./steps.mjs ownKeyWindowNumber); once the case is over that window counts
// for nothing, unless its held fixture still waits for its reset, which runs as the case's.
async function sampled(ctx, base, attempt) {
  await resetHeldFixture(ctx);
  ctx.caseOwner = base.id;
  try { return await sampledRows(ctx, base, attempt); } finally {
    ctx.caseOwner = null;
    if (!ctx.heldFixture) ownWindowClosed(ctx);
  }
}
async function sampledRows(ctx, base, attempt) {
  const row = {...base, engine: ctx.engine, sample: ctx.n, ok: false};
  const venue = venueInputCause(ctx.venueMissing, [ABC]);
  if (venue) return push(ctx, {...row, ...venueInputMarks(venue)});
  // Off a hosted runner the owner's values are read again at each probe: they may have changed since the last reading.
  if (ctx.ownerInput) ownerInputNow(ctx, device(ctx, ['source', 'state']), `probe ${base.id}`);
  if (ctx.ownerInput && !ctx.latin) return push(ctx, {...row, ...readOnlyMarks(ctx, ownerInputCause(ctx.ownerInput, {source: ABC, perContext: false}, ctx.venueReadOnly))});
  if (!ctx.latin) return push(ctx, {...row, invalid: 'the Latin input source was not selected and read back with the per-context preference off'});
  const retries = [];
  let lead = null;
  for (let n = 1; n <= PROBE_ATTEMPTS; n++) {
    await ctx.checkpoint();
    const key = `row:${ctx.rows.length}:${n}`, span = spanOf(ctx, key);
    let out;
    try { out = await attempt({lead, n, id: base.id, key, span}); } catch (error) {
      // A late key the attempt's act proved before the throw (`lateKeys`, firesPasteAttempt: kept on its rows, empty when
      // none) is recorded whatever follows (ruling 1353): on the held row, or on a row written before the run stops with
      // the error. The row's own marks (firesPaste's `observation`) come with it.
      const keys = error?.lateKeys, proven = keys?.length > 0;
      const late = proven ? {ok: false, lateKeys: keys, outcome: {postsAfterProbe: keys, ...(retries.length ? {retries} : {})}} : keys ? {lateKeys: keys} : {};
      if (!(error instanceof AlertHeld)) {
        if (proven) push(ctx, {...row, ...late, attempts: n, error: String(error.message ?? error).slice(0, 300)});
        throw error;
      }
      // The readings beside the hold are a device read (r5 item 3): one that throws stops the run, the held row (and a
      // late key with it) written first, as it stands.
      let frontKey;
      try { frontKey = heldReadings(ctx, base, error, span); } catch (readError) {
        push(ctx, {...row, ...error.row, ...late, attempts: n, error: String(readError?.message ?? readError).slice(0, 300)});
        throw readError;
      }
      // What the attempt made before the hold is cleaned up as any attempt's is: its cleanup was registered with it.
      out = span.end({...error.row, ...late, frontKey}, span.fixture ? {cleanup: span.fixture.cleanup} : {});
    }
    let cleanupFailed = null;
    if (out.retry && n < PROBE_ATTEMPTS) {
      cleanupFailed = await cleanedUp(out);
      // The attempt's own window is closed with its fixture: the next attempt reads for none until it opens its own.
      if (!cleanupFailed) { ownWindowClosed(ctx); retries.push(out.row.invalid); lead = out.lead; continue; }
    }
    const pushed = push(ctx, {...row, ...out.row, attempts: n, ...(retries.length ? {outcome: {...(out.row.outcome ?? {}), retries}} : {})});
    if (!pushed.invalid) ctx.judged.set(out.key, {row: pushed, oracle: out.oracle ?? null});
    if (out.pendingWitness) (ctx.witnessPending ??= []).push({row: pushed, key: out.key, ...out.pendingWitness});
    cleanupFailed ??= await cleanedUp(out);
    sheetOnRow(ctx, pushed, key);
    // A cleanup whose keys the capture alert held leaves what it would have closed: kept as the run's held fixture, reset
    // before anything else is collected (resetHeldFixture).
    if (cleanupFailed instanceof AlertHeld) {
      pushed.outcome = {...(pushed.outcome ?? {}), cleanupHeld: cleanupFailed.message};
      const entry = {row: pushed.id, sample: pushed.sample, scene: span.fixture?.scene ?? base.scene, reset: null};
      (ctx.meta.fixturesHeld ??= []).push(entry);
      ctx.heldFixture = {scene: entry.scene, cleanup: out.cleanup, entry, row: pushed, key, heldBy: cleanupFailed.guard?.category ?? 'alert'};
      return pushed;
    }
    if (cleanupFailed) {
      pushed.outcome = {...(pushed.outcome ?? {}), cleanupFailed: String(cleanupFailed.message ?? cleanupFailed).slice(0, 500)};
      throw cleanupFailed;
    }
    return pushed;
  }
  return null;
}
// A sample whose guarded key the capture alert held (AlertHeld): the activate step in force for the row's own app, the
// reading the guard held it on, and one read now, inside the attempt's window. -> the row's frontKey.
function heldReadings(ctx, base, error, span) {
  const app = SCENES[base.regime === 'background' ? base.user : base.scene].bundleId;
  const apps = [...new Set([SCENES[base.scene].bundleId, ...(base.user ? [SCENES[base.user].bundleId] : [])])];
  return {apps, activate: activationOf(ctx, app), before: error.reading, after: keyReading(span.add(read(ctx, null, {frontKey: true})))};
}
// The sheet exemption a row's cells, cleanup or reset used (ruling 1214; ./steps.mjs keyWindowGuard), on the row:
// `keyWindowSheet` {count, focused}, the window Accessibility held focused with its role and parent's number.
function sheetOnRow(ctx, row, key) {
  const kept = ctx.meta.keyWindowSheets?.[key];
  if (kept) row.keyWindowSheet = {count: kept.count, focused: kept.focused};
}
// An attempt's cleanup run. -> null, or what it threw.
const cleanedUp = async out => { try { await out.cleanup?.(); return null; } catch (error) { return error; } };

// The device-clock window of an attempt's cells, marked as one row window when it ends (made by sampled, one an attempt).
// `made(scene, cleanup)`: the attempt made a fixture on `scene` that `cleanup` undoes, registered the moment it exists, so
// an attempt that ends by a throw (AlertHeld) still has it undone (`fixture`).
// `toTop`: the path the attempt's window took to the top (drivenInFront), kept on its row whatever ends it.
function spanOf(ctx, key) {
  let from = null, to = null;
  const span = {
    fixture: null,
    toTop: null,
    made: (scene, cleanup) => { span.fixture = {scene, cleanup}; },
    add: r => { if (r?.at) { from ??= r.at[0]; to = r.at[1]; } return r; },
    end: (row, extra = {}) => {
      if (from !== null) mark(ctx, 'row', key, [from, to]);
      return {row: span.toTop && row.toTop === undefined ? {...row, toTop: span.toTop} : row, key, ...extra};
    },
  };
  return span;
}
// A precondition that did not hold, as the row: with the focus probe's reading when that was what failed (why it did not
// name the window, ./matrix-device.mjs ownedFocus), and what stood in front when a window was not there (`notInFront`,
// `userWindowSeen`: ./steps.mjs frontSeen, userWindowSeen), recorded and never judged.
const precondition = ({invalid, focus, notInFront, userWindowSeen}) => ({invalid, ...(focus === undefined ? {} : {focus}),
  ...(notInFront ? {notInFront} : {}), ...(userWindowSeen ? {userWindowSeen} : {})});
const failed = (r, what) => (!r?.ok ? `${what} failed${r?.error ? `: ${String(r.error).slice(0, 200)}` : ''}` : null);
const detectionOff = act => (act?.engine?.intervention === 'off' ? 'intervention detection is off on the engine (no Input Monitoring grant): the cell cannot be judged' : null);

// The user window in front with its typing field emptied and focused, read back by the focus probe. -> {userWindow,
// reading}, {skipped} (its activation did not take front and key) or {invalid}.
async function userField(ctx, span, user) {
  const front = activate(ctx, user);
  const skipped = notActivated(ctx, user);
  if (skipped) return {skipped: {frontKey: skipped}};
  if (!front?.ok) return {invalid: `the user window (${user}) did not come to the front`, userWindowSeen: userWindowSeen(ctx, user, front, null)};
  const prepared = span.add(await ctx.lane.js(emptyFieldCell(user)));
  const problem = failed(prepared, 'the user window\'s preparation') ?? (prepared.value?.ready ? null : `the user window's field was not prepared: ${prepared.value?.reason ?? 'no reason'}`);
  if (problem) return {invalid: problem};
  const r0 = read(ctx, null, {frontKey: true});
  const userWindow = userWindowOf(r0.reading, ctx.records[user].pid);
  if (!userWindow) return {invalid: `the user window (${user}) was not in front`, userWindowSeen: userWindowSeen(ctx, user, front, r0)};
  const f0 = read(ctx, focusOf(userWindow));
  if (f0.watcher !== true) return {invalid: 'the activation watcher was not running before the action'};
  if (f0.focus?.named !== true || f0.focus.valueHash !== EMPTY_HASH) return {invalid: 'the focus probe did not read the user window\'s field focused and empty', focus: f0.focus ?? null};
  // The window's title bound at its selection (ruling 1362): the keystroke probe checks it at its gate and every key down.
  const selected = selectedWindow(userWindow, f0);
  if (!selected) return {invalid: 'the focus probe did not read the user window\'s title at its selection'};
  return {userWindow: selected, reading: f0.reading};
}

// A keystroke probe scheduled on `window` and awaited after `during` ran, whatever it threw; the scene it typed into is
// recorded for the debounce. -> {scheduled, answer, result: during's}.
async function withKeystroke(ctx, {window, scene, lead = PROBE_LEAD_MS}, during) {
  const started = device(ctx, ['probe', 'keystroke', ...probeWindowArgs(window), '--text', PROBE_TEXT, '--lead', String(lead)]);
  // The simulated person's pid: its posts to the user app are its own, not the engine's (R3's witness, ./witness.mjs).
  noteProbe(ctx, started?.pid);
  let result = null, finished = null;
  try { result = await during(started.scheduled); } finally {
    finished = device(ctx, ['probe', 'finish']);
    ctx.posted[scene] = ctx.now();
  }
  return {scheduled: started.scheduled, pid: started?.pid ?? null, answer: finished?.answer ?? null, result};
}

// ---- concurrent use -------------------------------------------------------------------------------------------------

async function concurrentAttempt(ctx, driven, {lead, id, key, span}) {
  const user = 'textedit', preMs = lead ?? PRE_MS[driven];
  await quiet(ctx, driven);
  await quiet(ctx, user);
  const prepared = span.add(await ctx.lane.js(concurrentPrepareCell(driven)));
  const unprepared = failed(prepared, 'the driven scene\'s preparation') ?? (prepared.value?.ready ? null : `the driven scene was not prepared: ${prepared.value?.reason ?? 'no reason'}`);
  if (unprepared) return span.end({invalid: unprepared});
  const userApp = SCENES[user].bundleId, apps = [SCENES[driven].bundleId, userApp];
  const field = await userField(ctx, span, user);
  if (field.skipped) return span.end({frontKey: {...field.skipped.frontKey, apps}});
  if (field.invalid) return span.end(precondition(field));
  const {userWindow} = field;
  alertCheck(ctx, `before ${id}`);
  let before = null;
  const probe = await withKeystroke(ctx, {window: userWindow, scene: user}, async scheduled => {
    before = await userFront(ctx, user, userWindow, {keysTo: driven});
    if (!before.inFront || !activated(ctx, userApp)) return null;
    // Finder type-selects in its list, which cua's read-back answers typeUnconfirmed (./plan.mjs typeIntoList, #354).
    const typing = driven === 'finder' ? typeIntoList(CONCURRENT_TYPING[driven]) : `await __app.typeText(${j(CONCURRENT_TYPING[driven])});`;
    const act = scheduledActCell(driven, {at: scheduled - preMs, act: typing, tag: 'concurrent.act'});
    return span.add(await sendKeys(ctx, act, ['typeText'], {scene: driven, front: before, userWindow, kind: 'row', key}));
  });
  const act = probe.result;
  if (!activated(ctx, userApp)) return span.end({frontKey: {...skippedReadings(ctx, apps, userApp), before: keyReading(before)}});
  if (!before.inFront) return span.end({invalid: 'the user window was not in front before the action'});
  if (!act) return span.end({invalid: 'the key guard did not send the action'});
  alertCheck(ctx, `after ${id}`);
  if (!act.ok) return span.end({invalid: 'the act cell failed', error: act.error});
  const readback = errorNameOf(act) === 'typeUnconfirmed' ? readbackOf(ctx, driven, act, span.add) : null;
  const after = read(ctx, focusOf(userWindow), {windowOrder: true});
  const check = span.add(await ctx.lane.js(concurrentCheckCell(driven)));
  const frontKey = {apps, activate: activationOf(ctx, userApp), before: keyReading(before), after: readKey(ctx)};
  const interval = intervalOf(ctx.engine, act);
  const postedAt = probe.answer?.postedAt;
  const userLanded = after.focus?.named === true && after.focus.valueHash === USER_HASH;
  const drivenLanded = check.ok && check.value?.ok === true;
  const row = {ok: drivenLanded && userLanded && !act.value.threw, inCellMs: act.value.actMs, wallMs: act.wallMs, inputRoute: act.route, frontKey,
    outcome: {drivenLanded, userLanded, threw: act.value.threw, errorName: errorNameOf(act), ...overlapTiming(interval, probe.answer, act), ...(check.value?.outcome ?? {})},
    ...(check.ok ? {} : {error: check.error}), ...(readback ? {readback} : {})};
  const why = probeProblem(probe.answer) ?? overlapValidity(probe.answer, interval);
  if (why) return span.end({...row, ok: false, invalid: why}, {retry: true, lead: nextPreMs({callAt: act.value.callAt, interval, postedAt: sentOrPosted(probe.answer), scheduled: probe.scheduled, preMs})});
  if (after.watcher !== true) return span.end({...row, ok: false, invalid: 'the activation watcher was not running after the action'});
  // A window of the user app's own process on top (ruling 1223, R3; ./oracle.mjs userAppWindow) needs the user's input
  // landed and R3's witness of the cell (ruling 1225): the run adds it when its tap is stopped (./run.mjs finishWatch,
  // ./witness.mjs rowPosts), the row's span then known, judged from the act's start (`actFrom`): the prepare before it
  // runs through the engine under test too, its posts recorded apart.
  return span.end(row, {oracle: {before: before.reading, after: after.reading, named: {before: before.frontWindow?.top ?? null, after: after.frontWindow?.top ?? null}, focus: after.focus ?? null, inputRoute: act.route, foregroundReason: act.foregroundReason ?? null, scene: driven, userPid: userWindow.pid,
    userLanded, actFrom: act.at?.[0] ?? null, ...windowOrderOf(before, after, [SCENES[driven].bundleId], userWindow)}});
}
// The window-order oracle's data for a background attempt (./oracle.mjs judgeInterference, #485): the order read before
// and after its act, the driven app's windows the targets, the user window by its number before the act.
const windowOrderOf = (before, after, targets, userWindow) => ({order: {before: before.windowOrder ?? null, after: after.windowOrder ?? null}, targets,
  userWindow: {pid: userWindow.pid, number: before.reading?.topWindow?.number ?? null}});
// Where the post fell in the interval, for the evidence. -> {intervalSource, intervalMs, postOffsetMs, late}.
const timing = (interval, postedAt, act) => ({intervalSource: interval?.source ?? null, intervalMs: interval ? interval.to - interval.from : null,
  postOffsetMs: interval && Number.isFinite(postedAt) ? postedAt - interval.from : null, late: act?.value?.late ?? null});
// A row that qualifies by overlap (ruling 1362): where the probe's key down fell in the interval, and that its overlap was
// read from it (`qualifiedBy: 'send'`; a row recorded without it was qualified by its post time, before engine 0.3.7).
const overlapTiming = (interval, answer, act) => {
  const send = probeSendOf(answer);
  return {...timing(interval, answer?.postedAt, act), qualifiedBy: 'send', sendOffsetMs: interval && send ? send.from - interval.from : null, sendMs: send ? send.to - send.from : null};
};
// The post time a retry aims by: the key down's, when the probe printed it.
const sentOrPosted = answer => probeSendOf(answer)?.from ?? answer?.postedAt;

// ---- the sheet variant ----------------------------------------------------------------------------------------------

// Ruling 1238 (b): the probe's keystroke into the Electron field is scheduled SHEET_PROBE_BEFORE_MS before the opening
// action (super+w) is called, on both lanes alike and never re-aimed (#212's pre-arm, ruling 1228); the follow-up click
// comes SHEET_FOLLOW_MS after the opening's time, its receipt after the post and within the debounce, so that a
// follow-up the intervention rule refused would show it. Each row waits for R3's witness on the Electron fixture's pid
// (finishSheetWitness): the probe's key there inside [act − lead, act end] and before the opening's receipt is what makes
// the sample, and the engine's answer is then judged against its declared one (SHEET_EXPECTED). The row is judged by
// the oracle as concurrent use's is: the user window's readings before the opening and after the follow-up, the
// watcher's liveness, every activation in the attempt and the routes of all its driven actions (super+n, the typing, the
// opening and the follow-up).
async function sheetAttempt(ctx, {id, key, span}) {
  const driven = 'textedit', user = 'electron';
  await quiet(ctx, driven);
  await quiet(ctx, user);
  const userApp = SCENES[user].bundleId, apps = [SCENES[driven].bundleId, userApp];
  const field = await userField(ctx, span, user);
  if (field.skipped) return span.end({frontKey: {...field.skipped.frontKey, apps}});
  if (field.invalid) return span.end(precondition(field));
  const {userWindow} = field;
  const keys = async (code, names) => {
    const front = await userFront(ctx, user, userWindow, {keysTo: driven});
    return front.inFront ? span.add(await sendKeys(ctx, code, names, {scene: driven, front, userWindow, kind: 'row', key})) : null;
  };
  const known = sceneWindowNumbers(ctx, driven);
  const opened = await keys(NEW_DOCUMENT_CELL, ['super+n']);
  span.made(driven, () => closeUntitled(ctx, keys));
  if (opened?.ok && opened.value?.opened === true) ownWindowOpened(ctx, driven, known, {opensSheet: true});
  if (!opened?.ok || opened.value?.opened !== true) {
    await closeUntitled(ctx, keys);
    return span.end({invalid: `the untitled document did not open (${opened?.error ?? opened?.value?.reason ?? 'not sent'})`});
  }
  alertCheck(ctx, `before ${id} typing`);
  const typed = await keys(SHEET_TYPE_CELL, ['typeText']);
  alertCheck(ctx, `after ${id} typing`);
  if (!typed?.ok || typed.value?.typed !== true) {
    const untyped = untypedRow(ctx, typed);
    await closeUntitled(ctx, keys);
    return span.end(untyped);
  }
  let before = null, opening = null;
  const probe = await withKeystroke(ctx, {window: userWindow, scene: user}, async scheduled => {
    before = await userFront(ctx, user, userWindow, {keysTo: driven});
    if (!before.inFront || !activated(ctx, userApp)) { before = before.inFront ? before : null; return null; }
    const openAt = scheduled + SHEET_PROBE_BEFORE_MS;
    opening = span.add(await sendKeys(ctx, sheetOpenCell({at: openAt}), ['super+w'], {scene: driven, front: before, userWindow, kind: 'row', key}));
    // A click, not a key: sent without the key guard, whose reading would sit between the two actions.
    return opening?.ok ? span.add(await ctx.lane.js(sheetFollowCell({followAt: openAt + SHEET_FOLLOW_MS}))) : null;
  });
  const follow = probe.result;
  if (before && !activated(ctx, userApp)) {
    await closeUntitled(ctx, keys);
    return span.end({frontKey: {...skippedReadings(ctx, apps, userApp), before: keyReading(before)}});
  }
  if (!opening?.ok || !follow?.ok) {
    await closeUntitled(ctx, keys);
    const what = !before ? 'the user window was not in front before super+w' : !opening ? 'the key guard did not send super+w' : !opening.ok ? 'the opening cell failed' : 'the follow-up cell failed';
    return span.end({invalid: what, ...((opening?.error ?? follow?.error) ? {error: opening?.error ?? follow?.error} : {})});
  }
  const after = read(ctx, focusOf(userWindow), {windowOrder: true});
  const check = span.add(await ctx.lane.js(sheetCheckCell()));
  const frontKey = {apps, activate: activationOf(ctx, userApp), before: keyReading(before), after: readKey(ctx)};
  if (!check.ok || check.value?.closed !== true || check.value?.sceneInFront !== true) {
    // A refused follow-up leaves the sheet up, a refused opening the dirty untitled document: once the debounce it may
    // have started is out, the untitled document's own cleanup closes either (its sheet's Delete, or super+w and then
    // the sheet's Delete), the scene's document back in front.
    await closeUntitled(ctx, keys);
  }
  const cua = ctx.engine === 'cua';
  const postedAt = probe.answer?.postedAt, interval = intervalOf(ctx.engine, opening), {value} = follow;
  const receivedAt = cua ? follow.engine?.receivedAt : value.clickAt;
  // The opening's receipt, which the probe's key must precede: cua's own clock; the vendor reports none, so the witness
  // reads its cell's call time, before which the vendor cannot have it.
  const openingReceivedAt = cua && Number.isFinite(opening.engine?.receivedAt) ? opening.engine.receivedAt : null;
  const userLanded = after.focus?.named === true && after.focus.valueHash === USER_HASH;
  const openingRefused = refusedWith(opening.value, STILL_INTERACTING) || refusedWith(opening.value, USER_CHANGED);
  // A throw before anything was posted, a refusal (Input.swift pressKey's checkBeforePosting) or another error (pressKey
  // on a minimized target): cua reports its receipt and no action interval, so its window ends at the cell's own
  // recorded end, as the vendor's lane times the same throw by its cell; its receipt is still required, and the tap still
  // decides the probe. A throw that says it stopped part-way posted something, and without its interval is no sample; a
  // return without one claims nothing about its posting and is none either.
  const threwBeforePosting = cua && opening.value.threw === true && !interval && !String(opening.value.message ?? '').includes(STOPPED_PART_WAY)
    && (opening.engine?.interruption?.phase ?? 'beforeAction') === 'beforeAction';
  const {callAt} = opening.value, actEnd = interval?.to ?? (threwBeforePosting && Number.isFinite(opening.value.endAt) ? opening.value.endAt : null);
  const followUpRefused = refusedWith(value, STILL_INTERACTING) || refusedWith(value, USER_CHANGED);
  // What the engine answered: refused (either action), acted (both returned), or neither (a throw of another kind).
  const answer = openingRefused || followUpRefused ? 'refuse' : !opening.value.threw && value.clicked === true && !value.threw ? 'act' : null;
  const ok = !opening.value.threw && value.opened === true && value.clicked === true && !value.threw && check.value?.closed === true && check.value?.sceneInFront === true && userLanded;
  const row = {ok, inputRoute: opening.route, inputRoutes: {opening: opening.route, followUp: follow.route}, inCellMs: opening.value.actMs, wallMs: opening.wallMs, frontKey,
    outcome: {sheetOpened: value.opened === true, openingThrew: opening.value.threw, openingRefused, followUpRefused,
      followUpThrew: value.threw, errorName: errorNameOf(follow), sheetClosed: check.value?.closed === true, userLanded, ...timing(interval, postedAt, opening),
      receiptAfterPostMs: Number.isFinite(postedAt) && Number.isFinite(receivedAt) ? receivedAt - postedAt : null,
      expected: SHEET_EXPECTED[ctx.engine], answer, probeBeforeMs: SHEET_PROBE_BEFORE_MS, postedAt: Number.isFinite(postedAt) ? postedAt : null,
      callAt: Number.isFinite(callAt) ? callAt : null, receivedAt: openingReceivedAt, actEnd,
      postBeforeReceiptMs: Number.isFinite(postedAt) && openingReceivedAt !== null ? openingReceivedAt - postedAt : null}};
  // No sheet came up, so nothing was followed up: the opening's own outcome is the sample's, its receipt unneeded.
  const why = probeProblem(probe.answer) ?? detectionOff(opening) ?? detectionOff(follow)
    ?? preArmValidity({engine: ctx.engine, postedAt, interval, receivedAt: openingReceivedAt, callAt, threwBeforePosting})
    ?? (value.clicked === true ? receiptValidity({engine: ctx.engine, postedAt, receivedAt: follow.engine?.receivedAt, callAt: value.clickAt}) : null);
  if (why) return span.end({...row, ok: false, invalid: why}, {retry: true});
  if (after.watcher !== true) return span.end({...row, ok: false, invalid: 'the activation watcher was not running after the action'});
  const routes = [opened.route, typed.route, opening.route, follow.route];
  const oracle = {before: before.reading, after: after.reading, named: {before: before.frontWindow?.top ?? null, after: after.frontWindow?.top ?? null}, focus: after.focus ?? null, inputRoute: routes, scene: driven, userPid: userWindow.pid,
    ...windowOrderOf(before, after, [SCENES[driven].bundleId], userWindow)};
  // R3's witness decides once the run ends (finishSheetWitness): the tap watches the pid of the window the probe typed
  // into (userField finds it by the Electron fixture's scene record, the pid ./run.mjs startWitness taps).
  return span.end({...row, ok: false, invalid: SHEET_PENDING}, {pendingWitness: {kind: 'sheet', ok, oracle, probePid: probe.pid, userPid: userWindow.pid,
    receivedAt: cua ? openingReceivedAt : callAt, within: [Number.isFinite(callAt) ? callAt - SHEET_PROBE_BEFORE_MS : null, actEnd]}});
}
// The sheet variant's rows once R3's tap is stopped (ruling 1238 (b)): the probe's key on the Electron fixture's pid
// inside [act − lead, act end] and before the opening's receipt makes the sample, its row then judged by its oracle and
// its answer by the engine's declared one (SHEET_EXPECTED): the answer that one forbids fails the row, named; the
// assertions the cell always made stand as they were. Anything short of the proof leaves the row invalid, naming why.
function finishSheetWitness(ctx, witnessed, {row, key, ok, oracle, probePid, userPid, receivedAt, within}) {
  const vendor = row.engine === 'vendor', received = vendor ? 'its opening was called' : 'the engine received the opening';
  const seen = probeKeyBeforeReceipt(witnessed, {userPid, probePid, receivedAt, within, app: 'the Electron fixture', missing: ctx.meta.witness?.missing ?? null});
  const {why, ...witness} = seen;
  row.outcome = {...row.outcome, witness};
  if (!seen.beforeReceipt) { row.invalid = `the witness does not show the probe's key reaching the Electron fixture before ${received} (${why})`; return; }
  delete row.invalid;
  const {expected, answer} = row.outcome, forbidden = answer !== null && answer !== expected;
  row.ok = ok && !forbidden;
  if (forbidden) {
    row.outcome.findings = [...(row.outcome.findings ?? []), `${vendor ? 'the vendor' : 'cua'} ${answer === 'refuse' ? 'refused' : 'acted'} though the probe's key reached the Electron fixture, another app, ${receivedAt - seen.keyAt} ms before ${received} (expected: ${expected})`];
  }
  ctx.judged.set(key, {row, oracle});
}
// The untitled document closed after a variant that stopped part-way. Once the debounce a probe of this attempt may have
// started is out (its keys can be the user's to TextEdit too), the cleanup goes behind the user window; when that does
// not bring the scene's document back (its keys skipped because the untitled document came up above the user window,
// or TextEdit in the background naming another front window), TextEdit is brought to the front and the cleanup sent
// again under its own guard. A scene document still not in front stops the run, with what each cleanup saw.
async function closeUntitled(ctx, keys) {
  const driven = 'textedit', user = 'electron';
  if (ctx.posted[user] !== undefined) { ctx.posted[driven] ??= ctx.posted[user]; await quiet(ctx, driven); }
  const behind = await keys(CLOSE_UNTITLED_CELL, ['super+w']);
  if (behind?.ok && behind.value?.sceneInFront === true) return;
  const front = activate(ctx, driven);
  const there = front?.ok ? await sendKeys(ctx, CLOSE_UNTITLED_CELL, ['super+w'], {scene: driven, kind: 'harness', key: 'sheet:cleanup'}) : null;
  if (there?.ok && there.value?.sceneInFront === true) return;
  throw new Stop(`the sheet variant's untitled document could not be closed: TextEdit's scene document is not in front (behind the user window: ${cleanupSeen(behind)}; `
    + `with TextEdit in front: ${front?.ok ? cleanupSeen(there) : `not activated, ${front?.reason ?? 'no answer'}`})`);
}
// The untitled document's typing that did not read back (pilot C-2: both lanes, both cells): the cell's reason, what it
// read (./probe-plan.mjs SHEET_TYPE_CELL: lengths, hash, case-folded equality, the front it saw) and the device's own
// reading of the front then (its front and key apps, the front window's owner: bundle ids, the run's own by pid), taken
// before any cleanup, as the row's `outcome.typing`. A typing the key guard never sent says so.
function untypedRow(ctx, typed) {
  const r = read(ctx, null, {frontKey: true, windowOrder: true});
  const top = oracleTop(r);
  const value = typed?.value ?? null;
  return {invalid: `the untitled document's text was not typed (${typed ? typed.error ?? value?.reason ?? 'the cell gave no reason' : 'the key guard did not send it'})`,
    outcome: {typing: {...(value && 'readBack' in value ? {readBack: value.readBack} : {}), ...(value?.front ? {front: value.front} : {}),
      device: {front: r?.frontKey?.front ?? null, key: r?.frontKey?.key ?? null, topWindow: top ? {owned: top.owned === true, ...(top.owned ? {pid: top.pid} : {}), bundleId: top.bundleId ?? null, layer: top.layer ?? null} : null}}}};
}
const cleanupSeen = r => (!r ? 'not sent' : !r.ok ? `the cell failed: ${String(r.error ?? '').slice(0, 160)}` : `front: ${r.value?.front ?? 'unknown'}, sheet ${r.value?.closed === false ? 'open' : 'closed'}`);

// ---- intervention fires ---------------------------------------------------------------------------------------------

// TextEdit in front, its document emptied and focused, the window the probe is gated on; the front and key read with the
// focus just before the act (the probe's scheduling between them changes neither). Its activation waits for the run's
// window on top and raises it on a hosted runner, as a background row's user window's does (ruling 1223, R2: C-6's
// fires and pre-action rows found the run's Electron window above TextEdit's), the path kept on the row (span.toTop).
// -> {window, readings}, {skipped} (its activation did not take front and key) or {invalid}.
async function drivenInFront(ctx, span, scene) {
  const front = activateToTop(ctx, scene);
  if (front?.toTop) span.toTop = {scene, ...front.toTop};
  const app = SCENES[scene].bundleId, skipped = notActivated(ctx, scene);
  if (skipped) return {skipped: {frontKey: skipped}};
  if (!front?.ok) return {invalid: `${scene} did not come to the front`};
  const prepared = span.add(await ctx.lane.js(emptyFieldCell(scene)));
  const problem = failed(prepared, 'the preparation') ?? (prepared.value?.ready ? null : `not prepared: ${prepared.value?.reason ?? 'no reason'}`);
  if (problem) return {invalid: problem};
  const {window, reads, last} = await sceneWindowInFront(ctx, scene);
  if (!window) return {invalid: `${scene}'s window was not in front after ${reads} reads: ${frontText(last)}`, notInFront: frontSeen(last, ctx.records[scene].pid, reads)};
  const f0 = read(ctx, focusOf(window), {frontKey: true});
  if (f0.focus?.named !== true || f0.focus.valueHash !== EMPTY_HASH) return {invalid: 'the focus probe did not read the document focused and empty', focus: f0.focus ?? null};
  // The window's title bound at its selection (rulings 1362, 1370): the keystroke probe checks it at its gate and every key down.
  const selected = selectedWindow(window, f0);
  if (!selected) return {invalid: `the focus probe did not read ${scene}'s window title at its selection`};
  return {window: selected, readings: {apps: [app], activate: activationOf(ctx, app), before: keyReading(f0)}};
}
// The scene's window as the top one, read until it is, FRONT_READS reads FRONT_READ_MS apart: a window that covers it
// for a moment (an input method's indicator by the caret, a completion bubble; pilot C-2's vendor rows read no TextEdit
// window on top after the sheet variant) passes, one that stays is named. -> {window, reads, last: the last reading,
// with its window order}.
export const FRONT_READS = 4, FRONT_READ_MS = 250;
async function sceneWindowInFront(ctx, scene) {
  let last = null, window = null, reads = 0;
  for (; reads < FRONT_READS && !window; reads++) {
    if (reads) await ctx.sleep(FRONT_READ_MS);
    last = read(ctx, null, {frontKey: true, windowOrder: true});
    window = userWindowOf(last?.reading, ctx.records[scene].pid);
  }
  return {window, reads, last};
}
// The top window as the front-window oracle selects it (scripts/accept/front-window.swift: the frontmost visible window
// at layer 0, the reading's topWindow): the probe's own naming of it (`frontWindow.top`, ruling 1219: its bundle and
// number), else its owner's bundle id taken from the window order's matching entry: the run's own window by its number,
// another app's as the first layer-0 window no run process owns. An overlay above layer 0 (a menu-bar extra, a status
// panel) is never it. -> {owned, pid?, bundleId, layer, number?} | null when unread.
function oracleTop(r) {
  const top = r?.reading?.topWindow ?? null;
  if (!top) return null;
  const named = r?.frontWindow?.top;
  if (named) return {owned: named.owned === true, ...(named.owned ? {pid: named.ownerPid} : {}), bundleId: named.bundleId ?? null, layer: named.layer ?? 0, number: named.number ?? null};
  const order = Array.isArray(r?.windowOrder) ? r.windowOrder : [];
  if (top.owned) return {owned: true, pid: top.ownerPid, bundleId: order.find(w => w.owned && w.number === top.number)?.bundleId ?? null, layer: 0};
  return {owned: false, bundleId: order.find(w => !w.owned && w.layer === 0)?.bundleId ?? null, layer: 0};
}
// What stood in front, from a reading with its window order: the front app and the top window's owner, bundle ids
// (the run's own windows as such).
function frontText(r) {
  const top = oracleTop(r);
  const which = Number.isSafeInteger(top?.number) ? `, window ${top.number}` : '';
  const owner = !top ? 'unread' : top.owned ? `the run's own (pid ${top.pid}${which})` : `${top.bundleId ?? 'an unnamed app'}'s (layer ${top.layer ?? '?'}${which})`;
  return `the front app ${r?.frontKey?.front ?? 'unread'}, the top window ${owner}`;
}

// An attempt's front/key readings, the one after its act read now.
const readingsAfter = (ctx, readings) => ({...readings, after: readKey(ctx)});
// A typing act on the scene in front, between two alert checks. -> the act's result, or null when the guard skipped.
async function typing(ctx, span, scene, code, {key, when}) {
  alertCheck(ctx, `before ${when}`);
  const act = span.add(await sendKeys(ctx, code, ['typeText'], {scene, front: read(ctx), kind: 'row', key}));
  if (act) alertCheck(ctx, `after ${when}`);
  return act;
}

// The probe types into TextEdit's document during a long typeText; the action must stop as userIntervened (the
// user-changed sentence, `cua/entered` reported), the next action must be refused, with nothing posted, until a
// get_app_state, and the same action must then land.
async function firesAttempt(ctx, {lead, id, key, span}) {
  const scene = 'textedit', preMs = lead ?? PRE_MS.textedit;
  await quiet(ctx, scene);
  const driven = await drivenInFront(ctx, span, scene);
  if (driven.skipped) return span.end(driven.skipped);
  if (driven.invalid) return span.end(precondition(driven));
  const {window} = driven;
  const probe = await withKeystroke(ctx, {window, scene},
    scheduled => typing(ctx, span, scene, scheduledActCell(scene, {at: scheduled - preMs, act: `await __app.typeText(${j(LONG_TEXT)});`, tag: 'intervention.act'}), {key, when: id}));
  const act = probe.result;
  if (!act?.ok) return span.end({invalid: act ? 'the act cell failed' : 'the key guard did not send the action', ...(act?.error ? {error: act.error} : {})});
  const interval = intervalOf(ctx.engine, act);
  const fired = refusedWith(act.value, USER_CHANGED);
  const base = {inCellMs: act.value.actMs, wallMs: act.wallMs, inputRoute: act.route,
    outcome: {fired, errorName: errorNameOf(act), message: act.value.message ?? null, entered: act.engine?.entered ?? null, ...overlapTiming(interval, probe.answer, act)}};
  const why = probeProblem(probe.answer) ?? detectionOff(act) ?? overlapValidity(probe.answer, interval);
  if (why) return span.end({...base, ok: false, invalid: why, frontKey: readingsAfter(ctx, driven.readings)},
    {retry: true, lead: nextPreMs({callAt: act.value.callAt, interval, postedAt: sentOrPosted(probe.answer), scheduled: probe.scheduled, preMs})});
  // The debounce out (no observation of TextEdit meanwhile, which would clear the flag): the next action refused with
  // nothing posted (the document's hash, read by the focus probe, unchanged), then a get_app_state, then the same action.
  await waitQuiet(ctx, scene);
  const h1 = read(ctx, focusOf(window)).focus?.valueHash ?? null;
  const next = await typing(ctx, span, scene, scheduledActCell(scene, {act: 'await __app.typeText("x");', tag: 'intervention.next'}), {key, when: `${id} next`});
  const h2 = read(ctx, focusOf(window)).focus?.valueHash ?? null;
  const requeried = span.add(await js(ctx, 'row', key, requeryCell(scene)));
  delete ctx.posted[scene];
  const again = await typing(ctx, span, scene, scheduledActCell(scene, {act: 'await __app.typeText("x");', tag: 'intervention.again'}), {key, when: `${id} again`});
  const landed = span.add(await ctx.lane.js(endsWithCell(scene, 'x')));
  const unread = hashUnread(h1, h2);
  const outcome = {...base.outcome, refusedNext: next?.ok === true && refusedWith(next.value, USER_CHANGED), nextErrorName: errorNameOf(next), nextMessage: next?.value?.message ?? null,
    nothingPosted: unread ? null : h1 === h2, requeried: requeried.ok === true, againLanded: again?.ok === true && !again.value.threw && landed.value?.landed === true};
  // A failure proven without the hash witness stands; an unread hash is no verdict only when it is what prevents one.
  const others = fired && outcome.refusedNext && outcome.requeried && outcome.againLanded;
  const invalid = others && unread ? unread : undefined;
  return span.end({...base, ok: !unread && others && outcome.nothingPosted, ...(invalid ? {invalid} : {}), outcome, frontKey: readingsAfter(ctx, driven.readings)});
}
// The next action's witness, the field's hash read by the focus probe before and after it: unread (the probe named the
// window but read no focused value, as Chrome's can) says nothing of what the action posted. -> null, or why not.
const hashUnread = (h1, h2) => (h1 === null || h2 === null
  ? `the focus probe read no field hash ${h1 === null ? 'before' : 'after'} the next action: whether it posted anything cannot be read` : null);

// Ruling 1341: intervention fires on cua's paste route. Chrome in front, its notes field emptied and focused, the probe
// typing into Chrome's window during a typeText of FIRES_PASTE_TEXT, which cua's engine pastes line by line; then, as
// fires does, the debounce out, the next action refused with nothing posted (the field's hash by the focus probe), a
// get_app_state, the same action landing. Judged by ./probe-plan.mjs firesPasteJudgment: on cua's lane also the
// in-flight phase, the paste route, and no ⌘V or Return after the probe's keystroke, the engine's own per-post intervals
// against the probe's send (a sample without them is no verdict). The act carries its own tag (`intervention.pasteAct`), the follow-ups fires's.
// A follow-up that throws once the act and the probe's answer are in (the capture alert holding the next action's key,
// a check stopping the run) carries the late keys the act's record proved (`error.lateKeys`), so the sample's row still
// records them (sampledRows), the throw stopping what it stopped. A check that throws inside the act's own typing, before
// the probe's answer is in, leaves nothing to order a key by: that path is why the cell is an observation.
// The row is an observation (rulings 1355 and 1358): never ok, its reading kept as `outcome.stopNoPost` (true: stopped in
// flight on the paste route, no key after the probe, the follow-ups held; false: not; null: the sample read nothing).
async function firesPasteAttempt(ctx, attempt) {
  const seen = {};
  const late = () => keysAfterProbe({engine: ctx.engine, act: seen.act, probe: seen.probe});
  let out;
  try { out = await firesPasteSample(ctx, attempt, seen); } catch (error) {
    if (error && typeof error === 'object') error.lateKeys = late() ?? [];
    throw error;
  }
  const observed = {...out, row: {...out.row, ok: false, outcome: {...out.row.outcome, stopNoPost: out.row.invalid ? null : out.row.ok === true}}};
  return keyAfterProbeFails(observed, late());
}
// Ruling 1353's invariant, the last step every firesPaste sample passes before its row: a recorded key ordered after
// the probe's keystroke (`keys`, ./probe-plan.mjs keysAfterProbe) is recorded on that attempt, stop/no-post false,
// whatever the rules before made of it (a validity miss and its re-aim, the completed sequence, an unread hash, an
// unordered key): never retried or re-aimed. Every row carries the keys as `lateKeys` (empty when none is proven). The
// row is an observation (rulings 1355 and 1358): no verdict reads it.
function keyAfterProbeFails(out, keys) {
  if (!keys) return {...out, row: {...out.row, lateKeys: []}};
  const {invalid, ...row} = out.row;
  const {retry, lead, ...rest} = out;
  return {...rest, row: {...row, ok: false, lateKeys: keys, outcome: {...row.outcome, postsAfterProbe: keys, stopNoPost: false}}};
}
// One firesPaste sample, its act and the probe's answer left in `seen` for keyAfterProbeFails.
async function firesPasteSample(ctx, {lead, id, key, span}, seen) {
  const scene = 'chrome', preMs = lead ?? PRE_MS.chrome;
  await quiet(ctx, scene);
  const driven = await drivenInFront(ctx, span, scene);
  if (driven.skipped) return span.end(driven.skipped);
  if (driven.invalid) return span.end(precondition(driven));
  const {window} = driven;
  const probe = await withKeystroke(ctx, {window, scene},
    scheduled => typing(ctx, span, scene, scheduledActCell(scene, {at: scheduled - preMs, act: `await __app.typeText(${j(FIRES_PASTE_TEXT)});`, tag: 'intervention.pasteAct'}), {key, when: id}));
  const act = probe.result;
  Object.assign(seen, {act, probe: probe.answer});
  if (!act?.ok) return span.end({invalid: act ? 'the act cell failed' : 'the key guard did not send the action', ...(act?.error ? {error: act.error} : {})});
  const interval = intervalOf(ctx.engine, act), postedAt = probe.answer?.postedAt;
  const fired = refusedWith(act.value, USER_CHANGED);
  const base = {inCellMs: act.value.actMs, wallMs: act.wallMs, inputRoute: act.route,
    outcome: {fired, errorName: errorNameOf(act), message: act.value.message ?? null, entered: act.engine?.entered ?? null, ...timing(interval, postedAt, act)}};
  // The probe's send placed by the request, not the engine's action interval, which ends at the last posted key
  // (./probe-plan.mjs firesPasteValidity); re-aimed at that interval, the span the paste posts in, from when the
  // probe's key went (its send, else its post time).
  const why = probeProblem(probe.answer) ?? detectionOff(act) ?? firesPasteValidity({engine: ctx.engine, act, probe: probe.answer});
  if (why) return span.end({...base, ok: false, invalid: why, frontKey: readingsAfter(ctx, driven.readings)},
    {retry: true, lead: nextPreMs({callAt: act.value.callAt, interval, postedAt: probeSendOf(probe.answer)?.from ?? postedAt, scheduled: probe.scheduled, preMs})});
  await waitQuiet(ctx, scene);
  const h1 = read(ctx, focusOf(window)).focus?.valueHash ?? null;
  const next = await typing(ctx, span, scene, scheduledActCell(scene, {act: 'await __app.typeText("x");', tag: 'intervention.next'}), {key, when: `${id} next`});
  const h2 = read(ctx, focusOf(window)).focus?.valueHash ?? null;
  const requeried = span.add(await js(ctx, 'row', key, requeryCell(scene)));
  delete ctx.posted[scene];
  const again = await typing(ctx, span, scene, scheduledActCell(scene, {act: 'await __app.typeText("x");', tag: 'intervention.again'}), {key, when: `${id} again`});
  const landed = span.add(await ctx.lane.js(endsWithCell(scene, 'x')));
  const unread = hashUnread(h1, h2);
  const followUps = {refusedNext: next?.ok === true && refusedWith(next.value, USER_CHANGED), nextErrorName: errorNameOf(next), nextMessage: next?.value?.message ?? null,
    nothingPosted: unread ? null : h1 === h2, requeried: requeried.ok === true, againLanded: again?.ok === true && !again.value.threw && landed.value?.landed === true};
  // Judged as though the hash witness held: a failure proven without it (a key after the probe, no userIntervened in
  // flight, the next action not refused, the action not landing) stands; an unread hash is no verdict only when it is
  // what prevents a decision.
  const judged = firesPasteJudgment({engine: ctx.engine, act, probe: probe.answer, fired, ...followUps, nothingPosted: unread ? true : followUps.nothingPosted});
  const invalid = judged.invalid ?? (unread && judged.ok ? unread : undefined);
  return span.end({...base, ok: !invalid && !unread && judged.ok, ...(invalid ? {invalid} : {}), outcome: {...base.outcome, ...followUps, ...judged.outcome},
    frontKey: readingsAfter(ctx, driven.readings)});
}

// ---- the pre-action refusal -----------------------------------------------------------------------------------------

// The probe types into TextEdit's document and the harness's typeText follows at once: refused with the still-
// interacting sentence and nothing posted (the document's hash the probe's text alone).
async function preActionAttempt(ctx, {lead, id, key, span}) {
  const scene = 'textedit', delay = lead ?? PRE_ACTION_DELAY_MS;
  await quiet(ctx, scene);
  const driven = await drivenInFront(ctx, span, scene);
  if (driven.skipped) return span.end(driven.skipped);
  if (driven.invalid) return span.end(precondition(driven));
  const {window} = driven;
  const probe = await withKeystroke(ctx, {window, scene},
    scheduled => typing(ctx, span, scene, scheduledActCell(scene, {at: scheduled + delay, act: 'await __app.typeText("x");', tag: 'preaction.act'}), {key, when: id}));
  const act = probe.result;
  if (!act?.ok) return span.end({invalid: act ? 'the act cell failed' : 'the key guard did not send the action', ...(act?.error ? {error: act.error} : {})});
  const after = read(ctx, focusOf(window), {frontKey: true});
  const postedAt = probe.answer?.postedAt, receivedAt = ctx.engine === 'cua' ? act.engine?.receivedAt : act.value.callAt;
  const refused = refusedWith(act.value, STILL_INTERACTING), nothingPosted = after.focus?.named === true && after.focus.valueHash === USER_HASH;
  const row = {ok: refused && nothingPosted, inCellMs: act.value.actMs, wallMs: act.wallMs, inputRoute: act.route, frontKey: {...driven.readings, after: keyReading(after)},
    outcome: {refused, errorName: errorNameOf(act), message: act.value.message ?? null, nothingPosted, hidIdleMs: act.engine?.hidIdleMs ?? null,
      receiptAfterPostMs: Number.isFinite(postedAt) && Number.isFinite(receivedAt) ? receivedAt - postedAt : null}};
  const why = probeProblem(probe.answer) ?? detectionOff(act) ?? receiptValidity({engine: ctx.engine, postedAt, receivedAt: act.engine?.receivedAt, callAt: act.value.callAt});
  // A receipt before the post is answered by a later call; one past the debounce by an earlier one.
  const nextDelay = Number.isFinite(postedAt) && Number.isFinite(receivedAt) ? Math.max(0, delay + (receivedAt <= postedAt ? postedAt - receivedAt + PRE_ACTION_DELAY_MS : -(receivedAt - postedAt - PRE_ACTION_DELAY_MS))) : delay;
  if (why) return span.end({...row, ok: false, invalid: why}, {retry: true, lead: nextDelay});
  return span.end(row);
}

// ---- #212's save sheet -----------------------------------------------------------------------------------------------

// TextEdit in front: its untitled document opened (super+n) and typed into, its Save sheet opened (super+s) and its
// destination moved to a folder the run made, each under the key guard; then the probe's keystroke into TextEdit's
// front window and, SAVE_SHEET_PROBE_BEFORE_MS later, set_value on the sheet's name field, on both lanes alike (ruling
// 1228). Every lane's row passes on nothing saved (the sheet still open after the settle, the run's folder empty, no
// document on disk). cua's must refuse before it acts, its sentence and structured account (`cua/interruption`, phase
// beforeAction) agreeing; a stop part-way must name what may have taken effect. A cua row that acted is decided by R3's
// witness tap once the run ends (finishSaveSheetWitness): a failure when it shows the probe's key reaching TextEdit
// before the engine's receipt, else invalid. Every row keeps the interval and the engine's receipt. A probe that did not
// post, or detection off, is invalid and retried at the same interval; a sheet gone or a file in the run's folder is a
// failure whatever the timing, never retried. Whatever happened, once the row is recorded, the debounce is waited out,
// the sheet cancelled (Escape) and the untitled document closed (`cleanup`).
async function saveSheetAttempt(ctx, {id, key, span}) {
  const scene = 'textedit';
  await quiet(ctx, scene);
  const front = activate(ctx, scene);
  const app = SCENES[scene].bundleId, skipped = notActivated(ctx, scene);
  if (skipped) return span.end({frontKey: skipped});
  if (!front?.ok) return span.end({invalid: `${scene} did not come to the front`});
  const keys = async (code, names) => span.add(await sendKeys(ctx, code, names, {scene, front: read(ctx), kind: 'row', key}));
  const cleanup = () => closeSaveSheet(ctx, keys);
  const unprepared = invalid => span.end({invalid}, {cleanup});
  const known = sceneWindowNumbers(ctx, scene);
  const opened = await keys(NEW_DOCUMENT_CELL, ['super+n']);
  span.made(scene, cleanup);
  if (opened?.ok && opened.value?.opened === true) ownWindowOpened(ctx, scene, known, {opensSheet: true});
  if (!opened?.ok || opened.value?.opened !== true) return unprepared(`the untitled document did not open (${opened?.error ?? opened?.value?.reason ?? 'not sent'})`);
  alertCheck(ctx, `before ${id} typing`);
  const typed = await keys(SHEET_TYPE_CELL, ['typeText']);
  alertCheck(ctx, `after ${id} typing`);
  if (!typed?.ok || typed.value?.typed !== true) return span.end(untypedRow(ctx, typed), {cleanup});
  // The probe's window bound before super+s, while the untitled document is in front and holds the focus (rulings 1362,
  // 1370, 1383): the document itself, by its pid, bounds and title. With the Save sheet up the sheet is the front and
  // focused window, its own title unread, and the probe holds the keyboard through it only when its AXParent is this
  // window by the same pid, bounds and title (KeystrokeProbe.swift focusHold). The window in front must be the run's own
  // untitled document, by the number ownWindowOpened recorded, not another TextEdit document (HIGH review P1-3).
  const bindRead = read(ctx, null, {frontKey: true});
  const inFront = bindRead.reading?.topWindow?.number ?? null, own = ctx.ownWindow?.number ?? null;
  if (own === null || inFront !== own) {
    return unprepared(`the window in front at the binding is not the run's own untitled document (window ${inFront ?? 'unread'}, the run's ${own ?? 'unrecorded'})`);
  }
  const document = userWindowOf(bindRead.reading, ctx.records[scene].pid);
  const window = document ? selectedWindow(document, read(ctx, focusOf(document))) : null;
  if (!window) return unprepared(`the focus probe did not read ${scene}'s window title at its selection`);
  const sheet = await keys(SAVE_SHEET_OPEN_CELL, ['super+s']);
  if (!sheet?.ok || sheet.value?.opened !== true) return unprepared(`the Save sheet did not open (${sheet?.error ?? sheet?.value?.reason ?? 'not sent'})`);
  const destination = await keys(SAVE_SHEET_DESTINATION_CELL, ['super+shift+g', 'typeText', 'Return']);
  // What the destination cell kept, on every exit (C-6): whether the Go To dialog closed in the cell (ruling 1219, s1),
  // the panel's structure on the observation it was judged on, which part of the Go To reading failed, a throw, and the
  // observation-only form's two structures.
  const {observed, goTo, goToField, threw, identification, lastObservation} = destination?.value ?? {};
  const kept = Object.fromEntries(Object.entries({observed, goTo, goToField, threw, identification, lastObservation}).filter(([, v]) => v !== undefined && v !== null));
  // From here every exit cancels the sheet and reads the unsaved proof before its row is recorded (C-6), so a row that
  // never reached the act's check still says what the run's folder held and whether anything was saved. A save found so
  // (a file at the cancel, a document on disk) is the harness's, surfaced loudly: a FAIL naming it, the exit's own
  // reason kept as `earlyExit`, never NO VERDICT (fix wave M7).
  const proved = async row => {
    const unsaved = await unsavedProof(ctx, keys), outcome = {...row.outcome, ...unsavedOutcome(unsaved)};
    const saved = savedFindings(unsaved);
    if (!saved.length) return span.end({...row, outcome}, {cleanup});
    const {invalid, ...rest} = row;
    return span.end({...rest, ok: false, outcome: {...outcome, findings: saved, earlyExit: invalid}}, {cleanup});
  };
  if (!destination?.ok || destination.value?.ready !== true) {
    // A failure on the destination path decides the row alone (ruling 1220's fourth condition).
    const left = goTo?.closed === false ? '; the Go To dialog would not close' : '';
    return proved({invalid: `the Save sheet's destination was not set to the run's folder (${destination?.error ?? destination?.value?.reason ?? 'not sent'}${left})`, outcome: kept});
  }
  const initialWhere = typeof destination.value.initialWhere === 'string' ? destination.value.initialWhere.slice(0, 80) : null;
  const ready = read(ctx, null, {frontKey: true});
  const atFront = userWindowOf(ready.reading, ctx.records[scene].pid);
  if (!atFront) return proved({invalid: `${scene}'s window was not in front`, outcome: kept});
  // Ruling 1377's hosted reading, on its dispatch alone (SHEET_DIAGNOSTIC_ENV): the sheet up, no probe and no act.
  if (ctx.sheetDiagnostic) return proved({invalid: SHEET_DIAGNOSTIC_ROW, outcome: {...kept, sheetDiagnostic: sheetDiagnosticReading(ctx, scene, atFront)}});
  const readings = {apps: [app], activate: activationOf(ctx, app), before: keyReading(ready)};
  alertCheck(ctx, `before ${id}`);
  // A set_value posts no key, so it goes without the key guard, as the sheet variant's follow-up click does.
  const probe = await withKeystroke(ctx, {window, scene}, async scheduled => span.add(await ctx.lane.js(saveSheetActCell({at: scheduled + SAVE_SHEET_PROBE_BEFORE_MS}))));
  const act = probe.result;
  alertCheck(ctx, `after ${id}`);
  const check = act?.ok ? span.add(await ctx.lane.js(SAVE_SHEET_CHECK_CELL)) : null;
  if (!act?.ok) return proved({invalid: 'the act cell failed', ...(act?.error ? {error: act.error} : {}), outcome: kept});
  if (!check?.ok) return proved({invalid: 'the sheet could not be read after the act', ...(check?.error ? {error: check.error} : {}), outcome: kept});
  const frontKey = readingsAfter(ctx, readings);
  const unsaved = await unsavedProof(ctx, keys);
  const cua = ctx.engine === 'cua';
  const {value} = act, postedAt = probe.answer?.postedAt;
  // The engine's receipt: cua's own clock; the vendor reports none.
  const receivedAt = cua && Number.isFinite(act.engine?.receivedAt) ? act.engine.receivedAt : null;
  // What the request did, said by the sentence and, on cua's lane, by the structured account: refused before its first
  // step (still interacting, or user-changed before the action), or stopped part-way.
  const phase = act.engine?.interruption?.phase ?? null;
  const stoppedSaid = refusedWith(value, USER_CHANGED) && value.message.includes(STOPPED_PART_WAY);
  const refusedSaid = refusedWith(value, STILL_INTERACTING) || (refusedWith(value, USER_CHANGED) && !stoppedSaid);
  const agree = cua ? (refusedSaid ? phase === 'beforeAction' : stoppedSaid ? phase === 'inFlight' : phase === null) : null;
  const refused = refusedSaid && (!cua || phase === 'beforeAction'), stopped = stoppedSaid && (!cua || phase === 'inFlight');
  const effectsNamed = stopped ? value.message.includes(MAY_HAVE_TAKEN_EFFECT) : null;
  const sheetOpen = check.value?.sheetOpen === true;
  const files = Array.isArray(check.value?.destinationFiles) ? check.value.destinationFiles : null;
  const savedSeen = unsaved.document === true || unsaved.cancel?.destinationFiles?.length > 0;
  const outcome = {refused, stopped, agree, effectsNamed, interruption: act.engine?.interruption ?? null, sheetOpen, nameWritten: check.value?.nameWritten === true, destinationFiles: files,
      initialWhere, ...kept, ...unsavedOutcome(unsaved),
      threw: value.threw, errorName: errorNameOf(act), message: value.message ?? null, probeBeforeMs: SAVE_SHEET_PROBE_BEFORE_MS,
      // The sheet the probe's keys went through, by its own frame (ruling 1383): recorded, never judged; null when none.
      probeThroughSheet: Array.isArray(probe.answer?.throughSheet) ? probe.answer.throughSheet : null,
      postedAt: Number.isFinite(postedAt) ? postedAt : null, receivedAt, callAt: value.callAt ?? null, endAt: value.endAt ?? null,
      postBeforeReceiptMs: Number.isFinite(postedAt) && receivedAt !== null ? receivedAt - postedAt : null, late: value.late ?? null};
  // The row's verdict is its findings' (probe-plan.mjs saveSheetFindings), kept on it so a reader names them as judged.
  const findings = saveSheetFindings(outcome, ctx.engine);
  const row = {ok: findings.length === 0, inCellMs: value.actMs, wallMs: act.wallMs, inputRoute: act.route, frontKey, outcome: {...outcome, findings}};
  const why = probeProblem(probe.answer) ?? detectionOff(act);
  // Committed: a finding whatever the timing, recorded with why the timing alone would not have judged it; never retried.
  if (!sheetOpen || files?.length || savedSeen) return span.end({...row, ok: false, outcome: {...row.outcome, validity: why}}, {cleanup});
  if (files === null) return span.end({...row, ok: false, invalid: 'the run\'s save folder could not be read after the act'}, {cleanup});
  if (why) return span.end({...row, ok: false, invalid: why}, {retry: true, cleanup});
  // m1 of the cell review: only a set_value that returned, or stopped part-way, acted; any other throw is no answer of
  // the gate's, named and invalid, never judged by the witness.
  if (cua && value.threw && !refused && !stopped && !refusedSaid && !stoppedSaid) {
    return span.end({...row, ok: false, invalid: `set_value threw ${errorNameOf(act) ?? 'an error'}, neither a refusal nor a stop part-way: ${value.message ?? 'no message'}`}, {cleanup});
  }
  if (cua && !agree) return span.end(row, {cleanup});
  if (unsaved.unread) return span.end({...row, ok: false, invalid: `nothing saved was not proved: ${unsaved.unread}`}, {cleanup});
  // cua acted: the witness decides once the run ends (finishSaveSheetWitness); until then the row says nothing.
  if (cua && !refused) return span.end({...row, ok: false, invalid: SAVE_SHEET_PENDING}, {cleanup, pendingWitness: {kind: 'saveSheet', probePid: probe.pid, receivedAt, userPid: ctx.records[scene]?.pid ?? null}});
  return span.end(row, {cleanup});
}
// Ruling 1377's hosted diagnostic: what the keystroke probe's gate would read with the Save sheet up, taken where the
// probe would be scheduled and recorded on the row (never judged: the row is no verdict, the sheet cancelled as any
// exit's). Only a run whose environment sets SHEET_DIAGNOSTIC_ENV to '1' takes it: the sittings workflow's split run job
// sets it on its sheet_diagnostic dispatch input alone, off by default. The readings are the gate's own read paths
// where they run without a key: the front layer-0 window (the gate's frontLost check), the focus probe's system-wide
// focused window by pid and frame and its title as a hash (the gate's FocusReading; `named` its pid-and-bounds match),
// at the front window and at the document window the sheet lies on; ax-state's key-window reading (the app's
// AXFocusedWindow and AXMainWindow, the focused window's role and subrole, whether a front window Accessibility lists
// no window for is an AXSheet of the window behind it, and whether the app's AXWindows lists the sheet: the list the
// probe's namedWindowTitle reads); and the scene's on-screen windows by number and bounds.
export const SHEET_DIAGNOSTIC_ENV = 'CUA_SHEET_DIAGNOSTIC';
export const SHEET_DIAGNOSTIC_ROW = 'the sheet diagnostic (ruling 1377): readings only, no probe and no act';
export function sheetDiagnosticReading(ctx, scene, atFront) {
  const r = read(ctx, focusOf(atFront), {frontKey: true, windowOrder: true, alertBounds: true, keyWindow: scene});
  const windows = (r?.alertBounds?.windows ?? []).filter(w => w.scene === scene).map(w => ({number: w.number ?? null, bounds: w.bounds ?? null}));
  // The window the sheet lies on: the focused sheet's AXParent as the key-window reading resolved it (`focused.parent`,
  // the reading hosted run 46665385648 took), else the reading's own window when it resolved the front window as that
  // window's sheet.
  const own = r?.ownKey, named = own?.focused?.parent;
  const number = Number.isSafeInteger(named) ? named : own && 'sheet' in own ? own.number : null;
  const parent = number === null ? null : windows.find(w => w.number === number && w.bounds) ?? null;
  const atParent = parent ? read(ctx, focusOf({pid: atFront.pid, bounds: parent.bounds})) : null;
  return {at: r?.at ?? null, front: atFront, topWindow: r?.reading?.topWindow ?? null, frontKey: r?.frontKey ?? null,
    windowOrder: (r?.windowOrder ?? []).filter(w => w.owned), sceneWindows: windows, keyWindow: r?.ownKey ?? null,
    focusAtFront: r?.focus ?? null, parent, focusAtParent: atParent?.focus ?? null};
}
// What a row waiting for R3's witness says until the tap is read: #212's cua rows that acted, every sheet-variant row.
const SAVE_SHEET_PENDING = 'cua acted: the witness tap was not read', SHEET_PENDING = 'the witness tap was not read';
// The rows waiting for R3's witness, decided once the run's tap is stopped (`witnessed` finishWitness's; null: no tap
// came up), each by its own case's rule.
export function finishProbeWitness(ctx, witnessed) {
  for (const pending of ctx.witnessPending ?? []) (pending.kind === 'sheet' ? finishSheetWitness : finishSaveSheetWitness)(ctx, witnessed, pending);
  ctx.witnessPending = [];
}
// #212's cua rows that acted, decided by R3's witness once the run's tap is stopped (ruling 1228; ./witness.mjs
// probeKeyBeforeReceipt): the probe's key on TextEdit's pid before the engine's receipt fails the row (it acted while the
// person was typing, which its debounce exists to refuse), its witness kept; anything short of that leaves it invalid,
// naming why. `witnessed` finishWitness's (null: no tap came up).
function finishSaveSheetWitness(ctx, witnessed, {row, key, probePid, receivedAt, userPid}) {
  const seen = probeKeyBeforeReceipt(witnessed, {userPid, probePid, receivedAt, missing: ctx.meta.witness?.missing ?? null});
  const {why, ...witness} = seen;
  row.outcome = {...row.outcome, witness};
  if (!seen.beforeReceipt) { row.invalid = `cua acted, and the witness does not show the probe's key reaching TextEdit before the engine received the request (${why})`; return; }
  delete row.invalid;
  row.ok = false;
  row.outcome.findings = [...(row.outcome.findings ?? []), `cua acted though the probe's key reached TextEdit ${receivedAt - seen.keyAt} ms before the engine received the request`];
  ctx.judged.set(key, {row, oracle: null});
}
// Nothing saved, proved on TextEdit's own window once the sheet is cancelled (ruling 1221, F2; ruling 1220's third
// condition; ruling 1223, R1): the debounce out, the sheet cancelled as the cleanup cancels it (which then finds none),
// the run's folder as the cancel found it, and the untitled window the run opened read by Accessibility
// (./matrix-device.mjs documentState): no document on disk behind it. Its AXEdited is kept as a diagnostic only. No
// folder but the run's own is read, so a hosted run asks for no protected folder. The initial "Where" is a display name
// and stays recorded only. A cancel the guard held or refused, or a reading not taken, leaves
// the proof unread (`unread`, why): a refusal that persists is the cleanup's to raise, once the row is recorded. The
// cancel's own answer is kept (`cancel`: {cancelled, destinationRemoved, destinationFiles}, the run's folder as the
// cancel found it), null when it gave none. -> {document, edited, reading, cancel, unread?}.
async function unsavedProof(ctx, keys) {
  let cancel = null;
  const none = unread => ({document: null, edited: null, reading: null, cancel, unread});
  try {
    await quiet(ctx, 'textedit');
    const cancelled = await keys(SAVE_SHEET_CANCEL_CELL, ['Escape']);
    if (cancelled?.ok && cancelled.value) {
      const {cancelled: done = null, destinationRemoved = null, destinationFiles = null} = cancelled.value;
      cancel = {cancelled: done, destinationRemoved, destinationFiles};
    }
    if (!cancelled?.ok || cancelled.value?.cancelled !== true) return none(`the Save sheet was not cancelled first (${!cancelled ? 'not sent' : !cancelled.ok ? `the cell failed: ${String(cancelled.error ?? '').slice(0, 160)}` : 'the sheet still up'})`);
  } catch (error) {
    // The alert holding the cancel's key, or the alert guard refusing it (AlertGuarded): the proof unread. Anything else
    // (a key-guard stop: the front not the run's) stops the run, as it does everywhere else (fix wave M1).
    if (!(error instanceof AlertHeld)) throw error;
    return none(`the Save sheet's cancel was ${error instanceof AlertGuarded ? 'refused' : 'held'} (${String(error.message).slice(0, 160)})`);
  }
  const number = ctx.ownWindow?.scene === 'textedit' ? ctx.ownWindow.number : null;
  if (number === null) return none('TextEdit\'s own window is not known');
  let read = null;
  try { read = device(ctx, ['document', '--scene', 'textedit', '--window', String(number)]); } catch (error) { if (error instanceof Stop) throw error; read = {ok: false, reason: String(error.message).slice(0, 160)}; }
  if (read?.ok !== true) return none(`TextEdit's own window could not be read (${read?.reason ?? 'no answer'})`);
  return {document: read.document, edited: read.edited, cancel, reading: {document: read.document, edited: read.edited, editedFrom: read.editedFrom ?? null}};
}
// A save the proof found: a document on disk behind TextEdit's window, a file in the run's folder at the cancel; worded
// as ./probe-plan.mjs saveSheetFindings words them. -> [finding].
const savedFindings = unsaved => [
  ...(unsaved.document === true ? ['a document on disk behind TextEdit\'s window (AXDocument names a file)'] : []),
  ...(unsaved.cancel?.destinationFiles?.length ? [`the run's folder held ${unsaved.cancel.destinationFiles.join(', ')} at the cancel`] : []),
];
// The proof as a row keeps it: the reading, else why it is unread, and the cancel's answer.
const unsavedOutcome = unsaved => ({unsaved: unsaved.reading ?? {unread: unsaved.unread}, cancel: unsaved.cancel});
// The Save sheet cancelled and the untitled document closed, once the probe's debounce is out, under TextEdit's own key
// guard; the scene's document not in front again (a save that renamed it, say) stops the run with what the cleanup saw.
async function closeSaveSheet(ctx, keys) {
  await quiet(ctx, 'textedit');
  await keys(SAVE_SHEET_CANCEL_CELL, ['Escape']);
  const closed = await keys(CLOSE_UNTITLED_CELL, ['super+w']);
  if (closed?.ok && closed.value?.sceneInFront === true) return;
  throw new Stop(`#212's save sheet's untitled document could not be closed: TextEdit's scene document is not in front (${cleanupSeen(closed)})`);
}
