// #721: the whole control path, from MCP through a real kernel and trusted worker to a Unix-socket engine double.
// The service uses the production engine client without involving a desktop, approvals or a real engine.
import assert from 'node:assert/strict';
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {createInterface} from 'node:readline';
import {PassThrough} from 'node:stream';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {lazyRuntime} from '../../src/mcp/lazy-runtime.mjs';
import {startKernelChild} from '../../src/repl-host/kernel-child.mjs';
import {createSupervisor, TRUSTED_WORKER} from '../../src/repl-host/supervisor.mjs';
import {sandboxState} from '../../src/runtime/sandbox.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {fakeUpstream, harness, structured, textOf} from '../fixtures/mcp-harness.mjs';
import {EngineFailure, frame, nativePipe, NO_REPLY, startFakeEngine} from '../helpers/fake-engine.mjs';
import {kernelNode} from './kernel-harness.mjs';

const {node, skip} = kernelNode();
const own = {skip, timeout: 30_000};
const identity = {engineVersion: '0.4.8', build: 'fixture'};
const clientModule = new URL('../../src/services/engine/client.mjs', import.meta.url);
const service = `
  import {createEngineClient} from ${JSON.stringify(clientModule.href)};
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.env.SOCKET,
    expected: ${JSON.stringify(identity)}});
  nodeRepl.addTurnEndedHandler({timeoutMs: 1500, run: () => client.release()});
  export async function handleRpc(method) {
    await client.execute(method, {key: 'shift', duration_ms: 300});
  }
`;
const rpc = method => `await nodeRepl.rpc('engine', ${JSON.stringify(method)})`;

function scratch(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'cua-hold-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  return root;
}

async function setup(t, execute) {
  const cwd = scratch(t);
  const path = join(cwd, 'engine.sock');
  const engine = await startFakeEngine(t, path, {identity, handlers: {execute, endTask: () => ({})}});
  const module = join(cwd, 'service.mjs');
  writeFileSync(module, service);
  const env = {
    HOME: cwd, TMPDIR: cwd, PATH: '/usr/bin:/bin', CUA_REPL_NODE_PATH: node, SOCKET: path,
    CUA_REPL_TRUSTED_RPC_ENABLED: '1', CUA_REPL_TRUSTED_SERVICES: JSON.stringify({engine: module}),
    CUA_REPL_TRUSTED_CODE_PATHS: [cwd, fileURLToPath(new URL('.', clientModule))].join(delimiter),
  };
  const input = new PassThrough();
  const output = new PassThrough();
  let worker;
  const supervisor = createSupervisor({input, output, env, cwd, log: () => {}, startKernel(launch, options) {
    const child = startKernelChild(launch, options);
    if (launch.args.includes(TRUSTED_WORKER)) worker = child;
    return child;
  }});
  t.after(() => supervisor.shutdown());
  const runtime = {
    onMessage(fn) { createInterface({input: output}).on('line', line => fn(JSON.parse(line))); },
    onExit(fn) { supervisor.closed.then(code => fn({code})); },
    send(message) { input.write(JSON.stringify(message) + '\n'); return true; },
    async terminate() { await supervisor.shutdown(); return {confirmed: true, steps: ['eof']}; },
  };
  const upstream = lazyRuntime({start: async () => runtime, records: {read: () => null}});
  const {client, server} = harness({upstream, server: {
    engine: 'cua', replHost: 'cua', sandboxState: sandboxState('disabled', cwd), completionDeadlineMs: 5000,
  }});
  await client.request('initialize', {protocolVersion: '2025-06-18', capabilities: {}}).response;
  const js = code => {
    const {id} = client.call('js', {code});
    return client.response(id, {timeoutMs: 15_000});
  };
  // Exercise the host's turn correlation directly too: the public connection is terminal after failed completion.
  let index = 0;
  const direct = (name, args, session, turn) => new Promise(resolve => {
    const id = `direct-${++index}`;
    const replies = createInterface({input: output});
    replies.on('line', line => {
      const message = JSON.parse(line);
      if (message.id !== id) return;
      replies.close();
      resolve(message.result);
    });
    runtime.send({jsonrpc: '2.0', id, method: 'tools/call', params: {name, arguments: args, _meta: {
      'x-codex-turn-metadata': {session_id: session, turn_id: turn}, 'codex/sandbox-state-meta': sandboxState('disabled', cwd),
    }}});
  });
  return {client, server, engine, js, stopWorker: () => worker.stop(), direct, eof: () => input.end()};
}

test('close during a launch reaches the host before held work, and the controller cannot forge that notice', async () => {
  const host = fakeUpstream();
  const upstream = lazyRuntime({start: async () => host, records: {read: () => null}});
  const {client, server} = harness({upstream, server: {engine: 'cua', replHost: 'cua'}});
  client.request('initialize', {protocolVersion: '2025-06-18'});
  const init = await host.nextRequest('initialize');
  client.call('js', {code: 'work'});
  client.notify('notifications/cua/controller_closed');
  const closed = server.close();
  host.reply(init, {protocolVersion: '2025-06-18'});
  const work = await host.nextCall('js');
  assert.deepEqual(host.sent.slice(1).map(m => m.method), ['notifications/initialized', 'notifications/cua/controller_closed', 'tools/call']);
  host.text(work, 'done');
  host.text(await host.nextCall('turn_ended'), '{}');
  assert.equal((await closed).completion, 'ended');
});

test('controller EOF severs an outstanding hold before quiescence and refuses a queued second gesture', own, async t => {
  const down = Promise.withResolvers();
  const gone = Promise.withResolvers();
  const {client, server, engine, js} = await setup(t, (_, {socket}) => {
    socket.once('end', gone.resolve);
    down.resolve();
    return NO_REPLY;
  });
  // Both engine calls queue before EOF. The second would reconnect when the first loses its answer.
  const result = js(`await Promise.allSettled([nodeRepl.rpc('engine', 'held_press_key'), nodeRepl.rpc('engine', 'modified_click')]); nodeRepl.write('drained')`);
  await down.promise;
  client.eof();
  const closed = await server.closed;
  assert.equal(closed.completion, 'completion_failed', JSON.stringify(closed));
  await gone.promise;
  assert.match(textOf(await result), /drained/);
  assert.deepEqual(engine.executes().map(r => r.method), ['held_press_key']);
});

test('close before dispatch does not interrupt an ordinary call or write a gesture after it', own, async t => {
  const ordinary = Promise.withResolvers();
  const {server, engine, js} = await setup(t, ({method}, {socket, request}) => {
    if (method !== 'click') return {};
    ordinary.resolve(() => socket.write(frame({jsonrpc: '2.0', id: request.id, result: {}})));
    return NO_REPLY;
  });
  const result = js(`${rpc('click')}; nodeRepl.write('ordinary done'); ${rpc('modified_click')}`);
  const answer = await ordinary.promise;
  const closed = server.close('signal');
  answer();
  const response = await result;
  assert.match(textOf(response), /ordinary done/);
  assert.equal(response.result.isError, true);
  assert.deepEqual(engine.executes().map(r => r.method), ['click']);
  assert.equal((await closed).completion, 'ended', 'there was no outstanding gesture');
});

test('a lost worker and its replacement cannot acknowledge an outstanding modified click', own, async t => {
  const down = Promise.withResolvers();
  const {client, js, stopWorker} = await setup(t, ({method}) => {
    if (method === 'modified_click') { down.resolve(); return NO_REPLY; }
    return {};
  });
  const result = js(rpc('modified_click'));
  await down.promise;
  await stopWorker();
  assert.equal((await result).result.isError, true);
  assert.equal((await js(rpc('click'))).result.isError, false);
  assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
});

test('neither a stale reply nor a malformed matching reply proves release, even after a successful reconnect', own, async t => {
  const {client, js, engine} = await setup(t, ({method}, {socket, request}) => {
    if (method !== 'held_press_key') return {};
    socket.end(Buffer.concat([
      frame({jsonrpc: '2.0', id: request.id - 1, result: {}}),
      frame({jsonrpc: '2.0', id: request.id, error: {message: 'missing code'}}),
    ]));
    return NO_REPLY;
  });
  const result = await js(`try { ${rpc('held_press_key')} } catch {} ${rpc('modified_click')}`);
  assert.equal(result.result.isError, false, textOf(result));
  assert.deepEqual(engine.executes().map(r => r.method), ['held_press_key', 'modified_click']);
  assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
});

test('end_task waits through a hold; cancellation is not close, and a valid error reply also confirms release', own, async t => {
  const down = Promise.withResolvers();
  const {client, js, server} = await setup(t, ({method}, {socket, request}) => {
    if (method === 'click') { socket.destroy(); return NO_REPLY; }
    if (method === 'modified_click') throw new EngineFailure(-32601, 'unsupported', 'methodNotFound');
    down.resolve(() => socket.write(frame({jsonrpc: '2.0', id: request.id, result: {}})));
    return NO_REPLY;
  });
  const call = client.call('js', {code: rpc('held_press_key')});
  const answer = await down.promise;
  client.notify('notifications/cancelled', {requestId: call.id});
  const end = client.call('end_task');
  assert.equal(server.state, 'ending');
  answer();
  assert.equal((await client.response(call.id, {timeoutMs: 15_000})).result.isError, false);
  assert.equal(structured(await end.response).status, 'ended');
  assert.equal((await js(rpc('modified_click'))).result.isError, true);
  assert.equal((await js(rpc('click'))).result.isError, true);
  assert.equal(structured(await client.call('end_task').response).status, 'ended');
  await server.close();
});

test('a dropped response fails just the matching session and task, including repeated completion', own, async t => {
  const {direct} = await setup(t, (_, {socket}) => { socket.destroy(); return NO_REPLY; });
  const end = (session, turn) => direct('turn_ended', {session_id: session, turn_id: turn, hook_event_name: 'Stop'}, session, turn);
  const result = await direct('js', {code: rpc('held_press_key')}, 'a', 'one');
  assert.equal(result.isError, true);
  assert.equal((await end('b', 'one')).isError, false);
  assert.equal((await end('a', 'one')).isError, true);
  assert.equal((await end('a', 'one')).isError, true);
  assert.equal((await end('a', 'two')).isError, false);
});

test('supervisor EOF itself interrupts a hold while draining admitted work', own, async t => {
  const down = Promise.withResolvers();
  const {direct, eof} = await setup(t, () => { down.resolve(); return NO_REPLY; });
  const result = direct('js', {code: `try { ${rpc('held_press_key')} } catch { nodeRepl.write('stopped') }`}, 's', 't');
  await down.promise;
  eof();
  assert.match(textOf({result: await result}), /stopped/);
});

test('an unsupervised native pipe cannot carry enhanced operations', async t => {
  const path = join(scratch(t), 'engine.sock');
  const engine = await startFakeEngine(t, path, {identity, handlers: {execute: () => ({})}});
  // A host with only the original write/on/off/end contract, even if the shared fixture has gained supervision.
  const pipe = nativePipe();
  const legacy = {async createConnection(path) {
    const {write, on, off, end} = await pipe.createConnection(path);
    return {write, on, off, end};
  }};
  const client = createEngineClient({nodeRepl: {nativePipe: legacy, withSuspendedTimeout: fn => fn()},
    appPath: '/fixture.app', socketPath: path, expected: identity});
  await assert.rejects(client.execute('held_press_key', {}), /host|supervis/i);
  await client.execute('click', {});
  assert.deepEqual(engine.executes().map(r => r.method), ['click']);
  client.close();
});
