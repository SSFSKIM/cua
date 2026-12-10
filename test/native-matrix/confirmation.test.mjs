// The confirmation gate's verdict (#665, scripts/native-matrix/confirmation-hosted.mjs): each row judged by the answer
// its cell names, the page's state after it, and (typing) the field's value before.
import assert from 'node:assert/strict';
import test from 'node:test';
import {CELLS, EDITOR_TEXT, TYPED, WRITTEN, judgeRow, verdictOf} from '../../scripts/native-matrix/confirmation-hosted.mjs';

const state = (over = {}) => ({present: Object.keys(CELLS), selected: 'tabKeep', counts: {plainButton: 0, countDiv: 0}, composer: '', composerNext: null,
  plainField: '', editor: '', editorBare: '', editorText: EDITOR_TEXT, plainArea: '', ...over});
const gone = (errorName, targetGone) => ({ok: false, errorName, message: 'x', meta: {targetGone}});

test('a removed control passes only as clickUnconfirmed with targetGone "removed", the click seen and the control gone', () => {
  const present = state().present.filter(name => name !== 'tabClose');
  assert.equal(judgeRow('tabClose', {answer: gone('clickUnconfirmed', 'removed'), state: state({present}), clicked: true}).pass, true);
  for (const [why, row] of [
    ['success', {answer: {ok: true, meta: {}}, state: state({present}), clicked: true}],
    ['main\'s sentence, no targetGone', {answer: {ok: false, errorName: 'clickUnconfirmed', meta: {}}, state: state({present}), clicked: true}],
    ['the click never reached it', {answer: gone('clickUnconfirmed', 'removed'), state: state({present}), clicked: false}],
    ['still on the page', {answer: gone('clickUnconfirmed', 'removed'), state: state(), clicked: true}]]) {
    assert.equal(judgeRow('tabClose', row).pass, false, why);
  }
});

test('a replaced field passes only as valueUnconfirmed with targetGone "replaced" and the value in the new field', () => {
  assert.equal(judgeRow('composer', {answer: gone('valueUnconfirmed', 'replaced'), state: state({composerNext: WRITTEN})}).pass, true);
  assert.equal(judgeRow('composer', {answer: gone('valueUnconfirmed', 'removed'), state: state({composerNext: WRITTEN})}).pass, false);
  assert.equal(judgeRow('composer', {answer: gone('valueUnconfirmed', 'replaced'), state: state({composerNext: null})}).pass, false);
});

test('the empty contenteditable passes only confirmed by its empty line, its value "\\n" before; controls confirm with no targetGone', () => {
  const typed = (meta, over = {}) => ({answer: {ok: true, meta}, state: state(over)});
  assert.equal(judgeRow('editor', {...typed({typeReadback: {confirmed: true, emptyLine: true}}, {editor: TYPED}), before: '\n'}).pass, true);
  assert.equal(judgeRow('editor', {...typed({typeReadback: {confirmed: true}}, {editor: TYPED}), before: '\n'}).pass, false, 'the case not exercised');
  assert.equal(judgeRow('editor', {...typed({typeReadback: {confirmed: true, emptyLine: true}}, {editor: TYPED}), before: ''}).pass, false, 'not the empty line');
  assert.equal(judgeRow('editorText', typed({typeReadback: {confirmed: true}}, {editorText: EDITOR_TEXT + TYPED})).pass, true);
  assert.equal(judgeRow('editorText', typed({typeReadback: {confirmed: true, emptyLine: true}}, {editorText: EDITOR_TEXT + TYPED})).pass, false);
  assert.equal(judgeRow('plainField', {answer: {ok: true, meta: {}}, state: state({plainField: WRITTEN})}).pass, true);
  assert.equal(judgeRow('plainButton', {answer: {ok: true, meta: {targetGone: 'removed'}}, state: state({counts: {plainButton: 1}}), clicked: true}).pass, false);
});

test('the run passes only when every cell ran its reps and every row passed', () => {
  const rows = Object.keys(CELLS).flatMap(cell => [1, 2].map(rep => ({cell, rep, pass: true})));
  assert.equal(verdictOf(rows).pass, true);
  assert.equal(verdictOf(rows.slice(1)).pass, false);
  assert.equal(verdictOf(rows.map((r, i) => (i === 3 ? {...r, pass: false} : r))).pass, false);
});
