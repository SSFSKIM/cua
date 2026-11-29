// #604 (fix waves 1 and 2): the secret wrapper rests "nothing was entered" on cua's Linux engine's record only from an
// engine the launch verified and whose process, at its spawn, held the bytes its install record names: the launch names
// the installed engine's record (CUA_ENGINE_RECORD, src/runtime/launch.mjs), and the service's client checks each
// start's executable against it (src/services/engine/linux/client.mjs). Through the wrapper as the trusted worker
// configures it (skyServiceFromEnv), the real Linux service and its client, and a fake cua-engine that answers a
// secret's type_text with the record: an override (no record named) answers cautiously, and so does a replacement with
// other bytes put at the engine's path between starts; the unchanged file keeps answering "nothing was entered".
// Secrets live under a temporary $HOME this test sets for itself and its children (CLAUDE.md).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {skyServiceFromEnv} from '../src/services/sky.mjs';
import {WINDOWS, fakeLinuxEngine} from './helpers/fake-linux-engine.mjs';

const LINUX_SERVICE = fileURLToPath(new URL('../src/services/engine/linux/service.mjs', import.meta.url));
const VALUE = 'sentinel-Linux-record-604';

test('the Linux engine\'s record is trusted only from a verified engine\'s process: not an override\'s, nor a replacement\'s with other bytes', async t => {
  const home = mkdtempSync(join(tmpdir(), 'cua-604-home-'));
  const was = {HOME: process.env.HOME, CUA_ENGINE_BIN: process.env.CUA_ENGINE_BIN, CUA_ENGINE_RECORD: process.env.CUA_ENGINE_RECORD};
  t.after(() => {
    for (const [name, value] of Object.entries(was)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    rmSync(home, {recursive: true, force: true});
  });
  // this process and every child it starts (the engine) see the temporary home, whatever the test was run with
  process.env.HOME = home;
  const store = join(home, '.config', 'claude-secrets');
  mkdirSync(store, {recursive: true, mode: 0o700});
  writeFileSync(join(store, 'WORK_PASSWORD'), VALUE, {mode: 0o600});
  // the engine claims that nothing was posted, whatever it did; `move` restarts it
  const behaviour = `export function answer(command) {
    if (command === 'type_text') return {error: 'refused before input', meta: {beforeInput: true}};
    if (command === 'move') return {error: 'the X connection broke', restart: true};
  }`;
  const engine = fakeLinuxEngine(t, {behaviour});
  const other = fakeLinuxEngine(t, {behaviour});
  const record = engine.installRecord();
  // the real service reads its engine and its record from the worker's environment, as the launch sets them
  Object.assign(process.env, {CUA_ENGINE_BIN: engine.path, CUA_ENGINE_RECORD: record});
  globalThis.nodeRepl = {requestMeta: {}, createElicitation: async () => ({action: 'accept', content: {}})};
  const sky = launched => skyServiceFromEnv({HOME: home, CUA_SKY_SERVICE: LINUX_SERVICE, CUA_SECRETS_DIR: store, ...launched}, {platform: 'linux'});
  const installed = sky({CUA_ENGINE_RECORD: record});
  const execute = (service, method, input) => service.handleRpc({type: 'execute', method, args: [input]});
  const typed = async service => {
    try {
      await execute(service, 'type_text', {window: WINDOWS[0], text: '{{secret:WORK_PASSWORD}}'});
    } catch (error) {
      assert.ok(![error.message, error.stack].join('\n').includes(VALUE), 'value-free');
      return error.message;
    }
    assert.fail('expected a rejection');
  };
  const NOTHING = /failed \(failed\) after the secret was read, and nothing was entered\./;
  const MAY = /it may have been partly entered/;
  assert.match(await typed(installed), NOTHING, 'the installed engine');
  // a launch that names no record (an override's), or an empty one, is not trusted whatever the process answers
  for (const launched of [{}, {CUA_ENGINE_RECORD: ''}]) assert.match(await typed(sky(launched)), MAY, JSON.stringify(launched));
  // the unchanged file at the next start is checked again and still trusted
  await assert.rejects(execute(installed, 'move', {window: WINDOWS[0], x: 1, y: 1}), {message: 'the X connection broke'});
  assert.match(await typed(installed), NOTHING, 'the same bytes after a restart');
  // other bytes put at the path between starts run, and their record is not trusted
  renameSync(other.path, engine.path);
  await assert.rejects(execute(installed, 'move', {window: WINDOWS[0], x: 1, y: 1}), {message: 'the X connection broke'});
  const replaced = await typed(installed);
  assert.match(replaced, MAY, 'a replacement with other bytes');
  assert.doesNotMatch(replaced, /nothing was entered/);
  assert.equal(other.spawns().length, 1, 'the replacement was started: hot replacement works as it did');
  assert.ok([...engine.requests(), ...other.requests()].filter(r => r.command === 'type_text').every(r => r.input.text === VALUE), 'each reached the engine with the value');
});
