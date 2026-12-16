// The full-read-index gate's reading and judge (scripts/native-matrix/full-read-index-hosted.mjs; #708): over texts the
// service's own observations render from a Calculator-shaped tree, the fix's rounds pass (the kept index presses Seven,
// or is refused), main's renumbering is seen pressing another element, and a fix round that does so fails.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {node, skyshot} from '../native-goldens/builder.mjs';
import {createObservations} from '../../src/services/engine/observations.mjs';
import {elementLines, isKey, judge, judgeRound, keyIndex, lineAt, showsSeven, summary} from '../../scripts/native-matrix/full-read-index-hosted.mjs';

const LRM = '‎';   // the bidirectional mark Calculator writes around its numbers
const KEYS = [['Seven', '7'], ['Eight', '8'], ['Nine', '9'], ['One', '1'], ['Two', '2'], ['Add', '+'], ['Equals', '=']];
// Calculator's window: its display, then the keys (described by their glyph, identified by name); `calculated` adds the
// Delete key a calculation brings before them (the change that shifts main's renumbering by one, as #205 saw).
function calculator({lineage = 'L1', revision = 1, display = '0', calculated = false} = {}) {
  const key = (token, description, identifier) => node(token, 1, 'AXButton', {roleDescription: 'button', description, identifier, actions: ['AXPress']});
  return skyshot([
    node('w', 0, 'AXWindow', {roleDescription: 'standard window', title: 'Calculator', actions: ['AXRaise']}),
    node('display', 1, 'AXStaticText', {roleDescription: 'text', value: `${LRM}${display}`, valueType: 'string'}),
    ...(calculated ? [key('delete', 'Delete', 'Delete')] : []),
    key('clear', 'All Clear', 'AllClear'),
    ...KEYS.map(([id, glyph]) => key(id, glyph, id)),
  ], {lineage, revision, window: {title: 'Calculator', frame: {x: 0, y: 0, width: 300, height: 400}, pid: 1}});
}

test('the keys are found by identifier or glyph; lines and the display are read with Calculator\'s bidi marks dropped', () => {
  const text = createObservations().read('C', calculator(), {disableDiff: true}).text;
  assert.equal(keyIndex(text, 'seven'), 3);
  assert.equal(keyIndex(text, 'clear'), 2);
  assert.equal(keyIndex(text, 'equals'), 9);
  assert.equal(lineAt(text, 3), 'button Description: 7, ID: Seven');
  assert.ok(isKey('button 7', 'seven') && isKey('button Seven', 'seven') && !isKey('button 17', 'seven') && !isKey('text 7', 'seven'));
  assert.ok(isKey('button AC', 'clear') && isKey('button C, ID: Clear', 'clear'));
  assert.deepEqual(elementLines(text)[1], {index: 1, depth: 1, text: 'text 0'});
  const after = createObservations().read('C', calculator({display: '7'}), {disableDiff: true}).text;
  assert.equal(showsSeven(text, after), true);
  assert.equal(showsSeven(after, after), false, 'only a line the read before did not have');
  assert.equal(showsSeven(text, createObservations().read('C', calculator({display: '17'}), {disableDiff: true}).text), false);
  assert.deepEqual(summary([5, 1, 3, 2, 4]), {n: 5, p50: 3, p95: 5});
});

// One lane's round as the cell records it, from the service's own texts. `renumber` is main's full read: a new lineage
// numbered from 0 again (a fresh numbering here); the fix keeps the lineage. `pressed` is the display after the click
// by the kept index.
function round(lane, {renumber, pressed, answer = {ok: true}, afterRelease = {ok: false, errorName: 'elementNoLongerValid'}}) {
  const observations = createObservations();
  const first = observations.read('C', calculator(), {disableDiff: true}).text;
  const seven = keyIndex(first, 'seven');
  const after = renumber ? createObservations() : observations;
  const state = (display, revision) => calculator({lineage: renumber ? 'L2' : 'L1', revision, display, calculated: true});
  const second = after.read('C', state('3', 2), {disableDiff: true}).text;
  const third = after.read('C', state(pressed, 3), {disableDiff: true}).text;
  return {lane, round: 0, first, seven, second, answer, third, afterRelease: {answer: afterRelease}};
}

test('the fix\'s round passes: the kept index names Seven after the full read and the display reads 7; main\'s renumbering names the key before it', () => {
  const fix = round('fix', {renumber: false, pressed: '7'});
  const verdict = judgeRound(fix);
  assert.equal(verdict.addressed, 'button Description: 7, ID: Seven');
  assert.deepEqual([verdict.same, verdict.landed, verdict.releasedRefused, verdict.fixPass, verdict.reproduced], [true, true, true, true, false]);
  const control = round('control', {renumber: true, pressed: '0', afterRelease: {ok: true}});
  const seen = judgeRound(control);
  assert.equal(seen.addressed, 'button Description: All Clear, ID: AllClear', 'one element off once the Delete key came, as #205 saw');
  assert.deepEqual([seen.fixPass, seen.reproduced], [false, true]);
});

test('the judge: the fix passes every round and the control reproduced; a fix that re-aims, or a control that never re-aims, fails', () => {
  const fixRound = round('fix', {renumber: false, pressed: '7'});
  const reaimed = round('control', {renumber: true, pressed: '0'});
  const freshBind = {fix: fixRound.first, control: fixRound.first, controlAgain: fixRound.first};
  const passing = judge({rounds: [fixRound, reaimed], freshBind});
  assert.equal(passing.pass, true);
  assert.deepEqual([passing.lanes.fix.passed, passing.lanes.fix.sameElement, passing.lanes.control.reproduced, passing.freshBind.identical], [1, 1, 1, true]);
  // The fix refusing instead (the engine re-created the key) also passes.
  const refusing = round('fix', {renumber: false, pressed: '3', answer: {ok: false, errorName: 'elementNoLongerValid'}});
  refusing.second = refusing.second.replace(/^\t3 .*\n/m, '');
  assert.equal(judgeRound(refusing).fixPass, true);
  assert.equal(judge({rounds: [refusing, reaimed], freshBind}).lanes.fix.refusedInstead, 1);
  // A fix round that pressed another element fails, and so does one whose kept index still works after the release.
  assert.equal(judge({rounds: [{...reaimed, lane: 'fix'}, reaimed], freshBind}).pass, false);
  assert.equal(judge({rounds: [{...fixRound, afterRelease: {answer: {ok: true}}}, reaimed], freshBind}).pass, false);
  // A control that never re-aimed cannot tell the lanes apart; nor can fresh binds that differ.
  assert.equal(judge({rounds: [fixRound, round('control', {renumber: false, pressed: '7'})], freshBind}).pass, false);
  assert.equal(judge({rounds: [fixRound, reaimed], freshBind: {...freshBind, fix: `${fixRound.first} `}}).pass, false);
});
