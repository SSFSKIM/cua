// The native matrix's cell-result shape (scripts/native-matrix/cell-result.mjs): what every cell writes, its own and
// those implemented on the live harness, so summary and compare read one shape.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CELL_RESULT_SCHEMA, cellResult, invalidateJudged, provenFailure, readCellResults, recordedVerdict, rowProblems, validateCellResult, verdictOf, writeCellResult} from '../../scripts/native-matrix/cell-result.mjs';

const row = (extra = {}) => ({section: 'method', id: 'textedit/background/click.element', engine: 'cua', sample: 1, ok: true, ...extra});
const base = (extra = {}) => cellResult({cell: 'matrix', device: 'mini', started: '2026-10-21T00:00:00.000Z', finished: '2026-10-21T00:01:00.000Z',
  lanes: [{host: 'cua', engine: 'cua', build: 'b', version: 'v'}], complete: true, rows: [row()], ...extra});

test('the verdict: refused, then no-verdict without a valid row, fail on a bad row or an incomplete cell, else pass', () => {
  assert.equal(verdictOf({refused: true, complete: false, rows: [row()]}), 'refused');
  assert.equal(verdictOf({complete: true, rows: []}), 'no-verdict');
  assert.equal(verdictOf({complete: true, rows: [row({ok: false, invalid: 'the probe posted outside the interval'})]}), 'no-verdict');
  assert.equal(verdictOf({complete: true, rows: [row(), row({ok: false, id: 'b'})]}), 'fail');
  assert.equal(verdictOf({complete: false, rows: [row()]}), 'no-verdict', 'an incomplete cell is no verdict: never a pass, never a plain fail');
  assert.equal(verdictOf({complete: false, rows: [row({ok: false})]}), 'fail', 'a proven failure outranks missing evidence (ruling 1355)');
  assert.equal(verdictOf({complete: false, rows: [row({ok: false, invalid: 'not in front'})]}), 'no-verdict', 'a validity miss proves nothing');
  assert.equal(verdictOf({complete: false, rows: []}), 'no-verdict');
  assert.equal(verdictOf({complete: true, rows: [row(), row({id: 'c', ok: false, invalid: 'not in front'})]}), 'pass', 'an invalid row counts for nothing');
});

// Ruling 1355: a row that proved a failure is never dropped as invalid and never no verdict: FAIL over NO VERDICT over
// dropped. An ok false that a validity miss set (the row invalid) proves nothing.
const LATE = [{key: 'return', afterMs: 40}];
test('a proven failure: a late key whatever else the row says, a judged failure, one judged before a later check left it invalid; never one without a verdict of its own', () => {
  for (const [name, r] of Object.entries({
    'a late key on a held row': row({ok: false, lateKeys: LATE, alertHeld: {keys: ['return'], front: 'com.apple.UserNotificationCenter'}, invalid: 'held'}),
    'a late key on a validity miss': row({ok: false, lateKeys: LATE, invalid: 'the probe posted outside the interval'}),
    'a late key on a split frame': row({ok: false, lateKeys: LATE, frameSplit: 'clamped'}),
    'a late key on a declared row (r5 item 5: the late key is read first)': row({ok: false, lateKeys: LATE, declared: {kind: 'vendor-defect', cause: 'the vendor scrolls the wrong axis'}}),
    'a judged failure': row({ok: false}),
    'judged a failure before the watcher\'s end': row({ok: false, invalid: 'the activation watcher\'s coverage was not proven', failedBeforeInvalid: true}),
  })) assert.equal(provenFailure(r), true, name);
  for (const [name, r] of Object.entries({
    'a pass': row(),
    'a validity miss': row({ok: false, invalid: 'the probe posted outside the interval'}),
    'no late key': row({ok: false, lateKeys: [], invalid: 'the probe posted outside the interval'}),
    'a skipped act (its activation did not take)': row({ok: false, frontKey: {apps: ['com.apple.TextEdit'], activate: {app: 'com.apple.TextEdit', front: false, key: true}, before: {front: 'com.apple.finder', key: 'com.apple.finder'}, after: null}}),
    'a speed sample unmeasured': row({section: 'speed', id: 'textedit/getAXState', ok: false}),
    'a finding sample unmeasured': row({section: 'finding', id: 'textedit/lines', ok: false}),
    'a declared row': row({ok: false, declared: {kind: 'vendor-defect', cause: 'the vendor scrolls the wrong axis'}}),
    'a not-judged row': row({id: 'chrome/perContext@textedit/typeText.hangul', section: 'unicode', ok: false}),
    // No verdict by its own conditions (rulings 1141, 1169): what failed may be the condition's, not the engine's.
    'a failure with an alert in its readings': row({ok: false, frontKey: {apps: ['com.apple.TextEdit'], activate: {app: 'com.apple.TextEdit', front: true, key: true},
      before: {front: 'com.apple.UserNotificationCenter', key: 'com.apple.TextEdit'}, after: {front: 'com.apple.TextEdit', key: 'com.apple.TextEdit'}}}),
    'a failure with its readings missing on a hosted run': row({ok: false, hosted: true}),
    'a failure on a split frame': row({ok: false, frameSplit: 'clamped'}),
    'a failure with an alert in its readings, left invalid after': row({ok: false, frontKey: {apps: ['com.apple.TextEdit'], activate: {app: 'com.apple.TextEdit', front: true, key: true},
      before: {front: 'com.apple.UserNotificationCenter', key: 'com.apple.TextEdit'}, after: {front: 'com.apple.TextEdit', key: 'com.apple.TextEdit'}}, invalid: 'gone', failedBeforeInvalid: true}),
  })) assert.equal(provenFailure(r), false, name);
});

test('the verdict reads a proven failure first: FAIL over an incomplete cell and over the row\'s invalid reason; a validity miss stays dropped', () => {
  assert.equal(verdictOf({complete: false, rows: [row(), row({id: 'b', ok: false})]}), 'fail');
  assert.equal(verdictOf({complete: true, rows: [row({ok: false, lateKeys: LATE, invalid: 'held'})]}), 'fail');
  assert.equal(verdictOf({complete: true, rows: [row(), row({id: 'b', ok: false, lateKeys: LATE, declared: {kind: 'vendor-defect', cause: 'declared'}})]}), 'fail', 'a declaration never excuses a late key');
  assert.equal(verdictOf({complete: false, rows: [row({ok: false, invalid: 'the activation watcher\'s coverage was not proven', failedBeforeInvalid: true})]}), 'fail');
  assert.equal(verdictOf({refused: true, complete: false, rows: [row({ok: false})]}), 'refused', 'refused is before anything ran');
  // The controls: a validity miss, alone or beside a pass, and a not-judged row.
  assert.equal(verdictOf({complete: false, rows: [row(), row({id: 'b', ok: false, invalid: 'not in front'})]}), 'no-verdict');
  assert.equal(verdictOf({complete: true, rows: [row(), row({id: 'b', ok: false, invalid: 'not in front', lateKeys: []})]}), 'pass');
  assert.equal(verdictOf({complete: false, rows: [row({id: 'chrome/perContext@textedit/typeText.hangul', section: 'unicode', ok: false})]}), 'no-verdict');
  // A stored result: an incomplete one fails only on a proven failure, and still says it is incomplete.
  const failing = base({complete: false, rows: [row(), row({id: 'b', ok: false})]});
  assert.deepEqual([failing.complete, failing.verdict, validateCellResult(failing)], [false, 'fail', []]);
  const forged = {...base({complete: false, rows: [row(), row({id: 'b', ok: false, invalid: 'not in front'})]}), verdict: 'fail'};
  assert.ok(validateCellResult(forged).some(p => /an incomplete result cannot fail/.test(p)), JSON.stringify(validateCellResult(forged)));
  assert.ok(validateCellResult({...base({complete: false}), verdict: 'pass'}).some(p => /an incomplete result cannot pass/.test(p)));
  // A record written before the ruling stored no-verdict over that failure: it still loads, and is read by its rows.
  const before = {...failing, verdict: 'no-verdict'};
  assert.deepEqual([validateCellResult(before), recordedVerdict(before)], [[], 'fail']);
  assert.ok(validateCellResult({...failing, complete: true, verdict: 'no-verdict'}).some(p => /does not follow/.test(p)), 'only an incomplete one');
  assert.equal(recordedVerdict({...base({complete: false}), verdict: 'refused'}), 'refused');
});

test('an observation row (firesPaste, rulings 1355 and 1358) moves the run\'s verdict in neither direction, a late key or not', () => {
  const observed = extra => row({section: 'intervention', id: 'chrome/intervention.firesPaste', observation: 'never judged', ok: false, lateKeys: [], ...extra});
  const late = observed({lateKeys: LATE});
  assert.equal(provenFailure(late), false);
  for (const o of [late, observed()]) {
    assert.equal(verdictOf({complete: true, rows: [row(), o]}), 'pass');
    assert.equal(verdictOf({complete: true, rows: [row({ok: false}), o]}), 'fail');
    assert.equal(verdictOf({complete: true, rows: [o]}), 'no-verdict', 'an observation alone is no verdict');
    assert.equal(verdictOf({complete: false, rows: [o]}), 'no-verdict');
  }
  assert.deepEqual(rowProblems(late), []);
  assert.ok(rowProblems(observed({observation: ''})).some(p => /observation/.test(p)));
});

// Ruling 1362 (r6 item 3): an observation is known by its cell (section and id, ./observations.mjs), never by the row's
// own mark. An unmarked firesPaste row (written before ruling 1358) is read by no verdict; the mark on any other row is
// malformed and takes nothing out: that row is judged as it read.
test('an observation is its cell, not its mark: an unmarked firesPaste row moves no verdict; a marked other row stays judged', () => {
  const paste = extra => row({section: 'intervention', id: 'chrome/intervention.firesPaste', ...extra});
  assert.equal(verdictOf({complete: true, rows: [paste()]}), 'no-verdict', 'an unmarked success is no pass');
  assert.equal(verdictOf({complete: true, rows: [row(), paste({ok: false})]}), 'pass', 'an unmarked failure is no fail');
  assert.equal(provenFailure(paste({ok: false, lateKeys: LATE})), false);
  // A record stored before ruling 1358 conforms with the verdict it stored (its observation then read as a judged row);
  // whoever judges it reads the verdict from its rows today.
  const pastePass = {...base({rows: [paste()]}), verdict: 'pass'};
  assert.deepEqual([validateCellResult(pastePass), recordedVerdict(pastePass)], [[], 'no-verdict']);
  const pasteFail = {...base({rows: [row(), paste({ok: false})]}), verdict: 'fail'};
  assert.deepEqual([validateCellResult(pasteFail), recordedVerdict(pasteFail)], [[], 'pass']);
  assert.ok(validateCellResult({...base({rows: [row({ok: false}), paste()]}), verdict: 'pass'}).some(p => /does not follow/.test(p)), 'nothing else is excused');
  // The mark on another row is malformed: never dropped, judged as it read (a late Return fails it).
  const marked = row({observation: 'never judged', ok: false, lateKeys: LATE});
  assert.equal(provenFailure(marked), true);
  assert.equal(verdictOf({complete: true, rows: [row(), marked]}), 'fail');
  assert.equal(verdictOf({complete: false, rows: [marked]}), 'fail');
  assert.equal(verdictOf({complete: true, rows: [row({observation: 'never judged'})]}), 'pass');
});

test('a check that ends after a row\'s judgment leaves it invalid, a failure it proved kept as the row\'s (invalidateJudged)', () => {
  const failed = row({ok: false});
  invalidateJudged(failed, 'the activation watcher\'s coverage was not proven');
  assert.deepEqual([failed.invalid, failed.failedBeforeInvalid, provenFailure(failed)], ['the activation watcher\'s coverage was not proven', true, true]);
  const passed = row();
  invalidateJudged(passed, 'gone');
  assert.deepEqual([passed.invalid, passed.failedBeforeInvalid, provenFailure(passed)], ['gone', undefined, false]);
  const missed = row({ok: false, invalid: 'not in front'});
  invalidateJudged(missed, 'gone');
  assert.deepEqual([missed.invalid, missed.failedBeforeInvalid, provenFailure(missed)], ['not in front', undefined, false], 'the first reason stands, a validity miss unpromoted');
  // The marks conform only as they are made.
  assert.deepEqual(rowProblems(failed), []);
  assert.ok(rowProblems(row({failedBeforeInvalid: true})).some(p => /failedBeforeInvalid/.test(p)));
  assert.deepEqual(rowProblems(row({ok: false, lateKeys: LATE})), []);
  for (const lateKeys of [{}, [{key: 'return'}], [{key: '', afterMs: 3}]]) assert.ok(rowProblems(row({ok: false, lateKeys})).some(p => /lateKeys/.test(p)), JSON.stringify(lateKeys));
  assert.ok(rowProblems(row({ok: true, lateKeys: LATE})).some(p => /lateKeys/.test(p)), 'a row with a late key is never ok');
});

test('a declared row is not ok and does not fail the verdict; it needs a kind and a cause', () => {
  const defect = row({id: 'hscroll/vendor', engine: 'vendor', ok: false, declared: {kind: 'vendor-defect', cause: 'the vendor scrolls the wrong axis'}});
  assert.equal(verdictOf({complete: true, rows: [row(), defect]}), 'pass');
  assert.equal(verdictOf({complete: true, rows: [defect]}), 'pass');
  assert.equal(verdictOf({complete: false, rows: [defect]}), 'no-verdict', 'an incomplete cell still never passes');
  assert.deepEqual(validateCellResult(base({rows: [row(), defect]})), []);
  assert.ok(rowProblems({...defect, declared: {kind: 'vendor-defect'}}).some(p => /declared needs a kind and a cause/.test(p)));
});

test('an excluded row is reported and counts for nothing: never a pass, never a fail (ruling 1119\'s per-context rows)', () => {
  const excluded = extra => row({id: 'chrome/perContext@textedit/typeText.hangul', section: 'unicode', excluded: 'out of the judged matrix', ...extra});
  assert.equal(verdictOf({complete: true, rows: [row(), excluded({ok: false})]}), 'pass');
  assert.equal(verdictOf({complete: true, rows: [excluded({ok: true})]}), 'no-verdict', 'excluded rows alone prove nothing');
  assert.equal(verdictOf({complete: true, rows: [row(), excluded({ok: true, interference: {ok: false}})], judgesInterference: true}), 'pass');
  assert.deepEqual(validateCellResult(base({rows: [row(), excluded({ok: false})]})), []);
  assert.ok(rowProblems(excluded({excluded: ''})).some(p => /excluded is not a reason/.test(p)));
  // A per-context row counts for nothing whether or not its run marked it (ruling 1119 decides by section and condition).
  assert.equal(verdictOf({complete: true, rows: [row(), row({id: 'chrome/perContext@textedit/paste.hangul', section: 'unicode', ok: false})]}), 'pass');
});

test('an excluded mark on any row but a per-context one does not conform and takes nothing out of the verdict', () => {
  const keys = row({section: 'unicode', id: 'textedit/korean/pressKey.rk', ok: false, excluded: 'not judged, says the run'});
  assert.equal(verdictOf({complete: true, rows: [row(), keys]}), 'fail');
  assert.ok(rowProblems(keys).some(p => /excluded marks a row no ruling puts out of the judged matrix/.test(p)));
  assert.ok(rowProblems(row({excluded: 'x'})).some(p => /excluded marks a row no ruling puts out of the judged matrix/.test(p)), 'a method row');
  assert.ok(validateCellResult(base({rows: [row(), keys]})).length > 0);
});

test('a built result conforms, carries its verdict and bounds its sentences', () => {
  const result = base({rows: [row({error: 'x'.repeat(400)})], problems: ['y'.repeat(400)]});
  assert.equal(result.schema, CELL_RESULT_SCHEMA);
  assert.equal(result.verdict, 'pass');
  assert.equal(result.rows[0].error.length, 300);
  assert.equal(result.problems[0].length, 300);
  assert.deepEqual(validateCellResult(result), []);
  const refused = base({refused: true, rows: [], complete: true});
  assert.equal(refused.verdict, 'refused');
  assert.equal(refused.complete, false, 'a refused cell is not complete');
  assert.deepEqual(validateCellResult(refused), []);
});

test('every field a row needs is checked by name', () => {
  assert.deepEqual(rowProblems(row()), []);
  const problems = rowProblems({section: 'methods', id: '', engine: 'sky', sample: 0, ok: 'yes', regime: 'behind', inCellMs: 'fast', inputRoute: 5,
    interference: {}, declared: {kind: 'owner'}, invalid: ''});
  for (const field of ['section', 'id', 'engine', 'sample', 'ok', 'regime', 'inCellMs', 'inputRoute', 'interference.ok', 'declared', 'invalid'])
    assert.ok(problems.some(p => p.includes(`.${field} `) || p.includes(`row.${field}`)), `${field}: ${problems.join(' | ')}`);
  assert.deepEqual(rowProblems(row({inputRoute: "2'"})), []);
  assert.deepEqual(rowProblems(row({inputRoute: null})), []);
});

test('a row\'s front/key readings conform to ./front-key.mjs\'s contract, or the result does not conform', () => {
  const app = 'com.apple.TextEdit';
  const frontKey = {apps: [app], activate: {app, front: true, key: true}, before: {front: app, key: app}, after: {front: app, key: null}};
  assert.deepEqual(rowProblems(row({frontKey})), []);
  assert.ok(rowProblems(row({frontKey: {...frontKey, activate: {app, front: 'yes', key: true}}})).some(p => p.includes('row.frontKey.activate.front')));
  assert.ok(validateCellResult(base({rows: [row({frontKey: {apps: []}})]})).some(p => p.includes('rows[0].frontKey.apps')));
});

test('a result whose verdict does not follow from its rows, or that repeats a row, does not conform', () => {
  const lying = {...base(), verdict: 'pass', rows: [row({ok: false})]};
  assert.ok(validateCellResult(lying).some(p => /does not follow/.test(p)));
  const incomplete = {...base(), complete: false, verdict: 'pass'};
  assert.ok(validateCellResult(incomplete).some(p => /incomplete result cannot pass/.test(p)));
  assert.ok(validateCellResult({...base(), complete: false, verdict: 'fail'}).some(p => /cannot fail: it is no-verdict/.test(p)));
  const twice = base({rows: [row(), row()]});
  assert.ok(validateCellResult(twice).some(p => /two rows/.test(p)));
  // The same id on the other engine, or another sample, is another row.
  assert.deepEqual(validateCellResult(base({rows: [row(), row({engine: 'vendor'}), row({sample: 2})]})), []);
  assert.ok(validateCellResult({...base(), schema: 'native-live-1'}).some(p => /schema/.test(p)));
});

test('results are written only when they conform, and read back from any depth, other schemas skipped', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'cell-result-'));
  try {
    assert.throws(() => writeCellResult(join(dir, 'bad'), {...base(), rows: [{}]}), /does not conform/);
    writeCellResult(join(dir, 'matrix', 'cua', 'run-1'), base());
    writeCellResult(join(dir, 'route4'), base({cell: 'route4', rows: [row({section: 'residue', id: 'route4/canvas', engine: 'vendor'})]}));
    fs.mkdirSync(join(dir, 'live'), {recursive: true});
    fs.writeFileSync(join(dir, 'live', 'result.json'), JSON.stringify({schema: 'native-live-1'}));
    const read = readCellResults(dir);
    assert.deepEqual(read.map(r => r.path), ['matrix/cua/run-1', 'route4']);
    assert.ok(read.every(r => r.problems.length === 0));
    assert.equal(read[1].result.rows[0].section, 'residue');
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('a standalone cell judges its rows\' oracle too: interference not held fails the row unless the oracle declared it; the flag is part of the result', () => {
  const steal = {ok: false, frontmost: false, topWindow: true, activations: 1, route4: false};
  const rows = [row({interference: {ok: true, frontmost: true, topWindow: true, activations: 0, route4: false}}), row({id: 'b', interference: steal})];
  assert.equal(verdictOf({complete: true, rows}), 'pass', 'a full run\'s verdict is its outcomes; summary judges its oracle');
  assert.equal(verdictOf({complete: true, rows, judgesInterference: true}), 'fail');
  const declared = [row({interference: {...steal, declared: {kind: 'route4-accepted', cause: 'route 4 on a family the owner accepted'}}})];
  assert.equal(verdictOf({complete: true, rows: declared, judgesInterference: true}), 'pass', 'an oracle declaration is the owner\'s, not a failure');
  const result = base({cell: 'non-interference', rows, judgesInterference: true});
  assert.deepEqual([result.verdict, result.judgesInterference], ['fail', true]);
  assert.deepEqual(validateCellResult(result), []);
  assert.match(validateCellResult({...result, verdict: 'pass'}).join(' '), /does not follow/);
  assert.equal(base({rows}).judgesInterference, undefined);
  assert.match(validateCellResult({...result, judgesInterference: 'yes'}).join(' '), /judgesInterference/);
});

test('a result\'s OS record (meta.os), when it carries one, names the OS, its version and its build', () => {
  const os = os => validateCellResult(base({rows: [row()], meta: {os}}));
  assert.deepEqual(os({name: 'macOS', version: '27.0', build: '26A428'}), []);
  assert.deepEqual(os(null), [], 'a run that read no OS records null');
  for (const bad of [{version: '27.0'}, {name: 'macOS', version: '27.0', build: ''}, '27.0', {name: 'macOS', version: 27, build: '26A428'}]) {
    assert.deepEqual(os(bad), ['meta.os is not {name, version, build}, each a non-empty string'], JSON.stringify(bad));
  }
});

// T10a's deferred item (the M5 wave-1 record): the judge trusts `ok: true` (./cell-verdict.mjs), so no row may say ok
// against its own readings.
test('a row may not say ok against its own reading: a changed user value, or a read-back other than expected', () => {
  assert.deepEqual(rowProblems(row({ok: true, outcome: {exact: true, userKept: true}})), []);
  assert.ok(rowProblems(row({ok: true, outcome: {exact: true, userKept: false}})).some(p => /row\.ok .*userKept/.test(p)));
  assert.ok(rowProblems(row({ok: true, outcome: {exact: false}})).some(p => /row\.ok .*exact/.test(p)));
  // Not ok with the text exact is an answer of its own: an unconfirmed one that still landed, a changed user value.
  assert.deepEqual(rowProblems(row({ok: false, outcome: {exact: true, threw: 'unconfirmed', effect: true}})), []);
  assert.deepEqual(rowProblems(row({ok: false, outcome: {exact: true, userKept: false}})), []);
  assert.throws(() => writeCellResult(fs.mkdtempSync(join(tmpdir(), 'cell-')), base({rows: [row({ok: true, outcome: {exact: false}})]})), /does not conform: rows\[0\]\.ok/);
});
