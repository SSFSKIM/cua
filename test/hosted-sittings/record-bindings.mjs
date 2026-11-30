// The device's runner record bound and unbound (#560, scripts/hosted-sittings/runner.mjs deviceRecord), for the tests of
// the writes made only on the machine and in the boot that record names: a real record under a temporary home, read
// through deviceRecord with this machine's identity doubled. -> {bound, unbound: [[name, binding]]}, each binding the
// `() -> deviceRecord's answer` a write's io takes.
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {deviceRecord, runnerRecord, runnerRecordPath} from '../../scripts/hosted-sittings/runner.mjs';

export const RECORD_ENV = {RUNNER_ENVIRONMENT: 'github-hosted', ImageOS: 'macos26', ImageVersion: '1', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1'};
const MACHINE = {platformUuid: '5F2C1A9E-1D2B-4C3D-8E4F-0123456789AB', bootedAt: '2026-11-23T09:58:12.000Z'};

export function recordBindings(t) {
  const root = mkdtempSync(join(tmpdir(), 'record-bindings-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const home = join(root, 'home'), empty = join(root, 'empty');
  mkdirSync(dirname(runnerRecordPath(home)), {recursive: true});
  writeFileSync(runnerRecordPath(home), JSON.stringify(runnerRecord(RECORD_ENV, {install: {home: '/Users/runner/Library/Application Support/cua', release: 'r1'},
    engine: {bundle: '/e/cua Engine.app', build: 'b', engineVersion: '0.3.0'}, vm: {id: 'v', ...MACHINE}})));
  const at = (where, vm) => () => deviceRecord({home: where, env: RECORD_ENV, platform: 'darwin', vm});
  return {
    bound: at(home, () => ({...MACHINE})),
    unbound: [
      ['another platform UUID', at(home, () => ({...MACHINE, platformUuid: 'another'}))],
      ['another boot time', at(home, () => ({...MACHINE, bootedAt: '2026-11-24T00:00:00.000Z'}))],
      ['the machine\'s identity unread', at(home, () => null)],
      ['no runner record', at(empty, () => ({...MACHINE}))],
    ],
  };
}
