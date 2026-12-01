// The O0 source pinned at preparation (scripts/hosted-sittings/pin.mjs): the setup step, never the TCC writer, fetches
// the design spec at one full commit (the entry's own, O0_COMMIT, unless the workflow names a later one) and writes it
// to a run-owned file the writer reads. git is a spy here.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pinDecision} from '../../scripts/hosted-sittings/pin.mjs';
import {DECISION_SPEC, O0_COMMIT} from '../../scripts/hosted-sittings/tcc.mjs';

const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_TEMP: '/t'};
const TIP = 'e'.repeat(40), BRANCH = 'refs/remotes/origin/docs/117-progress';
// `tip`: what FETCH_HEAD names after the branch's fetch; `branchFails`: that fetch fails (a cached tracking ref may still hold anything).
function spies({present = false, fetched = O0_COMMIT, reviewed = [], branchFails = false} = {}) {
  const calls = [], written = [];
  const git = args => {
    calls.push(args.join(' '));
    if (args[0] === 'cat-file') { if (!present && !calls.some(c => c.startsWith('fetch'))) throw new Error('missing'); return ''; }
    if (args[0] === 'fetch') { if (branchFails && args.includes('refs/heads/docs/117-progress')) throw new Error('could not read from remote'); return ''; }
    if (args[0] === 'rev-parse') return `${calls.at(-2)?.includes('docs/117-progress') ? TIP : fetched}\n`;
    if (args[0] === 'show') return '## Decision Log\n';
    // `merge-base --is-ancestor <commit> <reviewed>`: true for the pairs `reviewed` names.
    if (args[0] === 'merge-base') { if (!reviewed.includes(`${args[2]} ${args[3]}`)) throw new Error('not an ancestor'); return ''; }
    throw new Error(args.join(' '));
  };
  return {calls, written, deps: {env: HOSTED, platform: 'darwin', git, write: (path, text) => written.push([path, text])}};
}

test('by default the entry\'s own commit is fetched, checked and its spec written where the writer reads it', () => {
  const {calls, written, deps} = spies();
  const pin = pinDecision(deps);
  assert.deepEqual(pin, {sha: O0_COMMIT, file: `/t/hosted-sittings-decision/design-${O0_COMMIT}.md`,
    env: {CUA_HOSTED_DECISION_FILE: `/t/hosted-sittings-decision/design-${O0_COMMIT}.md`, CUA_HOSTED_DECISION_SHA: O0_COMMIT}});
  assert.deepEqual(calls, [`cat-file -e ${O0_COMMIT}^{commit}`, `fetch -q --depth 1 origin ${O0_COMMIT}`, 'rev-parse FETCH_HEAD', `cat-file -e ${O0_COMMIT}^{commit}`, `show ${O0_COMMIT}:${DECISION_SPEC}`]);
  assert.deepEqual(written, [[pin.file, '## Decision Log\n']]);
});

test('a commit already present is not fetched; a later commit may be named, in full only, and only from the reviewed branch', () => {
  const later = 'a'.repeat(40);
  const {calls, deps} = spies({present: true, reviewed: [`${later} ${TIP}`]});
  assert.equal(pinDecision({...deps, commit: later}).sha, later);
  assert.ok(!calls.some(c => c.startsWith('fetch -q --depth')));
  // The ancestry is tested against the tip this run fetched (FETCH_HEAD), never a ref a checkout may hold from before.
  assert.deepEqual(calls.filter(c => /^(fetch|merge-base|rev-parse)/.test(c)), [`merge-base --is-ancestor ${later} ${O0_COMMIT}`, 'fetch -q origin refs/heads/docs/117-progress', 'rev-parse FETCH_HEAD', `merge-base --is-ancestor ${later} ${TIP}`]);
  // A failed fetch: a cached tracking ref that holds the candidate proves nothing, so the override is refused.
  const cached = spies({present: true, branchFails: true, reviewed: [`${later} ${BRANCH}`, `${later} ${TIP}`]});
  assert.throws(() => pinDecision({...cached.deps, commit: later}), /could not fetch docs\/117-progress/);
  assert.ok(!cached.calls.some(c => c.startsWith('show')) && !cached.written.length);
  // A commit on no reviewed source is refused before its spec is read; an ancestor of the default is reviewed.
  const stray = spies({present: true});
  assert.throws(() => pinDecision({...stray.deps, commit: 'c'.repeat(40)}), /not on a reviewed source/);
  assert.ok(!stray.calls.some(c => c.startsWith('show')) && !stray.written.length);
  const older = 'd'.repeat(40);
  assert.equal(pinDecision({...spies({present: true, reviewed: [`${older} ${O0_COMMIT}`]}).deps, commit: older}).sha, older);
  assert.throws(() => pinDecision({...spies().deps, commit: 'db775127'}), /a full commit/);
  assert.throws(() => pinDecision({...spies({fetched: 'b'.repeat(40)}).deps}), /fetched b{40}, not db775127/);
});

test('off a GitHub-hosted runner nothing is fetched or written', () => {
  const {calls, written, deps} = spies();
  assert.throws(() => pinDecision({...deps, env: {}}), /refused/);
  assert.deepEqual([calls, written], [[], []]);
});

// The whole-branch review's sweep#9: the CI gate default-selection-approved reads the pin's env file
// (`pin-decision --decision-env`, KEY=value lines, GitHub's environment-file format) as data, never sourcing it as shell: a
// runner temp path with a space, or shell syntax in it, reaches the variables exactly and runs nothing. The gate's own
// lines are run here up to its lane script, with `node` a stub writing the file as scripts/hosted-sittings.mjs does.
test('the default-selection-approved gate reads the decision pin as data: a temp path with a space or shell syntax is kept exact and never run', () => {
  const config = readFileSync(new URL('../../.github/ci-kit.yml', import.meta.url), 'utf8');
  const gate = /^ {2}- name: default-selection-approved\n((?: {4}.*\n|\n)+)/m.exec(config)?.[1];
  const run = /^ {4}run: \|\n((?: {6}.*\n)+)/m.exec(gate ?? '')?.[1]?.split('\n').map(line => line.slice(6));
  assert.ok(run, 'the gate\'s run lines');
  const lane = run.findIndex(line => line.startsWith('sh scripts/accept/'));
  assert.ok(lane > 0, 'the lane script');
  const root = mkdtempSync(join(tmpdir(), 'pin-gate-'));
  try {
    const temp = join(root, 'runner temp $(touch pwned) `touch pwned`');
    mkdirSync(temp);
    const sha = O0_COMMIT;
    const stub = `node() { [ "$2" = pin-decision ] && [ "$3" = --decision-env ] || exit 9; printf 'CUA_HOSTED_DECISION_FILE=%s\\nCUA_HOSTED_DECISION_SHA=%s\\n' "$RUNNER_TEMP/hosted-sittings-decision/design-${sha}.md" ${sha} >> "$4"; }`;
    const script = [stub, ...run.slice(0, lane), 'printf "%s\\n" "$CUA_HOSTED_DECISION_FILE" "$CUA_HOSTED_DECISION_SHA"'].join('\n');
    const out = spawnSync('/bin/sh', ['-c', script], {cwd: root, env: {PATH: process.env.PATH, RUNNER_TEMP: temp}, encoding: 'utf8', timeout: 30_000});
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, `${temp}/hosted-sittings-decision/design-${sha}.md\n${sha}\n`);
    assert.ok(!existsSync(join(root, 'pwned')), 'nothing in the path was run');
  } finally { rmSync(root, {recursive: true, force: true}); }
});

// Sitting E's approved lane (runs 46694197746, 46694197733) exited 9 before the script ran: Node takes `--env-file` as
// its own option wherever it stands, the script's arguments included, and refuses a file that is not there yet. The
// script's flag is `--decision-env`. Run as the gate runs it, a real child process, its git stubbed by a preloaded
// module (no fetch, no checkout read): the new spelling writes the file, the old one never reaches the script.
test('pin-decision writes its variables to --decision-env as a child process; the old --env-file never reaches the script', {skip: process.platform !== 'darwin' && 'pinDecision runs only on macOS'}, () => {
  const root = mkdtempSync(join(tmpdir(), 'pin-cli-'));
  try {
    const preload = join(root, 'git-stub.mjs');
    writeFileSync(preload, [
      "import {createRequire, syncBuiltinESMExports} from 'node:module';",
      "const cp = createRequire(import.meta.url)('node:child_process'), real = cp.execFileSync;",
      "cp.execFileSync = (cmd, args, options) => cmd !== '/usr/bin/git' ? real(cmd, args, options)",
      "  : args[2] === 'cat-file' ? '' : args[2] === 'show' ? 'the design spec\\n' : (() => { throw new Error(`unstubbed git ${args[2]}`); })();",
      'syncBuiltinESMExports();'].join('\n'));
    const env = {PATH: process.env.PATH, RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_TEMP: root};
    const cli = flag => spawnSync(process.execPath, ['--import', preload, 'scripts/hosted-sittings.mjs', 'pin-decision', flag, join(root, `${flag.slice(2)}.env`)],
      {cwd: new URL('../..', import.meta.url), env, encoding: 'utf8', timeout: 30_000});
    const ok = cli('--decision-env');
    const file = join(root, 'hosted-sittings-decision', `design-${O0_COMMIT}.md`);
    const lines = `CUA_HOSTED_DECISION_FILE=${file}\nCUA_HOSTED_DECISION_SHA=${O0_COMMIT}\n`;
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(readFileSync(join(root, 'decision-env.env'), 'utf8'), lines);
    assert.equal(readFileSync(file, 'utf8'), 'the design spec\n');
    const old = cli('--env-file');
    assert.equal(old.status, 9, old.stderr);
    assert.match(old.stderr, /env-file\.env: not found/);
    assert.ok(!existsSync(join(root, 'env-file.env')), 'the script never ran');
  } finally { rmSync(root, {recursive: true, force: true}); }
});
