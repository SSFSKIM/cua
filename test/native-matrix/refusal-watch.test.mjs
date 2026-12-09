// The refusal-watch gates' verdict (scripts/native-matrix/refusal-watch-hosted.mjs `summarize` and `judge`, #671): the
// steal pass on the branch's refusals left behind against main's, the ordinary pass on the branch answering as main does.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MIN_REFUSALS, isFrontRefusal, judge, summarize} from '../../scripts/native-matrix/refusal-watch-hosted.mjs';

const refusal = {ok: false, errorName: 'activationFailed', message: 'The action was not performed: the app came to the front, and the frontmost app was restored, so'};
const unconfirmed = {ok: false, errorName: 'clickUnconfirmed', message: 'The click went'};
const row = ({answer = unconfirmed, front = true, above = false, actions = 1, clickMs = 88, error} = {}) => (error ? {error}
  : {answer, clickMs, saw: {stolen: true, actions}, windows: {personFrontAtEnd: front, aboveAtEnd: above, fixtureFrontMs: front ? 30 : 1800}});
const rows = (n, extra) => Array.from({length: n}, () => row(extra));

test('only the guard\'s refusal because the app came to the front counts as one', () => {
  assert.equal(isFrontRefusal(refusal), true);
  assert.equal(isFrontRefusal({...refusal, message: 'The action was not performed: another app came to the front'}), false, 'a third app\'s front is the person\'s');
  assert.equal(isFrontRefusal({...refusal, message: 'the app\'s window did not stay behind the frontmost window within 1 s'}), false);
  assert.equal(isFrontRefusal({...refusal, message: 'The action was not performed: the app came to the front, and the frontmost app could not be restored, so'}), false,
    'a refused restore starts no watch');
  assert.equal(isFrontRefusal(unconfirmed), false);
  assert.equal(isFrontRefusal({ok: true}), false);
});

test('a summary counts the refusals left behind apart from every row left behind', () => {
  const cell = summarize([...rows(3, {answer: refusal}), row({answer: refusal, front: false}), row({front: false}), row({error: 'boom'})]);
  assert.equal(cell.rows, 5);
  assert.equal(cell.errors, 1);
  assert.equal(cell.refusals, 4);
  assert.equal(cell.refusalsLeftBehind, 1);
  assert.equal(cell.leftBehind, 2);
  assert.deepEqual(cell.answers, {activationFailed: 4, clickUnconfirmed: 1});
});

test('the steal pass passes on no row left behind over enough refusals, and needs main\'s loss to have reproduced', () => {
  const branch = {steal: summarize([...rows(32, {answer: refusal}), ...rows(30)]), stealFM: summarize([...rows(32, {answer: refusal}), ...rows(30)])};
  const main = {steal: summarize([...rows(30, {answer: refusal}), row({answer: refusal, front: false}), ...rows(30)]), stealFM: summarize([...rows(32, {answer: refusal}), ...rows(30)])};
  assert.equal(judge('steal', main, branch).result, 'PASS');
  const lost = {...branch, stealFM: summarize([...rows(31, {answer: refusal}), row({answer: refusal, front: false})])};
  assert.equal(judge('steal', main, lost).result, 'FAIL');
  const few = {steal: summarize(rows(10, {answer: refusal})), stealFM: summarize(rows(10, {answer: refusal}))};
  assert.match(judge('steal', main, few).why[0], new RegExp(`fewer than ${MIN_REFUSALS}`));
  assert.equal(judge('steal', branch, branch).result, 'NO VERDICT', 'main lost nothing: the fixture did not reproduce the loss');
  assert.equal(judge('steal', main, {...branch, stealFM: summarize(rows(4, {error: 'x'}))}).result, 'NO VERDICT');
});

test('the ordinary pass needs main\'s answers, the front kept, one firing and main\'s p50', () => {
  const cells = extra => ({plainFM: summarize(rows(30, extra)), plain: summarize(rows(30, {actions: 0, ...extra})), raiseOnceFM: summarize(rows(30, extra))});
  const main = cells();
  assert.equal(judge('ordinary', main, cells({clickMs: 91})).result, 'PASS', 'within 5 ms');
  assert.equal(judge('ordinary', main, cells({clickMs: 95})).result, 'FAIL');
  assert.equal(judge('ordinary', main, cells({clickMs: 70})).result, 'PASS', 'faster is no regression');
  assert.equal(judge('ordinary', main, cells({answer: {ok: true}})).result, 'FAIL');
  assert.equal(judge('ordinary', main, cells({above: true})).result, 'FAIL');
  assert.equal(judge('ordinary', main, {...cells(), plainFM: summarize(rows(30, {actions: 2}))}).result, 'FAIL');
  const freed = {...row(), saw: {stolen: false, actions: 1, watchdog: 1}};
  assert.match(judge('ordinary', main, {...cells(), plainFM: summarize([...rows(29), freed])}).why[0], /freed a held down/, 'a button the fixture freed is no delivery');
});
