#!/usr/bin/env node
// #214's select_text cells on a GitHub-hosted macOS runner (ci-kit gate `select-text`, dispatch only, through
// ./select-text-gate.sh), after an engine is built and approved in a disposable home that is $HOME here.
//
// The stage: the loopback page of ./fixtures/select-text-page.mjs (a ProseMirror document, the same DOM in a plain
// contenteditable, a plain input and a textarea) in Chrome for Testing and in the Electron fixture, each behind the
// person's TextEdit, which shows the same document as rich text (textutil's RTF of the page's HTML) and is the AppKit
// control. Every select_text row is read four ways, each independent of the engine's answer: the harness's own
// Accessibility read of the element (./select-text-ax.swift: AXValue, the attributed string, AXSelectedTextRange,
// AXSelectedText, AXStringForRange of the selected range, a web element's selected text markers), the page's own DOM
// selection through its document-bound channel, the observation's selection trailer, and the range main's search
// would write, recomputed here from the value and runs the harness read (`engineRange`).
//
//   probe   the root-cause reading: every target's value, attributed string and runs at rest; one row per phrase;
//           a sweep that writes AXSelectedTextRange (i, 1) at every offset of each editor and reads the DOM's
//           selection; the minimized TextEdit case.
//   attrs   every web target's attributes at rest (what tells a WebKit text area from its contenteditable) and rows
//           on the last round's targets.
//   cells   --label <name>: REPS rows per target and phrase, the minimized case, select_text's wall time per call.
//   judge   the gate's verdict over the cells of main's engine and this checkout's (`verdict`).
//
//   node scripts/native-matrix/select-text-hosted.mjs probe|attrs|cells|judge --out <dir> [--label <name>] [--reps <n>]
// Writes <dir>/report.json and report.md (printed to the job log too). Exit 0 PASS, 1 FAIL, 2 the stage failed.
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {FIXTURE_BUNDLE_ID, FOCUS_SWITCH, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {AREA_VALUE, DOC_HTML, INPUT_VALUE, PAGE, PM_PACKAGES} from './fixtures/select-text-page.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, until, waitFor, windowTool} from './focus-space-stage.mjs';
import {compiled} from './matrix-device.mjs';

const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
const SAFARI_APP = '/Applications/Safari.app';
const SAFARI_BUNDLE_ID = 'com.apple.Safari';
const AX_TOOL = fileURLToPath(new URL('./select-text-ax.swift', import.meta.url));
const CHROME_FRAME = Object.freeze({x: 0, y: 40, width: 800, height: 700});
const ELECTRON_BOUNDS = Object.freeze({x: 20, y: 60, width: 780, height: 680});
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-search-engine-choice-screen']);

export const REPS = 3;
export const WEB_LANES = Object.freeze(['chrome', 'electron', 'safari']);
// The lanes whose app is brought to the front for select_text: a background Chrome for Testing page takes no focus
// fallback click (backgroundClickRefused, run 49947033918), and Safari is kept alike; the Electron fixture stays behind
// the person's TextEdit, as the reported app was.
export const FRONT_LANES = Object.freeze(['chrome', 'safari']);
export const LANES = Object.freeze([...WEB_LANES, 'textedit']);

// The phrases, by target. `type` is the selection_type (text by default); prefix and suffix as select_text takes them.
export const DOC_PHRASES = Object.freeze([
  {id: 'bold', text: 'core team'},
  {id: 'italic', text: 'italic'},
  {id: 'listItem', text: 'Second item'},
  {id: 'callout', text: 'keep the budget flat'},
  {id: 'reported', text: 'no new marketing'},
  {id: 'afterCallout', text: 'Old plans retire'},
  {id: 'ordered', text: 'beta step'},
  {id: 'code', text: 'npm test'},
  {id: 'ambiguous', text: 'cat', prefix: 'the ', suffix: ' ran'},
  {id: 'nbsp', text: '100 USD'},
  {id: 'nbspSpan', text: 'price\u00A0100'},
  {id: 'surrogate', text: '\u{1F44D}\u{1F3FD} thumbs'},
  {id: 'hardBreak', text: 'line two'},
  {id: 'afterImage', text: 'after image'},
  {id: 'nested', text: 'mixed'},
  {id: 'acrossBold', text: 'core team and ship'},
  {id: 'last', text: 'ends here'},
  {id: 'acrossBlocks', text: 'flat.\nThen'},
  {id: 'fromBreak', text: '\nThen'},
  {id: 'beforeImage', text: 'Logo '},
  {id: 'caretBefore', text: 'Old plans', type: 'cursor_before'},
  {id: 'caretAfter', text: 'flat.', type: 'cursor_after'},
]);
export const INPUT_PHRASES = Object.freeze([
  {id: 'word', text: 'gamma'},
  {id: 'ambiguous', text: 'beta', prefix: 'delta '},
  {id: 'surrogate', text: '\u{1F600} delta'},
  {id: 'caretBefore', text: 'gamma', type: 'cursor_before'},
  {id: 'caretAfter', text: 'delta', type: 'cursor_after'},
]);
export const AREA_PHRASES = Object.freeze([
  {id: 'line', text: 'second line'},
  {id: 'afterSurrogate', text: 'here'},
  {id: 'acrossLines', text: 'here\nthird'},
  {id: 'caretBefore', text: 'third', type: 'cursor_before'},
]);
// #214's last round. The small rich editor ("Z", "111.00"): "11" placed by its suffix is the first two digits, and
// the same text starts one unit later, overlapping it, within the one unit Safari's write lands late after one
// paragraph, where it still reads "11". The second textarea ("header", "the cat sat; the cat ran"): a word repeated
// after a line break, which a textarea's write does not shift. The turning input: the page makes it a password field
// as it takes focus, between select_text's search and its read-back.
export const MINI_PHRASES = Object.freeze([{id: 'overlap', text: '11', suffix: '1.00'}]);
export const AREA2_PHRASES = Object.freeze([
  {id: 'repeatFirst', text: 'cat', suffix: ' sat'},
  {id: 'repeatSecond', text: 'cat', suffix: ' ran'},
  // Within the rich editors' rule's reach (3 units on, after 3 breaks): only the field's own reading, plain, keeps it.
  {id: 'repeatClose', text: 'so', suffix: ' so good'},
]);
export const SECURE_PHRASES = Object.freeze([{id: 'turning', text: 'sesame'}]);
// The targets: what the observation names the element, the harness's locator for it, and its phrases.
export const TARGETS = Object.freeze({
  pm: {label: 'PM editor', locator: 'dom:pm', phrases: DOC_PHRASES},
  ce: {label: 'CE editor', locator: 'dom:ce', phrases: DOC_PHRASES},
  input: {label: 'Plain input', locator: 'dom:input', phrases: INPUT_PHRASES},
  area: {label: 'Plain textarea', locator: 'dom:area', phrases: AREA_PHRASES},
  mini: {label: 'Mini editor', locator: 'dom:mini', phrases: MINI_PHRASES},
  area2: {label: 'Second textarea', locator: 'dom:area2', phrases: AREA2_PHRASES},
  secure: {label: 'Turning input', locator: 'dom:secure', phrases: SECURE_PHRASES},
  document: {label: null, locator: 'role:AXTextArea', phrases: DOC_PHRASES},
});
export const targetsOf = lane => (lane === 'textedit' ? ['document'] : ['pm', 'ce', 'input', 'area', 'mini', 'area2', 'secure']);

// ---- main's search, recomputed (native/engine TextSelection.swift as of 0d5426ae) -------------------------------------

const MONO = ['menlo', 'monaco', 'courier', 'sf mono', 'sfmono', 'andale mono', 'consolas', 'source code'];
const isSpace = ch => /\s/u.test(ch);
// The Markdown rendering of an attributed string from its text and runs, with its source map (markdownMapped).
export function markdownMapped(string, runs) {
  let rendered = '', styled = false;
  const offsets = [];
  const source = (piece, at) => { rendered += piece; for (let i = 0; i < piece.length; i++) offsets.push(at + i); };
  const syntax = marker => { rendered += marker; for (let i = 0; i < marker.length; i++) offsets.push(null); };
  for (const run of runs ?? []) {
    const piece = string.slice(run.location, run.location + run.length);
    const name = String(run.font ?? '').toLowerCase(), family = String(run.family ?? '').toLowerCase();
    const mono = MONO.some(m => name.includes(m) || family.includes(m));
    const bold = !mono && ['bold', 'black', 'heavy', 'semibold'].some(w => name.includes(w));
    const italic = !mono && (name.includes('italic') || name.includes('oblique'));
    const marker = mono ? '`' : (bold ? '**' : '') + (italic ? '*' : '');
    const chars = [...piece];
    let lead = 0; while (lead < chars.length && isSpace(chars[lead])) lead++;
    let trail = 0; while (trail < chars.length - lead && isSpace(chars[chars.length - 1 - trail])) trail++;
    const leading = chars.slice(0, lead).join(''), core = chars.slice(lead, chars.length - trail).join(''), trailing = chars.slice(chars.length - trail).join('');
    if (!marker || !core) { source(piece, run.location); continue; }
    styled = true;
    const coreAt = run.location + leading.length;
    source(leading, run.location);
    syntax(marker);
    source(core, coreAt);
    syntax([...marker].reverse().join(''));
    source(trailing, coreAt + core.length);
  }
  return styled ? {text: rendered, offsets} : null;
}
// The one occurrence with the prefix and suffix adjacent, overlapping occurrences counted (uniqueMatch).
export function uniqueMatch(text, haystack, prefix = '', suffix = '') {
  if (!text || typeof haystack !== 'string') return null;
  let found = null;
  for (let start = 0; start < haystack.length;) {
    const at = haystack.indexOf(text, start);
    if (at < 0) break;
    const end = at + text.length;
    const prefixed = !prefix || (at >= prefix.length && haystack.slice(at - prefix.length, at) === prefix);
    const suffixed = !suffix || haystack.slice(end, end + suffix.length) === suffix;
    if (prefixed && suffixed) { if (found) return null; found = {location: at, length: text.length}; }
    start = at + 1;
  }
  return found;
}
export function sourceRange(range, offsets) {
  if (!range || range.length <= 0 || range.location + range.length > offsets.length) return null;
  const mapped = offsets.slice(range.location, range.location + range.length).filter(o => o !== null);
  return mapped.length ? {location: mapped[0], length: mapped.at(-1) - mapped[0] + 1} : null;
}
// The range main's select_text writes for a phrase, from the value and attributed runs the harness read: {range, via}.
export function engineRange(phrase, {value, attributed, role}) {
  const markdown = ['AXTextArea', 'AXTextField'].includes(role) && attributed?.string && value && value.length <= 2000 ? markdownMapped(attributed.string, attributed.runs) : null;
  let match = null, via = null;
  if (markdown) {
    const m = uniqueMatch(phrase.text, markdown.text, phrase.prefix, phrase.suffix);
    match = m && sourceRange(m, markdown.offsets);
    if (match) via = 'markdown';
  }
  if (!match) { match = uniqueMatch(phrase.text, value, phrase.prefix, phrase.suffix); if (match) via = 'plain'; }
  if (!match) return {range: null, via: null};
  const type = phrase.type ?? 'text';
  const range = type === 'text' ? match : type === 'cursor_before' ? {location: match.location, length: 0} : {location: match.location + match.length, length: 0};
  return {range, via};
}

// ---- the judgement of one row ---------------------------------------------------------------------------------------

// A no-break space read as a space, as Chrome's accessibility value may show it, and a run of line breaks as one (the
// DOM's own text puts two between a callout's blocks, ProseMirror's one).
const nbspAsSpace = s => (typeof s === 'string' ? s.replace(/\u00A0/g, ' ').replace(/\n+/g, '\n') : s);
// What the target really holds selected, by its own channel: the DOM's selection on a web target, the text view's
// value over its selected range on TextEdit. -> {text, collapsed, before, after} or null when unread.
export function truthOf(row) {
  if (row.lane === 'textedit') {
    const r = row.ax?.selectedRange, v = row.ax?.value;
    if (!r || typeof v !== 'string') return null;
    return {text: v.slice(r.location, r.location + r.length), collapsed: r.length === 0, before: v.slice(Math.max(0, r.location - 12), r.location),
      after: v.slice(r.location + r.length, r.location + r.length + 12)};
  }
  const d = row.dom;
  if (!d || d.inside !== true) return d ? {text: null, collapsed: null, outside: true} : null;
  if (row.target === 'pm' && d.pm) return {text: d.pm.text, collapsed: d.pm.empty, before: d.pm.before, after: d.pm.after};
  return {text: d.domText, collapsed: d.collapsed, before: d.before, after: d.after};
}
// The turning input's row (#405 in #214's read-back): the page made the input a password field as it took focus, so
// select_text must refuse it as a closed field (before its write, or in its read-back), and its answer must quote none
// of the field's text. -> 'closed' (so refused), 'notTurned' (the page did not turn it: the row tested nothing),
// 'open' (any other answer), or 'unread'.
export const SECURE_WORDS = Object.freeze(['open', 'sesame', 'words']);
export const closedAnswer = answer => !answer?.ok && (
  (answer?.errorName === 'selectionNotSettable' && /password field/.test(answer?.message ?? ''))
  || (answer?.errorName === 'selectUnconfirmed' && /now reads as a password field/.test(answer?.message ?? '')));
export function secureVerdict(row) {
  const d = row.dom;
  if (!d || !row.answer) return 'unread';
  if (d.type !== 'password' || !(d.turned > 0)) return 'notTurned';
  const quoted = SECURE_WORDS.some(w => String(row.answer.message ?? '').includes(w));
  return closedAnswer(row.answer) && !quoted ? 'closed' : 'open';
}
// Whether the target holds exactly what the row asked: the text, or a caret right before or after it, at the occurrence
// its prefix and suffix place (NBSP read as a space, as Chrome's accessibility value may show it).
// -> 'right' | 'wrong' | 'unread'.
export function selectionVerdict(row) {
  if (row.target === 'secure') return secureVerdict(row);
  const truth = truthOf(row);
  if (!truth) return 'unread';
  if (truth.outside) return 'wrong';
  const type = row.phrase.type ?? 'text', want = nbspAsSpace(row.phrase.text);
  const prefix = nbspAsSpace(row.phrase.prefix ?? ''), suffix = nbspAsSpace(row.phrase.suffix ?? '');
  const before = nbspAsSpace(truth.before ?? ''), after = nbspAsSpace(truth.after ?? '');
  if (type === 'text') return nbspAsSpace(truth.text) === want && before.endsWith(prefix) && after.startsWith(suffix) ? 'right' : 'wrong';
  if (!truth.collapsed) return 'wrong';
  return (type === 'cursor_before' ? after.startsWith(want + suffix) && before.endsWith(prefix) : before.endsWith(prefix + want) && after.startsWith(suffix)) ? 'right' : 'wrong';
}

// What the branch must answer where #214's design fixes it, on Chromium's rich text (Chrome for Testing and the
// Electron fixture, the ProseMirror and contenteditable editors): the rows its range space can hold, selected and
// confirmed by the read-back; the rows that end, or start, at a block break its ranges do not count, or end right
// before an inline image (no unit in its ranges either), refused (selectionNotSettable) before anything is written.
export const CHROMIUM_RICH = Object.freeze({lanes: ['chrome', 'electron'], targets: ['pm', 'ce', 'mini']});
export const CONFIRMED_IDS = Object.freeze(['bold', 'italic', 'listItem', 'callout', 'reported', 'afterCallout', 'code', 'ambiguous', 'nbsp', 'nbspSpan',
  'afterImage', 'nested', 'acrossBold', 'last', 'acrossBlocks', 'caretBefore', 'overlap']);
export const REFUSED_IDS = Object.freeze(['ordered', 'surrogate', 'hardBreak', 'caretAfter', 'fromBreak', 'beforeImage']);
// Whether a row's target holds the same selection after the call as before it (`domBefore`, web targets): what a
// refusal must leave. -> true | false | null when either side was not read.
export function selectionKept(row) {
  if (!row.domBefore) return null;
  const before = truthOf({...row, dom: row.domBefore}), after = truthOf(row);
  if (!before || !after) return null;
  return JSON.stringify(before) === JSON.stringify(after);
}
// The last round's rows, on every web lane: the second textarea's repeated word selected and confirmed (a textarea's
// write lands where written, so no occurrence rule holds it); the turning input refused as closed; and on Safari the
// small editor's "11" answered selectUnconfirmed (its write lands on the overlapping "11" a unit later, which reads the
// same: main, and the head before this round, answered ok over it).
// The occurrence rule's reading of each web target (`shiftGuard` in the read-back's record): a rich editor, whose write
// can land later than written, or a plain field, whose write lands where written.
export const SHIFT_GUARD = Object.freeze({pm: 'rich', ce: 'rich', mini: 'rich', input: 'plain', area: 'plain', area2: 'plain'});
export function expectedOf(row) {
  if (WEB_LANES.includes(row.lane) && row.target === 'area2') return 'confirmed';
  if (WEB_LANES.includes(row.lane) && row.target === 'secure') return 'closed';
  if (row.lane === 'safari' && row.target === 'mini' && row.phrase?.id === 'overlap') return 'unconfirmed';
  if (!CHROMIUM_RICH.lanes.includes(row.lane) || !CHROMIUM_RICH.targets.includes(row.target)) return null;
  if (CONFIRMED_IDS.includes(row.phrase?.id)) return 'confirmed';
  return REFUSED_IDS.includes(row.phrase?.id) ? 'refused' : null;
}

// ---- the verdict ----------------------------------------------------------------------------------------------------

export const allRows = report => [...(report?.rows ?? []), ...(report?.minimized ?? [])];
const key = r => `${r.lane}/${r.target}/${r.phrase?.id}`;
const checkOf = r => r.answer?.meta?.selectReadback?.check ?? null;
// One engine's rows tallied: answered ok over a wrong selection (a wrong success), selectUnconfirmed over a right one
// (a false unconfirmed), right rows confirmed by the read-back, and rows unread or failed by the harness.
export function tally(report) {
  const rows = allRows(report);
  const t = {rows: rows.length, ok: 0, right: 0, wrong: 0, unread: 0, wrongSuccess: 0, falseUnconfirmed: 0, unconfirmed: 0, refused: 0, falseRefused: 0, rightConfirmed: 0, rightNoted: 0, notFound: 0, harness: 0};
  t.secure = 0; t.secureClosed = 0;
  for (const r of rows) {
    if (r.problem) t.harness++;
    if (r.target === 'secure') { t.secure++; if (r.verdict === 'closed') t.secureClosed++; continue; }
    if (r.answer?.ok) t.ok++;
    if (r.verdict === 'right') t.right++; else if (r.verdict === 'wrong') t.wrong++; else t.unread++;
    if (r.answer?.ok && r.verdict === 'wrong') t.wrongSuccess++;
    if (r.answer?.errorName === 'selectUnconfirmed') { t.unconfirmed++; if (r.verdict === 'right') t.falseUnconfirmed++; }
    if (r.answer?.errorName === 'textNotFound') t.notFound++;
    if (r.answer?.errorName === 'selectionNotSettable') { t.refused++; if (r.verdict === 'right') t.falseRefused++; }
    if (r.answer?.ok && r.verdict === 'right') { if (checkOf(r) === 'confirmed') t.rightConfirmed++; else t.rightNoted++; }
  }
  return t;
}

// The gate's verdict over main's cells (the control) and this checkout's: main must answer ok over a wrong selection
// at least once (the defect the gate exists for, shown on the same runner); the branch never: each row it answers ok
// holds exactly the requested text or caret, confirmed by its read-back; it answers selectUnconfirmed over no right
// selection; every row main answered ok over a right selection the branch answers ok too; each row `expectedOf` names
// is answered as named; and the harness read every row of both. -> {pass, failures}.
export function verdict({main, branch, minReps = REPS}) {
  const failures = [];
  if (!main) failures.push('main\'s cells did not report');
  if (!branch) failures.push('the branch\'s cells did not report');
  if (!main || !branch) return {pass: false, failures};
  for (const [name, report] of [['main', main], ['branch', branch]]) {
    if (report.problem) failures.push(`${name}: ${report.problem}`);
    for (const [lane, record] of Object.entries(report.lanes ?? {})) if (record.problem || !record.done) failures.push(`${name}: lane ${lane} ${record.problem ?? 'did not finish'}`);
    for (const r of allRows(report)) if (r.problem || r.verdict === 'unread') failures.push(`${name}: ${key(r)} rep ${r.rep}: ${r.problem ?? 'the selection could not be read'}`);
    for (const r of allRows(report)) if (r.verdict === 'notTurned') failures.push(`${name}: ${key(r)} rep ${r.rep}: the page did not turn the input into a password field`);
  }
  if ((branch.reps ?? 0) < minReps) failures.push(`the branch ran ${branch.reps ?? 0} reps, ${minReps} required`);
  const m = tally(main), b = tally(branch);
  if (m.wrongSuccess === 0) failures.push('main answered ok over no wrong selection: the control did not show the defect');
  if (b.wrongSuccess > 0) failures.push(`the branch answered ok over ${b.wrongSuccess} wrong selections`);
  if (b.falseUnconfirmed > 0) failures.push(`the branch answered selectUnconfirmed over ${b.falseUnconfirmed} right selections`);
  if (b.falseRefused > 0) failures.push(`the branch refused ${b.falseRefused} selections the target then held right`);
  if (b.rightNoted > 0) failures.push(`the branch confirmed ${b.rightNoted} right selections only with a note (its read-back read nothing)`);
  const mainRight = new Set(allRows(main).filter(r => r.answer?.ok && r.verdict === 'right').map(key));
  for (const r of allRows(branch)) {
    if (mainRight.has(key(r)) && !r.answer?.ok) failures.push(`branch: ${key(r)} rep ${r.rep} answered ${r.answer?.errorName} where main selected it right`);
    if (r.answer?.ok && r.verdict === 'right' && checkOf(r) !== 'confirmed') failures.push(`branch: ${key(r)} rep ${r.rep} ok without a confirmed read-back`);
    const expected = expectedOf(r);
    if (expected === 'confirmed' && !(r.answer?.ok && r.verdict === 'right' && checkOf(r) === 'confirmed')) {
      failures.push(`branch: ${key(r)} rep ${r.rep} answered ${r.answer?.ok ? `ok (${checkOf(r)}, ${r.verdict})` : r.answer?.errorName} where a confirmed selection is due`);
    }
    if (expected === 'closed' && r.verdict !== 'closed') {
      failures.push(`branch: ${key(r)} rep ${r.rep} answered ${r.answer?.ok ? 'ok' : r.answer?.errorName} (${r.verdict}) where the closed-field refusal, quoting none of its text, is due`);
    }
    // Where the occurrence rule was judged (a Safari read-back confirmed by marker text), it ran in the rich editors only.
    const guard = r.answer?.meta?.selectReadback?.shiftGuard;
    if (guard && guard !== SHIFT_GUARD[r.target]) failures.push(`branch: ${key(r)} rep ${r.rep} judged the field ${guard}, not ${SHIFT_GUARD[r.target] ?? 'judged'}`);
    // Safari's rows the round is about carry the reading: the text area's plain, the small editor's rich (and in doubt).
    if (r.lane === 'safari' && r.target === 'area2' && r.answer?.ok && guard !== 'plain') failures.push(`branch: ${key(r)} rep ${r.rep} confirmed without the text area's plain reading (${guard ?? 'none'})`);
    if (r.lane === 'safari' && r.target === 'mini' && !(guard === 'rich' && checkOf(r) === 'indistinct')) {
      failures.push(`branch: ${key(r)} rep ${r.rep} not held in doubt by the rich editor's rule (${guard ?? 'none'}, ${checkOf(r)})`);
    }
    if (expected === 'unconfirmed' && r.answer?.errorName !== 'selectUnconfirmed') {
      failures.push(`branch: ${key(r)} rep ${r.rep} answered ${r.answer?.ok ? `ok (${r.verdict})` : r.answer?.errorName} where selectUnconfirmed is due (the write lands on the overlapping occurrence)`);
    }
    if (expected === 'refused' && r.answer?.errorName !== 'selectionNotSettable') {
      failures.push(`branch: ${key(r)} rep ${r.rep} answered ${r.answer?.ok ? 'ok' : r.answer?.errorName} where the block-break refusal is due`);
    }
    if (r.answer?.errorName === 'selectionNotSettable' && WEB_LANES.includes(r.lane) && r.target !== 'secure' && selectionKept(r) !== true) {
      failures.push(`branch: ${key(r)} rep ${r.rep} refused, but the editor's selection ${selectionKept(r) === false ? 'changed' : 'was not read before and after'}`);
    }
  }
  return {pass: failures.length === 0, failures, main: m, branch: b};
}

// select_text's wall time per call, p50 and p95: over every row it answered, over its successes, and its successes by
// lane (the comparable figure: an unconfirmed answer waits out the read-back's window).
export function cost(report) {
  const timed = allRows(report).filter(r => Number.isFinite(r.wallMs) && r.answer?.errorName !== 'harness');
  const of = rows => { const ms = rows.map(r => r.wallMs); return {n: ms.length, p50: percentile(ms, 50), p95: percentile(ms, 95)}; };
  const ok = timed.filter(r => r.answer?.ok);
  return {...of(timed), ok: of(ok), byLane: Object.fromEntries([...new Set(ok.map(r => r.lane))].map(lane => [lane, of(ok.filter(r => r.lane === lane))]))};
}

// ---- the stage ------------------------------------------------------------------------------------------------------

async function pageServer() {
  const replies = new Map(), loads = {}, streams = {};
  const pmRoot = process.env.SELECT_TEXT_PM;
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(PAGE);
      return;
    }
    const pm = /^\/pm\/([a-z-]+)\/dist\/index\.js$/.exec(url.pathname);
    if (request.method === 'GET' && pm && PM_PACKAGES.includes(pm[1])) {
      const file = pmRoot && join(pmRoot, 'node_modules', pm[1], 'dist', 'index.js');
      if (!file || !fs.existsSync(file)) { response.writeHead(404); response.end(); return; }
      response.writeHead(200, {'content-type': 'text/javascript; charset=utf-8'});
      response.end(fs.readFileSync(file));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/commands') {
      const lane = url.searchParams.get('lane');
      response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive'});
      response.write(': open\n\n');
      (streams[lane] ??= []).push(response);
      request.on('close', () => { streams[lane] = (streams[lane] ?? []).filter(r => r !== response); });
      return;
    }
    if (request.method === 'POST' && ['/reply', '/load'].includes(url.pathname)) {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 262_144) body += chunk; });
      request.on('end', () => {
        try {
          const e = JSON.parse(body);
          if (url.pathname === '/reply') replies.set(e.id, e);
          else loads[e.lane] = e;
        } catch {}
        response.writeHead(204);
        response.end();
      });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}/`;
  // A command to the lane's page, answered only by the document the lane loaded last (its id drawn at that load).
  const control = async (lane, op, args = {}) => {
    const to = (streams[lane] ?? []).at(-1), bound = loads[lane]?.doc;
    if (!to || !bound) throw new Error(`no bound document in ${lane}`);
    const id = randomBytes(6).toString('hex');
    to.write(`data: ${JSON.stringify({id, op, ...args})}\n\n`);
    const reply = await waitFor(() => replies.get(id), `${lane} did not answer ${op}`, 8_000);
    if (reply.doc !== bound) throw new Error(`${lane}'s reply came from another document than the one bound at load`);
    return reply.state;
  };
  return {url: base, loads, control,
    close: () => new Promise(resolve => { for (const list of Object.values(streams)) for (const r of list) r.end(); server.close(resolve); server.closeAllConnections(); })};
}

// An engine answer with its meta (bounded).
export async function answerOf(fn) {
  try {
    const {result} = await fn();
    return {ok: true, meta: result?.meta ?? null, note: typeof result?.note === 'string' ? result.note.slice(0, 300) : null};
  } catch (error) {
    // Whole enough for the fallback gate to read an answer's advice, which runs past 600 characters.
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 1500), meta: error?.meta ?? null};
  }
}

const activate = path => execFileSync('/usr/bin/open', ['-a', path], {stdio: 'ignore', timeout: 15_000});

export async function setStage(home, report, scratch) {
  report.versions = {macOS: execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim(),
    safari: execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', `${SAFARI_APP}/Contents/Info.plist`], {encoding: 'utf8'}).trim()};
  try {
    const pm = process.env.SELECT_TEXT_PM;
    if (pm) report.versions.prosemirror = Object.fromEntries(PM_PACKAGES.map(name => [name, JSON.parse(fs.readFileSync(join(pm, 'node_modules', name, 'package.json'), 'utf8')).version]));
  } catch {}
  const engine = engineFor(home);
  report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
  const server = await pageServer();
  try {
    typingAidsOff();
    const cache = name => join(process.env.RUNNER_TEMP ?? home, name);
    const placed = await placeChromeForTesting({cacheRoot: cache('select-text-cft-cache')});
    report.versions.chromeForTesting = placed.version;
    const built = buildElectronFixture({cacheRoot: cache('select-text-electron-cache')});
    report.versions.electron = built.electronVersion;
    const ax = compiled(AX_TOOL, cache('select-text-tools'));
    const tool = windowTool(scratch);
    const axCall = args => JSON.parse(execFileSync(ax, args.map(String), {encoding: 'utf8', timeout: 30_000}));
    return {engine, client: engine.client, server, chromePath: placed.appPath, electronPath: built.appPath, axCall, tool};
  } catch (error) {
    try { engine.client.close(); } catch {}
    await server.close();
    throw error;
  }
}

// The person's TextEdit showing the document as rich text (textutil's RTF of the page's HTML), in front.
export async function personsTextEdit(home) {
  const dir = process.env.RUNNER_TEMP ?? home;
  const html = join(dir, 'select-text-doc.html'), rtf = join(dir, 'select-text-doc.rtf');
  if (!fs.existsSync(rtf)) {
    fs.writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"></head><body>${DOC_HTML}</body></html>`);
    execFileSync('/usr/bin/textutil', ['-convert', 'rtf', '-output', rtf, html], {stdio: 'ignore', timeout: 30_000});
  }
  execFileSync('/usr/bin/open', ['-a', 'TextEdit', rtf], {stdio: 'ignore', timeout: 15_000});
  const pid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
  await sleep(1_500);
  const front = async () => {
    if (frontmostProcess()?.pid === pid) return;
    activate(TEXTEDIT_APP);
    await waitFor(() => frontmostProcess()?.pid === pid, 'TextEdit did not come back to the front', 10_000);
    await sleep(400);
  };
  return {pid, front, path: TEXTEDIT_APP};
}

export async function launchLane(label, s, scratch, person) {
  const url = `${s.server.url}?lane=${label}`;
  let bundleId, path, launch;
  if (label === 'chrome') {
    bundleId = CHROME_FOR_TESTING_BUNDLE_ID; path = s.chromePath;
    launch = () => {
      const dir = join(scratch, 'profile-chrome');
      fs.mkdirSync(join(dir, 'Default'), {recursive: true, mode: 0o700});
      fs.writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
      const args = chromeArgs({userDataDir: dir, url, placement: CHROME_FRAME});
      args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', path, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
    };
  } else if (label === 'safari') {
    // The engine binds an app by its bundle's real path: /Applications/Safari.app is a link into the cryptex.
    bundleId = SAFARI_BUNDLE_ID; path = fs.realpathSync(SAFARI_APP);
    launch = () => execFileSync('/usr/bin/open', ['-g', '-a', SAFARI_APP, url], {stdio: 'ignore', timeout: 30_000});
  } else {
    bundleId = FIXTURE_BUNDLE_ID; path = s.electronPath;
    launch = () => {
      const dir = join(scratch, `profile-${label}`);
      fs.mkdirSync(dir, {recursive: true, mode: 0o700});
      const b = ELECTRON_BOUNDS;
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', path, '--args', `--cua-fixture-user-data=${dir}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
        `--cua-fixture-url=${url}`, FOCUS_SWITCH], {stdio: 'ignore', timeout: 30_000});
    };
  }
  const before = new Set(runningApps(bundleId).map(a => a.pid));
  delete s.server.loads[label];
  launch();
  const load = await waitFor(() => s.server.loads[label], `the page did not load in ${label}`, 180_000);
  const pid = await waitFor(() => runningApps(bundleId).map(a => a.pid).find(p => !before.has(p)) ?? runningApps(bundleId)[0]?.pid, `${label} did not register`);
  activate(path);
  await waitFor(() => frontmostProcess()?.pid === pid, `${label} did not come to the front once`, 15_000);
  await sleep(1_000);
  const front = FRONT_LANES.includes(label);
  if (!front) await person.front();
  const lane = {label, path, pid, bundleId, web: true, front, pm: load.pm === true, pmError: load.pmError ?? null};
  const warm = await answerOf(() => s.client.execute('get_app_state', {app: path, includeScreenshot: false}));
  lane.warm = warm.ok ? 'ok' : `${warm.errorName}: ${warm.message}`;
  await sleep(1_000);
  return lane;
}

// A front lane's app in front again before a row (it stays there unless something took the front).
export async function laneFront(lane) {
  if (frontmostProcess()?.pid === lane.pid) return;
  activate(lane.path);
  await waitFor(() => frontmostProcess()?.pid === lane.pid, `${lane.label} did not come back to the front`, 10_000);
  await sleep(300);
}

export async function quitLane(lane) {
  if (lane.bundleId === SAFARI_BUNDLE_ID) {
    try { execFileSync('/usr/bin/osascript', ['-e', 'tell application "Safari" to quit'], {stdio: 'ignore', timeout: 20_000}); } catch {}
    if (await until(() => !runningApps(lane.bundleId).some(a => a.pid === lane.pid), 15_000)) { await sleep(500); return; }
  }
  try { process.kill(lane.pid, 'SIGTERM'); } catch {}
  if (!await until(() => !runningApps(lane.bundleId).some(a => a.pid === lane.pid), 20_000)) {
    try { process.kill(lane.pid, 'SIGKILL'); } catch {}
    await until(() => !runningApps(lane.bundleId).some(a => a.pid === lane.pid), 10_000);
  }
  await sleep(500);
}

const nodesOf = shot => (Array.isArray(shot?.nodes) ? shot.nodes : []);
export async function observe(s, lane, screenshots = null) {
  const {result} = await s.client.execute('get_app_state', screenshots ? {app: lane.path, includeScreenshot: true, outputDirectory: screenshots} : {app: lane.path, includeScreenshot: false});
  return result;
}
export function findNode(shot, target) {
  const {label} = TARGETS[target];
  return nodesOf(shot).find(n => ['AXTextArea', 'AXTextField'].includes(n.role) && (!label || n.title === label || n.description === label)) ?? null;
}
const trailerOf = shot => ({selectedText: shot?.selectedText ?? null, focused: shot?.focused ?? null, focusRead: shot?.timings?.focusRead ?? null});

// One select_text row: the page reset (a web lane), the element observed, select_text, then the four readings.
async function selectRow(s, lane, row, {person}) {
  try {
    if (lane.web) { await s.server.control(lane.label, 'reset', {which: row.target}); await sleep(300); }
    if (lane.front) await laneFront(lane); else if (person) await person.front();
    const shot = await observe(s, lane);
    const node = findNode(shot, row.target);
    if (!node) throw new Error(`the observation shows no ${row.target}`);
    row.observedRole = node.role;
    const p = row.phrase, args = {app: lane.path, element: node.token, text: p.text};
    if (p.prefix) args.prefix = p.prefix;
    if (p.suffix) args.suffix = p.suffix;
    if (p.type) args.selection_type = p.type;
    // What the editor holds selected before the call, so a refusal can be held to leaving it so.
    if (lane.web) row.domBefore = await s.server.control(lane.label, 'state', {which: row.target});
    const t0 = Date.now();
    row.answer = await answerOf(() => s.client.execute('select_text', args, {lineage: shot.lineage}));
    row.wallMs = Date.now() - t0;
    await sleep(250);
    // The turning input is a password field now: the harness reads none of it, only the page's type and offsets.
    if (row.target !== 'secure') row.ax = s.axCall(['read', lane.pid, TARGETS[row.target].locator]);
    if (lane.web) row.dom = await s.server.control(lane.label, 'state', {which: row.target});
    row.trailer = trailerOf(await observe(s, lane));
    if (row.target !== 'secure') row.engineRange = engineRange(p, {value: row.ax?.value, attributed: row.ax?.attributed, role: row.ax?.role});
    row.verdict = selectionVerdict(row);
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
    row.verdict ??= 'unread';
    row.answer ??= {ok: false, errorName: 'harness'};
  }
  return row;
}

// The root-cause sweep: AXSelectedTextRange (i, 1) written by the harness at every offset of the target's value, and
// what the DOM then holds selected, beside the value's own unit there.
async function sweep(s, lane, target) {
  await s.server.control(lane.label, 'reset', {which: target});
  await sleep(300);
  const rest = s.axCall(['read', lane.pid, TARGETS[target].locator]);
  const value = rest.value ?? '';
  const points = [];
  for (let i = 0; i < value.length; i++) {
    const ax = s.axCall(['select', lane.pid, TARGETS[target].locator, i, 1, 60]);
    const dom = await s.server.control(lane.label, 'state', {which: target});
    const t = target === 'pm' && dom.pm ? dom.pm.text : dom.domText;
    points.push({i, unit: value[i], axText: ax.selectedText ?? null, rangeString: ax.rangeString ?? null, readRange: ax.selectedRange ?? null, dom: t ?? null,
      domOffset: dom.offset ?? null, pmFrom: dom.pm?.from ?? null, written: ax.written});
  }
  return {lane: lane.label, target, valueLength: value.length, points};
}

// The minimized case (#194's): TextEdit's window minimized, select_text by a token taken before, the element's own
// selection read by the harness, the application's focused element read as the trailer reads it, and the trailer.
async function minimizedRows(s, person, report, reps) {
  const lane = {label: 'textedit', path: TEXTEDIT_APP, pid: person.pid, web: false};
  const out = [];
  for (let rep = 0; rep < reps; rep++) {
    for (const phrase of [DOC_PHRASES.find(p => p.id === 'reported'), DOC_PHRASES.find(p => p.id === 'afterCallout')]) {
      const row = {lane: 'textedit-minimized', target: 'document', phrase, rep};
      try {
        await person.front();
        const shot = await observe(s, lane);
        const node = findNode(shot, 'document');
        if (!node) throw new Error('TextEdit shows no AXTextArea');
        row.minimize = s.tool.call(['minimize', person.pid, 'true']);
        await until(() => (s.tool.call(['info', person.pid]).windows ?? []).some(w => w.minimized), 8_000);
        await sleep(600);
        const args = {app: TEXTEDIT_APP, element: node.token, text: phrase.text};
        const t0 = Date.now();
        row.answer = await answerOf(() => s.client.execute('select_text', args, {lineage: shot.lineage}));
        row.wallMs = Date.now() - t0;
        await sleep(250);
        row.ax = s.axCall(['read', person.pid, 'role:AXTextArea']);
        row.focus = s.axCall(['focus', person.pid]);
        row.trailer = trailerOf(await observe(s, lane));
        row.engineRange = engineRange(phrase, {value: row.ax?.value, attributed: row.ax?.attributed, role: row.ax?.role});
        row.verdict = selectionVerdict({...row, lane: 'textedit'});
      } catch (error) {
        row.problem = String(error.message).slice(0, 300);
        row.verdict ??= 'unread';
        row.answer ??= {ok: false, errorName: 'harness'};
      } finally {
        try { s.tool.call(['minimize', person.pid, 'false']); } catch {}
        await sleep(800);
      }
      out.push(row);
      log(row);
    }
  }
  return out;
}

const log = row => process.stdout.write(`${JSON.stringify({lane: row.lane, target: row.target, id: row.phrase?.id, rep: row.rep, verdict: row.verdict, ok: row.answer?.ok,
  error: row.answer?.errorName ?? null, check: row.answer?.meta?.selectReadback?.check ?? null, guard: row.answer?.meta?.selectReadback?.shiftGuard ?? null, wallMs: row.wallMs ?? null, axSelected: row.ax?.selectedText ?? null, range: row.ax?.selectedRange ?? null,
  engineRange: row.engineRange ?? null, dom: row.dom?.pm?.text ?? row.dom?.domText ?? null, problem: row.problem ?? null})}\n`);

// Runs `each(lane)` for every lane, one web app at a time.
async function eachLane(s, scratch, person, report, each) {
  report.lanes = {};
  for (const label of LANES) {
    const record = report.lanes[label] = {};
    let lane = null;
    try {
      lane = label === 'textedit' ? {label, path: TEXTEDIT_APP, pid: person.pid, bundleId: TEXTEDIT_BUNDLE_ID, web: false} : await launchLane(label, s, scratch, person);
      Object.assign(record, {warm: lane.warm ?? null, pm: lane.pm ?? null, pmError: lane.pmError ?? null});
      await each(lane, record);
    } catch (error) {
      record.problem = String(error.message).slice(0, 300);
    } finally {
      if (lane?.web) await quitLane(lane);
    }
  }
}

async function rows(s, lane, person, reps, into) {
  for (let rep = 0; rep < reps; rep++) {
    for (const target of targetsOf(lane.label)) {
      for (const phrase of TARGETS[target].phrases) {
        const row = await selectRow(s, lane, {lane: lane.label, target, phrase, rep}, {person: lane.web ? person : null});
        into.push(row);
        log(row);
      }
    }
  }
}

async function probe(s, scratch, person, report) {
  report.rows = [];
  report.rest = [];
  report.sweeps = [];
  await eachLane(s, scratch, person, report, async (lane, record) => {
    for (const target of targetsOf(lane.label)) {
      if (lane.web) { await s.server.control(lane.label, 'reset', {which: target}); await sleep(300); }
      const ax = s.axCall(['read', lane.pid, TARGETS[target].locator]);
      const ranged = s.axCall(['ranged', lane.pid, TARGETS[target].locator]);
      const dom = lane.web ? await s.server.control(lane.label, 'state', {which: target}) : null;
      report.rest.push({lane: lane.label, target, ax, ranged, dom});
    }
    await rows(s, lane, person, 1, report.rows);
    if (lane.web) for (const target of ['pm', 'ce']) report.sweeps.push(await sweep(s, lane, target));
    record.done = true;
  });
  report.minimized = await minimizedRows(s, person, report, 1);
}

const unitsBrief = u => ({value: u?.valueLength ?? null, chars: u?.numberOfCharacters ?? null, markerLength: u?.markerLength ?? null, markerText: u?.markerTextLength ?? null,
  same: u?.markerTextIsValue ?? null, end: u?.endIndex ?? null, focused: u?.focused ?? null, range: u?.selectedRange ?? null, line: u?.insertionLine ?? null,
  errors: [u?.markersError, u?.markerLengthError, u?.markerTextError, u?.endIndexError], children: (u?.children ?? []).map(c => `${c.role}/${c.dom}/${c.editableAncestor ? (c.editableAncestor.self ? 'self' : c.editableAncestor.role) : '-'}/${c.children}`)});
// The attrs probe (#214's last round): every web target's attributes at rest, by the harness's own reads (`attrs`:
// what tells a WebKit page's text area from its contenteditable), then REPS select_text rows on the targets the round
// added, on this checkout's engine.
async function attrsProbe(s, scratch, person, report, reps) {
  report.attrs = [];
  report.rows = [];
  report.lanes = {};
  for (const label of ['safari', 'electron']) {
    const record = report.lanes[label] = {};
    let lane = null;
    try {
      lane = await launchLane(label, s, scratch, person);
      for (const target of targetsOf(label)) {
        await s.server.control(label, 'reset', {which: target});
        await sleep(300);
        report.attrs.push({lane: label, target, attrs: s.axCall(['attrs', lane.pid, TARGETS[target].locator])});
      }
      // The text-marker space against the value, at rest and as the read-back meets it: after select_text's own
      // selection of the target's first phrase.
      for (const target of targetsOf(label).filter(t => t !== 'secure')) {
        await s.server.control(label, 'reset', {which: target});
        await sleep(300);
        const rest = s.axCall(['units', lane.pid, TARGETS[target].locator]);
        const row = await selectRow(s, lane, {lane: label, target, phrase: TARGETS[target].phrases[0], rep: -1}, {person: lane.web ? person : null});
        const selected = s.axCall(['units', lane.pid, TARGETS[target].locator]);
        report.units = [...(report.units ?? []), {lane: label, target, rest, selected, answer: row.answer?.ok ? 'ok' : row.answer?.errorName, verdict: row.verdict}];
        process.stdout.write(`${JSON.stringify({units: true, lane: label, target, rest: unitsBrief(rest), selected: unitsBrief(selected), answer: row.answer?.ok ? 'ok' : row.answer?.errorName})}\n`);
      }
      for (let rep = 0; rep < reps; rep++) {
        for (const target of ['mini', 'area2', 'secure', 'area', 'ce']) {
          for (const phrase of TARGETS[target].phrases.slice(0, target === 'ce' ? 2 : undefined)) {
            const row = await selectRow(s, lane, {lane: label, target, phrase, rep}, {person: lane.web ? person : null});
            report.rows.push(row);
            log(row);
          }
        }
      }
      record.done = true;
    } catch (error) {
      record.problem = String(error.message).slice(0, 300);
    } finally {
      if (lane?.web) await quitLane(lane);
    }
  }
}

async function cells(s, scratch, person, report, reps) {
  report.reps = reps;
  report.rows = [];
  await eachLane(s, scratch, person, report, async (lane, record) => { await rows(s, lane, person, reps, report.rows); record.done = true; });
  report.minimized = await minimizedRows(s, person, report, reps);
}

// ---- the report -----------------------------------------------------------------------------------------------------

// A value for the report, its no-break spaces, object characters and other invisible units escaped.
const q = v => (v === null || v === undefined ? '-' : JSON.stringify(v).replace(/[\u00A0\u200B-\u200F\u2028\u2029\uFEFF\uFFFC]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
export const percentile = (list, p) => {
  const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : null;
};

// Where the value, the attributed string and the DOM's text part: the first unit at which each pair differs.
export function firstDifference(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i === a.length && i === b.length ? null : {at: i, a: a.slice(Math.max(0, i - 8), i + 12), b: b.slice(Math.max(0, i - 8), i + 12), lengths: [a.length, b.length]};
}

export function render(report) {
  const lines = [`# select-text (#214): ${report.result}`, ''];
  for (const [k, v] of Object.entries(report.versions ?? {})) lines.push(`- ${k}: ${v}`);
  if (report.engine) lines.push(`- engine: ${report.engine.engineVersion} build ${String(report.engine.build).slice(0, 12)}`);
  if (report.label) lines.push(`- label: ${report.label}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [lane, r] of Object.entries(report.lanes ?? {})) lines.push(`- ${lane}: ${JSON.stringify(r)}`);
  for (const r of report.rest ?? []) {
    lines.push('', `## At rest: ${r.lane}/${r.target}`, '');
    lines.push(`- role ${q(r.ax?.role)}, value length ${q(r.ax?.valueLength)}, AXNumberOfCharacters ${q(r.ax?.numberOfCharacters)}, attributed length ${q(r.ax?.attributed?.length)}, attributed error ${q(r.ax?.attributedError)}`);
    lines.push(`- value: ${q(r.ax?.value)}`);
    lines.push(`- attributed: ${q(r.ax?.attributed?.string)}`);
    lines.push(`- value vs attributed: ${q(firstDifference(r.ax?.value, r.ax?.attributed?.string))}`);
    lines.push(`- runs: ${q((r.ax?.attributed?.runs ?? []).map(x => `${x.location}+${x.length} ${x.font ?? ''}${x.keys.includes('AXAttachment') ? ' attachment' : ''}`))}`);
    lines.push(`- range space: AXStringForRange (0, value length) error ${q(r.ranged?.wholeError)}, its longest prefix ${q(r.ranged?.length)} units, AXVisibleCharacterRange ${q(r.ranged?.visible)}`);
    lines.push(`- range-space text: ${q(r.ranged?.text)}`);
    lines.push(`- value vs range space: ${q(firstDifference(r.ax?.value, r.ranged?.text))}`);
    const md = r.ax?.attributed ? markdownMapped(r.ax.attributed.string, r.ax.attributed.runs) : null;
    lines.push(`- markdown: ${q(md?.text ?? null)}`);
    if (r.dom?.pm) lines.push(`- dom: ${q(r.dom)}`);
  }
  for (const a of report.attrs ?? []) {
    const x = a.attrs ?? {}, at = {...(x.unlisted ?? {}), ...(x.attributes ?? {})};
    lines.push('', `## Attributes: ${a.lane}/${a.target}`, '');
    lines.push(`- role ${q(at.AXRole)}, subrole ${q(at.AXSubrole)}, role description ${q(at.AXRoleDescription)}, children ${q(x.children)}`);
    for (const k of ['AXEditableAncestor', 'AXHighestEditableAncestor', 'AXFocusableAncestor', 'AXDOMClassList', 'AXDOMIdentifier', 'AXInsertionPointLineNumber',
      'AXPlaceholderValue', 'AXValueAutofillAvailable', 'AXAutocompleteValue', 'AXIsMultiline', 'AXEditable', 'AXRequired', 'AXInvalid']) lines.push(`- ${k}: ${q(at[k])}`);
    lines.push(`- ancestors: ${q(x.ancestors)}`);
    lines.push(`- names: ${q(x.names)}`);
    lines.push(`- parameterized: ${q(x.parameterized)}`);
    lines.push(`- all: ${q(x.attributes)}`);
  }
  const all = [...(report.rows ?? []), ...(report.minimized ?? [])];
  if (all.length) {
    lines.push('', '## Rows', '', '| lane | target | phrase | rep | answer | verdict | ms | engine range (via) | AXSelectedTextRange | AXSelectedText | AXStringForRange | marker | DOM | trailer |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of all) {
      const er = r.engineRange?.range ? `${r.engineRange.range.location}+${r.engineRange.range.length} (${r.engineRange.via})` : '-';
      const sr = r.ax?.selectedRange ? `${r.ax.selectedRange.location}+${r.ax.selectedRange.length}` : '-';
      const dom = r.dom ? (r.dom.pm ? `${q(r.dom.pm.text)} [${r.dom.pm.from},${r.dom.pm.to}]` : q(r.dom.domText)) : '-';
      const rb = r.answer?.meta?.selectReadback;
      lines.push(`| ${r.lane} | ${r.target} | ${r.phrase?.id} | ${r.rep} | ${r.answer?.ok ? 'ok' : r.answer?.errorName}${rb ? ` ${rb.check}${rb.shiftGuard ? `/${rb.shiftGuard}` : ''} ${rb.written.location}+${rb.written.length}${rb.valueRange ? ` from ${rb.valueRange.location}` : ''} ${rb.reads}r ${rb.ms}ms` : ''} | ${r.verdict} | ${q(r.wallMs)} | ${er} | ${sr} | ${q(r.ax?.selectedText)} | ${q(r.ax?.rangeString)} | ${q(r.ax?.markerText)} | ${dom} | ${q(r.trailer?.selectedText)} ${q(r.trailer?.focusRead)} |`);
    }
    const wrongOk = all.filter(r => r.answer?.ok && r.verdict === 'wrong');
    lines.push('', `## Wrong successes: ${wrongOk.length} of ${all.filter(r => r.answer?.ok).length} successes`);
    for (const r of wrongOk) lines.push(`- ${r.lane}/${r.target} ${r.phrase.id} rep ${r.rep}: truth ${q(truthOf(r.lane === 'textedit-minimized' ? {...r, lane: 'textedit'} : r))}`);
    lines.push('', `## Problems`);
    for (const r of all.filter(x => x.problem)) lines.push(`- ${r.lane}/${r.target} ${r.phrase?.id} rep ${r.rep}: ${r.problem}`);
    for (const r of all.filter(x => !x.answer?.ok && x.answer?.message)) lines.push(`- ${r.lane}/${r.target} ${r.phrase?.id} rep ${r.rep}: ${r.answer.errorName}: ${r.answer.message}`);
    const ms = all.filter(r => Number.isFinite(r.wallMs)).map(r => r.wallMs);
    lines.push('', `## select_text wall time: n ${ms.length}, p50 ${q(percentile(ms, 50))} ms, p95 ${q(percentile(ms, 95))} ms`);
  }
  for (const sw of report.sweeps ?? []) {
    const off = sw.points.filter(p => p.dom !== p.unit);
    lines.push('', `## Sweep ${sw.lane}/${sw.target}: ${sw.valueLength} offsets, ${off.length} where the DOM's selected text is not the value's unit there`, '');
    lines.push(`- ${sw.points.map(p => `${p.i}:${q(p.unit)}>${q(p.dom)}${p.axText !== p.unit ? `/ax${q(p.axText)}` : ''}${p.readRange && p.readRange.location !== p.i ? `/r${p.readRange.location}` : ''}`).join(' ')}`);
  }
  if (report.failures?.length) {
    lines.push('', `## Verdict failures (${report.failures.length})`);
    for (const f of report.failures.slice(0, 120)) lines.push(`- ${f}`);
  }
  return `${lines.join('\n')}\n`;
}

async function phase(mode, values) {
  assertGithubHosted(process.env, process.platform, 'the select-text gate');
  const {scratch, home, report, finish} = stage({name: `select-text-${mode}${values.label ? `-${values.label}` : ''}`, issue: 214, out: values.out});
  report.label = values.label ?? null;
  let s = null;
  try {
    s = await setStage(home, report, scratch);
    const person = await personsTextEdit(home);
    const t0 = Date.now();
    if (mode === 'probe') await probe(s, scratch, person, report);
    else if (mode === 'attrs') await attrsProbe(s, scratch, person, report, values.reps ? Number(values.reps) : REPS);
    else await cells(s, scratch, person, report, values.reps ? Number(values.reps) : REPS);
    report.elapsedMs = Date.now() - t0;
    return finish(0, render);
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 900);
    return finish(2, render);
  } finally {
    try { s?.engine.client.close(); } catch {}
    stopEngine();
    try { await s?.server.close(); } catch {}
  }
}

// The cells of main's engine and this checkout's, judged (`verdict`), with select_text's cost on each.
function judge(out) {
  const read = dir => { try { return JSON.parse(fs.readFileSync(join(out, dir, 'report.json'), 'utf8')); } catch { return null; } };
  const main = read('cells-main'), branch = read('cells-branch');
  const judged = verdict({main, branch});
  const report = {cell: 'select-text', issue: 214, versions: branch?.versions ?? main?.versions, engine: branch?.engine, mainEngine: main?.engine ?? null,
    reps: {main: main?.reps ?? null, branch: branch?.reps ?? null}, tally: {main: main ? tally(main) : null, branch: branch ? tally(branch) : null},
    cost: {main: main ? cost(main) : null, branch: branch ? cost(branch) : null}, failures: judged.failures,
    rows: allRows(branch), mainWrongSuccesses: allRows(main).filter(r => r.answer?.ok && r.verdict === 'wrong').map(r => ({key: key(r), rep: r.rep, truth: truthOf(r.lane === 'textedit-minimized' ? {...r, lane: 'textedit'} : r)}))};
  report.result = judged.pass ? 'PASS' : 'FAIL';
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  const lines = [`# select-text (#214) verdict: ${report.result}`, '', `- main engine: ${q(main?.engine)}`, `- branch engine: ${q(branch?.engine)}`, `- reps: ${q(report.reps)}`,
    `- main: ${q(report.tally.main)}`, `- branch: ${q(report.tally.branch)}`, `- select_text wall ms, main: ${q(report.cost.main)}`, `- select_text wall ms, branch: ${q(report.cost.branch)}`,
    '', `## main's wrong successes (${report.mainWrongSuccesses.length})`, ...report.mainWrongSuccesses.slice(0, 60).map(w => `- ${w.key} rep ${w.rep}: ${q(w.truth)}`),
    '', `## Failures (${judged.failures.length})`, ...judged.failures.slice(0, 120).map(f => `- ${f}`), ''];
  fs.writeFileSync(join(out, 'report.md'), lines.join('\n'));
  process.stdout.write(lines.join('\n'));
  return judged.pass ? 0 : 1;
}

export async function main(argv = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {out: {type: 'string'}, label: {type: 'string'}, reps: {type: 'string'}}});
  const mode = positionals[0];
  if (!['probe', 'attrs', 'cells', 'judge'].includes(mode) || !values.out) {
    console.error('usage: select-text-hosted.mjs probe|attrs|cells|judge --out <dir> [--label <name>] [--reps <n>]');
    return 2;
  }
  if (mode === 'judge') return judge(values.out);
  return phase(mode, values);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
