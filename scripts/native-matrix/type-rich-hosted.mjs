#!/usr/bin/env node
// #716's and #719's type_text rows on #214's stage (./select-text-hosted.mjs: its loopback page, Chrome for Testing, the Electron
// fixture, Safari, the person's TextEdit as the cover), on a GitHub-hosted macOS runner (ci-kit gate `type-rich`,
// dispatch only, through ./type-rich-gate.sh), after an engine is built and approved in a disposable home that is $HOME.
//
// type_text's read-back compares the field's AXValue with what it held before, its AXSelectedTextRange replaced by the
// text. Chromium's rich text counts that range in units its value does not (no unit for a block break or an inline
// image, which AXValue shows as line breaks), and Safari's in units of its own: past the first block both answered
// typeUnconfirmed over text typed exactly (#214's fallback gate, runs 49988018867 and 50046734893). #716 placed
// Chromium's range in its value's units; #719 places Safari's selection there by the field's own text markers, for a
// plain request only (a concealed one keeps its read-back, which asks no marker).
//
//   probe   every way each lane's rich text tells where its selection lies (./select-text-ax.swift `caret`), at the
//           places the page sets its DOM selection, before and after a type_text: the reading the fix is built on
//           (run 50520748852).
//   cells   --label <name>: the gate's rows (`CELLS`, `CONTROLS`), REPS of each in Chrome for Testing in front, and in
//           the Electron fixture and Safari in front and behind the person's TextEdit: the page sets the DOM selection in
//           either rich editor (or a plain control), its editor in a wrong mode where the row names one, and type_text
//           types the row's text; each row is judged by the editor's own text after it (`cellTruth`), never by the
//           engine's answer.
//   judge   the gate's verdict over the cells of main's engine and this checkout's (`cellsVerdict`), with the
//           read-back's time on each. Main is the control: its Safari rows past the first block show the fault, and
//           this checkout's Chromium rows and concealed rows must answer as main's do.
//
//   node scripts/native-matrix/type-rich-hosted.mjs probe|cells|judge --out <dir> [--label <name>] [--reps <n>]
// Writes <dir>/report.json and report.md (printed to the job log too). Exit 0 PASS, 1 FAIL, 2 the stage failed.
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {sleep, stage, stopEngine} from './focus-space-stage.mjs';
import {TARGETS, answerOf, laneFront, launchLane, personsTextEdit, quitLane, setStage} from './select-text-hosted.mjs';

export const MARKER = 'XQ';
const end = want => ({want, edge: 'end'}), start = want => ({want, edge: 'start'});
// The probe's places in the document both editors hold (a caret where `to` is not given), each named by text, each edge
// at a character: a place at a block break is the end of the block before it or the start of the one after, as named.
export const PROBE_PLACES = Object.freeze([
  {id: 'firstMid', from: end('Quarterly')},
  {id: 'firstEnd', from: end('Quarterly plan')},
  {id: 'secondStart', from: start('We keep')},
  {id: 'laterMid', from: end('no new')},
  {id: 'blockEnd', from: end('flat.')},
  {id: 'blockStart', from: start('Then')},
  {id: 'listMid', from: end('First item')},
  {id: 'listEnd', from: end('alpha step')},
  {id: 'listStart', from: start('beta step')},
  {id: 'beforeImage', from: end('Logo ')},
  {id: 'afterImage', from: start(' after image')},
  {id: 'afterBr', from: start('line two')},
  {id: 'afterSurrogate', from: end('\u{1F44D}\u{1F3FD}')},
  {id: 'docEnd', from: end('ends here.')},
  {id: 'selMid', from: start('italic'), to: end('italic')},
  {id: 'selToEnd', from: start('beta step'), to: end('beta step')},
  {id: 'selFromBreak', from: end('flat.'), to: end('Then')},
  {id: 'selAcross', from: start('budget'), to: end('Then we')},
  {id: 'returnTyped', from: end('no new'), text: 'X\nQ'},
]);
export const PROBE_LANES = Object.freeze(['chrome', 'electron', 'safari']);

// ---- the gate's rows ----------------------------------------------------------------------------------------------------

export const REPS = 3;
// Where each lane is typed into: a Chrome for Testing page behind another window takes no typing (#214's fallback gate:
// 0 of 114), so Chrome runs in front only.
export const PLACEMENTS = Object.freeze([['chrome', 'front'], ['electron', 'front'], ['electron', 'covered'], ['safari', 'front'], ['safari', 'covered']]);
const PLACE = Object.fromEntries(PROBE_PLACES.map(p => [p.id, p]));
// The rows in both rich editors: a place (`PROBE_PLACES`), the text typed (the marker unless named), and a wrong mode
// (the page's `wrongInput`) for the rows whose text must come out wrong. `firstMid` lies in the first block, where both
// spaces count alike. `returnTyped` is wrong in ProseMirror, whose page binds no keymap and so drops the Return; right in
// the plain editor. `returnSel` types an ending Return over a selection to a block's end: dropped in ProseMirror, it
// reads in Chromium as the right result of the break taken with the selection, and right, as a doubled Return's with it
// taken, so Chromium answers typeUnconfirmed whatever the editor did (`unsure`). `unobservable` names the rows whose
// right result a wrong one reads as in Safari past the first block, value and caret alike, so that Safari answers
// typeUnconfirmed (`selectionUnplaced`) whatever the editor did (#719's high review, items 1 and 2): text typed right
// before or right after an image (an editor that took the image reads the same, value and AX range, which counts an
// image as nothing), and an ending Return before a break (a hard break with
// the placeholder `<br>` a browser pads it with reads as the new paragraph). `residual` names the rows the fix cannot
// tell (the field reports one offset either side of a break).
export const CELLS = Object.freeze([
  {id: 'firstMid'}, {id: 'laterMid'}, {id: 'blockEnd'}, {id: 'blockStart'}, {id: 'listEnd'}, {id: 'beforeImage', unobservable: true}, {id: 'afterImage', unobservable: true},
  {id: 'afterBr'}, {id: 'docEnd'}, {id: 'selMid'}, {id: 'selToEnd'}, {id: 'selFromBreak'}, {id: 'selAcross'},
  {id: 'returnTyped', place: 'laterMid', text: 'X\nQ'},
  {id: 'returnSel', from: start('flat.'), to: end('flat.'), text: 'XQ\n', unsure: true, unobservable: true},
  {id: 'emojiTyped', place: 'afterSurrogate', text: '\u{1F44D}\u{1F3FD}'},
  {id: 'dropLater', place: 'laterMid', wrong: 'drop'},
  {id: 'dropEnd', place: 'docEnd', wrong: 'drop'},
  {id: 'swapBlockEnd', place: 'blockEnd', wrong: 'swap'},
  {id: 'extraSel', place: 'selMid', wrong: 'extra'},
  {id: 'elsewhere', place: 'blockStart', wrong: 'elsewhere'},
  {id: 'otherSideEnd', place: 'blockEnd', wrong: 'otherSide', residual: true},
  {id: 'otherSideStart', place: 'blockStart', wrong: 'otherSide', residual: true},
  // #719's fifth condition: a concealed request (type_text's `concealed`, as the wrapper sends a secret) never takes the
  // marker path, so it answers as main's engine does, and its record names no marker read.
  {id: 'secretLater', place: 'laterMid', concealed: true},
  {id: 'secretSel', place: 'selMid', concealed: true},
  // A Return typed in the first block, where no marker is asked: main's read-back, unchanged (run 50686195573: confirmed
  // in the plain editor, dropped and unconfirmed in ProseMirror, on both engines).
  {id: 'returnFirst', place: 'firstMid', text: 'X\nQ'},
  // #742's live rows, in the plain editor, each holding a document of its own (`doc`), typed right and with the page's
  // `late` mode putting the text past the image right after the caret, where Safari's value reads the same.
  // `divImage*` is #742's own shape (the page's DIVS_IMAGE_HTML; the Safari fake's `divs beforeImage`: one break per
  // line, a list, so the markers place the selection), in Safari only. `evened*` is another (the page's EVENED_HTML: two
  // paragraphs, an image before the caret the fake has evening out the doubled break), which does not even out live:
  // Safari's range counts the images as nothing there. Main's answer in Safari is pinned to what it was seen to answer
  // (`mainWants`; run 50736702258: ok on both landings of #742's own shape, so #742 shows live, and selectionUnplaced,
  // `later`, on both of the evened one), a late row's only where the page's DOM shows the late landing (`cellsVerdict`);
  // the branch answers typeUnconfirmed on each and never confirms a late landing. Each records Safari's reading of the
  // field before and after the typing (`axReads`), which must be read. Chromium reports one offset either side of an
  // image, so its evened late rows are reported only, as `otherSide`'s are.
  {id: 'evenedImage', from: end('mid'), doc: 'evened', targets: ['ce'], unobservable: true, axReads: true, mainWants: 'typeUnconfirmed/selectionUnplaced'},
  {id: 'evenedLate', from: end('mid'), doc: 'evened', targets: ['ce'], wrong: 'late', residual: true, unobservable: true, axReads: true,
    mainWants: 'typeUnconfirmed/selectionUnplaced'},
  ...[{id: 'divImage'}, {id: 'divImageLate', wrong: 'late'}].map(cell => ({...cell, from: end('alpha'), doc: 'divsImage', targets: ['ce'], lanes: ['safari'],
    unobservable: true, axReads: true, mainWants: 'ok'})),
  // #719's image right before the selection, measured live on the gate's own document at `afterImage`'s place, in Safari's
  // plain editor: the page takes the image before the caret (`imageTaken`) or types before it (`early`). Safari's value
  // shows nothing of an image and its AX range counts it as nothing (runs 50735931300 and 50736702258), so neither tells
  // these from the right text, which #719 therefore refuses too (`afterImage`, `unobservable`), witnessed by the image
  // taken; the branch never confirms such a landing. Main's answer is pinned to what it answered on the right `afterImage`
  // rows live (run 50728348979: selectionUnplaced), provisionally, until a run of these rows shows it; each counts only
  // where the page's DOM shows its landing (`landedAs`), and records Safari's reading (`axReads`).
  ...[{id: 'afterImageTaken', wrong: 'imageTaken'}, {id: 'afterImageEarly', wrong: 'early'}].map(cell => ({...cell, place: 'afterImage', targets: ['ce'],
    lanes: ['safari'], unobservable: true, axReads: true, mainWants: 'typeUnconfirmed/selectionUnplaced'})),
  // #719's div-line check (the search's one-break fields, measured live): Safari only, the plain editor holding one
  // `<div>` per line (`doc`), with a list before the caret and without one, the caret after "alpha" in both: the same
  // Return (`divReturn*`), plain text there (`divText*`, the control), and a Return the page makes a `<br>`
  // (`divBr*`, wrong by the page's own reading). Judged apart (`divLineVerdict`): what Safari answers and reads is
  // reported against the fake's prediction (`DIV_LINE_PREDICTED`), and only an unread row, a wrong one #719 confirms by
  // its markers, or plain text #719 refuses where main confirms it fails the gate.
  ...['List', 'Plain'].flatMap(kind => [
    {id: `divReturn${kind}`, from: end('alpha'), doc: `divs${kind}`, text: 'X\nQ'},
    {id: `divText${kind}`, from: end('alpha'), doc: `divs${kind}`},
    {id: `divBr${kind}`, from: end('alpha'), doc: `divs${kind}`, text: 'X\nQ', wrong: 'hardBreak'},
  ].map(cell => ({...cell, targets: ['ce'], lanes: ['safari'], divLine: true}))),
]);
// What the Safari fake predicts of each div-line row (`TypeReadbackSafariMarkerTests`: a line one break, a `<br>` read as
// the new line, value and caret): the page's truth, and main's and #719's answers.
export const DIV_LINE_PREDICTED = Object.freeze({
  divReturnList: {truth: 'right', main: 'ok', branch: 'typeUnconfirmed/selectionUnplaced'},
  divReturnPlain: {truth: 'right', main: 'ok', branch: 'ok'},
  divTextList: {truth: 'right', main: 'ok', branch: 'ok'},
  divTextPlain: {truth: 'right', main: 'ok', branch: 'ok'},
  divBrList: {truth: 'wrong', main: 'ok', branch: 'typeUnconfirmed/selectionUnplaced'},
  divBrPlain: {truth: 'wrong', main: 'ok', branch: 'ok'},
});
// The rich editors a cell runs in: both, unless it names its own; the lanes likewise.
export const cellTargets = cell => cell.targets ?? RICH_TARGETS;
export const cellRuns = (cell, target, lane) => cellTargets(cell).includes(target) && (!cell.lanes || cell.lanes.includes(lane));
// The plain controls, whose range space is their value: no change.
export const CONTROLS = Object.freeze([
  {id: 'inputMid', target: 'input', from: end('alpha beta')},
  {id: 'areaLine2', target: 'area', from: end('second line')},
  {id: 'areaSelect', target: 'area', from: start('third'), to: end('third line')},
]);
export const RICH_TARGETS = Object.freeze(['pm', 'ce']);
const placeOf = cell => cell.from ? {from: cell.from, to: cell.to} : PLACE[cell.place ?? cell.id];
export const textOf = cell => cell.text ?? PLACE[cell.place ?? cell.id]?.text ?? MARKER;
const FIRST_BLOCK = new Set(['firstMid', 'returnFirst']);
// A row past the first block of a rich editor: main's read-back replaces other units there.
export const pastFirstBlock = row => RICH_TARGETS.includes(row.target) && !FIRST_BLOCK.has(row.cell);
// A row the gate reports only: Chromium reports one offset either side of a break, so text put on its other side reads
// right there (#716's stated limit); Safari's markers tell the sides apart, so its rows are judged.
export const residualIn = (cell, lane) => cell.residual === true && lane !== 'safari';

// Whether the page put a row's text where a wrong mode puts it, and nothing else, by its own DOM (the serial before and
// after the typing): past the image right after the caret (`late`, #742's), before the image right before it (`early`),
// or in that image's place, the image taken (`imageTaken`; #719's image-before rows).
export const LANDINGS = Object.freeze({
  late: {landed: 'landed late', name: 'the late landing', a: 'a late landing', did: 'typed late', shows: '#742'},
  early: {landed: 'landed before the image', name: 'the early landing', a: 'an early landing', did: 'typed before the image', shows: "#719's image-before class"},
  imageTaken: {landed: 'took the image', name: 'the image taken', a: 'a landing that took the image', did: 'took the image', shows: "#719's image-before class"},
});
export function landedAs(row, mode = row.wrong) {
  const s = row.rest?.serial, typed = row.typed?.serial?.text, text = row.text;
  if (!Object.hasOwn(LANDINGS, mode ?? '') || !s?.inside || !Number.isInteger(s.start) || s.start !== s.end || typeof typed !== 'string'
    || typeof text !== 'string') return false;
  const t = text.replace(/\n/g, '\u2029');
  if (mode === 'late') return s.text[s.start] === '\ufffc' && typed === s.text.slice(0, s.start + 1) + t + s.text.slice(s.start + 1);
  if (s.start < 1 || s.text[s.start - 1] !== '\ufffc') return false;
  return typed === s.text.slice(0, s.start - 1) + t + s.text.slice(mode === 'early' ? s.start - 1 : s.start);
}
export const landedLate = row => landedAs(row, 'late');
// Where a div-line row's text landed, by the page's own DOM: right, a `<br>` for each Return and nothing else (`br`),
// anything else (`other`), or null where the page did not read it.
export function divLanding(row) {
  if (!row.truth) return null;
  if (row.truth === 'right') return 'right';
  const s = row.rest?.serial, typed = row.typed?.serial?.text, text = row.text;
  const br = s && typeof typed === 'string' && typeof text === 'string' && text.includes('\n') && typed === s.text.slice(0, s.start) + text + s.text.slice(s.end);
  return br ? 'br' : 'other';
}

// A row's truth, by the page's own reading alone: 'right' when the field's text after the typing is its text before it
// with the DOM selection replaced by the typed text (a Return a new block: the serial's U+2029), else 'wrong'; null when
// the page did not show a selection inside the field to type over. In the plain editor a block that holds nothing but a
// `<br>` is an empty block: the browser puts that `<br>` in a block a Return leaves empty to give it a line, and it is no
// hard break (run 50686195573: Safari's plain editor, a Return over a selection to a block's end, an empty block after
// it, read as a hard break typed). ProseMirror marks its own (the trailing break, which the serial skips), so a `<br>`
// left in a ProseMirror block is a hard break.
const emptyBlocks = text => text.replace(/\u2029\n(?=\u2029|$)/g, '\u2029');
export function cellTruth(row) {
  const rest = row.rest, typed = row.typed, text = row.text;
  if (!rest || !typed || typeof text !== 'string') return null;
  if (rest.serial) {
    const s = rest.serial;
    if (!s.inside || !Number.isInteger(s.start) || !Number.isInteger(s.end) || typeof typed.serial?.text !== 'string') return null;
    const read = row.target === 'ce' ? emptyBlocks : t => t;
    return read(typed.serial.text) === read(s.text.slice(0, s.start) + text.replace(/\n/g, '\u2029') + s.text.slice(s.end)) ? 'right' : 'wrong';
  }
  if (typeof rest.value !== 'string' || !Number.isInteger(rest.start) || !Number.isInteger(rest.end) || !rest.inside) return null;
  return typed.value === rest.value.slice(0, rest.start) + text + rest.value.slice(rest.end) ? 'right' : 'wrong';
}

// What the branch must answer on a row (`cellsVerdict`): ok where the text came out right, Safari's rich text past its
// first block included (#719); typeUnconfirmed wherever it came out wrong. An `unsure` row is typeUnconfirmed in
// Chromium, whose range reads a wrong result the same; an `unobservable` one past Safari's first block typeUnconfirmed
// with `selectionUnplaced` there, so neither an ok nor another reason passes (#719's high review, item 5: one answer
// pinned). A concealed row past Safari's first block keeps main's concealed mismatch; elsewhere it is judged against
// main's answer alone (`cellsVerdict`). Null for a residual row and that concealed row, reported only.
export function branchWants(row) {
  if (row.residual || row.divLine) return null;
  if (row.truth === 'wrong') return {ok: false, errorName: 'typeUnconfirmed'};
  if (row.concealed) return row.lane === 'safari' && pastFirstBlock(row) ? {ok: false, errorName: 'typeUnconfirmed', reason: 'concealedMismatch'} : null;
  if (row.lane === 'safari') return row.unobservable && pastFirstBlock(row) ? {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'} : {ok: true};
  return row.unsure ? {ok: false, errorName: 'typeUnconfirmed'} : {ok: true};
}
// Ok as the read-back confirmed it (`confirmed`), never ok with the field unread (a note): an ok that confirmed
// nothing is no keep (the review of 44a4352c..ee8b71a1, item 6).
export const confirmedOk = a => a?.ok === true && a?.meta?.typeReadback?.confirmed === true;
const answered = (answer, want) => !!answer && (want.ok ? confirmedOk(answer)
  : answer.ok === false && answer.errorName === want.errorName && (!want.reason || answer.meta?.typeReadback?.reason === want.reason));
const answerName = a => (a?.ok ? (confirmedOk(a) ? 'ok' : 'ok/unconfirmed')
  : `${a?.errorName ?? 'error'}${a?.meta?.typeReadback?.reason ? `/${a.meta.typeReadback.reason}` : ''}`);

const key = r => `${r.lane} ${r.placement} ${r.target} ${r.cell}`;
// A proof row's reading (#742's rows and the div-line rows): Safari's value and selected range, read with no error, before
// the typing and after it, and an answer given after the text was delivered (ok as the read-back confirmed it, or
// typeUnconfirmed). Null where all of that holds, else why not: two missing readings never compare equal.
export const realRead = x => !!x && typeof x.value === 'string' && x.selectedRange !== null && typeof x.selectedRange === 'object'
  && !x.valueError && !x.selectedRangeError;
export function unproven(r) {
  if (!realRead(r.ax?.before)) return 'no reading of the field before the typing';
  if (!(confirmedOk(r.type) || (r.type?.ok === false && r.type.errorName === 'typeUnconfirmed'))) return `answered ${answerName(r.type)}, not after delivery`;
  if (!realRead(r.ax?.after)) return 'no reading of the field after the typing';
  return null;
}
// The gate's verdict. Main is the control (main with #716): every right Safari row past a rich editor's first block
// answers typeUnconfirmed there, and every control row and first-block row ok. The branch: `branchWants` on every row
// and rep; every concealed row answered as main's row of its key was, by answer and reason, and every Chromium row
// confirmed or not as it was (#719 touches neither); no concealed row's record names a marker read (`markers`). No
// harness row.
export function cellsVerdict({main, branch, minReps = REPS}) {
  const failures = [];
  for (const [name, report] of [['main', main], ['branch', branch]]) {
    if (!report) { failures.push(`${name}: no report`); continue; }
    if (report.problem) failures.push(`${name}: ${report.problem}`);
    for (const [lane, record] of Object.entries(report.lanes ?? {})) if (record.problem || !record.done) failures.push(`${name} ${lane}: ${record.problem ?? 'did not finish'}`);
    for (const r of report.rows ?? []) if (!r.truth) failures.push(`${name} ${key(r)} rep ${r.rep}: ${r.problem ?? 'the page showed no selection to type over'}`);
  }
  if (!main || !branch) return {pass: false, failures};
  if ((branch.reps ?? 0) < minReps) failures.push(`branch: ${branch.reps ?? 0} reps, ${minReps} required`);
  for (const r of main.rows ?? []) {
    if (r.truth !== 'right' || r.residual || r.concealed) continue;
    if (r.lane === 'safari' && pastFirstBlock(r) && !r.unsure && !r.mainWants && !r.divLine && r.type?.ok) failures.push(`main ${key(r)}: ok, so the control does not show the fault`);
    if (!pastFirstBlock(r) && !confirmedOk(r.type)) failures.push(`main ${key(r)}: ${answerName(r.type)} on a control row`);
  }
  // #742's rows and #719's image-before rows (`mainWants`): each Safari row read in full, Safari's reading before and
  // after the typing and an answer after delivery (`unproven`), or it is no proof. Main's answer pinned to what it was
  // seen to answer, a wrong row's only where the page's DOM shows its mode's landing (`landedAs`), a right row's where
  // the page shows it right. The branch never confirms any such landing (and answers typeUnconfirmed on each,
  // `branchWants`). Each Safari placement holds at least one landing of each such wrong row on both engines; a
  // repetition that landed right is judged as the right row it is (`unobservable`).
  for (const [name, report] of [['main', main], ['branch', branch]]) {
    for (const r of report.rows ?? []) {
      if (r.lane !== 'safari' || !r.axReads || !r.truth) continue;
      const why = unproven(r);
      if (why) failures.push(`${name} ${key(r)} rep ${r.rep}: unread (${why}), so no proof`);
    }
  }
  for (const r of main.rows ?? []) {
    if (r.lane !== 'safari' || !r.mainWants || unproven(r)) continue;
    const mode = Object.hasOwn(LANDINGS, r.wrong ?? '') ? r.wrong : null;
    if (mode ? !landedAs(r, mode) : r.truth !== 'right') continue;
    if (answerName(r.type) !== r.mainWants) failures.push(`main ${key(r)} rep ${r.rep}: ${answerName(r.type)}${mode ? ` on ${LANDINGS[mode].name}` : ''}, where main was seen to answer ${r.mainWants}`);
  }
  for (const r of branch.rows ?? []) {
    const mode = r.lane === 'safari' ? Object.keys(LANDINGS).find(m => landedAs(r, m)) : undefined;
    if (mode && confirmedOk(r.type)) failures.push(`branch ${key(r)} rep ${r.rep}: ok on ${LANDINGS[mode].a} the page's DOM shows`);
  }
  const proofCells = CELLS.filter(c => c.mainWants && Object.hasOwn(LANDINGS, c.wrong ?? ''));
  for (const [name, report] of [['main', main], ['branch', branch]]) {
    for (const [lane, placement] of PLACEMENTS.filter(([l]) => l === 'safari')) {
      for (const c of proofCells) {
        if (!(report.rows ?? []).some(r => r.lane === lane && r.placement === placement && r.cell === c.id && landedAs(r, c.wrong) && !unproven(r))) {
          failures.push(`${name} ${lane} ${placement}: no ${c.id} repetition the page ${LANDINGS[c.wrong].did} and Safari's reading read, so ${LANDINGS[c.wrong].shows} is not shown`);
        }
      }
    }
  }
  const mainAnswer = new Map((main.rows ?? []).filter(r => r.truth).map(r => [key(r), r.type]));
  for (const r of branch.rows ?? []) {
    if (!r.truth || !(r.concealed || r.lane !== 'safari')) continue;
    if (!mainAnswer.has(key(r))) { failures.push(`branch ${key(r)} rep ${r.rep}: main has no row to hold it to`); continue; }
    const was = mainAnswer.get(key(r));
    const differs = r.concealed ? answerName(was) !== answerName(r.type) : confirmedOk(was) !== confirmedOk(r.type);
    if (differs) failures.push(`branch ${key(r)} rep ${r.rep}: answered ${answerName(r.type)} where main answered ${answerName(was)} (#719 changes neither Chromium nor a concealed request)`);
    if (r.concealed && r.type?.meta?.typeReadback?.markers !== undefined) failures.push(`branch ${key(r)} rep ${r.rep}: a concealed request's record names a marker read`);
  }
  for (const r of branch.rows ?? []) {
    if (!r.truth) continue;
    const want = branchWants(r);
    if (want && !answered(r.type, want)) {
      failures.push(`branch ${key(r)} rep ${r.rep}: ${r.truth}, answered ${r.type?.ok ? answerName(r.type) : `${r.type?.errorName ?? 'error'} ${r.type?.meta?.typeReadback?.reason ?? ''}`}, wanted ${want.ok ? 'ok' : `${want.errorName}${want.reason ? ` ${want.reason}` : ''}`}`);
    }
  }
  // Every placement typed into both rich editors past their first block, rightly and wrongly.
  for (const report of [main, branch]) {
    for (const [lane, placement] of PLACEMENTS) {
      for (const target of RICH_TARGETS) {
        const rows = (report.rows ?? []).filter(r => r.lane === lane && r.placement === placement && r.target === target && pastFirstBlock(r) && !r.concealed);
        if (!rows.some(r => r.truth === 'right')) failures.push(`${report.label ?? '?'} ${lane} ${placement} ${target}: no right row past the first block`);
        if (!rows.some(r => r.truth === 'wrong' && !r.residual)) failures.push(`${report.label ?? '?'} ${lane} ${placement} ${target}: no wrong row`);
      }
    }
  }
  failures.push(...divLineVerdict({main, branch}).failures);
  return {pass: failures.length === 0, failures};
}

// #719's div-line check: each row's landing by the page's own DOM (`divLanding`) and each engine's answer, recorded
// apart; a row counts as the case its landing makes it (`divCase`: a Return the page split its line for, plain text, or a
// Return it made a `<br>`), whatever the row asked for. Failures: a row either engine left unread (no truth, no answer, or
// an ok that confirmed nothing), a Safari placement without every case read on both engines, a wrong landing #719
// confirmed by its markers (or where main refused that case), and plain text #719 refused where main confirmed it.
// Findings, reported and not failed: a landing the case does not explain (`other`), every answer the fake did not
// predict (`DIV_LINE_PREDICTED`), the breaks Safari's value shows between lines, and a `<br>` that read unlike the new line.
export const divCase = row => {
  const landing = divLanding(row), kind = row.cell.endsWith('List') ? 'List' : 'Plain';
  if (landing === 'br') return `divBr${kind}`;
  if (landing !== 'right') return null;
  return `${String(row.text).includes('\n') ? 'divReturn' : 'divText'}${kind}`;
};
export function divLineVerdict({main, branch}) {
  const failures = [], findings = [], table = [];
  const rows = report => (report?.rows ?? []).filter(r => r.divLine);
  const safari = PLACEMENTS.filter(([l]) => l === 'safari');
  for (const [name, report] of [['main', main], ['branch', branch]]) {
    for (const r of rows(report)) {
      if (!r.truth) failures.push(`${name} ${key(r)} rep ${r.rep}: div-line row unread (no truth: ${r.problem ?? 'no selection shown'})`);
      else if (!r.type || (r.type.ok && !confirmedOk(r.type))) failures.push(`${name} ${key(r)} rep ${r.rep}: div-line row with no answer read back`);
      else if (unproven(r)) failures.push(`${name} ${key(r)} rep ${r.rep}: div-line row unread (${unproven(r)})`);
      if (r.truth && divLanding(r) === 'other') findings.push(`${name} ${key(r)} rep ${r.rep}: landed neither right nor as a <br> (${q(r.typed)}), so it proves nothing`);
    }
    for (const [lane, placement] of safari) {
      for (const id of Object.keys(DIV_LINE_PREDICTED)) {
        if (!rows(report).some(r => r.placement === placement && divCase(r) === id && r.type && !unproven(r))) failures.push(`${name} ${lane} ${placement}: no ${id} landing read, so no proof of it`);
      }
    }
  }
  const of = (report, placement, id) => rows(report).filter(r => r.placement === placement && divCase(r) === id);
  for (const [, placement] of safari) {
    for (const id of Object.keys(DIV_LINE_PREDICTED)) {
      const mains = of(main, placement, id);
      for (const r of of(branch, placement, id)) {
        if (!r.type) continue;
        if (id.startsWith('divText') && !confirmedOk(r.type) && mains.some(m => confirmedOk(m.type))) {
          failures.push(`branch ${key(r)} rep ${r.rep}: plain text ${answerName(r.type)} where main confirmed it`);
        }
      }
    }
  }
  // Every wrong landing #719 confirmed, whatever case its landing makes it (one `divCase` names none of included): a
  // failure by the markers, or where main refused that case (or that row, for a landing no case names).
  for (const r of rows(branch)) {
    if (r.truth !== 'wrong' || !confirmedOk(r.type)) continue;
    const id = divCase(r), placed = r.type.meta?.typeReadback?.markers === 'placed';
    const mains = id ? of(main, r.placement, id) : rows(main).filter(m => m.placement === r.placement && m.cell === r.cell);
    if (placed || !mains.every(m => confirmedOk(m.type))) {
      failures.push(`branch ${key(r)} rep ${r.rep}: wrong by the page (${id ?? 'other'}), confirmed${placed ? ' by the markers' : ' where main refused'}`);
    }
  }
  const tally = list => Object.entries(list.reduce((o, x) => ({...o, [x]: (o[x] ?? 0) + 1}), {})).map(([k, n]) => `${k} ×${n}`).join(', ') || '-';
  for (const [, placement] of safari) {
    for (const [id, want] of Object.entries(DIV_LINE_PREDICTED)) {
      table.push({placement, row: id, rows: {main: of(main, placement, id).map(r => `${r.cell}#${r.rep}`).join(' '), branch: of(branch, placement, id).map(r => `${r.cell}#${r.rep}`).join(' ')},
        main: tally(of(main, placement, id).map(r => answerName(r.type))), branch: tally(of(branch, placement, id).map(r => answerName(r.type))),
        markers: tally(of(branch, placement, id).map(r => r.type?.meta?.typeReadback?.markers ?? '-')), predicted: want});
      for (const [who, report] of [['main', main], ['branch', branch]]) {
        for (const r of of(report, placement, id)) {
          if (r.cell !== id) findings.push(`${who} ${placement} ${r.cell} rep ${r.rep}: landed as ${id} (${q(r.typed)})`);
          const got = answerName(r.type);
          if (got !== want[who]) findings.push(`${who} ${placement} ${id} (${r.cell} rep ${r.rep}): answered ${got}, the fake predicts ${want[who]} (read: ${q(r.ax?.after)})`);
        }
      }
    }
  }
  // The breaks between lines, and a <br> against the new line, by Safari's own reading.
  for (const r of rows(branch).filter(x => x.cell.startsWith('divText') && x.rep === 0)) {
    const value = r.ax?.before?.value;
    const widths = typeof value === 'string' ? (value.match(/\n+/g) ?? []).map(run => run.length) : null;
    const line = `${r.placement} ${r.cell}: Safari's value ${q(value)}, breaks between lines ${q(widths)}`;
    if (!widths || widths.some(w => w !== 1)) findings.push(`${line}; the fake predicts one each`);
    table.push({placement: r.placement, row: r.cell, reading: line});
  }
  const read = r => q({value: r.ax.after.value, selectedRange: r.ax.after.selectedRange});
  const readOf = (report, placement, id) => of(report, placement, id).filter(r => !unproven(r)).map(read);
  for (const report of [main, branch]) {
    for (const [, placement] of safari) {
      for (const kind of ['List', 'Plain']) {
        const lines = new Set(readOf(report, placement, `divReturn${kind}`)), brs = new Set(readOf(report, placement, `divBr${kind}`));
        if (lines.size && brs.size && [...brs].some(b => !lines.has(b))) {
          findings.push(`${report.label ?? '?'} ${placement} ${kind}: a <br> reads unlike the new line: ${[...brs].join(' ')} against ${[...lines].join(' ')}`);
        }
      }
    }
  }
  return {failures, findings, table};
}

// #742's rows and #719's image-before rows in Safari as Safari reads them, before and after the typing, with where the
// page put the text and each engine's answer: report only (`cellsVerdict` judges them).
export function proofReadings({main, branch}) {
  const ax = x => q(x ? {value: x.value ?? null, selectedRange: x.selectedRange ?? null, ...(x.valueError || x.selectedRangeError
    ? {valueError: x.valueError ?? null, selectedRangeError: x.selectedRangeError ?? null} : {})} : null);
  return [['main', main], ['branch', branch]].flatMap(([name, report]) => (report?.rows ?? []).filter(r => r.lane === 'safari' && r.axReads)
    .map(r => `${name} ${r.placement} ${r.cell} rep ${r.rep}: ${r.truth ?? 'unread'}${(m => (m ? `, ${LANDINGS[m].landed}` : ''))(Object.keys(LANDINGS).find(m => landedAs(r, m)))}, ${answerName(r.type)}`
      + `${r.type?.meta?.typeReadback?.unplaced ? `/${r.type.meta.typeReadback.unplaced}` : ''}; before ${ax(r.ax?.before)}; after ${ax(r.ax?.after)}`));
}

// Every Safari row whose text came out wrong by the page and that an engine confirmed, none left out: by engine, and for
// #719's by the path that confirmed it (the markers' placement, or main's unchanged read-back where they placed nothing
// or were not asked), with the case a div-line row's landing makes it (`other` where it names none).
export function safariWrongOks({main, branch}) {
  const list = (name, report) => (report?.rows ?? []).filter(r => r.lane === 'safari' && r.truth === 'wrong' && confirmedOk(r.type)).map(r => ({
    engine: name, placement: r.placement, target: r.target, cell: r.cell, rep: r.rep, landing: r.divLine ? (divCase(r) ?? 'other') : r.cell,
    path: name === 'main' ? 'main' : r.type.meta?.typeReadback?.markers === 'placed' ? 'markers' : 'main\'s path'}));
  return [...list('main', main), ...list('branch', branch)];
}

// The tally of a report's rows: per engine, the right and wrong rows and how each was answered.
export function cellsTally(report) {
  const out = {right: {}, wrong: {}, residual: {}};
  for (const r of report?.rows ?? []) {
    const bucket = r.residual ? out.residual : r.truth === 'right' ? out.right : r.truth === 'wrong' ? out.wrong : null;
    if (!bucket) continue;
    const name = r.type?.ok ? 'ok' : `${r.type?.errorName ?? 'error'}${r.type?.meta?.typeReadback?.reason ? `/${r.type.meta.typeReadback.reason}` : ''}`;
    const lane = bucket[r.lane] ??= {};
    lane[name] = (lane[name] ?? 0) + 1;
  }
  return out;
}

export const percentile = (list, p) => {
  const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : null;
};
const stats = list => ({n: list.filter(Number.isFinite).length, p50: percentile(list, 50), p95: percentile(list, 95)});
// The read-back's time (the meta's snapshotMs and pollMs) and type_text's wall time, on the rows `pick` takes, by lane.
export function cellsCost(report, pick) {
  const rows = (report?.rows ?? []).filter(pick);
  const of = list => ({snapshotMs: stats(list.map(r => r.type?.meta?.typeReadback?.snapshotMs)), pollMs: stats(list.map(r => r.type?.meta?.typeReadback?.pollMs)),
    wallMs: stats(list.map(r => r.wallMs))});
  return {all: of(rows), byLane: Object.fromEntries([...new Set(rows.map(r => r.lane))].map(lane => [lane, of(rows.filter(r => r.lane === lane))]))};
}

const brief = a => (a ? (a.ok ? 'ok' : a.errorName ?? 'error') : '-');

async function probeRow(s, lane, row) {
  const control = (op, args = {}) => s.server.control(lane.label, op, {which: row.target, ...args});
  const locator = TARGETS[row.target].locator;
  try {
    await control('reset');
    await sleep(300);
    await laneFront(lane);
    row.selected = await control('select', {from: row.place.from, to: row.place.to ?? row.place.from});
    if (row.selected?.error) throw new Error(`the page could not select: ${row.selected.error}`);
    await sleep(250);
    row.dom = (await control('state'))?.serial ?? null;
    row.before = s.axCall(['caret', lane.pid, locator]);
    const t0 = Date.now();
    row.type = await answerOf(() => s.client.execute('type_text', {app: lane.path, text: row.place.text ?? MARKER}));
    row.wallMs = Date.now() - t0;
    await sleep(300);
    row.after = s.axCall(['caret', lane.pid, locator]);
    const typed = await control('state');
    row.typed = typed?.serial ? {text: typed.serial.text, start: typed.serial.start, end: typed.serial.end} : null;
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
  }
  return row;
}

// One JSON line per row: everything the fix's design reads, the values whole.
const logProbe = r => process.stdout.write(`${JSON.stringify({probe: true, lane: r.lane, target: r.target, id: r.place.id, dom: r.dom ? [r.dom.start, r.dom.end, r.dom.inside] : null,
  type: brief(r.type), readback: r.type?.meta?.typeReadback ?? null, message: r.type?.message ? r.type.message.slice(0, 700) : null, wallMs: r.wallMs ?? null,
  before: r.before ?? null, after: r.after ? {selectedRange: r.after.selectedRange ?? null, value: r.after.value ?? null, ranged: r.after.ranged ?? null,
    markerLength: r.after.markerLength ?? null, prefixLength: r.after.prefixLength ?? null, prefixTextLength: r.after.prefixTextLength ?? null} : null,
  domTyped: r.typed ?? null, domRest: r.dom?.text ?? null, problem: r.problem ?? null})}\n`);

async function probe(s, scratch, person, report) {
  report.rows = [];
  report.lanes = {};
  for (const label of PROBE_LANES) {
    const record = report.lanes[label] = {};
    let lane = null;
    try {
      lane = await launchLane(label, s, scratch, person);
      lane.front = true;
      Object.assign(record, {warm: lane.warm ?? null, pm: lane.pm ?? null, pmError: lane.pmError ?? null});
      for (const target of ['pm', 'ce']) {
        for (const place of PROBE_PLACES) {
          const row = await probeRow(s, lane, {lane: label, target, place});
          report.rows.push(row);
          logProbe(row);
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

// One gate row: the page reset (in the row's wrong mode), the placement, the DOM selection set, type_text, the field read.
async function cellRow(s, lane, person, row) {
  const control = (op, args = {}) => s.server.control(lane.label, op, {which: row.target, ...args});
  const place = row.place;
  try {
    await control('reset', {wrong: row.wrong ?? null, doc: row.doc ?? null});
    await sleep(300);
    if (row.placement === 'front') await laneFront(lane); else await person.front();
    const selected = await control('select', {from: place.from, to: place.to ?? place.from});
    if (selected?.error) throw new Error(`the page could not select: ${selected.error}`);
    await sleep(200);
    const rest = await control('state');
    row.rest = rest?.serial ? {serial: rest.serial} : {value: rest?.value, start: rest?.start, end: rest?.end, inside: rest?.inside};
    // A div-line row's own reading of the field, before and after the typing (`divLineVerdict`), and a #742 row's in
    // Safari (`proofReadings`): reads only.
    const reads = row.divLine || (row.axReads && row.lane === 'safari');
    const axRead = () => {
      const r = s.axCall(['read', lane.pid, TARGETS[row.target].locator]);
      return r ? {value: r.value ?? null, selectedRange: r.selectedRange ?? null, numberOfCharacters: r.numberOfCharacters ?? null,
        valueError: r.valueError ?? null, selectedRangeError: r.selectedRangeError ?? null} : null;
    };
    if (reads) row.ax = {before: axRead()};
    const t0 = Date.now();
    row.type = await answerOf(() => s.client.execute('type_text', {app: lane.path, text: row.text, ...(row.concealed ? {concealed: true} : {})}));
    row.wallMs = Date.now() - t0;
    await sleep(300);
    if (reads) row.ax.after = axRead();
    const typed = await control('state');
    row.typed = typed?.serial ? {serial: {text: typed.serial.text}} : {value: typed?.value};
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
  }
  row.truth = cellTruth(row);
  return row;
}

const logCell = r => process.stdout.write(`${JSON.stringify({cell: true, lane: r.lane, placement: r.placement, target: r.target, id: r.cell, rep: r.rep, wrong: r.wrong ?? null,
  concealed: r.concealed === true,
  truth: r.truth, type: brief(r.type), readback: r.type?.meta?.typeReadback ?? null, wallMs: r.wallMs ?? null,
  selected: r.rest?.serial ? [r.rest.serial.start, r.rest.serial.end] : r.rest ? [r.rest.start, r.rest.end] : null,
  message: r.type?.ok ? null : String(r.type?.message ?? '').slice(0, 400), problem: r.problem ?? null})}\n`);

async function cells(s, scratch, person, report, reps) {
  report.reps = reps;
  report.rows = [];
  report.lanes = {};
  for (const label of [...new Set(PLACEMENTS.map(([l]) => l))]) {
    const record = report.lanes[label] = {};
    let lane = null;
    try {
      lane = await launchLane(label, s, scratch, person);
      Object.assign(record, {warm: lane.warm ?? null, pm: lane.pm ?? null, pmError: lane.pmError ?? null});
      for (let rep = 0; rep < reps; rep++) {
        for (const [, placement] of PLACEMENTS.filter(([l]) => l === label)) {
          const rows = [...RICH_TARGETS.flatMap(target => CELLS.filter(cell => cellRuns(cell, target, label)).map(cell => ({target, cell}))),
            ...CONTROLS.map(cell => ({target: cell.target, cell}))];
          for (const {target, cell} of rows) {
            const row = await cellRow(s, lane, person, {lane: label, placement, target, cell: cell.id, rep, place: placeOf(cell), text: textOf(cell),
              wrong: cell.wrong, doc: cell.doc ?? null, residual: residualIn(cell, label), unsure: cell.unsure === true,
              unobservable: cell.unobservable === true, mainWants: cell.mainWants ?? null, axReads: cell.axReads === true, divLine: cell.divLine === true,
              concealed: cell.concealed === true});
            report.rows.push(row);
            logCell(row);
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
  const lines = [`# type-rich (#716, #719) ${report.mode}: ${report.result}`, ''];
  for (const [k, v] of Object.entries(report.versions ?? {})) lines.push(`- ${k}: ${q(v)}`);
  if (report.engine) lines.push(`- engine: ${report.engine.engineVersion} build ${String(report.engine.build).slice(0, 12)}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [lane, r] of Object.entries(report.lanes ?? {})) lines.push(`- ${lane}: ${JSON.stringify(r)}`);
  if (report.mode === 'probe') {
    lines.push('', '| lane | target | place | DOM | AXSelectedTextRange | marker prefix (length / text) | leaf | type_text | expected/actual |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of report.rows ?? []) {
      const b = r.before ?? {};
      lines.push(`| ${r.lane} | ${r.target} | ${r.place.id} | ${q(r.dom ? [r.dom.start, r.dom.end] : null)} | ${q(b.selectedRange)} | ${q(b.prefixLength)} / ${q(b.prefixTextLength)} ${q(b.prefixTail)} | ${q(b.leaf?.value)} | ${brief(r.type)} ${q(r.type?.meta?.typeReadback?.reason)} | ${q(r.type?.meta?.typeReadback?.expectedLength)}/${q(r.type?.meta?.typeReadback?.actualLength)} |`);
    }
    for (const r of (report.rows ?? []).filter(x => x.problem)) lines.push(`- ${r.lane} ${r.target} ${r.place.id}: ${r.problem}`);
  }
  if (report.mode === 'cells') {
    lines.push(`- label: ${report.label}, reps: ${report.reps}`, '', `## Tally`, '', `- ${q(cellsTally(report))}`, '', '## Rows', '',
      '| lane | placement | target | row | rep | truth | type_text | reason | snapshot ms | poll ms | placements | markers |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of report.rows ?? []) {
      const rb = r.type?.meta?.typeReadback ?? {};
      lines.push(`| ${r.lane} | ${r.placement} | ${r.target} | ${r.cell} | ${r.rep} | ${r.truth ?? '-'} | ${brief(r.type)} | ${rb.reason ?? '-'} | ${q(rb.snapshotMs)} | ${q(rb.pollMs)} | ${q(rb.placements)}${rb.placement !== undefined ? ` @${rb.placement}` : ''} | ${rb.markers ?? '-'} |`);
    }
    for (const r of (report.rows ?? []).filter(x => x.problem)) lines.push(`- ${key(r)} rep ${r.rep}: ${r.problem}`);
  }
  return `${lines.join('\n')}\n`;
}

// The cells of main's engine and this checkout's, judged (`cellsVerdict`), with the read-back's time on each.
function judge(out) {
  const read = dir => { try { return JSON.parse(fs.readFileSync(join(out, dir, 'report.json'), 'utf8')); } catch { return null; } };
  const main = read('cells-main'), branch = read('cells-branch');
  const judged = cellsVerdict({main, branch});
  const divLine = divLineVerdict({main, branch});
  const readings = proofReadings({main, branch}), wrongOks = safariWrongOks({main, branch});
  // Cost: the control rows (ok on both engines) and the rich rows each engine answered, by the meta's own times; Safari's
  // rich rows past the first block apart (#719's marker reads).
  const control = r => r.truth === 'right' && !pastFirstBlock(r) && !r.concealed, rich = r => r.truth === 'right' && pastFirstBlock(r) && r.lane !== 'safari' && !r.concealed;
  const safari = r => r.truth === 'right' && pastFirstBlock(r) && r.lane === 'safari' && !r.concealed;
  const report = {cell: 'type-rich', issue: 719, versions: branch?.versions ?? main?.versions, engine: branch?.engine, mainEngine: main?.engine ?? null,
    reps: {main: main?.reps ?? null, branch: branch?.reps ?? null}, rows: {main: main?.rows?.length ?? 0, branch: branch?.rows?.length ?? 0},
    tally: {main: cellsTally(main), branch: cellsTally(branch)},
    cost: {control: {main: cellsCost(main, control), branch: cellsCost(branch, control)}, rich: {main: cellsCost(main, rich), branch: cellsCost(branch, rich)},
      safari: {main: cellsCost(main, safari), branch: cellsCost(branch, safari)}},
    residual: (branch?.rows ?? []).filter(r => r.residual).map(r => ({key: key(r), rep: r.rep, truth: r.truth, answer: brief(r.type)})),
    divLine: {table: divLine.table, findings: divLine.findings}, readings, wrongOks, failures: judged.failures};
  report.result = judged.pass ? 'PASS' : 'FAIL';
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  const lines = [`# type-rich (#716, #719) verdict: ${report.result}`, '', `- main engine: ${q(main?.engine)}`, `- branch engine: ${q(branch?.engine)}`, `- reps: ${q(report.reps)}, rows: ${q(report.rows)}`,
    `- main: ${q(report.tally.main)}`, `- branch: ${q(report.tally.branch)}`, `- cost, control rows: ${q(report.cost.control)}`, `- cost, rich rows past the first block (Chromium): ${q(report.cost.rich)}`,
    `- cost, Safari's rich rows past the first block: ${q(report.cost.safari)}`,
    '', `## The residual rows (${report.residual.length})`, ...report.residual.map(r => `- ${r.key} rep ${r.rep}: ${r.truth}, ${r.answer}`),
    '', `## Failures (${judged.failures.length})`, ...judged.failures.slice(0, 120).map(f => `- ${f}`), '',
    '## The div-line check (#719)', '', '| placement | case, by the page | rows (main / #719) | main | #719 | #719 markers | the fake predicts |', '|---|---|---|---|---|---|---|',
    ...divLine.table.filter(t => !t.reading).map(t => `| ${t.placement} | ${t.row} | ${t.rows.main || '-'} / ${t.rows.branch || '-'} | ${t.main} | ${t.branch} | ${t.markers} | ${t.predicted.truth}: main ${t.predicted.main}, #719 ${t.predicted.branch} |`),
    '', ...divLine.table.filter(t => t.reading).map(t => `- ${t.reading}`),
    '', `### Where Safari differs from the fake (${divLine.findings.length})`, ...divLine.findings.slice(0, 80).map(f => `- ${f}`), '',
    `## #742's and the image-before rows, as Safari reads them (${readings.length})`, ...readings.map(l => `- ${l}`), '',
    `## Safari's wrong oks (${wrongOks.length}): #719 ${wrongOks.filter(w => w.path === 'markers').length} by the markers, `
      + `${wrongOks.filter(w => w.path === "main's path").length} on main's path; main ${wrongOks.filter(w => w.engine === 'main').length}`,
    ...wrongOks.map(w => `- ${w.engine} ${w.placement} ${w.target} ${w.cell} rep ${w.rep}: landed as ${w.landing}, ${w.path === 'main' ? 'main' : `#719 ${w.path}`}`), ''];
  fs.writeFileSync(join(out, 'report.md'), lines.join('\n'));
  process.stdout.write(lines.join('\n'));
  return judged.pass ? 0 : 1;
}

export async function main(argv = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {out: {type: 'string'}, label: {type: 'string'}, reps: {type: 'string'}}});
  const mode = positionals[0];
  if (!['probe', 'cells', 'judge'].includes(mode) || !values.out) {
    console.error('usage: type-rich-hosted.mjs probe|cells|judge --out <dir> [--label <name>] [--reps <n>]');
    return 2;
  }
  if (mode === 'judge') return judge(values.out);
  assertGithubHosted(process.env, process.platform, 'the type-rich gate');
  const {scratch, home, report, finish} = stage({name: `type-rich-${mode}${values.label ? `-${values.label}` : ''}`, issue: 716, out: values.out});
  report.mode = mode;
  report.label = values.label ?? null;
  let s = null;
  try {
    s = await setStage(home, report, scratch);
    const person = await personsTextEdit(home);
    const t0 = Date.now();
    if (mode === 'probe') await probe(s, scratch, person, report);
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

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
