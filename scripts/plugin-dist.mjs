#!/usr/bin/env node
// The plugin's distribution (#661, #635): the `dist` branch, which Claude Code clones as the marketplace
// (`claude plugin marketplace add SSFSKIM/cua#dist`) and installs the plugin from. It holds what the plugin runs and
// nothing else: the npm package set (package.json `files`, the set the suite already treats as what ships), limited
// to the files the commit tracks. `main` keeps its evidence, specs and tests; a shallow clone of `main` is its whole
// tree (about 430 MB packed in 2026-12, nearly all docs/evidence), a clone of `dist` about 3 MB.
//
//   node scripts/plugin-dist.mjs check            the working tree's dist set: list problems, exit 1 on any
//   node scripts/plugin-dist.mjs list             print the dist set's paths
//   node scripts/plugin-dist.mjs verify <commit>   a dist commit against the main commit its message names
//   node scripts/plugin-dist.mjs export <dir>      the index's dist tree, written as a clone of it would hold it
//   node scripts/plugin-dist.mjs commit [--parent <ref>]
//       write HEAD's dist tree as a commit on <ref> (default origin/dist; none when absent) with git plumbing, the
//       blobs and modes HEAD has; print its sha, or `unchanged` when the tree is <ref>'s. Writes no ref and no file
//       in the working tree. The workflow .github/workflows/plugin-dist.yml pushes what it prints to `dist`.
import {spawnSync, execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

export const DIST_BRANCH = 'dist';
export const DIST_REPO = 'SSFSKIM/cua';
// The ceiling the dist tree is held under: 11 MB in 2026-12. #635's bar for an installed plugin is about 150 MB.
export const DIST_CEILING = 50 * 1024 * 1024;
// What the plugin's own configuration runs, beyond the package's entry points.
export const DIST_REQUIRED = ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', 'cua-shim.mjs', 'bin/cua.mjs',
  'hooks/hooks.json', 'hooks/cua-approve.sh', 'hooks/mods/register.tsx', 'skills/cua-remote/SKILL.md'];
// Trees that never ship: the records, the specs and the suite.
export const DIST_EXCLUDED = ['docs/evidence/', 'docs/doperpowers/', 'test/', 'tests/', '.github/'];
const MARKETPLACE = '.claude-plugin/marketplace.json';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const git = (root, args, opts = {}) => execFileSync('git', args, {cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, ...opts});

// npm's file list for the package (package.json `files`, plus what npm always adds), as the suite reads it.
export function packedPaths(root = ROOT) {
  const listing = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {cwd: root, encoding: 'utf8', maxBuffer: 1 << 26});
  if (listing.status !== 0) throw new Error(`npm pack --dry-run failed: ${listing.stderr}`);
  const listed = JSON.parse(listing.stdout);  // an array before npm 12, an object keyed by package name since
  return (Array.isArray(listed) ? listed[0] : Object.values(listed)[0]).files.map(f => f.path);
}

// The dist set: the packed paths the checkout tracks, sorted. npm reads the disk, so an untracked file under a listed
// directory (a local build's output) is dropped here; the commit is built from git's index, not the disk.
export function distPaths(root = ROOT) {
  const tracked = new Set(git(root, ['ls-files', '-z']).split('\0').filter(Boolean));
  return packedPaths(root).filter(path => tracked.has(path)).sort();
}

// dist's marketplace.json: main's, with every plugin entry served from the dist checkout itself. main's entry points
// at the `dist` branch, so a machine still registered as plain SSFSKIM/cua installs the slim copy too.
export function distMarketplace(text) {
  const manifest = JSON.parse(text);
  for (const plugin of manifest.plugins) plugin.source = './';
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

// Relative module specifiers and `new URL('<relative>', import.meta.url)` references in a source file.
const REFERENCES = [
  /\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  /\bimport\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g,
  /\bimport\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  /\bnew URL\(\s*['"](\.{1,2}\/[^'"]*)['"]\s*,\s*import\.meta\.url/g,
];
const CODE = /\.(mjs|js|cjs|ts|tsx)$/;

// What is wrong with a dist set, as sentences; none when it ships. `root` is where the files are read.
export function distProblems(root, paths) {
  const problems = [];
  const set = new Set(paths);
  const dirs = new Set(paths.flatMap(path => path.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))));
  const present = path => set.has(path) || dirs.has(path);
  for (const path of DIST_REQUIRED) if (!set.has(path)) problems.push(`${path} is not in the dist set`);
  for (const path of paths) if (DIST_EXCLUDED.some(tree => path.startsWith(tree))) problems.push(`${path} is in an excluded tree`);
  const bytes = paths.reduce((sum, path) => sum + statSync(join(root, path)).size, 0);
  if (bytes > DIST_CEILING) problems.push(`the dist set is ${(bytes / 1048576).toFixed(1)} MB, over the ${DIST_CEILING / 1048576} MB ceiling`);
  for (const path of paths.filter(p => CODE.test(p))) {
    const source = readFileSync(join(root, path), 'utf8');
    for (const pattern of REFERENCES) for (const [, spec] of source.matchAll(pattern)) {
      const target = normalize(join(dirname(path), spec)).replace(/\/$/, '');
      if (target === '.' || target.startsWith('..')) continue;
      // TypeScript modules (the hooks' mods) import without an extension.
      const resolves = present(target) || (/\.tsx?$/.test(path) && ['.tsx', '.ts'].some(ext => set.has(target + ext)));
      if (!resolves) problems.push(`${path} references ${spec}, which is not in the dist set`);
    }
  }
  // The paths the plugin's configuration runs from its root.
  const configured = text => [...text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"'\\]+)/g)].map(([, path]) => path);
  const hooks = JSON.parse(readFileSync(join(root, 'hooks/hooks.json'), 'utf8'));
  for (const path of [...configured(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8')),
    ...configured(readFileSync(join(root, 'hooks/hooks.json'), 'utf8')), ...(hooks.modules ?? []).map(m => normalize(join('hooks', m)))])
    if (!present(path)) problems.push(`the plugin's configuration runs ${path}, which is not in the dist set`);
  const plugin = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'));
  const market = JSON.parse(readFileSync(join(root, MARKETPLACE), 'utf8'));
  for (const entry of market.plugins) if (entry.version !== plugin.version) problems.push(`marketplace.json names ${entry.name} ${entry.version}, plugin.json ${plugin.version}`);
  return problems;
}

// The index's dist tree (its blobs and modes, marketplace.json rewritten), written to the object store: its id.
export function distTree(root = ROOT, paths = distPaths(root)) {
  const index = join(mkdtempSync(join(tmpdir(), 'plugin-dist-')), 'index');
  const env = {...process.env, GIT_INDEX_FILE: index};
  try {
    const staged = git(root, ['--literal-pathspecs', 'ls-files', '-s', '-z', '--', ...paths]).split('\0').filter(Boolean);
    const lines = staged.map(line => {
      const [meta, path] = line.split('\t');
      const [mode, blob] = meta.split(' ');
      if (path !== MARKETPLACE) return `${mode} ${blob}\t${path}`;
      const text = git(root, ['cat-file', 'blob', blob]);
      const rewritten = git(root, ['hash-object', '-w', '--stdin'], {input: distMarketplace(text)}).trim();
      return `${mode} ${rewritten}\t${path}`;
    });
    git(root, ['read-tree', '--empty'], {env});
    git(root, ['update-index', '--index-info'], {env, input: `${lines.join('\n')}\n`});
    return git(root, ['write-tree'], {env}).trim();
  } finally {
    rmSync(dirname(index), {recursive: true, force: true});
  }
}

// The commits dist holds are the bot's, whoever builds one (a person's identity never enters the public branch).
const BOT = '41898282+github-actions[bot]@users.noreply.github.com';
const BOT_IDENTITY = {GIT_AUTHOR_NAME: 'github-actions[bot]', GIT_AUTHOR_EMAIL: BOT, GIT_COMMITTER_NAME: 'github-actions[bot]', GIT_COMMITTER_EMAIL: BOT};

// HEAD's dist tree as a commit on `parent` (a ref, or null for a root commit): {sha, tree, unchanged}. The commit
// names HEAD as its source, so a checkout whose index or tracked files differ from HEAD is refused: what it would
// build is not HEAD's.
export function commitDist(root = ROOT, {parent = `origin/${DIST_BRANCH}`, paths} = {}) {
  const dirty = git(root, ['status', '--porcelain', '--untracked-files=no']).trim();
  if (dirty) throw new Error(`the checkout differs from HEAD, so a dist commit naming HEAD would not be HEAD's files:\n${dirty}`);
  const tree = distTree(root, paths ?? distPaths(root));
  const parentSha = parent && git(root, ['rev-parse', '--verify', '-q', `${parent}^{commit}`], {stdio: ['ignore', 'pipe', 'ignore']}).trim();
  if (parentSha && git(root, ['rev-parse', `${parentSha}^{tree}`]).trim() === tree) return {sha: parentSha, tree, unchanged: true};
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  const {version} = JSON.parse(git(root, ['show', `${head}:.claude-plugin/plugin.json`]));
  const message = `dist: main ${head} (cua ${version})\n\nThe plugin's files of ${head}, built by scripts/plugin-dist.mjs.\n`;
  const sha = git(root, ['commit-tree', tree, ...(parentSha ? ['-p', parentSha] : []), '-F', '-'], {input: message, env: {...process.env, ...BOT_IDENTITY}}).trim();
  return {sha, tree, unchanged: false};
}

// The main commit a dist commit names in its message (`dist: main <sha> (cua <version>)`).
export const sourceOf = message => message.match(/^dist: main ([0-9a-f]{40}) /)?.[1] ?? null;

// What is wrong with a dist commit against the main commit it names, as sentences: its plugin.json and its
// marketplace.json's entries must carry that commit's plugin.json version, and its marketplace must serve the plugin
// from itself. Needs the named commit's objects (the workflow builds on it; the suite on HEAD).
export function verifyDist(root, commit) {
  const problems = [];
  const message = git(root, ['log', '-1', '--format=%B', commit]);
  const source = sourceOf(message);
  if (!source) return [`${commit}'s message names no main commit: ${message.split('\n')[0]}`];
  const json = (rev, path) => JSON.parse(git(root, ['show', `${rev}:${path}`]));
  const version = json(source, '.claude-plugin/plugin.json').version;
  const plugin = json(commit, '.claude-plugin/plugin.json');
  if (plugin.version !== version) problems.push(`dist's plugin.json is ${plugin.version}, main ${source}'s ${version}`);
  for (const entry of json(commit, MARKETPLACE).plugins) {
    if (entry.version !== version) problems.push(`dist's marketplace.json names ${entry.name} ${entry.version}, main ${source}'s plugin.json ${version}`);
    if (entry.source !== './') problems.push(`dist's marketplace.json serves ${entry.name} from ${JSON.stringify(entry.source)}, not from itself`);
  }
  return problems;
}

// A dist tree's (or commit's) files, written under `dir` as Claude Code's clone of it would hold them.
// The archive goes through a file, not through tar's stdin: tar may stop reading at the end-of-archive marker, before
// the record padding git archive adds, and a node write still in flight then fails with EPIPE (#698).
export function exportDist(root, treeish, dir) {
  mkdirSync(dir, {recursive: true});
  const scratch = mkdtempSync(join(tmpdir(), 'plugin-dist-archive-'));
  try {
    const file = join(scratch, 'dist.tar');
    const archive = spawnSync('git', ['archive', '--format=tar', '-o', file, treeish], {cwd: root, encoding: 'utf8'});
    if (archive.status !== 0) throw new Error(`git archive failed: ${archive.stderr}`);
    execFileSync('tar', ['-x', '-f', file, '-C', dir]);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'verify' && rest[0]) {
    const problems = verifyDist(ROOT, rest[0]);
    for (const problem of problems) console.error(`plugin-dist: ${problem}`);
    return problems.length ? 1 : 0;
  }
  if (command === 'export' && rest[0]) {
    const tree = distTree(ROOT);
    exportDist(ROOT, tree, rest[0]);
    console.log(tree);
    return 0;
  }
  if (command === 'list') { for (const path of distPaths()) console.log(path); return 0; }
  if (command === 'check') {
    const paths = distPaths();
    const problems = distProblems(ROOT, paths);
    for (const problem of problems) console.error(`plugin-dist: ${problem}`);
    if (!problems.length) console.log(`plugin-dist: ${paths.length} files, ${(paths.reduce((s, p) => s + statSync(join(ROOT, p)).size, 0) / 1048576).toFixed(1)} MB`);
    return problems.length ? 1 : 0;
  }
  if (command === 'commit') {
    const at = rest.indexOf('--parent');
    const parent = at >= 0 ? rest[at + 1] : `origin/${DIST_BRANCH}`;
    const resolved = parent && spawnSync('git', ['rev-parse', '--verify', '-q', `${parent}^{commit}`], {cwd: ROOT}).status === 0 ? parent : null;
    const {sha, unchanged} = commitDist(ROOT, {parent: resolved});
    console.log(unchanged ? 'unchanged' : sha);
    return 0;
  }
  console.error('usage: node scripts/plugin-dist.mjs check | list | commit [--parent <ref>] | verify <commit> | export <dir>');
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
