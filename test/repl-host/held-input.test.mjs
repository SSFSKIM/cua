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
import {createService} from '../../src/services/engine/service.mjs';
import {createSkyService} from '../../src/services/sky.mjs';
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

test('controller EOF severs an outstanding hold before quiescence and refuses later gestures', own, async t => {
  const down = Promise.withResolvers();
  const gone = Promise.withResolvers();
  const {client, server, engine, js} = await setup(t, (_, {socket}) => {
    socket.once('end', gone.resolve);
    down.resolve();
    return NO_REPLY;
  });
  // The second call tries to reconnect after the first lost its answer, but the controller is already gone.
  const result = js(`try { ${rpc('held_press_key')} } catch {} try { ${rpc('modified_click')} } catch {} nodeRepl.write('drained')`);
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

test('a caught error with unconfirmed cleanup is not a release acknowledgement', own, async t => {
  const {client, js} = await setup(t, () => {
    throw new EngineFailure(-10005, 'original process gone', 'heldInputUnavailable', {meta: {heldCleanupUnconfirmed: true}});
  });
  const result = await js(`try { ${rpc('held_press_key')} } catch (e) { nodeRepl.write(e.message) }`);
  assert.equal(result.result.isError, false);
  assert.match(textOf(result), /original process gone/);
  assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
});

const busy = {name: 'SkyComputerUseError', errorName: 'inputBusy', meta: {beforeInput: true}};

test('overlapping input never queues behind a held key or reconnects after its lost reply', async t => {
  const path = join(scratch(t), 'engine.sock');
  const engine = await startFakeEngine(t, path, {identity, handlers: {
    execute: ({method}, {socket}) => {
      if (method === 'held_press_key') { socket.destroy(); return NO_REPLY; }
      return {};
    },
  }});
  const client = createEngineClient({nodeRepl: {nativePipe: nativePipe(), withSuspendedTimeout: fn => fn()},
    appPath: '/fixture.app', socketPath: path, expected: identity});
  t.after(() => client.close());
  const execute = method => client.execute(method, {});
  const lost = assert.rejects(execute('held_press_key'), /closed/);
  await Promise.all([lost, assert.rejects(execute('press_key'), busy), assert.rejects(execute('modified_click'), busy)]);
  assert.deepEqual(engine.received.map(r => r.method), ['ping', 'execute']);
  // Only new work may reconnect. Two ordinary calls still run in order, never the competing hold.
  await Promise.all([execute('click'), execute('press_key'), assert.rejects(execute('modified_click'), busy)]);
  await execute('modified_click');
  assert.deepEqual(engine.executes().map(r => r.method), ['held_press_key', 'click', 'press_key', 'modified_click']);
});

for (const [stage, first, second] of [
  ['resolution', 'held_press_key', 'press_key'],
  ['approval', 'press_key', 'held_press_key'],
]) test(`an input waiting for ${stage} excludes a conflicting call before it can start policy`, async t => {
  const reached = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const wait = async phase => { if (phase === stage) { reached.resolve(); await resume.promise; } };
  const approvals = [];
  const meta = {};
  const path = join(scratch(t), 'engine.sock');
  const engine = await startFakeEngine(t, path, {identity, handlers: {
    async execute({method, args: {app}}) {
      if (method !== 'resolve_app') return {};
      await wait('resolution');
      return {appPath: app, displayName: app, bundleIdentifier: 'fixture.app'};
    },
  }});
  const nodeRepl = {
    nativePipe: nativePipe(), withSuspendedTimeout: fn => fn(),
    setResponseMeta(fields) { Object.assign(meta, fields); },
    async createElicitation({meta}) { approvals.push(meta.tool_name); await wait('approval'); return {action: 'accept'}; },
  };
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: path, expected: identity});
  t.after(() => client.close());
  const service = createService({nodeRepl, client});
  const send = (method, app) => service.handleRpc({type: 'execute', method, args: [{app, key: 'Return',
    ...(method === 'held_press_key' ? {duration_ms: 300} : {})}]});
  const pending = send(first, '/One.app');
  await reached.promise;
  const conflict = assert.rejects(send(second, '/Two.app'), busy);
  // An already refused call cannot be retried when the first one completes.
  resume.resolve();
  await Promise.all([pending, conflict]);
  assert.equal(meta['cua/beforeInput'], true);
  assert.deepEqual(approvals, [first]);
  assert.deepEqual(engine.executes().map(r => [r.method, r.args.app]), [['resolve_app', '/One.app'], [first, '/One.app']]);
  await send(second, '/Two.app');
  assert.deepEqual(approvals, [first, second]);
});

test('a competing reference is refused before reading it, with no stale approval or entry warning', async () => {
  const meta = {'cua/approval': {action: 'accept'}};
  const down = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const calls = [];
  let reads = 0;
  const sky = createSkyService({platform: 'darwin', cuaEngine: true, setResponseMeta: fields => Object.assign(meta, fields),
    secrets: {async read() { reads++; return 'synthetic-marker'; }},
    loadVendor: async () => ({async handleRpc({method}) {
      calls.push(method);
      if (method === 'held_press_key') { down.resolve(); await resume.promise; }
    }}),
  });
  const first = sky.handleRpc({type: 'execute', method: 'held_press_key', args: [{app: 'One', key: 'a', duration_ms: 300}]});
  await down.promise;
  try {
    const next = sky.handleRpc({type: 'execute', method: 'type_text', args: [{app: 'Two', text: '{{secret:TEST_LABEL}}'}]});
    await assert.rejects(next, error => {
      assert.equal(error.errorName, 'inputBusy');
      assert.match(error.message, /nothing was entered/i);
      assert.doesNotMatch(error.message, /synthetic-marker|TEST_LABEL|after the secret was read/);
      return true;
    });
    assert.equal(reads, 0);
    assert.equal(meta['cua/errorName'], 'inputBusy');
    assert.equal(meta['cua/approval'], null);
    assert.equal(meta['cua/beforeInput'], true);
  } finally { resume.resolve(); await first; }
  assert.deepEqual(calls, ['held_press_key']);
});

test('pending substitution cannot defer a write until after a competing gesture', async () => {
  const reading = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const calls = [];
  const sky = createSkyService({platform: 'darwin', cuaEngine: true, setResponseMeta: () => {},
    secrets: {async read() { reading.resolve(); await resume.promise; return 'synthetic-marker'; }},
    loadVendor: async () => ({async handleRpc({method}) { calls.push(method); }}),
  });
  const first = sky.handleRpc({type: 'execute', method: 'type_text', args: [{app: 'One', text: '{{secret:TEST_LABEL}}'}]});
  await reading.promise;
  const next = sky.handleRpc({type: 'execute', method: 'modified_click', args: [{app: 'Two', x: 1, y: 1, key: 'shift'}]});
  resume.resolve();
  await Promise.all([first, assert.rejects(next, busy)]);
  assert.deepEqual(calls, ['type_text']);
});
