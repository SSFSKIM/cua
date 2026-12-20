// Hosted fixture drivers, no apps or sockets. A new connection has no claim on the previous one's actions.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Wire} from '../../scripts/probe-431/wire.mjs';
import {overlayInputs} from '../../scripts/native-matrix/overlay-element-hosted.mjs';
import {roundClients} from '../../scripts/native-matrix/full-read-index-hosted.mjs';
import {clockInput} from '../../scripts/native-matrix/input-clock-hosted.mjs';

test('overlay: reset on a new connection observes before Escape; the measured action uses the re-observation', async () => {
  const actions = [];
  let connection = 1, revision = 31;
  const shared = {
    async release() { connection++; },
    async execute(method, args, options) {
      if (method === 'get_app_state') return {result: {app: {pid: 45}, lineage: 'shared-' + connection, revision: ++revision, handoff: true}};
      actions.push([args.key ?? method, options]);
      return {result: {}, engineMs: 3};
    },
  };
  const inputs = overlayInputs({shared}, '/shots', async () => {});
  await inputs.observe('shared', 45);
  await inputs.releaseClients();
  await inputs.dismiss(45);
  await inputs.releaseClients();
  const initial = await inputs.observe('shared', 45);
  await inputs.call('shared', 'press_key', {pid: 45, key: 'cmd+l'}, initial);
  const popup = await inputs.observe('shared', 45);
  const result = await inputs.call('shared', 'click', {pid: 45, element: 'row'}, popup);
  assert.equal(result.engineMs, 3);
  assert.deepEqual(actions, [
    ['Escape', {lineage: 'shared-2', observedRevision: 33}],
    ['Escape', {lineage: 'shared-2', observedRevision: 33}],
    ['cmd+l', {lineage: 'shared-3', observedRevision: 34}],
    ['click', {lineage: 'shared-3', observedRevision: 35}],
  ]);
});

test('overlay: an unavailable reset observation sends no keys', async () => {
  const calls = [];
  const shared = {execute: async method => { calls.push(method); throw new Error('lost'); }};
  await assert.rejects(overlayInputs({shared}, '/shots', async () => {}).dismiss(45), /lost/);
  assert.deepEqual(calls, ['get_app_state']);
});

test('input clock: one timed request using the already delivered proof, no read in the measured interval', async () => {
  const calls = [];
  const client = {execute: async (...args) => { calls.push(args); return {result: {ok: true}}; }};
  const args = {app: 'fixture', text: 'a'};
  await clockInput(client, 'type_text', args, {lineage: 'shared', revision: 43, handoff: true});
  assert.deepEqual(calls, [['type_text', args, {lineage: 'shared', observedRevision: 43}]]);
});

test('full-read: the historical client gets a clean engine at every connection, the fix keeps its live handoffs', async () => {
  for (const lane of ['control', 'fix']) {
    let engine = 7, connected = false;
    const connect = (actual, options) => {
      assert.equal(actual, lane);
      assert.equal(connected, false);
      connected = true;
      return {options, release: async () => { connected = false; }};
    };
    const stop = () => { assert.equal(connected, false); engine++; return {wasRunning: true}; };
    const round = await roundClients(lane, connect, stop);
    const seen = [engine];
    await round.renew();
    connected = true; // The same service has bound Calculator on its new connection.
    seen.push(engine);
    const restart = await round.restart(lane === 'fix' ? {Calculator: 23} : null);
    seen.push(engine);
    assert.deepEqual(seen, lane === 'control' ? [8, 9, 10] : [8, 8, 8]);
    assert.deepEqual(restart.options.requestMeta, lane === 'fix' ? {'cua/indexFloors': {Calculator: 23}} : {});
  }
});

test('full-read: wait for the previous socket to drain before launching a new lane', async () => {
  let calls = 0, connected = false;
  const stop = () => {
    if (++calls === 1) throw Object.assign(new Error('closing'), {code: 'engine_busy'});
    return {wasRunning: true};
  };
  await roundClients('control', () => { connected = true; }, stop);
  assert.equal(calls, 2);
  assert.equal(connected, true);
});

test('full-read: failed isolation must not run the next control on a used engine', async () => {
  let connected = false;
  await assert.rejects(roundClients('control', () => { connected = true; }, () => { throw new Error('failed'); }), /stop/i);
  assert.equal(connected, false);
});

test('#431 wire: successive trials use the actual read revision only on an ownership-capable engine', async () => {
  for (const ownership of [true, false]) {
    const socket = new EventEmitter();
    const sent = [];
    let revision = 8;
    socket.write = frame => {
      const {id, method, params} = JSON.parse(frame.subarray(4));
      const result = method === 'ping' ? (ownership ? {appOwnership: 1} : {})
        : params.method === 'get_app_state' ? {lineage: 'trial', revision: ++revision} : {};
      if (params.method === 'click') sent.push(params);
      const bytes = Buffer.from(JSON.stringify({jsonrpc: '2.0', id, result}));
      const size = Buffer.alloc(4);
      size.writeUInt32LE(bytes.length);
      socket.emit('data', Buffer.concat([size, bytes]));
    };
    const wire = new Wire(socket);
    await wire.call('ping', {clientApiVersion: 'cua-engine-1'});
    for (let i = 0; i < 2; i++) await wire.execute('get_app_state', {app: 'fixture'});
    await wire.execute('click', {app: 'fixture', x: 5, y: 7});
    assert.equal(sent.length, 1);
    assert.equal(sent[0].lineage, 'trial');
    if (ownership) assert.equal(sent[0].observedRevision, 10);
    else assert.ok(!('observedRevision' in sent[0]));
  }
});
