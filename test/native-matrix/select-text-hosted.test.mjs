// The select-text gate's reading and judge (scripts/native-matrix/select-text-hosted.mjs; #214): its port of main's
// search gives the ranges the engine's own tests pin (native/engine ElementMethodTests.swift, TextSelectionTests), a
// row is judged by what the target itself holds selected, and the verdict needs main's wrong success, the branch's
// none, and no right selection answered selectUnconfirmed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cost, engineRange, expectedOf, markdownMapped, secureVerdict, selectionKept, selectionVerdict, sourceRange, tally, truthOf, uniqueMatch, verdict} from '../../scripts/native-matrix/select-text-hosted.mjs';

const run = (location, length, font) => ({location, length, keys: font ? ['AXFont'] : [], ...(font ? {font} : {})});

test('the port of main\'s search maps as the engine does', () => {
  const string = 'Hello  big end';
  const mapped = markdownMapped(string, [run(0, 6, 'Helvetica'), run(6, 5, 'Helvetica-Bold'), run(11, 3)]);
  assert.equal(mapped.text, 'Hello  **big** end');
  assert.deepEqual(mapped.offsets, [0, 1, 2, 3, 4, 5, 6, null, null, 7, 8, 9, null, null, 10, 11, 12, 13]);
  assert.equal(markdownMapped('plain', [run(0, 5, 'Helvetica')]), null);
  assert.equal(markdownMapped('ax', [run(0, 1), run(1, 1, 'Menlo-Regular')]).text, 'a`x`');
  assert.deepEqual(uniqueMatch('fox', 'the quick fox'), {location: 10, length: 3});
  assert.equal(uniqueMatch('o', 'foo'), null);
  assert.equal(uniqueMatch('aa', 'aaa'), null, 'overlapping occurrences count');
  assert.deepEqual(uniqueMatch('o', 'foo', 'o'), {location: 2, length: 1});
  assert.deepEqual(uniqueMatch('b', '\u{1F600}b', '\u{1F600}'), {location: 2, length: 1}, 'UTF-16 offsets');
  assert.deepEqual(sourceRange({location: 7, length: 7}, [0, 1, 2, 3, 4, 5, 6, null, null, 7, 8, 9, null, null, 10]), {location: 7, length: 3});
  const ax = {value: 'say hi and hi', attributed: {string: 'say hi and hi', runs: [run(0, 4, 'Helvetica'), run(4, 2, 'Helvetica-Bold'), run(6, 7, 'Helvetica')]}, role: 'AXTextArea'};
  assert.deepEqual(engineRange({text: '**hi**'}, ax), {range: {location: 4, length: 2}, via: 'markdown'});
  assert.deepEqual(engineRange({text: 'hi', prefix: 'and '}, ax), {range: {location: 11, length: 2}, via: 'markdown'});
  assert.deepEqual(engineRange({text: 'say hi'}, ax), {range: {location: 0, length: 6}, via: 'plain'});
  assert.deepEqual(engineRange({text: 'say', type: 'cursor_after'}, ax), {range: {location: 3, length: 0}, via: 'markdown'});
  assert.deepEqual(engineRange({text: 'hi', prefix: 'and '}, {...ax, role: 'AXGroup'}), {range: {location: 11, length: 2}, via: 'plain'}, 'no Markdown off a text role');
});

const row = (over = {}) => ({lane: 'chrome', target: 'pm', phrase: {id: 'reported', text: 'no new marketing'}, rep: 0, answer: {ok: true, meta: {selectReadback: {check: 'confirmed'}}},
  dom: {inside: true, domText: 'no new marketing', collapsed: false, pm: {text: 'no new marketing', empty: false, before: 'we ship ', after: '. Old plans r'}}, ...over});

test('a row is judged by what the target holds selected, never by the engine\'s answer', () => {
  assert.equal(selectionVerdict(row()), 'right');
  assert.equal(selectionVerdict(row({dom: {inside: true, pm: {text: 'marketing. Old', empty: false}}})), 'wrong');
  assert.equal(selectionVerdict(row({dom: {inside: false}})), 'wrong', 'a selection outside the editor');
  assert.equal(selectionVerdict(row({dom: null})), 'unread');
  assert.equal(selectionVerdict(row({target: 'ce', dom: {inside: true, domText: 'no new marketing'}})), 'right');
  assert.equal(selectionVerdict(row({target: 'ce', phrase: {text: 'price 100'}, dom: {inside: true, domText: 'price\u00A0100'}})), 'right', 'a no-break space reads as a space');
  const caret = {id: 'caretBefore', text: 'Old plans', type: 'cursor_before'};
  assert.equal(selectionVerdict(row({phrase: caret, dom: {inside: true, pm: {text: '', empty: true, before: 'marketing. ', after: 'Old plans re'}}})), 'right');
  assert.equal(selectionVerdict(row({phrase: caret, dom: {inside: true, pm: {text: '', empty: true, before: 'marketing. O', after: 'ld plans ret'}}})), 'wrong');
  assert.equal(selectionVerdict(row({phrase: caret, dom: {inside: true, pm: {text: 'Old plans', empty: false, after: ' retire.'}}})), 'wrong', 'text selected, not a caret');
  const textedit = {lane: 'textedit', target: 'document', phrase: {text: 'beta'}, ax: {value: 'alpha beta gamma', selectedRange: {location: 6, length: 4}}};
  assert.deepEqual(truthOf(textedit), {text: 'beta', collapsed: false, before: 'alpha ', after: ' gamma'});
  assert.equal(selectionVerdict(textedit), 'right');
  assert.equal(selectionVerdict({...textedit, ax: {value: 'alpha beta gamma', selectedRange: {location: 7, length: 4}}}), 'wrong');
  const ambiguous = {id: 'ambiguous', text: 'cat', prefix: 'the ', suffix: ' ran'};
  assert.equal(selectionVerdict(row({phrase: ambiguous, dom: {inside: true, pm: {text: 'cat', empty: false, before: ' sat; the ', after: ' ran; the do'}}})), 'right');
  assert.equal(selectionVerdict(row({phrase: ambiguous, dom: {inside: true, pm: {text: 'cat', empty: false, before: 'the ', after: ' sat; the ca'}}})), 'wrong',
    'the same words at another occurrence than prefix and suffix place');
});

const report = (rows, extra = {}) => ({reps: 3, lanes: {chrome: {done: true}}, rows: rows.map(r => ({...r, verdict: selectionVerdict(r)})), minimized: [], ...extra});
const wrongDom = {inside: true, pm: {text: 'marketing. Old', empty: false}};

test('the verdict needs main\'s wrong success, none on the branch, and no right selection refused', () => {
  const main = report([row({wallMs: 40}), row({phrase: {id: 'other', text: 'no new marketing'}, dom: wrongDom, answer: {ok: true, meta: {}}, wallMs: 50})]);
  const branch = report([row({wallMs: 45}), row({phrase: {id: 'other', text: 'no new marketing'}, dom: wrongDom, answer: {ok: false, errorName: 'selectUnconfirmed'}, wallMs: 540})]);
  const judged = verdict({main, branch});
  assert.equal(judged.pass, true, judged.failures.join('; '));
  assert.equal(judged.main.wrongSuccess, 1);
  assert.equal(judged.branch.unconfirmed, 1);
  assert.equal(judged.branch.falseUnconfirmed, 0);

  const falseRefusal = report([row({answer: {ok: false, errorName: 'selectUnconfirmed'}}), branch.rows[1]]);
  assert.match(verdict({main, branch: falseRefusal}).failures.join('\n'), /selectUnconfirmed over 1 right/);
  const wrongOk = report([row(), row({phrase: {id: 'other', text: 'no new marketing'}, dom: wrongDom})]);
  assert.match(verdict({main, branch: wrongOk}).failures.join('\n'), /answered ok over 1 wrong/);
  const noted = report([row({answer: {ok: true, meta: {selectReadback: {check: 'unread'}}}}), branch.rows[1]]);
  assert.match(verdict({main, branch: noted}).failures.join('\n'), /only with a note/);
  assert.match(verdict({main: report([row()]), branch}).failures.join('\n'), /control did not show the defect/);
  assert.match(verdict({main, branch: {...branch, reps: 1}}).failures.join('\n'), /ran 1 reps/);
  assert.match(verdict({main, branch: report([row({dom: null}), branch.rows[1]])}).failures.join('\n'), /could not be read/);
  assert.equal(verdict({main: null, branch}).pass, false);

  const ordered = {id: 'ordered', text: 'beta step'};
  const refused = report([row(), row({phrase: ordered, dom: wrongDom, domBefore: wrongDom, answer: {ok: false, errorName: 'selectionNotSettable'}}), branch.rows[1]]);
  assert.equal(verdict({main, branch: refused}).pass, true, verdict({main, branch: refused}).failures.join('; '));
  const moved = report([row(), row({phrase: ordered, dom: wrongDom, domBefore: {inside: true, pm: {text: '', empty: true, before: '', after: 'Quarterly pl'}},
    answer: {ok: false, errorName: 'selectionNotSettable'}}), branch.rows[1]]);
  assert.equal(selectionKept(moved.rows[1]), false);
  assert.match(verdict({main, branch: moved}).failures.join('\n'), /chrome\/pm\/ordered rep 0 refused, but the editor's selection changed/);
  const unread = report([row(), row({phrase: ordered, dom: wrongDom, answer: {ok: false, errorName: 'selectionNotSettable'}}), branch.rows[1]]);
  assert.match(verdict({main, branch: unread}).failures.join('\n'), /was not read before and after/);
  const unrefused = report([row(), row({phrase: ordered, dom: wrongDom, answer: {ok: false, errorName: 'selectUnconfirmed'}}), branch.rows[1]]);
  assert.match(verdict({main, branch: unrefused}).failures.join('\n'), /chrome\/pm\/ordered rep 0 answered selectUnconfirmed where the block-break refusal is due/);
  const unconfirmed = report([row({answer: {ok: false, errorName: 'selectUnconfirmed'}, dom: wrongDom}), branch.rows[1]]);
  assert.match(verdict({main, branch: unconfirmed}).failures.join('\n'), /chrome\/pm\/reported rep 0 answered selectUnconfirmed where a confirmed selection is due/);
});

test('the tally and the cost', () => {
  const r = report([row({wallMs: 10}), row({wallMs: 30}), row({wallMs: 20, answer: {ok: false, errorName: 'textNotFound'}, dom: {inside: true, pm: {text: '', empty: true}}})]);
  assert.deepEqual(cost(r), {n: 3, p50: 20, p95: 30, ok: {n: 2, p50: 10, p95: 30}, byLane: {chrome: {n: 2, p50: 10, p95: 30}}});
  const t = tally(r);
  assert.equal(t.rightConfirmed, 2);
  assert.equal(t.notFound, 1);
});

test('the last round\'s rows: the turning input refused as closed quoting none of it, the textarea\'s repeat confirmed, Safari\'s overlap unconfirmed', () => {
  const turned = {type: 'password', turned: 1, inside: true};
  const secure = (answer, dom = turned) => ({lane: 'safari', target: 'secure', phrase: {id: 'turning', text: 'sesame'}, rep: 0, answer, dom});
  const closed = {ok: false, errorName: 'selectionNotSettable', message: 'Cannot select text in a password field, or in a field whose kind cannot be read: its text is not read'};
  const after = {ok: false, errorName: 'selectUnconfirmed', message: 'The selection could not be confirmed: it was written to Safari\'s field, but the field now reads as a password field or one whose kind cannot be read, so its selection is not read and nothing more was written.'};
  assert.equal(secureVerdict(secure(closed)), 'closed');
  assert.equal(secureVerdict(secure(after)), 'closed');
  assert.equal(secureVerdict(secure({ok: true})), 'open');
  assert.equal(secureVerdict(secure({ok: false, errorName: 'selectUnconfirmed', message: 'The field reports "sesame" selected.'})), 'open', 'a mismatch quoting the field');
  assert.equal(secureVerdict(secure(closed, {type: 'text', turned: 0})), 'notTurned');
  assert.equal(selectionVerdict(secure(closed)), 'closed');
  assert.equal(expectedOf(secure(closed)), 'closed');
  assert.equal(expectedOf({lane: 'safari', target: 'area2', phrase: {id: 'repeatFirst'}}), 'confirmed');
  assert.equal(expectedOf({lane: 'safari', target: 'mini', phrase: {id: 'overlap'}}), 'unconfirmed');
  assert.equal(expectedOf({lane: 'chrome', target: 'mini', phrase: {id: 'overlap'}}), 'confirmed');
  const okRow = row();
  const main = report([okRow, row({phrase: {id: 'other', text: 'no new marketing'}, dom: wrongDom, answer: {ok: true, meta: {}}}), secure({ok: true})]);
  const branchRows = [okRow, row({phrase: {id: 'other', text: 'no new marketing'}, dom: wrongDom, answer: {ok: false, errorName: 'selectUnconfirmed'}})];
  assert.equal(verdict({main, branch: report([...branchRows, secure(closed)])}).pass, true, verdict({main, branch: report([...branchRows, secure(closed)])}).failures.join('; '));
  assert.match(verdict({main, branch: report([...branchRows, secure({ok: true})])}).failures.join('\n'), /safari\/secure\/turning rep 0 answered ok \(open\) where the closed-field refusal/);
  assert.match(verdict({main, branch: report([...branchRows, secure(closed, {type: 'text', turned: 0})])}).failures.join('\n'), /did not turn the input/);
  const overlap = {lane: 'safari', target: 'mini', phrase: {id: 'overlap', text: '11', suffix: '1.00'}, rep: 0, dom: {inside: true, domText: '11', before: '1', after: '.00'}};
  assert.equal(selectionVerdict(overlap), 'wrong', 'the last two digits: the suffix 1.00 is not after them');
  assert.match(verdict({main, branch: report([...branchRows, {...overlap, answer: {ok: true, meta: {selectReadback: {check: 'confirmed'}}}}])}).failures.join('\n'), /safari\/mini\/overlap rep 0 answered ok \(wrong\) where selectUnconfirmed is due/);
  const area2 = {lane: 'safari', target: 'area2', phrase: {id: 'repeatFirst', text: 'cat', suffix: ' sat'}, rep: 0, dom: {inside: true, domText: 'cat', before: 'header\nthe ', after: ' sat; the ca'}};
  const judged = guard => verdict({main, branch: report([...branchRows, {...area2, answer: {ok: true, meta: {selectReadback: {check: 'confirmed', shiftGuard: guard}}}}])});
  assert.equal(judged('plain').pass, true, judged('plain').failures.join('; '));
  assert.match(judged('rich').failures.join('\n'), /safari\/area2\/repeatFirst rep 0 judged the field rich, not plain/);
  assert.match(judged(undefined).failures.join('\n'), /confirmed without the text area's plain reading \(none\)/);
  const held = {...overlap, answer: {ok: false, errorName: 'selectUnconfirmed', meta: {selectReadback: {check: 'indistinct', shiftGuard: 'rich'}}}};
  assert.equal(verdict({main, branch: report([...branchRows, held])}).pass, true, verdict({main, branch: report([...branchRows, held])}).failures.join('; '));
  const mismatched = {...overlap, answer: {ok: false, errorName: 'selectUnconfirmed', meta: {selectReadback: {check: 'mismatch'}}}};
  assert.match(verdict({main, branch: report([...branchRows, mismatched])}).failures.join('\n'), /not held in doubt by the rich editor's rule \(none, mismatch\)/);
  assert.equal(tally(report([secure(closed), okRow])).secureClosed, 1);
  assert.equal(tally(report([secure(closed), okRow])).rows, 2);
});
