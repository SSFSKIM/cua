// The scratch TextEdit document's command (scripts/hosted-sittings/scratch-textedit.mjs; `hosted-sittings.mjs textedit
// up|down`), driven at its own boundary with injected io: on a GitHub-hosted runner whose runner record is not this
// machine's and this boot's (#560), `up` changes nothing: no TextEdit ended, no document opened or written, no window
// placed; TextEdit's preferences and saved state, seeded here, stay as they were. The record of this machine opens and
// places it, and records the venue.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {deviceRecord, runnerRecord, runnerRecordPath} from '../../scripts/hosted-sittings/runner.mjs';
import {scratchTextEdit} from '../../scripts/hosted-sittings/scratch-textedit.mjs';

const ENV = {RUNNER_ENVIRONMENT: 'github-hosted', ImageOS: 'macos26', ImageVersion: '1', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1'};
const MACHINE = {platformUuid: '5F2C1A9E-1D2B-4C3D-8E4F-0123456789AB', bootedAt: '2026-11-23T09:58:12.000Z'};
const VENUE = {frames: {openPanel: {x: 80, y: 80, width: 720, height: 440}}, alerts: []};
const PLACEMENT = {alerts: [], windows: [{scene: 'textedit', number: 3, from: {x: 1, y: 2, width: 3, height: 4}, moved: false}]};
// TextEdit's state on the machine, seeded: its container's preferences and its saved application state, which no
// scratch command may touch (setup alone writes them, ./venue.mjs).
const SEEDED = {
  'Library/Containers/com.apple.TextEdit/Data/Library/Preferences/com.apple.TextEdit.plist': 'sentinel preferences',
  'Library/Saved Application State/com.apple.TextEdit.savedState/data.data': 'sentinel saved state',
};
const snapshot = dir => Object.fromEntries(readdirSync(dir, {recursive: true}).filter(name => statSync(join(dir, name)).isFile()).sort().map(name => [name, readFileSync(join(dir, name), 'utf8')]));

function machine(t, vm) {
  const root = mkdtempSync(join(tmpdir(), 'scratch-textedit-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const home = join(root, 'home'), out = join(root, 'out'), scratch = join(root, 'scratch');
  for (const [path, text] of Object.entries(SEEDED)) { mkdirSync(dirname(join(home, path)), {recursive: true}); writeFileSync(join(home, path), text); }
  mkdirSync(dirname(runnerRecordPath(home)), {recursive: true});
  writeFileSync(runnerRecordPath(home), JSON.stringify(runnerRecord(ENV, {install: {home: '/Users/runner/Library/Application Support/cua', release: 'r1'},
    engine: {bundle: '/e/cua Engine.app', build: 'b', engineVersion: '0.3.0'}, vm: {id: 'v', ...MACHINE}, venue: VENUE})));
  // An earlier run's scratch document, its bytes a sentinel.
  mkdirSync(scratch, {recursive: true});
  writeFileSync(join(scratch, 'verify-bind.txt'), 'sentinel document');
  const calls = [], err = [];
  const io = {
    env: ENV, platform: 'darwin',
    binding: () => deviceRecord({home, env: ENV, platform: 'darwin', vm}),
    clearForUp: async () => { calls.push('clearForUp'); return {ok: true, ended: {gone: true}}; },
    endTextEdits: async () => { calls.push('endTextEdits'); return {gone: true}; },
    open: file => { calls.push(['open', file]); return 0; },
    running: () => { calls.push('running'); return true; },
    sleep: () => {},
    place: async () => { calls.push('place'); return PLACEMENT; },
    stdout: () => {}, stderr: text => err.push(text),
  };
  return {home, out, scratch, file: join(scratch, 'verify-bind.txt'), record: join(out, 'textedit-placement.json'), calls, err, io};
}

for (const [name, vm] of [['another platform UUID', () => ({...MACHINE, platformUuid: 'another'})], ['another boot time', () => ({...MACHINE, bootedAt: '2026-11-24T00:00:00.000Z'})], ['the machine\'s identity unread', () => null]]) {
  test(`#560: textedit up with a runner record of ${name} changes nothing: no TextEdit ended, nothing opened, written or placed`, async t => {
    const m = machine(t, vm);
    const before = snapshot(m.home);
    assert.equal(await scratchTextEdit('up', {file: m.file, record: m.record}, m.io), 1);
    assert.deepEqual(m.calls, [], 'no TextEdit ended, no open, no probe, no placement');
    assert.deepEqual(snapshot(m.home), before, 'TextEdit\'s preferences and saved state as seeded');
    assert.equal(readFileSync(m.file, 'utf8'), 'sentinel document');
    const kept = JSON.parse(readFileSync(m.record, 'utf8'));
    assert.deepEqual([kept.placement, kept.venue], [null, null]);
    assert.match(kept.refused, /^the runner record is not this machine's and this boot's \(#560\): .*: nothing opened, nothing placed$/);
    assert.match(m.err.join(''), /#560/);
  });
}

test('#560: textedit up with the record of this machine and this boot opens the document, places it and records the venue; TextEdit\'s state untouched', async t => {
  const m = machine(t, () => ({...MACHINE}));
  const before = snapshot(m.home);
  assert.equal(await scratchTextEdit('up', {file: m.file, record: m.record}, m.io), 0);
  assert.deepEqual(m.calls, ['clearForUp', ['open', m.file], 'running', 'place']);
  assert.deepEqual(JSON.parse(readFileSync(m.record, 'utf8')), {ended: {gone: true}, placement: PLACEMENT, venue: VENUE});
  assert.deepEqual(snapshot(m.home), before);
});

test('the scratch command refuses off a GitHub-hosted runner before anything, record or not', async t => {
  const m = machine(t, () => ({...MACHINE}));
  for (const action of ['up', 'down'])
    await assert.rejects(scratchTextEdit(action, {file: m.file, record: m.record}, {...m.io, env: {}}), /refused: it runs only on a GitHub-hosted runner/);
  assert.deepEqual(m.calls, []);
});

// Down is a hosted-only write too (it signals TextEdit), bound as up is: a record of another VM or boot, an unread
// identity or no record at all ends no TextEdit; the record of this machine and this boot ends them.
for (const [name, vm] of [['another platform UUID', () => ({...MACHINE, platformUuid: 'another'})], ['another boot time', () => ({...MACHINE, bootedAt: '2026-11-24T00:00:00.000Z'})], ['the machine\'s identity unread', () => null]]) {
  test(`#560: textedit down with a runner record of ${name} ends no TextEdit`, async t => {
    const m = machine(t, vm);
    assert.equal(await scratchTextEdit('down', {}, m.io), 1);
    assert.deepEqual(m.calls, [], 'no TextEdit ended');
    assert.match(m.err.join(''), /^hosted-sittings: the runner record is not this machine's and this boot's \(#560\): .*: no TextEdit ended\n$/);
  });
}

test('#560: textedit down with no runner record on the machine ends no TextEdit', async t => {
  const m = machine(t, () => ({...MACHINE}));
  rmSync(runnerRecordPath(m.home));
  assert.equal(await scratchTextEdit('down', {}, m.io), 1);
  assert.deepEqual(m.calls, []);
});

test('#560: textedit down with the record of this machine and this boot ends TextEdit by its identity-checked end', async t => {
  const m = machine(t, () => ({...MACHINE}));
  assert.equal(await scratchTextEdit('down', {}, m.io), 0);
  assert.deepEqual(m.calls, ['endTextEdits']);
});
