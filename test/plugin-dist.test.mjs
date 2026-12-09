// The plugin's distribution (#661, #635; scripts/plugin-dist.mjs): the `dist` branch Claude Code clones and installs
// from holds the npm package set, closed under its own references, under the ceiling, with main's version, and the
// same engine source, so `cua install --engine` and doctor's source build read the same build id from either copy.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DIST_BRANCH, DIST_REPO, commitDist, distMarketplace, distPaths, distProblems, distTree, exportDist, sourceOf, verifyDist} from '../scripts/plugin-dist.mjs';
import {engineBuild} from '../src/runtime/engine-bundle.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const json = path => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const git = (...args) => execFileSync('git', args, {cwd: ROOT, encoding: 'utf8'}).trim();

let built;  // one build for the file: npm pack and the plumbing take a few seconds
const build = () => {
  if (built) return built;
  const paths = distPaths(ROOT);
  const tree = distTree(ROOT, paths);
  const dir = mkdtempSync(join(tmpdir(), 'plugin-dist-test-'));
  exportDist(ROOT, tree, dir);
  return (built = {paths, tree, dir});
};
test.after(() => built && rmSync(built.dir, {recursive: true, force: true}));
// A dist commit names HEAD as its source, so commitDist builds one only from a checkout that is HEAD, as CI's is.
const SKIP_DIRTY = 'the checkout differs from HEAD, and commitDist refuses to name HEAD for it';
const dirty = () => Boolean(git('status', '--porcelain', '--untracked-files=no'));

test('the dist set ships: the plugin\'s own files, no records, specs or suite, every reference inside it, under the ceiling', () => {
  const {paths} = build();
  assert.deepEqual(distProblems(ROOT, paths), []);
  assert.ok(paths.length > 300, `${paths.length} files`);
});

test('the dist commit carries main\'s version, serves the plugin from itself, names the main commit it was built from, and is the bot\'s', t => {
  if (dirty()) return t.skip(SKIP_DIRTY);
  const {dir, paths, tree} = build();
  const {sha} = commitDist(ROOT, {parent: null, paths});
  assert.equal(git('rev-parse', `${sha}^{tree}`), tree);
  assert.deepEqual(verifyDist(ROOT, sha), []);
  assert.equal(sourceOf(git('log', '-1', '--format=%B', sha)), git('rev-parse', 'HEAD'));
  assert.equal(git('log', '-1', '--format=%an <%ae> / %cn', sha), 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com> / github-actions[bot]');
  const market = JSON.parse(readFileSync(join(dir, '.claude-plugin/marketplace.json'), 'utf8'));
  assert.deepEqual(market.plugins.map(p => p.source), ['./']);
  // Everything but the source is main's entry.
  assert.deepEqual(market, JSON.parse(distMarketplace(readFileSync(join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'))));
});

test('main\'s marketplace entry installs the plugin from the dist branch, so a machine registered on main gets the slim copy', () => {
  const [entry] = json('.claude-plugin/marketplace.json').plugins;
  assert.deepEqual(entry.source, {source: 'github', repo: DIST_REPO, ref: DIST_BRANCH});
  assert.equal(entry.version, json('.claude-plugin/plugin.json').version);
});

test('a dist tree that has not changed makes no commit: dist moves only when what it holds does', t => {
  if (dirty()) return t.skip(SKIP_DIRTY);
  const {paths, tree} = build();
  const {sha} = commitDist(ROOT, {parent: null, paths});
  assert.deepEqual(commitDist(ROOT, {parent: sha, paths}), {sha, tree, unchanged: true});
});

test('the dist copy\'s engine source gives the checkout\'s build id, and its executables keep their mode', () => {
  const {dir} = build();
  assert.equal(engineBuild({sourceRoot: join(dir, 'native', 'engine'), assembler: join(dir, 'src', 'runtime', 'engine-bundle.mjs')}), engineBuild());
  for (const path of ['bin/cua.mjs', 'bin/cua-codex-compat', 'hooks/cua-approve.sh'])
    assert.ok(statSync(join(dir, path)).mode & 0o100, `${path} is executable in the dist copy`);
});

test('the check names what would break an install: a dangling import, an excluded tree, a configured path absent, a version apart', () => {
  const root = mkdtempSync(join(tmpdir(), 'plugin-dist-fake-'));
  try {
    const files = {
      '.claude-plugin/plugin.json': JSON.stringify({version: '1.0.1', mcpServers: {s: {args: ['${CLAUDE_PLUGIN_ROOT}/cua-shim.mjs']}}}),
      '.claude-plugin/marketplace.json': JSON.stringify({plugins: [{name: 'cua', version: '1.0.0', source: './'}]}),
      'cua-shim.mjs': "import {main} from './src/cli.mjs';\n", 'bin/cua.mjs': '', 'hooks/cua-approve.sh': '',
      'hooks/hooks.json': JSON.stringify({modules: ['./mods/register.tsx'], hooks: {E: [{hooks: [{command: 'bash "${CLAUDE_PLUGIN_ROOT}/hooks/gone.sh"'}]}]}}),
      'hooks/mods/register.tsx': "import {x} from './guard/secrets';\n", 'hooks/mods/guard/secrets.tsx': '',
      'skills/cua-remote/SKILL.md': '', 'test/fixture.mjs': '',
    };
    for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(root, path)), {recursive: true}); writeFileSync(join(root, path), text); }
    assert.deepEqual(distProblems(root, Object.keys(files)).sort(), [
      'cua-shim.mjs references ./src/cli.mjs, which is not in the dist set',
      'marketplace.json names cua 1.0.0, plugin.json 1.0.1',
      'test/fixture.mjs is in an excluded tree',
      'the plugin\'s configuration runs hooks/gone.sh, which is not in the dist set',
    ]);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
