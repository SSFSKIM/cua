import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {LAUNCH_ROW, renderWitnessControl, SHEET_ROW, witnessControlOf} from '../../scripts/native-matrix/witness-control.mjs';

const UNSEEN = "the witness does not show the probe's key reaching the Electron fixture before the engine received the opening (the positive control was not seen on the Electron fixture's pid)";
// A lane's record of one run. `launch`: the launch row ran through the fixture's teardown (true), was pushed before it
// (`'early'`: the user window's activation failed first, no act), or is absent (false). `sheet`: its samples were
// taken (true), recorded unrun (`'unrun'`), or are absent (false).
const run = (engine, n, {seen = true, launch = true, sheet = true, invalid = null, controls = true} = {}) => ({result: {
  lanes: [{engine}], meta: {run: n, ...(controls ? {witness: {controls: [{scene: 'textedit', pid: 1, seen: true}, {scene: 'electron', pid: 2, seen}]}} : {})},
  rows: [...(launch === true ? [{id: LAUNCH_ROW, ok: true, sceneDown: true, outcome: {launched: true}}] : launch === 'early' ? [{id: LAUNCH_ROW, ok: false, frontKey: {before: {front: null, key: null}}}] : []),
    ...(sheet === true ? [1, 2].map(sample => ({id: SHEET_ROW, sample, ok: !invalid, outcome: {}, ...(invalid ? {invalid} : {})}))
      : sheet === 'unrun' ? [1, 2].map(sample => ({id: SHEET_ROW, sample, ok: false, invalid: 'not run: the run stopped: x', unrun: {reason: 'x'}})) : [])]}});
const both = (n, o) => [run('cua', n, o), run('vendor', n, o)];

test('held: every run with the launch row and the sheet saw the Electron control on both lanes', () => {
  const w = witnessControlOf([...both(1), ...both(2), ...both(3)]);
  assert.equal(w.verdict, 'held');
  assert.deepEqual(w.runs.map(r => `${r.run}${r.engine}`), ['1vendor', '1cua', '2vendor', '2cua', '3vendor', '3cua']);
  assert.match(renderWitnessControl(w).join('\n'), /\*\*held\*\*/);
});

test('not held: an unseen Electron control on one exercised lane, or a sheet sample invalid for it', () => {
  assert.equal(witnessControlOf([...both(1), run('cua', 2, {seen: false}), run('vendor', 2)]).verdict, 'not held');
  const w = witnessControlOf([run('cua', 1, {invalid: UNSEEN}), run('vendor', 1)]);
  assert.equal(w.verdict, 'not held');
  assert.equal(w.runs.find(r => r.engine === 'cua').unseenInvalid, 2);
  // No controls recorded is not a proof.
  assert.equal(witnessControlOf([run('cua', 1, {controls: false}), run('vendor', 1)]).verdict, 'not held');
  assert.match(renderWitnessControl(w).join('\n'), /\*\*not held\*\*/);
});

test('an invalidity of another cause is not the control unseen', () => {
  const w = witnessControlOf(both(1, {invalid: 'the sheet did not open'}));
  assert.equal(w.verdict, 'held');
  assert.equal(w.runs[0].unseenInvalid, 0);
});

test('not exercised: no run held both the launch row and the sheet', () => {
  assert.equal(witnessControlOf(both(1, {launch: false})).verdict, 'not exercised');
  assert.equal(witnessControlOf([...both(1, {sheet: false}), ...both(2, {launch: false, seen: false})]).verdict, 'not exercised');
  assert.match(renderWitnessControl(witnessControlOf(both(1, {launch: false}))).join('\n'), /\*\*not exercised\*\*/);
});

test('a run without the launch row does not decide it, and other engines are skipped', () => {
  const w = witnessControlOf([...both(1), ...both(2, {launch: false, seen: false}), {result: {lanes: [{engine: 'linux'}], meta: {}, rows: []}}]);
  assert.equal(w.verdict, 'held');
  assert.equal(w.runs.length, 4);
  assert.deepEqual(renderWitnessControl(witnessControlOf([])), []);
});

// The review of 5129cf3e8, Important 1: held needs one run with both lanes exercised, by execution evidence, not row ids.
test('partial evidence is never held: a lane with the sheet alone, a launch row pushed before the teardown, sheet samples never taken, a missing lane', () => {
  const sheetOnly = witnessControlOf([run('cua', 1), run('vendor', 1, {launch: false})]);
  assert.equal(sheetOnly.verdict, 'not exercised');
  assert.deepEqual(sheetOnly.runs.find(r => r.engine === 'vendor').why, `no ${LAUNCH_ROW} row`);
  const early = witnessControlOf([run('cua', 1), run('vendor', 1, {launch: 'early'})]);
  assert.equal(early.verdict, 'not exercised');
  assert.equal(early.runs.find(r => r.engine === 'vendor').why, `${LAUNCH_ROW} stopped before the Electron fixture's teardown`);
  const unrun = witnessControlOf([run('cua', 1), run('vendor', 1, {sheet: 'unrun', seen: false})]);
  assert.equal(unrun.verdict, 'not exercised', 'an unexercised lane\'s unseen control does not fail (a)');
  assert.equal(unrun.runs.find(r => r.engine === 'vendor').why, `no ${SHEET_ROW} sample was taken`);
  const missing = witnessControlOf([run('cua', 1)]);
  assert.equal(missing.verdict, 'not exercised');
  assert.deepEqual(missing.runs.map(r => [r.engine, r.why]), [['vendor', 'no record of this lane'], ['cua', null]]);
  // Each lane not exercised named with why, in its own column.
  assert.match(renderWitnessControl(early).join('\n'), /^\| vendor \| 1 \| no \| no \| 2 \| yes \| 0 \| electron\/background\/launch@finder stopped before the Electron fixture's teardown \|$/m);
  // Both lanes exercised in one run, the other run partial: held.
  assert.equal(witnessControlOf([...both(1), run('cua', 2), run('vendor', 2, {launch: 'early', seen: false})]).verdict, 'held');
  // An exercised lane that fails is not held whatever the other lane did.
  assert.equal(witnessControlOf([run('cua', 1, {seen: false}), run('vendor', 1, {launch: false})]).verdict, 'not held');
});

test('sitting C full 46165236186: the launch rows reached the fixture\'s teardown, the control was unseen and every run had sheet samples invalid for it, so (a) was not held', () => {
  const dir = new URL('../../docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3/sitting/combined/', import.meta.url);
  const full = ['vendor', 'cua'].flatMap(e => [1, 2, 3].map(n => ({result: JSON.parse(readFileSync(new URL(`${e}/run-${n}/result.json`, dir)))})));
  const w = witnessControlOf(full);
  assert.equal(w.verdict, 'not held');
  assert.ok(w.runs.every(r => r.exercised && r.launchTornDown && r.sheetTaken > 0 && r.controlSeen === false && r.unseenInvalid > 0 && r.fails), JSON.stringify(w.runs));
});

// The launch row's own evidence that it ran through the fixture's teardown (./run.mjs launchRowOf): `sceneDown`, set once
// the scene's down answered down, never on a row pushed before it.
test('the launch row records that the scene went down before the launch; a row pushed before that does not', async () => {
  const {planOf} = await import('../../scripts/native-matrix/run.mjs');
  const {runWith} = await import('./run-doubles.mjs');
  const plan = planOf('launch', {scene: 'electron'});
  const launched = (await runWith({plan, env: {RUNNER_ENVIRONMENT: 'github-hosted'}})).result.rows.filter(r => r.id === LAUNCH_ROW);
  assert.ok(launched.length && launched.every(r => r.sceneDown === true), JSON.stringify(launched));
  const refused = {matrix: (base, a) => (a[0] === 'step' && a[1] === 'down' ? {answer: {down: false, reason: 'held'}, at: [1, 2]} : base(a))};
  const early = (await runWith({plan, env: {RUNNER_ENVIRONMENT: 'github-hosted'}, ops: refused})).result.rows.filter(r => r.id === LAUNCH_ROW);
  assert.ok(early.length && early.every(r => r.sceneDown === undefined && /could not be brought down/.test(r.invalid)), JSON.stringify(early));
});
