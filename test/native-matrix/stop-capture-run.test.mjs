// A stopped lane's capture through a run on its doubles (ruling 1282 (2); scripts/native-matrix/stop-capture-run.mjs,
// run.mjs): an incomplete run is captured before anything of it is torn down (the capture before the watcher's stop and
// the put-back, whose scenes-down and apps-check come after), a complete run is not, and off a GitHub-hosted runner
// nothing is captured. What is written is redacted, the counts kept; the call the lane gave up on is on the record.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LaneTimeout} from '../../scripts/native-matrix/lane.mjs';
import {PASTED} from '../../scripts/native-matrix/plan.mjs';
import {planOf} from '../../scripts/native-matrix/run.mjs';
import {OFF_HOSTED} from '../../scripts/native-matrix/stop-capture.mjs';
import {names, runWith} from './run-doubles.mjs';

const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted'};
const PLAN = planOf('speed-extra');
// The lane gives up on the speed-extra restore's act (run 46183449035's call): a LaneTimeout whose call never answered.
const stall = () => {
  let thrown = false;
  return code => {
    if (thrown || !code.includes('__app.setValue(')) return;
    thrown = true;
    const call = {sentAt: '2026-11-28T21:15:04.000Z', limitMs: 197_000, answered: false, answeredAt: null, durationMs: null, answer: null, settled: new Promise(() => {})};
    throw new LaneTimeout('tools/call', call);
  };
};

test('a stopped lane is captured first: before the watcher\'s stop and the put-back (scenes-down, apps-check), the stalled call on the record', async () => {
  const {result, steps} = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane: stall()});
  assert.equal(result.complete, false);
  const order = names(steps);
  const at = name => order.indexOf(name);
  assert.ok(at('live stop-capture') > 0, order.join('\n'));
  // After it: the watcher's stop, the launches' quit, the put-back (its scenes-down and apps-check run inside recover).
  const after = order.slice(at('live stop-capture') + 1);
  assert.deepEqual(['live watch', 'matrix launched', 'live recover'].map(n => after.includes(n)), [true, true, true]);
  assert.ok(at('live recover') > at('live stop-capture') && order.filter(n => n === 'live recover').length === 1, 'the put-back runs once, after the capture');
  assert.equal(result.meta.stopCapture.captured, true);
  assert.deepEqual(result.meta.stopCapture.inFlight, {label: 'method textedit/frontmost/setValue.document act', sample: 1, sentAt: '2026-11-28T21:15:04.000Z', limitMs: 197_000,
    answered: false, answeredAt: null, durationMs: null, answer: null});
  assert.match(result.meta.stopCapture.stderr.engine, /^none: the engine is launched by open/);
});

test('a complete run captures nothing; off a GitHub-hosted runner a stopped run captures nothing and says so', async () => {
  const complete = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED});
  assert.equal(complete.result.complete, true);
  assert.equal(complete.result.meta.stopCapture, undefined);
  assert.ok(!names(complete.steps).includes('live stop-capture'));
  const off = await runWith({plan: PLAN, cellName: 'speed-extra', env: {}, lane: stall()});
  assert.equal(off.result.complete, false);
  assert.deepEqual(off.result.meta.stopCapture, {captured: false, skipped: OFF_HOSTED});
  assert.ok(!names(off.steps).includes('live stop-capture'), 'the device is never asked');
});

test('what is written is redacted, the counts by pattern kept, the index on the run\'s meta', async () => {
  const capture = {hosted: true, at: '2026-11-28T21:16:20.000Z', boundMs: 90_000, spentMs: 9_000, steps: [{name: 'sample serve 100', ms: 3_200, timedOut: false, exit: 0}],
    processes: [{role: 'serve', pid: 100, name: 'node'}],
    samples: [{role: 'serve', pid: 100, name: 'node', tool: 'sample', text: `Path: /Users/owner/x\nThread main\n  frame pasted ${PASTED}`, timedOut: false, exit: 0}],
    log: {text: 'WindowServer window title "Owner Mail"\ncua-engine request at 10.1.2.3', timedOut: false, exit: 0, truncated: false},
    reports: [{where: 'user', name: 'TextEdit-2026-11-28.hang', text: 'hang of TextEdit, user someone@example.com', truncated: false}], apps: {front: 'com.apple.TextEdit', running: {textedit: true}}};
  const ops = {live: (base, a) => (a[0] === 'stop-capture' ? capture : base(a))};
  const {result, files} = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane: stall(), ops});
  const meta = result.meta.stopCapture;
  assert.deepEqual(meta.files, ['stop-capture-sample-serve-100.txt', 'stop-capture-log.txt', 'stop-capture-report-1-TextEdit-2026-11-28.hang.txt']);
  for (const name of meta.files) assert.ok(files[name], name);
  const all = meta.files.map(name => files[name]).join('\n');
  for (const leaked of ['/Users/owner', PASTED, 'Owner Mail', '10.1.2.3', 'someone@example.com']) assert.ok(!all.includes(leaked), leaked);
  assert.deepEqual(meta.redactions, {home: 1, 'matrix-text': 1, 'title-line': 1, ipv4: 1, email: 1});
  assert.deepEqual(meta.apps, {front: 'com.apple.TextEdit', running: {textedit: true}});
  assert.deepEqual(meta.samples, [{role: 'serve', pid: 100, name: 'node', tool: 'sample', timedOut: false, exit: 0}], 'the index keeps no text');
  assert.ok(!JSON.stringify(result.meta).includes(PASTED));
});
