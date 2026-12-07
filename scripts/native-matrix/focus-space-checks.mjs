// The verdicts of #663 and #664's hosted cells (ci-kit gates `focus-anchor` and `space-minimized`; the device side is
// ./focus-space-device.mjs, the stages ./focus-anchor-hosted.mjs and ./space-minimized-hosted.mjs). Pure functions over
// what the device side kept: the engine's answers (./focus-space-device.mjs answerOf), the Electron fixture's key log
// (./fixtures/electron/keylog.js: every key down in event order with the element it landed in and its event time, the
// page's own focus moves, its palette, its tabs) and the harness's window readings
// (./window-tool.swift). A row is PASS, FAIL or NO VERDICT; a row without a valid sample is NO VERDICT, never PASS, and a
// gate is PASS only when every row is.

// The #663 cells' plan. betweenMs: the pause before each attempt, past the engine's 1 s window after a focus-moving
// press in which type_text settles focus (FocusSettle.swift), so an attempt's settle is its own ⌘K's.
// The click cells (#663's D1, the click-armed settle) follow: a click, at once type_text; their attempts alternate an
// element click and a coordinate click where the target allows both. The Reply's delay is timed from the page's click
// handler, which a route-3 click answers some 15-165 ms after (run 47881197443), so a 120 ms delay alone had mostly
// finished before the type_text arrived: pairs of attempts alternate 120 and 200 ms.
export const FOCUS_ANCHOR_PLAN = Object.freeze({
  paletteAttempts: 8, autofocusAttempts: 2, autofocusWaitMs: 1_600, betweenMs: 1_200, settleMs: 500,
  replyAttempts: 8, replyDelaysMs: Object.freeze([120, 200]), fieldAttempts: 4, editorAttempts: 3, boldAttempts: 3, fieldTimingAttempts: 12,
  minValid: Object.freeze({palette: 3, autofocus: 1, reply: 3, field: 2, editor: 2}),
});
const WORDS = 'the quick brown fox jumps over the lazy dog ';
// A text of `length` characters, lower-case letters and spaces only (no Shift, no key the layout lacks).
export const plainText = length => WORDS.repeat(Math.ceil(length / WORDS.length)).slice(0, length);
export const paletteText = i => `palette ${'abcdefghijklmnopqrstuvwxyz'[i % 26]} check`;

const finite = Number.isFinite;
const round = v => (finite(v) ? Math.round(v * 10) / 10 : null);
// The key log's typed keys: a key down of one character with no ⌘, Control or Option (a chord's own key is not text).
export const typedKeys = lines => lines.filter(l => l?.kind === 'key' && typeof l.key === 'string' && [...l.key].length === 1 && !l.meta && !l.ctrl && !l.alt);
const charsIn = (keys, target) => keys.filter(k => k.target === target).map(k => k.key).join('');
const targetsOf = keys => keys.reduce((counts, k) => ({...counts, [k.target ?? 'none']: (counts[k.target ?? 'none'] ?? 0) + 1}), {});
const said = answer => (answer?.ok ? 'success' : answer?.errorName ?? 'error');
const focusCall = (lines, why) => lines.find(l => l?.kind === 'focus-call' && l.why === why) ?? null;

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

// A route-3 ⌘ chord does not stop the next type_text (a control): over the palette and autofocus attempts, every ⌘K
// that went by route 3 and whether the type_text after it answered userIntervened (route 3's activation read as the
// person's).
export function routeThreeRow(attempts) {
  const routed = attempts.filter(a => a.press?.ok && a.press?.meta?.inputRoute === 3);
  const stopped = routed.filter(a => !a.type?.ok && a.type?.errorName === 'userIntervened');
  return {result: stopped.length ? 'FAIL' : routed.length ? 'PASS' : 'NO VERDICT', routeThreePresses: routed.length, of: attempts.length, userIntervenedAfter: stopped.length,
    routes: attempts.map(a => a.press?.meta?.inputRoute ?? null), ...(routed.length ? {} : {why: 'no ⌘K press went by route 3'})};
}

// ---- #663 D1: the click-armed settle -------------------------------------------------------------------------------

// A point of the observation's screenshot (its pixels) inside a node's screen frame (points), `fx` and `fy` the fractions
// across and down: the screenshot is the observed window's image, sized from the window's frame. -> {x, y} or null.
export function shotPoint(shot, frame, fx = 0.5, fy = 0.5) {
  const image = shot?.screenshot, win = shot?.window?.frame, f = frame;
  if (!f || !win || !image || ![f.x, f.y, f.width, f.height, win.x, win.y, win.width, win.height, image.width, image.height].every(finite)) return null;
  if (!(f.width > 0 && f.height > 0 && win.width > 0 && win.height > 0)) return null;
  const x = Math.floor((f.x + f.width * fx - win.x) * image.width / win.width), y = Math.floor((f.y + f.height * fy - win.y) * image.height / win.height);
  return x >= 0 && y >= 0 && x < image.width && y < image.height ? {x, y} : null;
}
const inside = (f, outer) => f && outer && f.x >= outer.x && f.y >= outer.y && f.x + f.width <= outer.x + outer.width + 1 && f.y + f.height <= outer.y + outer.height + 1;
// The point on the rich editor's text: the middle of a static text the observation lists inside the editor's frame, else
// a point a tenth of the way across its middle line (the line starts at its left edge). -> {x, y} or null.
export function editorTextPoint(shot, editor) {
  const nodes = Array.isArray(shot?.nodes) ? shot.nodes : [];
  const text = nodes.find(n => n?.role === 'AXStaticText' && n.frame?.width > 0 && inside(n.frame, editor?.frame));
  return text ? shotPoint(shot, text.frame, 0.3) : shotPoint(shot, editor?.frame, 0.1);
}

// A click's and its type_text's times on the engine's clock: from the click's arrival to the type_text's last event
// (click plus keys) and to its first key in the page's log.
export function clickTiming(click, type, keys) {
  const from = click?.meta?.receivedAt;
  return {clickPlusKeysMs: finite(from) && finite(type?.meta?.endedAt) ? round(type.meta.endedAt - from) : null,
    firstKeyMs: finite(from) && finite(keys[0]?.at) ? round(keys[0].at - from) : null, settleMs: type?.meta?.focusSettle?.ms ?? null};
}

// How late after the click's arm a Reply's focus is still inside D1's bound: the settle's floor runs 150 ms from the arm,
// recorded as the click answers, and the move must reach accessibility before its last read (30 ms of margin). The arm's
// time is taken as the harness's receipt of the click's answer (`clickAnsweredAt`), a few ms after it. A later move is
// the bound's documented residual (it goes on as main does), not judged.
export const REPLY_BOUND_MS = 120;

// The late move: a click on Open reply, which takes focus and focuses the Reply input it shows 120 ms (or 200 ms) later,
// then at once type_text. Valid when the click answered, the page opened the reply, the type_text request arrived before
// the Reply took focus (a race there was: on main the leading keys land in the button), and the focus came within
// REPLY_BOUND_MS of the click's arm; held when type_text answered success and every typed key landed in the Reply, in
// order.
export function replyAttempt({text, by, delayMs = null, click, clickAnsweredAt = null, type, lines}) {
  const open = lines.find(l => l?.kind === 'reply-open') ?? null, focus = focusCall(lines, 'reply'), keys = typedKeys(lines);
  const receivedAt = type?.meta?.receivedAt;
  const raced = focus && finite(receivedAt) ? receivedAt < focus.at : false;
  const inBound = raced && finite(clickAnsweredAt) && focus.at - clickAnsweredAt <= REPLY_BOUND_MS;
  const valid = Boolean(click?.ok && open && focus && raced && inBound);
  const held = Boolean(type?.ok && charsIn(keys, 'reply') === text && keys.every(k => k.target === 'reply'));
  return {valid, held, ...(!valid ? {invalid: !click?.ok ? `the click answered ${said(click)}` : !open ? 'the page saw no click on Open reply' : !focus ? 'the Reply never took focus'
    : !raced ? 'the type_text request arrived after the Reply took focus' : !finite(clickAnsweredAt) ? 'the click\'s answer was not timed'
      : `the Reply took focus past the bound (${REPLY_BOUND_MS} ms after the click's arm)`} : {}),
    by, delayMs, clickRoute: click?.meta?.inputRoute ?? null, type: said(type), requestBeforeFocusMs: focus && finite(receivedAt) ? round(focus.at - receivedAt) : null,
    armToFocusMs: focus && finite(clickAnsweredAt) ? round(focus.at - clickAnsweredAt) : null,
    firstKeyAfterFocusMs: focus && finite(keys[0]?.at) ? round(keys[0].at - focus.at) : null, focusSettle: type?.meta?.focusSettle ?? null,
    ...clickTiming(click, type, keys), keys: targetsOf(keys)};
}

// A control whose click arms nothing (`target`: Keys B, a field clicked from Keys A; the editor, focused already, clicked
// on its text by coordinates). The target was established (found in the observation) before the click was sent, so
// every attempt is valid and an engine refusal is a failure; held when the click answered success, every typed key
// landed in the target, in order, and the type_text ran no settle (its meta carries no focusSettle). `typeMustSucceed`:
// the field's readback is checked, a rich editor's is not.
export function noArmAttempt({text, by, click, type, lines}, target, {typeMustSucceed = true} = {}) {
  const keys = typedKeys(lines);
  const held = Boolean(click?.ok && (type?.ok || !typeMustSucceed) && keys.length > 0 && charsIn(keys, target) === text && keys.every(k => k.target === target)
    && !type?.meta?.focusSettle);
  return {valid: true, held, by, click: said(click), clickRoute: click?.meta?.inputRoute ?? null, type: said(type),
    focusSettle: type?.meta?.focusSettle ?? null, ...clickTiming(click, type, keys), keys: targetsOf(keys)};
}

// A no-arm control's row: rowOf's, and NO VERDICT unless every click path in `paths` ('element', 'point') has a held
// sample of its own, so one path cannot pass the row for another.
export function pathRow(attempts, min, paths) {
  const row = rowOf(attempts, min, 'attempts');
  const missing = paths.filter(path => !attempts.some(a => a.by === path && a.valid && a.held));
  if (row.result !== 'PASS' || !missing.length) return row;
  return {...row, result: 'NO VERDICT', why: `no held sample by ${missing.join(' or ')}`};
}

// Measured, not judged: a click on Bold (no focus move), then type_text into the editor.
export function boldAttempt({text, by, click, type, lines}) {
  const keys = typedKeys(lines);
  return {by, click: said(click), type: said(type), clickRoute: click?.meta?.inputRoute ?? null, focusSettle: type?.meta?.focusSettle ?? null,
    inEditor: charsIn(keys, 'editor') === text, ...clickTiming(click, type, keys), keys: targetsOf(keys)};
}

// The click-plus-keys times of a set of attempts: count, median and largest of each measure.
export function timingSummary(attempts) {
  const stat = values => { const v = values.filter(finite).sort((a, b) => a - b); return v.length ? {n: v.length, median: v[Math.floor((v.length - 1) / 2)], max: v.at(-1)} : null; };
  return {clickPlusKeysMs: stat(attempts.map(a => a.clickPlusKeysMs)), firstKeyMs: stat(attempts.map(a => a.firstKeyMs)), settleMs: stat(attempts.map(a => a.settleMs))};
}

// The #663 gate's verdict from focusAnchorCheck's steps.
export function focusAnchorVerdict(steps, plan = FOCUS_ANCHOR_PLAN) {
  const rows = {}, detail = {};
  const stopped = name => (steps[name]?.problem ? {result: 'NO VERDICT', why: steps[name].problem} : null);
  const judged = (name, row, attempts, min, paths = null) => {
    detail[row] = attempts;
    rows[row] = stopped(name) && !attempts.length ? stopped(name) : paths ? pathRow(attempts, min, paths) : rowOf(attempts, min, 'attempts');
  };
  detail.palette = (steps.palette?.attempts ?? []).map(a => paletteAttempt(a));
  rows.palette = stopped('palette') && !detail.palette.length ? stopped('palette') : rowOf(detail.palette, plan.minValid.palette, 'attempts');
  detail.autofocus = (steps.autofocus?.attempts ?? []).map(a => autofocusAttempt(a));
  rows.autofocusControl = stopped('autofocus') && !detail.autofocus.length ? stopped('autofocus') : rowOf(detail.autofocus, plan.minValid.autofocus, 'attempts');
  rows.routeThreeControl = routeThreeRow([...(steps.palette?.attempts ?? []), ...(steps.autofocus?.attempts ?? [])]);
  judged('clickReply', 'clickReply', (steps.clickReply?.attempts ?? []).map(a => replyAttempt(a)), plan.minValid.reply);
  judged('clickField', 'clickFieldControl', (steps.clickField?.attempts ?? []).map(a => noArmAttempt(a, 'keysB')), plan.minValid.field, ['element', 'point']);
  judged('clickEditor', 'clickEditorControl', (steps.clickEditor?.attempts ?? []).map(a => noArmAttempt(a, 'editor', {typeMustSucceed: false})), plan.minValid.editor, ['point']);
  const bold = (steps.clickBold?.attempts ?? []).map(a => boldAttempt(a));
  const measured = {bold: {...timingSummary(bold), attempts: bold, ...(steps.clickBold?.problem ? {problem: steps.clickBold.problem} : {})},
    reply: timingSummary(detail.clickReply.filter(a => a.valid)), field: timingSummary(detail.clickFieldControl.filter(a => a.held)),
    editor: timingSummary(detail.clickEditorControl.filter(a => a.held))};
  // The field's element path alone, back to back (measured, not judged): the samples that held, and every total.
  const fieldTiming = (steps.fieldTiming?.attempts ?? []).map(a => noArmAttempt(a, 'keysB'));
  measured.fieldElement = {...timingSummary(fieldTiming.filter(a => a.held)), held: fieldTiming.filter(a => a.held).length, of: fieldTiming.length,
    totals: fieldTiming.map(a => a.clickPlusKeysMs), ...(steps.fieldTiming?.problem ? {problem: steps.fieldTiming.problem} : {})};
  return {result: gateResult(rows), rows, detail, measured};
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
