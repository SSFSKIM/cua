// The lazy runtime (issue #105): `cua serve` answers the MCP handshake and the tool list with no vendor runtime, once
// the release's handshake is recorded, and launches the runtime on the first call that needs it; calls that need none
// never start one, and a connection that never launched closes clean. Served in process with a counting
// `prepareLaunch` (one call per launch) against a scratch CUA_HOME whose "installed" release runs the fake upstream
// (test/fixtures/installed-home.mjs), and as real `cua serve` processes for the signal paths.
import './helpers/scratch-home.mjs'; // first: the native engine's selection must not read the account's own settings
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync} from 'node:fs';
import {createServer as createNetServer} from 'node:net';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {PassThrough} from 'node:stream';
import {REPO, scratch, userHomeBeside} from './fixtures/runtime-fixture.mjs';
import {fakeInstalledHome, fakeUpstreamLaunch, installedHomeSupported} from './fixtures/installed-home.mjs';
import {fakeUpstream, harness, textOf, tick} from './fixtures/mcp-harness.mjs';
import {serve, settingsFrom, withheldNotice} from '../src/mcp/server.mjs';
import {handshakeRecords, lazyRuntime} from '../src/mcp/lazy-runtime.mjs';
import {browserKeysStamp} from '../src/mcp/connection.mjs';
import {loadPins, resolveRuntime, selectPin} from '../src/runtime/manifest.mjs';
import {homeLayout} from '../src/runtime/layout.mjs';
import {chromeFacts, chromeUserData, CUA_EXTENSION_ID} from '../src/profiles/chrome.mjs';
import {createFakeMawsExtension} from './helpers/fake-maws-peer.mjs';
import {writeCuaRecord, writeVendorRecord} from './fixtures/route-records.mjs';
import {hostIdentity, REPL_HOST_VERSION} from '../src/repl-host/identity.mjs';
import {DEFERRED_DOCUMENTS_SENTENCE, DOCUMENTS_META} from '../src/repl-host/results.mjs';
import {DELIVERED_DOCUMENTS_META} from '../src/cua-api/bootstrap-emitter.mjs';
import {INDEX_FLOORS_META} from '../src/services/engine/index-floors.mjs';
import {BROWSER_SERVICE_IMPL_DIR} from '../src/runtime/launch.mjs';
import {openConnection} from '../src/mcp/connection.mjs';
import {verifiedLinuxEngineVersion} from '../src/runtime/linux-engine.mjs';
import {MIN_ENGINE_VERSION} from '../src/services/engine/linux/client.mjs';
import {fakeInstalledEngine} from './fixtures/own-linux-runtime.mjs';

const supported = installedHomeSupported;
const INIT = {protocolVersion: '2025-06-18', capabilities: {elicitation: {}}, clientInfo: {name: 'lazy-e2e', version: '0'}};
const release = () => selectPin(loadPins()).release;
// A connection's handshake records: per release, then per answering host and its version (the vendor's: the release).
const vendorHost = () => hostIdentity({host: 'vendor', release: release()});
const recordsFor = (home, surfaces) => handshakeRecords({dir: join(homeLayout(home).handshake, release()), surfaces, host: vendorHost()});
const recordDir = home => join(homeLayout(home).handshake, release(), `vendor@${release()}`);
// The fake upstream's log, from the last runtime start on: what the connection's own runtime received.
const runtimeLog = home => {
  const path = join(home, 'state', 'codex', 'fake-upstream.jsonl');
  if (!existsSync(path)) return null;
  const entries = readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  return entries.slice(entries.findLastIndex(e => e.start));
};

// One in-process `cua serve` over a stream pair, launches counted by its prepareLaunch.
function served(t, home, {env = {}, ...options} = {}) {
  const input = new PassThrough();
  const output = new PassThrough();
  const frames = [];
  createInterface({input: output}).on('line', line => frames.push(JSON.parse(line)));
  const launches = [];
  const diagnostics = [];
  const user = scratch();
  t.after(user.cleanup);
  const exit = serve({home, env: {...process.env, HOME: user.dir, CUA_SHIM_SECRETS: 'on', ...env}, input, output,
    prepareLaunch: launch => { launches.push(launch); return launch; }, diagnostics: line => diagnostics.push(line), ...options});
  t.after(async () => { input.end(); await exit; });
  let id = 0;
  const request = async (method, params = {}) => {
    const n = ++id;
    input.write(JSON.stringify({jsonrpc: '2.0', id: n, method, params}) + '\n');
    for (let i = 0; i < 600; i++) { const f = frames.find(m => m.id === n); if (f) return f; await tick(25); }
    throw new Error(`no reply to ${method}; diagnostics: ${diagnostics.join('\n')}`);
  };
  return {
    launches, diagnostics, exit, frames, request,
    call: (name, args = {}) => request('tools/call', {name, arguments: args}),
    notify: method => input.write(JSON.stringify({jsonrpc: '2.0', method}) + '\n'),
    end: () => { input.end(); return exit; },
  };
}

test('the first connection launches at its handshake and records it; a later one answers it and tools/list with no launch, launches once at its first js and never again', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const cold = served(t, home);
  const coldInit = await cold.request('initialize', INIT);
  assert.equal(cold.launches.length, 1, 'with no record the handshake launches, as before');
  const coldTools = await cold.request('tools/list');
  assert.equal(await cold.end(), 0);
  assert.deepEqual(readdirSync(recordDir(home)), ['computer@2025-06-18.json']);
  const coldRuntimeLog = runtimeLog(home);

  const warm = served(t, home);
  const init = await warm.request('initialize', INIT);
  warm.notify('notifications/initialized');
  assert.deepEqual(init, coldInit, 'the recorded handshake answers as the runtime did, host notes included');
  assert.match(init.result.instructions, /Host notes:/);
  assert.deepEqual(await warm.request('tools/list'), coldTools);
  assert.deepEqual((await warm.request('ping')).result, {});
  assert.equal((await warm.call('secrets_list')).result.structuredContent.status, 'ok');
  assert.deepEqual((await warm.call('devices_list')).result.structuredContent.devices.map(d => d.name), ['local']);
  assert.deepEqual((await warm.call('end_task')).result.structuredContent, {status: 'noop', ended: false});
  assert.equal(warm.launches.length, 0, 'nothing so far needed the runtime');
  assert.deepEqual(runtimeLog(home), coldRuntimeLog, 'no new runtime start or traffic was logged after the cold connection');

  const first = await warm.call('js', {code: 'hello'});
  assert.equal(warm.launches.length, 1);
  // The runtime's answer is the first item; on macOS this scratch HOME has no approved cua engine, so the first result
  // also ends with the engine notice (ruling 1148), which later results do not carry.
  assert.equal(JSON.parse(first.result.content[0].text).code, 'hello', 'the first js answers as it always did');
  if (process.platform === 'darwin') assert.match(first.result.content.at(-1).text, /^cua: this session keeps the vendor engine: no approved cua engine/);
  const received = runtimeLog(home).filter(e => e.received).map(e => e.received);
  assert.deepEqual(received[0].params, INIT, 'the runtime is opened with the client\'s own initialize params');
  assert.deepEqual(received.map(m => m.method), ['initialize', 'notifications/initialized', 'tools/call'], 'one handshake, then the call; the client\'s initialized is not repeated');
  const second = await warm.call('js', {code: 'again'});
  assert.equal(JSON.parse(textOf(second)).code, 'again', 'one text item: no notice after the first result');
  assert.equal((await warm.call('end_task')).result.structuredContent.status, 'ended');
  assert.deepEqual((await warm.request('tools/list')).result, coldTools.result, 'the tool list stays the recorded one');
  assert.equal(warm.launches.length, 1, 'the runtime stays for the connection');
  assert.equal(await warm.end(), 0, warm.diagnostics.join('\n'));
  assert.deepEqual(readdirSync(join(home, 'run')), []);
});

test('profiles_list\'s registry part launches nothing; its live check makes only the listing\'s own launch', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const userData = chromeUserData({userHome: join(home, 'user'), env: {}});
  const extension = join(userData, 'Default', 'Extensions', CUA_EXTENSION_ID, '1.0_0');
  mkdirSync(extension, {recursive: true});
  writeFileSync(join(extension, 'manifest.json'), '{}');
  // The vendor host the recorded handshake is for: a browser-only connection would run cua's own wherever a Node 24 is found.
  const env = {CUA_SHIM_SURFACES: 'browser', CUA_SHIM_SANDBOX: 'disabled', CUA_REPL_HOST: 'vendor'};
  recordsFor(home, ['browser']).write(INIT.protocolVersion, {initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}}, tools: {tools: []}});
  const listings = [];
  const listBackends = async () => { listings.push(1); return {backends: [{instanceId: 'inst-a', family: 'chrome'}], teardown: {confirmed: true, steps: ['eof']}}; };
  const server = served(t, home, {env, chrome: chromeFacts({userData}), listBackends});
  await server.request('initialize', INIT);
  assert.deepEqual((await server.call('profiles_list')).result.structuredContent, {status: 'ok', profiles: []});
  assert.equal(listings.length, 0, 'an empty registry needs no live check');
  writeFileSync(join(home, 'profiles.json'), JSON.stringify({version: 1, profiles: {personal: {chromeProfileDirectory: 'Default', extensionInstanceId: 'inst-a', boundAt: '2026-10-03T00:00:00.000Z', route: 'cua'}}}));
  assert.deepEqual((await server.call('profiles_list')).result.structuredContent.profiles, [{key: 'personal', ready: true, extensionInstanceId: 'inst-a'}]);
  assert.equal(listings.length, 1);
  assert.equal(server.launches.length, 0, 'the connection\'s own runtime never launched');
  assert.equal(await server.end(), 0);
});

// A real `cua serve` with the handshake recorded: closing it before any call needed the runtime, by EOF or by signal.
function child(home) {
  const proc = spawn(process.execPath, [join(REPO, 'bin', 'cua.mjs'), 'serve'], {env: {...process.env, CUA_HOME: home, HOME: userHomeBeside(home), CUA_SHIM_SECRETS: 'off'}, stdio: ['pipe', 'pipe', 'pipe']});
  let stderr = '';
  proc.stderr.on('data', d => { stderr += d; });
  const frames = [];
  createInterface({input: proc.stdout}).on('line', line => frames.push(JSON.parse(line)));
  const exit = new Promise(resolve => proc.on('exit', (code, signal) => resolve({code, signal})));
  let id = 0;
  const request = async (method, params = {}) => {
    const n = ++id;
    proc.stdin.write(JSON.stringify({jsonrpc: '2.0', id: n, method, params}) + '\n');
    for (let i = 0; i < 400; i++) { const f = frames.find(m => m.id === n); if (f) return f; await tick(25); }
    throw new Error(`no reply to ${method}; stderr: ${stderr}`);
  };
  return {proc, exit, request, get stderr() { return stderr; }};
}

for (const how of ['eof', 'SIGTERM', 'SIGINT', 'SIGHUP']) {
  test(`a connection that never launched closes clean on ${how}: exit 0, nothing launched, nothing left`, {skip: !supported}, async t => {
    const home = fakeInstalledHome(t);
    recordsFor(home, ['computer']).write(INIT.protocolVersion, {
      initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}, instructions: 'Recorded.'},
      tools: {tools: [{name: 'js', description: 'Recorded js.', inputSchema: {type: 'object'}}, {name: 'js_reset', description: 'Recorded reset.', inputSchema: {type: 'object'}}]},
    });
    const server = child(home);
    const init = await server.request('initialize', INIT);
    assert.equal(init.result.serverInfo.name, 'recorded');
    assert.deepEqual((await server.request('tools/list')).result.tools.map(tool => tool.name), ['js', 'js_reset', 'end_task', 'secrets_list', 'devices_list', 'devices_use']);
    assert.equal((await server.request('tools/call', {name: 'end_task', arguments: {}})).result.structuredContent.status, 'noop');
    if (how === 'eof') server.proc.stdin.end(); else server.proc.kill(how);
    assert.deepEqual(await server.exit, {code: 0, signal: null}, server.stderr);
    assert.equal(server.stderr, '', 'no teardown or leftover is reported');
    assert.equal(existsSync(join(home, 'state', 'codex', 'fake-upstream.jsonl')), false, 'no runtime was launched');
    assert.deepEqual(readdirSync(join(home, 'run')), []);
  });
}

// The record holds the runtime's own answers only; cua's serve-time additions (host notes, its own tools, the MAWS rule
// in profiles_list) are applied on top at every connection, so sessions configured differently share one record.
test('the record is the runtime\'s raw answers; a MAWS session and a plain one replaying it each get their own descriptions', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const env = {CUA_SHIM_SURFACES: 'computer,browser', CUA_SHIM_SECRETS: 'off'};
  const plain = served(t, home, {env});
  await plain.request('initialize', INIT);
  const plainTools = (await plain.request('tools/list')).result.tools;
  assert.equal(await plain.end(), 0);
  const record = JSON.parse(readFileSync(join(recordDir(home), 'computer,browser@2025-06-18.json'), 'utf8'));
  assert.deepEqual(record.tools.tools.map(tool => tool.name), ['js', 'js_add_node_module_dir', 'js_reset', 'turn_ended'], 'the runtime\'s list, none of cua\'s tools');
  assert.equal(JSON.stringify(record).includes('Host notes'), false, 'no host notes in the record');
  assert.equal(JSON.stringify(record).includes('Host rules (cua)'), false, 'no js rules in the record');

  const maws = served(t, home, {env: {...env, CUA_BROWSER_BACKENDS: join(home, 'nothing-listens.sock'), CUA_SHIM_HOST_NOTES: 'Replaced notes.'}});
  const init = await maws.request('initialize', INIT);
  const mawsTools = (await maws.request('tools/list')).result.tools;
  assert.equal(maws.launches.length, 0, 'replayed from the record');
  assert.match(init.result.instructions, /Replaced notes\.$/, 'this connection\'s host notes');
  const profiles = tools => tools.find(tool => tool.name === 'profiles_list').description;
  assert.match(profiles(mawsTools), /In MAWS: cua\.getBrowser\(\) with no id is this session's in-app browser/);
  assert.doesNotMatch(profiles(plainTools), /In MAWS/);
  assert.deepEqual(mawsTools.map(tool => tool.name), plainTools.map(tool => tool.name));
  assert.equal(await maws.end(), 0, maws.diagnostics.join('\n'));
});

// #368: with a MAWS backend configured, serve's own notes, js's hint and js's rules name the in-app browser too, so an
// agent that never loads profiles_list learns of it; the plain session beside it is unchanged.
test('a MAWS session\'s notes, js hint and js rules name the in-app browser; a plain one\'s do not', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const env = {CUA_SHIM_SURFACES: 'computer,browser', CUA_SHIM_SECRETS: 'off', CUA_FEEDBACK_DIR: ''};
  const seen = async extra => {
    const connection = served(t, home, {env: {...env, ...extra}});
    const init = await connection.request('initialize', INIT);
    const js = (await connection.request('tools/list')).result.tools.find(tool => tool.name === 'js');
    assert.equal(await connection.end(), 0, connection.diagnostics.join('\n'));
    return {notes: init.result.instructions, hint: js._meta['anthropic/searchHint'], rules: js.description};
  };
  const maws = await seen({CUA_BROWSER_BACKENDS: join(home, 'nothing-listens.sock')});
  const plain = await seen({});
  assert.match(maws.notes, /\n- In MAWS: cua\.getBrowser\(\) with no id is this session's in-app browser \(key maws\)\./);
  assert.ok(maws.notes.length <= 2048, `${maws.notes.length} characters`);
  assert.match(maws.hint, /this session's MAWS in-app browser/);
  assert.match(maws.rules, /\n- In MAWS: cua\.getBrowser\(\) with no id is this session's in-app browser \(key maws\); its tabs show in the session's Browser panel, which the user watches\. Use it for any page; it needs no profiles_list call\. Where a browser id goes, "maws" or another profiles_list key works too; there is no "iab" browser, and visible does not apply: leave it out\. Use a Chrome profile only when the user names one/);
  for (const text of Object.values(plain)) assert.doesNotMatch(text, /In MAWS|in-app browser/);
});

// The browser surface always runs cua's own service (#79): every connection teaches its rules (per-phase budgets up to
// 120 s, evaluate in the page) and launches it, on a home with no registration, one whose only record is the removed
// ChatGPT route's, or cua's own, whatever CUA_BROWSER_SERVICE the caller still sets.
test('every connection teaches and launches cua\'s browser service, on every home, with CUA_BROWSER_SERVICE ignored', {skip: !supported}, async t => {
  const env = {CUA_SHIM_SURFACES: 'computer,browser', CUA_SHIM_SECRETS: 'off'};
  for (const [label, register] of [['no registration', () => {}], ['the removed route\'s record', writeVendorRecord], ['cua\'s record', writeCuaRecord]]) {
    const home = fakeInstalledHome(t);
    register(home);
    for (const extra of [{}, {CUA_BROWSER_SERVICE: 'vendor'}]) {
      const what = `${label}, ${JSON.stringify(extra)}`;
      const server = served(t, home, {env: {...env, ...extra}});
      await server.request('initialize', INIT);
      const tools = Object.fromEntries((await server.request('tools/list')).result.tools.map(tool => [tool.name, tool.description]));
      assert.match(tools.profiles_list, /take timeoutMs per phase \(finding the element, then acting\): 3 s by default, at most 120 s/, what);
      assert.match(tools.js, /per-phase budgets up to 120 s, evaluate in the page/, what);
      await server.call('js', {code: 'hello'});
      const launched = server.launches.at(-1).env;
      assert.deepEqual(Object.keys(launched).filter(key => /BROWSER/.test(key)).sort(), ['BROWSER_USE_AVAILABLE_BACKENDS', 'BROWSER_USE_BACKEND_PATHS'], what);
      assert.ok((launched.CUA_REPL_TRUSTED_CODE_PATHS ?? launched.NODE_REPL_TRUSTED_CODE_PATHS).split(':').includes(BROWSER_SERVICE_IMPL_DIR), what);
      assert.equal(await server.end(), 0, server.diagnostics.join('\n'));
    }
  }
});

// MAWS (src/chrome/client-mode.mjs): the socket is dialled at once; launches and readiness listings wait for its hello.
test('with a MAWS backend the handshake does not wait for its hello; profiles_list and the first launch do, and prefer its instance', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const path = join(home, 'maws.sock');
  const instanceId = 'maws:lazy';
  const ports = [];
  const peer = createNetServer(socket => {
    socket.on('error', () => {});
    const ext = createFakeMawsExtension({instanceId});
    ports.push({ext, port: ext.connect({toHost: socket, fromHost: socket, sendHello: false})});
  });
  await new Promise(resolve => peer.listen(path, resolve));
  t.after(() => new Promise(resolve => { peer.close(resolve); for (const {port} of ports) port.disconnect(); }));
  recordsFor(home, ['computer', 'browser']).write(INIT.protocolVersion, {initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}}, tools: {tools: []}});
  const server = served(t, home, {env: {CUA_SHIM_SURFACES: 'computer,browser', CUA_BROWSER_BACKENDS: path, CUA_SHIM_SECRETS: 'off'}});
  const began = Date.now();
  await server.request('initialize', INIT);
  assert.ok(Date.now() - began < 2000, 'the handshake is answered without the hello');
  for (let i = 0; i < 200 && !ports.length; i++) await tick(10);
  assert.equal(ports.length, 1, 'the backend socket was dialled at once');
  const profiles = server.call('profiles_list');
  const js = server.call('js', {code: 'browser-keys'});
  await tick(300);
  assert.equal(server.launches.length, 0, 'the launch waits for the hello');
  ports[0].port.peer.notify('hello', ports[0].ext.hello());
  const keyed = JSON.parse((await js).result.content[0].text);
  assert.deepEqual(keyed.browserKeys, {maws: instanceId}, 'the call held by the launch is stamped as it reaches the runtime, after the hello (#493)');
  assert.deepEqual((await profiles).result.structuredContent.profiles, [{key: 'maws', ready: true, extensionInstanceId: instanceId}], 'a listing requested before the hello reports its ready instance');
  assert.equal(server.launches.length, 1);
  assert.equal(server.launches[0].env.BROWSER_USE_PREFERRED_EXTENSION_INSTANCE_ID, instanceId);
  assert.equal(await server.end(), 0, server.diagnostics.join('\n'));
});

// lazyRuntime under createServer with an in-process fake runtime: the paths a real launch rarely takes.
function lazyHarness({start, record = null}) {
  const writes = [];
  const diagnostics = [];
  const records = {read: () => record, write: (version, value) => writes.push({version, value})};
  const h = harness({upstream: lazyRuntime({start, records, diagnostics: line => diagnostics.push(line)}), server: {diagnostics: line => diagnostics.push(line)}});
  return {...h, writes, diagnostics};
}
const RECORD = {initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}, instructions: 'Recorded.'}, tools: {tools: [{name: 'js', description: 'Recorded.', inputSchema: {type: 'object'}}]}};

test('before a launch: ping is answered, any other request is method-not-found, notifications are dropped, and close confirms with nothing to stop', async () => {
  let starts = 0;
  const h = lazyHarness({start: async () => { starts++; return fakeUpstream(); }, record: RECORD});
  assert.equal((await h.client.request('initialize', INIT).response).result.serverInfo.name, 'recorded');
  assert.deepEqual((await h.client.request('ping').response).result, {});
  assert.equal((await h.client.request('resources/list').response).error.code, -32601);
  h.client.notify('notifications/cancelled', {requestId: 99});
  h.client.eof();
  const closed = await h.server.closed;
  assert.equal(closed.code, 0);
  assert.deepEqual(closed.teardown, {confirmed: true, steps: []});
  assert.equal(starts, 0);
});

test('a launch that fails answers the waiting call with its reason and fails the connection', async () => {
  const h = lazyHarness({start: async () => { throw Object.assign(new Error('the launch broke'), {code: 'launch_broke'}); }, record: RECORD});
  await h.client.request('initialize', INIT).response;
  const js = await h.client.call('js', {code: 'x'}).response;
  assert.match(js.error.message, /^cua: the runtime could not be started \(launch_broke\): the launch broke$/);
  const closed = await h.server.closed;
  assert.equal(closed.code, 1);
  assert.ok(h.diagnostics.some(line => /could not be started \(launch_broke\)/.test(line)), h.diagnostics.join('\n'));
});

test('a runtime that exits before start resolves answers the waiting call with runtime_exited and fails the connection', async t => {
  const runtime = fakeUpstream();
  const h = lazyHarness({record: RECORD, start: async () => {
    // The spawn error was already reported before lazyRuntime could attach its exit handler.
    runtime.exit({code: null, signal: null, error: 'ENOENT: the runtime anchor could not be spawned'});
    runtime.send = () => false;
    return runtime;
  }});
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js = await h.client.call('js', {code: 'x'}).response;
  assert.match(js.error.message, /the runtime could not be started \(runtime_exited\):/);
  const closed = await h.server.closed;
  assert.equal(closed.code, 1);
  assert.ok(h.diagnostics.some(line => /could not be started \(runtime_exited\)/.test(line)), h.diagnostics.join('\n'));
});

test('a close while a launch waits before spawning abandons it: nothing spawned, the call answered connection_closing', async () => {
  let spawned = 0;
  const h = lazyHarness({record: RECORD, start: ({signal}) => new Promise(resolve => signal.addEventListener('abort', () => resolve(null)))
    .then(result => { if (result) spawned++; return result; })});
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'x'}).response;
  await tick(20);
  h.client.eof();
  const closed = await h.server.closed;
  assert.equal(closed.code, 0, h.diagnostics.join('\n'));
  assert.deepEqual(closed.teardown, {confirmed: true, steps: []});
  assert.equal(spawned, 0);
  assert.match((await js).error.message, /^cua: connection_closing: the runtime was not started$/);
});

test('without a record the handshake launches and records the runtime\'s answers', async () => {
  const runtime = fakeUpstream();
  const h = lazyHarness({start: async () => runtime});
  const init = h.client.request('initialize', INIT);
  const opened = await runtime.nextRequest('initialize');
  assert.deepEqual(opened.params, INIT);
  runtime.reply(opened, RECORD.initialize);
  assert.equal((await init.response).result.serverInfo.name, 'recorded');
  await runtime.next(m => m.method === 'notifications/initialized');
  h.client.notify('notifications/initialized', {});
  const list = h.client.request('tools/list');
  runtime.reply(await runtime.nextRequest('tools/list'), RECORD.tools);
  await list.response;
  assert.deepEqual(h.writes, [{version: '2025-06-18', value: RECORD}]);
  assert.equal(runtime.sent.filter(m => m.method === 'notifications/initialized').length, 1);
  h.client.eof();
  assert.equal((await h.server.closed).code, 0);
});

// HostIdentity (spec 2026-10-14-own-repl-host-design.md): a record answers only for the host and host version that
// gave it, besides the release, surface set and protocol version, so a cached vendor handshake never answers for cua's
// own host, nor an older own host for a newer one; a record of the earlier schema is a miss.
test('handshake records are keyed by the answering host and its version; a stale or foreign record is a miss', t => {
  const s = scratch();
  t.after(s.cleanup);
  const dir = join(s.dir, 'handshake', '26.928.40906-darwin-arm64');
  const vendor = {host: 'vendor', version: '26.928.40906-darwin-arm64'};
  const own = {host: 'cua', version: REPL_HOST_VERSION};
  const records = host => handshakeRecords({dir, surfaces: ['browser'], host});
  const answer = name => ({initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name, version: '1'}}, tools: {tools: []}});
  records(vendor).write('2025-06-18', answer('vendor'));
  assert.equal(records(vendor).read('2025-06-18').initialize.serverInfo.name, 'vendor');
  assert.equal(records(own).read('2025-06-18'), null, 'a vendor record never answers for the own host');
  records(own).write('2025-06-18', answer('cua-repl-host'));
  assert.equal(records(own).read('2025-06-18').initialize.serverInfo.name, 'cua-repl-host');
  assert.equal(records(vendor).read('2025-06-18').initialize.serverInfo.name, 'vendor', 'each host keeps its own record');
  assert.equal(records({host: 'cua', version: '999.0.0'}).read('2025-06-18'), null, 'an older own host\'s record never answers for a newer one');
  assert.equal(records({host: 'vendor', version: '27.1.1-darwin-arm64'}).read('2025-06-18'), null);
  assert.deepEqual(readdirSync(dir).sort(), [`cua@${REPL_HOST_VERSION}`, 'vendor@26.928.40906-darwin-arm64']);
  const file = join(dir, `cua@${REPL_HOST_VERSION}`, 'browser@2025-06-18.json');
  const stored = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual({schema: stored.schema, host: stored.host}, {schema: 2, host: own});
  writeFileSync(file, JSON.stringify({schema: 1, initialize: stored.initialize, tools: stored.tools}));
  assert.equal(records(own).read('2025-06-18'), null, 'a record of the earlier schema, which named no host, is a miss');
  writeFileSync(file, JSON.stringify({...stored, host: vendor}));
  assert.equal(records(own).read('2025-06-18'), null, 'a record naming another host is a miss wherever it lies');
  for (const bad of [undefined, {host: 'own', version: '1'}, {host: 'cua', version: '../x'}, {host: 'vendor', version: ''}])
    assert.throws(() => handshakeRecords({dir, surfaces: ['browser'], host: bad}), error => error.code === 'invalid_host_identity', JSON.stringify(bad));
});

// ---- the idle stop (issue #107) ----

// A fake clock for createServer's idle timer: timers are recorded and fire only when the test says so.
function fakeClock() {
  const timers = [];
  return {
    timers,
    timer: (fn, ms) => {
      const entry = {fn, ms, live: true};
      timers.push(entry);
      return () => { entry.live = false; };
    },
    pending: () => timers.filter(entry => entry.live),
    fire() {
      const [entry, ...more] = timers.filter(e => e.live);
      assert.ok(entry && !more.length, `exactly one idle timer is pending (${timers.filter(e => e.live).length})`);
      entry.live = false;
      entry.fn();
    },
  };
}
const until = async (what, predicate) => {
  for (let i = 0; i < 400; i++) { if (predicate()) return; await tick(10); }
  throw new Error(`timed out waiting for ${what}`);
};
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('an idle runtime stops after the default 15 min through the normal end and the next js relaunches it once, its result opening with the restart notice', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  recordsFor(home, ['computer']).write(INIT.protocolVersion, {initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}}, tools: {tools: []}});
  const clock = fakeClock();
  const server = served(t, home, {env: {CUA_RUNTIME_IDLE_MS: undefined}, idleTimer: clock.timer});
  await server.request('initialize', INIT);
  assert.equal((await server.call('end_task')).result.structuredContent.status, 'noop');
  assert.equal(clock.timers.length, 0, 'with no runtime running nothing arms');

  await server.call('js', {code: 'approve'});
  assert.equal(server.launches.length, 1);
  assert.deepEqual(clock.pending().map(e => e.ms), [15 * 60_000], 'armed once the call completed, at the default');
  const [session] = readdirSync(join(home, 'run')).filter(name => name.endsWith('.pid')).map(name => name.slice(0, -4));
  const approval = join(server.launches[0].env.CODEX_HOME, 'computer-use', 'sessions', `${session}.toml`);
  assert.ok(existsSync(approval));

  clock.fire();
  await until('the idle stop', () => server.diagnostics.includes('runtime stopped after 15 min idle'));
  assert.deepEqual(server.diagnostics, ['runtime stopped after 15 min idle'], 'one line, no teardown trouble');
  const first = runtimeLog(home);
  assert.deepEqual(first.filter(e => e.received?.method === 'tools/call').map(e => e.received.params.name), ['js', 'turn_ended'], 'the open task was completed before the teardown');
  assert.equal(alive(first[0].start.pid), false, 'the runtime is gone');
  assert.deepEqual(readdirSync(join(home, 'run')), [`${session}.pid`], 'its working directory is gone; the connection keeps its record');
  assert.ok(existsSync(approval), 'the connection\'s app approvals stay with it');
  assert.equal(clock.pending().length, 0);

  assert.deepEqual((await server.call('end_task')).result.structuredContent, {status: 'noop', ended: false}, 'the stop ended the task');
  assert.equal(server.launches.length, 1, 'a no-op end_task launches nothing');
  const again = await server.call('js', {code: 'again'});
  assert.equal(server.launches.length, 2, 'one relaunch');
  assert.match(again.result.content[0].text, /^cua: the runtime was stopped after 15 min without a tool call and has restarted for this call\. Its REPL state is gone \(variables, app handles, browser tabs/);
  assert.equal(JSON.parse(again.result.content[1].text).code, 'again', 'then the fresh runtime\'s own result');
  assert.notEqual(runtimeLog(home)[0].start.pid, first[0].start.pid);
  assert.equal((await server.call('js', {code: 'third'})).result.content.length, 1, 'only the first call after the restart carries the notice');
  assert.equal(await server.end(), 0, server.diagnostics.join('\n'));
  assert.deepEqual(readdirSync(join(home, 'run')), []);
  assert.equal(existsSync(approval), false);
});

test('an idle restart reuses a leftover working directory, fixes its mode and removes it at close', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const clock = fakeClock();
  const server = served(t, home, {env: {CUA_RUNTIME_IDLE_MS: '60000'}, idleTimer: clock.timer});
  await server.request('initialize', INIT);
  await server.call('js', {code: 'first'});
  const cwd = server.launches[0].cwd;
  clock.fire();
  await until('the idle stop', () => server.diagnostics.includes('runtime stopped after 1 min idle'));

  // The residue of a failed idle cleanup (issue #107): the directory and its files still exist at the next launch.
  mkdirSync(cwd);
  chmodSync(cwd, 0o777);
  const residue = join(cwd, 'leftover');
  writeFileSync(residue, 'leftover');
  const again = await server.call('js', {code: 'again'});
  assert.equal(again.error, undefined, server.diagnostics.join('\n'));
  assert.equal(again.result.isError, false, server.diagnostics.join('\n'));
  assert.equal(JSON.parse(again.result.content.at(-1).text).code, 'again');
  assert.equal(server.launches.length, 2);
  assert.equal(server.launches[1].cwd, cwd, 'the connection reuses its own working directory');
  assert.equal(readFileSync(residue, 'utf8'), 'leftover');
  assert.equal(statSync(cwd).mode & 0o777, 0o700, 'the existing directory is private again');
  assert.equal(await server.end(), 0, server.diagnostics.join('\n'));
  assert.equal(existsSync(cwd), false, 'close removes the reused directory and its residue');
  assert.deepEqual(readdirSync(join(home, 'run')), []);
});

// #171 M6a (the pre-flight's §3.2, §3.3): a Linux connection resolves its engine once, at the open, and every launch of
// it (the first, lazy one, and the one after an idle stop) builds from that selection. cua's engine is bound by its
// pathname, not its bytes: an install that replaces the file between the open and a launch, or while the runtime is
// stopped, changes what the next launch runs, and nothing selects again (the service checks the version of whatever it
// starts: test/services-engine-linux/client.test.mjs). The fake upstream stands in for cua's own host.
const LINUX = {platform: 'linux', arch: 'x64'};
async function linuxConnection(t, home, {env = {}, engine} = {}) {
  const upstream = fakeUpstreamLaunch(home);
  const input = new PassThrough(), output = new PassThrough();
  const frames = [], launches = [], diagnostics = [];
  createInterface({input: output}).on('line', line => frames.push(JSON.parse(line)));
  const clock = fakeClock();
  const user = scratch();
  t.after(user.cleanup);
  const connection = await openConnection({home, host: LINUX, sessionId: randomUUID(), input, output, diagnostics: line => diagnostics.push(line), idleTimer: clock.timer, engine,
    env: {PATH: process.env.PATH, HOME: user.dir, TMPDIR: process.env.TMPDIR, CUA_SHIM_SECRETS: 'off', CUA_SHIM_SURFACES: 'computer', DISPLAY: ':0', XDG_RUNTIME_DIR: '/run/user/1000', ...env},
    prepareLaunch: launch => { launches.push(launch); return upstream(launch); },
    resolveOwnNode: () => process.execPath, verifyHelper: helper => helper, probeUserns: async () => ({status: 'pass'})});
  let id = 0;
  const request = async (method, params = {}) => {
    const n = ++id;
    input.write(JSON.stringify({jsonrpc: '2.0', id: n, method, params}) + '\n');
    for (let i = 0; i < 600; i++) { const f = frames.find(m => m.id === n); if (f) return f; await tick(25); }
    throw new Error(`no reply to ${method}; diagnostics: ${diagnostics.join('\n')}`);
  };
  await request('initialize', INIT);
  const idleStop = async () => { clock.fire(); await until('the idle stop', () => diagnostics.includes('runtime stopped after 15 min idle')); };
  return {launches, diagnostics, js: code => request('tools/call', {name: 'js', arguments: {code}}), idleStop, close: () => { input.end(); return connection.closed; }};
}
// Places `version` at the home's engine path as `cua install` does, with one rename over the file.
function replaceEngine(home, version) {
  const staged = fakeInstalledEngine(join(home, 'staging', 'replacement'), version);
  renameSync(staged, join(home, 'engine', 'linux', 'cua-engine'));
  renameSync(join(home, 'staging', 'replacement', 'engine', 'linux', 'install.json'), join(home, 'engine', 'linux', 'install.json'));
}

test('a Linux connection binds cua\'s engine by its path at the open: a replacement before the first launch or during an idle stop is what the next launch runs, never selected again', async t => {
  const home = fakeInstalledHome(t, {host: LINUX});
  const path = fakeInstalledEngine(home, MIN_ENGINE_VERSION);
  // the handshake recorded, so the open launches nothing and the first launch is the first call's
  const {release} = resolveRuntime({home, host: LINUX});
  handshakeRecords({dir: join(homeLayout(home).handshake, release), surfaces: ['computer'], host: hostIdentity({host: 'cua', release})})
    .write(INIT.protocolVersion, {initialize: {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}}, tools: {tools: []}});
  let selected = 0;
  const installedVersion = () => { selected++; return verifiedLinuxEngineVersion({home}); };
  const c = await linuxConnection(t, home, {engine: {installedVersion}});
  assert.equal(selected, 1, 'the open selected once');
  const opened = readFileSync(path);
  replaceEngine(home, '9.0.0');
  assert.notDeepEqual(readFileSync(path), opened, 'another release is at the path before the first launch');
  await c.js('first');
  replaceEngine(home, '0.4.2');
  await c.idleStop();
  await c.js('again');
  assert.deepEqual(c.launches.map(launch => launch.env.CUA_ENGINE_BIN), [path, path], 'the first call\'s launch and the relaunch: the path the open bound');
  assert.equal(selected, 1, 'no launch selected again: the open\'s engine, a pathname, is what every launch names');
  assert.equal((await c.close()).code, 0, c.diagnostics.join('\n'));
});

// #171 M6b: a vendor selection is refused at the open, cua's engine installed or not, and nothing is launched.
test('a Linux connection on the vendor\'s engine is refused at the open (engine_retired), nothing launched', async t => {
  const home = fakeInstalledHome(t, {host: LINUX});
  fakeInstalledEngine(home, MIN_ENGINE_VERSION);
  const launches = [];
  await assert.rejects(openConnection({home, host: LINUX, sessionId: randomUUID(), input: new PassThrough(), output: new PassThrough(), diagnostics: () => {},
    env: {PATH: process.env.PATH, HOME: home, TMPDIR: process.env.TMPDIR, CUA_SHIM_SECRETS: 'off', CUA_SHIM_SURFACES: 'computer', DISPLAY: ':0', CUA_NATIVE_ENGINE: 'vendor'},
    prepareLaunch: launch => { launches.push(launch); return launch; }, resolveOwnNode: () => process.execPath, verifyHelper: helper => helper, probeUserns: async () => ({status: 'pass'})}),
  {code: 'engine_retired'});
  assert.deepEqual(launches, []);
});

test('CUA_RUNTIME_IDLE_MS: 0 never stops the runtime; a value must be whole milliseconds', {skip: !supported}, async t => {
  const home = fakeInstalledHome(t);
  const clock = fakeClock();
  const server = served(t, home, {env: {CUA_RUNTIME_IDLE_MS: '0'}, idleTimer: clock.timer});
  await server.request('initialize', INIT);
  await server.call('js', {code: 'hello'});
  await server.call('end_task');
  assert.equal(clock.timers.length, 0);
  assert.equal(await server.end(), 0);
  assert.equal(settingsFrom({}).runtimeIdleMs, 15 * 60_000);
  assert.equal(settingsFrom({CUA_RUNTIME_IDLE_MS: '90000'}).runtimeIdleMs, 90_000);
  assert.equal(settingsFrom({CUA_RUNTIME_IDLE_MS: '2147483647'}).runtimeIdleMs, 2_147_483_647);
  assert.throws(() => settingsFrom({CUA_RUNTIME_IDLE_MS: '2147483648'}), {code: 'invalid_setting', message: /2147483647.*24\.8 days/});
  for (const bad of ['', 'soon', '-1', '1.5', '15m']) assert.throws(() => settingsFrom({CUA_RUNTIME_IDLE_MS: bad}), {code: 'invalid_setting'}, bad);
});

// In process: a lazyRuntime whose every launch is a fake runtime the test answers (the handshake by itself).
function idleHarness({record = RECORD, runtimeIdleMs = 60_000, profiles, devices} = {}) {
  const clock = fakeClock();
  const runtimes = [];
  let stops = 0;
  const start = async () => {
    const runtime = fakeUpstream();
    const send = runtime.send;
    runtime.send = msg => { send(msg); if (msg.method === 'initialize') queueMicrotask(() => runtime.reply(msg, record.initialize)); };
    runtimes.push(runtime);
    return runtime;
  };
  const diagnostics = [];
  const upstream = lazyRuntime({start, records: {read: () => record, write: () => {}}, stopped: () => { stops++; }, diagnostics: line => diagnostics.push(line)});
  const h = harness({upstream, server: {runtimeIdleMs, devices, idleTimer: clock.timer, diagnostics: line => diagnostics.push(line),
    ...(profiles ? {profiles, surfaces: ['computer', 'browser']} : {})}});
  return {...h, clock, runtimes, diagnostics, stops: () => stops};
}
const answer = async (runtime, name, text) => runtime.text(await runtime.nextCall(name), text);

// #117 M3: the connection's approval memory outlives the runtime. A computer-use app approval for `app` from `runtime`.
const approvalAsk = (runtime, id, app) => runtime.emit({jsonrpc: '2.0', id, method: 'elicitation/create', params: {message: `Allow Computer Use to use "${app}"?`,
  mode: 'form', requestedSchema: {type: 'object', properties: {}}, _meta: {connector_id: 'computer-use', tool_params: {app}}}});
const answerTo = (runtime, id) => runtime.next(m => m.id === id && m.method === undefined, {label: `the answer to ${id}`});
const asks = h => h.client.frames.filter(m => m.method === 'elicitation/create').map(m => m.params._meta.tool_params.app);
const clientCopy = (h, app) => h.client.next(m => m.method === 'elicitation/create' && m.params._meta.tool_params.app === app, {label: `the client's ask for ${app}`});

test('an app accepted and an app declined before an idle stop are answered from memory after it: the connection\'s, not the runtime\'s', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'approve two'});
  await until('the launch', () => h.runtimes.length === 1);
  const [first] = h.runtimes;
  const call = await first.nextCall('js');
  approvalAsk(first, 1, 'org.gnome.gedit');
  h.client.send({jsonrpc: '2.0', id: (await clientCopy(h, 'org.gnome.gedit')).id, result: {action: 'accept', content: {}}});
  await answerTo(first, 1);
  approvalAsk(first, 2, 'org.gnome.Terminal');
  h.client.send({jsonrpc: '2.0', id: (await clientCopy(h, 'org.gnome.Terminal')).id, result: {action: 'decline'}});
  await answerTo(first, 2);
  first.text(call, 'asked');
  await js.response;

  h.clock.fire();
  await answer(first, 'turn_ended', '{}');
  await until('the idle stop', () => h.stops() === 1);
  const again = h.client.call('js', {code: 'again'});
  await until('a fresh runtime', () => h.runtimes.length === 2);
  const second = h.runtimes[1];
  const call2 = await second.nextCall('js');
  approvalAsk(second, 1, 'org.gnome.gedit');
  approvalAsk(second, 2, 'org.gnome.Terminal');
  assert.deepEqual((await answerTo(second, 1)).result, {action: 'accept', content: {source: 'computer-use-persisted-state'}});
  assert.deepEqual((await answerTo(second, 2)).result, {action: 'decline', content: {source: 'computer-use-persisted-state'}});
  second.text(call2, 'answered from memory');
  await again.response;
  assert.deepEqual(asks(h), ['org.gnome.gedit', 'org.gnome.Terminal'], 'nothing was asked after the stop');
});

test('a fresh runtime reusing a stopped runtime\'s request id is its own request: the late answer is recorded for its own app and never reaches the new one', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'ask'});
  await until('the launch', () => h.runtimes.length === 1);
  const [first] = h.runtimes;
  const call = await first.nextCall('js');
  approvalAsk(first, 1, 'org.gnome.gedit');
  const geditAsk = await h.client.next(m => m.method === 'elicitation/create' && m.params._meta.tool_params.app === 'org.gnome.gedit');
  first.text(call, 'the cell ended while the client still decides');
  await js.response;
  h.clock.fire();
  await answer(first, 'turn_ended', '{}');
  await until('the idle stop', () => h.stops() === 1);

  const again = h.client.call('js', {code: 'again'});
  await until('a fresh runtime', () => h.runtimes.length === 2);
  const second = h.runtimes[1];
  const call2 = await second.nextCall('js');
  // The new runtime's ask, with the same id, arrives before the old one's answer.
  approvalAsk(second, 1, 'org.gnome.Terminal');
  const terminalAsk = await h.client.next(m => m.method === 'elicitation/create' && m.params._meta.tool_params.app === 'org.gnome.Terminal');
  assert.notEqual(terminalAsk.id, geditAsk.id, 'the client sees two requests');
  h.client.send({jsonrpc: '2.0', id: geditAsk.id, result: {action: 'accept', content: {}}});
  await tick(20);
  assert.equal(second.sent.filter(m => m.id === 1 && m.method === undefined).length, 0, 'gedit\'s answer did not answer the Terminal request');
  h.client.send({jsonrpc: '2.0', id: terminalAsk.id, result: {action: 'decline'}});
  assert.deepEqual((await answerTo(second, 1)).result, {action: 'decline'}, 'the Terminal request got the Terminal answer');

  approvalAsk(second, 2, 'org.gnome.gedit');
  assert.deepEqual((await answerTo(second, 2)).result, {action: 'accept', content: {source: 'computer-use-persisted-state'}}, 'the late gedit answer was recorded for gedit');
  approvalAsk(second, 3, 'org.gnome.Terminal');
  assert.deepEqual((await answerTo(second, 3)).result, {action: 'decline', content: {source: 'computer-use-persisted-state'}}, 'Terminal stays declined');
  second.text(call2, 'ok');
  await again.response;
  assert.deepEqual(asks(h), ['org.gnome.gedit', 'org.gnome.Terminal']);
});

test('an answer that arrives after its runtime stopped is still the connection\'s, and never reaches the next runtime', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'ask'});
  await until('the launch', () => h.runtimes.length === 1);
  const [first] = h.runtimes;
  const call = await first.nextCall('js');
  approvalAsk(first, 1, 'org.gnome.gedit');
  const asked = await clientCopy(h, 'org.gnome.gedit');
  first.text(call, 'the cell ended while the client still decides');
  await js.response;
  h.clock.fire();
  await answer(first, 'turn_ended', '{}');
  await until('the idle stop', () => h.stops() === 1);

  const again = h.client.call('js', {code: 'again'});
  await until('a fresh runtime', () => h.runtimes.length === 2);
  const second = h.runtimes[1];
  const call2 = await second.nextCall('js');
  h.client.send({jsonrpc: '2.0', id: asked.id, result: {action: 'accept', content: {}}});
  await tick(20);
  assert.equal(second.sent.filter(m => m.id === 1 && m.method === undefined).length, 0, 'the stopped runtime\'s id is not the new one\'s');
  approvalAsk(second, 1, 'org.gnome.gedit');
  assert.deepEqual((await answerTo(second, 1)).result, {action: 'accept', content: {source: 'computer-use-persisted-state'}}, 'the late answer was remembered');
  second.text(call2, 'ok');
  await again.response;
  assert.deepEqual(asks(h), ['org.gnome.gedit']);
});

test('the idle timer arms only when no call is running and the next call clears it; profiles_list\'s live check counts as a call', async t => {
  let listed;
  const h = idleHarness({profiles: {list: ({track}) => track(new Promise(resolve => { listed = resolve; })).then(() => [])}});
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'a'});
  await until('the launch', () => h.runtimes.length === 1);
  const [runtime] = h.runtimes;
  assert.deepEqual(h.clock.timers, [], 'a running call is never idle');
  await answer(runtime, 'js', 'a');
  await js.response;
  assert.deepEqual(h.clock.pending().map(e => e.ms), [60_000]);

  const second = h.client.call('js', {code: 'b'});
  await until('the second call upstream', () => runtime.calls('js').length === 2);
  assert.equal(h.clock.pending().length, 0, 'the next call cleared it');
  runtime.text(runtime.calls('js')[1], 'b');
  await second.response;
  assert.equal(h.clock.pending().length, 1, 're-armed after it');

  const profiles = h.client.call('profiles_list');
  await tick(10);
  assert.equal(h.clock.pending().length, 0, 'a live check under way is not idle');
  listed();
  await profiles.response;
  assert.equal(h.clock.pending().length, 1);
  assert.equal(h.runtimes.length, 1);
});

test('the restart notice points to the API document below, or, when the result defers it (cua\'s host, an error), to the next successful call\'s result', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  // A js call on runtime `index` (1-based, launched for it) that `reply` answers, then the idle stop of that runtime.
  const callThenIdle = async (index, reply) => {
    const js = h.client.call('js', {code: `call ${index}`});
    await until(`launch ${index}`, () => h.runtimes.length === index);
    const runtime = h.runtimes[index - 1];
    reply(runtime, await runtime.nextCall('js'));
    const response = await js.response;
    h.clock.fire();
    runtime.text(await runtime.nextCall('turn_ended'), '{}');
    await until(`idle stop ${index}`, () => h.diagnostics.length === index);
    runtime.exit({code: 0, signal: null});
    return response;
  };
  const notice = 'cua: the runtime was stopped after 1 min without a tool call and has restarted for this call. Its REPL state is gone '
    + '(variables, app handles, browser tabs and anything bound to them): rebind what you need from the API document ';
  await callThenIdle(1, (runtime, call) => runtime.text(call, 'first'));
  const failed = await callThenIdle(2, (runtime, call) => runtime.reply(call, {content: [{type: 'text', text: 'boom'}, {type: 'text', text: DEFERRED_DOCUMENTS_SENTENCE}], isError: true}));
  assert.deepEqual(failed.result.content.map(c => c.text), [`${notice}that comes with your next successful call's result.`, 'boom', DEFERRED_DOCUMENTS_SENTENCE]);
  const succeeded = await callThenIdle(3, (runtime, call) => runtime.text(call, 'docs'));
  assert.deepEqual(succeeded.result.content.map(c => c.text), [`${notice}below.`, 'docs']);
});

// #666: one delivery of cua's API documents per connection. `documents` replies as cua's host does for a success that
// carries them (src/repl-host/results.mjs DOCUMENTS_META).
const withDocuments = (runtime, call, texts, documents) => runtime.reply(call, {content: texts.map(text => ({type: 'text', text})), isError: false,
  _meta: {[DOCUMENTS_META]: documents}});
const jsCall = (runtime, code) => runtime.next(m => m.method === 'tools/call' && m.params?.arguments?.code === code, {label: `upstream js ${code}`});
const idleStop = async (h, runtime, index) => {
  h.clock.fire();
  await answer(runtime, 'turn_ended', '{}');
  await until(`idle stop ${index}`, () => h.stops() === index);
  runtime.exit({code: 0, signal: null});
};

test('a document delivered before an idle stop is offered to the next runtime as delivered, and the restart notice is one line naming the call that writes it again', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const DIGESTS = {'cua.core': 'core-digest', 'cua.browser.b1': 'b1-digest'};
  // A client cannot claim a delivery: its own key never reaches the runtime.
  const js1 = h.client.call('js', {code: 'first'}, {meta: {[DELIVERED_DOCUMENTS_META]: {'cua.core': 'forged'}}});
  await until('launch 1', () => h.runtimes.length === 1);
  const [first] = h.runtimes;
  const call1 = await first.nextCall('js');
  assert.equal(Object.hasOwn(call1.params._meta, DELIVERED_DOCUMENTS_META), false, 'the client\'s key is dropped; a first runtime is offered nothing');
  withDocuments(first, call1, ['CORE', 'B1', 'state'], DIGESTS);
  const delivered = (await js1.response).result;
  assert.deepEqual(delivered.content.map(c => c.text), ['CORE', 'B1', 'state'], 'the first delivery is unchanged');
  assert.equal(Object.hasOwn(delivered._meta, DOCUMENTS_META), false, 'the host\'s report stays with the connection');
  const js2 = h.client.call('js', {code: 'same runtime'});
  const call2 = await jsCall(first, 'same runtime');
  assert.equal(Object.hasOwn(call2.params._meta, DELIVERED_DOCUMENTS_META), false, 'within one runtime a kernel reset delivers them again, as the vendor\'s host does');
  first.text(call2, 'two');
  await js2.response;
  await idleStop(h, first, 1);

  const js3 = h.client.call('js', {code: 'after the restart'});
  await until('launch 2', () => h.runtimes.length === 2);
  const second = h.runtimes[1];
  const call3 = await second.nextCall('js');
  assert.deepEqual(call3.params._meta[DELIVERED_DOCUMENTS_META], DIGESTS, 'the earlier runtime\'s documents, by digest');
  second.text(call3, 'state');
  const notice = 'cua: the runtime restarted after 1 min idle, so its in-memory state and bound handles (variables, apps, tabs) are gone: rebind what you need with '
    + 'cua.getApp(...). cua\'s API document is unchanged and is not repeated here; to read it again, run: await cua.rewriteDocumentation()';
  assert.equal(withheldNotice(60_000, ['computer']), notice);
  assert.deepEqual((await js3.response).result.content.map(c => c.text), [notice, 'state'], 'one line, no document');
  // Asked for again, the document comes back and is delivered by this runtime; later calls still offer the earlier ones.
  const js4 = h.client.call('js', {code: 'await cua.rewriteDocumentation()'});
  const call4 = await jsCall(second, 'await cua.rewriteDocumentation()');
  assert.deepEqual(call4.params._meta[DELIVERED_DOCUMENTS_META], DIGESTS);
  withDocuments(second, call4, ['CORE'], {'cua.core': 'core-digest'});
  assert.deepEqual((await js4.response).result.content.map(c => c.text), ['CORE'], 'no notice twice');
  const js5 = h.client.call('js_reset', {});
  const call5 = await second.nextCall('js_reset');
  assert.deepEqual(call5.params._meta[DELIVERED_DOCUMENTS_META], DIGESTS, 'a reset of the restarted runtime keeps withholding them');
  second.text(call5, 'js kernel reset');
  await js5.response;
  await idleStop(h, second, 2);

  // A js_reset that opens a runtime says so too, and a browser connection is told to rebind its tabs.
  const js6 = h.client.call('js_reset', {});
  await until('launch 3', () => h.runtimes.length === 3);
  h.runtimes[2].text(await h.runtimes[2].nextCall('js_reset'), 'js kernel reset');
  assert.equal((await js6.response).result.content[0].text, notice);
  await idleStop(h, h.runtimes[2], 3);

  // A failing first cell that selected a new browser holds back only that browser's document: the one line still names the call.
  const js7 = h.client.call('js', {code: 'select and fail'});
  await until('launch 4', () => h.runtimes.length === 4);
  h.runtimes[3].reply(await h.runtimes[3].nextCall('js'), {content: [{type: 'text', text: 'boom'}, {type: 'text', text: DEFERRED_DOCUMENTS_SENTENCE}], isError: true});
  assert.deepEqual((await js7.response).result.content.map(c => c.text), [notice, 'boom', DEFERRED_DOCUMENTS_SENTENCE]);
  assert.match(withheldNotice(90_000, ['computer', 'browser']), /^cua: the runtime restarted after 90 s idle, .* with cua\.getApp\(\.\.\.\) or cua\.getTab\(\.\.\.\)\. /);
});

test('a restart before any successful delivery offers nothing and the document still arrives; a document the restarted runtime writes anyway keeps the notice that points below', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js1 = h.client.call('js', {code: 'fails'});
  await until('launch 1', () => h.runtimes.length === 1);
  const [first] = h.runtimes;
  // An error delivers nothing, whatever it reports.
  first.reply(await first.nextCall('js'), {content: [{type: 'text', text: 'boom'}, {type: 'text', text: DEFERRED_DOCUMENTS_SENTENCE}], isError: true,
    _meta: {[DOCUMENTS_META]: {'cua.core': 'core-digest'}}});
  assert.equal((await js1.response).result.isError, true);
  await idleStop(h, first, 1);
  const js2 = h.client.call('js', {code: 'again'});
  await until('launch 2', () => h.runtimes.length === 2);
  const second = h.runtimes[1];
  const call2 = await second.nextCall('js');
  assert.equal(Object.hasOwn(call2.params._meta, DELIVERED_DOCUMENTS_META), false, 'nothing was delivered');
  withDocuments(second, call2, ['CORE', 'ok'], {'cua.core': 'core-digest'});
  const below = 'cua: the runtime was stopped after 1 min without a tool call and has restarted for this call. Its REPL state is gone '
    + '(variables, app handles, browser tabs and anything bound to them): rebind what you need from the API document below.';
  assert.deepEqual((await js2.response).result.content.map(c => c.text), [below, 'CORE', 'ok']);
  await idleStop(h, second, 2);
  // Offered, but written anyway (its text changed): the notice points below.
  const js3 = h.client.call('js', {code: 'third'});
  await until('launch 3', () => h.runtimes.length === 3);
  const third = h.runtimes[2];
  const call3 = await third.nextCall('js');
  assert.deepEqual(call3.params._meta[DELIVERED_DOCUMENTS_META], {'cua.core': 'core-digest'});
  withDocuments(third, call3, ['NEW CORE', 'ok'], {'cua.core': 'new-digest'});
  assert.deepEqual((await js3.response).result.content.map(c => c.text), [below, 'NEW CORE', 'ok']);
});

// #708: the element index floors outlive the runtime. cua's engine service reports each app's next index; the connection
// keeps the highest and offers them to every later call, so a service that starts over numbers on from them.
test('the index floors a result reports are kept per app, never lowered, offered to every later call and to the runtime after an idle stop', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const A = '/System/Applications/Calculator.app', B = '/System/Applications/TextEdit.app';
  // A client cannot set them: its key never reaches the runtime.
  const js1 = h.client.call('js', {code: 'first'}, {meta: {[INDEX_FLOORS_META]: {[A]: 1}}});
  await until('launch 1', () => h.runtimes.length === 1);
  const [first] = h.runtimes;
  const call1 = await first.nextCall('js');
  assert.equal(Object.hasOwn(call1.params._meta, INDEX_FLOORS_META), false, 'nothing yet, and the client\'s key is dropped');
  first.reply(call1, {content: [{type: 'text', text: 'state'}], isError: false, _meta: {[INDEX_FLOORS_META]: {[A]: 40}, 'cua/nativeEngine': {engine: 'cua'}}});
  const one = (await js1.response).result;
  assert.equal(Object.hasOwn(one._meta, INDEX_FLOORS_META), false, 'the service\'s report stays with the connection');
  assert.deepEqual(one._meta['cua/nativeEngine'], {engine: 'cua'});
  // An error's report counts too (indexes were shown before the cell failed); a lower or malformed one lowers nothing.
  const js2 = h.client.call('js', {code: 'second'});
  const call2 = await jsCall(first, 'second');
  assert.deepEqual(call2.params._meta[INDEX_FLOORS_META], {[A]: 40});
  first.reply(call2, {content: [{type: 'text', text: 'boom'}], isError: true, _meta: {[INDEX_FLOORS_META]: {[A]: 12, [B]: 7, '/x': -1, '/y': 'z'}}});
  await js2.response;
  await idleStop(h, first, 1);

  const js3 = h.client.call('js', {code: 'after the restart'});
  await until('launch 2', () => h.runtimes.length === 2);
  const second = h.runtimes[1];
  const call3 = await second.nextCall('js');
  assert.deepEqual(call3.params._meta[INDEX_FLOORS_META], {[A]: 40, [B]: 7}, 'the restarted runtime\'s service numbers on from them');
  // A call queued behind another carries what that one reported: the floors are kept before the next call goes out.
  const js4 = h.client.call('js', {code: 'queued'});
  second.reply(call3, {content: [{type: 'text', text: 'state'}], isError: false, _meta: {[INDEX_FLOORS_META]: {[A]: 52}}});
  const call4 = await jsCall(second, 'queued');
  assert.deepEqual(call4.params._meta[INDEX_FLOORS_META], {[A]: 52, [B]: 7});
  second.text(call4, 'ok');
  await Promise.all([js3.response, js4.response]);
});

test('a call that races the idle stop, during its completion or its teardown, waits and runs on a fresh runtime; the dying one is never heard from', async t => {
  const h = idleHarness();
  t.after(async () => { h.client.eof(); await h.server.closed; });
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'first'});
  await until('the launch', () => h.runtimes.length === 1);
  const [dying] = h.runtimes;
  await answer(dying, 'js', 'first');
  await js.response;
  const release = dying.holdTeardown();

  h.clock.fire();
  const completion = await dying.nextCall('turn_ended');
  const duringCompletion = h.client.call('js', {code: 'during completion'});
  dying.text(completion, '{}');
  await until('the teardown', () => dying.terminations.length === 1);
  const duringTeardown = h.client.call('js_reset');
  dying.emit({jsonrpc: '2.0', id: 'late', method: 'elicitation/create', params: {}});
  dying.exit({code: 0, signal: null});
  await tick(20);
  assert.equal(h.runtimes.length, 1, 'no launch while the old runtime is stopping');
  assert.equal(dying.calls('js').length, 1, 'the dying runtime got no new work');
  assert.equal(h.client.responsesFor(duringCompletion.id).length + h.client.responsesFor(duringTeardown.id).length, 0, 'both wait');

  release();
  await until('the relaunch', () => h.runtimes.length === 2);
  const fresh = h.runtimes[1];
  await answer(fresh, 'js', 'fresh');
  const first = await duringCompletion.response;
  assert.match(textOf(first), /^cua: the runtime was stopped after 1 min without a tool call and has restarted for this call\.[^\n]*\nfresh$/);
  fresh.text(await fresh.nextCall('js_reset'), 'reset');
  assert.equal(textOf(await duringTeardown.response), 'reset', 'the notice goes once');
  assert.equal(h.client.frames.some(m => m.id === 'late'), false, 'the dying runtime\'s request never reached the client');
  assert.equal(h.server.state, 'active', 'the connection stays, a new task open');
  assert.equal(h.stops(), 1);
  assert.deepEqual(h.diagnostics, ['runtime stopped after 1 min idle']);
  assert.deepEqual(dying.terminations, [{budgetMs: 150}]);
});

test('a held js/js_reset blocks devices_use during idle teardown; a held end_task alone does not', async t => {
  for (const name of ['js', 'js_reset', 'end_task']) await t.test(name, async t => {
    let opens = 0;
    const devices = {open: async device => {
      assert.equal(device, 'other');
      opens++;
      return {initializeResult: {}, request: async () => ({result: {tools: []}}), close: async () => {}};
    }};
    const h = idleHarness({devices});
    let release;
    t.after(async () => { release?.(); h.client.eof(); await h.server.closed; });
    await h.client.request('initialize', INIT).response;
    const first = h.client.call('js', {code: 'first'});
    await until('the launch', () => h.runtimes.length === 1);
    const [dying] = h.runtimes;
    await answer(dying, 'js', 'first');
    await first.response;
    release = dying.holdTeardown();
    h.clock.fire();
    await answer(dying, 'turn_ended', '{}');
    await until('the teardown', () => dying.terminations.length === 1);
    assert.equal(h.server.state, 'idle', 'the previous task is complete while teardown waits');

    const held = h.client.call(name, name === 'js' ? {code: 'held'} : {});
    const switched = await h.client.call('devices_use', {device: 'other'}).response;
    if (name === 'end_task') {
      assert.equal(switched.result.structuredContent.status, 'ok');
      assert.equal(opens, 1, 'an end_task alone does not keep the local task open');
    } else {
      assert.equal(switched.result.structuredContent.code, 'task_open');
      assert.equal(opens, 0, 'the target stays local while work is held');
    }
    assert.equal(h.client.responsesFor(held.id).length, 0, 'the held call is still waiting for teardown');
    release();
    if (name === 'end_task') {
      assert.deepEqual((await held.response).result.structuredContent, {status: 'noop', ended: false});
      assert.equal(h.runtimes.length, 1, 'no new runtime for a held end_task');
    } else {
      await until('the relaunch', () => h.runtimes.length === 2);
      await answer(h.runtimes[1], name, 'local');
      assert.match(textOf(await held.response), /\nlocal$/);
      const end = h.client.call('end_task');
      await answer(h.runtimes[1], 'turn_ended', '{}');
      await end.response;
    }
  });
});

test('a close during the idle stop refuses the call it held and confirms; an unconfirmed idle teardown makes the close code 1', async () => {
  const h = idleHarness();
  await h.client.request('initialize', INIT).response;
  const js = h.client.call('js', {code: 'x'});
  await until('the launch', () => h.runtimes.length === 1);
  const [dying] = h.runtimes;
  await answer(dying, 'js', 'x');
  await js.response;
  const release = dying.holdTeardown({confirmed: false, steps: ['eof', 'SIGTERM', 'SIGKILL'], reason: 'group still lists 1 process(es)'});
  h.clock.fire();
  await answer(dying, 'turn_ended', '{}');
  await until('the teardown', () => dying.terminations.length === 1);
  const held = h.client.call('js', {code: 'held'});
  h.client.eof();
  await tick(20);
  release();
  const closed = await h.server.closed;
  assert.match(textOf(await held.response), /connection_closing/);
  assert.equal(h.runtimes.length, 1, 'nothing relaunched for a closing connection');
  assert.equal(closed.code, 1);
  assert.ok(h.diagnostics.some(line => /^idle runtime teardown unconfirmed after eof, SIGTERM, SIGKILL: group still lists 1 process/.test(line)), h.diagnostics.join('\n'));
});

// #117's engine attestation through a real connection: a macOS computer session on the vendor engine gets the launch's
// attestation on every js result (the fake runtime sets none), and an explicit cua engine with no approved engine under
// the session's HOME is refused at the open, before anything launches (engine_not_installed).
test('a macOS computer session attests its engine on js results; CUA_NATIVE_ENGINE=cua without an approved engine is refused at the open', {skip: (!supported || process.platform !== 'darwin') && 'macOS computer sessions only'}, async t => {
  const home = fakeInstalledHome(t);
  const vendor = served(t, home, {env: {CUA_SHIM_SURFACES: 'computer'}});
  await vendor.request('initialize', INIT);
  const result = await vendor.call('js', {code: 'hello'});
  assert.deepEqual(result.result._meta['cua/nativeEngine'], {engine: 'vendor', version: null, build: release()});
  assert.equal(vendor.launches[0].nativeEngine.engine, 'vendor');
  assert.equal(await vendor.end(), 0, vendor.diagnostics.join('\n'));

  const user = scratch();
  t.after(user.cleanup);
  const launches = [];
  const input = new PassThrough();
  input.end();
  await assert.rejects(serve({home, env: {...process.env, HOME: user.dir, CUA_SHIM_SURFACES: 'computer', CUA_NATIVE_ENGINE: 'cua'}, input, output: new PassThrough(),
    prepareLaunch: launch => { launches.push(launch); return launch; }, diagnostics: () => {}}), {code: 'engine_not_installed', message: /cua install --engine/});
  assert.equal(launches.length, 0);
});

test('lazyRuntime finishes a message as it leaves for the runtime: a held one when the launch releases it (#493)', async () => {
  let stage = 'before the launch';
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const runtime = fakeUpstream();
  const upstream = lazyRuntime({start: async () => { await gate; stage = 'after the hellos'; return runtime; }, records: {read: () => RECORD, write: () => {}},
    outgoing: msg => (msg.method === 'tools/call' ? {...msg, params: {...msg.params, _meta: {...msg.params._meta, stage}}} : msg)});
  const h = harness({upstream});
  await h.client.request('initialize', INIT).response;
  const held = h.client.call('js', {code: 'held'});
  await tick(20);
  release();
  runtime.reply(await runtime.nextRequest('initialize'), RECORD.initialize);
  const first = await runtime.nextCall('js');
  assert.equal(first.params._meta.stage, 'after the hellos', 'stamped at release, not when it was held');
  runtime.text(first, 'held');
  await held.response;
  stage = 'running';
  const next = h.client.call('js', {code: 'next'});
  const second = await runtime.nextCall('js', {after: runtime.sent.indexOf(first) + 1});
  assert.equal(second.params._meta.stage, 'running');
  runtime.text(second, 'next');
  await next.response;
  h.client.eof();
  await h.server.closed;
});

test('a held call is delivered with its keys when the unreached-keys lookup throws; only that hint is left out (#493)', async t => {
  const dir = scratch();
  t.after(dir.cleanup);
  writeFileSync(join(dir.dir, 'file'), '');
  const home = join(dir.dir, 'file', 'home');   // resolving it throws ENOTDIR, as a home gone unresolvable mid-launch would
  const diagnostics = [];
  const stamp = browserKeysStamp({home, mawsKeys: () => ({maws: 'maws:app-1'}), launchPaths: () => '', diagnostics: line => diagnostics.push(line)});
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const runtime = fakeUpstream();
  const upstream = lazyRuntime({start: async () => { await gate; return runtime; }, records: {read: () => RECORD, write: () => {}}, outgoing: stamp});
  const h = harness({upstream});
  await h.client.request('initialize', INIT).response;
  const held = h.client.call('js', {code: 'held'});
  await tick(20);
  release();
  runtime.reply(await runtime.nextRequest('initialize'), RECORD.initialize);
  const call = await runtime.nextCall('js');
  assert.deepEqual(call.params.arguments, {code: 'held'});
  assert.deepEqual(call.params._meta['cua/browserKeys'], {maws: 'maws:app-1'});
  assert.equal(Object.hasOwn(call.params._meta, 'cua/browserKeysUnreached'), false);
  assert.match(diagnostics.join('\n'), /could not be told \(ENOTDIR\)/);
  runtime.text(call, 'held');
  assert.equal(textOf(await held.response), 'held');
  h.client.eof();
  await h.server.closed;
});
