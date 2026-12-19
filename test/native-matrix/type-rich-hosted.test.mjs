// #716's type_text rows (scripts/native-matrix/type-rich-hosted.mjs): a row's truth by the page's own reading, what the
// branch must answer, and the verdict over main's engine and the branch's. The stage runs only on a hosted runner (the
// gate type-rich).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CELLS, CONTROLS, PLACEMENTS, RICH_TARGETS, branchWants, cellTruth, cellsCost, cellsTally, cellsVerdict, pastFirstBlock, textOf}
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
});

test('the branch: ok over right text, typeUnconfirmed over wrong, Safari past its first block unplaced; residual rows reported only', () => {
  const r = (lane, cell, truth, extra = {}) => ({lane, placement: 'front', target: 'pm', cell, truth, ...extra});
  assert.deepEqual(branchWants(r('chrome', 'blockEnd', 'right')), {ok: true});
  assert.deepEqual(branchWants(r('electron', 'blockEnd', 'wrong')), {ok: false, errorName: 'typeUnconfirmed'});
  assert.deepEqual(branchWants(r('safari', 'blockEnd', 'right')), {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'});
  assert.deepEqual(branchWants(r('safari', 'returnTyped', 'right', {text: 'X\nQ'})), {ok: false, errorName: 'typeUnconfirmed'},
    'Safari shows a typed Return as two breaks');
  assert.deepEqual(branchWants(r('chrome', 'returnSel', 'right', {unsure: true})), {ok: false, errorName: 'typeUnconfirmed'},
    'an ending Return over a selection to a block\'s end reads as a wrong result too');
  assert.deepEqual(branchWants(r('safari', 'firstMid', 'right')), {ok: true}, 'the first block counts alike');
  assert.deepEqual(branchWants({...r('safari', 'areaLine2', 'right'), target: 'area'}), {ok: true}, 'a plain control');
  assert.equal(branchWants(r('chrome', 'otherSideEnd', 'wrong', {residual: true})), null);
  assert.equal(pastFirstBlock({target: 'ce', cell: 'laterMid'}), true);
  assert.equal(pastFirstBlock({target: 'input', cell: 'inputMid'}), false);
  assert.equal(textOf(CELLS.find(c => c.id === 'returnTyped')), 'X\nQ');
  assert.equal(textOf(CELLS.find(c => c.id === 'returnSel')), 'XQ\n');
  assert.equal(textOf(CELLS.find(c => c.id === 'blockEnd')), 'XQ');
  assert.equal(textOf(CONTROLS[0]), 'XQ');
});

// A pair of reports where every placement types right and wrong rows in both editors, as the gate needs.
function reports({branchAnswer = () => ({ok: true}), mainAnswer = () => ({ok: false, errorName: 'typeUnconfirmed'})} = {}) {
  const rows = engine => PLACEMENTS.flatMap(([lane, placement]) => RICH_TARGETS.flatMap(target => [
    {lane, placement, target, cell: 'firstMid', truth: 'right', rep: 0, type: {ok: true}},
    {lane, placement, target, cell: 'blockEnd', truth: 'right', rep: 0, type: engine === 'main' ? mainAnswer() : lane === 'safari'
      ? {ok: false, errorName: 'typeUnconfirmed', meta: {typeReadback: {reason: 'selectionUnplaced'}}} : branchAnswer()},
    {lane, placement, target, cell: 'dropLater', truth: 'wrong', rep: 0, type: {ok: false, errorName: 'typeUnconfirmed'}},
    {lane, placement, target, cell: 'otherSideEnd', truth: 'wrong', residual: true, rep: 0, type: {ok: true}},
  ]));
  const lanes = Object.fromEntries(PLACEMENTS.map(([lane]) => [lane, {done: true}]));
  return {main: {label: 'main', reps: 1, lanes, rows: rows('main')}, branch: {label: 'branch', reps: 3, lanes, rows: rows('branch')}};
}

test('the verdict: main shows the fault on every right row past the first block, the branch answers as it must', () => {
  assert.deepEqual(cellsVerdict(reports()).failures, []);
  assert.match(cellsVerdict(reports({mainAnswer: () => ({ok: true})})).failures.join('\n'), /main .* ok, so the control does not show the fault/);
  assert.match(cellsVerdict(reports({branchAnswer: () => ({ok: false, errorName: 'typeUnconfirmed'})})).failures.join('\n'), /branch chrome front pm blockEnd rep 0: right, answered typeUnconfirmed/);
  const wrongOk = reports();
  wrongOk.branch.rows.find(r => r.cell === 'dropLater').type = {ok: true};
  assert.match(cellsVerdict(wrongOk).failures.join('\n'), /dropLater rep 0: wrong, answered ok, wanted typeUnconfirmed/);
  const safariMismatch = reports();
  safariMismatch.branch.rows.find(r => r.lane === 'safari' && r.cell === 'blockEnd').type = {ok: false, errorName: 'typeUnconfirmed', meta: {typeReadback: {reason: 'valueMismatch'}}};
  assert.match(cellsVerdict(safariMismatch).failures.join('\n'), /safari .* wanted typeUnconfirmed selectionUnplaced/);
  const unread = reports();
  unread.branch.rows[0].truth = null;
  assert.match(cellsVerdict(unread).failures.join('\n'), /the page showed no selection/);
  const thin = reports();
  thin.branch.reps = 1;
  assert.match(cellsVerdict(thin).failures.join('\n'), /1 reps, 3 required/);
  const noWrong = reports();
  noWrong.branch.rows = noWrong.branch.rows.filter(r => !(r.lane === 'electron' && r.placement === 'covered' && r.cell === 'dropLater'));
  assert.match(cellsVerdict(noWrong).failures.join('\n'), /branch electron covered pm: no wrong row/);
  assert.match(cellsVerdict({main: null, branch: reports().branch}).failures.join('\n'), /main: no report/);
});

test('the tally and the cost read the answers and the read-back\'s own times', () => {
  const {branch} = reports();
  const tally = cellsTally(branch);
  assert.equal(tally.right.chrome.ok, 4);
  assert.equal(tally.right.safari['typeUnconfirmed/selectionUnplaced'], 4);
  assert.equal(tally.residual.chrome.ok, 2);
  const timed = {rows: [{lane: 'chrome', truth: 'right', wallMs: 30, type: {meta: {typeReadback: {snapshotMs: 4, pollMs: 20}}}},
    {lane: 'chrome', truth: 'right', wallMs: 50, type: {meta: {typeReadback: {snapshotMs: 6, pollMs: 40}}}}]};
  const cost = cellsCost(timed, () => true);
  assert.deepEqual(cost.all.snapshotMs, {n: 2, p50: 4, p95: 6});
  assert.deepEqual(cost.byLane.chrome.wallMs, {n: 2, p50: 30, p95: 50});
});
