// The sleep of an unused `cua serve` (src/mcp/sleep.mjs), as real processes on real pipes: what the waiter must keep
// (the pid, the streams, the client's handshake), what must keep a server awake, and how a sleeping one ends. The
// installed release runs the fake upstream (test/fixtures/installed-home.mjs), its handshake recorded.
import './helpers/scratch-home.mjs'; // first: the native engine's selection must not read the account's own settings
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {REPO, userHomeBeside} from './fixtures/runtime-fixture.mjs';
import {fakeInstalledHome, installedHomeSupported} from './fixtures/installed-home.mjs';
import {tick} from './fixtures/mcp-harness.mjs';
import {handshakeRecords} from '../src/mcp/lazy-runtime.mjs';
import {sleepAfterFrom} from '../src/mcp/sleep.mjs';
import {homeLayout} from '../src/runtime/layout.mjs';
import {loadPins, selectPin} from '../src/runtime/manifest.mjs';
import {hostIdentity} from '../src/repl-host/identity.mjs';

// The scratch install answers for the vendor host, macOS only; the waiter itself is the same everywhere.
const skip = !(process.platform === 'darwin' && installedHomeSupported) ? 'needs the macOS scratch install'
  : typeof process.execve !== 'function' ? 'this Node has no process.execve' : false;
const INIT = {protocolVersion: '2025-06-18', capabilities: {elicitation: {}}, clientInfo: {name: 'sleep-e2e', version: '0'}};

function start(t, {env = {}, cwd} = {}) {
  const home = fakeInstalledHome(t);
  const {release} = selectPin(loadPins());
  handshakeRecords({dir: join(homeLayout(home).handshake, release), surfaces: ['computer'], host: hostIdentity({host: 'vendor', release})}).write(INIT.protocolVersion, {
    initialize: {protocolVersion: INIT.protocolVersion, capabilities: {tools: {}}, serverInfo: {name: 'recorded', version: '0'}},
    tools: {tools: [{name: 'js', description: 'Recorded js.', inputSchema: {type: 'object'}}]},
  });
  const proc = spawn(process.execPath, ['--disable-sigusr1', join(REPO, 'cua-shim.mjs')], {cwd, stdio: ['pipe', 'pipe', 'pipe'],
    env: {...process.env, CUA_HOME: home, HOME: userHomeBeside(home), CUA_SHIM_SECRETS: 'off', CUA_SERVE_SLEEP_MS: '300', ...env}});
  t.after(() => { proc.kill('SIGKILL'); });
  let stderr = '';
  proc.stderr.on('data', d => { stderr += d; });
  const frames = [];
  createInterface({input: proc.stdout}).on('line', line => frames.push(JSON.parse(line)));
  const exit = new Promise(resolve => proc.on('exit', (code, signal) => resolve({code, signal})));
  const until = async (what, probe) => {
    for (let i = 0; i < 1200; i++) { const found = probe(); if (found) return found; await tick(25); }
    throw new Error(`${what} never happened; stderr: ${stderr}`);
  };
  let id = 0;
  const reply = n => until(`the reply to ${n}`, () => frames.find(m => m.id === n));
  const line = (method, params) => JSON.stringify({jsonrpc: '2.0', id: ++id, method, params}) + '\n';
  const request = (method, params = {}) => { proc.stdin.write(line(method, params)); return reply(id); };
  const asleep = () => execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(proc.pid)], {encoding: 'utf8'}).startsWith('cua-serve-asleep');
  return {
    home, proc, exit, frames, line, reply, request, asleep,
    call: (name, args = {}) => request('tools/call', {name, arguments: args}),
    fallsAsleep: () => until('the sleep', asleep),
    async handshake() {
      const init = await request('initialize', INIT);
      proc.stdin.write(JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'}) + '\n');
      await request('tools/list');
      return init;
    },
    get stderr() { return stderr; },
    get lastId() { return id; },
  };
}

test('an unused server sleeps with nothing left behind, and the first call wakes it where it was', {skip}, async t => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'cua-sleep-')));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const server = start(t, {cwd, env: {PERL_UNICODE: 'SA'}});     // which would make perl's sysread fatal
  await server.handshake();
  await server.fallsAsleep();
  assert.deepEqual(readdirSync(join(server.home, 'run')), [], 'the unused connection was released');
  rmSync(cwd, {recursive: true});     // a session's worktree may go while its server sleeps

  // The call arrives in two writes, a multi-byte character split between them, as a pipe may deliver it.
  const bytes = Buffer.from(server.line('tools/call', {name: 'js', arguments: {code: 'wäke'}}));
  const cut = bytes.indexOf(0xc3) + 1;
  server.proc.stdin.write(bytes.subarray(0, cut));
  await tick(50);
  server.proc.stdin.write(bytes.subarray(cut));
  const first = await server.reply(server.lastId);
  assert.equal(JSON.parse(first.result.content[0].text).code, 'wäke');
  const received = readFileSync(join(server.home, 'state', 'codex', 'fake-upstream.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(e => e.received).map(e => e.received);
  assert.deepEqual(received.map(m => m.method), ['initialize', 'notifications/initialized', 'tools/call']);
  assert.deepEqual(received[0].params, INIT, 'the runtime gets the client\'s own initialize params');
  assert.equal(server.frames.filter(f => f.id === undefined || f.id === null).length, 0, 'the client saw no answer it did not ask for');

  await tick(1000);
  assert.equal(server.asleep(), false, 'a server that ran a tool stays');
  server.proc.stdin.end();
  assert.deepEqual(await server.exit, {code: 0, signal: null}, server.stderr);
  assert.deepEqual(readdirSync(join(server.home, 'run')), []);
});

test('a woken server with no call to run answers and sleeps again; a local tool keeps it awake', {skip}, async t => {
  const server = start(t);
  const init = await server.handshake();
  assert.equal(init.result.serverInfo.name, 'recorded');
  for (let round = 0; round < 2; round++) {
    await server.fallsAsleep();
    assert.deepEqual((await server.request('ping')).result, {});
  }
  assert.deepEqual((await server.request('tools/list')).result.tools.map(tool => tool.name), ['js', 'end_task', 'secrets_list', 'devices_list', 'devices_use']);
  assert.equal((await server.call('end_task')).result.structuredContent.status, 'noop');
  await tick(1000);
  assert.equal(server.asleep(), false);
  assert.equal(existsSync(join(server.home, 'state', 'codex', 'fake-upstream.jsonl')), false, 'no runtime was launched');
  server.proc.stdin.end();
  assert.deepEqual(await server.exit, {code: 0, signal: null}, server.stderr);
});

for (const how of ['eof', 'SIGTERM', 'SIGINT', 'SIGHUP']) {
  test(`a sleeping server ends clean on ${how}`, {skip}, async t => {
    const server = start(t);
    await server.handshake();
    await server.fallsAsleep();
    if (how === 'eof') server.proc.stdin.end(); else server.proc.kill(how);
    const ended = await server.exit;
    // A signal in the milliseconds before the waiter's handlers are in ends it by default; it holds nothing to clean up.
    if (ended.signal === null) assert.equal(ended.code, 0); else assert.equal(ended.signal, how);
    assert.equal(server.stderr, '');
    assert.deepEqual(readdirSync(join(server.home, 'run')), []);
  });
}

test('a server that cannot resume tells the call that woke it why', {skip}, async t => {
  const server = start(t);
  await server.handshake();
  await server.fallsAsleep();
  rmSync(join(server.home, 'current.json'));
  const answer = await server.call('js', {code: 'late'});
  assert.match(answer.error.message, /^cua: the server could not resume \(runtime_not_installed\): /);
  assert.equal((await server.exit).code, 1);
});

test('nothing sleeps with CUA_SERVE_SLEEP_MS=0, before the handshake, or in the middle of a line', {skip}, async t => {
  const never = start(t, {env: {CUA_SERVE_SLEEP_MS: '0'}});
  await never.handshake();
  const early = start(t);
  const half = start(t);
  await half.handshake();
  half.proc.stdin.write('{"jsonrpc":"2.0",');
  await tick(2000);
  assert.deepEqual([never, early, half].map(server => server.asleep()), [false, false, false]);
  half.proc.stdin.write('"id":"split","method":"ping"}\n');
  assert.deepEqual((await half.reply('split')).result, {});
  for (const server of [never, early, half]) {
    server.proc.stdin.end();
    assert.equal((await server.exit).code, 0, server.stderr);
  }
});

test('CUA_SERVE_SLEEP_MS is a whole number of milliseconds', () => {
  assert.equal(sleepAfterFrom({}), 30_000);
  assert.equal(sleepAfterFrom({CUA_SERVE_SLEEP_MS: '0'}), 0);
  assert.throws(() => sleepAfterFrom({CUA_SERVE_SLEEP_MS: '30s'}), {code: 'invalid_setting'});
});
