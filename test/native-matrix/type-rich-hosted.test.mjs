// #716's and #719's type_text rows (scripts/native-matrix/type-rich-hosted.mjs): a row's truth by the page's own reading, what the
// branch must answer, and the verdict over main's engine and the branch's. The stage runs only on a hosted runner (the
// gate type-rich).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CELLS, CONTROLS, DIV_LINE_PREDICTED, PLACEMENTS, RICH_TARGETS, branchWants, cellRuns, cellTargets, cellTruth, cellsCost, cellsTally, cellsVerdict, divCase,
  divLanding, divLineVerdict, landedAs, landedLate, proofReadings, pastFirstBlock, residualIn, safariWrongOks, textOf, unproven}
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
  assert.deepEqual(CELLS.filter(c => c.unobservable).map(c => c.id), ['beforeImage', 'afterImage', 'returnSel', 'evenedImage', 'evenedLate', 'divImage', 'divImageLate',
    'afterImageTaken', 'afterImageEarly']);
  // #742's rows: the plain editor only, each its own document; the late rows Safari's to judge, Chromium's evened one
  // reported only; #742's own shape in Safari only. Main's answer pinned in each, Safari's reading taken.
  assert.deepEqual(CELLS.filter(c => c.doc === 'evened').map(c => [c.id, cellTargets(c)]), [['evenedImage', ['ce']], ['evenedLate', ['ce']]]);
  assert.deepEqual(CELLS.filter(c => c.doc === 'divsImage').map(c => [c.id, cellTargets(c), c.wrong ?? null]), [['divImage', ['ce'], null], ['divImageLate', ['ce'], 'late']]);
  assert.equal(cellRuns(CELLS.find(c => c.id === 'divImageLate'), 'ce', 'safari'), true);
  assert.equal(cellRuns(CELLS.find(c => c.id === 'divImageLate'), 'ce', 'electron'), false);
  // #719's image-before rows: the gate's own document at afterImage's place, Safari's plain editor only.
  assert.deepEqual(CELLS.filter(c => c.wrong === 'imageTaken' || c.wrong === 'early').map(c => [c.id, c.place, cellTargets(c), c.lanes, c.wrong, c.doc ?? null]),
    [['afterImageTaken', 'afterImage', ['ce'], ['safari'], 'imageTaken', null], ['afterImageEarly', 'afterImage', ['ce'], ['safari'], 'early', null]]);
  assert.equal(textOf(CELLS.find(c => c.id === 'afterImageTaken')), 'XQ');
  assert.deepEqual(branchWants(r('safari', 'afterImage', 'right', {unobservable: true})), {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'},
    'text typed right after an image reads as the image taken');
  assert.deepEqual(CELLS.filter(c => c.axReads).map(c => [c.id, c.mainWants]), [['evenedImage', 'typeUnconfirmed/selectionUnplaced'],
    ['evenedLate', 'typeUnconfirmed/selectionUnplaced'], ['divImage', 'ok'], ['divImageLate', 'ok'],
    ['afterImageTaken', 'typeUnconfirmed/selectionUnplaced'], ['afterImageEarly', 'typeUnconfirmed/selectionUnplaced']]);
  assert.deepEqual(cellTargets(CELLS.find(c => c.id === 'blockEnd')), RICH_TARGETS);
  assert.deepEqual(branchWants(r('safari', 'evenedImage', 'right', {unobservable: true, mainWants: 'typeUnconfirmed/selectionUnplaced'})),
    {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'}, 'the right text reads as the image taken');
  assert.deepEqual(branchWants(r('safari', 'evenedLate', 'wrong', {mainWants: 'typeUnconfirmed/selectionUnplaced'})), {ok: false, errorName: 'typeUnconfirmed'});
  assert.deepEqual(branchWants(r('safari', 'evenedLate', 'right', {unobservable: true, mainWants: 'typeUnconfirmed/selectionUnplaced'})),
    {ok: false, errorName: 'typeUnconfirmed', reason: 'selectionUnplaced'}, 'a repetition the page typed right is judged as the right row it is');
  // The div-line rows: Safari's plain editor only, judged apart.
  assert.deepEqual(CELLS.filter(c => c.divLine).map(c => c.id), ['divReturnList', 'divTextList', 'divBrList', 'divReturnPlain', 'divTextPlain', 'divBrPlain']);
  assert.deepEqual(Object.keys(DIV_LINE_PREDICTED).sort(), CELLS.filter(c => c.divLine).map(c => c.id).sort());
  assert.equal(cellRuns(CELLS.find(c => c.id === 'divBrList'), 'ce', 'safari'), true);
  assert.equal(cellRuns(CELLS.find(c => c.id === 'divBrList'), 'ce', 'chrome'), false);
  assert.equal(cellRuns(CELLS.find(c => c.id === 'divBrList'), 'pm', 'safari'), false);
  assert.equal(branchWants(r('safari', 'divBrList', 'wrong', {divLine: true})), null, 'judged by divLineVerdict');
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
// #742's late landing, as the page's DOM shows it, in each of its documents; Safari's reading of the field, before and after.
const EVENED = 'Top line\u2029\ufffcmid\ufffctail end';
const LATE = {text: 'XQ', rest: {serial: {text: EVENED, start: 13, end: 13, inside: true}}, typed: {serial: {text: 'Top line\u2029\ufffcmid\ufffcXQtail end'}}};
const DIV_IMAGE = 'Top line\u2029\u2029point one\u2029alpha\ufffc words\u2029last line';
const DIV_LATE = {text: 'XQ', rest: {serial: {text: DIV_IMAGE, start: 25, end: 25, inside: true}},
  typed: {serial: {text: 'Top line\u2029\u2029point one\u2029alpha\ufffcXQ words\u2029last line'}}};
// #719's image-before landings on the gate's document: the image right before the caret taken, the text put before it,
// and the right text after it.
const LOGO_LINE = 'line two\u2029Logo \ufffc after image.\u2029A bold', AT = LOGO_LINE.indexOf('\ufffc') + 1;
const TAKEN = {text: 'XQ', rest: {serial: {text: LOGO_LINE, start: AT, end: AT, inside: true}}, typed: {serial: {text: LOGO_LINE.slice(0, AT - 1) + 'XQ' + LOGO_LINE.slice(AT)}}};
const EARLY = {...TAKEN, typed: {serial: {text: LOGO_LINE.slice(0, AT - 1) + 'XQ' + LOGO_LINE.slice(AT - 1)}}};
const AFTER = {...TAKEN, typed: {serial: {text: LOGO_LINE.slice(0, AT) + 'XQ' + LOGO_LINE.slice(AT)}}};
const READ = {before: {value: 'v', selectedRange: {location: 23, length: 0}}, after: {value: 'w', selectedRange: {location: 25, length: 0}}};
// The div-line rows in each Safari placement, each landed as asked and answered as the fake predicts, with Safari's
// reading after the typing (a `<br>` read as the new line).
const DIVS = {List: 'Top line\u2029\u2029point one\u2029alpha words\u2029last line', Plain: 'Top line\u2029point one\u2029alpha words\u2029last line'};
function divRow(engine, placement, cell, {landing, answer, after} = {}) {
  const kind = cell.endsWith('List') ? 'List' : 'Plain', text = cell.startsWith('divText') ? 'XQ' : 'X\nQ', rest = DIVS[kind], at = rest.indexOf('alpha') + 5;
  const lands = landing ?? (cell.startsWith('divBr') ? 'br' : 'right');
  const typed = rest.slice(0, at) + (lands === 'br' ? text : text.replace(/\n/g, '\u2029')) + rest.slice(at);
  const want = DIV_LINE_PREDICTED[`${lands === 'br' ? 'divBr' : text.includes('\n') ? 'divReturn' : 'divText'}${kind}`][engine];
  const type = answer ?? (want === 'ok' ? OK : UNPLACED);
  return {lane: 'safari', placement, target: 'ce', cell, divLine: true, rep: 0, text, truth: lands === 'br' ? 'wrong' : 'right',
    rest: {serial: {text: rest, start: at, end: at, inside: true}}, typed: {serial: {text: typed}},
    type: {...type, meta: {typeReadback: {...type.meta?.typeReadback, markers: kind === 'List' ? 'placed' : 'plain'}}},
    ax: {before: {value: 'Top line\npoint one\nalpha words\nlast line', selectedRange: {location: 25, length: 0}}, after: after ?? {value: 'v', selectedRange: {location: 20, length: 0}}}};
}
const divRows = engine => PLACEMENTS.filter(([lane]) => lane === 'safari').flatMap(([, placement]) => Object.keys(DIV_LINE_PREDICTED).map(cell => divRow(engine, placement, cell)));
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
  ])).concat(PLACEMENTS.map(([lane, placement]) => ({lane, placement, target: 'ce', cell: 'evenedLate', wrong: 'late', truth: 'wrong', residual: lane !== 'safari',
    unobservable: true, axReads: true, mainWants: 'typeUnconfirmed/selectionUnplaced', rep: 0, ...LATE, ...(lane === 'safari' ? {ax: structuredClone(READ)} : {}),
    type: lane !== 'safari' ? OK : engine === 'main' ? UNPLACED : {ok: false, errorName: 'typeUnconfirmed'}})))
    .concat(PLACEMENTS.filter(([lane]) => lane === 'safari').map(([lane, placement]) => ({lane, placement, target: 'ce', cell: 'divImageLate', wrong: 'late',
      truth: 'wrong', unobservable: true, axReads: true, mainWants: 'ok', rep: 0, ...DIV_LATE, ax: structuredClone(READ),
      type: engine === 'main' ? OK : {ok: false, errorName: 'typeUnconfirmed'}})))
    .concat(PLACEMENTS.filter(([lane]) => lane === 'safari').flatMap(([lane, placement]) => [['afterImageTaken', 'imageTaken', TAKEN], ['afterImageEarly', 'early', EARLY]]
      .map(([cell, wrong, landing]) => ({lane, placement, target: 'ce', cell, wrong, truth: 'wrong', unobservable: true, axReads: true,
        mainWants: 'typeUnconfirmed/selectionUnplaced', rep: 0, ...landing, ax: structuredClone(READ), type: UNPLACED}))))
    .concat(divRows(engine));
  const lanes = Object.fromEntries(PLACEMENTS.map(([lane]) => [lane, {done: true}]));
  return {main: {label: 'main', reps: 1, lanes, rows: rows('main')}, branch: {label: 'branch', reps: 3, lanes, rows: rows('branch')}};
}
const failuresOf = pair => cellsVerdict(pair).failures.join('\n');

test('the div-line check: each row as the page landed it, both engines read, the fake\'s predictions reported', () => {
  assert.deepEqual(cellsVerdict(reports()).failures, []);
  const quiet = divLineVerdict(reports());
  assert.deepEqual(quiet.findings, [], 'every answer as predicted, a <br> read as the new line, one break between lines');
  assert.equal(divCase(divRow('branch', 'front', 'divBrList')), 'divBrList');
  assert.equal(divLanding(divRow('branch', 'front', 'divBrList', {landing: 'right'})), 'right');
  assert.equal(divCase(divRow('branch', 'front', 'divBrList', {landing: 'right'})), 'divReturnList', 'a <br> the page did not make counts as the new line it made');
  const failuresIn = mutate => { const pair = reports(); mutate(pair); return divLineVerdict(pair); };
  // Unread: no proof.
  let v = failuresIn(pair => { pair.branch.rows.find(r => r.cell === 'divTextPlain').truth = null; });
  assert.ok(v.failures.some(f => /divTextPlain rep 0: div-line row unread/.test(f)), v.failures.join('\n'));
  v = failuresIn(pair => { pair.main.rows.find(r => r.cell === 'divReturnList').type = {ok: true, meta: {typeReadback: {confirmed: false}}}; });
  assert.ok(v.failures.some(f => /main safari front ce divReturnList rep 0: div-line row with no answer read back/.test(f)), v.failures.join('\n'));
  // A case no row landed as: no proof of it.
  v = failuresIn(pair => { for (const r of pair.branch.rows.filter(x => x.cell === 'divBrList' && x.placement === 'covered')) r.typed = {serial: {text: r.rest.serial.text}}; });
  assert.ok(v.failures.some(f => /branch safari covered: no divBrList landing read/.test(f)), v.failures.join('\n'));
  assert.ok(v.findings.some(f => /landed neither right nor as a <br>/.test(f)));
  // A wrong landing #719 confirms by its markers; plain text it refuses where main confirms.
  v = failuresIn(pair => { pair.branch.rows.find(r => r.cell === 'divBrList').type = {...OK, meta: {typeReadback: {confirmed: true, markers: 'placed'}}}; });
  assert.ok(v.failures.some(f => /branch safari front ce divBrList rep 0: wrong by the page \(divBrList\), confirmed by the markers/.test(f)), v.failures.join('\n'));
  v = failuresIn(pair => { pair.branch.rows.find(r => r.cell === 'divTextList').type = UNPLACED; });
  assert.ok(v.failures.some(f => /divTextList rep 0: plain text typeUnconfirmed\/selectionUnplaced where main confirmed it/.test(f)), v.failures.join('\n'));
  // No reading, no proof: two missing readings never read alike.
  v = failuresIn(pair => { for (const r of pair.main.rows.filter(x => x.placement === 'front' && /^div(Return|Br)List$/.test(x.cell))) r.ax.after = null; });
  assert.ok(v.failures.some(f => /main safari front ce divReturnList rep 0: div-line row unread \(no reading of the field after the typing\)/.test(f)), v.failures.join('\n'));
  assert.ok(v.failures.some(f => /main safari front: no divBrList landing read/.test(f)), v.failures.join('\n'));
  assert.equal(unproven(divRow('main', 'front', 'divBrList')), null);
  // A wrong landing no case names, confirmed: counted, and a failure by the markers.
  v = failuresIn(pair => {
    const r = pair.branch.rows.find(x => x.cell === 'divBrList' && x.placement === 'front');
    r.typed = {serial: {text: r.rest.serial.text.replace('alpha', 'alphaQ')}};
    r.type = {...OK, meta: {typeReadback: {confirmed: true, markers: 'placed'}}};
  });
  assert.ok(v.failures.some(f => /branch safari front ce divBrList rep 0: wrong by the page \(other\), confirmed by the markers/.test(f)), v.failures.join('\n'));
  // On main's unchanged path a <br> main confirms is #719's too: no failure, as predicted.
  assert.ok(!quiet.failures.some(f => /divBrPlain/.test(f)));
  // Where Safari differs from the fake: reported, not failed.
  v = failuresIn(pair => {
    pair.branch.rows.find(r => r.cell === 'divReturnList').type = {...OK, meta: {typeReadback: {confirmed: true, markers: 'placed'}}};
    pair.main.rows.find(r => r.cell === 'divBrList').ax.after = {value: 'w', selectedRange: {location: 21, length: 0}};
    pair.branch.rows.find(r => r.cell === 'divTextPlain' && r.placement === 'front').ax.before = {value: 'Top line\n\npoint one', selectedRange: {location: 25, length: 0}};
  });
  assert.deepEqual(v.failures, []);
  assert.ok(v.findings.some(f => /branch front divReturnList \(divReturnList rep 0\): answered ok, the fake predicts typeUnconfirmed\/selectionUnplaced/.test(f)), v.findings.join('\n'));
  assert.ok(v.findings.some(f => /main front List: a <br> reads unlike the new line/.test(f)), v.findings.join('\n'));
  assert.ok(v.findings.some(f => /breaks between lines \[2\]; the fake predicts one each/.test(f)), v.findings.join('\n'));
});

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
  // #742's rows: main's answer pinned to what it was seen to answer, a late row's only where the page typed late.
  const unpinned = reports();
  unpinned.main.rows.find(r => r.lane === 'safari' && r.cell === 'evenedLate').type = OK;
  assert.match(failuresOf(unpinned), /main safari front ce evenedLate rep 0: ok on the late landing, where main was seen to answer typeUnconfirmed\/selectionUnplaced/);
  const lateRefused = reports();
  lateRefused.main.rows.find(r => r.lane === 'safari' && r.placement === 'covered' && r.cell === 'divImageLate').type = UNPLACED;
  assert.match(failuresOf(lateRefused), /main safari covered ce divImageLate rep 0: typeUnconfirmed\/selectionUnplaced on the late landing, where main was seen to answer ok/);
  const unshown = reports();
  unshown.main.rows = unshown.main.rows.filter(r => !(r.lane === 'safari' && r.placement === 'covered' && r.cell === 'evenedLate'));
  assert.match(failuresOf(unshown), /main safari covered: no evenedLate repetition the page typed late and Safari's reading read/);
  // A repetition counts only where the page typed late: one that went wrong otherwise is no proof of #742, on either engine.
  const elsewhere = reports();
  const other = elsewhere.branch.rows.find(r => r.lane === 'safari' && r.placement === 'front' && r.cell === 'divImageLate');
  other.typed = {serial: {text: 'Top line\u2029\u2029point one\u2029alphaX\ufffc words\u2029last line'}};
  assert.equal(landedLate(other), false);
  assert.match(failuresOf(elsewhere), /branch safari front: no divImageLate repetition the page typed late/);
  assert.equal(landedLate({...LATE}), true);
  assert.equal(landedLate({...DIV_LATE}), true);
  const mainElsewhere = reports();
  mainElsewhere.main.rows.find(r => r.lane === 'safari' && r.placement === 'front' && r.cell === 'divImageLate').typed = other.typed;
  assert.match(failuresOf(mainElsewhere), /main safari front: no divImageLate repetition the page typed late/);
  // Read in full or no proof: Safari's reading before and after, an answer after delivery.
  for (const [mutate, why] of [[r => { r.ax.before = null; }, /no reading of the field before the typing/],
    [r => { r.ax.after = {value: null, selectedRange: null}; }, /no reading of the field after the typing/],
    [r => { r.ax.before = {...r.ax.before, selectedRangeError: -25212}; }, /no reading of the field before the typing/],
    [r => { r.type = {ok: false, errorName: 'appChangedByPeer'}; }, /answered appChangedByPeer, not after delivery/]]) {
    const pair = reports();
    mutate(pair.main.rows.find(r => r.lane === 'safari' && r.placement === 'front' && r.cell === 'divImageLate'));
    assert.match(failuresOf(pair), new RegExp(`main safari front ce divImageLate rep 0: unread \\(${why.source}\\), so no proof`));
    assert.match(failuresOf(pair), /main safari front: no divImageLate repetition the page typed late and Safari's reading read/);
  }
  const imageRight = reports();
  for (const [engine, type] of [['main', OK], ['branch', UNPLACED]]) {
    imageRight[engine].rows.push({lane: 'safari', placement: 'front', target: 'ce', cell: 'divImage', truth: 'right', unobservable: true, axReads: true,
      mainWants: 'ok', rep: 0, ax: structuredClone(READ), type});
  }
  assert.deepEqual(cellsVerdict(imageRight).failures, [], 'main confirms the right text there, as seen: no fault of #719\'s to show');
  imageRight.main.rows.at(-1).type = UNPLACED;
  assert.match(failuresOf(imageRight), /main safari front ce divImage rep 0: typeUnconfirmed\/selectionUnplaced, where main was seen to answer ok/);
  const lateOk = reports();
  lateOk.branch.rows.find(r => r.lane === 'safari' && r.cell === 'evenedLate').type = OK;
  assert.match(failuresOf(lateOk), /branch safari front ce evenedLate rep 0: wrong, answered ok, wanted typeUnconfirmed/);
  assert.match(failuresOf(lateOk), /branch safari front ce evenedLate rep 0: ok on a late landing the page's DOM shows/);
  assert.match(proofReadings(reports()).join('\n'), /main front divImageLate rep 0: wrong, landed late, ok; before \{"value":"v","selectedRange":\{"location":23,"length":0\}\}/);
  assert.match(proofReadings(reports()).join('\n'), /branch covered afterImageTaken rep 0: wrong, took the image, typeUnconfirmed\/selectionUnplaced; before/);
  // #719's image-before rows: each landing by the page's DOM, main pinned as seen, the branch never ok on one, and each
  // placement showing each landing on both engines.
  assert.equal(landedAs({...TAKEN}, 'imageTaken'), true);
  assert.equal(landedAs({...TAKEN}, 'early'), false);
  assert.equal(landedAs({...EARLY}, 'early'), true);
  assert.equal(landedAs({...EARLY}, 'imageTaken'), false);
  for (const mode of ['imageTaken', 'early', 'late']) assert.equal(landedAs({...AFTER}, mode), false, `the right text is no ${mode} landing`);
  assert.equal(landedAs({...LATE}, 'early'), false);
  const takenPin = reports();
  takenPin.main.rows.find(r => r.placement === 'front' && r.cell === 'afterImageTaken').type = OK;
  assert.match(failuresOf(takenPin), /main safari front ce afterImageTaken rep 0: ok on the image taken, where main was seen to answer typeUnconfirmed\/selectionUnplaced/);
  const earlyUnshown = reports();
  earlyUnshown.main.rows = earlyUnshown.main.rows.filter(r => !(r.placement === 'covered' && r.cell === 'afterImageEarly'));
  assert.match(failuresOf(earlyUnshown), /main safari covered: no afterImageEarly repetition the page typed before the image and Safari's reading read, so #719's image-before class is not shown/);
  const earlyRight = reports();
  Object.assign(earlyRight.branch.rows.find(r => r.placement === 'front' && r.cell === 'afterImageEarly'), {typed: AFTER.typed, truth: 'right'});
  assert.match(failuresOf(earlyRight), /branch safari front: no afterImageEarly repetition the page typed before the image/, 'a repetition typed right is no proof');
  assert.doesNotMatch(failuresOf(earlyRight), /afterImageEarly rep 0: right, answered/, 'and is judged as the right row it is: unplaced');
  const takenOk = reports();
  takenOk.branch.rows.find(r => r.placement === 'front' && r.cell === 'afterImageTaken').type = OK;
  assert.match(failuresOf(takenOk), /branch safari front ce afterImageTaken rep 0: ok on a landing that took the image the page's DOM shows/);
  assert.match(failuresOf(takenOk), /branch safari front ce afterImageTaken rep 0: wrong, answered ok, wanted typeUnconfirmed/);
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
  assert.equal(tally.right.safari.ok, 18, 'the div-line rows\' plain text and plain-field Return included');
  assert.equal(tally.right.safari['typeUnconfirmed/concealedMismatch'], 4);
  assert.equal(tally.wrong.safari.typeUnconfirmed, 12);
  assert.equal(tally.residual.chrome.ok, 3);
  // Every Safari wrong ok, by engine and #719's path: the plain field's <br> on main's path, none by the markers.
  const oks = safariWrongOks(reports());
  assert.deepEqual(oks.filter(w => w.engine === 'branch').map(w => `${w.placement} ${w.cell} ${w.landing} ${w.path}`),
    ['front divBrPlain divBrPlain main\'s path', 'covered divBrPlain divBrPlain main\'s path']);
  assert.equal(oks.filter(w => w.engine === 'main').length, 6, 'main: both <br>s, and #742\'s late text in its own shape, in each placement');
  const timed = {rows: [{lane: 'chrome', truth: 'right', wallMs: 30, type: {meta: {typeReadback: {snapshotMs: 4, pollMs: 20}}}},
    {lane: 'chrome', truth: 'right', wallMs: 50, type: {meta: {typeReadback: {snapshotMs: 6, pollMs: 40}}}}]};
  const cost = cellsCost(timed, () => true);
  assert.deepEqual(cost.all.snapshotMs, {n: 2, p50: 4, p95: 6});
  assert.deepEqual(cost.byLane.chrome.wallMs, {n: 2, p50: 30, p95: 50});
});
