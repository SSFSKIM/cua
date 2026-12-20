#!/usr/bin/env node
// #214's fallback rows (ci-kit gate `select-text-fallback`, dispatch only, through ./select-text-gate.sh fallback): what
// an agent can do instead where select_text now refuses (selectionNotSettable, Chromium's rich text at a paragraph's or
// list item's end, before an image, from a block break) or cannot confirm (selectUnconfirmed, Safari's rich text). On
// the stage of ./select-text-hosted.mjs (its page, Chrome for Testing, the Electron fixture, Safari, the person's
// TextEdit as the cover), each row is the agent's own sequence through this checkout's engine:
//
//   1. the caret placed: select_text with cursor_before (`select`), or a click on the character (`click`, the point
//      read from the page and placed on the screen by the editor's frame in the observation);
//   2. the selection extended: press_key shift+Right once per character (`arrows`), or shift+Command+Right to the
//      line's end (`lineEnd`; macOS's End key moves to the document's end); a caret row moves the caret instead (Right,
//      Command+Right), or takes the click's caret as it is;
//   3. type_text of a marker.
//
// Each row is judged by the page's own DOM selection, through its document-bound channel, before the typing (exactly
// the requested text, or the caret at its place, block breaks and images counted: the page's `serial`), and by the
// editor's text after it (the requested text replaced by the marker and nothing else). Every row runs in front and
// behind the person's TextEdit.
//
// #715 adds a third way, select_text's own selection (`direct`: the row's own request, its text or its caret, by the
// field's text markers), then type_text of the marker: the typed text must come out exactly right in the DOM (type_text's
// own ok or unconfirmed answer is #716's, counted apart).
//
// #214's final review adds two things. Before each row's fallbacks, select_text with the row's own request, as the
// agent first tries it (`advice`): its answer's fallback sentence is judged, the line's end named only where the text
// ends the line and the selection checked before typing, and in a Chrome page behind the cover no click and no
// cursor_before named at all (neither took there). And the text right before the image (`beforeImage`, which does not
// end its line) also runs the line's end its advice now withholds, with the check the advice names before the typing:
// the selection, checked as the row's own advice says (`checkBy`), must be the requested text, else nothing is typed
// (`declined`). No image row may type over other text, and the check may hold back no right selection.
//
//   node scripts/native-matrix/select-text-fallback.mjs --out <dir> [--reps <n>]
// Writes <dir>/report.json and report.md (printed to the job log too). Exit 0 PASS, 1 FAIL, 2 the stage failed.
import * as fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {sleep, stage, stopEngine} from './focus-space-stage.mjs';
import {answerOf, findNode, laneFront, launchLane, observe, personsTextEdit, quitLane, setStage} from './select-text-hosted.mjs';

export const REPS = 3;
export const MARKER = 'XQ';
export const PLACEMENTS = Object.freeze(['front', 'covered']);
export const BLOCK = '\u2029';

// The rows. `want`: the requested text in the page's serial form (a block's start as U+2029), or for a caret row the
// text the caret goes after (`caret: 'after'`) or before (`caret: 'before'`). `select`: the text select_text places the
// caret before, and the keys that bring it to the selection's start. `click`: the text clicked and the edge.
// `ends`: the text runs to its block's end, so shift+Command+Right can extend over it.
export const ROWS = Object.freeze([
  {id: 'ordered', want: 'beta step', select: {text: 'beta step'}, click: {text: 'beta step', edge: 'start'}, ends: true},
  {id: 'surrogate', want: '\u{1F44D}\u{1F3FD} thumbs', select: {text: '\u{1F44D}\u{1F3FD} thumbs'}, click: {text: '\u{1F44D}\u{1F3FD} thumbs', edge: 'start'}, ends: true},
  {id: 'hardBreak', want: 'line two', select: {text: 'line two'}, click: {text: 'line two', edge: 'start'}, ends: true},
  {id: 'caretAfter', want: 'flat.', caret: 'after', select: {text: 'flat.'}, click: {text: 'flat.', edge: 'end'}, ends: true},
  {id: 'fromBreak', want: `${BLOCK}Then`, select: {text: 'Then', keys: ['Left']}, click: {text: 'flat.', edge: 'end'}},
  {id: 'beforeImage', want: 'Logo ', select: {text: 'Logo '}, click: {text: 'Logo', edge: 'start'}, checked: true},
  {id: 'reported', want: 'no new marketing', select: {text: 'no new marketing'}, click: {text: 'no new marketing', edge: 'start'}},
  {id: 'italic', want: 'italic', select: {text: 'italic'}, click: {text: 'italic', edge: 'start'}},
  {id: 'caretBefore', want: 'Old plans', caret: 'before', select: {text: 'Old plans'}, click: {text: 'Old plans', edge: 'start'}},
]);
// Which rows each app runs: on Chromium the rows select_text now refuses; on Safari, where it answers selectUnconfirmed
// for almost every row, those and three it never could place (its select_text caret is not confirmed either, so only
// the click places one there).
export const ROWS_BY_LANE = Object.freeze({
  chrome: ['ordered', 'surrogate', 'hardBreak', 'caretAfter', 'fromBreak', 'beforeImage'],
  electron: ['ordered', 'surrogate', 'hardBreak', 'caretAfter', 'fromBreak', 'beforeImage'],
  safari: ['ordered', 'surrogate', 'hardBreak', 'caretAfter', 'fromBreak', 'beforeImage', 'reported', 'italic', 'caretBefore'],
});
export const PLACES_BY_LANE = Object.freeze({chrome: ['select', 'click', 'direct'], electron: ['select', 'click', 'direct'], safari: ['click', 'direct']});

const segmenter = new Intl.Segmenter('en', {granularity: 'grapheme'});
export const graphemes = text => [...segmenter.segment(text)].length;

// The variants of a row on a lane: how the caret is placed, and how the selection is extended (`none` for a caret
// row the click places at once). A checked row (`checked`: the text before the image) also runs the line's end its
// advice withholds (`advised: false`), the check before the typing standing between it and the image.
export function variantsOf(lane, row) {
  const out = [];
  for (const place of PLACES_BY_LANE[lane] ?? []) {
    if (place === 'direct') { out.push({place, extend: 'none'}); continue; }
    if (row.caret) {
      if (place === 'select' && row.caret === 'after') out.push({place, extend: 'arrows'}, {place, extend: 'lineEnd'});
      else out.push({place, extend: 'none'});
      continue;
    }
    out.push({place, extend: 'arrows'});
    if (row.ends) out.push({place, extend: 'lineEnd'});
    else if (row.checked) out.push({place, extend: 'lineEnd', advised: false});
  }
  return out;
}

// select_text's request for a row, as the agent first makes it: the text, or the caret before or after it.
export function requestOf(row) {
  const text = row.want.replace(BLOCK, '\n');
  return row.caret ? {text, selection_type: row.caret === 'after' ? 'cursor_after' : 'cursor_before'} : {text};
}
// What an answer's fallback sentence names (#214's final review): a click or select_text's caret (`recommends`), the
// line's end only where the text ends the line (`qualified`), the check before typing (`checks`), the person or another
// way (`person`).
export function adviceOf(message) {
  const m = String(message ?? '');
  return {recommends: /cursor_before|click just/.test(m), qualified: !/super\+(shift\+)?Right/.test(m) || /only if the (requested )?text ends the line/.test(m),
    checks: /check (the selection|where the caret is)/i.test(m), person: /ask the person to bring/.test(m)};
}
// Where the advice can be judged: select_text's own refusal or unconfirmed answer (#214's), not another refusal.
const advised = answer => !answer?.ok && ['selectionNotSettable', 'selectUnconfirmed'].includes(answer?.errorName);
// The observation's check before typing on a checked row: the selection the agent reads (the trailer's selected text,
// a no-break space read as a space) is exactly the requested text.
export const checkPasses = (selectedText, want) => typeof selectedText === 'string' && selectedText.replace(/\u00A0/g, ' ') === want.replace(/\u00A0/g, ' ');
// How the row's advice says to check before typing: in a screenshot (select_text's unconfirmed answers, Safari's: its
// AXSelectedText misread a selection made by keys, run 50505993142), stood in for here by the page's own selection, which
// is what a screenshot shows; else by getAXState()'s selected text, the trailer, as the refusals in Chromium's rich text
// allow (it read every right selection and every overrun there, run 50505993142).
// #715: a row whose select_text answered ok names no check; there `macos/typing.md`'s own rule holds, a screenshot where
// the field is Safari's.
export const checkBy = (adviceText, lane = null) => (/check (the selection|where the caret is) in a screenshot/.test(String(adviceText ?? ''))
  || (!adviceText && lane === 'safari') ? 'screenshot' : 'getAXState');

// The press_key sequence of a variant (space-separated presses, one call), or null when no key is pressed.
export function keysOf(row, variant) {
  if (variant.place === 'direct') return null;
  const keys = [];
  if (variant.place === 'select') keys.push(...(row.select.keys ?? []));
  if (row.caret === 'after' && variant.place === 'select') {
    keys.push(...(variant.extend === 'lineEnd' ? ['super+Right'] : Array(graphemes(row.want)).fill('Right')));
  } else if (!row.caret) {
    keys.push(...(variant.extend === 'lineEnd' ? ['shift+super+Right'] : Array(graphemes(row.want)).fill('shift+Right')));
  }
  return keys.length ? keys.join(' ') : null;
}

// Where the requested selection lies in the editor's serial text at rest. -> {start, end} or null when the text is not
// there exactly once.
export function expectedRange(text, row) {
  const at = typeof text === 'string' ? text.indexOf(row.want) : -1;
  if (at < 0 || text.indexOf(row.want, at + 1) >= 0) return null;
  if (row.caret === 'after') return {start: at + row.want.length, end: at + row.want.length};
  if (row.caret === 'before') return {start: at, end: at};
  return {start: at, end: at + row.want.length};
}

// A row's verdict: 'works' when the DOM held exactly the requested selection before the typing and the editor's text
// after it is the text at rest with that selection replaced by the marker; else the first step that failed. type_text's
// own answer is not part of it (its read-back compares AXValue by AXSelectedTextRange's offsets, which Chromium's rich
// text counts in other units: it can answer typeUnconfirmed over right text); the table counts it apart.
export function fallbackVerdict(row) {
  if (row.problem) return 'harness';
  const rest = row.rest?.serial, sel = row.selected?.serial, typed = row.typed?.serial, want = row.expected;
  if (!rest || !want) return 'harness';
  for (const step of ['place', 'keys']) if (row[step] && !row[step].ok) return `${step}: ${row[step].errorName ?? 'failed'}`;
  const right = !!sel && sel.inside && sel.start === want.start && sel.end === want.end;
  // A checked row types only past the check: one that held it back typed nothing, over the wrong selection or the right.
  if (row.check && !row.check.pass) return right ? 'declined a right selection' : 'declined';
  if (!right) return row.check?.pass && row.type ? 'typed wrong' : 'selection wrong';
  if (!row.type) return 'type: not sent';
  if (!row.type.ok && row.type.errorName !== 'typeUnconfirmed') return `type: ${row.type.errorName ?? 'failed'}`;
  const replaced = rest.text.slice(0, want.start) + MARKER + rest.text.slice(want.end);
  return typed?.text === replaced ? 'works' : 'typed wrong';
}

// The table: per lane, placement, row and variant, how many of its reps worked, and the other answers seen.
export function fallbackTable(rows) {
  const table = {};
  for (const r of rows) {
    const k = `${r.lane} ${r.placement} ${r.row} ${r.variant.place}+${r.variant.extend}`;
    const t = table[k] ??= {lane: r.lane, placement: r.placement, row: r.row, variant: `${r.variant.place}+${r.variant.extend}`, n: 0, works: 0, typedOk: 0, other: {}};
    t.n++;
    if (r.verdict === 'works') { t.works++; if (r.type?.ok) t.typedOk++; } else t.other[r.verdict] = (t.other[r.verdict] ?? 0) + 1;
  }
  return Object.values(table);
}

// The fallbacks the documents and select_text's answers name, by lane and placement: each must work on every one of its
// rows and reps. From the measuring run 49988018867: on Chromium's rich text the caret by select_text's cursor_before
// (not on text right before an image, whose text range takes the image: selectUnconfirmed) or by a click, in front and,
// in the Electron fixture, behind the cover; on Safari's by a click, in front and behind it. A Chrome for Testing page
// behind the cover took neither (select_text: backgroundClickRefused; a click placed no caret), and no claim names it.
// #715: select_text's own selection on every row but, in Chromium, the text right before the image (still refused), and
// a Chrome for Testing page behind the cover (its focus refused).
const SELECT_ROWS = ['ordered', 'surrogate', 'hardBreak', 'caretAfter', 'fromBreak'];
export const CLAIMS = Object.freeze([
  ...[['chrome', 'front'], ['electron', 'front'], ['electron', 'covered']].flatMap(([lane, placement]) => [
    {lane, placement, place: 'select', rows: SELECT_ROWS},
    {lane, placement, place: 'click'},
    {lane, placement, place: 'direct', rows: SELECT_ROWS},
  ]),
  {lane: 'safari', placement: 'front', place: 'click'},
  {lane: 'safari', placement: 'covered', place: 'click'},
  {lane: 'safari', placement: 'front', place: 'direct'},
  {lane: 'safari', placement: 'covered', place: 'direct'},
]);
export function fallbackJudge(report, {claims = CLAIMS, minReps = REPS, adviceRows = true} = {}) {
  const failures = [];
  if (report.problem) failures.push(report.problem);
  for (const [lane, record] of Object.entries(report.lanes ?? {})) if (record.problem || !record.done) failures.push(`lane ${lane} ${record.problem ?? 'did not finish'}`);
  if ((report.reps ?? 0) < minReps) failures.push(`${report.reps ?? 0} reps, ${minReps} required`);
  for (const r of report.rows ?? []) if (r.verdict === 'harness') failures.push(`${r.lane} ${r.placement} ${r.target} ${r.row} rep ${r.rep}: ${r.problem ?? 'not read'}`);
  for (const c of claims) {
    const rows = (report.rows ?? []).filter(r => r.lane === c.lane && r.placement === c.placement && (!c.rows || c.rows.includes(r.row))
      && r.variant.place === c.place && (!c.extend || r.variant.extend === c.extend) && r.variant.advised !== false);
    if (!rows.length) failures.push(`claim ${JSON.stringify(c)}: no rows`);
    for (const r of rows) if (r.verdict !== 'works') failures.push(`claim ${JSON.stringify(c)}: ${r.target} ${r.row} rep ${r.rep}: ${r.verdict}`);
  }
  // select_text's own ok (`direct`), on every lane and placement, claimed or not: never over another selection (the
  // medium review of 3a745f14..62c445a6).
  for (const r of (report.rows ?? []).filter(x => x.variant.place === 'direct' && x.place?.ok && x.verdict === 'selection wrong')) {
    failures.push(`direct ${r.lane} ${r.placement} ${r.target} ${r.row} rep ${r.rep}: select_text answered ok, and the editor then held another selection`);
  }
  // The checked rows (the text before the image): on every lane and placement, none typed over other text, and the
  // check held back no right selection (`imageTally` counts how often the withheld line's end ran past the image).
  for (const r of (report.rows ?? []).filter(x => ROWS.find(y => y.id === x.row)?.checked)) {
    const at = `${r.lane} ${r.placement} ${r.target} ${r.row} ${r.variant.place}+${r.variant.extend} rep ${r.rep}`;
    if (['typed wrong', 'declined a right selection'].includes(r.verdict)) failures.push(`checked ${at}: ${r.verdict}`);
  }
  if (adviceRows) {
    if (!(report.advice ?? []).some(browserBehind)) failures.push('no advice row in a Chrome page behind the cover');
    failures.push(...adviceJudge(report.advice ?? []));
  }
  return {pass: failures.length === 0, failures};
}

// The checked rows by lane, placement and variant: how many worked (typed over exactly the text), were held back by the
// check over a selection that ran on past the image (`declined`), or did neither.
export function imageTally(rows) {
  const out = {};
  for (const r of rows.filter(x => ROWS.find(y => y.id === x.row)?.checked)) {
    const t = out[`${r.lane} ${r.placement} ${r.variant.place}+${r.variant.extend}${r.variant.advised === false ? ' (withheld)' : ''}`] ??= {n: 0, works: 0, declined: 0, other: {}};
    t.n++;
    if (r.verdict === 'works') t.works++; else if (r.verdict === 'declined') t.declined++; else t.other[r.verdict] = (t.other[r.verdict] ?? 0) + 1;
  }
  return out;
}

// ---- the stage ------------------------------------------------------------------------------------------------------

// A point of the observation's screenshot (its pixels) for a point of the page: the editor's box in the page placed on
// its frame in the observation (screen points), then into the window's image.
export function shotPointOf(shot, node, page) {
  const image = shot?.screenshot, win = shot?.window?.frame, f = node?.frame;
  if (!image || !win || !f || !page?.editor || !Number.isFinite(page.x) || !Number.isFinite(page.y)) return null;
  const sx = f.x + (page.x - page.editor.left), sy = f.y + (page.y - page.editor.top);
  const x = Math.floor((sx - win.x) * image.width / win.width), y = Math.floor((sy - win.y) * image.height / win.height);
  return x >= 0 && y >= 0 && x < image.width && y < image.height ? {x, y} : null;
}

async function placeFor(s, lane, person, placement) {
  if (placement === 'front') await laneFront(lane);
  else await person.front();
}

async function fallbackRow(s, lane, person, row, screenshots, adviceText = null) {
  const spec = ROWS.find(r => r.id === row.row);
  const control = (op, args = {}) => s.server.control(lane.label, op, {which: row.target, ...args});
  try {
    await control('reset');
    await sleep(300);
    await placeFor(s, lane, person, row.placement);
    row.rest = await control('state');
    row.expected = expectedRange(row.rest?.serial?.text, spec);
    const shot = await observe(s, lane, row.variant.place === 'click' ? screenshots : null);
    const node = findNode(shot, row.target);
    if (!node) throw new Error(`the observation shows no ${row.target}`);
    const t0 = Date.now();
    if (row.variant.place === 'direct') {
      row.place = await answerOf(() => s.client.execute('select_text', {app: lane.path, element: node.token, ...requestOf(spec)}, {lineage: shot.lineage}));
    } else if (row.variant.place === 'select') {
      row.place = await answerOf(() => s.client.execute('select_text', {app: lane.path, element: node.token, text: spec.select.text, selection_type: 'cursor_before'},
        {lineage: shot.lineage}));
    } else {
      const page = await control('point', {want: spec.click.text, edge: spec.click.edge});
      const at = shotPointOf(shot, node, page);
      if (!at) throw new Error(`no point on the screenshot for ${spec.click.text}: ${JSON.stringify(page)}`);
      row.clickAt = at;
      row.place = await answerOf(() => s.client.execute('click', {app: lane.path, x: at.x, y: at.y}, {lineage: shot.lineage}));
    }
    const keys = keysOf(spec, row.variant);
    if (row.place.ok && keys) row.keys = await answerOf(() => s.client.execute('press_key', {app: lane.path, key: keys}));
    await sleep(250);
    row.selected = await control('state');
    // The check the advice names before typing, on a checked row: what the observation reports selected.
    if (spec.checked && row.variant.place !== 'direct' && row.place.ok && (!row.keys || row.keys.ok)) {
      const seen = await observe(s, lane), by = checkBy(adviceText, row.lane), sel = row.selected?.serial, want = row.expected;
      const shown = !!sel && !!want && sel.inside && sel.start === want.start && sel.end === want.end;
      row.check = {by, selectedText: seen?.selectedText ?? null, pass: by === 'screenshot' ? shown : checkPasses(seen?.selectedText, spec.want)};
    }
    if (row.place.ok && (!row.keys || row.keys.ok) && (!row.check || row.check.pass)) row.type = await answerOf(() => s.client.execute('type_text', {app: lane.path, text: MARKER}));
    if (row.place.ok && !row.type) row.type = null;
    row.wallMs = Date.now() - t0;
    await sleep(250);
    row.typed = await control('state');
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
  }
  row.verdict = fallbackVerdict(row);
  // Only what the verdict and the report need of the page's reads.
  for (const k of ['rest', 'selected', 'typed']) if (row[k]) row[k] = {serial: row[k].serial ?? null, active: row[k].active ?? null, hasFocus: row[k].hasFocus ?? null};
  return row;
}

const brief = a => (a ? (a.ok ? 'ok' : a.errorName ?? 'error') : '-');
const logAdvice = row => process.stdout.write(`${JSON.stringify({advice: true, lane: row.lane, placement: row.placement, target: row.target, row: row.row, rep: row.rep,
  answer: brief(row.answer), advice: row.advice ?? null, expected: row.expected ?? null, selected: row.selected ?? null, problem: row.problem ?? null})}\n`);
const log = row => process.stdout.write(`${JSON.stringify({lane: row.lane, placement: row.placement, target: row.target, row: row.row, variant: row.variant, rep: row.rep,
  verdict: row.verdict, place: brief(row.place), keys: brief(row.keys), type: brief(row.type), check: row.check ?? null, expected: row.expected ?? null,
  selected: row.selected?.serial ? [row.selected.serial.start, row.selected.serial.end] : null, wallMs: row.wallMs ?? null, problem: row.problem ?? null})}\n`);

// select_text with a row's own request, as the agent first tries it, on the row's editor at rest and placement: its
// answer, whose fallback sentence the judge reads (`adviceJudge`).
async function adviceRow(s, lane, person, row) {
  const spec = ROWS.find(r => r.id === row.row);
  try {
    await s.server.control(lane.label, 'reset', {which: row.target});
    await sleep(300);
    await placeFor(s, lane, person, row.placement);
    row.expected = expectedRange((await s.server.control(lane.label, 'state', {which: row.target}))?.serial?.text, spec);
    const shot = await observe(s, lane);
    const node = findNode(shot, row.target);
    if (!node) throw new Error(`the observation shows no ${row.target}`);
    row.request = requestOf(spec);
    row.answer = await answerOf(() => s.client.execute('select_text', {app: lane.path, element: node.token, ...row.request}, {lineage: shot.lineage}));
    row.advice = adviceOf(row.answer.message);
    // An ok answer is judged by what the editor then holds selected (#715: it selects where #214 refused).
    if (row.answer.ok) {
      const sel = (await s.server.control(lane.label, 'state', {which: row.target}))?.serial;
      row.selected = sel?.inside ? [sel.start, sel.end] : null;
    }
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
  }
  return row;
}

// The advice judged (#214's final review): in a Chrome page behind the cover (`browserBehind`), each of select_text's
// own refusals and unconfirmed answers names neither a click nor its caret but the person; elsewhere each names its
// fallback, the line's end only where the text ends the line, and the check before typing. A Chrome row behind the
// cover must have such an answer: the advice is what it holds to.
export const browserBehind = r => r.lane === 'chrome' && r.placement === 'covered';
export function adviceJudge(rows) {
  const failures = [];
  for (const r of rows) {
    const at = `advice ${r.lane} ${r.placement} ${r.target} ${r.row} rep ${r.rep}`;
    if (r.problem) { failures.push(`${at}: ${r.problem}`); continue; }
    // #715: in a Chrome page behind the cover the rows select_text no longer refuses meet its focus step's refusal, which
    // must name the person as the refusals do.
    const focusRefused = browserBehind(r) && r.answer?.errorName === 'backgroundClickRefused';
    // An ok answer, wherever it comes (in a Chrome page behind the cover too, where the focus took): the editor holds
    // exactly the requested selection, confirmed by the read-back. No advice to judge then.
    if (r.answer?.ok) {
      const right = r.answer.meta?.selectReadback?.check === 'confirmed' && !!r.expected && Array.isArray(r.selected)
        && r.selected[0] === r.expected.start && r.selected[1] === r.expected.end;
      if (!right) failures.push(`${at}: answered ok, but the editor holds ${r.selected ? `[${r.selected}]` : 'no selection read'}, not the request ${r.expected ? `[${r.expected.start},${r.expected.end}]` : '(unplaced)'}`);
      continue;
    }
    if (!advised(r.answer) && !focusRefused) {
      if (browserBehind(r)) failures.push(`${at}: answered ${r.answer?.ok ? 'ok' : r.answer?.errorName}, not select_text's refusal or unconfirmed answer`);
      continue;
    }
    const a = r.advice ?? adviceOf(r.answer.message);
    if (browserBehind(r)) {
      if (a.recommends || !a.person) failures.push(`${at}: in a Chrome page behind the cover the answer ${a.recommends ? 'names a click or select_text\'s caret' : 'does not send the agent to the person'}`);
    } else {
      if (!a.recommends) failures.push(`${at}: the answer names no fallback where one works`);
      if (!a.qualified) failures.push(`${at}: the answer names the line's end without its condition`);
      if (!a.checks) failures.push(`${at}: the answer does not say to check the selection before typing`);
    }
  }
  return failures;
}

async function run(s, scratch, person, report, reps) {
  const screenshots = `${scratch}/screenshots`;
  fs.mkdirSync(screenshots, {recursive: true});
  report.reps = reps;
  report.rows = [];
  report.advice = [];
  report.lanes = {};
  for (const label of Object.keys(ROWS_BY_LANE)) {
    const record = report.lanes[label] = {};
    let lane = null;
    try {
      lane = await launchLane(label, s, scratch, person);
      Object.assign(record, {warm: lane.warm ?? null, pm: lane.pm ?? null, pmError: lane.pmError ?? null});
      for (let rep = 0; rep < reps; rep++) {
        for (const placement of PLACEMENTS) {
          for (const target of ['pm', 'ce']) {
            for (const id of ROWS_BY_LANE[label]) {
              const advice = await adviceRow(s, lane, person, {lane: label, placement, target, row: id, rep});
              report.advice.push(advice);
              logAdvice(advice);
              for (const variant of variantsOf(label, ROWS.find(r => r.id === id))) {
                const row = await fallbackRow(s, lane, person, {lane: label, placement, target, row: id, variant, rep}, screenshots, advice.answer?.message);
                report.rows.push(row);
                log(row);
              }
            }
          }
        }
      }
      record.done = true;
    } catch (error) {
      record.problem = String(error.message).slice(0, 300);
    } finally {
      if (lane) await quitLane(lane);
    }
  }
}

const q = v => (v === null || v === undefined ? '-' : JSON.stringify(v).replace(/[\u00A0\u2028\u2029\uFFFC]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
export function render(report) {
  const lines = [`# select-text-fallback (#214, #715): ${report.result}`, ''];
  for (const [k, v] of Object.entries(report.versions ?? {})) lines.push(`- ${k}: ${q(v)}`);
  if (report.engine) lines.push(`- engine: ${report.engine.engineVersion} build ${String(report.engine.build).slice(0, 12)}`);
  lines.push(`- reps: ${report.reps}, marker ${q(MARKER)}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [lane, r] of Object.entries(report.lanes ?? {})) lines.push(`- ${lane}: ${JSON.stringify(r)}`);
  lines.push('', '## The fallbacks: rows that worked of their reps (both editors), and of those how many type_text answered ok', '',
    '| app | placement | row | caret + extend | works | type_text ok | other |', '|---|---|---|---|---|---|---|');
  const merged = {};
  for (const t of fallbackTable(report.rows ?? [])) {
    const m = merged[`${t.lane} ${t.placement} ${t.row} ${t.variant}`] ??= {...t, n: 0, works: 0, typedOk: 0, other: {}};
    m.n += t.n; m.works += t.works; m.typedOk += t.typedOk;
    for (const [k, v] of Object.entries(t.other)) m.other[k] = (m.other[k] ?? 0) + v;
  }
  for (const t of Object.values(merged)) lines.push(`| ${t.lane} | ${t.placement} | ${t.row} | ${t.variant} | ${t.works}/${t.n} | ${t.typedOk}/${t.works} | ${q(t.other)} |`);
  lines.push('', '## The text before the image, checked before typing (by lane, placement, variant)', '');
  for (const [k, t] of Object.entries(imageTally(report.rows ?? []))) lines.push(`- ${k}: ${t.works}/${t.n} works, ${t.declined} held back by the check${Object.keys(t.other).length ? `, other ${q(t.other)}` : ''}`);
  lines.push('', '## select_text\'s own answer before the fallbacks (its advice)', '', '| app | placement | row | answers | names a click or its caret | qualified | checks | the person |', '|---|---|---|---|---|---|---|---|');
  const advice = {};
  for (const r of report.advice ?? []) {
    const a = advice[`${r.lane} ${r.placement} ${r.row}`] ??= {lane: r.lane, placement: r.placement, row: r.row, answers: {}, recommends: 0, qualified: 0, checks: 0, person: 0};
    const name = r.problem ? 'harness' : brief(r.answer);
    a.answers[name] = (a.answers[name] ?? 0) + 1;
    for (const k of ['recommends', 'qualified', 'checks', 'person']) if (r.advice?.[k]) a[k]++;
  }
  for (const a of Object.values(advice)) lines.push(`| ${a.lane} | ${a.placement} | ${a.row} | ${q(a.answers)} | ${a.recommends} | ${a.qualified} | ${a.checks} | ${a.person} |`);
  const behind = (report.advice ?? []).find(r => browserBehind(r) && r.answer?.message);
  if (behind) lines.push('', `Chrome behind the cover, ${behind.row}: ${q(behind.answer.message)}`);
  lines.push('', '## Rows that did not work', '');
  for (const r of (report.rows ?? []).filter(x => x.verdict !== 'works')) {
    lines.push(`- ${r.lane} ${r.placement} ${r.target} ${r.row} ${r.variant.place}+${r.variant.extend} rep ${r.rep}: ${r.verdict}; place ${brief(r.place)}${r.place?.message ? ` (${q(r.place.message.slice(0, 160))})` : ''}, keys ${brief(r.keys)}, type ${brief(r.type)}; expected ${q(r.expected)}, selected ${q(r.selected?.serial ? [r.selected.serial.start, r.selected.serial.end, r.selected.serial.inside] : null)}, typed ${q(r.typed?.serial?.text?.slice(Math.max(0, (r.expected?.start ?? 0) - 12), (r.expected?.start ?? 0) + 16))}${r.problem ? `; ${r.problem}` : ''}`);
  }
  if (report.failures?.length) lines.push('', `## Failures (${report.failures.length})`, ...report.failures.slice(0, 120).map(f => `- ${f}`));
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, reps: {type: 'string'}}});
  if (!values.out) { console.error('usage: select-text-fallback.mjs --out <dir> [--reps <n>]'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the select-text-fallback gate');
  const {scratch, home, report, finish} = stage({name: 'select-text-fallback', issue: 214, out: values.out});
  let s = null;
  try {
    s = await setStage(home, report, scratch);
    const person = await personsTextEdit(home);
    const t0 = Date.now();
    await run(s, scratch, person, report, values.reps ? Number(values.reps) : REPS);
    report.elapsedMs = Date.now() - t0;
    report.table = fallbackTable(report.rows);
    const judged = fallbackJudge(report);
    report.failures = judged.failures;
    return finish(judged.pass ? 0 : 1, render);
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 900);
    return finish(2, render);
  } finally {
    try { s?.engine.client.close(); } catch {}
    stopEngine();
    try { await s?.server.close(); } catch {}
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
