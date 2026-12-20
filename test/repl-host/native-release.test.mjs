// A capable engine can still owe deactivation or a repair after a perfectly ordinary execute answer.
// Only the socket peer is a double; the worker's lifecycle handler remains best effort.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {structured} from '../fixtures/mcp-harness.mjs';
import {API_VERSION, EngineFailure, NO_REPLY} from '../helpers/fake-engine.mjs';
import {identity, own, rpc, setup} from './engine-harness.mjs';

const ping = () => ({serverApiVersion: API_VERSION, ...identity, nativeStop: 1});
const receipt = {released: 0, cleanupConfirmed: true};
const missing = () => { throw new EngineFailure(-32601, 'not supported', 'methodNotFound'); };

for (const [name, endTask] of Object.entries({
  refused: () => ({released: 1, cleanupConfirmed: false}),
  absent: () => ({released: 0}),
  malformed: () => ({cleanupConfirmed: true}),
  contradictory: () => ({...receipt, meta: {nativeCleanupUnconfirmed: true}}),
  unsupported: missing,
  timeout: () => NO_REPLY,
})) {
  test(`end_task fails on ${name} cleanup evidence after successful calls`, own, async t => {
    const {js, client, engine} = await setup(t, () => ({}), {handlers: {ping, endTask}});
    assert.equal((await js(rpc('click'))).result.isError, false);
    assert.equal((await js(rpc('resolve_app'))).result.isError, false);
    const answer = structured(await client.call('end_task').response);
    assert.equal(engine.received.filter(r => r.method === 'endTask').length, 1);
    assert.equal(answer.code, 'completion_failed');
  });
}

test('a replacement worker and its receipt cannot vouch for a dead worker’s answered call', own, async t => {
  const {js, client, stopWorker, engine} = await setup(t, () => ({}), {handlers: {ping, endTask: () => receipt}});
  assert.equal((await js(rpc('click'))).result.isError, false);
  await stopWorker();
  assert.equal((await js(rpc('press_key'))).result.isError, false);
  assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
  assert.equal(engine.received.filter(r => r.method === 'ping').length, 2);
});

test('a lost pipe stays unconfirmed across reconnect, only for the affected task', own, async t => {
  const closed = Promise.withResolvers();
  const {direct, engine} = await setup(t, () => ({}), {
    handlers: {ping, endTask: () => receipt},
    intercept(message, deliver) {
      deliver();
      if (message.op === 'close') closed.resolve();
    },
  });
  const end = turn => direct('turn_ended', {session_id: 's', turn_id: turn, hook_event_name: 'Stop'}, 's', turn);
  assert.equal((await direct('js', {code: rpc('click')}, 's', 'old')).isError, false);
  for (const socket of engine.sockets) socket.destroy();
  await closed.promise; // the worker learned of the loss before the next invocation
  assert.equal((await direct('js', {code: rpc('press_key')}, 's', 'old')).isError, false);
  assert.equal(engine.received.filter(r => r.method === 'ping').length, 2);
  assert.equal((await end('old')).isError, true);
  assert.equal((await end('old')).isError, true);
  assert.equal((await direct('js', {code: rpc('press_key')}, 's', 'new')).isError, false);
  assert.equal((await end('new')).isError, false);
});

// Use the production service's hook deadline (not the fixture's intentionally short hook).
const module = name => JSON.stringify(new URL('../../src/services/engine/' + name + '.mjs', import.meta.url));
const source = `
  import {createEngineClient} from ${module('client')};
  import {createService} from ${module('service')};
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.env.SOCKET, expected: ${JSON.stringify(identity)}});
  createService({nodeRepl, client});
  export async function handleRpc(method) {
    await client.execute(method, {includeScreenshot: method === 'get_app_state'});
  }
`;

test('an active menu repair can complete within the public deadline without losing the hook', own, async t => {
  let finished = false;
  const {js, client} = await setup(t, () => ({}), {source, handlers: {ping, async endTask() {
    await new Promise(resolve => setTimeout(resolve, 3100));
    finished = true;
    return receipt;
  }}});
  assert.equal((await js(rpc('click'))).result.isError, false);
  const {id} = client.call('end_task');
  assert.equal(structured(await client.response(id, {timeoutMs: 6000})).status, 'ended');
  assert.equal(finished, true);
});

for (const confirmed of [true, false]) {
  test(`permission relaunch requires its own release evidence (confirmed=${confirmed})`, own, async t => {
    let pid = 1, launches = 0;
    const {js, client, engine} = await setup(t, () => {
      if (pid === 1) throw new EngineFailure(-10014, 'grant pending', 'permissionsPending', {meta: {permission: 'screenRecording'}});
      return {};
    }, {
      source, launchServices: async () => { launches++; pid++; },
      handlers: {
        ping, status: () => ({pid}),
        endTask: () => ({released: 0, cleanupConfirmed: confirmed}),
        shutdown(_, {socket}) { setImmediate(() => socket.end()); return {}; },
      },
    });
    assert.equal((await js(rpc('get_app_state'))).result.isError, true);
    assert.equal((await js(rpc('get_app_state'))).result.isError, !confirmed);
    assert.equal(launches, Number(confirmed));
    assert.deepEqual(engine.received.slice(0, 4).map(r => r.method), ['ping', 'status', 'execute', 'endTask']);
    const result = structured(await client.call('end_task').response);
    if (confirmed) assert.equal(result.status, 'ended');
    else assert.equal(result.code, 'completion_failed');
  });
}

for (const [name, method, handlers] of [
  ['legacy', 'click', {endTask: missing}],
  ['inventory only', 'list_apps', {ping, endTask: missing}],
  ['affirmative receipt', 'resolve_app', {ping, endTask: () => receipt}],
]) {
  test(`end_task succeeds with ${name}`, own, async t => {
    const {js, client} = await setup(t, () => ({}), {handlers});
    assert.equal((await js(rpc(method))).result.isError, false);
    assert.equal(structured(await client.call('end_task').response).status, 'ended');
  });
}
