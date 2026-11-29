// Ruling 1292's probe readings (scripts/native-matrix/probe-readings.mjs) through a matrix run on its doubles: TextEdit's
// state read by the harness's own helper at row 0 and before the speed-extra cell's first TextEdit row, the same on both
// lanes, recorded on the lane's record and in the report, never judged.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateCellResult} from '../../scripts/native-matrix/cell-result.mjs';
import {combineReruns} from '../../scripts/native-matrix/combine.mjs';
import {planOf} from '../../scripts/native-matrix/run.mjs';
import {ENGINE_STATE, OFF_HOSTED_READINGS, probeReadingsOf, publicReading, renderProbeReadings, UNDO_COUNT} from '../../scripts/native-matrix/probe-readings.mjs';
import {runWith} from './run-doubles.mjs';

const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted'};
const TEXT_PLAN = {...planOf('method', {scene: 'textedit'}), frontmost: ['textedit', 'chrome', 'electron'], background: []};
const tagOf = code => /cua-matrix-cell: ([\w.]+)/.exec(code)?.[1] ?? null;
const DRY = {read: true, elements: 1210, capped: false, valueMs: 3.25, valueLength: 2048, undo: {item: 'cantUndo', action: null, enabled: false}};

async function ordered({engine = 'cua', plan = TEXT_PLAN, env = HOSTED, cellName = 'method', ops: over = {}} = {}) {
  const events = [];
  const ops = {...over, matrix: (base, a) => {
    if (['readings', 'field-reopen', 'field-empty'].includes(a[0])) events.push(`${a[0]} ${a[a.indexOf('--scene') + 1]}`);
    return over.matrix ? over.matrix(base, a) : base(a);
  }};
  const lane = code => events.push(tagOf(code) ?? 'cell');
  const run = await runWith({engine, attest: engine, plan, env, ops, lane, cellName});
  return {...run, events};
}

test('row 0: TextEdit read once by the harness\'s helper after the warm-up\'s put-backs and before the first judged row, with what it cannot read', async () => {
  const {result, events, code} = await ordered();
  assert.equal(code, 0, JSON.stringify(result.problems));
  assert.deepEqual(validateCellResult(result), []);
  assert.deepEqual(result.meta.probeReadings, {undoCount: UNDO_COUNT, engineState: ENGINE_STATE.cua, points: [{point: 'row 0', scene: 'textedit', ...DRY}]});
  const at = events.indexOf('readings textedit');
  assert.ok(at > events.indexOf('field-empty electron') && events.lastIndexOf('warmup.typeText') < at, 'after the last warm-up put-back');
  assert.equal(events.filter(e => e === 'readings textedit').length, 1);
  assert.ok(events.slice(0, at).every(e => !/^case|^frontmost/.test(e)) && events.slice(at + 1).includes('cell'), 'before the first row\'s cells');
});

test('the readings are the same on both lanes, each naming its own engine\'s unexposed state', async () => {
  const cua = await ordered({engine: 'cua'}), vendor = await ordered({engine: 'vendor'});
  assert.deepEqual(vendor.result.meta.probeReadings.points, cua.result.meta.probeReadings.points);
  assert.equal(vendor.result.meta.probeReadings.engineState, ENGINE_STATE.vendor);
  assert.match(ENGINE_STATE.cua, /^not exposed: no cua-engine --probe mode .* reports its observers or its typing latch/);
});

test('off a hosted runner nothing is read: the point is recorded skipped; with no TextEdit scene there is no reading', async () => {
  const {result, events} = await ordered({env: {}});
  assert.ok(!events.includes('readings textedit'));
  assert.deepEqual(result.meta.probeReadings.points, [{point: 'row 0', scene: 'textedit', read: false, skipped: OFF_HOSTED_READINGS}]);
  const chrome = await ordered({plan: {...planOf('method', {scene: 'chrome'}), background: []}});
  assert.equal(chrome.result.meta.probeReadings, undefined);
});

test('a reading that threw is recorded by its exit code alone; a helper that refused, by its code', async () => {
  const threw = {matrix: (base, a) => { if (a[0] === 'readings') throw Object.assign(new Error('panel-ax readings 300 secret-ish'), {status: 2}); return base(a); }};
  const {result, code} = await ordered({ops: threw});
  assert.equal(code, 0, 'a reading never stops the run');
  assert.deepEqual(result.meta.probeReadings.points[0], {point: 'row 0', scene: 'textedit', read: false, why: 'command-failed', exitCode: 2});
  assert.ok(!JSON.stringify(result).includes('secret-ish'));
  assert.deepEqual(publicReading({read: false, why: 'untrusted', reason: 'the helper is not trusted'}), {read: false, why: 'untrusted'});
  assert.deepEqual(publicReading({read: true, elements: 9, capped: true, valueMs: 1.5, valueLength: 3, undo: {item: 'undo', action: 'Typing!', enabled: 'yes'}}),
    {read: true, elements: 9, capped: true, valueMs: 1.5, valueLength: 3, undo: {item: 'undo', action: null, enabled: null}});
});

test('the speed-extra cell reads at row 0 and again just before its first TextEdit row', async () => {
  const {result, events, code} = await ordered({plan: planOf('speed-extra'), cellName: 'speed-extra'});
  assert.equal(code, 0, JSON.stringify(result.problems));
  assert.deepEqual(result.meta.probeReadings.points.map(p => p.point), ['row 0', 'speed-extra textedit']);
  const second = events.lastIndexOf('readings textedit');
  assert.ok(events.indexOf('readings textedit') < second && events.slice(second + 1).includes('cell'), 'the TextEdit rows after it');
});

test('the report lists each lane\'s readings per run and job, the full run\'s, a filtered rerun\'s carried by combine, and the speed-extra cell\'s; nothing when none', () => {
  const reading = (point, extra = {}) => ({point, scene: 'textedit', ...DRY, ...extra});
  const result = (engine, run, points, meta = {}) => ({cell: 'matrix', complete: true, lanes: [{engine, build: 'b', version: 'v'}], rows: [],
    meta: {run, planId: 'full', laneOrder: {first: 'vendor', position: engine === 'vendor' ? 1 : 2}, ...(points ? {probeReadings: {undoCount: UNDO_COUNT, engineState: ENGINE_STATE[engine], points}} : {}), ...meta}});
  const rerun = (engine, run) => ({path: `/r/${engine}`, result: {...result(engine, run, [reading('row 0', {elements: 900})]), meta: {...result(engine, run, [reading('row 0', {elements: 900})]).meta, planId: 'filtered',
    filter: ['method textedit/frontmost/click.element'], runner: {run: {id: 77, attempt: 1}}}, rows: [{section: 'method', id: 'textedit/frontmost/click.element', engine, sample: run, ok: true}]}});
  const full = ['vendor', 'cua'].map(e => ({path: `/f/${e}`, result: {...result(e, 2, [reading('row 0')]), rows: [{section: 'method', id: 'textedit/frontmost/click.element', engine: e, sample: 2, ok: true}]}}));
  const combined = combineReruns(full, [rerun('vendor', 2), rerun('cua', 2)]);
  assert.deepEqual(combined.problems.filter(p => /reading/.test(p)), []);
  const speedExtra = [{result: {...result('cua', 2, [reading('row 0'), reading('speed-extra textedit', {valueMs: 9.5, undo: {item: 'undo', action: 'Typing', enabled: true}})]), cell: 'speed-extra'}}];
  const p = probeReadingsOf(combined.results, speedExtra);
  assert.deepEqual(p.rows.map(r => [r.engine, r.run, r.source, r.job?.runId ?? null, r.lane, r.point, r.elements]), [
    ['vendor', 2, 'full', null, 'first', 'row 0', 1210], ['cua', 2, 'full', null, 'second', 'row 0', 1210],
    ['vendor', 2, 'rerun', 77, 'first', 'row 0', 900], ['cua', 2, 'rerun', 77, 'second', 'row 0', 900],
    ['cua', 2, 'speed-extra', null, 'second', 'row 0', 1210], ['cua', 2, 'speed-extra', null, 'second', 'speed-extra textedit', 1210]]);
  const text = renderProbeReadings(p).join('\n');
  assert.match(text, /^## Probe readings \(ruling 1292\)/);
  assert.match(text, /\| cua \| 2 \| filtered rerun \(job 77, attempt 1\) \| second \| row 0 \| 900 \| 3\.25 ms \(2048 units\) \| Can't Undo, disabled \|/);
  assert.match(text, /\| cua \| 2 \| speed-extra \| second \| speed-extra textedit \| 1210 \| 9\.5 ms \(2048 units\) \| Undo Typing, enabled \|/);
  assert.match(text, /- Undo count: not readable/);
  assert.deepEqual(renderProbeReadings(probeReadingsOf([], [])), []);
});

// Whole-build review, Minor: a proof run's runs are filtered runs, not full ones; their row-0 readings are labelled
// so, with the job and attempt that read them.
test('a proof run\'s own readings are labelled proof readings and keep their job and attempt', () => {
  const proof = engine => ({result: {cell: 'matrix', complete: true, lanes: [{engine, build: 'b', version: 'v'}], rows: [],
    meta: {run: 1, planId: 'filtered', filter: ['method textedit/frontmost/click.element'], runner: {run: {id: 88, attempt: 2}}, laneOrder: {first: 'cua', position: engine === 'cua' ? 1 : 2},
      probeReadings: {undoCount: UNDO_COUNT, engineState: ENGINE_STATE[engine], points: [{point: 'row 0', scene: 'textedit', ...DRY}]}}}});
  const p = probeReadingsOf([proof('vendor'), proof('cua')]);
  assert.deepEqual(p.rows.map(r => [r.engine, r.source, r.job]), [['vendor', 'proof', {runId: 88, attempt: 2}], ['cua', 'proof', {runId: 88, attempt: 2}]]);
  const text = renderProbeReadings(p).join('\n');
  assert.match(text, /\| cua \| 1 \| proof run \(job 88, attempt 2\) \| first \| row 0 \| 1210 \|/);
  assert.doesNotMatch(text, /full run/);
});
