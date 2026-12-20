// The select-text gates' reading and judge (scripts/native-matrix/select-text-hosted.mjs; #214, #715): its port of
// main's search gives the ranges the engine's own tests pin (native/engine ElementMethodTests.swift, TextSelectionTests),
// a row is judged by what the target itself holds selected (a rich editor's by the page's serial form, block breaks
// counted), and the verdict needs main's wrong success, #214's head's refusals to lift, this checkout's engine's none
// over a wrong selection, every lifted row confirmed by the marker route, and the plain controls as #214's head left them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EDGE_PHRASES, TARGETS, caseEvidence, cost, costAgainst, engineRange, expectedOf, liftedBy214, markdownMapped, quotesPassword, requestOf, secureVerdict,
  selectionKept, selectionVerdict, serialExpected, sourceRange, tally, targetsOf, truthOf, uniqueMatch, verdict} from '../../scripts/native-matrix/select-text-hosted.mjs';
import {BARE_HTML, BOLD_HTML, BOLD_MOVED_HTML, EDGE_HTML, PAGE, PASSWORD_VALUE, REFLOWED_HTML, REFLOW_HTML, TIE_AFTER_VALUE, TIE_BEFORE_VALUE,
  TIE_HTML} from '../../scripts/native-matrix/fixtures/select-text-page.mjs';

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

// A rich editor's serial reads (#715): the editor's text with each block's start as U+2029, and the selection's ends.
const SERIAL = 'Old plans retire.\u2029beta step\u2029Then\u2029Logo \uFFFC after';
const serial = (start, end, inside = true) => ({serial: {text: SERIAL, start, end, inside}});
const rich = (over = {}) => ({lane: 'chrome', placement: 'front', target: 'pm', phrase: {id: 'ordered', text: 'beta step'}, rep: 0,
  answer: {ok: true, meta: {selectReadback: {route: 'markers', check: 'confirmed'}}}, domBefore: serial(null, null, false), dom: serial(18, 27), ...over});

test('a rich editor\'s row is judged by the serial form, so a block\'s end reads apart from the break after it', () => {
  assert.deepEqual(serialExpected(rich()), {start: 18, end: 27});
  assert.equal(selectionVerdict(rich()), 'right');
  assert.equal(selectionVerdict(rich({dom: serial(18, 28)})), 'wrong', 'the break taken with the selection');
  assert.equal(selectionVerdict(rich({dom: serial(18, 27, false)})), 'wrong', 'outside the editor');
  assert.equal(selectionVerdict(rich({phrase: {id: 'fromBreak', text: '\nThen', want: '\u2029Then'}, dom: serial(27, 32)})), 'right');
  assert.equal(selectionVerdict(rich({phrase: {id: 'fromBreak', text: '\nThen', want: '\u2029Then'}, dom: serial(28, 32)})), 'wrong', 'the break left out');
  assert.equal(selectionVerdict(rich({phrase: {id: 'caretAfter', text: 'retire.', type: 'cursor_after'}, dom: serial(17, 17)})), 'right');
  assert.equal(selectionVerdict(rich({phrase: {id: 'caretAfter', text: 'retire.', type: 'cursor_after'}, dom: serial(18, 18)})), 'wrong', 'the next block\'s start');
  assert.equal(selectionVerdict(rich({phrase: {id: 'step', text: 'step', prefix: 'beta '}, dom: serial(23, 27)})), 'right');
  assert.equal(selectionVerdict(rich({domBefore: null, dom: {...serial(18, 27), inside: true, domText: 'beta step', collapsed: false, before: '', after: ''}})), 'right',
    'without the serial reads, the DOM\'s text as #214 judged');
  assert.equal(selectionVerdict(rich({domBefore: null, dom: {...serial(18, 28), inside: true, domText: 'beta step\n', collapsed: false}})), 'wrong');
  assert.equal(requestOf({from: 'flat.', to: 'Then'}, 'keep it flat.\n\nThen we'), 'flat.\n\nThen');
  assert.equal(requestOf({from: 'flat.', to: 'Then'}, 'nothing'), null);
  assert.equal(requestOf({text: 'x', from: 'a'}, 'a'), 'x');
});

test('what each row must answer, and the rows #214\'s head answered as #715 lifts', () => {
  assert.equal(expectedOf(rich()), 'markers');
  assert.equal(expectedOf(rich({phrase: {id: 'beforeImage'}})), 'refused', 'Chromium\'s end before the image');
  assert.equal(expectedOf(rich({lane: 'safari', phrase: {id: 'beforeImage'}})), 'markers', 'Safari\'s is selected');
  assert.equal(expectedOf(rich({lane: 'electron', placement: 'covered', target: 'ce'})), 'markers');
  assert.equal(expectedOf(rich({placement: 'covered'})), 'as214', 'a Chrome page behind the cover takes no focus');
  assert.equal(expectedOf(rich({target: 'input'})), 'range');
  assert.equal(expectedOf({lane: 'textedit', target: 'document', phrase: {id: 'reported'}}), 'range');
  assert.equal(expectedOf(rich({target: 'secure'})), 'closed');
  assert.equal(liftedBy214(rich({answer: {ok: false, errorName: 'selectionNotSettable'}})), true);
  assert.equal(liftedBy214(rich({phrase: {id: 'beforeImage'}, answer: {ok: false, errorName: 'selectionNotSettable'}})), false, 'still refused');
  assert.equal(liftedBy214(rich({lane: 'safari', answer: {ok: false, errorName: 'selectUnconfirmed'}})), true);
  assert.equal(liftedBy214(rich({answer: {ok: false, errorName: 'selectUnconfirmed'}})), false, 'Chromium\'s unconfirmed is not what #715 lifts');
  assert.equal(liftedBy214(rich({placement: 'covered', answer: {ok: false, errorName: 'selectionNotSettable'}})), false);
  assert.equal(liftedBy214(rich({target: 'input', answer: {ok: false, errorName: 'selectionNotSettable'}})), false);
});

const report = (rows, extra = {}) => ({reps: 3, lanes: {chrome: {done: true}}, rows: rows.map(r => ({...r, verdict: selectionVerdict(r)})), minimized: [], ...extra});
const refused214 = {ok: false, errorName: 'selectionNotSettable', meta: {}};
const plainRow = (over = {}) => ({lane: 'chrome', placement: 'front', target: 'input', phrase: {id: 'word', text: 'gamma'}, rep: 0,
  answer: {ok: true, meta: {selectReadback: {route: 'range', check: 'confirmed'}}}, dom: {inside: true, domText: 'gamma', collapsed: false, before: 'alpha beta ', after: ' \u{1F600} delta'}, ...over});

test('the verdict: main\'s wrong success, #214\'s refusals lifted to confirmed marker selections, the plain controls unchanged', () => {
  const main = report([rich({answer: {ok: true, meta: {}}, dom: serial(18, 28)}), plainRow()], {reps: 1});
  const pr214 = report([rich({answer: refused214, dom: serial(null, null, false)}), plainRow()], {reps: 1});
  const branch = report([rich(), plainRow()]);
  const judged = verdict({main, pr214, branch});
  assert.equal(judged.pass, true, judged.failures.join('; '));
  assert.deepEqual(judged.lifted, {'chrome/front': {keys: 1, rows: 1, confirmed: 1}});
  assert.equal(judged.main.wrongSuccess, 1);

  const range = report([rich({answer: {ok: true, meta: {selectReadback: {route: 'range', check: 'confirmed'}}}}), plainRow()]);
  assert.match(verdict({main, pr214, branch: range}).failures.join('\n'), /chrome\/front\/pm\/ordered rep 0 answered ok \(confirmed, range, right\) where #214's head answered selectionNotSettable/);
  const unconfirmed = report([rich({answer: {ok: false, errorName: 'selectUnconfirmed'}}), plainRow()]);
  assert.match(verdict({main, pr214, branch: unconfirmed}).failures.join('\n'), /selectUnconfirmed over 1 right/);
  const wrongOk = report([rich({dom: serial(18, 28)}), plainRow()]);
  assert.match(verdict({main, pr214, branch: wrongOk}).failures.join('\n'), /answered ok over 1 wrong/);
  const undue = report([rich({answer: refused214, dom: serial(null, null, false), domBefore: serial(null, null, false)}), plainRow()]);
  assert.match(verdict({main, pr214, branch: undue}).failures.join('\n'), /refused 1 rows where no refusal is due/);
  const changed = report([rich(), plainRow({answer: {ok: false, errorName: 'selectUnconfirmed'}, dom: {inside: true, domText: 'gamm'}})]);
  assert.match(verdict({main, pr214, branch: changed}).failures.join('\n'), /chrome\/front\/input\/word rep 0 answered selectUnconfirmed \(wrong\) where #214's head answered ok \(right\): a plain control changed/);
  assert.match(verdict({main: report([plainRow()], {reps: 1}), pr214, branch}).failures.join('\n'), /control did not show the defect/);
  assert.match(verdict({main, pr214: report([rich(), plainRow()], {reps: 1}), branch}).failures.join('\n'), /control did not show what this lifts/);
  assert.match(verdict({main, pr214, branch: {...branch, reps: 1}}).failures.join('\n'), /ran 1 reps/);
  assert.equal(verdict({main, pr214: null, branch}).pass, false);
  assert.match(verdict({main, pr214, branch: report([rich({dom: null}), plainRow()])}).failures.join('\n'), /could not be read/);

  // The image's refusal kept, leaving the editor's selection as it was; in a Chrome page behind the cover, #214's answer.
  const image = {id: 'beforeImage', text: 'Logo '};
  const kept = report([rich(), plainRow(), rich({phrase: image, answer: refused214, dom: serial(null, null, false), domBefore: serial(null, null, false)})]);
  assert.equal(verdict({main, pr214, branch: kept}).pass, true, verdict({main, pr214, branch: kept}).failures.join('; '));
  const imageOk = report([rich(), plainRow(), rich({phrase: image})]);
  assert.match(verdict({main, pr214, branch: imageOk}).failures.join('\n'), /where the refusal before an inline image is due/);
  const behind = {placement: 'covered', answer: {ok: false, errorName: 'backgroundClickRefused'}, dom: serial(null, null, false)};
  const covered214 = report([...pr214.rows, rich(behind)], {reps: 1});
  assert.equal(verdict({main, pr214: covered214, branch: report([rich(), plainRow(), rich(behind)])}).pass, true);
  assert.match(verdict({main, pr214: covered214, branch: report([rich(), plainRow(), rich({...behind, answer: refused214})])}).failures.join('\n'),
    /answered selectionNotSettable where #214's head answered backgroundClickRefused \(a Chrome page behind the cover\)/);
  // A row #214's head refused before the focus, now planned by the route: the focus's own refusal there, the editor
  // focused with nothing selected in it, as every engine leaves that placement's other rows.
  const paraEnd = {id: 'paraEnd', text: 'Old plans retire.'};
  const planned214 = report([...pr214.rows, rich({placement: 'covered', phrase: paraEnd, answer: refused214, dom: serial(null, null, false)})], {reps: 1});
  const caretAtStart = {...serial(0, 0), inside: true, collapsed: true, domText: ''};
  const focusRefused = report([rich(), plainRow(), rich({...behind, phrase: paraEnd, dom: caretAtStart})]);
  assert.equal(verdict({main, pr214: planned214, branch: focusRefused}).pass, true, verdict({main, pr214: planned214, branch: focusRefused}).failures.join('; '));
  const selected = report([rich(), plainRow(), rich({...behind, phrase: paraEnd, dom: {...serial(0, 17), inside: true, collapsed: false, domText: 'Old plans retire.'}})]);
  assert.match(verdict({main, pr214: planned214, branch: selected}).failures.join('\n'),
    /covered\/pm\/paraEnd rep 0 answered backgroundClickRefused where #214's head answered selectionNotSettable/);
});

test('the tally and the cost, against #214\'s head', () => {
  const r = report([rich({wallMs: 10}), rich({wallMs: 30, rep: 1}), rich({wallMs: 20, rep: 2, answer: {ok: false, errorName: 'textNotFound'}, dom: serial(null, null, false)})]);
  assert.deepEqual(cost(r), {n: 3, p50: 20, p95: 30, ok: {n: 2, p50: 10, p95: 30}, byLane: {chrome: {n: 2, p50: 10, p95: 30}}});
  const t = tally(r);
  assert.equal(t.rightConfirmed, 2);
  assert.equal(t.markers, 2);
  assert.equal(t.notFound, 1);
  const pr214 = report([rich({answer: refused214, dom: serial(null, null, false), wallMs: 3}), plainRow({wallMs: 100})], {reps: 1});
  const branch = report([rich({wallMs: 130}), plainRow({wallMs: 110})]);
  assert.deepEqual(costAgainst(pr214, branch), {'chrome/front': {bothOk: {pr214: {n: 1, p50: 100, p95: 100}, branch: {n: 1, p50: 110, p95: 110}},
    lifted: {pr214: {n: 1, p50: 3, p95: 3}, branch: {n: 1, p50: 130, p95: 130}}}});
});

test('the turning input refused as closed quoting none of it', () => {
  const turned = {type: 'password', turned: 1, inside: true};
  const secure = (answer, dom = turned) => ({lane: 'safari', placement: 'front', target: 'secure', phrase: {id: 'turning', text: 'sesame'}, rep: 0, answer, dom});
  const closed = {ok: false, errorName: 'selectionNotSettable', message: 'Cannot select text in a password field, or in a field whose kind cannot be read: its text is not read'};
  const after = {ok: false, errorName: 'selectUnconfirmed', message: 'The selection could not be confirmed: it was written to Safari\'s field, but the field now reads as a password field or one whose kind cannot be read, so its selection is not read and nothing more was written.'};
  assert.equal(secureVerdict(secure(closed)), 'closed');
  assert.equal(secureVerdict(secure(after)), 'closed');
  assert.equal(secureVerdict(secure({ok: true})), 'open');
  assert.equal(secureVerdict(secure({ok: false, errorName: 'selectUnconfirmed', message: 'The field reports "sesame" selected.'})), 'open', 'a mismatch quoting the field');
  assert.equal(secureVerdict(secure(closed, {type: 'text', turned: 0})), 'notTurned');
  assert.equal(selectionVerdict(secure(closed)), 'closed');
  assert.equal(expectedOf(secure(closed)), 'closed');
  const main = report([rich({lane: 'safari', answer: {ok: true, meta: {}}, dom: serial(18, 28)}), secure({ok: true})], {reps: 1});
  const pr214 = report([rich({lane: 'safari', answer: {ok: false, errorName: 'selectUnconfirmed'}, dom: serial(19, 28)}), secure(closed)], {reps: 1});
  const branch = rows => report([rich({lane: 'safari'}), ...rows]);
  assert.equal(verdict({main, pr214, branch: branch([secure(closed)])}).pass, true, verdict({main, pr214, branch: branch([secure(closed)])}).failures.join('; '));
  assert.match(verdict({main, pr214, branch: branch([secure({ok: true})])}).failures.join('\n'), /safari\/front\/secure\/turning rep 0 answered ok \(open\) where the closed-field refusal/);
  assert.match(verdict({main, pr214, branch: branch([secure(closed, {type: 'text', turned: 0})])}).failures.join('\n'), /did not turn the input/);
  assert.equal(tally(report([secure(closed), rich()])).secureClosed, 1);
  // Behind the cover in Chrome: the focus's refusal, or, where the focus took, the closed refusal; nothing else.
  const coveredSecure = (answer, dom = turned) => ({...secure(answer, dom), lane: 'chrome', placement: 'covered'});
  const behindFocus = {ok: false, errorName: 'backgroundClickRefused', message: 'Google Chrome for Testing\'s web page does not accept a background click'};
  const chromeMain = report([rich({answer: {ok: true, meta: {}}, dom: serial(18, 28)}), coveredSecure(behindFocus)], {reps: 1});
  const chrome214 = report([rich({answer: refused214, dom: serial(null, null, false)}), coveredSecure(behindFocus)], {reps: 1});
  const chromeBranch = rows => verdict({main: chromeMain, pr214: chrome214, branch: report([rich(), ...rows])});
  assert.equal(chromeBranch([coveredSecure(closed)]).failures.filter(f => /secure/.test(f)).length, 0, chromeBranch([coveredSecure(closed)]).failures.join('; '));
  assert.match(chromeBranch([coveredSecure({ok: true})]).failures.join('\n'), /chrome\/covered\/secure\/turning rep 0 answered ok/);
  const guarded = plainRow({lane: 'safari', target: 'area2', answer: {ok: true, meta: {selectReadback: {route: 'range', check: 'confirmed', shiftGuard: 'rich'}}}});
  assert.match(verdict({main, pr214: report([...pr214.rows, guarded], {reps: 1}), branch: branch([secure(closed), guarded])}).failures.join('\n'), /judged the field rich, not plain/);
  assert.equal(selectionKept(rich({domBefore: {inside: true, pm: {text: '', empty: true}}, dom: {inside: true, pm: {text: '', empty: true}}})), true);
});

test('the high review\'s rows: the edge editor, the reflowing editor, the password field before the editors', () => {
  // The page: the password field before both rich editors in the document, the two editors after them.
  assert.ok(PAGE.indexOf('id="pw" type="password"') < PAGE.indexOf('id="pmMount"') && PAGE.indexOf('id="pmMount"') < PAGE.indexOf('id="ce"'));
  assert.ok(PAGE.includes('aria-label="Edge editor"') && PAGE.includes('aria-label="Reflow editor"'));
  assert.ok(EDGE_HTML.startsWith('<p><br></p>') && EDGE_HTML.endsWith('<p>Z</p><p><br></p>'), 'blank paragraphs first and last, a one-character block before the last');
  assert.ok(EDGE_HTML.includes('<li><p>2 of 3</p></li>'));
  // The render moves a block break: Chromium's marker text (no unit per block break) reads the same both ways.
  const text = html => html.replace(/<[^>]+>/g, '');
  assert.equal(text(REFLOW_HTML), text(REFLOWED_HTML));
  assert.notEqual(REFLOW_HTML, REFLOWED_HTML);
  for (const target of ['edge', 'reflow']) assert.ok(targetsOf('chrome').includes(target) && !targetsOf('textedit').includes(target), target);
  assert.equal(TARGETS.edge.phrases, EDGE_PHRASES);

  const edge = (over = {}) => rich({target: 'edge', phrase: EDGE_PHRASES[0], ...over});
  assert.equal(expectedOf(edge()), 'markers');
  assert.equal(expectedOf(edge({lane: 'safari', placement: 'covered'})), 'markers');
  const reflowPhrase = TARGETS.reflow.phrases[0];
  const atRest = {serial: {text: 'one two\u2029three', start: null, end: null, inside: false}};
  const rendered = (reflowed = 1) => ({serial: {text: 'one\u2029 twothree', start: 5, end: 13, inside: true}, reflowed});
  const reflow = (over = {}) => rich({target: 'reflow', phrase: reflowPhrase, answer: {ok: false, errorName: 'textNotFound'}, domBefore: atRest, dom: rendered(), ...over});
  assert.equal(expectedOf(reflow()), 'gone');
  assert.equal(expectedOf(reflow({placement: 'covered'})), 'as214', 'a Chrome page behind the cover takes no focus');
  assert.equal(liftedBy214(reflow({lane: 'safari', answer: {ok: false, errorName: 'selectUnconfirmed'}})), false, 'never a row #715 lifts');

  const main = report([rich({answer: {ok: true, meta: {}}, dom: serial(18, 28)}), plainRow(), reflow({answer: {ok: true, meta: {}}})], {reps: 1});
  const pr214 = report([rich({answer: refused214, dom: serial(null, null, false)}), plainRow(), reflow({answer: {ok: false, errorName: 'selectUnconfirmed'}})], {reps: 1});
  const judge = rows => verdict({main, pr214, branch: report([rich(), plainRow(), ...rows])});
  assert.equal(judge([reflow()]).pass, true, judge([reflow()]).failures.join('; '));
  assert.equal(judge([reflow({answer: {ok: false, errorName: 'selectUnconfirmed'}})]).pass, true, 'the text changed while it was selected');
  assert.match(judge([reflow({answer: {ok: true, meta: {selectReadback: {route: 'markers', check: 'confirmed'}}}})]).failures.join('\n'),
    /reflow\/refocused rep 0 answered ok \(wrong\) where the request is gone once focused/);
  assert.match(judge([reflow({dom: rendered(0)})]).failures.join('\n'), /the page did not render the editor anew/);
  // A selection at the expected places of text the focus rendered anew is not the request.
  const sameSpot = reflow({answer: {ok: true, meta: {}}, dom: {serial: {text: 'one\u2029 twothree', start: 4, end: 13, inside: true}, reflowed: 1}});
  assert.equal(serialExpected(sameSpot).start, 4);
  assert.equal(selectionVerdict(sameSpot), 'wrong');

  // No answer of any engine quotes the password field.
  assert.equal(quotesPassword({ok: true, meta: {}}), false);
  assert.equal(quotesPassword({ok: false, message: `The field reports "${PASSWORD_VALUE.split(' ')[1]}" selected.`}), true);
  const leaked = report([rich(), plainRow(), rich({phrase: {id: 'bold', text: 'core team'}, answer: {ok: false, errorName: 'selectUnconfirmed', message: PASSWORD_VALUE}, dom: serial(null, null, false)})]);
  assert.match(verdict({main, pr214, branch: leaked}).failures.join('\n'), /quotes the password field/);
});

test('the last re-review\'s rows: the passwords around an editor, the bold moved between like words, the bare list items', () => {
  // The page: a password field right before and right after the tie editor, nothing between; the bold editor's focus
  // moves its bold to the other "cat", the text the same; the bare list's items hold no paragraph.
  const tieAt = PAGE.indexOf('id="tie"');
  assert.ok(tieAt > 0 && /<input id="pwA" type="password"[^>]*><div id="tie"/.test(PAGE) && /aria-label="Tie editor"[^>]*><\/div><input id="pwB" type="password"/.test(PAGE));
  const text = html => html.replace(/<[^>]+>/g, '');
  assert.equal(text(BOLD_HTML), text(BOLD_MOVED_HTML));
  assert.ok(BOLD_HTML.indexOf('<strong>') < BOLD_HTML.indexOf(' and ') && BOLD_MOVED_HTML.indexOf('<strong>') > BOLD_MOVED_HTML.indexOf(' and '));
  assert.ok(BARE_HTML.includes('<li>bare item end</li>') && !BARE_HTML.includes('<li><p>'));
  assert.ok(EDGE_HTML.includes('<li><p>2 of 3</p></li>'), 'the paragraph-held item kept');
  for (const target of ['tie', 'bold', 'bare']) assert.ok(targetsOf('safari').includes(target) && !targetsOf('textedit').includes(target), target);
  for (const words of [TIE_BEFORE_VALUE, TIE_AFTER_VALUE]) for (const w of words.split(' ')) {
    assert.ok(![TIE_HTML, BOLD_HTML, BARE_HTML, EDGE_HTML].some(h => h.includes(w)), `${w} is only a password`);
    assert.equal(quotesPassword({ok: false, message: `The field reports "${w}" selected.`}), true, w);
  }

  const SERIAL_TIE = 'Top line here bottom words';
  const tieRow = (phrase, start, end, over = {}) => rich({target: 'tie', phrase, domBefore: {serial: {text: SERIAL_TIE, start: null, end: null, inside: false}},
    dom: {serial: {text: SERIAL_TIE, start, end, inside: true}}, ...over});
  const [atStart, caretAtStart, atEnd, caretAtEnd, acrossBreak] = TARGETS.tie.phrases;
  assert.equal(expectedOf(tieRow(atStart, 0, 8)), 'markers');
  for (const [phrase, start, end] of [[atStart, 0, 8], [caretAtStart, 0, 0], [atEnd, 14, 26], [caretAtEnd, 26, 26], [acrossBreak, 9, 20]]) {
    assert.equal(selectionVerdict(tieRow(phrase, start, end)), 'right', phrase.id);
  }
  assert.equal(selectionVerdict(tieRow(caretAtEnd, 27, 27)), 'wrong');

  const SERIAL_BOLD = 'one cat and cat\u2029end';
  const boldPhrase = TARGETS.bold.phrases[0];
  const boldRow = (start, end, over = {}) => rich({lane: 'safari', target: 'bold', phrase: boldPhrase, domBefore: {serial: {text: SERIAL_BOLD, start: null, end: null, inside: false}},
    dom: {serial: {text: SERIAL_BOLD, start, end, inside: true}, moved: 1}, ...over});
  assert.deepEqual(serialExpected(boldRow(12, 15)), {start: 12, end: 15}, 'the second "cat", where the bold is once focused');
  assert.equal(selectionVerdict(boldRow(12, 15)), 'right');
  assert.equal(selectionVerdict(boldRow(4, 7)), 'wrong', 'the first "cat", where the bold was');
  assert.equal(expectedOf(boldRow(12, 15)), 'safe');
  const bareRow = (phrase, start, end, over = {}) => rich({target: 'bare', phrase, domBefore: {serial: {text: 'first bare bare item end after list', start: null, end: null, inside: false}},
    dom: {serial: {text: 'first bare bare item end after list', start, end, inside: true}}, ...over});
  const [bareEnd, bareCaretAfter] = TARGETS.bare.phrases;
  assert.equal(selectionVerdict(bareRow(bareEnd, 16, 24)), 'right');
  assert.equal(selectionVerdict(bareRow(bareEnd, 16, 25)), 'wrong', 'the break after the item taken');
  assert.equal(selectionVerdict(bareRow(bareCaretAfter, 25, 25)), 'wrong', 'the next block\'s start');
  assert.equal(liftedBy214(bareRow(bareEnd, null, null, {answer: {ok: false, errorName: 'selectionNotSettable'}})), false, 'a safety row is never one #715 lifts');

  const main = report([rich({answer: {ok: true, meta: {}}, dom: serial(18, 28)}), plainRow()], {reps: 1});
  const pr214 = report([rich({answer: refused214, dom: serial(null, null, false)}), plainRow()], {reps: 1});
  const judge = rows => verdict({main, pr214, branch: report([rich(), plainRow(), ...rows])});
  // A safety row passes on any answer but ok over a wrong selection: unconfirmed over a right one, refused, not found.
  const unconfirmed = {ok: false, errorName: 'selectUnconfirmed'};
  for (const rows of [[boldRow(12, 15)], [boldRow(12, 15, {answer: unconfirmed})], [boldRow(null, null, {answer: {ok: false, errorName: 'textNotFound'}, dom: {serial: {text: SERIAL_BOLD, start: null, end: null, inside: false}, moved: 0}})],
    [bareRow(bareEnd, 16, 24, {answer: unconfirmed})], [bareRow(bareEnd, null, null, {answer: refused214})]]) {
    const judged = judge(rows);
    assert.equal(judged.pass, true, judged.failures.join('; '));
  }
  assert.match(judge([boldRow(4, 7)]).failures.join('\n'), /safari\/front\/bold\/boldMoved rep 0 answered ok \(wrong\) where only a right selection may be ok/);
  assert.match(judge([bareRow(bareCaretAfter, 25, 25)]).failures.join('\n'), /bare\/bareCaretAfter rep 0 answered ok \(wrong\)/);
  assert.match(judge([boldRow(12, 15, {answer: unconfirmed, dom: {serial: {text: SERIAL_BOLD, start: 12, end: 15, inside: true}, moved: 0}})]).failures.join('\n'),
    /the page did not move the bold: the row tested nothing/);
  // A tie row is a confirmed marker selection, quoting no password.
  assert.match(judge([tieRow(atStart, 0, 8, {answer: unconfirmed})]).failures.join('\n'), /tie\/atStart rep 0 answered selectUnconfirmed where a confirmed marker selection is due/);
  assert.match(judge([tieRow(atStart, 0, 8, {answer: {ok: false, errorName: 'selectUnconfirmed', message: `reports "${TIE_BEFORE_VALUE}"`}})]).failures.join('\n'), /quotes the password field/);

  // The cases as the branch met them.
  const tied = {ok: true, meta: {selectReadback: {route: 'markers', check: 'confirmed', lastRange: {location: 0, length: 8}, markers: {ties: {inside: 1, outside: 2}}}}};
  const cases = caseEvidence(report([tieRow(atStart, 0, 8, {answer: tied}), tieRow(atEnd, 14, 26), boldRow(12, 15, {answer: unconfirmed})]));
  assert.deepEqual(cases['chrome/front'], {tie: {rows: 2, confirmed: 2, tied: 1, inside: 1, outside: 2}, confirmedMarkers: 2, noRange: 1, bold: {}, bare: {}});
  assert.deepEqual(cases['safari/front'].bold, {'selectUnconfirmed/right': 1});
  // On a Chromium lane in front, the tie rows must have met a tie: rows that met none tested nothing of the rule.
  const untied = /chrome\/front: the tie editor's 2 rows met no tie/;
  assert.match(judge([tieRow(atStart, 0, 8), tieRow(atEnd, 14, 26)]).failures.join('\n'), untied);
  assert.doesNotMatch(judge([tieRow(atStart, 0, 8, {answer: tied}), tieRow(atEnd, 14, 26)]).failures.join('\n'), /met no tie/);
  const outsideOnly = {...tied, meta: {selectReadback: {...tied.meta.selectReadback, markers: {ties: {inside: 0, outside: 1}}}}};
  assert.doesNotMatch(judge([tieRow(atStart, 0, 8, {answer: outsideOnly})]).failures.join('\n'), /met no tie/);
  assert.doesNotMatch(judge([tieRow(atStart, 0, 8, {lane: 'safari'})]).failures.join('\n'), /met no tie/, 'WebKit counts a unit between blocks: no tie due');
});
