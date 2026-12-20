// #725: the own host drains tracked RPCs. Exercise getState through that drain and the trusted
// worker, with only the browser and engine doubled. No desktop, credentials or real app launches.
import assert from 'node:assert/strict';
import {EventEmitter, once} from 'node:events';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {CUA_BOOTSTRAP_BANNER} from '../../src/runtime/launch.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {registerNativeWriter} from '../../src/services/engine/native-call.mjs';
import {createService} from '../../src/services/engine/service.mjs';
import {createSkyService} from '../../src/services/sky.mjs';
import {textOf} from '../fixtures/mcp-harness.mjs';
import {API_VERSION, frame, NO_REPLY, startFakeEngine} from '../helpers/fake-engine.mjs';
import {own, rpc, setup} from './engine-harness.mjs';
import {kernelNode} from './kernel-harness.mjs';
import {startHost, texts} from './supervisor-harness.mjs';

const identity = {engineVersion: '0.4.8', build: 'fixture'};
const rows = [{id: 'com.example.Editor', displayName: 'Editor', isRunning: true}];
const {node, skip} = kernelNode();
const moduleURL = name => JSON.stringify(new URL(name, import.meta.url).href);
const timeout = /timed out.*5\s*s.*ignore.*browser/i;

test('a stalled Mac discovery returns tabs through the real worker drain, then end_task releases both sockets', {skip, timeout: 30_000}, async t => {
  const sky = `
    import {createEngineClient} from ${moduleURL('../../src/services/engine/client.mjs')};
    import {createService} from ${moduleURL('../../src/services/engine/service.mjs')};
    import {createSkyService} from ${moduleURL('../../src/services/sky.mjs')};
    const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.cwd + '/engine.sock',
      expected: ${JSON.stringify(identity)}});
    const service = createService({nodeRepl, client});
    export const {handleRpc} = createSkyService({platform: 'darwin', cuaEngine: true, loadVendor: async () => service});
  `;
  const browser = `
    import {API_MANIFEST} from ${moduleURL('../../src/browser-service/api-manifest.mjs')};
    import {browserDouble, BROWSER} from ${moduleURL('../cua-api/browser-client-harness.mjs')};
    const answer = browserDouble({list_browsers: [BROWSER, {...BROWSER, id: 'lost'}],
      get_browser: ({id}) => { if (id === 'lost') throw new Error('browser offline'); return BROWSER; },
      list_tabs: {tabs: [{id: 't1', title: 'One'}]}, browser_user_open_tabs: {tabs: []}});
    export const handleRpc = ({method, params}) => method === 'setup' ? {apiManifest: API_MANIFEST, disabledMemberIds: []} : answer(params);
  `;
  const host = await startHost(t, {node, services: {sky, browser}, trustedPaths: [fileURLToPath(new URL('../../', import.meta.url))],
    capabilities: {elicitation: {}}, onServerRequest: () => ({result: {action: 'accept', content: {}}}),
    env: {CUA_REPL_JS_BANNER: CUA_BOOTSTRAP_BANNER, CUA_REPL_ENABLED_SURFACES: 'browser,computer',
      CUA_REPL_UNTRUSTED_ENV_ALLOWLIST: 'CUA_REPL_ENABLED_SURFACES,CUA_REPL_BROWSER_ENV'}});
  let stalled, input;
  const engine = await startFakeEngine(t, join(host.cwd, 'engine.sock'), {identity, handlers: {
    discoverApps: (_, {socket}) => {
      if (stalled) return rows;
      stalled = socket;
      return NO_REPLY;
    },
    'execute:resolve_app': () => ({appPath: '/fixture.app', bundleIdentifier: 'com.example.Editor', displayName: 'Editor', isRunning: true, pid: 123}),
    'execute:press_key': (_, {socket}) => { input = socket; return {meta: {inputRoute: 'fixture'}}; },
    endTask: () => ({}),
  }});
  const get = () => host.js('nodeRepl.write(JSON.stringify(await cua.getState({emit:false})));', {timeoutMs: 9000});
  const first = await get();
  assert.equal(first.isError, false, texts(first).at(-1));
  const state = JSON.parse(texts(first).at(-1));
  assert.deepEqual(state.apps, []);
  assert.deepEqual(state.browsers.map(({id, tabs}) => [id, tabs]), [['b1', [{id: 't1', title: 'One'}]], ['lost', []]]);
  assert.match(state.errors[0], /^Native apps:/);
  assert.match(state.errors[0], timeout);
  assert.match(state.errors[1], /Browser lost: .*browser offline/);
  assert.deepEqual(JSON.parse(texts(await get()).at(-1)), state);
  assert.equal(engine.received.filter(r => r.method === 'discoverApps').length, 1, 'another cell joins the overdue request');
  assert.deepEqual(engine.executes(), [], 'optional inventory never enters ordinary execute');
  const action = await host.js('await cua.computer.press_key({app:"Editor",key:"a"});');
  assert.equal(action.isError, false, texts(action).at(-1));
  assert.equal(action._meta['cua/inputRoute'], 'fixture');
  assert.notEqual(input, stalled, 'the engine reads only one request at a time per socket');
  assert.equal(host.serverRequests.filter(r => r.method === 'elicitation/create').length, 1);
  const closed = Promise.all([once(stalled, 'close'), once(input, 'close')]);
  assert.deepEqual(texts(await host.call('turn_ended', {hook_event_name: 'Stop', session_id: 's', turn_id: 't'})), ['{}']);
  await closed;
  assert.deepEqual(JSON.parse(texts(await get()).at(-1)).apps, rows);
  assert.equal(engine.received.filter(r => r.method === 'endTask').length, 1);
});

// A synchronous wire double lets the clock stall just one id while other calls complete.
const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(t) {
  const requests = [];
  const reply = ({id, pipe}, result, error) => pipe.emit('data', frame({jsonrpc: '2.0', id, ...(error ? {error} : {result})}));
  const createConnection = async () => {
    const pipe = new EventEmitter();
    pipe.write = bytes => {
      const request = {...JSON.parse(bytes.subarray(4)), pipe};
      if (request.method === 'ping') {
        pipe.inventoryOnly = request.params.inventoryOnly === true;
        reply(request, {serverApiVersion: API_VERSION, ...identity});
      } else {
        requests.push(request);
        if (request.params.method === 'resolve_app') reply(request, {appPath: '/fixture.app', displayName: 'Editor', bundleIdentifier: 'com.example.Editor', isRunning: true, pid: 123});
        if (request.params.method === 'held_press_key') reply(request, {});
      }
    };
    pipe.end = () => { pipe.closed = true; pipe.emit('close'); };
    return registerNativeWriter(pipe, {write: bytes => pipe.write(bytes), onStop() {}});
  };
  const meta = [];
  const nodeRepl = {nativePipe: {createConnection}, setResponseMeta: value => meta.push(value),
    withSuspendedTimeout: async run => run(), createElicitation: async () => ({action: 'accept'})};
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', expected: identity});
  t.after(() => client.close());
  const service = createService({nodeRepl, client});
  const list = (discovery = true) => service.handleRpc({type: 'execute', method: 'list_apps', args: discovery ? [{forBrowserState: true}] : []});
  const sky = createSkyService({platform: 'darwin', cuaEngine: true, loadVendor: async () => service, setResponseMeta: nodeRepl.setResponseMeta});
  return {list, client, requests, reply, meta, sky};
}

const discoveryRequest = () => ({type: 'execute', method: 'list_apps', args: [{forBrowserState: true}]});
const heldRequest = () => ({type: 'execute', method: 'held_press_key', args: [{app: 'Editor', key: 'a', duration_ms: 300}]});

for (const phase of ['live', 'replayed']) test(`${phase} discovery does not reserve held input at any JS layer`, async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const {sky, requests} = fixture(t);
  const first = assert.rejects(sky.handleRpc(discoveryRequest()), timeout);
  await flush();
  assert.equal(requests[0].method, 'discoverApps');
  if (phase === 'live') await sky.handleRpc(heldRequest());
  t.mock.timers.tick(5000);
  await first;
  if (phase === 'replayed') await Promise.all([assert.rejects(sky.handleRpc(discoveryRequest()), timeout), sky.handleRpc(heldRequest())]);
  assert.deepEqual(requests.map(r => r.params.method ?? r.method), ['discoverApps', 'resolve_app', 'held_press_key']);
});

test('discovery cannot turn into input or ordinary listing while the wrapper awaits the service', async t => {
  const {sky, requests, reply} = fixture(t);
  const request = discoveryRequest();
  const discovery = sky.handleRpc(request);
  request.args[0].forBrowserState = false;
  Object.assign(request, heldRequest());
  await flush();
  assert.deepEqual(requests.map(r => r.method), ['discoverApps']);
  reply(requests[0], rows);
  assert.deepEqual(await discovery, rows);
});

test('a discovery marker cannot exempt another method or a noncanonical list from admission', async t => {
  const {sky, requests} = fixture(t);
  const held = sky.handleRpc(heldRequest());
  const refuse = (method, ...args) => assert.rejects(sky.handleRpc({type: 'execute', method, args}), {errorName: 'inputBusy'});
  await Promise.all([held, refuse('list_apps'), refuse('list_apps', {forBrowserState: true, app: 'Editor'}),
    refuse('list_apps', {forBrowserState: true}, {}), refuse('press_key', {forBrowserState: true})]);
  assert.deepEqual(requests.map(r => r.params.method), ['resolve_app', 'held_press_key']);
});

test('an older engine cannot safely discover apps; only explicit listing uses the ordinary route', async t => {
  const {list, requests, reply} = fixture(t);
  const discovered = list();
  await flush();
  assert.equal(requests[0].method, 'discoverApps');
  assert.equal(requests[0].pipe.inventoryOnly, true);
  assert.deepEqual(Object.keys(requests[0].params), ['deadlineUnixMilliseconds']);
  reply(requests[0], null, {code: -32601, message: 'Method not found', errorName: 'methodNotFound'});
  await assert.rejects(discovered, /ignore.*browser.*cua\.listApps\(\)/i);
  assert.equal(requests.length, 1, 'no fallback that could take global input admission');
  const explicit = list(false);
  await flush();
  assert.equal(requests[1].method, 'execute');
  assert.equal(requests[1].params.method, 'list_apps');
  assert.equal(requests[1].pipe.inventoryOnly, false);
  reply(requests[1], rows);
  assert.deepEqual(await explicit, rows);
});

test('only one deadline per client and lookup; late answers cannot replace metadata or supply a new call', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const a = fixture(t), b = fixture(t);
  const failures = [];
  const observe = () => a.list().catch(error => failures.push(error.message));
  const first = observe();
  await flush();
  t.mock.timers.tick(4999);
  const second = observe();
  const other = b.list();
  await flush();
  assert.equal(a.requests.length, 1);
  assert.equal(b.requests.length, 1);
  b.reply(b.requests[0], rows);
  assert.deepEqual(await other, rows);
  assert.deepEqual(failures, []);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(failures.length, 2);
  await Promise.all([first, second]);
  assert.match(failures[0], timeout);
  await assert.rejects(a.list(), timeout);
  assert.equal(a.requests.length, 1);
  const explicit = a.list(false);
  await flush();
  assert.equal(a.requests.length, 2, 'the abandoned discovery does not occupy the client queue');
  assert.notEqual(a.requests[0].pipe, a.requests[1].pipe, 'no overlapping execute frames on a socket');
  t.mock.timers.tick(6000);
  a.reply(a.requests[1], rows);
  assert.deepEqual(await explicit, rows, 'explicit listApps still waits for its own answer');
  const writes = a.meta.length;
  a.reply(a.requests[0], [{...rows[0], displayName: 'stale'}]);
  await flush();
  assert.equal(a.meta.length, writes, 'no late engineMs or identity');
  assert.equal(a.requests[0].pipe.closed, true);
  assert.ok(!a.requests[1].pipe.closed);
  const fresh = a.list();
  await flush();
  a.reply(a.requests[2], rows);
  assert.deepEqual(await fresh, rows);
  const failed = a.list();
  await flush();
  a.reply(a.requests[3], null, {code: -32603, message: 'inventory unavailable', errorName: 'unknownError'});
  await assert.rejects(failed, /inventory unavailable/);
  const retry = a.list();
  await flush();
  a.reply(a.requests[4], rows);
  assert.deepEqual(await retry, rows);
});

test('expiry behind an action neither interrupts it, jumps its queue nor dispatches stale discovery later', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const {client, list, requests, reply} = fixture(t);
  const action = client.execute('click', {app: 'Fixture', x: 1, y: 2});
  const expired = assert.rejects(list(), timeout);
  await flush();
  t.mock.timers.tick(5000);
  await expired;
  const joins = [];
  list().catch(error => joins.push(error.message));
  const next = client.status();
  await flush();
  assert.equal(joins.length, 1, 'an overdue queued lookup does not start a new five-second wait');
  assert.equal(requests.length, 1);
  reply(requests[0], {ok: true});
  assert.deepEqual((await action).result, {ok: true});
  await flush();
  assert.deepEqual(requests.map(r => r.method), ['execute', 'status']);
  reply(requests[1], {pid: 123});
  assert.deepEqual(await next, {pid: 123});
});

test('an engine that never answers costs at most one inventory socket through the transport backstop', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const {list, requests, reply} = fixture(t);
  const expired = assert.rejects(list(), timeout);
  await flush();
  t.mock.timers.tick(5000);
  await expired;
  for (let i = 0; i < 10; i++) {
    t.mock.timers.tick(10_000);
    await assert.rejects(list(), timeout);
  }
  assert.equal(requests.length, 1);
  t.mock.timers.tick(20_000);
  await flush();
  assert.equal(requests[0].pipe.closed, true);
  const fresh = list();
  await flush();
  reply(requests[1], rows);
  assert.deepEqual(await fresh, rows);
});

test('ordinary callers suspend their own budget while joining a cold launch that outlasted discovery', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const launch = Promise.withResolvers();
  let launches = 0, suspended = 0;
  const nodeRepl = {
    nativePipe: {createConnection: async () => { throw new Error('unexpected open'); }},
    launchServices: {openApplication: () => { launches++; return launch.promise; }},
    withSuspendedTimeout: async run => {
      suspended++;
      try { return await run(); } finally { suspended--; }
    },
  };
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', expected: identity, firstConnectMs: 0});
  const expired = assert.rejects(client.execute('list_apps', {}, {discovery: true}), timeout);
  await flush();
  assert.equal(suspended, 0);
  const explicit = assert.rejects(client.execute('list_apps', {}, {suspend: false}), /startup failed/);
  await flush();
  assert.equal(suspended, 1, 'the explicit request begins suspending before discovery expires');
  t.mock.timers.tick(5000);
  await expired;
  const another = assert.rejects(client.connect(), /startup failed/);
  await flush();
  assert.equal(launches, 1);
  assert.equal(suspended, 2, 'the launch is shared, not the budget');
  launch.reject(new Error('startup failed'));
  await Promise.all([explicit, another]);
  assert.equal(suspended, 0);
});

for (const cancel of [false, true]) test(`native input joins a cold launch after discovery ${cancel ? 'was cancelled and ' : ''}expired in another cell`, own, async t => {
  const source = `
    import {createEngineClient} from ${moduleURL('../../src/services/engine/client.mjs')};
    const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.env.SOCKET,
      expected: ${JSON.stringify(identity)}, firstConnectMs: 0});
    export async function handleRpc(method) {
      await client.execute(method, {}, {discovery: method === 'list_apps', suspend: false});
    }
  `;
  const launched = Promise.withResolvers(), launch = Promise.withResolvers();
  let launches = 0;
  const {client, engine, js} = await setup(t, () => ({}), {
    source, handlers: {ping: () => ({serverApiVersion: API_VERSION, ...identity, nativeStop: 1})},
    launchServices: () => { launches++; launched.resolve(); return launch.promise; },
    intercept(message, deliver) {
      deliver();
      // Only the new cell's connect suspends. Let that caller join before answering the launch.
      if (message.type === 'suspend_timeout') launch.resolve();
    },
  });
  const {id} = client.call('js', {code: rpc('list_apps')});
  await launched.promise;
  if (cancel) client.notify('notifications/cancelled', {requestId: id});
  assert.match(textOf(await client.response(id, {timeoutMs: 10_000})), timeout);
  const input = await js(rpc('press_key'));
  assert.equal(input.result.isError, false, textOf(input));
  assert.equal(launches, 1);
  assert.deepEqual(engine.received.map(r => r.params.method ?? r.method), ['ping', 'press_key']);
  assert.ok(engine.executes()[0].nativeCall);
});

test('cold startup is part of the same deadline and a late launch cannot publish a released connection', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const launch = Promise.withResolvers();
  let opens = 0, launches = 0, suspensions = 0;
  const nodeRepl = {
    nativePipe: {createConnection: async () => { opens++; throw new Error('offline'); }},
    launchServices: {openApplication: () => { launches++; return launch.promise; }},
    withSuspendedTimeout: async run => { suspensions++; return run(); },
  };
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', expected: identity, firstConnectMs: 0});
  const discover = () => client.execute('list_apps', {}, {discovery: true});
  const expired = assert.rejects(discover(), timeout);
  await flush();
  assert.equal(launches, 1);
  assert.equal(suspensions, 0);
  t.mock.timers.tick(5000);
  await expired;
  await assert.rejects(discover(), timeout);
  await client.release();
  launch.resolve();
  await flush();
  assert.equal(opens, 0);
  assert.equal(client.connected, false);
});
