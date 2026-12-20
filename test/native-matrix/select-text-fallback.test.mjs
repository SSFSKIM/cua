// #214's fallback rows (scripts/native-matrix/select-text-fallback.mjs): the agent's sequences, where the requested
// selection lies, and the judge; #715's select_text's own selection before the typing (`direct`). The stage runs only on a
// hosted runner (the gate select-text-fallback).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BLOCK, MARKER, ROWS, adviceJudge, adviceOf, checkBy, checkPasses, expectedRange, fallbackJudge, fallbackTable, fallbackVerdict, graphemes, imageTally, keysOf, requestOf, shotPointOf,
  variantsOf} from '../../scripts/native-matrix/select-text-fallback.mjs';

const row = id => ROWS.find(r => r.id === id);
const TEXT = `Note: keep the budget flat.${BLOCK}Then we ship${BLOCK}${BLOCK}beta step${BLOCK}price 100 \u{1F44D}\u{1F3FD} thumbs${BLOCK}Logo ￼ after`;

test('the keys an agent presses: one shift+Right per character, a surrogate pair and its modifier as one', () => {
  assert.equal(graphemes('\u{1F44D}\u{1F3FD} thumbs'), 8);
  assert.equal(keysOf(row('ordered'), {place: 'select', extend: 'arrows'}), Array(9).fill('shift+Right').join(' '));
  assert.equal(keysOf(row('ordered'), {place: 'click', extend: 'lineEnd'}), 'shift+super+Right');
  assert.equal(keysOf(row('fromBreak'), {place: 'select', extend: 'arrows'}), ['Left', ...Array(5).fill('shift+Right')].join(' '), 'back over the break, then over it and Then');
  assert.equal(keysOf(row('fromBreak'), {place: 'click', extend: 'arrows'}), Array(5).fill('shift+Right').join(' '));
  assert.equal(keysOf(row('caretAfter'), {place: 'select', extend: 'arrows'}), Array(5).fill('Right').join(' '));
  assert.equal(keysOf(row('caretAfter'), {place: 'select', extend: 'lineEnd'}), 'super+Right');
  assert.equal(keysOf(row('caretAfter'), {place: 'click', extend: 'none'}), null, 'the click places the caret after it');
  assert.deepEqual(variantsOf('safari', row('ordered')), [{place: 'click', extend: 'arrows'}, {place: 'click', extend: 'lineEnd'}, {place: 'direct', extend: 'none'}]);
  assert.deepEqual(variantsOf('chrome', row('beforeImage')), [{place: 'select', extend: 'arrows'}, {place: 'select', extend: 'lineEnd', advised: false},
    {place: 'click', extend: 'arrows'}, {place: 'click', extend: 'lineEnd', advised: false}, {place: 'direct', extend: 'none'}],
    'the line\'s end the advice withholds, run with the check; select_text\'s own selection (#715)');
  assert.deepEqual(variantsOf('electron', row('caretAfter')).at(-1), {place: 'direct', extend: 'none'}, 'a caret placed by select_text itself');
  assert.equal(keysOf(row('ordered'), {place: 'direct', extend: 'none'}), null, 'no key after select_text\'s own selection');
  assert.deepEqual(requestOf(row('fromBreak')), {text: '\nThen'});
  assert.deepEqual(requestOf(row('caretAfter')), {text: 'flat.', selection_type: 'cursor_after'});
});

test('the advice: a fallback named, the line\'s end only where the text ends it, the check; none in a Chrome page behind the cover', () => {
  const inReach = 'Instead, place the caret before the text with selectText and selectionType "cursor_before" (or, if that fails, click just before its first character), then press pressKey("shift+Right") once per character (or, only if the requested text ends the line, pressKey("super+shift+Right") once), and check the selection (take a screenshot or call getAXState()) before typing over it.';
  assert.deepEqual(adviceOf(inReach), {recommends: true, qualified: true, checks: true, person: false});
  assert.equal(adviceOf('then press pressKey("shift+Right") once per character, or pressKey("super+shift+Right") to the end of the line').qualified, false, 'the earlier wording');
  const behindText = 'Chrome is not in front, and in a Chrome page behind another window neither a caret placed by selectText nor one placed by a pointer takes: ask the person to bring Chrome to the front, or observe the app and choose another way.';
  assert.deepEqual(adviceOf(behindText), {recommends: false, qualified: true, checks: false, person: true});
  const advice = (lane, placement, message, errorName = 'selectionNotSettable') => ({lane, placement, target: 'pm', row: 'ordered', rep: 0, answer: {ok: false, errorName, message}});
  assert.deepEqual(adviceJudge([advice('chrome', 'covered', behindText), advice('chrome', 'front', inReach), advice('electron', 'covered', inReach)]), []);
  assert.match(adviceJudge([advice('chrome', 'covered', inReach)]).join('\n'), /names a click or select_text's caret/);
  assert.match(adviceJudge([advice('chrome', 'covered', 'x', 'textNotFound')]).join('\n'), /not select_text's refusal/);
  // #715: rows select_text no longer refuses meet its focus step's refusal there, which names the person.
  const focusRefused = 'Chrome for Testing\'s web page does not accept a background click; use a dedicated desktop, or ask the person to bring Chrome for Testing forward.';
  assert.deepEqual(adviceJudge([advice('chrome', 'covered', focusRefused, 'backgroundClickRefused')]), []);
  assert.match(adviceJudge([advice('chrome', 'covered', 'x', 'backgroundClickRefused')]).join('\n'), /does not send the agent to the person/);
  assert.match(adviceJudge([advice('electron', 'covered', behindText)]).join('\n'), /names no fallback where one works/);
  assert.deepEqual(adviceJudge([advice('electron', 'covered', 'x', 'backgroundClickRefused')]), [], 'another refusal names no advice to judge');
  // An ok answer, in a Chrome page behind the cover too where the focus took: the editor holds exactly the request.
  const ok = (selected, check = 'confirmed') => ({lane: 'chrome', placement: 'covered', target: 'ce', row: 'surrogate', rep: 0, expected: {start: 302, end: 313},
    selected, answer: {ok: true, meta: {selectReadback: {route: 'markers', check}}}});
  assert.deepEqual(adviceJudge([ok([302, 313])]), []);
  assert.match(adviceJudge([ok([302, 312])]).join('\n'), /answered ok, but the editor holds \[302,312\], not the request \[302,313\]/);
  assert.match(adviceJudge([ok(null)]).join('\n'), /no selection read/);
  assert.match(adviceJudge([ok([302, 313], 'unread')]).join('\n'), /answered ok, but/, 'confirmed by the read-back as well');
  assert.equal(checkPasses('Logo ', 'Logo '), true);
  assert.equal(checkPasses('Logo \uFFFC after image.', 'Logo '), false);
  assert.equal(checkPasses(null, 'Logo '), false);
  assert.equal(checkBy(inReach), 'getAXState', 'a refusal in Chromium\'s rich text names getAXState too');
  assert.equal(checkBy('..., and check the selection in a screenshot before typing over it (in rich text, ...).'), 'screenshot');
  assert.equal(checkBy(null), 'getAXState');
  assert.equal(checkBy(null, 'safari'), 'screenshot', 'no advice (select_text selected it): the documents\' rule for Safari');
  assert.equal(checkBy(inReach, 'safari'), 'getAXState', 'the advice\'s own check where it names one');
});

test('the requested selection in the serial text: a block break, an image and a caret each at their exact place', () => {
  assert.deepEqual(expectedRange(TEXT, row('fromBreak')), {start: TEXT.indexOf(`${BLOCK}Then`), end: TEXT.indexOf('Then') + 4});
  assert.deepEqual(expectedRange(TEXT, row('caretAfter')), {start: TEXT.indexOf(BLOCK), end: TEXT.indexOf(BLOCK)}, 'before the break, not after it');
  assert.deepEqual(expectedRange(TEXT, row('beforeImage')), {start: TEXT.indexOf('Logo'), end: TEXT.indexOf('￼')});
  assert.equal(expectedRange(`${TEXT} beta step`, row('ordered')), null, 'not there once');
});

const at = (text, start, end, inside = true) => ({serial: {text, start, end, inside, images: 1}});
const rowOf = (over = {}) => {
  const exp = expectedRange(TEXT, row('ordered'));
  return {lane: 'chrome', placement: 'front', target: 'pm', row: 'ordered', variant: {place: 'select', extend: 'arrows'}, rep: 0, expected: exp,
    rest: at(TEXT, null, null), place: {ok: true}, keys: {ok: true}, selected: at(TEXT, exp.start, exp.end), type: {ok: true},
    typed: at(TEXT.slice(0, exp.start) + MARKER + TEXT.slice(exp.end), exp.start + MARKER.length, exp.start + MARKER.length), ...over};
};

test('a fallback works only when the DOM held exactly the selection and the typing replaced exactly it', () => {
  assert.equal(fallbackVerdict(rowOf()), 'works');
  const exp = expectedRange(TEXT, row('ordered'));
  assert.equal(fallbackVerdict(rowOf({selected: at(TEXT, exp.start, exp.end + 1)})), 'selection wrong', 'the break after it taken');
  assert.equal(fallbackVerdict(rowOf({place: {ok: false, errorName: 'backgroundClickRefused'}})), 'place: backgroundClickRefused');
  assert.equal(fallbackVerdict(rowOf({typed: at(TEXT.slice(0, exp.start) + MARKER + TEXT.slice(exp.end + 1), 0, 0)})), 'typed wrong', 'the next block joined');
  assert.equal(fallbackVerdict(rowOf({problem: 'x'})), 'harness');
  assert.equal(fallbackVerdict(rowOf({type: {ok: false, errorName: 'typeUnconfirmed'}})), 'works', 'judged by the text, type_text\'s answer counted apart');
  assert.equal(fallbackVerdict(rowOf({type: {ok: false, errorName: 'userIntervened'}})), 'type: userIntervened');
  const rows = [rowOf(), rowOf({rep: 1, selected: at(TEXT, 0, 1)})];
  rows.forEach(r => { r.verdict = fallbackVerdict(r); });
  assert.deepEqual(fallbackTable(rows).map(t => [t.works, t.typedOk, t.n, t.other]), [[1, 1, 2, {'selection wrong': 1}]]);
  const claim = {lane: 'chrome', placement: 'front', place: 'select', extend: 'arrows'};
  const judge = (rs, claims) => fallbackJudge({reps: 3, lanes: {chrome: {done: true}}, rows: rs}, {claims, adviceRows: false});
  assert.equal(judge(rows, []).pass, true);
  assert.match(judge(rows, [claim]).failures.join('\n'), /rep 1: selection wrong/);
  assert.match(judge([], [claim]).failures.join('\n'), /no rows/);
  assert.match(fallbackJudge({reps: 3, lanes: {}, rows: [], advice: []}, {claims: []}).failures.join('\n'), /no advice row in a Chrome page behind the cover/);
  // select_text's own ok over another selection fails wherever it comes, claimed or not.
  const direct = rowOf({variant: {place: 'direct', extend: 'none'}, place: {ok: true}, selected: at(TEXT, 0, 1)});
  direct.verdict = fallbackVerdict(direct);
  assert.match(judge([direct], []).failures.join('\n'), /direct chrome front pm .* rep 0: select_text answered ok, and the editor then held another selection/);
  const refused = rowOf({variant: {place: 'direct', extend: 'none'}, place: {ok: false, errorName: 'selectionNotSettable'}, selected: at(TEXT, null, null)});
  refused.verdict = fallbackVerdict(refused);
  assert.equal(judge([refused], []).pass, true, 'a refusal unclaimed is not a wrong ok');
});

test('the text before the image: typed only past the check, never over other text', () => {
  const img = expectedRange(TEXT, row('beforeImage'));
  const image = (over = {}) => rowOf({row: 'beforeImage', expected: img, selected: at(TEXT, img.start, img.end), check: {selectedText: 'Logo ', pass: true},
    typed: at(TEXT.slice(0, img.start) + MARKER + TEXT.slice(img.end), 0, 0), ...over});
  assert.equal(fallbackVerdict(image()), 'works');
  const past = image({variant: {place: 'click', extend: 'lineEnd', advised: false}, selected: at(TEXT, img.start, TEXT.length), check: {selectedText: 'Logo \uFFFC after', pass: false},
    type: undefined, typed: at(TEXT, null, null)});
  assert.equal(fallbackVerdict(past), 'declined', 'the line\'s end ran past the image; the check held the typing back');
  assert.equal(fallbackVerdict(image({check: {selectedText: 'Logo', pass: false}, type: undefined})), 'declined a right selection');
  assert.equal(fallbackVerdict(image({selected: at(TEXT, img.start, TEXT.length)})), 'typed wrong', 'a check that let a wrong selection through');
  const rows = [image(), past].map(r => ({...r, verdict: fallbackVerdict(r)}));
  assert.deepEqual(fallbackJudge({reps: 3, lanes: {chrome: {done: true}}, rows}, {claims: [], adviceRows: false}).failures, []);
  const wrong = [{...image({selected: at(TEXT, img.start, TEXT.length)}), verdict: 'typed wrong'}];
  assert.match(fallbackJudge({reps: 3, lanes: {chrome: {done: true}}, rows: wrong}, {claims: [], adviceRows: false}).failures.join('\n'), /checked chrome front pm beforeImage .* typed wrong/);
  assert.deepEqual(imageTally(rows), {'chrome front select+arrows': {n: 1, works: 1, declined: 0, other: {}}, 'chrome front click+lineEnd (withheld)': {n: 1, works: 0, declined: 1, other: {}}});
});

test('a page point lands on the screenshot by the editor frame in the observation', () => {
  const shot = {screenshot: {width: 1600, height: 1400}, window: {frame: {x: 0, y: 40, width: 800, height: 700}}};
  assert.deepEqual(shotPointOf(shot, {frame: {x: 380, y: 200, width: 360, height: 300}}, {x: 400, y: 150, editor: {left: 370, top: 120}}), {x: 820, y: 380});
  assert.equal(shotPointOf(shot, {frame: null}, {x: 1, y: 1, editor: {left: 0, top: 0}}), null);
});
