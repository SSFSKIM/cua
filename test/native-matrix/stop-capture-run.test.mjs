// A stopped lane's capture through a run on its doubles (ruling 1282 (2), the review's Critical and Important 1-3, 5;
// scripts/native-matrix/stop-capture-run.mjs, run.mjs): captured once, at the first point the run knows the lane stopped
// (the lane's timeout, a connect's stop, a launch row's throw; the run's end the fallback), before anything of it is torn
// down; only when the run's hosted attestation verified this job's VM; the device call within one budget; the late
// answer watched while the device is read and placed against the capture; only the device's parsed fields written,
// every string through the gate again, no text file at all.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LaneTimeout} from '../../scripts/native-matrix/lane.mjs';
import {PASTED} from '../../scripts/native-matrix/plan.mjs';
import {planOf} from '../../scripts/native-matrix/run.mjs';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CAPTURE_BUDGET_MS, CAPTURE_FILE, DEVICE_MARGIN_MS, NOT_ADMITTED, snapshotStop, writeStopCapture} from '../../scripts/native-matrix/stop-capture-run.mjs';
import {names, runWith} from './run-doubles.mjs';

const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted', GITHUB_RUN_ID: '7', GITHUB_RUN_ATTEMPT: '1'};
const RECORD = {kind: 'github-hosted', image: {name: 'macos26', version: '1'}, run: {id: '7', attempt: '1'}, vm: {id: 'vm-1', platformUuid: 'P', bootedAt: 'B'},
  install: {home: '/H', release: '26.0-dry'}, engine: {bundle: '/A/cua Engine.app', build: 'b', engineVersion: '0.2.0'}};
const attesting = {preflight: (base, a) => ({...base(a), runner: RECORD})};
const PLAN = planOf('speed-extra');
// The lane gives up on the call whose code includes `marker` (run 46183449035's: the speed-extra restore's act): a
// LaneTimeout whose call never answered unless the test answers it.
const stall = (marker = '__app.setValue(') => {
  const call = {sentAt: '2026-11-28T21:15:04.000Z', limitMs: 197_000, answered: false, answeredAt: null, durationMs: null, answer: null, settled: new Promise(() => {})};
  let thrown = false;
  const lane = code => {
    if (thrown || !code.includes(marker)) return;
    thrown = true;
    throw new LaneTimeout('tools/call', call);
  };
  return {lane, call};
};
// Whether the first step starting `first` came before the first starting `then`, both present.
const before = (steps, first, then) => { const a = steps.findIndex(s => s.startsWith(first)), b = steps.findIndex(s => s.startsWith(then)); return a >= 0 && b >= 0 && a < b; };
const answer = (call, at = new Date()) => Object.assign(call, {answered: true, answeredAt: at.toISOString(), durationMs: 5_000,
  answer: {transport: 'ok', isError: false, errorName: 'timeoutReached', engineMs: null}});

test('a lane timeout is captured where the lane gave up, before the watcher\'s stop and the put-back, within one budget; once only', async () => {
  const {lane} = stall();
  const asked = [];
  const ops = {...attesting, liveAsync: (base, a, options) => { asked.push({a, options}); return base(a); }};
  const {result, steps, files} = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane, ops});
  assert.equal(result.complete, false);
  const order = names(steps), at = name => order.indexOf(name);
  assert.ok(at('live stop-capture') > 0, order.join('\n'));
  assert.equal(order.filter(n => n === 'live stop-capture').length, 1, 'once: the run end\'s fallback finds it taken');
  const after = order.slice(at('live stop-capture') + 1);
  assert.deepEqual(['live watch', 'matrix launched', 'live recover'].map(n => after.includes(n)), [true, true, true]);
  const meta = result.meta.stopCapture;
  assert.deepEqual([meta.captured, meta.where, meta.file], [true, 'lane timeout', CAPTURE_FILE]);
  assert.deepEqual(meta.inFlight, {label: 'method textedit/frontmost/setValue.document act', sample: 1, sentAt: '2026-11-28T21:15:04.000Z', limitMs: 197_000,
    answered: false, answeredAt: null, durationMs: null, answer: null});
  // One budget: the ssh killed at what it leaves, the device's own bound that less its margin; the run named.
  const [{a, options}] = asked;
  assert.ok(options.timeoutMs <= CAPTURE_BUDGET_MS && options.timeoutMs > CAPTURE_BUDGET_MS - 1_000);
  assert.equal(Number(a[a.indexOf('--bound-ms') + 1]), options.timeoutMs - DEVICE_MARGIN_MS);
  assert.equal(a[a.indexOf('--runner-run') + 1], '7:1');
  assert.equal(a[a.indexOf('--engine-exec') + 1], '/A/cua Engine.app/Contents/MacOS/cua-engine');
  assert.deepEqual(Object.keys(files).filter(f => f.startsWith('stop-capture')), [CAPTURE_FILE], 'no text file');
});

test('admitted only on the run\'s verified attestation: hosted by its environment alone, or off a runner, nothing is asked', async () => {
  const unattested = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane: stall().lane});
  assert.equal(unattested.result.meta.hosted, true);
  assert.deepEqual(unattested.result.meta.stopCapture, {captured: false, where: 'lane timeout', skipped: NOT_ADMITTED});
  assert.ok(!names(unattested.steps).includes('live stop-capture'), 'the device is never asked');
  const off = await runWith({plan: PLAN, cellName: 'speed-extra', env: {}, lane: stall().lane});
  assert.equal(off.result.meta.stopCapture.skipped, NOT_ADMITTED);
  assert.ok(!names(off.steps).includes('live stop-capture'));
  const complete = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, ops: attesting});
  assert.equal(complete.result.complete, true);
  assert.equal(complete.result.meta.stopCapture, undefined);
});

test('the late answer is watched while the device is read: one that came during the capture is so, its engine\'s error its outcome', async () => {
  const {lane, call} = stall();
  const ops = {...attesting, liveAsync: async (base, a) => { const out = base(a); answer(call); return out; }};
  const {result} = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane, ops});
  const t = result.meta.stopCapture.inFlight;
  assert.deepEqual([t.answered, t.when, t.approximate, t.answer], [true, 'during', undefined, {transport: 'ok', isError: false, errorName: 'timeoutReached', engineMs: null}]);
});

test('an answer after the capture, before the lane is closed, is recorded with its time approximate', async () => {
  const {lane, call} = stall();
  const ops = {...attesting, live: (base, a) => { if (a[0] === 'watch' && a[1] === 'stop') answer(call, new Date(Date.now() + 1_000)); return base(a); }};
  const {result} = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane, ops});
  const t = result.meta.stopCapture.inFlight;
  assert.deepEqual([t.answered, t.when, t.approximate], [true, 'after', true]);
});

test('a lane that stops while it connects is captured before its client is closed; a launch row that throws, before its quit', async () => {
  // The lane's first cell (its first tools/call) is the one it gives up on.
  const first = stall('');
  const connect = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane: first.lane, ops: attesting});
  assert.equal(connect.result.meta.stopCapture.where, 'lane connect', JSON.stringify(connect.result.meta.stopCapture));
  assert.equal(connect.result.meta.stopCapture.inFlight.label, 'lane first cell');

  let thrown = false;
  const launch = code => { if (!thrown && code.includes('get_app_state({app:') && code.includes('disableDiff: true')) { thrown = true; throw new Error('the launch call failed'); } };
  const plan = {id: 'test', frontmost: [], speed: false, finding: false, background: [], launch: [{scene: 'textedit', user: 'finder'}]};
  const {result, steps} = await runWith({plan, env: HOSTED, lane: launch, ops: attesting});
  assert.equal(result.meta.stopCapture.where, 'launch row', JSON.stringify(result.meta.stopCapture));
  assert.ok(before(steps, 'live ["stop-capture"', 'matrix ["launched","quit"'), steps.join('\n'));
});

// The review's last round, item 1: the controller projects the device's answer through the fixed schema, whatever the
// device sent: an unexpected key at the top or nested is dropped, a path is never a key, a refused string is dropped.
test('only the schema\'s fields are written: an unexpected key, top or nested, dropped; a path key dropped; refusals counted', async () => {
  const device = {hosted: true, at: '2026-11-28T21:16:20.000Z', boundMs: 80_000, spentMs: 9_000, raw: PASTED, steps: [{name: 'sample engine 200', ms: 3_200, timedOut: false, exit: 0, groupGone: true, text: PASTED}],
    processes: [{role: 'engine', pid: 200, name: PASTED, state: 'U'}],
    stacks: [{role: 'engine', pid: 200, name: 'cua-engine', tool: 'sample', state: 'U', threads: [{samples: 10, main: true, frames: [{symbol: '/Users/owner/x', binary: 'cua-engine', offset: 4}]}]}],
    log: {timedOut: false, exit: 0, truncated: false, processes: {TextEdit: {count: 1, first: 'a', last: 'b', levels: {Error: 1}}}, subsystems: {'/Volumes/Owner/x': 1},
      engine: {lifecycle: 1, '/Volumes/Owner/fmt %s': 2}, engineFormats: {'request: mail someone@example.com': 1}, unparsed: 0},
    reports: [], apps: {front: 'com.apple.TextEdit', running: {textedit: true}}, unparsed: {}};
  const {lane} = stall();
  const ops = {...attesting, liveAsync: async (base, a) => (a[0] === 'stop-capture' ? device : base(a))};
  const {result, files} = await runWith({plan: PLAN, cellName: 'speed-extra', env: HOSTED, lane, ops});
  const written = JSON.parse(files[CAPTURE_FILE]);
  assert.ok(!('raw' in written) && !('text' in written.steps[0]) && !('engineFormats' in written.log));
  assert.equal(written.stacks[0].threads[0].frames[0].symbol, null);
  assert.equal(written.processes[0].name, null);
  assert.deepEqual([written.log.engine, written.log.subsystems], [{lifecycle: 1}, {}]);
  assert.deepEqual([written.log.processes.TextEdit.first, written.log.processes.TextEdit.last], [null, null], 'a time of another format is dropped');
  assert.equal(written.refusedHere['gate: refused'], 3);
  const all = `${files[CAPTURE_FILE]}${JSON.stringify(result.meta.stopCapture)}`;
  for (const leaked of ['/Users/owner', PASTED, 'someone@example.com', '/Volumes']) assert.ok(!all.includes(leaked), leaked);
  assert.deepEqual(result.meta.stopCapture.stderr.serve, 'none: the lane\'s client kept no stderr');
});

// The review's last round, item 2: the capture is held in memory and written only when the run asks, after the
// put-back (./run.mjs writeStopCapture); a write that fails is said, never thrown.
test('the capture is held in memory until it is written, after the put-back; a failed write is said', async () => {
  const out = fs.mkdtempSync(join(tmpdir(), 'stop-capture-hold-'));
  try {
    const ctx = {meta: {hosted: true, runner: RECORD}, captureSpec: {lane: {engineExec: '/A/x'}, since: 0}, run: '/r', out, laneTimeout: null,
      ops: {liveAsync: async () => ({hosted: true, at: '2026-11-28T21:16:20.000Z', boundMs: 1, spentMs: 1, steps: [], processes: [], stacks: [], log: {}, reports: [], apps: {}, unparsed: {}})}};
    await snapshotStop(ctx, 'lane timeout');
    assert.deepEqual(fs.readdirSync(out), [], 'nothing written by the capture itself');
    writeStopCapture(ctx);
    assert.deepEqual(fs.readdirSync(out), [CAPTURE_FILE]);
    const blocked = {...ctx, out: join(out, CAPTURE_FILE, 'x'), meta: {...ctx.meta, stopCapture: {}}};
    writeStopCapture(blocked);
    assert.equal(blocked.meta.stopCapture.writeError, 'ENOTDIR');
  } finally { fs.rmSync(out, {recursive: true, force: true}); }
});

// The review's last round, item 3: a lane error leaving the input sections is captured before the owner's input source
// is restored.
test('a lane error in the input sections is captured before the input source is restored', async () => {
  let thrown = false;
  const lane = code => { if (!thrown && code.includes('cua-matrix-cell: intervention.act')) { thrown = true; throw new Error('the cell failed'); } };
  const {result, steps} = await runWith({plan: planOf('intervention-fires'), cellName: 'intervention-fires', env: HOSTED, lane, ops: attesting});
  assert.equal(result.meta.stopCapture?.where, 'input sections', JSON.stringify(result.meta.stopCapture));
  assert.ok(before(steps, 'live ["stop-capture"', 'matrix ["source","restore"'), steps.join('\n'));
});

test('a lane error in the windowless app\'s section is captured before that app is quit', async () => {
  let n = 0;
  const lane = code => { if (code.includes('const windowTi') && ++n === 1) throw new Error('the cell failed'); };
  const {result, steps} = await runWith({plan: planOf('background', {scene: 'windowless'}), env: HOSTED, lane, ops: attesting});
  assert.equal(result.meta.stopCapture?.where, 'windowless', JSON.stringify(result.meta.stopCapture));
  assert.ok(before(steps, 'live ["stop-capture"', 'matrix ["launched","quit"'), steps.join('\n'));
});
