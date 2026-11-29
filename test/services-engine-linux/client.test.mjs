// cua's Linux service's engine client (src/services/engine/linux/client.mjs) against a fake cua-engine speaking the
// wire (../helpers/fake-linux-engine.mjs): the version check before the first request, the spawn with the device mode,
// the capability report read on every start, requests by id, the restart rule, an engine that exits or writes garbage.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {renameSync, symlinkSync} from 'node:fs';
import {MIN_ENGINE_VERSION, createEngineClient, engineVersionOf, isOlder} from '../../src/services/engine/linux/client.mjs';
import {fakeLinuxEngine} from '../helpers/fake-linux-engine.mjs';
import {ownInstaller} from '../../src/runtime/installer.mjs';

// The service's remedy: this cua's own installer by its absolute path, with --engine (F9; task 153).
const REMEDY = `run \`${ownInstaller().command} --engine\``;

const client = (t, engine, options = {}) => {
  const made = createEngineClient({path: engine.path, ...options});
  t.after(() => made.close());
  return made;
};

test('MIN_ENGINE_VERSION is 0.4.7 (#228); versions read from the --version line and compare numerically', () => {
  assert.equal(MIN_ENGINE_VERSION, '0.4.7');
  assert.equal(engineVersionOf('cua-engine 0.3.0 (9381f166e106)'), '0.3.0');
  assert.equal(engineVersionOf('cua-engine 1.12.4 (local)\n'), '1.12.4');
  for (const line of ['', 'sky_linux 0.3.0', 'cua-engine 0.3 (x)', 'cua-engine v0.3.0 (x)']) assert.equal(engineVersionOf(line), null, line);
  assert.equal(isOlder('0.2.9', '0.3.0'), true);
  assert.equal(isOlder('0.3.0', '0.3.0'), false);
  assert.equal(isOlder('0.10.0', '0.3.0'), false, 'numerically, not as text');
  assert.equal(isOlder('1.0.0', '0.3.0'), false);
});

test('an engine older than MIN_ENGINE_VERSION is refused before it is started, with the sentence naming the remedy', async t => {
  const engine = fakeLinuxEngine(t, {version: 'cua-engine 0.4.6 (61c97dda619f)'});
  const made = client(t, engine);
  await assert.rejects(made.request('list_windows', {}), {message: `cua-engine 0.4.6 is older than 0.4.7, which this cua needs; ${REMEDY}`});
  await assert.rejects(made.capabilities(), {message: /^cua-engine 0\.4\.6 is older than 0\.4\.7/});
  assert.deepEqual(engine.spawns(), [], 'no server was started');
});

test('the started server\'s own version is held to the minimum too: one swapped in after --version passed is ended before any request reaches it', async t => {
  // #228 (the whole-branch review, P2): `--version` and `server` are two executions of one path, so an install from an
  // older checkout can replace the file between them. The server then reports its real version in its capabilities,
  // and a request carrying `tree_wanted` would reach a parser that refuses it. The handshake is checked as well.
  for (const [reported, message] of [
    ['0.4.6', `cua-engine 0.4.6 is older than 0.4.7, which this cua needs; ${REMEDY}`],
    [undefined, `cua-engine at <path> reported no version this cua recognizes in its capabilities (undefined); ${REMEDY}`],
    ['v0.4.7', `cua-engine at <path> reported no version this cua recognizes in its capabilities ("v0.4.7"); ${REMEDY}`],
  ]) {
    const engine = fakeLinuxEngine(t, {version: 'cua-engine 0.4.7 (3944622deb44)', behaviour: `export function answer(command, input, ctx) {
      if (command === 'capabilities') return {output: {backend: 'x11', tree: 'at_spi', input: {background: true, desktop: true}, capture: {window: 'retained', desktop: true},
        text: {paste: 'verified', literal: true}, desktop: ctx.desktop, ${reported === undefined ? '' : `version: ${JSON.stringify(reported)}, `}build: 'swapped'}};
    }`});
    const made = client(t, engine);
    const expected = message.replace('<path>', engine.path);
    await Promise.all([
      assert.rejects(made.request('get_window_state', {window: {id: 7}, include_screenshot: true, tree_wanted: false}), {message: expected}, String(reported)),
      assert.rejects(made.request('list_windows', {}), {message: expected}, `${reported}: a request queued behind the start`),
    ]);
    await assert.rejects(made.capabilities(), {message: expected});
    assert.deepEqual(engine.requests().map(r => r.command), ['capabilities', 'capabilities'], `${reported}: only the handshakes were sent, one per start`);
  }
});

test('an engine whose version cannot be read, or that cannot run, is refused before anything is sent', async t => {
  const garbled = fakeLinuxEngine(t, {version: 'hello'});
  await assert.rejects(client(t, garbled).request('list_windows', {}), {message: `cua-engine at ${garbled.path} printed no version this cua recognizes ("hello"); ${REMEDY}`});
  assert.deepEqual(garbled.spawns(), []);
  const missing = `${garbled.dir}/absent`;
  await assert.rejects(client(t, {path: missing}).request('list_windows', {}), {message: `cua-engine at ${missing} could not be run (ENOENT); ${REMEDY}`});
});

test('the engine starts as `server --desktop <mode>`, answers its capabilities first, then requests by increasing id; output is the JSON value', async t => {
  const engine = fakeLinuxEngine(t);
  const made = client(t, engine, {desktop: 'dedicated'});
  const caps = await made.capabilities();
  assert.equal(caps.desktop, 'dedicated');
  assert.deepEqual(caps.input, {background: true, desktop: true});
  const [windows, handle, none] = await Promise.all([made.request('list_windows', {}), made.request('clipboard_read', {window: {id: 7}}), made.request('press_key', {key: 'a'})]);
  assert.equal(windows.length, 2);
  assert.equal(handle, 'handle-1');
  assert.equal(none, null);
  assert.deepEqual(engine.spawns().map(spawn => spawn.args), [['server', '--desktop', 'dedicated']]);
  assert.deepEqual(engine.requests().map(({id, command, input}) => [id, command, input]),
    [[1, 'capabilities', {}], [2, 'list_windows', {}], [3, 'clipboard_read', {window: {id: 7}}], [4, 'press_key', {key: 'a'}]]);
});

test('an error answer rejects with its sentence; an answer with no sentence names the command', async t => {
  const engine = fakeLinuxEngine(t, {behaviour: `export function answer(command) {
    if (command === 'click') return {error: 'Window 7 is unavailable.'};
    if (command === 'scroll') return {error: 42};
  }`});
  const made = client(t, engine);
  await assert.rejects(made.request('click', {}), {message: 'Window 7 is unavailable.'});
  await assert.rejects(made.request('scroll', {}), {message: 'cua-engine request failed: scroll'});
  assert.deepEqual(await made.request('list_windows', {}).then(windows => windows.length), 2, 'the engine is still the same process');
  assert.equal(engine.spawns().length, 1);
});

test('#604: a failure\'s input record rides on the error as its meta, as macOS\'s does, from an engine whose bytes the launch verified; an answer without one, or not a plain object, leaves none', async t => {
  const engine = fakeLinuxEngine(t, {behaviour: `export function answer(command, input) {
    if (command !== 'type_text') return;
    if (input.text === 'refused') return {error: 'window 9 is gone', meta: {beforeInput: true}};
    if (input.text === 'noticed') return {error: 'refused', meta: {beforeInput: true}, notice: 'Pending from your last drag'};
    if (input.text === 'typed') return {error: 'the paste could not be confirmed'};
    if (input.text === 'listed') return {error: 'odd', meta: [true]};
    if (input.text === 'null') return {error: 'odd', meta: null};
  }`});
  const made = client(t, engine, {sha256: engine.sha256()});
  const failure = async text => { try { await made.request('type_text', {window: {id: 7}, text}); } catch (error) { return error; } assert.fail(text); };
  const refused = await failure('refused');
  assert.equal(refused.message, 'window 9 is gone', 'the sentence is unchanged');
  assert.deepEqual(refused.meta, {beforeInput: true});
  const noticed = await failure('noticed');
  assert.equal(noticed.message, 'refused\nPending from your last drag');
  assert.deepEqual(noticed.meta, {beforeInput: true});
  for (const text of ['typed', 'listed', 'null']) assert.equal(Object.hasOwn(await failure(text), 'meta'), false, text);
});

// #604 fix waves 2 and 3: the record is carried only from an engine process whose executable, at its spawn, held the
// bytes the launch verified (`sha256`, CUA_ENGINE_SHA256). The file may be replaced between starts, and each start runs
// what is there; a start with other bytes, or with no digest or a malformed one, carries no record.
test('#604: the record rides only from a process whose spawn matched the verified digest, checked at every start', async t => {
  const behaviour = `export function answer(command) {
    if (command === 'type_text') return {error: 'refused before input', meta: {beforeInput: true}};
    if (command === 'move') return {error: 'the X connection broke', restart: true};
  }`;
  const first = fakeLinuxEngine(t, {behaviour});
  const other = fakeLinuxEngine(t, {behaviour});
  const sha256 = first.sha256();
  const metaOf = async made => { try { await made.request('type_text', {window: {id: 7}, text: 'x'}); } catch (error) { return Object.hasOwn(error, 'meta') ? error.meta : null; } assert.fail('expected a rejection'); };
  const made = client(t, first, {sha256});
  assert.deepEqual(await metaOf(made), {beforeInput: true}, 'the installed bytes');
  await assert.rejects(made.request('move', {}), {message: 'the X connection broke'});
  assert.deepEqual(await metaOf(made), {beforeInput: true}, 'the same file at the next start, checked again');
  renameSync(other.path, first.path);
  await assert.rejects(made.request('move', {}), {message: 'the X connection broke'});
  assert.equal(await metaOf(made), null, 'another file at the path: it runs, and its record is not carried');
  assert.equal(first.spawns().length, 2);
  assert.equal(other.spawns().length, 1, 'the replacement did start: hot replacement works as it did');
  // no digest, an empty or malformed one, another file's: none is carried
  const fresh = fakeLinuxEngine(t, {behaviour});
  assert.equal(await metaOf(client(t, fresh)), null, 'no digest');
  for (const digest of ['', 'zz', sha256.toUpperCase()]) assert.equal(await metaOf(client(t, fresh, {sha256: digest})), null, JSON.stringify(digest));
  assert.equal(await metaOf(client(t, fresh, {sha256})), null, 'another file\'s digest');
});

// #604 fix wave 3: the hash of the executable is of a regular file opened without following a link and read within a
// bound, so a FIFO or another special file at the engine's path is refused before anything is read and never blocks; run
// in a child with a deadline, so a hash that blocked would fail the test, not hang it.
test('#604: the executable\'s digest is of a regular file only: a FIFO, a directory or a link is refused at once', async t => {
  const engine = fakeLinuxEngine(t);
  const fifo = `${engine.dir}/fifo`;
  execFileSync('mkfifo', [fifo]);
  symlinkSync(engine.path, `${engine.dir}/link`);
  const digests = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    const {engineDigest} = await import(${JSON.stringify(new URL('../../src/services/engine/linux/client.mjs', import.meta.url).href)});
    console.log(JSON.stringify(${JSON.stringify([engine.path, fifo, engine.dir, `${engine.dir}/link`, `${engine.dir}/absent`])}.map(engineDigest)));
  `], {encoding: 'utf8', timeout: 10_000}));
  assert.deepEqual(digests, [engine.sha256(), null, null, null, null]);
  // a client whose engine path is a FIFO refuses promptly: it is not run, and nothing hangs
  await assert.rejects(client(t, {path: fifo}, {sha256: engine.sha256()}).request('list_windows', {}), {message: /could not be run/});
});

test('restart: true ends that engine and fails what else was pending, with no record of the answered request\'s; the next request starts a fresh engine, its version checked again', async t => {
  const engine = fakeLinuxEngine(t, {behaviour: `export async function answer(command, input, ctx) {
    if (command === 'move') return {error: 'the X connection broke', restart: true, meta: {beforeInput: true}};
    if (command === 'press_key') { await new Promise(resolve => setTimeout(resolve, 2000)); return undefined; }
  }`});
  const made = client(t, engine, {sha256: engine.sha256()});
  await made.capabilities();
  const slow = made.request('press_key', {key: 'a'});
  const broken = made.request('move', {x: 1, y: 2});
  await assert.rejects(broken, error => error.message === 'the X connection broke' && error.meta?.beforeInput === true);
  // #604 fix wave 1: the record is the answered request's alone; what else was pending may have posted its input
  await assert.rejects(slow, error => error.message === 'the X connection broke' && !Object.hasOwn(error, 'meta'));
  assert.equal((await made.request('list_windows', {})).length, 2);
  const spawns = engine.spawns();
  assert.equal(spawns.length, 2);
  assert.notEqual(spawns[0].pid, spawns[1].pid);
  assert.deepEqual(engine.requests().filter(r => r.pid === spawns[1].pid).map(r => r.command), ['capabilities', 'list_windows'], 'the fresh engine reports its capabilities first');
});

// #171 M6a (the pre-flight's §3.3, finding 15): a connection binds the engine's pathname, not its bytes, so an install
// may replace the file between two starts. The minimum holds for whatever runs: each start checks the version of the
// file now at the path before anything is sent to it.
test('an engine replaced at its path between starts: the next start runs the file now there, and one below the minimum is refused before any request', async t => {
  const restart = `export function answer(command) {
    if (command === 'move') return {error: 'the X connection broke', restart: true};
  }`;
  // Three executables, each recording its own starts and requests beside itself; the client names the first one's path,
  // and an install renames another over it, as placeLinuxEngine does.
  const first = fakeLinuxEngine(t, {behaviour: restart});
  const newer = fakeLinuxEngine(t, {version: 'cua-engine 9.0.0 (newer)', behaviour: restart});
  const older = fakeLinuxEngine(t, {version: 'cua-engine 0.4.2 (older)', behaviour: restart});
  const made = client(t, first);
  await made.request('list_windows', {});
  renameSync(newer.path, first.path);
  await assert.rejects(made.request('move', {}), {message: 'the X connection broke'});
  assert.equal((await made.request('list_windows', {})).length, 2);
  assert.equal(first.spawns().length, 1, 'the file first at the path started once');
  assert.equal(newer.spawns().length, 1, 'the next start ran the file now at the path');
  renameSync(older.path, first.path);
  await assert.rejects(made.request('move', {}), {message: 'the X connection broke'});
  await assert.rejects(made.request('list_windows', {}), {message: `cua-engine 0.4.2 is older than 0.4.7, which this cua needs; ${REMEDY}`});
  assert.deepEqual([older.spawns().length, older.requests().length], [0, 0], 'the older one is never started, and nothing is sent to it');
  assert.equal(newer.spawns().length, 1);
});

test('an engine that exits fails what was pending with its exit status and the tail of its stderr; the next request restarts it', async t => {
  const engine = fakeLinuxEngine(t, {behaviour: `export function answer(command) {
    if (command === 'drag') return {exit: 3, stderr: 'panicked at src/x11.rs\\n'};
  }`});
  const made = client(t, engine);
  await assert.rejects(made.request('drag', {}), {message: 'cua-engine stopped (exit=3): panicked at src/x11.rs'});
  assert.equal((await made.request('list_windows', {})).length, 2);
  assert.equal(engine.spawns().length, 2);
});

test('an answer that is not JSON, or carries no numeric id, ends the engine and fails what was pending', async t => {
  const engine = fakeLinuxEngine(t, {behaviour: `export function answer(command) {
    if (command === 'move') return {raw: 'not json'};
    if (command === 'scroll') return {raw: '{"ok":true}'};
  }`});
  const made = client(t, engine);
  await assert.rejects(made.request('move', {}), {message: 'cua-engine server emitted invalid JSON: not json'});
  await assert.rejects(made.request('scroll', {}), {message: 'cua-engine server response missing numeric id'});
  assert.equal((await made.request('list_windows', {})).length, 2);
  assert.equal(engine.spawns().length, 3);
});

test('answers are matched by id, whatever order they come in', async t => {
  const engine = fakeLinuxEngine(t, {behaviour: `export async function answer(command) {
    if (command === 'press_key') { await new Promise(resolve => setTimeout(resolve, 200)); return {output: 'slow'}; }
    if (command === 'move') return {output: 'fast'};
  }`});
  const made = client(t, engine);
  const order = [];
  await Promise.all([made.request('press_key', {}).then(v => order.push(v)), made.request('move', {}).then(v => order.push(v))]);
  assert.deepEqual(order, ['fast', 'slow']);
});
