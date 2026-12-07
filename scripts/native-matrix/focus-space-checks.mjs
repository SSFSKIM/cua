// The verdicts of #663 and #664's hosted cells (ci-kit gates `focus-anchor` and `space-minimized`; the device side is
// ./focus-space-device.mjs, the stages ./focus-anchor-hosted.mjs and ./space-minimized-hosted.mjs). Pure functions over
// what the device side kept: the engine's answers (./focus-space-device.mjs answerOf), the Electron fixture's key log
// (./fixtures/electron/keylog.js: every key down in event order with the element it landed in and its event time, the
// page's own focus moves, its palette, its tabs, the app's activations) and the harness's window readings
// (./window-tool.swift). A row is PASS, FAIL or NO VERDICT; a row without a valid sample is NO VERDICT, never PASS, and a
// gate is PASS only when every row is.

// The #663 cells' plan. betweenMs: the pause before each attempt, past the engine's 1 s settle window after its own last
// input to the app (FocusAnchor.swift focusSettleWindowMs), so an attempt's settle is its own. anchorSampleMs: the
// anchor's sampling step (focusAnchorSampleMs). jitterMs: what the key log's event times and the engine's unix-ms stamps
// may differ by on one machine (whole-ms stamps, two processes' clocks read apart). activationSlackMs: how long after
// the engine's last post the fixture's own did-become-active may be logged and still be the activation it answered
// (the engine reads the front from the window server, which can see it before the app's notification runs).
export const FOCUS_ANCHOR_PLAN = Object.freeze({
  paletteAttempts: 8, autofocusAttempts: 2, autofocusWaitMs: 1_600, moveAttempts: 3, moveAfter: 5, activationAttempts: 3, activateAfterMs: 120,
  betweenMs: 1_200, settleMs: 500, longText: 2_000, moveText: 600, anchorSampleMs: 5, jitterMs: 10, activationSlackMs: 250,
  minValid: Object.freeze({palette: 3, autofocus: 1, move: 1, activation: 1}), probeLeadMs: 2_500, probeText: 'ownertypingintextedit',
  twoConnectionText: Object.freeze({a: 'connection a text', b: 'connection b text'}), emojiText: 'hello \u{1F44B}',
});
const WORDS = 'the quick brown fox jumps over the lazy dog ';
// A text of `length` characters, lower-case letters and spaces only (no Shift, no key the layout lacks).
export const plainText = length => WORDS.repeat(Math.ceil(length / WORDS.length)).slice(0, length);
export const paletteText = i => `palette ${'abcdefghijklmnopqrstuvwxyz'[i % 26]} check`;

const finite = Number.isFinite;
const median = values => { const a = values.filter(finite).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
const round = v => (finite(v) ? Math.round(v * 10) / 10 : null);
// The key log's typed keys: a key down of one character with no ⌘, Control or Option (a chord's own key is not text).
export const typedKeys = lines => lines.filter(l => l?.kind === 'key' && typeof l.key === 'string' && [...l.key].length === 1 && !l.meta && !l.ctrl && !l.alt);
const charsIn = (keys, target) => keys.filter(k => k.target === target).map(k => k.key).join('');
const targetsOf = keys => keys.reduce((counts, k) => ({...counts, [k.target ?? 'none']: (counts[k.target ?? 'none'] ?? 0) + 1}), {});
const said = answer => (answer?.ok ? 'success' : `${answer?.errorName ?? 'error'}${answer?.meta?.focusChanged?.stage ? ` (${answer.meta.focusChanged.stage})` : ''}`);
// The client's message carries the server's prefix ("Computer Use server error -10016: The user changed '<app>'. …").
const userChanged = answer => !answer?.ok && answer?.errorName === 'userIntervened' && /(^|: )The user changed /.test(answer?.message ?? '');
const focusCall = (lines, why) => lines.find(l => l?.kind === 'focus-call' && l.why === why) ?? null;
const keysAfter = (keys, at, jitterMs) => (finite(at) ? keys.filter(k => k.at > at + jitterMs) : []);

// A row's result from its judged samples: PASS when at least `min` were valid and every valid one held, FAIL when a
// valid one did not, else NO VERDICT with why.
export function rowOf(samples, min, what) {
  const valid = samples.filter(s => s.valid);
  const failed = valid.filter(s => !s.held);
  const result = failed.length ? 'FAIL' : valid.length >= min ? 'PASS' : 'NO VERDICT';
  return {result, valid: valid.length, of: samples.length, failed: failed.length,
    ...(result === 'NO VERDICT' ? {why: `${valid.length} of ${samples.length} ${what} gave a valid sample (${min} needed)`} : {})};
}

// ---- #663 ----------------------------------------------------------------------------------------------------------

// The palette race: ⌘K by press_key, at once type_text of `text`; the page opens its palette on the ⌘K and focuses its
// input 30-80 ms later. Valid when the ⌘K reached the page and the type_text request arrived before the palette took
// focus (a race there was); held when type_text answered success and every typed key landed in the palette, in order.
export function paletteAttempt({text, press, type, lines}) {
  const open = lines.find(l => l?.kind === 'palette-open') ?? null, focus = focusCall(lines, 'palette'), keys = typedKeys(lines);
  const receivedAt = type?.meta?.receivedAt;
  const raced = focus && finite(receivedAt) ? receivedAt < focus.at : false;
  const valid = Boolean(press?.ok && open && focus && raced);
  const held = Boolean(type?.ok && charsIn(keys, 'palette') === text && keys.every(k => k.target === 'palette'));
  return {valid, held, ...(!valid ? {invalid: !press?.ok ? `the ⌘K press answered ${said(press)}` : !open ? 'the page saw no ⌘K' : !focus ? 'the palette never took focus' : 'the type_text request arrived after the palette took focus'} : {}),
    pressRoute: press?.meta?.inputRoute ?? null, type: said(type), delayMs: open?.delayMs ?? null,
    requestBeforeFocusMs: focus && finite(receivedAt) ? round(focus.at - receivedAt) : null,
    firstKeyAfterFocusMs: focus && finite(type?.meta?.startedAt) ? round(type.meta.startedAt - focus.at) : null,
    focusSettle: type?.meta?.focusSettle ?? null, keys: targetsOf(keys)};
}

// The autofocus finished before typing (a control): ⌘K, a wait past the settle window, type_text. Valid when the palette
// had taken focus before the request; held when every key landed there and no settle ran.
export function autofocusAttempt({text, press, type, lines}) {
  const focus = focusCall(lines, 'palette'), keys = typedKeys(lines), receivedAt = type?.meta?.receivedAt;
  const valid = Boolean(press?.ok && focus && finite(receivedAt) && focus.at < receivedAt);
  const held = Boolean(type?.ok && charsIn(keys, 'palette') === text && keys.every(k => k.target === 'palette') && !type?.meta?.focusSettle);
  return {valid, held, ...(!valid ? {invalid: !press?.ok ? `the ⌘K press answered ${said(press)}` : !focus ? 'the palette never took focus' : 'the palette took focus after the request'} : {}),
    pressRoute: press?.meta?.inputRoute ?? null, type: said(type), focusSettle: type?.meta?.focusSettle ?? null, keys: targetsOf(keys)};
}

// A route-3 ⌘ chord does not make the next type_text userChanged (a control): over the palette and autofocus
// attempts, every ⌘K that went by route 3 and the type_text after it.
export function routeThreeRow(attempts) {
  const routed = attempts.filter(a => a.press?.ok && a.press?.meta?.inputRoute === 3);
  const changed = routed.filter(a => userChanged(a.type));
  return {result: changed.length ? 'FAIL' : routed.length ? 'PASS' : 'NO VERDICT', routeThreePresses: routed.length, of: attempts.length, userChangedAfter: changed.length,
    routes: attempts.map(a => a.press?.meta?.inputRoute ?? null), ...(routed.length ? {} : {why: 'no ⌘K press went by route 3'})};
}

// Focus moved mid-sequence: a long type_text into Keys A, whose page moves focus to Keys B after `moveAfter`
// characters. The bound: once the move has landed where the engine reads it (the harness's poll of the app's focused
// element first naming Keys B's role, AXTextField, `axLandAt`), no key is posted later than one interval after it,
// interval = the anchor's sampling step + the sequence's median gap between keys + jitterMs. Keys posted before that
// and handled after the move are the residual the engine names (keys the app has queued land where focus is then).
// Valid when the page moved focus before the engine's last post (endedAt) and the poll saw the landing; held when the
// answer is userIntervened with focusChanged.stage "sequence" and no key in Keys B is past the bound.
export function moveAttempt({type, lines, watch, plan = FOCUS_ANCHOR_PLAN}) {
  const move = focusCall(lines, 'move'), keys = typedKeys(lines), endedAt = type?.meta?.endedAt;
  const inB = keys.filter(k => k.target === 'keysB');
  const land = move ? (watch ?? []).find(w => w.role === 'AXTextField' && w.at >= move.at - plan.jitterMs) ?? null : null;
  const gapMs = median(keys.slice(1).map((k, i) => k.at - keys[i].at));
  const intervalMs = plan.anchorSampleMs + (gapMs ?? 0) + plan.jitterMs;
  const bound = land ? land.at + intervalMs : null;
  const late = bound === null ? [] : inB.filter(k => k.at > bound);
  const stopped = !type?.ok && type?.errorName === 'userIntervened' && type?.meta?.focusChanged?.stage === 'sequence';
  const valid = Boolean(move && finite(endedAt) && move.at < endedAt && land);
  const held = stopped && late.length === 0;
  return {valid, held, ...(!valid ? {invalid: !move ? 'the page never moved focus' : !finite(endedAt) ? 'the engine posted nothing' : move.at >= endedAt ? 'the move came after the engine\'s last post' : 'the poll never read Keys B focused'} : {}),
    type: said(type), focusChanged: type?.meta?.focusChanged ?? null, entered: type?.meta?.entered ?? null, keysLogged: keys.length,
    keysInA: keys.filter(k => k.target === 'keysA').length, keysInB: inB.length, otherKeys: keys.filter(k => !['keysA', 'keysB'].includes(k.target)).length,
    axLagMs: land && move ? round(land.at - move.at) : null, gapMs: round(gapMs), intervalMs: round(intervalMs),
    stopLagMs: move && finite(endedAt) ? round(endedAt - move.at) : null,
    lastKeyInBAfterLandMs: land && inB.length ? round(Math.max(...inB.map(k => k.at)) - land.at) : null, keysPastBound: late.length,
    keysAfterEndedAt: keysAfter(keys, endedAt, plan.jitterMs).length};
}

// The steady field (a control): the same long type_text into Keys A with no move: success, every key there in order.
export function steadyRow({text, type, lines}) {
  const keys = typedKeys(lines);
  const held = Boolean(type?.ok && charsIn(keys, 'keysA') === text && keys.every(k => k.target === 'keysA'));
  return {result: held ? 'PASS' : 'FAIL', type: said(type), keysLogged: keys.length, keys: targetsOf(keys), focusSettle: type?.meta?.focusSettle ?? null,
    durationMs: finite(type?.meta?.endedAt) && finite(type?.meta?.startedAt) ? type.meta.endedAt - type.meta.startedAt : null};
}

// The submit anchor: type_text into Keys A, the page moves focus to Keys B, press_key Return. Valid when the type_text
// succeeded and the page's focus is in Keys B before the press; held when the press is refused userIntervened with
// focusChanged.stage "submit", nothing posted (no startedAt) and no key logged after it was sent. The control: the same
// with focus left in Keys A, the Return posted there.
export function submitRow({type, moved, press, after}) {
  const valid = Boolean(type?.ok && moved?.state?.active === 'keysB');
  const keys = after.filter(l => l?.kind === 'key');
  const held = !press?.ok && press?.errorName === 'userIntervened' && press?.meta?.focusChanged?.stage === 'submit' && press?.meta?.startedAt == null && keys.length === 0;
  return {result: !valid ? 'NO VERDICT' : held ? 'PASS' : 'FAIL', ...(!valid ? {why: !type?.ok ? `the type_text answered ${said(type)}` : 'the page\'s focus was not in Keys B before the press'} : {}),
    type: said(type), press: said(press), keysAfterPress: keys.length, keysAfterPressIn: targetsOf(keys)};
}
export function submitControlRow({type, press, after}) {
  const returns = after.filter(l => l?.kind === 'key' && l.key === 'Enter');
  const held = Boolean(type?.ok && press?.ok && returns.length === 1 && returns[0].target === 'keysA');
  return {result: held ? 'PASS' : 'FAIL', type: said(type), press: said(press), returnsIn: targetsOf(returns)};
}

// Two connections on one engine: A's type_text into Keys A, B's observation and type_text into Keys B, then the page's
// focus back in Keys A (`back`) or left in Keys B (the control), and A's Return. Valid when A's and B's texts each landed
// whole in their own field and the page's focus was where the row puts it before the Return; held, with focus back,
// when the Return succeeded and its one Enter landed in Keys A (B's observation and typing did not clear or replace A's
// anchor); for the control, when it was refused userIntervened with focusChanged.stage "submit", nothing posted and
// no key logged after it.
export function twoConnectionRow({typeA, typeB, focusBeforeReturn, press, after, lines}, {back, plan = FOCUS_ANCHOR_PLAN}) {
  const keys = typedKeys(lines), want = back ? 'keysA' : 'keysB';
  const valid = Boolean(typeA?.ok && typeB?.ok && charsIn(keys, 'keysA') === plan.twoConnectionText.a && charsIn(keys, 'keysB') === plan.twoConnectionText.b
    && focusBeforeReturn?.state?.active === want);
  const all = after.filter(l => l?.kind === 'key'), returns = all.filter(l => l.key === 'Enter');
  const held = back ? Boolean(press?.ok && returns.length === 1 && returns[0].target === 'keysA')
    : !press?.ok && press?.errorName === 'userIntervened' && press?.meta?.focusChanged?.stage === 'submit' && press?.meta?.startedAt == null && all.length === 0;
  return {result: !valid ? 'NO VERDICT' : held ? 'PASS' : 'FAIL',
    ...(!valid ? {why: !typeA?.ok ? `A's type_text answered ${said(typeA)}` : !typeB?.ok ? `B's type_text answered ${said(typeB)}` : focusBeforeReturn?.state?.active !== want ? `the page's focus was in ${focusBeforeReturn?.state?.active ?? 'nothing'}, not ${want}` : 'a text did not land whole in its own field'} : {}),
    typeA: said(typeA), typeB: said(typeB), press: said(press), keys: targetsOf(keys), returnsIn: targetsOf(returns), keysAfterPress: all.length};
}

// An emoji text into the background fixture, then Return. Valid when type_text succeeded by the paste route (meta
// inputRoute "paste") and Keys A holds the text; held when the Return succeeded and its one Enter landed in Keys A.
export function emojiReturnRow({text, type, typed, press, after, final}) {
  const route = type?.meta?.inputRoute ?? null;
  const valid = Boolean(type?.ok && route === 'paste' && typed?.state?.values?.keysA === text);
  const all = after.filter(l => l?.kind === 'key'), returns = all.filter(l => l.key === 'Enter');
  const held = Boolean(press?.ok && returns.length === 1 && returns[0].target === 'keysA');
  return {result: !valid ? 'NO VERDICT' : held ? 'PASS' : 'FAIL',
    ...(!valid ? {why: !type?.ok ? `the type_text answered ${said(type)}` : route !== 'paste' ? `the type_text took route ${JSON.stringify(route)}, not the paste route` : 'Keys A does not hold the text'} : {}),
    type: said(type), route, press: said(press), pressMessage: press?.ok ? null : String(press?.message ?? '').slice(0, 200), returnsIn: targetsOf(returns),
    keysAAfter: final?.state?.values?.keysA === `${text}\n` ? 'text + newline' : final?.state?.values?.keysA === text ? 'text only' : 'other'};
}

// The fixture activated mid-type_text: a long type_text into the background fixture, the harness activating it once
// the keys are going. Valid when the fixture's did-become-active falls inside the request's interval (after its first
// post, at most activationSlackMs past its last); held when the answer is userIntervened "The user changed …" in flight
// and no key was posted past its last post. A success with the activation inside its interval is a FAIL. Reported, not
// judged: how many keys went after the fixture's own did-become-active (the engine reads the front from the window
// server, and each read is a sample).
export function activationAttempt({type, lines, activatedAt, plan = FOCUS_ANCHOR_PLAN}) {
  const active = lines.find(l => l?.kind === 'app-active') ?? null, {startedAt, endedAt} = type?.meta ?? {};
  const changed = userChanged(type) && type?.meta?.interruption?.phase === 'inFlight';
  const keys = typedKeys(lines);
  const late = keysAfter(keys, endedAt, plan.jitterMs);
  const valid = Boolean(active && finite(startedAt) && finite(endedAt) && active.at >= startedAt && active.at <= endedAt + (changed ? plan.activationSlackMs : 0));
  const held = changed && late.length === 0;
  return {valid, held, ...(!valid ? {invalid: !active ? 'the fixture never became active' : !finite(startedAt) ? 'the engine posted nothing' : active.at < startedAt ? 'the activation came before the first post' : 'the activation came after the last post'} : {}),
    type: said(type), message: type?.ok ? null : String(type?.message ?? '').slice(0, 160), phase: type?.meta?.interruption?.phase ?? null,
    activeAfterStartMs: active && finite(startedAt) ? round(active.at - startedAt) : null, activeBeforeEndMs: active && finite(endedAt) ? round(endedAt - active.at) : null,
    harnessCallToActiveMs: active && finite(activatedAt) ? round(active.at - activatedAt) : null, entered: type?.meta?.entered ?? null, keysLogged: keys.length, keysAfterEndedAt: late.length,
    keysAfterActive: active ? keys.filter(k => k.at > active.at).length : null};
}

// The owner typing in another app (a control): a keystroke probe types into the person's TextEdit at the HID tap while a
// long type_text goes to the background fixture. Valid when the probe typed and its first key went inside the
// request's interval; held when the type_text succeeded with every key in Keys A, in order.
export function ownerRow({text, type, probe, lines}) {
  const keys = typedKeys(lines), postedAt = probe?.postedAt ?? probe?.sentAt, {startedAt, endedAt} = type?.meta ?? {};
  const valid = Boolean(probe?.exitStatus === 0 && finite(postedAt) && finite(startedAt) && finite(endedAt) && postedAt >= startedAt && postedAt <= endedAt);
  const held = Boolean(type?.ok && charsIn(keys, 'keysA') === text && keys.every(k => k.target === 'keysA'));
  return {result: !valid ? 'NO VERDICT' : held ? 'PASS' : 'FAIL',
    ...(!valid ? {why: probe?.exitStatus !== 0 ? `the probe did not type (${probe?.outcome ?? probe?.exitStatus})` : 'the probe\'s key did not go inside the type_text\'s interval'} : {}),
    type: said(type), probe: probe?.outcome ?? null, probeAfterStartMs: finite(postedAt) && finite(startedAt) ? postedAt - startedAt : null,
    probeBeforeEndMs: finite(postedAt) && finite(endedAt) ? endedAt - postedAt : null, keys: targetsOf(keys), textEditGrew: probe?.textEditGrew ?? null};
}

// The #663 gate's verdict from focusAnchorCheck's steps.
export function focusAnchorVerdict(steps, plan = FOCUS_ANCHOR_PLAN) {
  const rows = {}, detail = {};
  const judge = (name, fn) => { try { return fn(); } catch (error) { return {result: 'NO VERDICT', why: `not judged: ${String(error.message).slice(0, 200)}`}; } };
  const stopped = name => (steps[name]?.problem ? {result: 'NO VERDICT', why: steps[name].problem} : null);
  detail.palette = (steps.palette?.attempts ?? []).map(a => paletteAttempt(a));
  rows.palette = stopped('palette') && !detail.palette.length ? stopped('palette') : rowOf(detail.palette, plan.minValid.palette, 'attempts');
  detail.autofocus = (steps.autofocus?.attempts ?? []).map(a => autofocusAttempt(a));
  rows.autofocusControl = stopped('autofocus') && !detail.autofocus.length ? stopped('autofocus') : rowOf(detail.autofocus, plan.minValid.autofocus, 'attempts');
  rows.routeThreeControl = routeThreeRow([...(steps.palette?.attempts ?? []), ...(steps.autofocus?.attempts ?? [])]);
  detail.move = (steps.move?.attempts ?? []).map(a => moveAttempt({...a, plan}));
  rows.move = stopped('move') && !detail.move.length ? stopped('move') : rowOf(detail.move, plan.minValid.move, 'attempts');
  rows.steadyControl = stopped('steady') ?? judge('steady', () => steadyRow(steps.steady));
  rows.submit = stopped('submit') ?? judge('submit', () => submitRow(steps.submit));
  rows.submitControl = stopped('submitControl') ?? judge('submitControl', () => submitControlRow(steps.submitControl));
  rows.twoConnection = stopped('twoConnection') ?? judge('twoConnection', () => twoConnectionRow(steps.twoConnection, {back: true, plan}));
  rows.twoConnectionControl = stopped('twoConnectionControl') ?? judge('twoConnectionControl', () => twoConnectionRow(steps.twoConnectionControl, {back: false, plan}));
  rows.emojiReturn = stopped('emojiReturn') ?? judge('emojiReturn', () => emojiReturnRow(steps.emojiReturn));
  detail.activation = (steps.activation?.attempts ?? []).map(a => activationAttempt({...a, plan}));
  rows.activation = stopped('activation') && !detail.activation.length ? stopped('activation') : rowOf(detail.activation, plan.minValid.activation, 'attempts');
  rows.ownerControl = stopped('owner') ?? judge('owner', () => ownerRow(steps.owner));
  return {result: gateResult(rows), rows, detail};
}

export function gateResult(rows) {
  const results = Object.values(rows).map(r => r.result);
  return results.includes('FAIL') ? 'FAIL' : results.every(r => r === 'PASS') ? 'PASS' : 'NO VERDICT';
}

// ---- #664 ----------------------------------------------------------------------------------------------------------

// A tab click's row: `expect` the answer's error name (or 'success'), `selected` the tab the page should hold after
// (read from the page's state), `valid` the preconditions held (a minimized or another-Space window proven before and
// after the click), with why when they did not.
export function tabRow({answer, expect, before, after, selected, valid = true, why = null, extra = {}}) {
  const answered = answer?.ok ? 'success' : answer?.errorName ?? 'error';
  const held = answered === expect && after?.selectedTab === selected;
  return {result: !valid ? 'NO VERDICT' : held ? 'PASS' : 'FAIL', ...(!valid ? {why} : {}), answer: answered, expected: expect,
    selectedBefore: before?.selectedTab ?? null, selectedAfter: after?.selectedTab ?? null, expectedSelected: selected,
    ...(answer?.ok ? {} : {message: String(answer?.message ?? '').slice(0, 200)}), elementClick: answer?.meta?.elementClick ?? null, route: answer?.meta?.inputRoute ?? null, ...extra};
}

// The window readings that prove a minimized window or one on another Space, from ./window-tool.swift info.
export const minimizedIn = info => info?.windows?.length > 0 && info.windows.some(w => w.minimized === true);
export const currentSpace = info => info?.displays?.[0]?.current ?? info?.activeSpace ?? null;
export const spaceIdsOf = info => (info?.displays ?? []).flatMap(d => (d.spaces ?? []).map(s => s.id)).filter(Number.isInteger);
// Away: the pinned window's Spaces known and not the current one, and the window out of the on-screen list.
export function awayProof(info) {
  const here = currentSpace(info), spaces = info?.pinned?.spaces ?? [];
  return Boolean(Number.isInteger(here) && spaces.length > 0 && !spaces.includes(here) && info?.pinned?.inOnscreenList === false);
}
export function hereProof(info) {
  const here = currentSpace(info), spaces = info?.pinned?.spaces ?? [];
  return Boolean(Number.isInteger(here) && spaces.includes(here) && info?.pinned?.inOnscreenList === true);
}

// The #664 gate's verdict from spaceMinimizedCheck's steps.
export function spaceMinimizedVerdict(steps) {
  const rows = {};
  const missing = (name, why) => ({result: 'NO VERDICT', why: why ?? `the ${name} step did not run`});
  const tabs = steps.tabs ?? {};
  const row = (name, step, expect, selected, opts = {}) => (step?.answer ? tabRow({answer: step.answer, expect, before: step.before, after: step.after, selected, ...opts}) : missing(name, tabs.problem ?? step?.problem));
  rows.selectedTab = row('selected-tab', tabs.selected, 'success', 'tabOne');
  rows.deadTab = row('dead-tab', tabs.dead, 'clickUnconfirmed', 'tabOne');
  rows.unselectedTab = row('unselected-tab', tabs.unselected, 'success', 'tabTwo');
  rows.unselectedTabBack = row('unselected-tab back', tabs.back, 'success', 'tabOne');
  const m = steps.minimized ?? {};
  rows.minimizedElectron = m.electron?.answer
    ? tabRow({answer: m.electron.answer, expect: 'windowMinimized', before: m.electron.before, after: m.electron.after, selected: 'tabOne',
      valid: minimizedIn(m.electron.infoBefore) && minimizedIn(m.electron.infoAfter) && m.electron.restored === true,
      why: !m.electron.restored ? 'the window was not restored to read the page after' : 'the window was not read minimized before and after the click',
      extra: {minimizedBefore: minimizedIn(m.electron.infoBefore), minimizedAfter: minimizedIn(m.electron.infoAfter)}})
    : missing('minimized Electron', m.problem ?? m.electron?.problem);
  const k = m.appKit;
  rows.minimizedAppKit = k?.answer ? (() => {
    const valid = minimizedIn(k.infoBefore) && minimizedIn(k.infoAfter) && k.stateBefore === '0';
    const held = k.answer.ok && k.stateAfter === '1';
    return {result: !valid ? 'NO VERDICT' : held ? 'PASS' : 'FAIL', ...(!valid ? {why: k.stateBefore !== '0' ? 'the checkbox was not off before' : 'the window was not read minimized before and after the click'} : {}),
      answer: k.answer.ok ? 'success' : k.answer.errorName ?? 'error', expected: 'success', stateBefore: k.stateBefore, stateAfter: k.stateAfter,
      ...(k.answer.ok ? {} : {message: String(k.answer.message ?? '').slice(0, 200)}), route: k.answer.meta?.inputRoute ?? null};
  })() : missing('minimized AppKit', m.problem ?? k?.problem);
  const s = steps.space ?? {};
  const away = awayProof(s.infoBeforeClick) && awayProof(s.infoAfterTyping);
  const awayWhy = s.problem ?? 'the window was not proven on another Space before the click and after the type_text';
  rows.anotherSpaceClick = s.click?.answer
    ? tabRow({answer: s.click.answer, expect: 'windowOnAnotherSpace', before: s.click.before, after: s.returned, selected: 'tabOne', valid: away && Boolean(s.returned),
      why: !s.returned ? 'the page could not be read back on this Space' : awayWhy, extra: {spaceRoute: s.route ?? null}})
    : missing('another-Space click', s.problem);
  rows.anotherSpaceTyping = s.typing?.answer ? (() => {
    const keys = (s.typing.lines ?? []).filter(l => l?.kind === 'key');
    const answered = s.typing.answer.ok ? 'success' : s.typing.answer.errorName ?? 'error';
    const held = answered === 'windowOnAnotherSpace' && keys.length === 0 && s.typing.answer.meta?.startedAt == null;
    return {result: !away ? 'NO VERDICT' : held ? 'PASS' : 'FAIL', ...(!away ? {why: awayWhy} : {}), answer: answered, expected: 'windowOnAnotherSpace', keysLogged: keys.length};
  })() : missing('another-Space type_text', s.problem);
  rows.onScreenControl = s.control?.answer
    ? tabRow({answer: s.control.answer, expect: 'success', before: s.control.before, after: s.control.after, selected: 'tabTwo', valid: hereProof(s.control.info), why: 'the window was not proven back on this Space'})
    : missing('on-screen control', s.problem ?? s.control?.problem);
  return {result: gateResult(rows), rows};
}
