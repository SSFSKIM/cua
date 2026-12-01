// flip-merge-check.mjs against scratch repositories whose F is planted: a clean merge passes, and an F that leaves out
// part of the flip fails. Run: node --test docs/evidence/2026-11-30-m5-flip-F/flip-merge-check.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'flip-merge-check.mjs');
const TEN = Array.from({length: 10}, (_, i) => `line ${i + 1}`);

// A scratch repository: base; the flip (a.txt line 2); H (a.txt line 9, and a file the flip never touches); F, the
// flip merged into H. -> {dir, git, refs: {base, flip, H, F}, notes(path, value), run(F, notes?)}.
function scratchRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'flip-check-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], {cwd: dir, encoding: 'utf8'}).trim();
  const write = (file, lines) => writeFileSync(join(dir, file), `${lines.join('\n')}\n`);
  git('init', '-q', '-b', 'main');
  write('a.txt', TEN);
  write('other.txt', ['x']);
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  const base = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'flip');
  write('a.txt', TEN.map((l, i) => (i === 1 ? 'flip' : l)));
  git('commit', '-q', '-am', 'flip');
  const flip = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'h', base);
  write('a.txt', TEN.map((l, i) => (i === 8 ? 'h' : l)));
  write('other.txt', ['y']);
  git('commit', '-q', '-am', 'H');
  const H = git('rev-parse', 'HEAD');
  git('merge', '-q', '--no-ff', '-m', 'F', flip);
  const F = git('rev-parse', 'HEAD');
  const notes = value => { const path = join(dir, 'notes.json'); writeFileSync(path, JSON.stringify(value)); return path; };
  const run = (f, value = {}) => {
    const result = spawnSync(process.execPath, [SCRIPT, H, f, base, flip, '--notes', notes(value)], {cwd: dir, encoding: 'utf8'});
    return {status: result.status, out: result.stdout, err: result.stderr};
  };
  return {dir, git, write, refs: {base, flip, H, F}, run};
}

test('a clean merge of the flip passes: its one hunk is paired, nothing is unpaired', t => {
  const repo = scratchRepo(t);
  const {status, out} = repo.run(repo.refs.F);
  assert.equal(status, 0, out);
  assert.match(out, /^- same `[0-9a-f]{12}` `@@ -1,5 \+1,5 @@`$/m);
  assert.match(out, /^Check passed/m);
});

test('an F that drops a flip hunk fails, naming it; a note that accounts for it passes', t => {
  const repo = scratchRepo(t);
  // F keeps H's a.txt: the flip's line 2 is gone, and git diff H F has no hunk to visit.
  repo.git('checkout', '-q', repo.refs.H);
  repo.git('commit', '-q', '--allow-empty', '-m', 'F without the flip');
  const dropped = repo.git('rev-parse', 'HEAD');
  const {status, out} = repo.run(dropped);
  assert.equal(status, 1, out);
  const id = /^- flip `([0-9a-f]{12})` `@@ -1,5 \+1,5 @@`: NO NOTE$/m.exec(out)?.[1];
  assert.ok(id, out);
  assert.match(out, new RegExp(`a\\.txt: the flip's hunk ${id} .* has no note`));
  const accounted = repo.run(dropped, {'a.txt': {[`flip:${id}`]: 'deliberately left out (scratch)'}});
  assert.equal(accounted.status, 0, accounted.out);
  assert.match(accounted.out, /^- flip `[0-9a-f]{12}` `@@ -1,5 \+1,5 @@`: deliberately left out \(scratch\)$/m);
});

test('a note that names no unpaired hunk, on either side, fails', t => {
  const repo = scratchRepo(t);
  const {status, out} = repo.run(repo.refs.F, {'a.txt': {'flip:000000000000': 'stale'}});
  assert.equal(status, 1, out);
  assert.match(out, /a\.txt: the note for flip:000000000000 names no unpaired hunk/);
});
