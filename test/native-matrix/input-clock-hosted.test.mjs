// The input-clock gates' readings and judge (scripts/native-matrix/input-clock-hosted.mjs, #695), on rows shaped as the
// live runs record them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {INHOLD_CELLS, PAST_CAP_EXTRA, TAB_MIN_ROWS, WATCH_CELLS, WATCH_PHASE_MIN_ROWS, WATCH_STOP_CELLS, followLine, followsOfRow, inholdVoid, judgeInhold, judgeReturn, judgeWatches, movementsOf, orderAt, repairsAfter, returnOf, rowDecisions,
  STEAL_TYPING_AFTER_MS, stealOf, stealTypingVoid, summarize, summarizeInhold, summarizeReturn, summarizeTab, summarizeFollows, summarizeWatches, switchOf, tabOutcome, pastCapAnswered, pastCapStopped, voidReason, watchEnd, watchReactivation} from '../../scripts/native-matrix/input-clock-hosted.mjs';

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
  let posted = 0;
  for (const [name, cell] of Object.entries(WATCH_CELLS)) {
    for (let rep = 1; rep <= cell.reps; rep++) {
      const person = Boolean(cell.person) && !cell.noSwitch && !cell.steal;  // #701: a key, move or scroll stops no repair
      const row = {cell: name, rep, fixturePid: 8, ms: 100, end: {front: name === 'guard-switch' ? 8 : 1, fixtureAbove: person && name !== 'popup-key'}};
      if (cell.noSwitch) row.repairsAfterInput = 2;
      // #701: the app's steal while the person types, put back.
      if (cell.steal) row.steal = {calls: 1, keys: 0, stolen: false, steals: 0, putBack: false, leftInFront: false, personAtEnd: true, endFront: 1, tookFront: true};
      if (cell.action === 'popup') {
        row.answer = {popUp: name.startsWith('popup-activate') ? {activated: true} : {restored: person ? {complete: false, stopped: 'personInput'} : {complete: true}}};
      } else {
        // #701's phases: a stop after the guard is the watch's (its end in the engine's log), past the cap the guard's.
        const byWatch = person && cell.phase === 'watch';
        row.answer = {delivery: {postedAt: ++posted, personInput: person && !byWatch}};
        if (byWatch) row.watchEnd = 'personActed';
        if (cell.phase) {
          row.inputPhase = cell.phase;
          if (cell.noSwitch) row[cell.phase === 'cap' ? 'repairsByGuard' : 'repairsByWatch'] = 2;
        }
      }
      rows.push(spoil?.(row) ?? row);
    }
  }
  return rows;
}
// The engine's log of the watches' ends, from the rows that model one.
const watchesOf = rows => summarizeWatches(rows, rows.filter(r => r.watchEnd).map(r => ({reason: r.watchEnd, postedAt: r.answer.delivery.postedAt})));

test('the watches pass: the branch PASSes when its own action is never the person\'s and the person\'s input always ends the watch', () => {
  const branch = watchesOf(branchRows());
  const main = watchesOf(branchRows({spoil: r => (r.cell === 'guard' ? {...r, answer: {delivery: {postedAt: 1, personInput: true}}, end: {front: 1, fixtureAbove: true}} : r)}));
  const verdict = judgeWatches(main, branch);
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.some(w => /main guard: person acted 12\/12, left above 12/.test(w)));
});

test('the watches pass FAILs on the engine\'s action read as the person\'s, a repair left undone, or the person\'s input missed', () => {
  const own = watchesOf(branchRows({spoil: r => (r.cell === 'watch' && r.rep === 1 ? {...r, answer: {delivery: {postedAt: 1, personInput: true}}} : r)}));
  assert.equal(judgeWatches({}, own).result, 'FAIL');
  const left = watchesOf(branchRows({spoil: r => (r.cell === 'guard' && r.rep === 2 ? {...r, end: {front: 1, fixtureAbove: true}} : r)}));
  assert.match(judgeWatches({}, left).why[0], /guard: the fixture left over TextEdit in 1 of 12/);
  const missed = watchesOf(branchRows({spoil: r => (r.cell === 'guard-click' && r.rep === 3 ? {...r, answer: {delivery: {postedAt: 3, personInput: false}}} : r)}));
  assert.match(judgeWatches({}, missed).why[0], /guard-click: the person's input ended the watch in 7 of 8/);
  const undone = watchesOf(branchRows({spoil: r => (r.cell === 'guard-switch' && r.rep === 1 ? {...r, end: {front: 1, fixtureAbove: false}} : r)}));
  assert.ok(judgeWatches({}, undone).why.some(w => /guard-switch: the person's switch to the fixture stood in 7 of 8/.test(w)));
  const unattributed = watchesOf(branchRows({spoil: r => (r.cell === 'popup-activate' && r.rep === 1 ? {...r, answer: {popUp: {activated: false}}} : r)}));
  assert.equal(judgeWatches({}, unattributed).result, 'FAIL');
});

test('#701: the person\'s key, move or scroll past the cap and in the watch stops no raise\'s repair; a click or a chord still does', () => {
  const asMain = r => (WATCH_CELLS[r.cell].noSwitch ? {...r, answer: {delivery: {postedAt: r.answer.delivery.postedAt, personInput: true}}, end: {front: 1, fixtureAbove: true},
    repairsAfterInput: 0, repairsByGuard: 0, repairsByWatch: 0} : r);
  const verdict = judgeWatches(watchesOf(branchRows({spoil: asMain})), watchesOf(branchRows()));
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.includes('main guard-move: the person\'s input stopped the repair in 8 of 8, left over TextEdit 8, repaired after it 0'));
  assert.ok(verdict.why.includes('a key, move or scroll past the cap: repaired after it in 40 of 40 rows; main stopped in 40 of 40'), verdict.why.join('; '));
  const stopped = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'watch-key' && r.rep === 1 ? asMain(r) : r)})));
  assert.equal(stopped.result, 'FAIL');
  assert.ok(stopped.why.includes('watch-key: the person\'s input that makes no switch stopped a raise\'s repair in 1 of 8 rows'));
  assert.ok(stopped.why.includes('watch-key: the fixture left over TextEdit in 1 of 8 rows'));
  const untested = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'guard-key' && r.rep <= 3 ? {...r, repairsAfterInput: 0} : r)})));
  assert.equal(untested.result, 'NO VERDICT', 'nothing repaired after the key: the rule was not where it bites');
  assert.match(untested.why[0], /guard-key: a repair after the person's input in 5 of 8 rows \(6 needed\)/);
  const chord = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'watch-chord' && r.rep === 2 ? {...r, watchEnd: 'window'} : r)})));
  assert.ok(chord.why.includes('watch-chord: the person\'s input ended the watch in 7 of 8 rows'), 'a modifier is no typing');
  // Past the cap and in the watch, rows pooled by where the input landed and was answered: a key that landed in the hold
  // (the guard settled late), or whose every repair after it the watch made, tests nothing past the cap.
  const capOnly = (n, change) => r => (['cap-key', 'cap-move', 'cap-scroll'].includes(r.cell) && (r.cell !== 'cap-key' || r.rep > n) ? change(r) : r);
  const early = judgeWatches({}, watchesOf(branchRows({spoil: capOnly(5, r => ({...r, inputPhase: 'hold'}))})));
  assert.equal(early.result, 'NO VERDICT');
  assert.ok(early.why.includes('a key, move or scroll past the cap: answered there in 5 rows (6 needed)'), early.why.join('; '));
  const byWatch = judgeWatches({}, watchesOf(branchRows({spoil: capOnly(5, r => ({...r, repairsByGuard: 0, repairsByWatch: 2}))})));
  assert.equal(byWatch.result, 'NO VERDICT', 'the guard settled before the raises after the key: the watch repaired them');
  const fewer = judgeWatches({}, watchesOf(branchRows({spoil: capOnly(6, r => ({...r, inputPhase: 'watch', repairsByWatch: 2}))})));
  assert.equal(fewer.result, 'PASS', fewer.why.join('; '));
  assert.ok(fewer.why.includes('a key, move or scroll past the cap: repaired after it in 6 of 6 rows; main stopped in 0 of 0'));
  const settled = judgeWatches({}, watchesOf(branchRows({spoil: r => (['watch-click', 'watch-chord'].includes(r.cell) && (r.cell === 'watch-click' || r.rep > 5)
    ? {...r, watchEnd: undefined, answer: {delivery: {...r.answer.delivery, personInput: true}}} : r)})));
  assert.equal(settled.result, 'NO VERDICT', 'a chord the guard took is not the watch\'s');
  assert.ok(settled.why.includes('a click or chord in the watch: stopped there in 5 rows (6 needed)'), settled.why.join('; '));
  // A click past the cap that the guard repaired after, the watch stopping later: not a stop past the cap.
  const late = judgeWatches({}, watchesOf(branchRows({spoil: r => (['cap-click', 'cap-chord'].includes(r.cell) && (r.cell === 'cap-click' || r.rep > 5)
    ? {...r, watchEnd: 'personActed', repairsByGuard: 2, answer: {delivery: {...r.answer.delivery, personInput: false}}} : r)})));
  assert.equal(late.result, 'NO VERDICT');
  assert.ok(late.why.includes('a click or chord past the cap: stopped there in 5 rows (6 needed)'), late.why.join('; '));
  assert.ok(late.why.some(w => /past the cap: stopped there in 5 of 32 rows that landed there \(a repair after it and no stop there in 27\)/.test(w)), late.why.join('; '));
});

test('#701: the rows answered past the cap are pooled as the verdict pools them, and the cap cells run more until enough are', () => {
  const rows = branchRows();
  assert.equal(pastCapAnswered(rows), 40, 'every no-switch row of the cap cells landed past the cap and was repaired there');
  assert.equal(pastCapStopped(rows), 32, 'every click and chord of the cap cells stopped the guard past the cap');
  const settled = rows.map(r => (['cap-key', 'cap-move', 'cap-scroll'].includes(r.cell) && r.rep > 2 ? {...r, inputPhase: 'watch', repairsByWatch: 2} : r));
  assert.equal(pastCapAnswered(settled), 6);
  assert.equal(pastCapAnswered(settled.map(r => (r.cell === 'cap-key' && r.rep === 1 ? {...r, repairsByGuard: 0} : r))), 5, 'landed past the cap, nothing repaired there');
  assert.equal(pastCapAnswered(settled.map(r => (r.cell === 'cap-key' && r.rep === 1 ? {...r, void: 'x'} : r))), 5, 'a void row answers nothing');
  const clicksInWatch = rows.map(r => (r.cell === 'cap-chord' ? {...r, inputPhase: 'watch'} : r));
  assert.equal(pastCapStopped(clicksInWatch), 16);
  // The extension runs only cells that share the last cap cell's fixture and action, each kind counted as the verdict
  // counts it, and aims past the verdict's bar.
  const [last, ...others] = Object.entries(WATCH_CELLS).filter(([, c]) => c.extend).map(([n]) => n);
  assert.equal(last, 'cap-chord');
  assert.deepEqual(others, []);
  const [keys, stops] = PAST_CAP_EXTRA.kinds;
  for (const name of [...keys.cells, ...stops.cells]) {
    assert.equal(WATCH_CELLS[name].fixture, WATCH_CELLS[last].fixture, name);
    assert.equal(WATCH_CELLS[name].phase, 'cap', name);
  }
  assert.ok(keys.cells.every(n => WATCH_CELLS[n].noSwitch));
  assert.ok(stops.cells.every(n => WATCH_STOP_CELLS.includes(n)));
  assert.equal(keys.count(settled), 6);
  assert.equal(stops.count(clicksInWatch), 16);
  assert.ok(PAST_CAP_EXTRA.until > WATCH_PHASE_MIN_ROWS);
  // What a FAIL leaves unproven is listed beside it.
  const popupAndShort = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'popup' && r.rep === 1
    ? {...r, answer: {popUp: {restored: {complete: false}}}} : ['cap-click', 'cap-chord', 'guard-click'].includes(r.cell) ? {...r, inputPhase: 'watch'} : r)})));
  assert.equal(popupAndShort.result, 'FAIL');
  assert.ok(popupAndShort.why.includes('popup: the restore completed in 11 of 12 rows'), popupAndShort.why.join('; '));
  assert.ok(popupAndShort.why.includes('a click or chord past the cap: stopped there in 0 rows (6 needed)'), popupAndShort.why.join('; '));
});

test('#701: the engine\'s window follow lines, read from ndjson with their time, summarized and matched to a row', () => {
  const at = (ms, message) => JSON.stringify({timestamp: new Date(ms).toISOString().replace('T', ' ').replace('Z', '000+0000'), eventMessage: message});
  const lines = [
    at(1_765_000_000_020, 'window follow: windows=1.25/2 front=0.75/moved budget=250'),
    at(1_765_000_000_021, 'window follow raise: after=0.50/2 opened=none'),
    at(1_765_000_000_030, 'window follow: windows=250.10/unread front=-/unsent budget=250'),
    at(1_765_000_000_040, 'window follow: withheld (a key since the repair read)'),
    at(1_765_000_000_041, 'window follow: a key during a raise without a follow'),
    at(1_765_000_000_050, 'window follow: windows=60.00/2 front=12.00/unread budget=250'),
    at(1_765_000_000_060, 'window follow raise: after=-/unsent opened=none'),
    at(1_765_000_009_000, 'window follow: windows=1.00/1 front=1.00/kept budget=250'),
    'after-action watch ended: window after 1000.0 ms (posted 7, user 1, target 2)',
  ];
  const entries = lines.map(followLine).filter(Boolean);
  assert.deepEqual(entries[0], {t: 1_765_000_000_020, kind: 'read', windowsMs: 1.25, windows: '2', frontMs: 0.75, front: 'moved', budget: 250, fronts: 1});
  assert.deepEqual(entries[2], {t: 1_765_000_000_030, kind: 'read', windowsMs: 250.1, windows: 'unread', frontMs: null, front: 'unsent', budget: 250, fronts: 1});
  assert.deepEqual(followLine('window follow: windows=2.10/2 front=25.00/unsettled budget=100 fronts=3'),
    {t: null, kind: 'read', windowsMs: 2.1, windows: '2', frontMs: 25, front: 'unsettled', budget: 100, fronts: 3});
  assert.deepEqual(followLine('window follow raise: after=0.50/3 opened=raised'), {t: null, kind: 'raise', afterMs: 0.5, after: '3', opened: 'raised'});
  const row = {answer: {delivery: {postedAt: 1_765_000_000_010, guardMs: 150}}};
  const f = summarizeFollows(followsOfRow(entries, row));
  assert.equal(f.follows, 3, 'the row\'s three, not the one seconds later');
  assert.equal(f.budget, 250);
  assert.deepEqual(f.windowsMs, {n: 3, p50: 60, p90: 250.1, max: 250.1});
  assert.deepEqual(f.frontMs, {n: 2, p50: 12, p90: 12, max: 12});
  assert.deepEqual([f.windowsUnread, f.frontUnread, f.frontUnsent, f.moved, f.afterUnread, f.withheld, f.keyDuringRaise, f.reread, f.unsettled], [1, 1, 1, 1, 1, 1, 1, 0, 0]);
  assert.deepEqual(followsOfRow(entries, {answer: {}}), []);
});

// The person's key train as the tool records it, ms from the row's start: `count` keys `everyMs` apart from `from`, each
// going out over 10 ms.
const typing = ({from = 1, count = 30, everyMs = 40} = {}) => Array.from({length: count}, (_, i) => ({at: from + i * everyMs, end: from + i * everyMs + 10}));

test('#701: a steal row read from the order sampler: seen in front, put back after its last time there, the front at the end', () => {
  const lines = [{t: 5, front: 1, cps: 1}, {t: 20, front: 8, cps: 8}, {t: 24, front: 1, cps: 1}, {t: 300, front: 8, cps: 8}, {t: 306, front: 1, cps: 1}];
  assert.deepEqual(stealOf(lines, {from: 10, to: 1_000, fixture: 8, person: 1, calls: 2, keys: 1}),
    {calls: 2, keys: 1, stolen: true, steals: 2, putBack: true, backAfterMs: 6, leftInFront: false, personAtEnd: true, endFront: 1, tookFront: true});
  // Put back faster than the sampler reads: the engine's report, or the app's own log, shows the steal took the front.
  const quick = lines.slice(0, 1);
  assert.equal(stealOf(quick, {from: 10, to: 1_000, fixture: 8, person: 1, calls: 1}).tookFront, false);
  assert.equal(stealOf(quick, {from: 10, to: 1_000, fixture: 8, person: 1, calls: 1, engineRestored: true}).tookFront, true);
  assert.equal(stealOf(quick, {from: 10, to: 1_000, fixture: 8, person: 1, calls: 1, becameFront: true}).tookFront, true);
  const left = stealOf(lines.slice(0, 4), {from: 10, to: 1_000, fixture: 8, person: 1, calls: 2, keys: 9});
  assert.equal(left.putBack, false, 'not back after its last time in front');
  assert.equal(left.leftInFront, true);
  assert.equal(stealOf(lines.slice(0, 1), {from: 10, to: 1_000, fixture: 8, person: 1}).stolen, false);
  // The sampler logs on change: its line from before the click stands at the end while it runs, and says nothing once
  // it has stopped.
  assert.equal(stealOf(quick, {from: 10, to: 1_000, fixture: 8, person: 1}).endFront, 1);
  assert.equal(stealOf(quick, {from: 10, to: 1_000, fixture: 8, person: 1, alive: false}).endFront, null);
  const cell = WATCH_CELLS['steal-hold'];
  const typed = {keyPosts: typing(), stealCalls: [45], clickAt: 3};
  assert.equal(voidReason({...typed, answer: {ok: false, errorName: 'userIntervened'}, steal: {calls: 1, stolen: true}}, cell), null, 'whatever the click\'s answer');
  assert.equal(voidReason({...typed, steal: {calls: 0}}, cell), 'the fixture did not activate itself');
  assert.equal(voidReason({...typed, steal: {calls: 1, stolen: false}}, cell), null, 'a steal put back unseen still counts its left and its keys');
  assert.match(voidReason({steal: {calls: 1, stolen: true}}, cell) ?? '', /keys incomplete: 0 of 30/, 'no key of the person\'s posted');
});

test('#701 (high review of 7f53f16f7): a steal row counts only when the person typed through the app\'s steal', () => {
  const person = WATCH_CELLS['steal-refusal'].person;
  assert.equal(stealTypingVoid({keyPosts: typing(), stealCalls: [20, 270], clickAt: 3}, person), null);
  assert.match(stealTypingVoid({keyPosts: [], stealCalls: [20, 270], clickAt: 3}, person), /keys incomplete: 0 of 30/);
  assert.match(stealTypingVoid({keyPosts: typing({count: 12}), stealCalls: [20, 270], clickAt: 3}, person), /keys incomplete: 12 of 30/);
  // A whole train delayed past the steal: the steal met no typing, as with none.
  assert.match(stealTypingVoid({keyPosts: typing({from: 300}), stealCalls: [20, 270], clickAt: 3}, person),
    /no key of the person's between the click's send \(3 ms\) and the app's last activation \(270 ms\)/);
  // Keys only before the click's send: none the engine reads as the person's.
  assert.match(stealTypingVoid({keyPosts: typing({everyMs: 0.1}), stealCalls: [20, 270], clickAt: 5}, person), /no key of the person's between/);
  // A train over before the steal's put-back could take any key.
  const short = typing({everyMs: 8});
  assert.match(stealTypingVoid({keyPosts: short, stealCalls: [200], clickAt: 3}, person),
    new RegExp(`keys ended at ${short.at(-1).end} ms, under ${STEAL_TYPING_AFTER_MS} ms after the app's last activation \\(200 ms\\)`));
  assert.equal(stealTypingVoid({keyPosts: typing(), stealCalls: [], clickAt: 3}, person), 'the app\'s activation calls unread');
  // Rows voided so leave too few for a verdict.
  const rows = branchRows({spoil: r => (r.cell === 'steal-hold' && r.rep <= 3 ? {...r, void: 'the person\'s keys incomplete: 0 of 30 posted'} : r)});
  const verdict = judgeWatches({}, watchesOf(rows));
  assert.equal(verdict.result, 'NO VERDICT');
  assert.ok(verdict.why.some(w => /branch steal-hold: 5 rows carried a decision \(6 needed\); 0 failed in the harness, 3 were void/.test(w)), verdict.why.join('; '));
});

test('#701: the app\'s steal while the person types is put back every time on the branch; main\'s left beside it', () => {
  const steal = r => WATCH_CELLS[r.cell].steal;
  const asMain = r => (steal(r) ? {...r, steal: {...r.steal, stolen: true, putBack: false, leftInFront: true, keys: 30}} : r);
  const verdict = judgeWatches(watchesOf(branchRows({spoil: asMain})), watchesOf(branchRows()));
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.includes('steal-hold: put back in 8 of 8 rows, left in front in 0 of 8, keys in the app in 0 (0 keys); main left in front in 8 of 8, keys in the app in 8 (240 keys)'),
    verdict.why.join('; '));
  const left = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'steal-watch' && r.rep === 2 ? asMain(r) : r)})));
  assert.equal(left.result, 'FAIL');
  assert.ok(left.why.includes('steal-watch: the app\'s steal put back in 7 of 8 rows (left in front 1 of 8)'), left.why.join('; '));
  const unseen = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'steal-refusal' && r.rep <= 3 ? {...r, steal: {...r.steal, tookFront: false}} : r)})));
  assert.equal(unseen.result, 'NO VERDICT');
  assert.ok(unseen.why.includes('steal-refusal: the app seen taking the front, the person typing through it, in 5 rows (6 needed; 0 void)'), unseen.why.join('; '));
  // A steal put back unseen is a put-back only with TextEdit in front at the row's last sample: a third app there fails,
  // and a row with no sample inside it counts for neither.
  const third = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'steal-hold' && r.rep === 1 ? {...r, steal: {...r.steal, personAtEnd: false, endFront: 99}} : r)})));
  assert.equal(third.result, 'FAIL');
  assert.ok(third.why.includes('steal-hold: the app\'s steal put back in 7 of 8 rows (left in front 0 of 8)'), third.why.join('; '));
  const away = judgeWatches({}, watchesOf(branchRows({spoil: r => (r.cell === 'steal-hold' && r.rep === 1
    ? {...r, steal: {...r.steal, stolen: true, steals: 1, putBack: true, personAtEnd: false, endFront: 99}} : r)})));
  assert.equal(away.result, 'FAIL', 'seen put back, then a third app in front at the end');
  const unread = summarizeWatches(branchRows({spoil: r => (r.cell === 'steal-hold' && r.rep <= 2 ? {...r, steal: {...r.steal, personAtEnd: false, endFront: null}} : r)}));
  assert.equal(unread['steal-hold'].stealUnread, 2);
  assert.equal(unread['steal-hold'].stolen, 6);
  // The after-action watch's re-activation, read from the engine's log by the delivery's postedAt, shows the steal took
  // the front where nothing else did; a window raise does not.
  assert.equal(watchReactivation(JSON.stringify({eventMessage: "after-action watch re-activated the person's app (posted 1797)"})), 1797);
  assert.equal(watchReactivation('after-action watch ended: window after 1001.0 ms (posted 1797, user 1, target 8)'), null);
  const hidden = branchRows({spoil: r => (r.cell === 'steal-watch' ? {...r, steal: {...r.steal, tookFront: false}} : r)});
  assert.equal(summarizeWatches(hidden)['steal-watch'].stolen, 0);
  const posted = hidden.filter(r => r.cell === 'steal-watch').map(r => r.answer.delivery.postedAt);
  assert.equal(new Set(posted).size, posted.length, 'each row its own postedAt');
  assert.equal(summarizeWatches(hidden, [], posted)['steal-watch'].stolen, 8);
});

test('the watches pass has NO VERDICT on void or failed rows, or when no restore ran', () => {
  const voided = watchesOf(branchRows({spoil: r => (r.cell === 'guard' && r.rep <= 4 ? {...r, void: 'the fixture did not raise'} : r)}));
  assert.equal(judgeWatches({}, voided).result, 'NO VERDICT');
  const noRestore = watchesOf(branchRows({spoil: r => (r.cell === 'popup' ? {...r, answer: {popUp: {restored: null}}} : r)}));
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
  const none = watchesOf(branchRows({spoil: r => (r.cell === 'popup-key' && r.rep <= 3 ? {...r, answer: {popUp: {restored: null}}} : r)}));
  const verdict = judgeWatches({}, none);
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.includes('popup-key: 5 of 8 restores stopped on the person\'s keys, 3 never ran'));
  const past = watchesOf(branchRows({spoil: r => (r.cell === 'popup-key' && r.rep === 2 ? {...r, answer: {popUp: {restored: {complete: true}}}} : r)}));
  assert.ok(judgeWatches({}, past).why.includes('popup-key: a restore ran past the person\'s keys in 1 of 8 rows'));
});

// #697's in-hold pass: TextEdit 1 (its first window 10, its second 11), the fixture 2 (window 20).
const ids = {fixture: 2, person: 1, first: 10, second: 11};

test('a switch to the fixture: taken, undone by TextEdit taking the front back, kept only with the fixture in front and on top', () => {
  const kept = [{t: 0, cps: 1, front: 1, order: ['1:10:0', '2:20:0']}, {t: 130, cps: 2, front: 2, order: ['2:20:0', '1:10:0']}];
  assert.deepEqual(switchOf(kept, {from: 100, to: 3_200, kind: 'fixture', ...ids}),
    {switched: true, switchedAfterMs: 30, undone: false, undoneAfterMs: null, kept: true, end: {front: 2}});
  const undone = [...kept, {t: 140, cps: 1, front: 1, order: ['1:10:0', '2:20:0']}];
  const u = switchOf(undone, {from: 100, to: 3_200, kind: 'fixture', ...ids});
  assert.equal(u.undone, true);
  assert.equal(u.undoneAfterMs, 40);
  assert.equal(u.kept, false);
  const covered = [...kept, {t: 150, cps: 2, front: 2, order: ['1:10:0', '2:20:0']}];
  assert.equal(switchOf(covered, {from: 100, to: 3_200, kind: 'fixture', ...ids}).kept, false, 'the person\'s window raised back over the fixture they chose');
  assert.equal(switchOf(kept, {from: 200, to: 3_200, kind: 'fixture', ...ids}).switched, false, 'a front before the click is not its switch');
});

test('a switch to the person\'s second window: undone when the first comes back over it', () => {
  const lines = [{t: 0, cps: 1, front: 1, order: ['2:20:0', '1:10:0', '1:11:0']}, {t: 110, cps: 1, front: 1, order: ['1:11:0', '2:20:0', '1:10:0']}];
  const kept = switchOf(lines, {from: 100, to: 3_200, kind: 'second', ...ids});
  assert.equal(kept.switched, true);
  assert.equal(kept.kept, true, 'the fixture\'s own raise over both changes nothing between the two');
  const undone = switchOf([...lines, {t: 125, cps: 1, front: 1, order: ['1:10:0', '1:11:0', '2:20:0']}], {from: 100, to: 3_200, kind: 'second', ...ids});
  assert.deepEqual([undone.undone, undone.undoneAfterMs, undone.kept], [true, 25, false]);
});

test('repairs after the person\'s key: TextEdit\'s window back over the fixture\'s, TextEdit in front, after the key', () => {
  const over = order => ({cps: 1, front: 1, order});
  const lines = [{t: 0, ...over(['1:10:0', '2:20:0'])}, {t: 5, ...over(['2:20:0', '1:10:0'])}, {t: 8, ...over(['1:10:0', '2:20:0'])},
    {t: 40, ...over(['2:20:0', '1:10:0'])}, {t: 43, ...over(['1:10:0', '2:20:0'])}, {t: 60, ...over(['2:20:0', '1:10:0'])}, {t: 62, ...over(['1:10:0', '2:20:0'])}];
  assert.equal(repairsAfter(lines, {from: 20, to: 3_000, ...ids}), 2, 'the repair at 8 came before the key');
  assert.equal(repairsAfter(lines, {from: 0, to: 3_000, ...ids}), 3);
  assert.equal(repairsAfter([...lines.slice(0, 4), {t: 43, cps: 2, front: 2, order: ['1:10:0', '2:20:0']}], {from: 20, to: 3_000, ...ids}), 0,
    'TextEdit not in front: not the guard\'s raise');
});

test('an in-hold row is void with no delivery, a click before the events, or a switch that never took', () => {
  const cell = INHOLD_CELLS['switch-app'];
  const ok = {answer: {ok: true, delivery: {postedAt: 5}, activationClickKind: 'activationPoint'}, offsetMs: 22, switch: {switched: true}};
  assert.equal(inholdVoid(ok, cell), null);
  assert.match(inholdVoid({answer: {ok: false, errorName: 'userIntervened'}}, cell), /userIntervened/);
  assert.equal(inholdVoid({...ok, answer: {...ok.answer, activationClickKind: 'inertOutside'}}, cell), 'the activation\'s click was inertOutside, not activationPoint',
    'a cell runs the hold it names');
  assert.equal(inholdVoid({...ok, offsetMs: -3}, cell), 'the person\'s click landed before the click\'s events');
  assert.equal(inholdVoid({...ok, switch: {switched: false}, personClickSeen: true}, cell), null, 'undone before the sampler saw the front: the fixture saw the click');
  assert.equal(inholdVoid({...ok, switch: {switched: false}, personClickSeen: false}, cell), 'the person\'s click never reached the fixture');
  const raised = {raised: [30]};
  assert.equal(inholdVoid({...ok, fixtureSaw: raised, switch: {switched: false}}, INHOLD_CELLS['switch-window']), 'the second window never came over the first');
  assert.equal(inholdVoid({...ok, fixtureSaw: {raised: [0]}}, INHOLD_CELLS['switch-window']), 'the fixture did not raise');
  const none = {answer: ok.answer, fixtureSaw: raised, end: {front: 1, fixtureAbove: false}};
  assert.equal(inholdVoid(none, INHOLD_CELLS['no-person']), null);
  assert.equal(inholdVoid({...none, fixtureSaw: {raised: []}}, INHOLD_CELLS['no-person']), 'the fixture did not raise');
  assert.equal(inholdVoid({...none, end: null}, INHOLD_CELLS['no-person']), 'no window order read at the end');
  const typed = {answer: {ok: true, delivery: {postedAt: 5, transientRaise: {seen: true}}, activationClickKind: 'activationPoint'}, offsetMs: 6,
    fixtureSaw: raised, end: {front: 1, fixtureAbove: false}};
  assert.equal(inholdVoid(typed, INHOLD_CELLS['type-key']), null);
  assert.equal(inholdVoid({...typed, end: null}, INHOLD_CELLS['type-key']), 'no window order read at the end');
  const short = {answer: {ok: true, delivery: {postedAt: 5}, activationClickKind: 'action'}, offsetMs: 22, switch: {switched: true}};
  assert.equal(inholdVoid(short, INHOLD_CELLS['switch-app-short']), null, 'a shared left click\'s own mouse down consumes the arm: its inert click deferred');
  assert.equal(inholdVoid({...typed, answer: {...typed.answer, delivery: {postedAt: 5, transientRaise: {seen: false}}}}, INHOLD_CELLS['type-key']), 'the click raised nothing');
});

// One engine's in-hold rows, each as the fix should answer it.
function inholdRows({spoil} = {}) {
  const rows = [];
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    for (let rep = 1; rep <= cell.offsets.length * cell.perOffset; rep++) {
      const offset = cell.offsets[(rep - 1) % cell.offsets.length];
      const row = {cell: name, rep, offset, answer: {ok: true, delivery: {postedAt: rep, releasedAt: rep + 150, personInput: Boolean(cell.person) && offset < 150}}};
      if (cell.person) Object.assign(row, {offsetMs: offset + 3, inHold: offset < 150});
      if (cell.person === 'key') row.repairsAfterInput = 2;
      if (cell.person && cell.person !== 'key') row.switch = {switched: true, kept: true, undone: false};
      else row.end = {front: 1, fixtureAbove: false};
      rows.push(spoil?.(row) ?? row);
    }
  }
  return rows;
}

test('the in-hold pass PASSes on every switch kept, FAILs on one undone, has NO VERDICT on too few rows', () => {
  const main = summarizeInhold(inholdRows({spoil: r => (r.cell === 'switch-app' && r.offset <= 100 ? {...r, switch: {switched: true, kept: false, undone: true}} : r)}));
  const branch = summarizeInhold(inholdRows());
  assert.deepEqual(branch['switch-app']['20'].offsets, [23, 23, 23]);
  assert.equal(branch['switch-app']['20'].inHold, 8);
  const verdict = judgeInhold(main, branch);
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.includes('main switch-app @50 ms: undone 8/8'));
  const typed = summarizeInhold(inholdRows({spoil: r => (r.cell === 'type-key' ? {...r, switch: undefined, end: {front: 1, fixtureAbove: r.rep <= 3}} : r)}));
  assert.equal(judgeInhold({}, typed).why[0], 'type-key @5 ms: the fixture left over TextEdit in 1 of 10 rows',
    'the person typing: the click\'s raise is still put behind their window inside the hold');
  const before = judgeInhold({}, summarizeInhold(inholdRows({spoil: r => (r.cell === 'type-key' ? {...r, repairsAfterInput: 0} : r)})));
  assert.equal(before.result, 'NO VERDICT', 'every raise repaired before the key: the typing rule untested');
  assert.match(before.why[0], /type-key @5: a repair after the person's input in 0 of 10 rows/);
  const never = summarizeInhold(inholdRows({spoil: r => (r.cell === 'switch-app' && r.rep === 1
    ? {...r, switch: {switched: false, kept: false, undone: false}, answer: {...r.answer, delivery: {...r.answer.delivery, personInput: true, frontmostRestored: false}}} : r)}));
  assert.equal(never['switch-app']['20'].neverTook, 1);
  const noted = judgeInhold({}, never);
  assert.equal(noted.result, 'PASS', 'a click that took no front, with no repair after it, is not the engine undoing it');
  assert.ok(noted.why.includes('switch-app @20 ms: the person\'s click took no front in 1 of 8 rows, the guard standing down with no repair after it'));
  const unwatched = summarizeInhold(inholdRows({spoil: r => (r.cell === 'switch-app' && r.rep === 1
    ? {...r, switch: {switched: false, kept: false, undone: false}, answer: {...r.answer, delivery: {...r.answer.delivery, personInput: false}}} : r)}));
  assert.equal(judgeInhold({}, unwatched).result, 'FAIL', 'with no stand-down on the person\'s input it is the engine\'s');
  const undone = summarizeInhold(inholdRows({spoil: r => (r.cell === 'switch-window' && r.rep === 2 ? {...r, switch: {switched: true, kept: false, undone: true}} : r)}));
  assert.equal(judgeInhold({}, undone).why[0], 'switch-window @50 ms: the person\'s switch undone in 1 of 8 rows');
  const left = summarizeInhold(inholdRows({spoil: r => (r.cell === 'no-person' && r.rep === 1 ? {...r, end: {front: 1, fixtureAbove: true}} : r)}));
  assert.equal(judgeInhold({}, left).why[0], 'no-person: the fixture left over TextEdit in 1 of 8 rows');
  const own = summarizeInhold(inholdRows({spoil: r => (r.cell === 'no-person' && r.rep === 1 ? {...r, answer: {ok: true, delivery: {postedAt: 1, personInput: true}}} : r)}));
  assert.equal(judgeInhold({}, own).result, 'FAIL');
  const late = judgeInhold({}, summarizeInhold(inholdRows({spoil: r => (r.cell === 'switch-app' && r.offset === 20 ? {...r, inHold: false} : r)})));
  assert.equal(late.result, 'NO VERDICT', 'every switch kept, but none of the 20 ms clicks inside the hold: the guard\'s hold untested');
  assert.equal(late.why[0], 'switch-app @20: the person\'s click landed inside the hold in 0 of 8 rows (6 needed)');
  const thin = summarizeInhold(inholdRows({spoil: r => (r.cell === 'switch-app-short' && r.offset === 20 && r.rep <= 10 ? {...r, void: 'the person\'s click landed before the click\'s events'} : r)}));
  const unsure = judgeInhold({}, thin);
  assert.equal(unsure.result, 'NO VERDICT');
  assert.match(unsure.why[0], /switch-app-short @20: 3 rows carried a decision \(6 needed; 5 void/);
});

// #701's ⌘-Tab cells: rows as this engine should answer them, the fixture 2 and TextEdit 1.
const LEFT = 'The action was not performed: the app came to the front after the person\'s own input, and was left in front, so the app could not be prepared for input in the background.';
const RESTORED = 'The action was not performed: the app came to the front, and the frontmost app was restored, so the app could not be prepared for input in the background.';
function tabRows({spoil} = {}) {
  const rows = [];
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    if (cell.person !== 'tab') continue;
    for (let rep = 1; rep <= cell.offsets.length * cell.perOffset; rep++) {
      const offset = cell.offsets[(rep - 1) % cell.offsets.length];
      // The ⌘-Tab from 1000 to 1060; the click's events at 1030 after a guard begun at 985 (tab-before), the delivery
      // guard standing down on the click's raise at 1040, the switch's front at 1120.
      const answer = name === 'tab-guard' ? {ok: false, errorName: 'activationFailed', message: LEFT, activationGuardMs: 300}
        : {ok: true, delivery: {postedAt: 1_030, holdStartedAt: 985, personInput: true, guardMs: 10, transientRaise: {seen: true, ms: 0.005}}};
      const row = {cell: name, rep, offset, fixturePid: 2, previousFront: 2, tabFront: 2, fromSendMs: 60, fromGuardMs: 15, personAt: 1_000, tabEndAt: 1_060, answer,
        switch: {switched: true, kept: true, undone: false, switchedAfterMs: 120}};
      rows.push(spoil?.(row) ?? row);
    }
  }
  return rows;
}
const tabVerdict = (main, branch) => judgeInhold({}, summarizeInhold(inholdRows()), {main: summarizeTab(main), branch: summarizeTab(branch)});

test('#701: a ⌘-Tab\'s answer and what undid it', () => {
  assert.equal(tabOutcome({answer: {ok: false, errorName: 'activationFailed', message: LEFT}, switch: {switched: true, kept: true}}).answer, 'refusedLeft');
  const restored = tabOutcome({answer: {ok: false, errorName: 'activationFailed', message: RESTORED}, switch: {switched: true, undone: true}});
  assert.deepEqual([restored.answer, restored.undoneBy], ['refusedRestored', 'refusal']);
  assert.equal(tabOutcome({answer: {ok: true, delivery: {frontmostRestored: true}}, switch: {switched: true, undone: true}}).undoneBy, 'delivery');
  assert.equal(tabOutcome({answer: {ok: true, delivery: {}}, watchRepairs: 2, switch: {switched: true, undone: true}}).undoneBy, 'watch');
  assert.equal(tabOutcome({answer: {ok: false, errorName: 'userIntervened', interruption: 'inFlight'}}).answer, 'userIntervened:inFlight');
  assert.equal(tabOutcome({answer: {ok: true, delivery: {}}, switch: {switched: false, undone: false}}).neverTook, true);
});

test('#701: a ⌘-Tab row is void when the fixture was not the app to go back to, or another app came to the front', () => {
  const cell = INHOLD_CELLS['tab-before'];
  const row = tabRows().find(r => r.cell === 'tab-before');
  assert.equal(row.cell, 'tab-before');
  assert.equal(inholdVoid(row, cell), null);
  assert.equal(inholdVoid({...row, previousFront: 7}, cell), 'the fixture was not the app ⌘-Tab goes back to');
  assert.equal(inholdVoid({...row, tabFront: 9}, cell), 'the ⌘-Tab brought another app to the front (9)');
  assert.equal(inholdVoid({...row, fromSendMs: undefined}, cell), 'the person\'s ⌘-Tab was not posted');
});

test('#701: the ⌘-Tab cells PASS on every switch that tested the rule kept, FAIL on one undone, judge none that did not', () => {
  const asMain = r => ({...r, answer: r.cell === 'tab-guard' ? {...r.answer, message: RESTORED} : {...r.answer, delivery: {...r.answer.delivery, frontmostRestored: true}},
    switch: {switched: true, kept: false, undone: true}});
  const verdict = tabVerdict(tabRows({spoil: asMain}), tabRows());
  assert.equal(verdict.result, 'PASS', verdict.why.join('; '));
  assert.ok(verdict.why.includes('main tab-guard: the ⌘-Tab undone in 36 of 36 rows (refused with the person\'s app restored 36)'));
  assert.ok(verdict.why.includes('main tab-before: the ⌘-Tab undone in 36 of 36 rows (refused with the person\'s app restored 0)'));
  const before = r => r.cell === 'tab-before';
  const undone = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep === 1 ? asMain(r) : r)}));
  assert.equal(undone.result, 'FAIL');
  assert.equal(undone.why[0], 'tab-before: the person\'s ⌘-Tab undone in 1 of 36 rows');
  const early = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep <= 25 ? {...asMain(r), fromGuardMs: -5} : r)}));
  assert.equal(early.result, 'NO VERDICT', 'a ⌘-Tab before the guard began is not read as the person\'s: too few judged');
  assert.equal(early.why[0], `tab-before: 11 rows tested the rule (${TAB_MIN_ROWS} needed; 0 took no front; untested {"begun before the guard":{"rows":25,"undone":25}})`);
  // A ⌘-Tab begun after the events is read from them by main as well: such a row tests nothing. One still going on as
  // they go does: its Tab is typing, which stops no repair of main's.
  const late = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep <= 25 ? {...r, personAt: 1_031, tabEndAt: 1_043} : r)}));
  assert.equal(late.why[0], `tab-before: 11 rows tested the rule (${TAB_MIN_ROWS} needed; 0 took no front; untested {"begun after the events":{"rows":25,"undone":0}})`);
  // Command released before the guard stood down: main stops on the release too, so such a row shows nothing of the rule.
  // The rule at work (a stand-down on Command's press before the events) is noted, not required: under ruling 1696 the
  // activation's guard stands down on the ⌘-Tab before the refusal or the delivery guard meets it.
  const released = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep > 5 ? {...r, tabEndAt: 1_035} : r)}));
  assert.equal(released.result, 'PASS', released.why.join('; '));
  assert.ok(released.why.includes('tab-before: refused with the app left in front 0, userIntervened 0; the rule at work in 5 judged rows (main 0 of 0)'));
  const delivered = tabVerdict([], tabRows({spoil: r => (r.cell === 'tab-guard' ? {...r, answer: {ok: true, delivery: {postedAt: 1_030, holdStartedAt: 985}}} : r)}));
  assert.equal(delivered.result, 'PASS', 'every ⌘-Tab kept, the refusal not met: kept is the rule');
  const frontFirst = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep <= 25 ? {...r, switch: {...r.switch, switchedAfterMs: 20}} : r)}));
  assert.match(frontFirst.why[0], /untested \{"its front before the events"/);
  const refused = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep <= 25 ? {...r, answer: {ok: false, errorName: 'activationFailed', message: LEFT, activationGuardMs: 20}} : r)}));
  assert.match(refused.why[0], /untested \{"not delivered"/, 'a refusal has no events to be before');
  // A switch undone and won back is undone.
  const transient = tabVerdict([], tabRows({spoil: r => (before(r) && r.rep === 1 ? {...r, switch: {switched: true, kept: true, undone: true, switchedAfterMs: 120}} : r)}));
  assert.equal(transient.result, 'FAIL');
  assert.equal(transient.why[0], 'tab-before: the person\'s ⌘-Tab undone in 1 of 36 rows');
});

test('#701: the Return row: the person\'s app in front, its new window on top and over the target\'s, the old never over it', () => {
  // The person's app 3 (its old window 30, the new one 31), the target 8 (window 80).
  const lines = [{t: 10, front: 3, cps: 3, order: ['3:30:0', '8:80:0']}, {t: 20, front: 3, cps: 3, order: ['3:31:0', '8:80:0', '3:30:0']},
    {t: 30, front: 3, cps: 3, order: ['8:80:0', '3:31:0', '3:30:0']}, {t: 40, front: 3, cps: 3, order: ['3:31:0', '3:30:0', '8:80:0']}];
  const read = (l, o = {}) => returnOf(l, {from: 15, to: 1_000, person: 3, fixture: 8, oldWindow: 30, newWindow: 31, ...o});
  assert.deepEqual(read(lines), {opened: true, front: true, newOnTop: true, newOverTarget: true, oldOverNew: false, crossed: true, putBack: true});
  assert.equal(read(lines.slice(0, 2)).crossed, false, 'the target never over the new window: the rule untested');
  const halfDone = [...lines, {t: 50, front: 3, cps: 3, order: ['3:30:0', '3:31:0', '8:80:0']}];
  assert.deepEqual(read(halfDone), {opened: true, front: true, newOnTop: false, newOverTarget: true, oldOverNew: true, crossed: true, putBack: true},
    'the old window raised over the new one');
  assert.equal(read(lines.slice(0, 3)).newOverTarget, false, 'the target\'s over it at the end');
  assert.equal(read(lines, {from: null}).opened, false);
  const cell = INHOLD_CELLS['return-window'];
  const row = {cell: 'return-window', answer: {activationClickKind: 'activationPoint', delivery: {postedAt: 1}}, fixtureSaw: {raised: [3]}, offsetMs: 10, end: {}, returned: {opened: false}};
  assert.equal(inholdVoid(row, cell), 'the person\'s app opened no window');
  assert.equal(inholdVoid({...row, returned: read(lines)}, cell), null);
});

test('#701: the Return rows PASS when every row kept the new window, FAIL on a half-done repair, NO VERDICT on too few', () => {
  const kept = {opened: true, front: true, newOnTop: true, newOverTarget: true, oldOverNew: false, crossed: true, putBack: true};
  const rows = (n, spoil = r => r) => Array.from({length: n}, (_, i) => spoil({cell: 'return-window', rep: i + 1, inHold: true, returned: kept}));
  const half = r => (r.rep === 1 ? {...r, returned: {...kept, newOnTop: false, oldOverNew: true}} : r);
  const pass = judgeReturn(summarizeReturn(rows(12, half)), summarizeReturn(rows(12)));
  assert.deepEqual(pass.fails, []);
  assert.ok(pass.notes.includes('return-window: kept in 12 of 12 rows, the Return inside the hold in 12, the rule tested in 12; main 11 of 12 (the old window over the new one 1, not in front 0)'));
  const untested = judgeReturn({}, summarizeReturn(rows(12, r => (r.rep > 5 ? {...r, returned: {...kept, crossed: false, putBack: false}} : r))));
  assert.deepEqual(untested.fails, []);
  assert.match(untested.unsure[0], /return-window: 5 rows with the Return inside the hold and the target's window over the new one, put back \(6 needed\)/);
  const late = judgeReturn({}, summarizeReturn(rows(12, r => (r.rep > 5 ? {...r, inHold: false} : r))));
  assert.match(late.unsure[0], /return-window: 5 rows with the Return inside the hold/, 'a Return after the hold tests nothing of it');
  const fail = judgeReturn({}, summarizeReturn(rows(12, half)));
  assert.equal(fail.fails[0], 'return-window: the person\'s new window kept in 11 of 12 rows (not in front 0, not their app\'s front window 1, under the target\'s 0, the old window over it 1)');
  assert.match(judgeReturn({}, summarizeReturn(rows(5))).unsure[0], /return-window: 5 rows in which the person's app opened its window \(6 needed\)/);
  const verdict = judgeInhold({}, {}, null, {main: {}, branch: summarizeReturn(rows(12, half))});
  assert.ok(verdict.why.some(w => /return-window: the person's new window kept in 11 of 12/.test(w)));
});
