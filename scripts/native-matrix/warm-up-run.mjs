// The warm-up of a matrix run (ruling 1278 (b); #117 M5): sitting C's Korean pressKey rows failed on whichever lane ran
// first, and its two slow typeText samples fell on the lane that ran first, so each lane now meets apps and an engine
// that have typed once already. Symmetric and recorded: the same steps on both lanes, each through the lane's own engine,
// discarded before any judged row, and kept on the run (meta.warmUp) as measured, so the first-lane effect stays on the
// record. A warm-up's own failure (a cell that failed, keys left unsent) never stops the run and never makes a row
// invalid; what stops any run (the key guard's stop, a possible system alert) stops it here too. One more thing stops
// it: a fixture the typing changed and the harness could not put back (FixtureChanged), since judging rows on a changed
// fixture would not be honest, and a stopped run is NO VERDICT. One row-level exception: Korean that does not engage
// again after the composition leaves that field's Korean rows invalid by their own precondition (./unicode-run.mjs).
//
// Two steps, each as a harness cell, never a row:
//   typeText     one typeText of WARM_UP_TEXT into each text venue the plan brings up (typingWarmUp, ./run.mjs, after the
//                binds and before the frontmost regime), under the Latin source the run has then
//   composition  one Korean composition, the pressKey row's r k under 2-Set, in each web field once the Korean condition
//                holds there and before its first Korean row (./unicode-run.mjs, inside the input sections: the only place
//                a source is switched)
// Each field is put back on the neutral path, the harness's own Accessibility write (./matrix-device.mjs, ./panel-ax.swift;
// as ruling 1229(b)), never the engine under test: the web fields emptied (`field-empty`: they start empty), TextEdit's
// document put back pristine (ruling 1292: its text is the frontmost cases' fixture, so the caret is put at its start
// and its digest kept on the device before the typing, `field-caret`; after it the document is replaced, a pristine
// copy of the run's file opened beside it in the same TextEdit and read back by that digest, then the edited window
// closed, `field-reopen`; the lane's engine is then bound to TextEdit again, as the run's binds bound it). Those writes run
// only on a GitHub-hosted runner, so off one nothing is typed, as no field could be put back: each step is recorded
// skipped.
//
// The record holds kinds, times, booleans, counts, AXErrors and fixed codes (FIELD_WHY): never a keycode, a key list,
// the text, a digest or an error's own words.
import {SCENES} from '../repl-parity/scenes-mac.mjs';
import {cell} from '../native-baseline/cells.mjs';
import {prelude} from './matrix-cells.mjs';
import {FIELD_WHY} from './matrix-device.mjs';
import {FOCUS_REASONS, TEXT_FIELDS, WARM_UP_TEXT} from './plan.mjs';
import {scheduledActCell} from './probe-plan.mjs';
import {activate, AlertGuarded, AlertHeld, alertCheck, device, errorNameOf, js, keyReading, keyWindowScene, notActivated, read, sendKeys, Stop} from './steps.mjs';

const j = JSON.stringify;
// What the warm-up types (./plan.mjs, beside the cases' own strings).
export {WARM_UP_TEXT} from './plan.mjs';
// The text venues, in the order the run brings them up; the web fields are where the Korean step composes.
export const TYPING_VENUES = Object.freeze(['textedit', 'chrome', 'electron']);
export const COMPOSITION_VENUES = Object.freeze(['chrome', 'electron']);
export const OFF_HOSTED = 'off a GitHub-hosted runner the harness\'s own Accessibility writes refuse (rulings 1188, 1229(b)), so nothing could put the field back: not typed';

// A fixture the warm-up's typing changed and the harness could not put back: the run stops before any judged row meets
// it (./run.mjs records every planned sample NO VERDICT by this cause). `venue`, `why`: the field and its FIELD_WHY code.
export class FixtureChanged extends Stop {
  constructor(venue, why) {
    super(`the warm-up's typing left ${venue}'s ${venue === 'textedit' ? 'document' : 'field'} changed and the harness could not put it back (${why}): no row is judged on a changed fixture (ruling 1278 (b))`);
    this.venue = venue;
    this.why = why;
  }
}

// One step on the run's record, its device-clock window the span of every step the run marked for it.
export const recordWarmUp = (ctx, step) => { (ctx.meta.warmUp ??= {steps: []}).steps.push(step); return step; };
const spanOf = windows => (windows.length ? [Math.min(...windows.map(w => w.at[0])), Math.max(...windows.map(w => w.at[1]))] : null);
// The step's record made once `body` is done, also when it throws (a FixtureChanged stop keeps what it saw).
export async function warmUpStep(ctx, base, body) {
  const first = ctx.windows.length, seen = {};
  try { Object.assign(seen, await body(seen)); } finally { recordWarmUp(ctx, {...base, at: spanOf(ctx.windows.slice(first)), ...seen}); }
}

// The field focused for the warm-up's keys, through the lane's engine: clicked when it is not focused, never written.
// -> {ready} | {ready: false, reason}.
export const warmUpPrepareCell = venue => cell(`${prelude(venue)}
// cua-matrix-cell: warmup.prepare
let ax = await observe();
if (!inFront(ax)) return {ready: false, reason: "the scene window is not the app's front window"};
const __find = ax => ${TEXT_FIELDS[venue]};
let __index = __find(ax);
if (__index === null) return {ready: false, reason: "the field is not in the text"};
if (focusedIndexOf(ax) !== __index) { await __app.click(__index); ax = await observe(); __index = __find(ax); }
const __focus = __index === null ? "unfocused" : focusReading(ax, __index);
return __focus === "focused" ? {ready: true} : {ready: false, reason: __focus === "masked" ? ${j(FOCUS_REASONS.masked)} : ${j(FOCUS_REASONS.unfocused)}};`);
export const warmUpTypeCell = venue => scheduledActCell(venue, {act: `await __app.typeText(${j(WARM_UP_TEXT)});`, tag: 'warmup.typeText'});
export const warmUpComposeCell = (venue, keys) => scheduledActCell(venue, {act: `await __app.pressKey(${j(keys)});`, tag: 'warmup.composition'});

// What a harness field command's answer keeps on the record: its numbers and booleans and its fixed code, never its
// sentence. -> the answer, allowlisted.
const KEPT = Object.freeze(['emptied', 'restored', 'reopened', 'placed', 'count', 'settable', 'write', 'pressed', 'moved', 'readBack', 'reads', 'caret', 'length', 'windowMatches', 'exitCode']);
const WHY = Object.freeze([...FIELD_WHY, 'command-failed', 'no-answer']);
export const publicAnswer = a => ({...Object.fromEntries(Object.entries(a ?? {}).filter(([k, v]) => KEPT.includes(k) && (v === null || ['number', 'boolean'].includes(typeof v)
  || (k === 'caret' && Number.isSafeInteger(v?.location) && Number.isSafeInteger(v?.length))))),
  // The reopened document's window (ruling 1292): its number, the one it replaced, and what the close met (a sheet).
  ...(Number.isSafeInteger(a?.window?.number) ? {window: {number: a.window.number}} : {}), ...(Number.isSafeInteger(a?.previous) ? {previous: a.previous} : {}),
  ...(['none', 'answered', 'unanswered'].includes(a?.sheet) ? {sheet: a.sheet} : {}),
  ...(a?.why ? {why: WHY.includes(a.why) ? a.why : 'other'} : {})});
// The harness's write, a command that threw recorded by its exit code alone (never its words) and never the run's stop.
// -> its answer, allowlisted (publicAnswer) | {[key]: false, why: 'command-failed' | 'no-answer', exitCode?}.
export function neutral(ctx, args, key) {
  let answer;
  try { answer = device(ctx, args); } catch (error) {
    if (error instanceof Stop) throw error;
    return {[key]: false, why: 'command-failed', ...(Number.isSafeInteger(error?.status) ? {exitCode: error.status} : {})};
  }
  return answer ? publicAnswer(answer) : {[key]: false, why: 'no-answer'};
}

// The venue's field prepared, then the act cell (`act`, its keys `keys`, named in the record and every message by
// `keysAs`) sent under the key guard, between two alert checks when it types (`pasting`). An act the alert guard
// refused or held is unsent, recorded. `between` runs after the prepare and before the act (TextEdit's caret, the
// composition's field cleared). -> {sent, ok, errorName, actMs?, unsent?, ...between's}: `sent` whether the keys' cell
// was dispatched.
export async function warmUpAct(ctx, venue, {act, keys, keysAs, pasting = false, between = null}) {
  const app = SCENES[venue].bundleId;
  try {
    const prepared = await js(ctx, 'harness', `warmup:prepare:${venue}`, warmUpPrepareCell(venue), {apps: [app]});
    if (!prepared.ok || prepared.value?.ready !== true) return {sent: false, ok: false, errorName: null, unsent: `not prepared: ${prepared.ok ? prepared.value?.reason ?? 'no reason' : 'the prepare cell failed'}`};
    const before = between ? between() : null;
    if (before?.unsent) return {sent: false, ok: false, errorName: null, ...before};
    if (pasting) alertCheck(ctx, `before the warm-up's ${keysAs} in ${venue}`);
    const front = read(ctx, null, {frontKey: true, keyWindow: keyWindowScene(ctx, venue)});
    const done = await sendKeys(ctx, act, keys, {scene: venue, front, key: `warmup:${venue}`, keysAs});
    if (pasting) alertCheck(ctx, `after the warm-up's ${keysAs} in ${venue}`);
    if (done === null) return {sent: false, ok: false, errorName: null, unsent: 'the key guard did not send the keys', ...(before ?? {})};
    return {sent: true, ok: done.ok === true && done.value?.threw === false, errorName: errorNameOf(done) ?? null, ...(done.ok && Number.isFinite(done.value?.actMs) ? {actMs: Math.round(done.value.actMs)} : {}),
      ...(before ?? {})};
  } catch (error) {
    if (!(error instanceof AlertHeld)) throw error;
    return {sent: false, ok: false, errorName: null, unsent: error instanceof AlertGuarded ? 'the alert guard refused it' : 'the key guard held it: replayd\'s capture alert in front'};
  }
}

// The typing warm-up (./run.mjs, after the binds, before the frontmost regime): each text venue of `scenes` in front, its
// field focused, the typing, the field put back.
export async function typingWarmUp(ctx, scenes) {
  for (const venue of TYPING_VENUES.filter(v => scenes.includes(v))) {
    await ctx.checkpoint();
    const base = {venue, kind: 'typeText'};
    if (ctx.meta.hosted !== true) { recordWarmUp(ctx, {...base, skipped: OFF_HOSTED}); continue; }
    await warmUpStep(ctx, base, seen => typeInto(ctx, venue, seen));
  }
}
// Not every judged row on Chrome and the Electron fixture establishes its field's value: the speed and finding cells
// read the scene as it stands, with no prepare of their own, and the cases' prepares set only the fields they act on.
// So a web field the typing reached is a fixture like TextEdit's document: put back, tried once more when it did not
// read back so, and the run stopped when it still does not (FixtureChanged). Keys that were never sent changed nothing,
// so a field that then does not read back is recorded alone. TextEdit's document is the RTF file the scene opened at
// its `up` (../repl-parity/scenes-mac.mjs textEditDocument), whose bold line no Accessibility write of the whole text
// (AXValue, a plain string) restores and whose undo history and layout a strip of the typing would leave changed
// (ruling 1292: 46204340204's TextEdit rows ran slower after it): it is replaced by a pristine copy, a new document in
// the same TextEdit process, so the pid every bind, tap and guard names stays the run's, and its window is a new one, which the
// lane's engine is bound to again (`ctx.rebind`, ./run.mjs bindScene: TextEdit in front, then the run's bind cell),
// recorded on the step (`rebound`). A bind that fails stops the run, as the run's own binds do. Keys never sent typed
// nothing there, so the document is left as it is: no swap. A swap once begun fails closed: a put-back that does not
// hold on its second try, that names no replacement window, or whose replacement is not confirmed (`confirmed`, read once
// TextEdit is in front for the bind: that window TextEdit's key and main window, TextEdit the front and key app; its
// frame the device confirmed in the put-back's own answer) stops the run before the bind (FixtureChanged).
async function typeInto(ctx, venue, seen) {
  const front = activate(ctx, venue);
  if (notActivated(ctx, venue) || !front?.ok) return {sent: false, ok: false, errorName: null, unsent: `${venue} did not come to the front`};
  // TextEdit's document: the caret at its start, its length and digest kept on the device for the reopen's check.
  const textedit = venue === 'textedit';
  let placed = false;
  const caret = !textedit ? null : () => {
    const kept = neutral(ctx, ['field-caret', '--scene', venue], 'placed');
    placed = kept.placed === true;
    return placed ? {caret: kept} : {unsent: 'the caret was not put at the document\'s start', caret: kept};
  };
  Object.assign(seen, await warmUpAct(ctx, venue, {act: warmUpTypeCell(venue), keys: ['typeText'], keysAs: 'typing', pasting: true, between: caret}));
  // Nothing typed and nothing to take back when the caret was not placed or the keys were never sent.
  if (textedit && (!placed || !seen.sent)) return seen;
  const putBack = () => neutral(ctx, textedit ? ['field-reopen', '--scene', venue] : ['field-empty', '--scene', venue], textedit ? 'restored' : 'emptied');
  const done = answer => answer[textedit ? 'restored' : 'emptied'] === true;
  seen.neutral = putBack();
  if (!done(seen.neutral) && seen.sent) {
    // Once more: a first try that failed before its close left the edited window the scene's, and one that failed after
    // it left the copy the scene's; either way the second swaps in a copy of its own and confirms it by its digest.
    seen.secondTry = putBack();
    if (!done(seen.secondTry)) throw new FixtureChanged(venue, seen.secondTry.why ?? 'other');
  }
  // The scene's window is the reopened document's: confirmed, then the engine bound to it again.
  if (textedit) {
    const number = (seen.secondTry ?? seen.neutral).window?.number;
    if (!Number.isSafeInteger(number)) throw new FixtureChanged(venue, 'window-unconfirmed');
    ctx.records.textedit = {...ctx.records.textedit, window: {...ctx.records.textedit.window, number}};
    const confirm = () => {
      seen.confirmed = replacementSeen(read(ctx, null, {frontKey: true, keyWindow: venue}), venue, number);
      if (!seen.confirmed.ok) throw new FixtureChanged(venue, 'window-unconfirmed');
    };
    seen.rebound = await ctx.rebind(venue, {confirm});
  }
  return seen;
}
// The reopened document's window as a read with the scene's key window saw it (../hosted-sittings/key-window.mjs
// ownKeyWindow): `ok` when the app is the front and key application, and the recorded window, the replacement, is on
// screen, in front, and the app's own focused and main window. -> {ok, window, front, key, own: {number, ok, frontmost,
// focusedWindow, mainWindow}}.
function replacementSeen(r, venue, number) {
  const app = SCENES[venue].bundleId, {front, key} = keyReading(r), k = r?.ownKey ?? {};
  const own = {number: k.number ?? null, ok: k.ok === true, frontmost: k.frontmost ?? null, focusedWindow: k.focusedWindow ?? null, mainWindow: k.mainWindow ?? null};
  const ok = front === app && key === app && own.number === number && own.ok && own.frontmost === true && own.focusedWindow === 'run' && own.mainWindow === 'run';
  return {ok, window: number, front, key, own};
}
