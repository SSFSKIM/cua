#!/usr/bin/env node
// #721 and #724: ci-gate <sha> --gates held-input. The only approved app is a disposable foreground
// receiver. Use the owned supervisor, sandboxed kernel and trusted worker, public facade,
// Sky wrapper, service and native pipe. No substitute for the engine's intervention guard.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CUA_BOOTSTRAP_BANNER, ENGINE_SERVICE, SKY_SERVICE} from '../../src/runtime/launch.mjs';
import {SEATBELT_EXEC} from '../../src/sandbox/seatbelt.mjs';
import {startHost, texts} from '../../test/repl-host/supervisor-harness.mjs';
import {imageSize} from '../accept/chrome-cells.mjs';
import {isComputerUseApproval} from '../accept/lib.mjs';
import {guardReading, guardCause, overlaps} from '../hosted-sittings/alert-guard.mjs';
import {defaultGuardIo} from '../hosted-sittings/guard-device.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {engineFor, sleep, stage, stopEngine, waitFor} from './focus-space-stage.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/held-input-fixture.swift', import.meta.url));
const BUNDLE = 'dev.cua.held-input-fixture';
const TASK = {session_id: 'held-input', turn_id: 'receiver'};
const HOLD_MS = 300, SHIFT = 1 << 17;

function launchReceiver(scratch, home, log) {
  const app = join(scratch, 'HeldInput.app'), contents = join(app, 'Contents');
  fs.mkdirSync(join(contents, 'MacOS'), {recursive: true});
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(contents, 'MacOS/HeldInput'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
  fs.writeFileSync(join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE}</string>
<key>CFBundleName</key><string>HeldInput</string>
<key>CFBundleDisplayName</key><string>HeldInput</string>
<key>CFBundleExecutable</key><string>HeldInput</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
</dict></plist>
`);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'inherit'});
  execFileSync('/usr/bin/open', ['-n', '--env', `HOME=${home}`, '--env', 'RUNNER_ENVIRONMENT=github-hosted',
    '-a', app, '--args', log], {stdio: 'inherit', timeout: 15_000});
}

// Use the test driver's MCP framing and teardown only. Supply the real sandbox launcher
// and service paths instead of the driver's double and generated service modules.
function receiverHost(after, {home, scratch, report}, bundle) {
  const screenshots = fs.mkdtempSync(join(scratch, 'screenshots-'));
  return startHost({after}, {
    node: process.execPath, sandbox: null,
    env: {
      HOME: home, CUA_REPL_SANDBOX_EXEC: SEATBELT_EXEC,
      CUA_SANDBOX_DENY_READ: JSON.stringify({deny: [home], reexpose: [], metadataOnly: [], tiers: []}),
      CUA_REPL_JS_BANNER: CUA_BOOTSTRAP_BANNER, CUA_REPL_ENABLED_SURFACES: 'computer',
      CUA_REPL_UNTRUSTED_ENV_ALLOWLIST: 'CUA_REPL_ENABLED_SURFACES',
      CUA_REPL_TRUSTED_SERVICES: JSON.stringify({sky: SKY_SERVICE}), CUA_REPL_TRUSTED_RPC_ENABLED: '1',
      CUA_REPL_TRUSTED_CODE_PATHS: fileURLToPath(new URL('../../src/', import.meta.url)),
      CUA_SKY_SERVICE: ENGINE_SERVICE, CUA_ENGINE_APP: bundle, CUA_ENGINE_SCREENSHOTS: screenshots, CUA_DESKTOP_MODE: 'shared',
    },
    capabilities: {elicitation: {form: {}}},
    onServerRequest: msg => {
      const accepted = isComputerUseApproval(msg, {app: BUNDLE, display: 'HeldInput'});
      report.approvals.push({method: msg.params?._meta?.tool_name, accepted});
      return {result: accepted ? {action: 'accept', content: {}} : {action: 'decline'}};
    },
  });
}

function readLog(path) {
  if (!fs.existsSync(path)) return [];
  // The receiver can be in the middle of a write. Only parse complete lines.
  return fs.readFileSync(path, 'utf8').split('\n').slice(0, -1).map(line => JSON.parse(line));
}

function checkFront(row, pid, pad) {
  assert.equal(row.front, pid, 'receiver not frontmost');
  assert(row.active && row.key, 'receiver lost activation or key window');
  if (pad) assert.equal(row.pad, pad, 'wrong first responder');
  else assert(row.focused, 'receiver lost first responder');
}

// Neither an AX action nor a dispatch that misses the view can stand in for delivery.
function judge(report) {
  const {events, ready} = report;
  const named = name => events.filter(e => e.event === name);
  assert.deepEqual(named('resigned'), [], 'unexpected foreground or key-window change');
  assert.deepEqual(named('axPress'), [], 'AXPress substituted for pointer input');
  const received = named('received');
  const dispatched = named('dispatch').filter(e => e.kind !== 'flagsChanged');
  const beforeKeys = named('checkpoint')[1];
  assert.deepEqual(named('dispatch').filter(e => e.kind === 'flagsChanged' && e.ms < beforeKeys.ms), [],
    'modifier clicks must carry flags on the pointer pair, not post modifier changes');
  const pairs = [
    ['mouse', 'ElementPad', 0, SHIFT],
    ['mouse', 'PointPad', 1, SHIFT],
    ['mouse', 'PointPad', 0, 0],
    ['key', 'ElementPad', 0, SHIFT], // ANSI A
    ['key', 'ElementPad', 1, 0],     // ANSI S
  ];
  const expected = pairs.flatMap(([kind, pad, code, flags]) =>
    ['Down', 'Up'].map(phase => [kind + phase, pad, code, flags]));
  assert.deepEqual(received.map(e => [e.kind, e.pad, e.button ?? e.code, e.flags]), expected);
  assert.deepEqual(dispatched.map(e => [e.kind, e.button ?? e.code, e.flags]), expected.map(([kind, , code, flags]) => [kind, code, flags]));
  assert(received.every(e => e.active));
  for (let i = 0; i < 6; i += 2) {
    const down = received[i], up = received[i + 1];
    assert.equal(down.window, ready.window);
    assert.deepEqual([up.window, up.x, up.y, up.number], [down.window, down.x, down.y, down.number]);
  }
  const swapped = events.findIndex(e => e.event === 'swapped');
  assert(swapped > events.indexOf(received.at(-1)), 'replacement did not follow the ordinary controls');
  assert.deepEqual(events.slice(swapped + 1).filter(e => e.event !== 'checkpoint'), [], 'input after stale-point replacement');
  report.elapsedMs = {mouse: received[3].ms - received[2].ms, key: received[7].ms - received[6].ms};
  for (const [kind, ms] of Object.entries(report.elapsedMs)) {
    assert(ms >= HOLD_MS - 10 && ms <= HOLD_MS + 150, `${kind}: receiver measured ${ms} ms for ${HOLD_MS} ms`);
  }
}

async function exercise(host, peer, engine, report, log) {
  const {ready} = report;
  const checkpoint = async pad => {
    const n = readLog(log).filter(e => e.event === 'checkpoint').length;
    process.kill(ready.pid, 'SIGUSR2');
    const row = await waitFor(() => readLog(log).filter(e => e.event === 'checkpoint')[n], 'no foreground checkpoint');
    checkFront(row, ready.pid, pad);
    return row;
  };
  const guard = defaultGuardIo();
  report.placement = [];
  function checkPlacement(name) {
    const {windows} = guard.screen();
    const bounds = guardReading(windows, [{scene: 'held', pid: ready.pid, number: ready.window}]);
    const cause = guardCause(bounds, {front: guard.frontmost()?.bundleId});
    assert(!cause, cause?.detail);
    const at = windows.findIndex(w => w.number === ready.window && w.ownerPid === ready.pid);
    assert(at >= 0 && windows[at].bounds, 'the receiver is not visible');
    const frame = windows[at].bounds;
    // No titles or other app identities. Distinguish a covered fixture from a mismatched target.
    const above = windows.slice(0, at).filter(w => overlaps(w.bounds, frame))
      .map(w => ({layer: w.layer, bounds: w.bounds, own: w.ownerPid === ready.pid,
        dock: w.ownerBundleId === 'com.apple.dock', windowServer: w.ownerName === 'Window Server'}));
    report.placement.push({name, frame, above});
  }
  const refused = [];
  async function cell(name, code, refusal = null, driver = host, task = TASK) {
    checkPlacement(name);
    const extra = {'x-codex-turn-metadata': {...task, thread_id: task.session_id, call_id: name}};
    const result = await driver.js(code, {extra});
    const meta = result._meta ?? {}, text = texts(result);
    const row = {name, ok: result.isError === false, errorName: meta['cua/errorName'] ?? null,
      beforeInput: meta['cua/beforeInput'], interval: meta['cua/actionInterval'], route: meta['cua/inputRoute'], stalePoint: meta['cua/stalePoint'], engine: meta['cua/nativeEngine'],
      ...(result.isError ? {message: text[0]} : {})};
    report.calls.push(row);
    console.log('held-input:', JSON.stringify(row));
    // A proven pre-post refusal fails the gate, but is not grounds to lose the other independent
    // receiver observations. Never retry a refused gesture or proceed past an uncertain effect.
    if (['shift-element', 'held-point', 'held-key'].includes(name) && result.isError && row.beforeInput === true
        && row.interval?.startedAt === null && row.interval?.endedAt === null
        && ['screenChangedSinceScreenshot', 'heldInputUnavailable'].includes(row.errorName)) {
      assert.equal(row.engine?.build, report.engine.build);
      refused.push(name);
      return;
    }
    assert.equal(result.isError, refusal !== null, `${name}: expected ${refusal ?? 'success'}, got ${row.ok ? 'success' : text[0]}`);
    assert.equal(row.errorName, refusal, name);
    assert.equal(row.engine?.build, report.engine.build, 'wrong or missing native engine');
    if (refusal === 'appChangedByPeer' || refusal === 'inputBusy') {
      assert.equal(row.beforeInput, true, name);
      assert.deepEqual(row.interval, {startedAt: null, endedAt: null}, name);
    }
    return text.at(-1);
  }
  await cell('bind', `const app = await cua.getApp(${JSON.stringify(BUNDLE)}, {emit: false});`);
  // Prime AppKit's first responder path with an ordinary press, separately from the measured pair.
  // The first unprimed key reached application dispatch for 295 ms but its view for only 275 ms.
  await cell('ordinary-warmup', "await app.pressKey('s');");
  await waitFor(() => readLog(log).some(e => e.event === 'received' && e.kind === 'keyUp' && e.code === 1), 'warmup did not reach the receiver');
  const start = await checkpoint();
  async function observe(name) {
    const answer = await cell(name, `{
      const {state, screenshot} = await app.getAXStateAndScreenshot({disableDiffing: true, emit: false});
      const size = (${imageSize.toString()})(screenshot);
      nodeRepl.write(JSON.stringify({state, size}));
    }`);
    const {state, size} = JSON.parse(answer);
    const index = /^\t*(\d+) button\b.*\bElementPad\b/m.exec(state);
    assert(index && /\bPointPad\b/.test(state) && size, `fixture pads or screenshot missing: ${state}`);
    const point = [Math.floor(ready.x * size.width / ready.width), Math.floor(ready.y * size.height / ready.height)];
    const observation = {size, index: Number(index[1]), point};
    report.observations.push(observation);
    return observation;
  }
  const {index} = await observe('element');
  await cell('shift-element', `await app.modifiedClick(${index}, {key: 'shift'});`);
  const {point} = await observe('pixel');
  await cell('held-point', `await app.modifiedClick(${JSON.stringify(point)}, {key: 'shift', mouseButton: 'right', durationMs: ${HOLD_MS}});`);
  if (!refused.includes('held-point')) await cell('ordinary-click', `await app.click(${JSON.stringify(point)});`);
  await checkpoint();
  await cell('held-key', `await app.holdKey('shift+a', {durationMs: ${HOLD_MS}});`);
  if (!refused.includes('held-key')) await cell('ordinary-key', "await app.pressKey('s');");
  const stale = await observe('before-swap');
  assert.deepEqual(stale.point, point);
  process.kill(ready.pid, 'SIGUSR1');
  await waitFor(() => readLog(log).some(e => e.event === 'swapped'), 'pad was not replaced');
  await cell('stale-point', `await app.modifiedClick(${JSON.stringify(stale.point)}, {key: 'shift'});`, 'screenChangedSinceScreenshot');
  const ended = await host.call('turn_ended', {hook_event_name: 'Stop', ...TASK});
  assert.equal(ended.isError, false, texts(ended).join(' '));
  // Include delayed posts from a wrongly accepted refusal; require a live receiver at the end.
  await sleep(500);
  await checkpoint();
  report.events = readLog(log).filter(e => e.ms >= start.ms);
  assert.deepEqual(refused, [], `Receiver refused ${refused.join(', ')}; see the per-call reasons`);
  judge(report);

  // Keep #721's event window and verdict intact, including the stale-point quiet period.
  const status = engine.newClient();
  try {
    await handoff({host, peer, status, report, log, cell, checkpoint});
    await stopDuringHold({host, peer, status, report, log, cell, checkpoint, checkPlacement});
  } finally {
    status.close();
  }
}

// #724: no gesture is held anywhere in this phase. A plain D transfers the
// first responder on key-up. A stale peer would now type into a different pad.
async function handoff({host, peer, status, report, log, cell, checkpoint}) {
  const left = 'ElementPad', right = 'ReplacementPad';
  const start = readLog(log).length;
  const events = () => readLog(log).slice(start);
  const proof = report.handoff = {connections: []};
  const owner = (id, driver) => {
    const task = {session_id: `handoff-${id}`, turn_id: 'receiver'};
    const run = (name, code, refusal) => cell(`${id}-${name}`, code, refusal, driver, task);
    return {
      run,
      bind: () => run('bind', `const target = await cua.getApp(${JSON.stringify(BUNDLE)}, {emit: false});`),
      async observe(name) {
        const {tree} = JSON.parse(await run(name,
          'nodeRepl.write(JSON.stringify({tree: await target.getAXState({disableDiffing: true, emit: false})}));'));
        const index = /^\t*(\d+) button\b.*\bReplacementPad\b/m.exec(tree);
        assert(index && /\bElementPad\b/.test(tree), 'handoff pads missing');
        return Number(index[1]);
      },
      async end() {
        const result = await driver.call('turn_ended', {hook_event_name: 'Stop', ...task});
        assert.equal(result.isError, false, texts(result).join(' '));
      },
    };
  };
  const a = owner('A', host), b = owner('B', peer);
  // status excludes the reader. Count real peers, not merely two JS bindings
  // reporting the same build. Task end must drop the correct connection.
  async function connections(count) {
    const {holders} = await waitFor(async () => {
      const state = await status.status();
      assert.equal(state.pid, report.engine.pid, 'engine changed during the proof');
      return state.connections === count && state.holders.length === count && state;
    }, `expected ${count} host connections`, 5000);
    const pids = holders.map(h => h.pid);
    assert(pids.every(pid => Number.isSafeInteger(pid) && pid > 0));
    assert.equal(new Set(pids).size, count);
    proof.connections.push(pids);
    return pids;
  }
  let pad = left;
  async function key(actor, name, letter, code, nextPad = pad) {
    const from = events().length;
    await actor.run(name, `await target.pressKey('${letter}');`);
    await waitFor(() => events().slice(from).some(e => e.event === 'received' && e.kind === 'keyUp' && e.code === code),
      `${name} did not reach the receiver`);
    await checkpoint(nextPad);
    pad = nextPad;
  }
  async function stale(actor, name, code) {
    const from = events().length;
    await actor.run(name, code, 'appChangedByPeer');
    await checkpoint(pad);
    assert.deepEqual(events().slice(from).filter(e => e.event !== 'checkpoint'), [], `${name}: effects on refusal`);
  }

  try {
    await checkpoint(left);
    await b.bind();
    const [bPid] = await connections(1);
    const oldIndex = await b.observe('original');
    await key(b, 'ordinary', 'k', 40);
    await a.bind();
    const both = await connections(2);
    assert(both.includes(bPid));
    await key(a, 'move-focus', 'd', 2, right);
    await stale(b, 'stale-key', "await target.pressKey('x');");
    await key(a, 'continue', 'f', 3); // a refusal cannot displace the current owner
    await b.run('inventory', 'await cua.listApps({emit: false});');
    await stale(b, 'stale-click', `await target.click(${oldIndex});`);
    await b.observe('refresh');
    await key(b, 'move-back', 'd', 2, left);
    await stale(a, 'reverse-stale', "await target.pressKey('z');");

    // The receiver, not an estimated sleep, opens the race. The winner
    // cannot return from its ordinary AXPress until the loser has answered.
    await a.observe('before-race');
    const index = await b.observe('before-race');
    const from = events().length;
    const duringPress = async () => {
      // The usual 250 ms poll would spend a quarter of the AX timeout.
      const until = performance.now() + 5000;
      while (!events().slice(from).some(e => e.event === 'axPress' && e.pad === right)) {
        assert(performance.now() < until, 'no ordinary AXPress');
        await sleep(5);
      }
      try {
        await a.run('busy', "await target.pressKey('q');", 'inputBusy');
      } finally {
        process.kill(report.ready.pid, 'SIGHUP');
      }
    };
    const race = await Promise.allSettled([b.run('ordinary-click', `await target.click(${index});`), duringPress()]);
    for (const result of race) if (result.status === 'rejected') throw result.reason;
    await checkpoint(pad);
    assert(events().some(e => e.event === 'pressEnded' && e.peerAnswered), 'conflict did not answer inside AXPress');
    await stale(a, 'after-race', "await target.pressKey('w');");
    await a.observe('recover');
    await key(a, 'retake', 'd', 2, right);
    await b.end();
    assert.deepEqual(await connections(1), both.filter(pid => pid !== bPid));
    await checkpoint(right);
    await key(a, 'after-peer-end', 's', 1);
    await a.end();
    await connections(0);
    await checkpoint(right);
  } finally {
    proof.events = events();
  }

  // Judge the entire stream, including late dispatches after refusals,
  // application-level misses, both task cleanups and any foreground loss.
  const expected = [[40, left], [2, left], [3, right], [2, right], [2, left], [1, right]]
    .flatMap(([code, pad]) => ['keyDown', 'keyUp'].map(kind => [kind, code, pad]));
  const named = name => proof.events.filter(e => e.event === name);
  assert.deepEqual(named('resigned'), []);
  assert.deepEqual(named('axPress').map(e => e.pad), [right]);
  assert.deepEqual(named('pressEnded').map(e => e.peerAnswered), [true]);
  const dispatch = named('dispatch'), received = named('received');
  assert([...dispatch, ...received].every(e => e.active && e.flags === 0));
  assert.deepEqual(dispatch.filter(e => e.kind !== 'flagsChanged').map(e => [e.kind, e.code]),
    expected.map(([kind, code]) => [kind, code]));
  assert.deepEqual(received.map(e => [e.kind, e.code, e.pad]), expected);
  console.log('held-input: handoff', JSON.stringify({connections: proof.connections, received: expected}));
}

// Cancel only after AppKit has delivered down to the view. The receiver's clock measures
// the physical interval; the driver's clock measures observation of the supervisor's fence.
// No comparison of epochs, nor inference that an acknowledgement means AppKit processed up.
async function stopDuringHold({host, peer, status, report, log, cell, checkpoint, checkPlacement}) {
  const pad = 'ReplacementPad', durationMs = 5000;
  const task = {session_id: 'stop-A', turn_id: 'receiver'}, other = {...task, session_id: 'stop-B'};
  const run = (name, code) => cell(`stop-${name}`, code, null, host, task);
  const byPeer = (name, code) => cell(`peer-${name}`, code, null, peer, other);
  const bind = `const receiver = await cua.getApp(${JSON.stringify(BUNDLE)}, {emit: false});`;
  const start = readLog(log).length;
  const events = () => readLog(log).slice(start);
  const proof = report.stop = {durationMs, notices: []};
  try {
    await checkpoint(pad);
    await byPeer('bind', bind);
    await run('bind', bind);
    assert.equal((await status.status()).connections, 2);
    checkPlacement('stop-down');
    const extra = {'x-codex-turn-metadata': {...task, thread_id: task.session_id, call_id: 'stop-down'}};
    const reply = host.js(`let progress = 40;
      try { await receiver.holdKey('shift+a', {durationMs: ${durationMs}}); } catch { progress++; }
      try { await receiver.pressKey('x'); } catch { progress++; }
      nodeRepl.write(progress);`, {extra, timeoutMs: 15000});
    const requestId = host.lastRequestId;
    const until = performance.now() + 10000;
    let down;
    while (!(down = events().find(e => e.event === 'received' && e.kind === 'keyDown'))) {
      if (host.frames.some(m => m.id === requestId) || performance.now() >= until) {
        const result = await reply;
        assert.fail(`no held down: ${texts(result).join(' ')}`);
      }
      await sleep(5);
    }
    const began = performance.now();
    host.send({jsonrpc: '2.0', method: 'notifications/cancelled', params: {requestId}});
    const fence = m => m.method === 'notifications/cua/nativeFence' && m.params.requestId === requestId;
    let confirmed = false;
    do {
      for (const {params: {state, jsSettled}} of host.frames.filter(fence).slice(proof.notices.length)) {
        proof.notices.push({state, jsSettled, observedAfterMs: performance.now() - began});
        confirmed ||= state === 'confirmed' && jsSettled;
      }
      if (confirmed || host.frames.some(m => m.id === requestId) || performance.now() >= until) break;
      await sleep(5);
    } while (true);
    const result = await reply;
    assert.equal(result.isError, false, texts(result).join(' '));
    assert.equal(texts(result).at(-1), '42', 'the hold and the attempted next key must both stop; JS continues');
    assert.equal(proof.notices[0]?.state, 'pending');
    assert(confirmed && proof.notices.every(n => n.state !== 'unconfirmed'), 'no clean stop receipt');
    const up = await waitFor(() => events().find(e => e.event === 'received' && e.kind === 'keyUp'), 'no key release', 2000);
    proof.receiverMs = up.ms - down.ms;
    assert(proof.receiverMs >= 0 && proof.receiverMs < durationMs / 2, 'release waited for the hold timer');
    await checkpoint(pad);
    const held = events().filter(e => e.event === 'dispatch');
    assert.deepEqual(held.map(e => [e.kind, e.flags]), [['flagsChanged', SHIFT], ['keyDown', SHIFT], ['keyUp', SHIFT], ['flagsChanged', 0]]);
    // A new call cannot spend the old observation. A different controller can act after
    // observing, and A can recover using the same JS bindings after its own fresh read.
    checkPlacement('stop-stale');
    const stale = await host.js("await receiver.pressKey('z');", {extra: {
      'x-codex-turn-metadata': {...task, thread_id: task.session_id, call_id: 'stop-stale'},
    }});
    assert.equal(stale.isError, true);
    assert.match(texts(stale).join(' '), /fresh app state|observe.*again/i);
    const observe = 'await receiver.getAXState({disableDiffing: true, emit: false});';
    await byPeer('fresh', observe);
    await byPeer('key', "await receiver.pressKey('k');");
    await run('fresh', observe);
    assert.equal(await run('key', "await receiver.pressKey('s'); nodeRepl.write(progress);"), '42');
    for (const [driver, owner] of [[host, task], [peer, other]]) {
      const ended = await driver.call('turn_ended', {hook_event_name: 'Stop', ...owner});
      assert.equal(ended.isError, false, texts(ended).join(' '));
    }
    await waitFor(async () => (await status.status()).connections === 0, 'stop left a connection', 5000);
    await sleep(500);
    await checkpoint(pad);
  } finally {
    proof.events = events();
  }
  assert(!proof.events.some(e => e.event === 'resigned' || e.event === 'axPress'));
  const expected = [[0, SHIFT], [40, 0], [1, 0]].flatMap(([code, flags]) => ['keyDown', 'keyUp'].map(kind => [kind, code, flags]));
  for (const event of ['dispatch', 'received']) {
    const input = proof.events.filter(e => e.event === event && e.kind !== 'flagsChanged');
    assert(input.every(e => e.active && (event === 'dispatch' || e.pad === pad)));
    assert.deepEqual(input.map(e => [e.kind, e.code, e.flags]), expected);
  }
  console.log('held-input: stop', JSON.stringify({durationMs, receiverMs: proof.receiverMs, notices: proof.notices}));
}

const render = report => `# Held input (#721), app handoff and stop (#724): ${report.result}\n\n`
  + `Engine: ${JSON.stringify(report.engine)}\n\nReceiver intervals (ms for ${HOLD_MS} ms): ${JSON.stringify(report.elapsedMs ?? null)}\n`
  + (report.problem ? `\n${report.problem}\n` : '');

async function main() {
  assertGithubHosted(process.env, process.platform, 'the held-input receiver');
  const run = stage({name: 'held-input', issue: 721, out: 'held-input-out'});
  const {home, scratch, report, finish} = run;
  assert.equal(dirname(home), fs.realpathSync(process.env.RUNNER_TEMP));
  assert(/^cua-hi\.[A-Za-z0-9]{6}$/.test(basename(home)), 'expected a disposable held-input home');
  Object.assign(report, {approvals: [], calls: [], observations: [], requestedMs: HOLD_MS});
  const log = join(scratch, 'receiver.jsonl');
  const cleanups = [];
  let host, peer, engine, code = 2;
  try {
    engine = engineFor(home);
    const {pid, engineVersion, build, inputMonitoring, accessibility, screenRecording, canPostHid, actualPid} = await engine.client.status();
    report.engine = {pid, engineVersion, build, inputMonitoring, accessibility, screenRecording, canPostHid, actualPid};
    engine.client.close();
    assert.equal(inputMonitoring, true, 'hosted engine has no ListenEvent grant; cannot prove timed input');
    launchReceiver(scratch, home, log);
    report.ready = await waitFor(() => readLog(log).find(e => e.event === 'ready'), 'receiver did not start');
    host = await receiverHost(fn => cleanups.push(fn), run, engine.bundle);
    peer = await receiverHost(fn => cleanups.push(fn), run, engine.bundle);
    code = 1;
    await exercise(host, peer, engine, report, log);
    code = 0;
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 3000);
    report.events ??= readLog(log);
    if (host) report.hostError = host.stderr().slice(-2000);
    if (peer) report.peerError = peer.stderr().slice(-2000);
    console.error('held-input: receiver', JSON.stringify(report.stop?.events ?? report.handoff?.events ?? report.events));
  } finally {
    try { await Promise.all(cleanups.map(cleanup => cleanup())); } finally {
      if (report.ready) { try { process.kill(report.ready.pid); } catch {} }
      engine?.client.close();
      stopEngine();
    }
  }
  return finish(code, render);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
