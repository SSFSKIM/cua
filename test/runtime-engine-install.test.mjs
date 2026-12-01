// `cua install`'s macOS engine step (#117 M4; docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, "Install,
// signing and permissions" and M4 in the Plan of Work): the engine is built and signed when it is selected
// (CUA_NATIVE_ENGINE, else ~/.config/cua/engine.json, else the default) or asked for with --engine, which on macOS as on
// Linux makes the engine required: only then does its failure fail the install. The build goes beside the approved
// engine, which keeps serving (design ruling 1118), and is left pending: approval is
// `cua engine approve`'s, with the owner at the console, never install's. Through the CLI with the installers and the
// engine step's build and approval read doubled: no compiler, signing identity, GUI process or owner's engine is
// touched. That install never approves, over the real build, is test/runtime-engine.test.mjs's.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {main} from '../src/cli.mjs';
import {installMacosEngine} from '../src/runtime/install.mjs';
import {CuaError} from '../src/runtime/errors.mjs';
import {shortScratch} from './fixtures/runtime-fixture.mjs';

const BUILD = 'a'.repeat(64);
const built = {bundlePath: '/fixture/pending/cua Engine.app', engineVersion: '0.1.0', build: BUILD, signature: {kind: 'identity', identityMatches: true}, changed: true, pending: true};
const manifest = {release: 'fixture', platform: process.platform, arch: process.arch, archive: {url: 'https://invalid.example/runtime'}};

// A darwin (or `platform`) install with every installer stubbed. The engine step is the real installMacosEngine with
// its build and approval read doubled: `build` answers as given, `installed` is the approved engine (null: none), and
// `events` records the steps.
function fixture(t, {env = {}, platform = 'darwin', build = async () => built, installed = () => null, pending = () => null, resolveOwnNode = () => '/fixture/node24/bin/node'} = {}) {
  const scratch = shortScratch('cua-install-eng-');
  t.after(scratch.cleanup);
  const events = [], builds = [];
  const deps = {home: join(scratch.dir, 'runtime'), env: {HOME: scratch.dir, ...env}, platform,
    pins: () => [manifest], nodePins: () => [], enginePin: () => null,
    installRuntime: async () => { events.push('runtime'); return {release: 'fixture', root: '/fixture/runtime', changed: true, record: {source: 'archive'}}; },
    installHelper: async () => { events.push('helper'); return {path: '/fixture/helper', changed: true}; },
    installMacosEngine: options => installMacosEngine({...options,
      build: async buildOptions => { events.push('engine'); builds.push(buildOptions); return build(buildOptions); }, installed, pending, resolveOwnNode})};
  return {deps, events, builds, settings(value) {
    const dir = join(scratch.dir, '.config/cua'); mkdirSync(dir, {recursive: true});
    writeFileSync(join(dir, 'engine.json'), JSON.stringify(value));
  }};
}

async function invoke(deps, args = [], {withNode = false} = {}) {
  let stdout = '', stderr = '';
  const out = process.stdout.write, err = process.stderr.write;
  process.stdout.write = text => { stdout += text; return true; };
  process.stderr.write = text => { stderr += text; return true; };
  try { return {status: await main(['install', ...(withNode ? [] : ['--no-node']), ...args], deps), stdout, stderr}; }
  finally { process.stdout.write = out; process.stderr.write = err; }
}

test('an install with the vendor engine selected leaves cua\'s engine alone and says so, ignoring unused signing settings', async t => {
  const f = fixture(t, {env: {CUA_NATIVE_ENGINE: 'vendor', CUA_SIGN_WAIT_MS: 'invalid'}});
  const json = await invoke(f.deps, ['--json']);
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(f.events, ['runtime']);
  assert.deepEqual(JSON.parse(json.stdout).engine, {skipped: 'not_selected'});
  const text = await invoke(fixture(t, {env: {CUA_NATIVE_ENGINE: 'vendor'}}).deps);
  assert.match(text.stdout, /^cua's engine is not selected, so install left it alone: cua install --engine builds it/m);
});

test('the selection is the env, then engine.json; --engine builds whatever the selection says, at HOME\'s approved location, never CUA_HOME\'s', async t => {
  for (const {env, settings, args, selected} of [
    {env: {CUA_NATIVE_ENGINE: 'cua'}, settings: {engine: 'vendor'}, selected: true},
    {env: {}, settings: {engine: 'cua'}, selected: true},
    {env: {}, settings: {}, selected: true},
    {env: {CUA_NATIVE_ENGINE: 'vendor'}, settings: {engine: 'cua'}, selected: false},
    {env: {CUA_NATIVE_ENGINE: 'vendor'}, settings: {engine: 'vendor'}, args: ['--engine'], selected: true},
    {env: {CUA_NATIVE_ENGINE: 'bogus'}, settings: {}, args: ['--engine'], selected: true},
  ]) {
    const f = fixture(t, {env}); f.settings(settings);
    const r = await invoke(f.deps, [...(args ?? []), '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(f.builds.length, selected ? 1 : 0, JSON.stringify({env, settings, args}));
    if (!selected) continue;
    assert.equal(f.builds[0].dir, join(f.deps.env.HOME, 'Library/Application Support/cua/engine'));
    assert.equal(f.builds[0].identity, undefined, 'the configured identity, never ad hoc unless asked');
    assert.deepEqual(JSON.parse(r.stdout).engine, {status: 'pass', ...built, approved: false});
  }
});

test('a default of cua (M5\'s flip) builds through the same rule, before any approved engine exists', async () => {
  let builds = 0;
  const result = await installMacosEngine({env: {HOME: '/fixture'}, selection: {defaultEngine: 'cua', config: () => ({})},
    build: async () => { builds++; return built; }, installed: () => null});
  assert.equal(builds, 1);
  assert.equal(result.status, 'pass');
  assert.equal(result.approved, false);
});

test('a failed build under the selection is reported and the install succeeds; with --engine it fails the install with the remedy', async t => {
  for (const error of [new CuaError('engine_identity_missing', 'no signing identity is configured', {hint: 'set signingIdentity'}), new Error('compiler unavailable')]) {
    for (const explicit of [false, true]) {
      const f = fixture(t, {env: {CUA_NATIVE_ENGINE: 'cua'}, build: async () => { throw error; }});
      const r = await invoke(f.deps, [...(explicit ? ['--engine'] : []), '--json']);
      assert.deepEqual(f.events, ['runtime', 'engine']);
      assert.equal(r.status, explicit ? 1 : 0, r.stderr);
      const answer = JSON.parse(r.stdout);
      assert.equal(answer.ok, !explicit);
      const refusal = explicit ? answer.error : answer.engine;
      assert.equal(refusal.code, error.code ?? 'engine_install_failed');
      assert.match(refusal.message, /no signing identity|compiler unavailable/);
      if (error.hint) assert.match(refusal.hint, /set signingIdentity/);
      if (explicit) {
        assert.match(refusal.hint, /fixture is installed and active; for the engine, run cua install --engine again/);
        assert.match(refusal.message, /^cua's engine was not installed: /);
      } else {
        assert.equal(answer.engine.status, 'warn');
        assert.equal(answer.engine.cause, error.code ? 'no signing identity is configured' : 'engine_install_failed');
        assert.equal(answer.engine.serves.refused, 'engine_not_installed', 'CUA_NATIVE_ENGINE=cua with none approved: sessions are refused');
        assert.match(refusal.hint, /run `cua install --engine`, then `cua engine approve` with the owner at the console; fixture is installed and active$/);
      }
    }
  }
});

// Design ruling 1148: a failed build under the selection (no --engine) is the install's warning, never its failure: it
// names the cause, says which engine sessions keep until a build is approved, and gives the remedy.
test('the install warning on a failed build names the cause, the engine sessions keep, and the remedy; the install succeeds', async t => {
  const REMEDY = 'run `cua install --engine`, then `cua engine approve` with the owner at the console';
  for (const [error, cause, fix] of [
    [new CuaError('engine_build_failed', 'swift is not installed, so cua\'s engine cannot be built', {hint: 'install Xcode (or its command line tools: xcode-select --install), then run cua engine build again'}),
      'Xcode is not installed (no swift)', 'install Xcode or its command line tools (xcode-select --install), then '],
    [new CuaError('engine_identity_missing', 'no signing identity for cua\'s engine: neither CUA_SIGNING_IDENTITY nor signingIdentity in /x/.config/cua/engine.json names one', {hint: 'set "signingIdentity" in ~/.config/cua/engine.json'}),
      'no signing identity is configured', 'set "signingIdentity" in ~/.config/cua/engine.json, then '],
    [new CuaError('engine_build_failed', 'swift build failed (exit 1):\n/src/Foo.swift:1:1: error: cannot find type \'Bar\' in scope', {hint: 'the approved bundle is unchanged'}),
      'compile error (swift build exit 1)', ''],
  ]) {
    // The default (cua's engine since the flip), none approved: the default keeps the vendor engine.
    const r = await invoke(fixture(t, {build: async () => { throw error; }}).deps);
    assert.equal(r.status, 0, r.stderr);
    const [line, ...rest] = r.stdout.split('\n').filter(text => text.startsWith('cua\'s engine') || text.startsWith('/src'));
    assert.equal(line, `cua's engine was not built: ${cause} (${error.code}); sessions keep the vendor engine until a build is approved; to use cua's engine, ${fix}${REMEDY}; fixture is installed and active`);
    if (cause.startsWith('compile error')) assert.deepEqual(rest, ['/src/Foo.swift:1:1: error: cannot find type \'Bar\' in scope'], 'the compiler\'s detail follows the line');
  }
  const xcode = () => { throw new CuaError('engine_build_failed', 'swift is not installed, so cua\'s engine cannot be built'); };
  const APPROVED = {bundlePath: '/e/cua Engine.app', engineVersion: '0.3.0', build: 'b'.repeat(64)};
  const earlier = {build: 'c'.repeat(64), engineVersion: '0.3.0', bundlePath: '/e/pending/cua Engine.app', builtAt: '2026-11-22T00:00:00.000Z'};
  const engineOf = async (options, args = ['--json']) => JSON.parse((await invoke(fixture(t, {build: async () => xcode(), ...options}).deps, args)).stdout).engine;
  const lineOf = async options => (await invoke(fixture(t, {build: async () => xcode(), ...options}).deps)).stdout.split('\n').find(text => text.startsWith('cua\'s engine'));
  // A previously approved build still serves (ruling 1118): the warning says so.
  assert.deepEqual((await engineOf({installed: () => APPROVED})).serves, {engine: 'cua', build: APPROVED.build});
  assert.match(await lineOf({installed: () => APPROVED}), /^cua's engine was not built: Xcode is not installed \(no swift\) \(engine_build_failed\); sessions keep the approved build bbbbbbbbbbbb until a newer build is approved; to use a newer build than the approved one, install Xcode/);
  // One below the service's minimum does not serve: sessions keep the vendor engine.
  assert.deepEqual((await engineOf({installed: () => ({...APPROVED, engineVersion: '0.1.0'})})).serves, {engine: 'vendor', reason: 'engine_outdated'});
  // The effective outcome, as a session's selection gives it (launch.mjs replHostFor), not the bundle's eligibility alone.
  // An explicit selection of cua's engine with none approved: sessions are refused, never given the vendor engine.
  // The refusal is carried as the session would give it: its own reason and remedy, not a bare code.
  for (const env of [{CUA_NATIVE_ENGINE: 'cua'}, {CUA_REPL_HOST: 'cua'}]) {
    const {serves} = await engineOf({env});
    assert.equal(serves.refused, 'engine_not_installed', JSON.stringify(env));
    assert.match(serves.message, /selects cua's own engine, and this Mac has no approved cua engine \(build failed: Xcode is not installed \(no swift\)\)/, JSON.stringify(env));
    assert.match(await lineOf({env}), /; macOS computer sessions are refused \(engine_not_installed\): .*selects cua's own engine, .*; to use cua's engine, install Xcode/, JSON.stringify(env));
  }
  // A usable approved build, but no Node 24 for cua's own host (--no-node): the default serves the vendor engine. Node is
  // what makes sessions use the approved build now; this build's retry is only for a newer one.
  const noNode = () => { throw Object.assign(new CuaError('repl_host_node', 'no Node 24'), {tried: ['/usr/bin/node (v22.0.0)']}); };
  assert.deepEqual((await engineOf({installed: () => APPROVED, resolveOwnNode: noNode})).serves, {engine: 'vendor', reason: 'own_host_node_unavailable'});
  const nodeLine = await lineOf({installed: () => APPROVED, resolveOwnNode: noNode});
  assert.match(nodeLine, /; sessions keep the vendor engine, since cua's own host finds no Node 24 \(`cua install` without --no-node places one\), until it does; to use a newer build than the approved one, install Xcode/);
  assert.doesNotMatch(nodeLine, /to use cua's engine|until a build is approved/);
  // The same with cua's own host asked for: sessions are refused for the Node, which approving another build cannot fix.
  const hostEnv = {CUA_REPL_HOST: 'cua'};
  const hostRefused = (await engineOf({env: hostEnv, installed: () => APPROVED, resolveOwnNode: noNode})).serves;
  assert.equal(hostRefused.refused, 'repl_host_node');
  assert.match(hostRefused.message, /runs on cua's own REPL host: no Node 24; or set CUA_REPL_HOST=vendor/);
  const hostLine = await lineOf({env: hostEnv, installed: () => APPROVED, resolveOwnNode: noNode, pending: () => earlier});
  assert.match(hostLine, /; macOS computer sessions are refused \(repl_host_node\): .*runs on cua's own REPL host: no Node 24; or set CUA_REPL_HOST=vendor .*; build cccccccccccc \(version 0\.3\.0\), from an earlier build, is pending \(`cua engine approve` with the owner at the console takes it\); to retry this build, install Xcode/);
  assert.doesNotMatch(hostLine, /until a build is approved|takes it now/, 'approving does not unblock a refusal for the Node');
  // A CUA_NODE serve refuses (not absolute) refuses sessions here too, though the selection alone would fall back.
  const relative = await invoke(fixture(t, {build: async () => xcode(), env: {CUA_NODE: 'bin/node'}}).deps, ['--json']);
  assert.equal(relative.status, 0, relative.stderr);
  assert.deepEqual(JSON.parse(relative.stdout).engine.serves, {refused: 'invalid_setting', message: 'CUA_NODE must be the absolute path of a Node executable'});
  assert.match(await lineOf({env: {CUA_NODE: 'bin/node'}}),
    /; macOS computer sessions are refused \(invalid_setting\): CUA_NODE must be the absolute path of a Node executable; to use cua's engine, install Xcode/);
  // An earlier build pending that meets the minimum: approving it is the way now, apart from retrying this build.
  const withPending = await engineOf({pending: () => earlier});
  assert.deepEqual(withPending.pending, {build: earlier.build, engineVersion: '0.3.0'});
  assert.match(await lineOf({pending: () => earlier}),
    /; sessions keep the vendor engine until a build is approved; build cccccccccccc \(version 0\.3\.0\), from an earlier build, is pending: `cua engine approve` with the owner at the console takes it now; to retry this build, install Xcode .*, then run `cua install --engine`, then `cua engine approve`/);
  // One below the minimum is not offered.
  assert.equal((await engineOf({pending: () => ({...earlier, engineVersion: '0.1.0'})})).pending, null);
});

test('a setting that cannot be read is the engine step\'s failure, reported without --engine', async t => {
  const f = fixture(t, {env: {CUA_NATIVE_ENGINE: 'Cua'}});
  const r = await invoke(f.deps, ['--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(f.builds.length, 0);
  const {engine} = JSON.parse(r.stdout);
  assert.equal(engine.status, 'warn');
  assert.equal(engine.code, 'invalid_setting');
});

test('the Node step finishes before the engine step; a failed Node step never starts a build', async t => {
  for (const failNode of [false, true]) {
    const f = fixture(t, {build: async () => { throw new CuaError('engine_build_failed', 'swift failed'); }});
    f.deps.nodePins = () => [{platform: process.platform, arch: process.arch, version: '24.22.0', archive: {url: 'https://invalid.example/node'}}];
    f.deps.installNode = async () => {
      f.events.push('node');
      if (failNode) throw new CuaError('node_install_failed', 'node failed');
      return {version: '24.22.0', root: '/fixture/node', changed: true};
    };
    const r = await invoke(f.deps, ['--engine', '--json'], {withNode: true});
    assert.equal(r.status, 1);
    assert.deepEqual(f.events, failNode ? ['runtime', 'node'] : ['runtime', 'node', 'engine']);
    assert.equal(JSON.parse(r.stdout).error.code, failNode ? 'node_install_failed' : 'engine_build_failed');
  }
});

test('the real builder refuses a missing identity before compiling: reported under the selection, fatal with --engine', async t => {
  for (const explicit of [false, true]) {
    const f = fixture(t, {env: {CUA_NATIVE_ENGINE: 'cua'}});
    f.deps.installMacosEngine = options => installMacosEngine({...options, installed: () => null, resolveOwnNode: () => '/fixture/node24/bin/node'});
    const r = await invoke(f.deps, [...(explicit ? ['--engine'] : []), '--json']);
    assert.equal(r.status, explicit ? 1 : 0, r.stderr);
    const answer = JSON.parse(r.stdout);
    assert.equal((explicit ? answer.error : answer.engine).code, 'engine_identity_missing');
    assert.match((explicit ? answer.error : answer.engine).hint, /signingIdentity/);
  }
});

test('ad hoc signing and the sign wait (the flag, else CUA_SIGN_WAIT_MS, else 45 s) reach the build as engine build passes them', async t => {
  for (const [env, args, expected] of [
    [{}, [], 45000],
    [{CUA_SIGN_WAIT_MS: '600000'}, [], 600000],
    [{CUA_SIGN_WAIT_MS: 'bad'}, ['--sign-wait', '900000'], 900000],
  ]) {
    const f = fixture(t, {env});
    const r = await invoke(f.deps, ['--engine', '--engine-sign', 'adhoc', ...args, '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(f.builds[0].identity, 'adhoc');
    assert.equal(f.builds[0].signOptions.timeoutMs, expected);
  }
});

test('an invalid CUA_SIGN_WAIT_MS is the selected engine step\'s refusal, never a call to the compiler', async t => {
  for (const explicit of [false, true]) {
    const f = fixture(t, {env: {CUA_NATIVE_ENGINE: 'cua', CUA_SIGN_WAIT_MS: '1800001'}});
    const r = await invoke(f.deps, [...(explicit ? ['--engine'] : []), '--json']);
    assert.equal(r.status, explicit ? 1 : 0, r.stderr);
    assert.equal(f.builds.length, 0);
    const answer = JSON.parse(r.stdout);
    assert.equal((explicit ? answer.error : answer.engine).code, 'engine_sign_wait_invalid');
  }
});

test('--engine-sign alone selects nothing; on Linux --engine keeps its meaning and no macOS engine is built', async t => {
  const f = fixture(t, {env: {CUA_NATIVE_ENGINE: 'vendor'}});
  const r = await invoke(f.deps, ['--engine-sign', 'adhoc', '--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(f.builds.length, 0);
  const linux = fixture(t, {platform: 'linux', env: {CUA_NATIVE_ENGINE: 'cua'}});
  linux.deps.installEngine = async () => { linux.events.push('linux engine'); return {path: '/fixture/cua-engine', version: '0.4.3', release: 'linux-engine-v0.4.3', sha256: BUILD, changed: true}; };
  linux.deps.enginePin = () => ({version: '0.4.3', release: 'linux-engine-v0.4.3'});
  // cua's own runtime's module tree, stubbed as the helper is (#171 M6a: the Linux install places it first).
  linux.deps.installModules = async () => { linux.events.push('modules'); return {root: '/fixture/modules', changed: false}; };
  const l = await invoke(linux.deps, ['--engine', '--json']);
  assert.equal(l.status, 0, l.stderr);
  // On Linux the vendor's tree is the last lane, after cua's own runtime and engine (#171 M6a, src/runtime/linux-install.mjs);
  // it runs only where the fixture's pin is one for this host's architecture, and its failure is not this test's.
  assert.deepEqual(linux.events.filter(step => step !== 'runtime'), ['modules', 'helper', 'linux engine']);
  assert.equal(JSON.parse(l.stdout).engine.release, 'linux-engine-v0.4.3');
});

test('bad engine flags fail before anything is installed', async t => {
  for (const [platform, args, status, words] of [
    ['darwin', ['--engine-sign', 'identity'], 2, /--engine-sign adhoc or no --engine-sign/],
    ['darwin', ['--engine', '--sign-wait', '45s'], 1, /--sign-wait must be a whole number/],
    ['linux', ['--engine-sign', 'adhoc'], 2, /--engine-sign and --sign-wait on macOS only/],
    ['linux', ['--sign-wait', '600000'], 2, /--engine-sign and --sign-wait on macOS only/],
    ['win32', ['--engine'], 2, /--engine on macOS and Linux only/],
  ]) {
    const f = fixture(t, {platform});
    const r = await invoke(f.deps, args);
    assert.equal(r.status, status, r.stderr);
    assert.match(r.stderr, words);
    assert.deepEqual(f.events, [], 'invalid flags cannot start downloads');
  }
});

// ---- what install says of approval ----

test('a build beside the approved engine is pending: install names cua engine approve with the owner at the console', async t => {
  const r = await invoke(fixture(t).deps, ['--engine']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^built cua's engine aaaaaaaaaaaa at \/fixture\/pending\/cua Engine\.app, signed with the configured identity; a new build is pending; cua engine approve to use it \(the owner at the console\)$/m);
  const again = await invoke(fixture(t, {build: async () => ({...built, changed: false})}).deps, ['--engine']);
  assert.match(again.stdout, /^cua's engine aaaaaaaaaaaa at \/fixture\/pending\/cua Engine\.app is already this build, signed with the configured identity; a new build is pending; cua engine approve to use it \(the owner at the console\)$/m);
  const unapproved = await invoke(fixture(t, {build: async () => ({...built, bundlePath: '/fixture/cua Engine.app', changed: false, pending: false})}).deps, ['--engine']);
  assert.match(unapproved.stdout, /^cua's engine aaaaaaaaaaaa at \/fixture\/cua Engine\.app is already this build, signed with the configured identity; not approved yet: cua engine approve \(the owner at the console\)$/m);
});

test('an engine already approved at this build is reported approved', async t => {
  const f = fixture(t, {build: async () => ({...built, bundlePath: '/fixture/cua Engine.app', changed: false, pending: false}), installed: () => ({build: BUILD})});
  const r = await invoke(f.deps, ['--engine']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^cua's engine aaaaaaaaaaaa at \/fixture\/cua Engine\.app is already this build, signed with the configured identity, and approved$/m);
  assert.equal(JSON.parse((await invoke(f.deps, ['--engine', '--json'])).stdout).engine.approved, true);
});

// Path (3) of design ruling 1376's review: a build below the minimum pending in the slot beside the bundle install leaves
// in place is what `cua engine approve` would take first (approveCandidate), and approve refuses it; install's final
// line and its failure's remedy say to remove the slot rather than to approve, naming the version found ("unreadable"
// for one it cannot read), the minimum, and that approve refuses that build (ruling 1384).
test('install beside a stale pending build says to remove it before approving, after a build or a failed one', async t => {
  const stale = dir => ({build: 'c'.repeat(64), engineVersion: '0.1.0', bundlePath: join(dir, 'pending', 'cua Engine.app'), builtAt: null});
  const REFUSES = 'build cccccccccccc pending beside it is version 0.1.0, below the minimum 0.2.0; cua engine approve refuses it: ';
  const inPlace = async () => ({...built, bundlePath: '/fixture/cua Engine.app', engineVersion: '0.3.7', changed: false, pending: false});
  const f = fixture(t, {build: inPlace, pending: stale});
  const r = await invoke(f.deps, ['--engine']);
  assert.equal(r.status, 0, r.stderr);
  const dir = f.builds[0].dir;
  const line = r.stdout.split('\n').find(text => text.startsWith('cua\'s engine'));
  assert.equal(line, `cua's engine aaaaaaaaaaaa at /fixture/cua Engine.app is already this build, signed with the configured identity; not approved yet: ${REFUSES}remove ${join(dir, 'pending')} and ${join(dir, 'pending.json')}, then cua engine approve (the owner at the console) approves this build`);
  // A failed build beside the same slot: the retry removes the slot first.
  const failed = fixture(t, {build: async () => { throw new CuaError('engine_build_failed', 'swift build failed (exit 1)'); }, pending: stale});
  const answer = JSON.parse((await invoke(failed.deps, ['--json'])).stdout).engine;
  const at = failed.builds[0].dir;
  assert.equal(answer.pending, null, 'nothing approvable pending');
  assert.match(answer.hint, new RegExp(`${escape(REFUSES)}remove ${escape(join(at, 'pending'))} and ${escape(join(at, 'pending.json'))}, then run \`cua install --engine\`, then \`cua engine approve\` with the owner at the console; fixture is installed and active$`));
  // A version install cannot read is said as unreadable.
  const unread = fixture(t, {build: inPlace, pending: dir => ({...stale(dir), engineVersion: 'nightly'})});
  const unreadLine = (await invoke(unread.deps, ['--engine'])).stdout.split('\n').find(text => text.startsWith('cua\'s engine'));
  assert.ok(unreadLine.includes('; not approved yet: build cccccccccccc pending beside it is version unreadable, below the minimum 0.2.0; cua engine approve refuses it: remove '), unreadLine);
  // No stale slot: the words as before.
  const plain = await invoke(fixture(t, {build: inPlace}).deps, ['--engine']);
  assert.match(plain.stdout, /; not approved yet: cua engine approve \(the owner at the console\)$/m);
});
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
