// #716's and #719's type_text rows (scripts/native-matrix/type-rich-hosted.mjs): a row's truth by the page's own reading, what the
// branch must answer, and the verdict over main's engine and the branch's. The stage runs only on a hosted runner (the
// gate type-rich).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CELLS, CONTROLS, PLACEMENTS, RICH_TARGETS, branchWants, cellTargets, cellTruth, cellsCost, cellsTally, cellsVerdict, pastFirstBlock, residualIn, textOf}
  from '../../scripts/native-matrix/type-rich-hosted.mjs';

const B = ' ';
const editor = (text, start, end, after) => ({rest: {serial: {text, start, end, inside: true}}, typed: {serial: {text: after}}});

test('a row is right when the editor holds its text with the DOM selection replaced, a Return as a new block', () => {
  assert.equal(cellTruth({...editor(`flat.${B}Then`, 5, 5, `flat.XQ${B}Then`), text: 'XQ'}), 'right');
  assert.equal(cellTruth({...editor(`flat.${B}Then`, 6, 6, `flat.${B}XQThen`), text: 'XQ'}), 'right', 'the start of the next block');
  assert.equal(cellTruth({...editor(`flat.${B}Then`, 5, 5, `flat.${B}XQThen`), text: 'XQ'}), 'wrong', 'the other side of the break');
  assert.equal(cellTruth({...editor(`flat.${B}Then`, 5, 9, 'flat.XQn'), text: 'XQ'}), 'right', 'a selection across the break merges the blocks');
  assert.equal(cellTruth({...editor('no new ma', 6, 6, `no newX${B}Q ma`), text: 'X\nQ'}), 'right');
  assert.equal(cellTruth({...editor('no new ma', 6, 6, 'no newXQ ma'), text: 'X\nQ'}), 'wrong', 'a Return the editor dropped');
  assert.equal(cellTruth({...editor('no new ma', 6, 6, 'no newX ma'), text: 'XQ'}), 'wrong');
  assert.equal(cellTruth({rest: {serial: {text: 'a', start: 0, end: 0, inside: false}}, typed: {serial: {text: 'XQa'}}, text: 'XQ'}), null, 'no selection inside');
  assert.equal(cellTruth({rest: {value: 'alpha beta gamma', start: 10, end: 10, inside: true}, typed: {value: 'alpha betaXQ gamma'}, text: 'XQ'}), 'right');
  assert.equal(cellTruth({rest: {value: 'alpha beta gamma', start: 10, end: 10, inside: true}, typed: {value: 'alpha beta gamma'}, text: 'XQ'}), 'wrong');
  assert.equal(cellTruth({rest: null, typed: null, text: 'XQ'}), null);
  // A Return over a selection to a block's end: the empty block it leaves holds a <br> for its line, no hard break.
  const P = '\u2029';
  const ce = {target: 'ce'}, pm = {target: 'pm'};
  assert.equal(cellTruth({...editor(`flat.${P}Then`, 0, 5, `XQ${P}\n${P}Then`), text: 'XQ\n', ...ce}), 'right');
  assert.equal(cellTruth({...editor(`flat.${P}Then`, 0, 5, `XQ\n${P}Then`), text: 'XQ\n', ...ce}), 'wrong', 'a hard break in place of the new block');
  assert.equal(cellTruth({...editor('flat.', 0, 5, `XQ${P}\n`), text: 'XQ\n', ...ce}), 'right', 'at the document\'s end');
  // #742's late text: past the image right after the caret.
  assert.equal(cellTruth({...editor(`Top line${P}\ufffcmid\ufffctail end`, 13, 13, `Top line${P}\ufffcmid\ufffcXQtail end`), text: 'XQ', ...ce}), 'wrong');
  assert.equal(cellTruth({...editor(`Top line${P}\ufffcmid\ufffctail end`, 13, 13, `Top line${P}\ufffcmidXQ\ufffctail end`), text: 'XQ', ...ce}), 'right');
  assert.equal(cellTruth({...editor(`flat.${P}Then`, 0, 5, `XQ${P}\n${P}Then`), text: 'XQ\n', ...pm}), 'wrong',
    'ProseMirror marks its own placeholder, so a <br> left in its block is a hard break');
});

test('the branch: ok over right text, Safari past its first block included; typeUnconfirmed over wrong; residual rows reported only', () => {
  const r = (lane, cell, truth, extra = {}) => ({lane, placement: 'front', target: 'pm', cell, truth, ...extra});
  assert.deepEqual(branchWants(r('chrome', 'blockEnd', 'right')), {ok: true});
  assert.deepEqual(branchWants(r('electron', 'blockEnd', 'wrong')), {ok: false, errorName: 'typeUnconfirmed'});
  assert.deepEqual(branchWants(r('safari', 'blockEnd', 'right')), {ok: true}, 'Safari\'s markers place its selection (#719)');
  assert.deepEqual(branchWants(r('safari', 'returnTyped', 'right', {text: 'X\nQ'})), {ok: true}, 'a typed Return as the new block Safari shows');
  assert.deepEqual(branchWants(r('safari', 'otherSideEnd', 'wrong')), {ok: false, errorName: 'typeUnconfirmed'});
  assert.deepEqual(branchWants(r('chrome', 'returnSel', 'right', {unsure: true})), {ok: false, errorName: 'typeUnconfirmed'},
    'an ending Return over a selection to a block\'s end reads as a wrong result too');
  // #719's high review, items 1, 2 and 5: Safari's right result a wrong one reads as, one answer pinned.
  const unobservable = {unsure: true, unobservable: true};
  assert.deepEqual(branchWants(r('safari', 'returnSel', 'right', unobservable)), {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'});
  assert.deepEqual(branchWants(r('safari', 'returnSel', 'wrong', unobservable)), {ok: false, errorName: 'typeUnconfirmed'});
  assert.deepEqual(branchWants(r('chrome', 'returnSel', 'right', unobservable)), {ok: false, errorName: 'typeUnconfirmed'});
  assert.deepEqual(branchWants(r('safari', 'beforeImage', 'right', {unobservable: true})), {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'});
  assert.deepEqual(branchWants(r('electron', 'beforeImage', 'right', {unobservable: true})), {ok: true}, 'Chromium as main');
  assert.deepEqual(CELLS.filter(c => c.unobservable).map(c => c.id), ['beforeImage', 'returnSel', 'evenedImage']);
  // #742's rows: the plain editor only, its own document; the late row Safari's to judge, Chromium's reported only.
  assert.deepEqual(CELLS.filter(c => c.doc).map(c => [c.id, cellTargets(c), c.doc]), [['evenedImage', ['ce'], 'evened'], ['evenedLate', ['ce'], 'evened']]);
  assert.deepEqual(cellTargets(CELLS.find(c => c.id === 'blockEnd')), RICH_TARGETS);
  assert.deepEqual(branchWants(r('safari', 'evenedImage', 'right', {unobservable: true, mainConfirms: true})),
    {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'}, 'the right text reads as the image taken');
  assert.deepEqual(branchWants(r('safari', 'evenedLate', 'wrong', {mainConfirms: true})), {ok: false, errorName: 'typeUnconfirmed'});
  assert.equal(residualIn(CELLS.find(c => c.id === 'evenedLate'), 'electron'), true);
  assert.equal(residualIn(CELLS.find(c => c.id === 'evenedLate'), 'safari'), false);
  assert.deepEqual(CELLS.filter(c => c.unsure).map(c => c.id), ['returnSel']);
  assert.deepEqual(branchWants(r('safari', 'firstMid', 'right')), {ok: true}, 'the first block counts alike');
  assert.deepEqual(branchWants(r('safari', 'returnFirst', 'right', {text: 'X\nQ'})), {ok: true}, 'main\'s read-back in the first block');
  assert.deepEqual(branchWants(r('chrome', 'returnFirst', 'right', {text: 'X\nQ'})), {ok: true});
  assert.equal(pastFirstBlock({target: 'pm', cell: 'returnFirst'}), false);
  assert.deepEqual(branchWants({...r('safari', 'areaLine2', 'right'), target: 'area'}), {ok: true}, 'a plain control');
  assert.deepEqual(branchWants(r('safari', 'secretLater', 'right', {concealed: true})), {ok: false, errorName: 'typeUnconfirmed', reason: 'concealedMismatch'},
    'a concealed request past Safari\'s first block keeps main\'s answer');
  assert.equal(branchWants(r('chrome', 'secretLater', 'right', {concealed: true})), null, 'held to main\'s answer alone');
  assert.equal(branchWants(r('chrome', 'otherSideEnd', 'wrong', {residual: true})), null);
  assert.equal(residualIn(CELLS.find(c => c.id === 'otherSideEnd'), 'chrome'), true);
  assert.equal(residualIn(CELLS.find(c => c.id === 'otherSideEnd'), 'safari'), false, 'Safari\'s markers tell the sides of a break apart');
  assert.equal(residualIn(CELLS.find(c => c.id === 'blockEnd'), 'chrome'), false);
  assert.equal(pastFirstBlock({target: 'ce', cell: 'laterMid'}), true);
  assert.equal(pastFirstBlock({target: 'input', cell: 'inputMid'}), false);
  assert.equal(textOf(CELLS.find(c => c.id === 'returnTyped')), 'X\nQ');
  assert.equal(textOf(CELLS.find(c => c.id === 'returnSel')), 'XQ\n');
  assert.equal(textOf(CELLS.find(c => c.id === 'blockEnd')), 'XQ');
  assert.equal(textOf(CELLS.find(c => c.id === 'secretLater')), 'XQ');
  assert.ok(CELLS.filter(c => c.concealed).length >= 2);
  assert.equal(textOf(CONTROLS[0]), 'XQ');
});

const OK = {ok: true, meta: {typeReadback: {confirmed: true}}};
const UNPLACED = {ok: false, errorName: 'typeUnconfirmed', meta: {typeReadback: {reason: 'selectionUnplaced'}}};
const CONCEALED = {ok: false, errorName: 'typeUnconfirmed', meta: {typeReadback: {reason: 'concealedMismatch', concealed: true}}};
// A pair of reports where every placement types right and wrong rows in both editors, as the gate needs: main (with
// #716) unplaced in Safari past the first block, ok in Chromium; a concealed row each.
function reports({branchAnswer = () => (OK), mainAnswer = lane => (lane === 'safari' ? UNPLACED : OK)} = {}) {
  const rows = engine => PLACEMENTS.flatMap(([lane, placement]) => RICH_TARGETS.flatMap(target => [
    {lane, placement, target, cell: 'firstMid', truth: 'right', rep: 0, type: OK},
    {lane, placement, target, cell: 'returnFirst', truth: 'right', rep: 0, type: OK},
    {lane, placement, target, cell: 'blockEnd', truth: 'right', rep: 0, type: engine === 'main' ? mainAnswer(lane) : branchAnswer(lane)},
    {lane, placement, target, cell: 'dropLater', truth: 'wrong', rep: 0, type: {ok: false, errorName: 'typeUnconfirmed'}},
    {lane, placement, target, cell: 'otherSideEnd', truth: 'wrong', residual: lane !== 'safari', rep: 0,
      type: lane === 'safari' ? {ok: false, errorName: 'typeUnconfirmed'} : OK},
    {lane, placement, target, cell: 'secretLater', truth: 'right', concealed: true, rep: 0, type: lane === 'safari' ? CONCEALED : OK},
  ])).concat(PLACEMENTS.map(([lane, placement]) => ({lane, placement, target: 'ce', cell: 'evenedLate', truth: 'wrong', residual: lane !== 'safari',
    mainConfirms: true, rep: 0, type: engine === 'main' || lane !== 'safari' ? OK : {ok: false, errorName: 'typeUnconfirmed'}})));
  const lanes = Object.fromEntries(PLACEMENTS.map(([lane]) => [lane, {done: true}]));
  return {main: {label: 'main', reps: 1, lanes, rows: rows('main')}, branch: {label: 'branch', reps: 3, lanes, rows: rows('branch')}};
}
const failuresOf = pair => cellsVerdict(pair).failures.join('\n');

test('the verdict: main shows Safari\'s fault past the first block, the branch answers as it must', () => {
  assert.deepEqual(cellsVerdict(reports()).failures, []);
  assert.match(failuresOf(reports({mainAnswer: () => (OK)})), /main safari .* ok, so the control does not show the fault/);
  assert.doesNotMatch(failuresOf(reports({mainAnswer: () => (OK)})), /main chrome/, 'Chromium is no control since #716');
  assert.match(failuresOf(reports({branchAnswer: lane => (lane === 'safari' ? UNPLACED : OK)})),
    /branch safari front pm blockEnd rep 0: right, answered typeUnconfirmed selectionUnplaced, wanted ok/);
  const wrongOk = reports();
  wrongOk.branch.rows.find(r => r.cell === 'dropLater').type = OK;
  assert.match(failuresOf(wrongOk), /dropLater rep 0: wrong, answered ok, wanted typeUnconfirmed/);
  const otherSide = reports();
  otherSide.branch.rows.find(r => r.lane === 'safari' && r.cell === 'otherSideEnd').type = OK;
  assert.match(failuresOf(otherSide), /safari front pm otherSideEnd rep 0: wrong, answered ok/, 'a false confirmation in Safari');
  const noted = reports();
  noted.branch.rows.find(r => r.lane === 'safari' && r.cell === 'blockEnd').type = {ok: true, meta: {typeReadback: {confirmed: false}}, note: 'not read back'};
  noted.branch.rows.find(r => r.lane === 'chrome' && r.cell === 'blockEnd').type = {ok: true, meta: {typeReadback: {confirmed: false}}};
  assert.match(failuresOf(noted), /branch safari front pm blockEnd rep 0: right, answered ok\/unconfirmed, wanted ok/, 'an ok that confirmed nothing is no keep');
  assert.match(failuresOf(noted), /branch chrome front pm blockEnd rep 0: answered ok\/unconfirmed where main answered ok/);
  const firstReturn = reports();
  firstReturn.main.rows.find(r => r.lane === 'safari' && r.cell === 'returnFirst').type = {ok: false, errorName: 'typeUnconfirmed'};
  assert.match(failuresOf(firstReturn), /main safari front pm returnFirst: typeUnconfirmed on a control row/, 'a first-block row is a control');
  const unread = reports();
  unread.branch.rows[0].truth = null;
  assert.match(failuresOf(unread), /the page showed no selection/);
  const thin = reports();
  thin.branch.reps = 1;
  assert.match(failuresOf(thin), /1 reps, 3 required/);
  // A right Safari row whose result a wrong one reads as: typeUnconfirmed with selectionUnplaced, and nothing else.
  for (const [type, failure] of [[UNPLACED, null], [OK, /returnSel rep 0: right, answered ok, wanted typeUnconfirmed selectionUnplaced/],
    [{ok: false, errorName: 'typeUnconfirmed', meta: {typeReadback: {reason: 'valueMismatch'}}}, /returnSel rep 0: right, answered typeUnconfirmed valueMismatch/]]) {
    const pinned = reports();
    pinned.branch.rows.push({lane: 'safari', placement: 'front', target: 'ce', cell: 'returnSel', truth: 'right', unsure: true, unobservable: true, rep: 0, type});
    if (failure) assert.match(failuresOf(pinned), failure);
    else assert.deepEqual(cellsVerdict(pinned).failures, []);
  }
  // #742's control: main confirms the text Safari's page put past the image, in every Safari placement.
  const fixed = reports();
  fixed.main.rows.find(r => r.lane === 'safari' && r.cell === 'evenedLate').type = {ok: false, errorName: 'typeUnconfirmed'};
  assert.match(failuresOf(fixed), /main safari front ce evenedLate rep 0: typeUnconfirmed, so the control does not show #742's fault/);
  const unshown = reports();
  unshown.main.rows = unshown.main.rows.filter(r => !(r.lane === 'safari' && r.placement === 'covered' && r.cell === 'evenedLate'));
  assert.match(failuresOf(unshown), /main safari covered: no evenedLate row the page typed late/);
  const imageRight = reports();
  imageRight.main.rows.push({lane: 'safari', placement: 'front', target: 'ce', cell: 'evenedImage', truth: 'right', unobservable: true, mainConfirms: true, rep: 0, type: OK});
  imageRight.branch.rows.push({lane: 'safari', placement: 'front', target: 'ce', cell: 'evenedImage', truth: 'right', unobservable: true, mainConfirms: true, rep: 0, type: UNPLACED});
  assert.deepEqual(cellsVerdict(imageRight).failures, [], 'main confirms the right text there: no fault of #719\'s to show');
  const lateOk = reports();
  lateOk.branch.rows.find(r => r.lane === 'safari' && r.cell === 'evenedLate').type = OK;
  assert.match(failuresOf(lateOk), /branch safari front ce evenedLate rep 0: wrong, answered ok, wanted typeUnconfirmed/);
  const noWrong = reports();
  noWrong.branch.rows = noWrong.branch.rows.filter(r => !(r.lane === 'electron' && r.placement === 'covered' && r.cell === 'dropLater'));
  assert.match(failuresOf(noWrong), /branch electron covered pm: no wrong row/);
  assert.match(cellsVerdict({main: null, branch: reports().branch}).failures.join('\n'), /main: no report/);
});

test('the verdict: Chromium confirms as main did, and a concealed row answers as main did and asks no marker', () => {
  const chromium = reports();
  chromium.main.rows.find(r => r.lane === 'electron' && r.cell === 'otherSideEnd').type = {ok: false, errorName: 'typeUnconfirmed'};
  assert.match(failuresOf(chromium), /branch electron front pm otherSideEnd rep 0: answered ok where main answered typeUnconfirmed/,
    'a residual row is held to main as well');
  const reason = reports();
  reason.main.rows.find(r => r.lane === 'chrome' && r.cell === 'dropLater').type = {ok: false, errorName: 'typeUnconfirmed', meta: {typeReadback: {reason: 'valueMismatch'}}};
  assert.deepEqual(cellsVerdict(reason).failures, [], 'a Chromium row is held to main by whether it confirmed');
  const concealedOk = reports();
  concealedOk.branch.rows.find(r => r.lane === 'safari' && r.cell === 'secretLater').type = OK;
  assert.match(failuresOf(concealedOk), /branch safari front pm secretLater rep 0: answered ok where main answered typeUnconfirmed\/concealedMismatch/);
  const concealedChrome = reports();
  concealedChrome.branch.rows.find(r => r.lane === 'chrome' && r.cell === 'secretLater').type = CONCEALED;
  assert.match(failuresOf(concealedChrome), /branch chrome front pm secretLater rep 0: answered typeUnconfirmed\/concealedMismatch where main answered ok/);
  const marked = reports();
  marked.branch.rows.find(r => r.lane === 'safari' && r.cell === 'secretLater').type = {...CONCEALED, meta: {typeReadback: {...CONCEALED.meta.typeReadback, markers: 'unread'}}};
  assert.match(failuresOf(marked), /secretLater rep 0: a concealed request's record names a marker read/);
  const unmatched = reports();
  unmatched.main.rows = unmatched.main.rows.filter(r => !(r.lane === 'chrome' && r.cell === 'secretLater'));
  assert.match(failuresOf(unmatched), /branch chrome front pm secretLater rep 0: main has no row to hold it to/);
});

test('the tally and the cost read the answers and the read-back\'s own times', () => {
  const {branch} = reports();
  const tally = cellsTally(branch);
  assert.equal(tally.right.chrome.ok, 8);
  assert.equal(tally.right.safari.ok, 12);
  assert.equal(tally.right.safari['typeUnconfirmed/concealedMismatch'], 4);
  assert.equal(tally.wrong.safari.typeUnconfirmed, 10);
  assert.equal(tally.residual.chrome.ok, 3);
  const timed = {rows: [{lane: 'chrome', truth: 'right', wallMs: 30, type: {meta: {typeReadback: {snapshotMs: 4, pollMs: 20}}}},
    {lane: 'chrome', truth: 'right', wallMs: 50, type: {meta: {typeReadback: {snapshotMs: 6, pollMs: 40}}}}]};
  const cost = cellsCost(timed, () => true);
  assert.deepEqual(cost.all.snapshotMs, {n: 2, p50: 4, p95: 6});
  assert.deepEqual(cost.byLane.chrome.wallMs, {n: 2, p50: 30, p95: 50});
});
