// Every lane call's wall time under its label (#612, ruling 1284; scripts/native-matrix/steps.mjs guardLane): recorded
// and never judged, so a stop's call can be set beside the other samples of the same call on both lanes. The speed-extra
// cell's restoring cases (TextEdit's setValue.document) record no row, and their calls' times are kept all the same. A
// call that answered timeoutReached, or took near the engine's deadline, is listed apart (meta.slowCalls).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planOf} from '../../scripts/native-matrix/run.mjs';
import {runWith} from './run-doubles.mjs';

const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted'};

test('the speed-extra cell keeps every call\'s time by case and phase, its restore\'s too, though the restore records no row', async () => {
  const {result} = await runWith({plan: planOf('speed-extra'), cellName: 'speed-extra', env: HOSTED});
  const times = result.meta.callTimes;
  const restore = 'method textedit/frontmost/setValue.document';
  assert.ok(!result.rows.some(r => r.id === restore), 'the restore records no row');
  for (const phase of ['prepare', 'act', 'check']) {
    assert.equal(times[`${restore} ${phase}`]?.length, 2, `${phase}: one a sample`);
    assert.ok(times[`${restore} ${phase}`].every(Number.isSafeInteger));
  }
  assert.equal(times['method textedit/frontmost/paste.replace act']?.length, 2);
  assert.ok(Object.keys(times).some(k => /^bind:textedit$/.test(k)), 'a harness step under its key');
  assert.equal(result.meta.slowCalls, undefined, 'none near the deadline');
});

test('a call that answered timeoutReached is listed apart, with its label and sample', async () => {
  const slow = code => (code.includes('__app.paste(') ? {threw: false, actMs: 5, _meta: {'cua/errorName': 'timeoutReached'}} : null);
  const {result} = await runWith({plan: planOf('speed-extra'), cellName: 'speed-extra', env: HOSTED, cell: slow});
  const listed = (result.meta.slowCalls ?? []).filter(s => s.label === 'method textedit/frontmost/paste.replace act');
  assert.ok(listed.length > 0, JSON.stringify(result.meta.slowCalls));
  assert.deepEqual(Object.keys(listed[0]).sort(), ['errorName', 'label', 'ms', 'sample']);
  assert.equal(listed[0].errorName, 'timeoutReached');
});
