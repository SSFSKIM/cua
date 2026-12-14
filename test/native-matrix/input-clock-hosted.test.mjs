// The input-clock gates' readings and judge (scripts/native-matrix/input-clock-hosted.mjs, #695), on rows shaped as the
// live runs record them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WATCH_CELLS, judgeWatches, movementsOf, orderAt, rowDecisions, summarize, summarizeWatches, voidReason, watchEnd} from '../../scripts/native-matrix/input-clock-hosted.mjs';

test('the diagnosis counts each clock once a row, and tells the any-type moving alone from a typed one', () => {
  const started = 1_000;
  const rows = [
    {action: 'r3-shared', moved: movementsOf([{state: 'hid', type: 0, at: 1_002}, {state: 'hid', type: -1, at: 1_002}], started)},
    {action: 'r3-shared', moved: {}},
    {action: 'person-key', moved: movementsOf([{state: 'hid', type: 11, at: 1_030}, {state: 'hid', type: -1, at: 1_030}], started)},
    {action: 'person-key', error: 'harness'},
  ];
  assert.deepEqual(rows[0].moved, {'hid:0': [2], 'hid:any': [2]});
  const s = summarize(rows);
  assert.deepEqual(s['r3-shared'], {rows: 2, clocks: {'hid:0': 1, 'hid:any': 1}, anyOnly: 0, menuPressTypes: 0});
  assert.equal(s['person-key'].rows, 1, 'a harness error is not a row');
  assert.equal(s['person-key'].menuPressTypes, 1, 'a key up is the person\'s');
});

test('the engine\'s watch line is read by its posted time, from ndjson or plain text', () => {
  const line = JSON.stringify({eventMessage: 'after-action watch ended: personActed 11 after 312.5 ms (posted 1765000000123, user 501, target 502)'});
  assert.deepEqual(watchEnd(line), {reason: 'personActed', postedAt: 1_765_000_000_123});
  assert.deepEqual(watchEnd('after-action watch ended: window after 1000.0 ms (posted 7, user 1, target 2)'), {reason: 'window', postedAt: 7});
  assert.equal(watchEnd('menu press watch ended: window after 3000.0 ms (user 1, target 2, 0 refused)'), null);
});

test('a row\'s decisions: the guard\'s personInput, the watch\'s end by its posted time, the restore\'s stop', () => {
  const ends = [{reason: 'personMoved', postedAt: 42}, {reason: 'window', postedAt: 43}];
  const guard = rowDecisions({answer: {delivery: {postedAt: 43, personInput: true}}, end: {front: 9, fixtureAbove: true}, fixturePid: 8}, ends);
  assert.equal(guard.personActed, true);
  assert.equal(guard.leftAbove, true);
  assert.equal(guard.switchKept, false);
  assert.equal(rowDecisions({answer: {delivery: {postedAt: 42, personInput: false}}}, ends).personActed, true, 'the watch ended on a move');
  assert.equal(rowDecisions({answer: {delivery: {postedAt: 43, personInput: false}}}, ends).personActed, false);
  assert.equal(rowDecisions({answer: {popUp: {restored: {complete: false, stopped: 'personInput'}}}}).personActed, true);
  assert.equal(rowDecisions({answer: {popUp: {restored: {complete: true}}}, end: {front: 8, fixtureAbove: false}, fixturePid: 8}).switchKept, true);
});

test('the order at a moment: the fixture over the person by the last sample before it', () => {
  const lines = [{t: 10, cps: 1, front: 1, order: ['2:20:0', '1:10:0']}, {t: 20, cps: 1, front: 1, order: ['1:10:0', '2:20:0']}];
  assert.deepEqual(orderAt(lines, 15, {fixture: 2, person: 1}), {front: 1, fixtureAbove: true});
  assert.deepEqual(orderAt(lines, 25, {fixture: 2, person: 1}), {front: 1, fixtureAbove: false});
  assert.equal(orderAt(lines, 5, {fixture: 2, person: 1}), null);
});

// One engine's rows for every cell, each as the branch should answer it.
function branchRows({spoil} = {}) {
  const rows = [];
  for (const [name, cell] of Object.entries(WATCH_CELLS)) {
    for (let rep = 1; rep <= cell.reps; rep++) {
      const person = Boolean(cell.person);
      const row = {cell: name, rep, fixturePid: 8, ms: 100, end: {front: name === 'guard-switch' ? 8 : 1, fixtureAbove: person && name !== 'popup-key'}};
      if (cell.action === 'popup') {
        row.answer = {popUp: name.startsWith('popup-activate') ? {activated: true} : {restored: person ? {complete: false, stopped: 'personInput'} : {complete: true}}};
      } else {
        row.answer = {delivery: {postedAt: rep, personInput: person}};
      }
      rows.push(spoil?.(row) ?? row);
    }
  }
  return rows;
}

test('the watches pass: the branch PASSes when its own action is never the person\'s and the person\'s input always ends the watch', () => {
  const branch = summarizeWatches(branchRows());
  const main = summarizeWatches(branchRows({spoil: r => (r.cell === 'guard' ? {...r, answer: {delivery: {postedAt: 1, personInput: true}}, end: {front: 1, fixtureAbove: true}} : r)}));
  const verdict = judgeWatches(main, branch);
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.some(w => /main guard: person acted 12\/12, left above 12/.test(w)));
});

test('the watches pass FAILs on the engine\'s action read as the person\'s, a repair left undone, or the person\'s input missed', () => {
  const own = summarizeWatches(branchRows({spoil: r => (r.cell === 'watch' && r.rep === 1 ? {...r, answer: {delivery: {postedAt: 1, personInput: true}}} : r)}));
  assert.equal(judgeWatches({}, own).result, 'FAIL');
  const left = summarizeWatches(branchRows({spoil: r => (r.cell === 'guard' && r.rep === 2 ? {...r, end: {front: 1, fixtureAbove: true}} : r)}));
  assert.match(judgeWatches({}, left).why[0], /guard: the fixture left over TextEdit in 1 of 12/);
  const missed = summarizeWatches(branchRows({spoil: r => (r.cell === 'guard-move' && r.rep === 3 ? {...r, answer: {delivery: {postedAt: 3, personInput: false}}} : r)}));
  assert.match(judgeWatches({}, missed).why[0], /guard-move: the person's input ended the watch in 7 of 8/);
  const undone = summarizeWatches(branchRows({spoil: r => (r.cell === 'guard-switch' && r.rep === 1 ? {...r, end: {front: 1, fixtureAbove: false}} : r)}));
  assert.ok(judgeWatches({}, undone).why.some(w => /guard-switch: the person's switch to the fixture stood in 7 of 8/.test(w)));
  const unattributed = summarizeWatches(branchRows({spoil: r => (r.cell === 'popup-activate' && r.rep === 1 ? {...r, answer: {popUp: {activated: false}}} : r)}));
  assert.equal(judgeWatches({}, unattributed).result, 'FAIL');
});

test('the watches pass has NO VERDICT on void or failed rows, or when no restore ran', () => {
  const voided = summarizeWatches(branchRows({spoil: r => (r.cell === 'guard' && r.rep <= 4 ? {...r, void: 'the fixture did not raise'} : r)}));
  assert.equal(judgeWatches({}, voided).result, 'NO VERDICT');
  const noRestore = summarizeWatches(branchRows({spoil: r => (r.cell === 'popup' ? {...r, answer: {popUp: {restored: null}}} : r)}));
  assert.equal(judgeWatches({}, noRestore).result, 'NO VERDICT');
});

test('a row is void when no watch ran, its fixture did nothing, or another session\'s null missed the request', () => {
  const raised = {raised: [3], menu: [], activateCall: false};
  assert.equal(voidReason({answer: {ok: false, errorName: 'clickUnconfirmed', delivery: {postedAt: 1}}, fixtureSaw: raised}, WATCH_CELLS.guard), null,
    'an unconfirmed click still carries its delivery');
  assert.match(voidReason({answer: {ok: false, errorName: 'userIntervened'}, fixtureSaw: raised}, WATCH_CELLS.guard), /userIntervened/);
  assert.equal(voidReason({answer: {ok: true, delivery: {}}, fixtureSaw: {raised: [0]}}, WATCH_CELLS.guard), 'the fixture did not raise');
  const menu = {raised: [1], menu: ['open', 'close'], activateCall: false};
  assert.equal(voidReason({answer: {ok: true, popUp: {}}, fixtureSaw: menu}, WATCH_CELLS.popup), null);
  assert.equal(voidReason({answer: {ok: true, popUp: {}}, fixtureSaw: {...menu, raised: []}}, WATCH_CELLS.popup), 'the fixture did not raise');
  assert.equal(voidReason({answer: {ok: true, popUp: {}}, fixtureSaw: {...menu, raised: []}}, WATCH_CELLS['popup-activate']), 'the fixture did not activate itself');
  const other = {answer: {ok: true, popUp: {}}, fixtureSaw: menu, ms: 380, other: {ok: true}, nulls: [160]};
  assert.equal(voidReason(other, WATCH_CELLS['popup-other']), null);
  assert.equal(voidReason({...other, ms: 70}, WATCH_CELLS['popup-other']), 'no null event between the press and the answer');
  assert.equal(voidReason({...other, nulls: []}, WATCH_CELLS['popup-other']), 'no null event between the press and the answer');
  assert.equal(voidReason({...other, nulls: [15]}, WATCH_CELLS['popup-other']), 'no null event between the press and the answer',
    'the engine\'s own early null, before the press, tests nothing');
  assert.match(voidReason({...other, other: {ok: false, errorName: 'userIntervened'}}, WATCH_CELLS['popup-other']), /other session's request failed/);
  const post = {answer: {ok: true, popUp: {}}, fixtureSaw: {...menu, raised: [], activateCall: true}, clickAt: 61, ms: 150, nulls: [75, 110]};
  assert.equal(voidReason(post, WATCH_CELLS['popup-activate-post']), null);
  assert.equal(voidReason({...post, nulls: [75, 160]}, WATCH_CELLS['popup-activate-post']), 'no null event between the press and the answer');
});

test('popup-key FAILs only on a restore that ran past the person\'s keys, and notes how many stopped on them', () => {
  const none = summarizeWatches(branchRows({spoil: r => (r.cell === 'popup-key' && r.rep <= 3 ? {...r, answer: {popUp: {restored: null}}} : r)}));
  const verdict = judgeWatches({}, none);
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.includes('popup-key: 5 of 8 restores stopped on the person\'s keys, 3 never ran'));
  const past = summarizeWatches(branchRows({spoil: r => (r.cell === 'popup-key' && r.rep === 2 ? {...r, answer: {popUp: {restored: {complete: true}}}} : r)}));
  assert.ok(judgeWatches({}, past).why.includes('popup-key: a restore ran past the person\'s keys in 1 of 8 rows'));
});
