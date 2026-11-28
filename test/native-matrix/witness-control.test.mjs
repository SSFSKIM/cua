import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {LAUNCH_ROW, renderWitnessControl, SHEET_ROW, witnessControlOf} from '../../scripts/native-matrix/witness-control.mjs';

const UNSEEN = "the witness does not show the probe's key reaching the Electron fixture before the engine received the opening (the positive control was not seen on the Electron fixture's pid)";
const run = (engine, n, {seen = true, launch = true, sheet = true, invalid = null, controls = true} = {}) => ({result: {
  lanes: [{engine}], meta: {run: n, ...(controls ? {witness: {controls: [{scene: 'textedit', pid: 1, seen: true}, {scene: 'electron', pid: 2, seen}]}} : {})},
  rows: [...(launch ? [{id: LAUNCH_ROW, ok: true}] : []), ...(sheet ? [1, 2].map(sample => ({id: SHEET_ROW, sample, ok: !invalid, ...(invalid ? {invalid} : {})})) : [])]}});
const both = (n, o) => [run('cua', n, o), run('vendor', n, o)];

test('held: every run with the launch row and the sheet saw the Electron control on both lanes', () => {
  const w = witnessControlOf([...both(1), ...both(2), ...both(3)]);
  assert.equal(w.verdict, 'held');
  assert.deepEqual(w.runs.map(r => `${r.run}${r.engine}`), ['1vendor', '1cua', '2vendor', '2cua', '3vendor', '3cua']);
  assert.match(renderWitnessControl(w).join('\n'), /\*\*held\*\*/);
});

test('not held: an unseen Electron control on one lane, or a sheet sample invalid for it', () => {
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

test('sitting C full 46165236186: the control was unseen and every run had sheet samples invalid for it, so (a) was not held', () => {
  const dir = new URL('../../docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3/sitting/combined/', import.meta.url);
  const full = ['vendor', 'cua'].flatMap(e => [1, 2, 3].map(n => ({result: JSON.parse(readFileSync(new URL(`${e}/run-${n}/result.json`, dir)))})));
  const w = witnessControlOf(full);
  assert.equal(w.verdict, 'not held');
  assert.ok(w.runs.every(r => r.launch && r.sheet && r.controlSeen === false && r.unseenInvalid > 0));
});
