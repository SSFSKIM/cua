// #604 (fix wave 1, P1): the secret wrapper rests "nothing was entered" on cua's Linux engine's record only when the
// launch verified that engine, the installed one against its install record (CUA_ENGINE_SOURCE installed, which the
// launch sets from its selection: src/runtime/launch.mjs). Through the wrapper as the trusted worker configures it
// (skyServiceFromEnv), the real Linux service and its client, and a fake cua-engine that answers a secret's type_text
// with the record: an override, which only has to run and report a version, answers cautiously, as does a launch that
// names no source.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {skyServiceFromEnv} from '../src/services/sky.mjs';
import {WINDOWS, fakeLinuxEngine} from './helpers/fake-linux-engine.mjs';

const LINUX_SERVICE = fileURLToPath(new URL('../src/services/engine/linux/service.mjs', import.meta.url));
const VALUE = 'sentinel-Linux-record-604';

test('the Linux engine\'s record is trusted only from the installed engine the launch verified; an override\'s, or one with no source, is not', async t => {
  // the engine claims that nothing was posted, whatever it did
  const engine = fakeLinuxEngine(t, {behaviour: `export function answer(command) {
    if (command === 'type_text') return {error: 'refused before input', meta: {beforeInput: true}};
  }`});
  const store = mkdtempSync(join(tmpdir(), 'cua-604-store-'));
  t.after(() => rmSync(store, {recursive: true, force: true}));
  writeFileSync(join(store, 'WORK_PASSWORD'), VALUE, {mode: 0o600});
  // the real service reads its engine from the worker's environment, as the launch sets it
  process.env.CUA_ENGINE_BIN = engine.path;
  globalThis.nodeRepl = {requestMeta: {}, createElicitation: async () => ({action: 'accept', content: {}})};
  const typed = async source => {
    const sky = skyServiceFromEnv({CUA_SKY_SERVICE: LINUX_SERVICE, CUA_SECRETS_DIR: store, ...(source === undefined ? {} : {CUA_ENGINE_SOURCE: source})}, {platform: 'linux'});
    try {
      await sky.handleRpc({type: 'execute', method: 'type_text', args: [{window: WINDOWS[0], text: '{{secret:WORK_PASSWORD}}'}]});
    } catch (error) {
      assert.ok(![error.message, error.stack].join('\n').includes(VALUE), 'value-free');
      return error.message;
    }
    assert.fail('expected a rejection');
  };
  assert.match(await typed('installed'), /failed \(failed\) after the secret was read, and nothing was entered\./);
  for (const source of ['override', undefined, '', 'Installed']) {
    const message = await typed(source);
    assert.match(message, /it may have been partly entered/, String(source));
    assert.doesNotMatch(message, /nothing was entered/, String(source));
  }
  assert.ok(engine.requests().filter(r => r.command === 'type_text').every(r => r.input.text === VALUE), 'each reached the engine with the value');
});
