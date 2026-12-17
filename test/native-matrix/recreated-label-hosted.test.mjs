// The recreated-label gates' verdict (scripts/native-matrix/recreated-label-hosted.mjs and recreated-label-web-hosted.mjs,
// #521): main pressed the replacement in the unverified cells and the branch refused each by the label veto; verified
// re-creations kept and pressed on both; #296's own refusal of a differing label on both; the web cost cells reported.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CELLS, judge, outcomeOf, summarize} from '../../scripts/native-matrix/recreated-label-hosted.mjs';
import {CELLS as WEB_CELLS, centre, judge as judgeWeb} from '../../scripts/native-matrix/recreated-label-web-hosted.mjs';

const refused = (reason = 'nodeGone', labelUnverified = true) => ({answer: {ok: false, errorName: 'screenChangedSinceScreenshot',
  stalePoint: {verdict: 'refused', reason, ms: 3, ...(labelUnverified ? {labelUnverified: true} : {})}}, clicks: [], clickMs: 90});
const pressed = (id = 'B') => ({answer: {ok: true, stalePoint: {verdict: 'kept', reason: 'sameElement', identity: 'recreated', ms: 3}}, clicks: [{id}], clickMs: 90});
const cell = (row, n = 8) => summarize(Array.from({length: n}, () => row));

test('a row is pressed B, the guard\'s refusal, or what went otherwise', () => {
  assert.equal(outcomeOf(pressed()), 'pressedB');
  assert.equal(outcomeOf(refused()), 'refused');
  assert.equal(outcomeOf({...refused(), clicks: [{id: 'B'}]}), 'refusedButPressed', 'a refusal never presses');
  assert.equal(outcomeOf({answer: {ok: false, errorName: 'clickUnconfirmed'}, clicks: []}), 'error:clickUnconfirmed');
  assert.equal(outcomeOf({answer: {ok: true}, clicks: []}), 'okNothingPressed');
  assert.equal(outcomeOf({error: 'boom', clicks: []}), 'invalid');
});

/// Both engines' cells as the source read predicts them.
function predicted() {
  const main = {}, branch = {};
  for (const [name, spec] of Object.entries(CELLS)) {
    if (spec.kind === 'unverified') [main[name], branch[name]] = [cell(pressed()), cell(refused(spec.path === '#305' ? 'interactiveHit' : 'nodeGone'))];
    if (spec.kind === 'verified') [main[name], branch[name]] = [cell(pressed()), cell(pressed())];
    if (spec.kind === 'refused') [main[name], branch[name]] = [cell(refused('nodeGone', false)), cell(refused('nodeGone', false))];
    const who = spec.expect === 'pressedA' ? 'A' : 'B';
    if (spec.kind === 'timing') [main[name], branch[name]] = [cell(pressed(who), 30), cell({...pressed(who), clickMs: 93}, 30)];
  }
  return {main, branch};
}

test('the predicted cells pass, and each way of failing them fails', () => {
  const {main, branch} = predicted();
  assert.equal(judge(main, branch).result, 'PASS');
  assert.equal(judge(main, {...branch, 'none-direct': cell(pressed())}).result, 'FAIL', 'the replacement pressed on the branch');
  assert.equal(judge(main, {...branch, 'none-direct': cell(refused('nodeGone', false))}).result, 'FAIL', 'a refusal not the veto\'s');
  assert.equal(judge(main, {...branch, 'same-direct': cell(refused())}).result, 'FAIL', 'a verified re-creation refused');
  assert.equal(judge(main, {...branch, 'differ-direct': cell(refused())}).result, 'FAIL', '#296\'s own refusal taken by the veto');
  assert.equal(judge(main, {...branch, plain: cell({...pressed('A'), clickMs: 120}, 30)}).result, 'FAIL', 'slower than main past the noise');
  const slowGuard = {...pressed(), answer: {...pressed().answer, stalePoint: {...pressed().answer.stalePoint, ms: 9}}};
  assert.equal(judge(main, {...branch, 'timing-direct': cell(slowGuard, 30)}).result, 'FAIL', 'the re-created path\'s guard slower past the noise');
  assert.equal(judge(main, {...branch, 'timing-over': cell(refused(), 30)}).result, 'FAIL', 'a verified re-creation refused in the timing rows');
  assert.equal(judge(main, {...branch, 'timing-direct': cell({...pressed(), clickMs: 120}, 30)}).result, 'PASS', 'a re-created cell\'s click p50 is reported, its guard judged');
  const untimed = {...pressed(), answer: {...pressed().answer, stalePoint: {...pressed().answer.stalePoint, ms: undefined}}};
  assert.equal(judge(main, {...branch, 'timing-direct': cell(untimed, 30)}).result, 'NO VERDICT', 'no guard timing is no measure');
  assert.equal(judge({...main, 'none-over': cell(refused('interactiveHit', false))}, branch).result, 'NO VERDICT', 'main did not reproduce');
  assert.equal(judge(main, {...branch, 'onesided-direct': summarize([{error: 'x', clicks: []}, {error: 'y', clicks: []}, ...Array.from({length: 6}, () => refused())])}).result,
    'NO VERDICT', 'too many harness failures');
});

test('the web cost cells are reported, never failed by a refusal', () => {
  const main = {}, branch = {};
  for (const [name, spec] of Object.entries(WEB_CELLS)) {
    if (spec.kind === 'unverified') [main[name], branch[name]] = [cell(pressed()), cell(refused())];
    if (spec.kind === 'verified') [main[name], branch[name]] = [cell(pressed()), cell(pressed())];
    if (spec.kind === 'refused') [main[name], branch[name]] = [cell(refused('nodeGone', false)), cell(refused('nodeGone', false))];
    if (spec.kind === 'cost') [main[name], branch[name]] = [cell(pressed()), cell(refused())];
  }
  const verdict = judgeWeb(main, branch);
  assert.equal(verdict.result, 'PASS');
  assert.ok(verdict.why.some(w => w.startsWith('icon-solo: the branch refused 8 of 8 (8 by the veto)')), verdict.why.join('\n'));
  assert.equal(judgeWeb(main, {...branch, 'late-label': cell(pressed('reply'))}).result, 'FAIL', 'a cost cell pressing another control');
});

test('a control\'s centre is placed from the frameless page\'s origin', () => {
  const layout = {screenX: 60, screenY: 110, outerWidth: 720, innerWidth: 720, outerHeight: 520, innerHeight: 520, rects: {A: {x: 132, y: 24, width: 96, height: 32}}};
  assert.deepEqual(centre(layout, 'A'), {x: 240, y: 150});
  assert.equal(centre(layout, 'B'), null);
});
