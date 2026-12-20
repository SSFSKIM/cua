// cua's native engine over its wire (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, M0's spike and M1a;
// Interfaces, EngineProtocol): the framing and its 8 MiB bound, ping, status, the deadline on receipt, shutdown and its
// busy refusal, the lock, the socket directory and the peer-policy setting, the element-token arguments, list_apps and
// resolve_app of running apps, against a debug build the test makes itself and runs directly under CUA_ENGINE_SOCKET.
// Nothing here may raise a permission dialog: no observation, capture, input, approve or keystroke probe, no request
// that reaches the Accessibility check, and no app is ever launched. The engine's pure logic (the walk, tokens and their
// re-fetch, width rule, settle loop, screenshot size, settings) is the Swift suite native-engine-units.
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {shortScratch} from './fixtures/runtime-fixture.mjs';
import {
  API_VERSION, MAX_FRAME, Wire, debugEngine, engineEnv, engineSkip, engineVersionFromSource, frame, startEngine,
} from './helpers/engine-wire.mjs';

const skip = engineSkip;
const finderRunning = !skip && spawnSync('pgrep', ['-x', 'Finder'], {stdio: 'ignore'}).status === 0;
const finderSkip = skip || (!finderRunning && 'Finder is not running in this session');

let bin;
before(() => { if (!skip) bin = debugEngine(); });

function scratchSocket(t, sub = '') {
  const dir = shortScratch('cua-eng-');
  t.after(dir.cleanup);
  return join(dir.dir, sub, 'engine.sock');
}

async function engine(t, sub) {
  const socket = scratchSocket(t, sub);
  const started = await startEngine(t, bin, {socket});
  const wire = await Wire.connect(socket);
  t.after(() => wire.close());
  return {...started, socket, wire};
}

const run = (args, env) => spawnSync(bin, args, {env: engineEnv(env), encoding: 'utf8', timeout: 15_000});

test('ping answers the server API version, the source\'s engine version and, unbundled, the build "unbundled"', {skip}, async t => {
  const {wire} = await engine(t);
  assert.deepEqual(await wire.result('ping', {clientApiVersion: API_VERSION}),
    {appOwnership: 1, nativeStop: 1, serverApiVersion: API_VERSION, engineVersion: engineVersionFromSource(), build: 'unbundled'});
  const refused = await wire.call('ping', {clientApiVersion: 'cua-engine-0'});
  assert.equal(refused.error.code, -10013);
  assert.equal(refused.error.errorName, 'incompatibleClientVersion');
  assert.match(refused.error.message, /cua-engine-0.*cua-engine-1/);
});

test('status reports the engine\'s identity and grants, and counts the connections other than the requester\'s', {skip}, async t => {
  const {wire, socket, child} = await engine(t);
  const status = await wire.result('status');
  assert.equal(status.engineVersion, engineVersionFromSource());
  assert.equal(status.build, 'unbundled');
  assert.equal(status.socket, socket);
  assert.equal(status.pid, child.pid);
  assert.equal(typeof status.bundlePath, 'string');
  for (const grant of ['accessibility', 'screenRecording', 'inputMonitoring', 'canPostHid']) assert.equal(typeof status[grant], 'boolean', grant);
  for (const gone of ['listenPreflight', 'postPreflight']) assert.equal(status[gone], undefined, gone);
  assert.equal(status.connections, 0);
  const other = await Wire.connect(socket);
  const third = await Wire.connect(socket);
  await other.result('ping', {clientApiVersion: API_VERSION});
  await third.result('ping', {clientApiVersion: API_VERSION});
  assert.equal((await wire.result('status')).connections, 2);
  other.close();
  third.close();
  await until(async () => (await wire.result('status')).connections === 0);
});

test('status names the other connections by their peer pid and session label (#237), and a closed one stops counting', {skip}, async t => {
  const {wire, socket} = await engine(t);
  assert.deepEqual((await wire.result('status')).holders, []);
  const session = await Wire.connect(socket);
  const unnamed = await Wire.connect(socket);
  await session.result('cursor', {label: 'MAWS', enabled: true});
  await unnamed.result('ping', {clientApiVersion: API_VERSION});
  const status = await wire.result('status');
  assert.equal(status.connections, 2);
  assert.deepEqual(status.holders, [{pid: process.pid, label: 'MAWS'}, {pid: process.pid, label: null}], 'the pid that connected: this test\'s');
  session.close();
  await until(async () => (await wire.result('status')).connections === 1);
  assert.deepEqual((await wire.result('status')).holders, [{pid: process.pid, label: null}]);
  unnamed.close();
});

test('framing: pipelined frames are answered in order, a frame split byte by byte is read whole, and errors keep the connection', {skip}, async t => {
  const {wire} = await engine(t);
  wire.write(Buffer.concat([
    frame({jsonrpc: '2.0', id: 11, method: 'ping', params: {clientApiVersion: API_VERSION}}),
    frame({jsonrpc: '2.0', id: 12, method: 'status', params: {}}),
  ]));
  assert.equal((await wire.next()).id, 11);
  assert.equal((await wire.next()).id, 12);

  const bytes = frame({jsonrpc: '2.0', id: 13, method: 'ping', params: {clientApiVersion: API_VERSION}});
  for (const byte of bytes) { wire.write(Buffer.from([byte])); await new Promise(resolve => setImmediate(resolve)); }
  assert.equal((await wire.next()).result.serverApiVersion, API_VERSION);

  wire.write(frame('{"jsonrpc":"2.0","id":14,'));
  const parse = await wire.next();
  assert.equal(parse.error.code, -32700);
  assert.equal(parse.id, null);
  const unknown = await wire.call('no_such_method');
  assert.equal(unknown.error.code, -32601);
  const missing = await wire.call('ping');
  assert.equal(missing.error.code, -32602, 'ping without clientApiVersion is invalid params');
  assert.equal((await wire.result('ping', {clientApiVersion: API_VERSION})).serverApiVersion, API_VERSION, 'still open');
});

test('framing: a frame of exactly 8 MiB is read, one byte more is refused and the connection closed', {skip}, async t => {
  const {wire} = await engine(t);
  const shell = {jsonrpc: '2.0', id: 21, method: 'ping', params: {clientApiVersion: API_VERSION, pad: ''}};
  const pad = 'x'.repeat(MAX_FRAME - Buffer.byteLength(JSON.stringify(shell)));
  const exact = Buffer.from(JSON.stringify({...shell, params: {...shell.params, pad}}), 'utf8');
  assert.equal(exact.length, MAX_FRAME);
  wire.write(frame(exact));
  const answered = await wire.next(30_000);
  assert.equal(answered.id, 21);
  assert.equal(answered.result.serverApiVersion, API_VERSION);

  const header = Buffer.alloc(4);
  header.writeUInt32LE(MAX_FRAME + 1, 0);
  wire.write(header);
  const refused = await wire.next();
  assert.equal(refused.error.code, -32600);
  assert.match(refused.error.message, /8388609.*8388608/);
  assert.equal(await wire.next(), null, 'closed after the refusal');
});

test('execute refuses an unknown method by name with -10005; every facade method is implemented', {skip}, async t => {
  const {wire} = await engine(t);
  const unknown = await wire.execute('no_such_method');
  assert.equal(unknown.error.code, -10005);
  assert.equal(unknown.error.errorName, 'unknownMethod');
  // scroll reaches its own argument check (it answered notImplemented before M2a.2); nothing is posted.
  const scroll = await wire.execute('scroll', {app: 'com.apple.finder', direction: 'down', pages: 0});
  assert.equal(scroll.error.code, -10005);
  assert.equal(scroll.error.errorName, 'invalidScrollPages');
  const noApp = await wire.execute('resolve_app', {});
  assert.equal(noApp.error.code, -10005);
  assert.equal(noApp.error.errorName, 'invalidArguments');
});

test('an execute whose deadline has already passed on receipt is refused with the vendor\'s -32001 before dispatch', {skip}, async t => {
  const {wire} = await engine(t);
  for (const params of [{method: 'list_apps', args: {}}, {method: 'no_such_method'}, {}]) {
    const late = await wire.call('execute', {...params, deadlineUnixMilliseconds: Date.now() - 1});
    assert.equal(late.error.code, -32001, JSON.stringify(params));
    assert.equal(late.error.errorName, 'deadlineExceeded');
    assert.equal(late.error.message, 'Request deadline exceeded');
  }
  assert.ok(Array.isArray((await wire.call('execute', {method: 'list_apps', args: {}, deadlineUnixMilliseconds: Date.now() + 60_000})).result));
});

test('the input methods validate their arguments and resolve the app without posting anything', {skip}, async t => {
  const {wire} = await engine(t);
  const noSuch = {app: 'io.github.ssfskim.cua.engine-test.no-such-app'};
  // The app is resolved and checked first (every app-scoped method), then malformed arguments are refused by name.
  for (const [method, args, name, lineage] of [
    ['click', {app: 'com.apple.finder'}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', x: 1}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', element_index: 0}, 'invalidArguments'],  // the facade's index never reaches the engine
    ['click', {app: 'com.apple.finder', element: 't0'}, 'invalidArguments'],  // a token without its lineage
    ['click', {app: 'com.apple.finder', element: 0}, 'invalidArguments'],  // not a token
    ['click', {app: 'com.apple.finder', element: '0'}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', x: 1, y: 2, mouse_button: 'sideways'}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', x: 1, y: 2, click_count: 0}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', x: 1, y: 2, spikeRoute: '9'}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', x: 1, y: 2, spikeRoute: '2p'}, 'invalidArguments'],  // route 2′ is spelled "2'"
    ['click', {app: 'com.apple.finder', x: 1, y: 2, spikeRoute: '1'}, 'invalidArguments'],  // route 1 needs an element
    ['press_key', {app: 'com.apple.finder'}, 'invalidArguments'],
    ['press_key', {app: 'com.apple.finder', key: 'Ctrl'}, 'invalidKey'],  // the vendor's code has no such alias (F §6.4)
    ['type_text', {app: 'com.apple.finder'}, 'invalidArguments'],
    ['set_value', {app: 'com.apple.finder', element: 't0'}, 'invalidArguments', 'Labc'],  // no value
    ['set_value', {app: 'com.apple.finder', value: 'v'}, 'invalidArguments'],  // no element
    ['select_text', {app: 'com.apple.finder', element: 't0', text: 'a', selection_type: 'cursorAfter'}, 'invalidArguments', 'Labc'],
    ['perform_secondary_action', {app: 'com.apple.finder', element: 't0'}, 'invalidArguments', 'Labc'],  // no action
    ['scroll', {app: 'com.apple.finder', direction: 'sideways'}, 'invalidArguments'],
    ['scroll', {app: 'com.apple.finder', direction: 'up', pages: -1}, 'invalidScrollPages'],
    ['drag', {app: 'com.apple.finder', from_x: 1, from_y: 2, to_x: 3}, 'invalidArguments'],
    ['click', {app: 'com.apple.finder', element: 't0', x: 1, y: 2}, 'invalidArguments', 'Labc'],
    ['click', {app: 'com.apple.finder', element: 't0'}, 'invalidArguments', ''],
  ]) {
    const answer = await wire.call('execute', {method, args, deadlineUnixMilliseconds: Date.now() + 120_000, ...(lineage === undefined ? {} : {lineage})});
    assert.equal(answer.error?.errorName, name, `${method} ${JSON.stringify(args)} ${lineage}`);
  }
  // Well-formed requests resolve the app and fail on it; from there on every error carries the input meta. The
  // forced route arrives as the JSON string the harness sends, so its parse is proven by reaching the app resolution.
  for (const [method, args, lineage] of [
    ['click', {...noSuch, x: 1, y: 2}],
    ['click', {...noSuch, x: 1, y: 2, spikeRoute: '3'}],
    ['click', {...noSuch, x: 1, y: 2, spikeRoute: "2'"}],
    ['click', {...noSuch, element: 't0', spikeRoute: "2'"}, 'Labc'],
    ['press_key', {...noSuch, key: 'Return', spikeRoute: "2'"}],
    ['type_text', {...noSuch, text: 'x', spikeRoute: "2'"}],
    ['press_key', {...noSuch, key: 'Return'}],
    ['press_key', {...noSuch, key: 'Return', spikeRoute: '2'}],
    ['type_text', {...noSuch, text: 'x'}],
    ['set_value', {...noSuch, element: 't0', value: 'v'}, 'Labc'],
    ['select_text', {...noSuch, element: 't0', text: 'x'}, 'Labc'],
    ['perform_secondary_action', {...noSuch, element: 't0', action: 'Raise'}, 'Labc'],
    ['scroll', {...noSuch, direction: 'down'}],
    ['drag', {...noSuch, from_x: 1, from_y: 2, to_x: 3, to_y: 4}],
  ]) {
    const answer = await wire.call('execute', {method, args, deadlineUnixMilliseconds: Date.now() + 120_000, ...(lineage ? {lineage} : {})});
    assert.equal(answer.error?.code, -10010, method);
    assert.equal(answer.error.errorName, 'invalidApp', method);
    const meta = answer.error.meta;
    assert.equal(meta.inputRoute, null, method);
    assert.equal(meta.startedAt, null, method);
    assert.equal(meta.endedAt, null, method);
    assert.equal(typeof meta.receivedAt, 'number', method);
    assert.equal(typeof meta.hidIdleMs, 'number', method);
  }
});

test('the spike\'s probe_tap and probe_spike methods are gone: method not found', {skip}, async t => {
  const {wire} = await engine(t);
  for (const method of ['probe_tap', 'probe_spike']) {
    const answer = await wire.call(method, {op: 'stop'});
    assert.equal(answer.error?.code, -32601, method);
  }
});

test('a concealed paste is refused as concealedInputUnavailable, and malformed pastes by name, with the input meta, nothing posted', {skip: finderSkip}, async t => {
  // Only refusals: a well-formed paste would write this Mac's pasteboard and post ⌘V. Finder only has to resolve.
  const {wire} = await engine(t);
  const concealed = await wire.execute('paste', {app: 'com.apple.finder', text: 'x', format: 'text', concealed: true});
  assert.equal(concealed.error?.errorName, 'concealedInputUnavailable');
  assert.match(concealed.error.message, /^Nothing was entered/);
  assert.doesNotMatch(concealed.error.message, /\bx\b/, 'never the value');
  assert.equal(concealed.error.meta.inputRoute, null);
  assert.equal(concealed.error.meta.startedAt, null);
  for (const args of [{text: 'x', format: 'rtf'}, {format: 'text'}, {text: 3}]) {
    const refused = await wire.execute('paste', {app: 'com.apple.finder', ...args});
    assert.equal(refused.error?.errorName, 'invalidArguments', JSON.stringify(args));
    assert.equal(refused.error.meta.startedAt, null);
    assert.equal(typeof refused.error.meta.receivedAt, 'number');
  }
});

test('every app-scoped execute refuses a forbidden app, by bundle id or by path, before its method runs', {skip}, async t => {
  // Only methods whose bodies post nothing in this build: a refusal that failed here could at worst answer
  // notImplemented. get_app_state takes the same dispatch path but would really observe, so it is not called.
  const {wire} = await engine(t);
  const keychainPath = ['/System/Library/CoreServices/Applications/Keychain Access.app', '/System/Applications/Utilities/Keychain Access.app'].find(existsSync);
  for (const app of ['com.apple.keychainaccess', ...(keychainPath ? [keychainPath] : [])]) {
    for (const [method, args] of [['click', {element: 't0'}], ['press_key', {key: 'Return'}], ['type_text', {text: 'x'}], ['scroll', {direction: 'down'}]]) {
      const answer = await wire.execute(method, {app, ...args});
      assert.equal(answer.error?.errorName, 'appNotAllowed', `${method} on ${app}: ${JSON.stringify(answer.error)}`);
      assert.equal(answer.error.code, -10006);
    }
  }
});

test('list_apps lists running regular apps in the facade\'s row shape; resolve_app finds Finder by bundle id, name, path and pid and records its use', {skip: finderSkip}, async t => {
  const {wire, socket} = await engine(t);
  const listed = (await wire.execute('list_apps')).result;
  assert.ok(Array.isArray(listed));
  const finderRow = listed.find(row => row.id === 'com.apple.finder');
  assert.ok(finderRow, 'Finder is listed');
  assert.equal(finderRow.isRunning, true);
  assert.equal(typeof finderRow.displayName, 'string');
  assert.equal(finderRow.useCount, undefined, 'never resolved by this engine yet');
  for (const row of listed) assert.deepEqual(Object.keys(row).filter(key => !['id', 'displayName', 'isRunning', 'lastUsedDate', 'useCount', 'windowsOnScreen'].includes(key)), []);
  // #659: a running app's row counts the windows the window server shows of it now.
  for (const row of listed) assert.equal(Number.isInteger(row.windowsOnScreen) && row.windowsOnScreen >= 0, row.isRunning, row.id);

  const byId = (await wire.execute('resolve_app', {app: 'com.apple.finder'})).result;
  assert.equal(byId.bundleIdentifier, 'com.apple.finder');
  assert.equal(byId.isRunning, true);
  assert.equal(typeof byId.pid, 'number');
  assert.match(byId.resolvedProcess, new RegExp(`^${byId.pid}:[0-9]+$`));
  assert.match(byId.appPath, /\/Finder\.app$/);
  assert.equal(typeof byId.displayName, 'string');
  assert.deepEqual((await wire.execute('resolve_app', {app: byId.displayName})).result, byId);
  assert.deepEqual((await wire.execute('resolve_app', {app: byId.appPath})).result, byId);
  assert.deepEqual((await wire.execute('resolve_app', {pid: byId.pid})).result, byId);

  // A flake of this count was seen once in a full run (task-1 report); the message carries what it needs to diagnose one.
  const usageText = readFileSync(join(socket, '..', 'usage.json'), 'utf8');
  const usage = JSON.parse(usageText);
  const again = (await wire.execute('list_apps')).result.find(row => row.id === 'com.apple.finder');
  const evidence = `usage.json ${usageText}; list_apps row ${JSON.stringify(again)}; socket ${socket}`;
  assert.equal(usage.apps['com.apple.finder'].useCount, 4, evidence);
  assert.equal(again.useCount, 4, evidence);
  assert.ok(!Number.isNaN(Date.parse(again.lastUsedDate)));
});

test('resolve_app refuses an unknown app as invalidApp, a forbidden one as appNotAllowed, an unknown pid as runningApplicationNotFound, without launching anything', {skip}, async t => {
  const {wire} = await engine(t);
  // Twice each: the engine caches resolutions, and a refusal must answer the same the second time.
  for (const round of [1, 2]) {
    const unknown = await wire.execute('resolve_app', {app: 'io.github.ssfskim.cua.engine-test.no-such-app'});
    assert.equal(unknown.error.code, -10010, `round ${round}`);
    assert.equal(unknown.error.errorName, 'invalidApp');
    const forbidden = await wire.execute('resolve_app', {app: 'com.apple.keychainaccess'});
    assert.equal(forbidden.error.code, -10006, `round ${round}`);
    assert.equal(forbidden.error.errorName, 'appNotAllowed');
    assert.equal(forbidden.error.message, "Computer Use is not allowed to use the app 'com.apple.keychainaccess' for safety reasons.");
  }
  const gone = await wire.execute('resolve_app', {pid: 999_999});
  assert.equal(gone.error.code, -10007);
  assert.equal(gone.error.errorName, 'runningApplicationNotFound');
});

test('shutdown is refused as busy while another connection is open, then answers and exits, removing its socket', {skip}, async t => {
  const {wire, socket, exited} = await engine(t);
  const other = await Wire.connect(socket);
  await other.result('ping', {clientApiVersion: API_VERSION});
  const busy = await wire.call('shutdown');
  assert.equal(busy.error.errorName, 'busy');
  assert.equal(busy.error.connections, 1);
  other.close();
  await until(async () => (await wire.result('status')).connections === 0);
  assert.deepEqual(await wire.result('shutdown'), {});
  assert.deepEqual(await exited, {code: 0, signal: null});
  assert.equal(existsSync(socket), false, 'the socket is removed');
});

test('a second engine on the same socket loses the lock and exits, leaving the first serving', {skip}, async t => {
  const {wire, socket} = await engine(t);
  const second = spawn(bin, [], {env: engineEnv({CUA_ENGINE_SOCKET: socket}), stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = '';
  second.stderr.on('data', chunk => { stderr += chunk; });
  // 'close', not 'exit': 'exit' may come before the stderr pipe is read to its end (#444).
  const code = await new Promise(resolve => second.once('close', resolve));
  assert.equal(code, 75);
  assert.match(stderr, /engine\.lock/);
  assert.equal((await wire.result('ping', {clientApiVersion: API_VERSION})).serverApiVersion, API_VERSION);
});

test('an engine that finds another server answering at its socket exits rather than replacing it', {skip}, async t => {
  const socket = scratchSocket(t, 'live');
  mkdirSync(join(socket, '..'), {recursive: true, mode: 0o700});
  const squatter = createServer(connection => connection.end());
  await new Promise(resolve => squatter.listen(socket, resolve));
  t.after(() => squatter.close());
  const result = run([], {CUA_ENGINE_SOCKET: socket});
  assert.equal(result.status, 75);
  assert.match(result.stderr, /live socket found/);
  assert.ok(statSync(socket).isSocket(), 'the other server\'s socket is left in place');
});

test('the engine creates its socket directory with mode 0700', {skip}, async t => {
  const {socket} = await engine(t, 'engine-dir');
  assert.equal(statSync(join(socket, '..')).mode & 0o777, 0o700);
  assert.ok(statSync(socket).isSocket());
});

test('at its start, before it serves, the engine drops a dead engine\'s enablement record entry whose process is gone and skips a malformed one (#293)', {skip}, async t => {
  // Two reaped pids: the target and the engine that recorded it are both gone, so nothing is written to any process.
  const gone = () => spawnSync('/usr/bin/true').pid;
  const socket = scratchSocket(t, 'record');
  const folder = join(socket, '..', 'enablement');
  mkdirSync(folder, {recursive: true, mode: 0o700});
  const target = gone();
  const entry = join(folder, `${target}-1.json`);
  writeFileSync(entry, JSON.stringify({pid: target, start: 1, attribute: 'AXEnhancedUserInterface', ownerPid: gone(), ownerStart: 2}));
  const malformed = join(folder, '3-3.json');
  writeFileSync(malformed, '{"pid": 3');
  // Enough entries that a restore run after the socket was bound would still be at work when it first answers.
  const owner = gone();
  for (let i = 0; i < 4000; i++) {
    writeFileSync(join(folder, `${target}-${10 + i}.json`), JSON.stringify({pid: target, start: 10 + i, attribute: 'AXEnhancedUserInterface', ownerPid: owner, ownerStart: 2}));
  }
  const {stderr} = await startEngine(t, bin, {socket});
  assert.deepEqual(readdirSync(folder), ['3-3.json'], 'every entry dropped before the socket answered; the malformed one kept');
  assert.equal(existsSync(entry), false);
  assert.equal(existsSync(malformed), true, 'skipped, not fatal');
  assert.match(stderr(), /enablement record: 3-3\.json is unreadable or malformed; skipped/);
});

test('the peerPolicy setting: absent or "uid" serves, any other value or an unreadable settings file stops the engine at start, naming it', {skip}, async t => {
  const home = shortScratch('cua-eng-home-');
  t.after(home.cleanup);
  const settings = join(home.dir, '.config', 'cua', 'engine.json');
  mkdirSync(join(settings, '..'), {recursive: true});
  for (const [content, serves] of [[null, true], ['{"signingIdentity": "X", "routes": {}}', true], ['{"peerPolicy": "uid"}', true],
    ['{"peerPolicy": "ancestor"}', false], ['{"peerPolicy": 1}', false], ['not json', false]]) {
    if (content === null) rmSync(settings, {force: true}); else writeFileSync(settings, content);
    const socket = scratchSocket(t, 'policy');
    if (serves) {
      const {child} = await startEngine(t, bin, {socket, env: {HOME: home.dir}});
      const wire = await Wire.connect(socket);
      assert.equal((await wire.result('ping', {clientApiVersion: API_VERSION})).serverApiVersion, API_VERSION, String(content));
      wire.close();
      child.kill('SIGTERM');
      await new Promise(resolve => child.once('exit', resolve));
    } else {
      const result = run([], {CUA_ENGINE_SOCKET: socket, HOME: home.dir});
      assert.equal(result.status, 78, `${content}: ${result.stderr}`);
      assert.match(result.stderr, content === 'not json' ? /engine\.json is not a JSON object/ : /peerPolicy in .*engine\.json must be "uid"/);
      assert.equal(existsSync(socket), false, 'nothing bound');
      assert.equal(existsSync(join(socket, '..', 'engine.lock')), false, 'the lock never taken');
    }
  }
});

test('unbundled without CUA_ENGINE_SOCKET the engine refuses to choose a socket and exits 64', {skip}, () => {
  const result = run([]);
  assert.equal(result.status, 64);
  assert.match(result.stderr, /CUA_ENGINE_SOCKET/);
});

test('--probe input-source current prints the active input source without changing it', {skip}, () => {
  const result = run(['--probe', 'input-source', 'current']);
  assert.equal(result.status, 0, result.stderr);
  const source = JSON.parse(result.stdout);
  assert.equal(typeof source.id, 'string');
  assert.ok(source.id.length > 0);
  assert.equal(typeof source.keyboardLayout, 'boolean');
  assert.equal(typeof source.perContextInput, 'boolean');
});

async function until(check, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('condition not reached');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
