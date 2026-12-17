// #214's fallback rows (scripts/native-matrix/select-text-fallback.mjs): the agent's sequences, where the requested
// selection lies, and the judge. The stage runs only on a hosted runner (the gate select-text-fallback).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BLOCK, MARKER, ROWS, expectedRange, fallbackJudge, fallbackTable, fallbackVerdict, graphemes, keysOf, shotPointOf, variantsOf} from '../../scripts/native-matrix/select-text-fallback.mjs';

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
  assert.deepEqual(variantsOf('safari', row('ordered')), [{place: 'click', extend: 'arrows'}, {place: 'click', extend: 'lineEnd'}]);
  assert.deepEqual(variantsOf('chrome', row('beforeImage')), [{place: 'select', extend: 'arrows'}, {place: 'click', extend: 'arrows'}]);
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
  assert.equal(fallbackJudge({reps: 3, lanes: {chrome: {done: true}}, rows}, {claims: []}).pass, true);
  assert.match(fallbackJudge({reps: 3, lanes: {chrome: {done: true}}, rows}, {claims: [claim]}).failures.join('\n'), /rep 1: selection wrong/);
  assert.match(fallbackJudge({reps: 3, lanes: {chrome: {done: true}}, rows: []}, {claims: [claim]}).failures.join('\n'), /no rows/);
});

test('a page point lands on the screenshot by the editor frame in the observation', () => {
  const shot = {screenshot: {width: 1600, height: 1400}, window: {frame: {x: 0, y: 40, width: 800, height: 700}}};
  assert.deepEqual(shotPointOf(shot, {frame: {x: 380, y: 200, width: 360, height: 300}}, {x: 400, y: 150, editor: {left: 370, top: 120}}), {x: 820, y: 380});
  assert.equal(shotPointOf(shot, {frame: null}, {x: 1, y: 1, editor: {left: 0, top: 0}}), null);
});
