// #604 (fix waves 1 to 3): the secret wrapper rests "nothing was entered" on cua's Linux engine's record only from the
// installed engine the launch verified, and only from a process whose executable, at its spawn, held the bytes the
// launch verified: the launch passes that digest (CUA_ENGINE_SHA256, src/runtime/launch.mjs), never a path for the
// worker to read, and the service's client hashes each start's executable against it
// (src/services/engine/linux/client.mjs). Through the wrapper as the trusted worker configures it (skyServiceFromEnv),
// the real Linux service and its client, and a fake cua-engine that answers a secret's type_text with the record: an
// override (no digest) answers cautiously, and so does a replacement with other bytes put at the engine's path between
// starts; the unchanged file keeps answering "nothing was entered", whatever becomes of an install record beside it.
// Secrets live under a temporary $HOME this test sets for itself and its children (CLAUDE.md).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {skyServiceFromEnv} from '../src/services/sky.mjs';
import {WINDOWS, fakeLinuxEngine} from './helpers/fake-linux-engine.mjs';

const LINUX_SERVICE = fileURLToPath(new URL('../src/services/engine/linux/service.mjs', import.meta.url));
const VALUE = 'sentinel-Linux-record-604';

test('the Linux engine\'s record is trusted only from a verified engine\'s process: not an override\'s, nor a replacement\'s with other bytes', async t => {
  const home = mkdtempSync(join(tmpdir(), 'cua-604-home-'));
  const names = ['HOME', 'CUA_ENGINE_BIN', 'CUA_ENGINE_SHA256'];
  const was = Object.fromEntries(names.map(name => [name, process.env[name]]));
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
  const verified = engine.sha256();
  // an install record beside the engine, naming its bytes, as the open verified it (src/runtime/launch.mjs); the worker
  // is handed only the digest, and the record is repointed below without changing any answer
  const record = join(engine.dir, 'install.json');
  writeFileSync(join(engine.dir, 'install-real.json'), JSON.stringify({schema: 1, build: 'local', version: '0.4.8', sha256: verified}));
  symlinkSync(join(engine.dir, 'install-real.json'), record);
  // the real service reads its engine and the verified digest from the worker's environment, as the launch sets them
  delete process.env.CUA_ENGINE_SHA256;
  Object.assign(process.env, {CUA_ENGINE_BIN: engine.path, CUA_ENGINE_SHA256: verified});
  globalThis.nodeRepl = {requestMeta: {}, createElicitation: async () => ({action: 'accept', content: {}})};
  const sky = launched => skyServiceFromEnv({HOME: home, CUA_SKY_SERVICE: LINUX_SERVICE, CUA_SECRETS_DIR: store, ...launched}, {platform: 'linux'});
  const installed = sky({CUA_ENGINE_SHA256: verified});
  const execute = (service, method, input) => service.handleRpc({type: 'execute', method, args: [input]});
  const restart = () => assert.rejects(execute(installed, 'move', {window: WINDOWS[0], x: 1, y: 1}), {message: 'the X connection broke'});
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
  const MAY = /some or all of it may have been entered/;  // #616's wording, on Linux too
  assert.match(await typed(installed), NOTHING, 'the installed engine');
  // a launch that names no digest (an override's), or an empty one, is not trusted whatever the process answers
  for (const launched of [{}, {CUA_ENGINE_SHA256: ''}]) assert.match(await typed(sky(launched)), MAY, JSON.stringify(launched));
  // the record repointed after the open, at a record naming other bytes: nothing reads it, so the next start of the
  // unchanged file is checked against the digest the open verified, and still trusted
  writeFileSync(join(engine.dir, 'install-other.json'), JSON.stringify({schema: 1, build: 'local', version: '0.4.8', sha256: other.sha256()}));
  rmSync(record);
  symlinkSync(join(engine.dir, 'install-other.json'), record);
  await restart();
  assert.match(await typed(installed), NOTHING, 'the same bytes after a restart, the record repointed');
  // other bytes put at the path between starts run, and their record is not trusted
  renameSync(other.path, engine.path);
  await restart();
  const replaced = await typed(installed);
  assert.match(replaced, MAY, 'a replacement with other bytes');
  assert.doesNotMatch(replaced, /nothing was entered/);
  assert.equal(other.spawns().length, 1, 'the replacement was started: hot replacement works as it did');
  assert.ok([...engine.requests(), ...other.requests()].filter(r => r.command === 'type_text').every(r => r.input.text === VALUE), 'each reached the engine with the value');
});
