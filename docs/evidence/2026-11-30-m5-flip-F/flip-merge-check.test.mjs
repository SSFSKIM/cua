// flip-merge-check.mjs against scratch repositories whose F is planted: a clean merge passes, and an F that leaves out
// part of the flip fails. Run: node --test docs/evidence/2026-11-30-m5-flip-F/flip-merge-check.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync} from 'node:fs';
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
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], {cwd: dir, encoding: 'utf8'}).trim();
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
  assert.match(out, /^- same `[0-9a-f]{12}#1` `@@ -1,5 \+1,5 @@`$/m);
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
  const id = /^- flip `([0-9a-f]{12}#1)` `@@ -1,5 \+1,5 @@`: NO NOTE$/m.exec(out)?.[1];
  assert.ok(id, out);
  assert.match(out, new RegExp(`a\\.txt: the flip's hunk ${id} .* has no note`));
  const accounted = repo.run(dropped, {'a.txt': {[`flip:${id}`]: 'deliberately left out (scratch)'}});
  assert.equal(accounted.status, 0, accounted.out);
  assert.match(accounted.out, /^- flip `[0-9a-f]{12}#1` `@@ -1,5 \+1,5 @@`: deliberately left out \(scratch\)$/m);
});

test('a note that names no unpaired hunk, on either side, fails', t => {
  const repo = scratchRepo(t);
  const {status, out} = repo.run(repo.refs.F, {'a.txt': {'flip:000000000000': 'stale'}});
  assert.equal(status, 1, out);
  assert.match(out, /a\.txt: the note for flip:000000000000 names no unpaired hunk/);
});

// Hunks say nothing of a mode or a binary file (F's review, P1-5).
test('an F that changes a flip file\'s mode fails, naming the entry the flip makes it', t => {
  const repo = scratchRepo(t);
  repo.git('checkout', '-q', repo.refs.F);
  repo.git('update-index', '--chmod=+x', 'a.txt');
  repo.git('commit', '-q', '-m', 'F with a.txt executable');
  const {status, out} = repo.run(repo.git('rev-parse', 'HEAD'));
  assert.equal(status, 1, out);
  assert.match(out, /^- entry `100755 blob` \(expected `100644 blob`\)$/m);
  assert.match(out, /a\.txt: its entry in F is 100755 blob, where the flip makes it 100644 blob/);
});

// A scratch repository from file states: `base` {path: content}, then `flip` and `h` each {path: content | null
// (deleted) | {chmod: '+x' | '-x'}}, F the flip merged into H. -> {git, dir, refs, run(F, notes?), commitOn(ref, changes)}.
function planted(t, {base, flip, h}) {
  const dir = mkdtempSync(join(tmpdir(), 'flip-check-planted-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '--literal-pathspecs', ...args], {cwd: dir, encoding: 'utf8'}).trim();
  const apply = changes => {
    for (const [file, change] of Object.entries(changes)) {
      if (change === null) git('rm', '-q', '--', file);
      else if (change?.chmod) {
        // The working file too, so a later checkout finds the tree clean.
        const mode = statSync(join(dir, file)).mode & 0o777;
        chmodSync(join(dir, file), change.chmod === '+x' ? mode | 0o111 : mode & ~0o111);
        git('update-index', `--chmod=${change.chmod}`, '--', file);
      }
      else { writeFileSync(join(dir, file), change); git('add', '--', file); }
    }
  };
  git('init', '-q', '-b', 'main');
  apply({...base, 'other.txt': 'x\n'});
  git('commit', '-q', '-m', 'base');
  const baseRef = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'flip');
  apply(flip);
  git('commit', '-q', '--allow-empty', '-m', 'flip');
  const flipRef = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'h', baseRef);
  apply({...h, 'other.txt': 'y\n'});
  git('commit', '-q', '-m', 'H');
  const H = git('rev-parse', 'HEAD');
  git('merge', '-q', '--no-ff', '-m', 'F', flipRef);
  const F = git('rev-parse', 'HEAD');
  const commitOn = (ref, changes) => {
    git('checkout', '-q', ref);
    apply(changes);
    git('commit', '-q', '--allow-empty', '-m', 'planted');
    return git('rev-parse', 'HEAD');
  };
  const run = (f, notes = {}) => {
    writeFileSync(join(dir, 'notes.json'), JSON.stringify(notes));
    const result = spawnSync(process.execPath, [SCRIPT, H, f, baseRef, flipRef, '--notes', join(dir, 'notes.json')], {cwd: dir, encoding: 'utf8'});
    return {status: result.status, out: result.stdout};
  };
  return {dir, git, refs: {base: baseRef, flip: flipRef, H, F}, run, commitOn};
}
const bytes = n => Buffer.from([0, 1, 2, 0, n, 255, 0]);

// Paths (F's closing check): every name list and tree entry is read with -z and every per-file query with literal
// pathspecs; a path git would quote is refused outright, whatever F holds.
test('a path git would quote is refused, with the right bytes or the wrong ones', t => {
  const repo = planted(t, {base: {'rep"ort.bin': bytes(1)}, flip: {'rep"ort.bin': bytes(2)}, h: {}});
  const wrong = repo.commitOn(repo.refs.F, {'rep"ort.bin': bytes(3)});
  for (const f of [repo.refs.F, wrong]) {
    const {status, out} = repo.run(f);
    assert.equal(status, 1, out);
    assert.match(out, /refuses a path git would quote: "rep\\"ort\.bin"/);
  }
});

test('a path with glob characters is one file: its query takes no other', t => {
  const repo = planted(t, {base: {'x*.txt': 'a\nb\n', 'xy.txt': 'c\nd\n'}, flip: {'x*.txt': 'a\nB\n', 'xy.txt': 'c\nD\n'}, h: {}});
  const {status, out} = repo.run(repo.refs.F);
  assert.equal(status, 0, out);
  const section = out.split('## x*.txt\n')[1].split('\n## ')[0];
  assert.equal(section.match(/^- same /gm)?.length, 1, section);
});

// Binaries (F's closing check): no binary change is accepted, in F against H or in the flip's own diff, but the flip's
// exact mode-only change, where F must hold H's bytes, and a binary the flip deleted that F has deleted too.
test('a binary content change is refused, even as the flip head\'s bytes', t => {
  const repo = planted(t, {base: {'c.bin': bytes(1)}, flip: {'c.bin': bytes(2)}, h: {}});
  const {status, out} = repo.run(repo.refs.F);
  assert.equal(status, 1, out);
  assert.match(out, /c\.bin: a binary change the check does not accept/);
});

test('a mode-only flip on a binary passes with H\'s bytes, and is refused with them reverted', t => {
  const repo = planted(t, {base: {'c.bin': bytes(1)}, flip: {'c.bin': {chmod: '+x'}}, h: {'c.bin': bytes(2)}});
  const clean = repo.run(repo.refs.F);
  assert.equal(clean.status, 0, clean.out);
  // F's checkout leaves the file executable, so the reverted bytes keep the flip's mode.
  const reverted = repo.commitOn(repo.refs.F, {'c.bin': bytes(1)});
  assert.equal(repo.git('ls-tree', reverted, '--', 'c.bin').split(' ')[0], '100755');
  const {status, out} = repo.run(reverted);
  assert.equal(status, 1, out);
  assert.match(out, /c\.bin: F holds other bytes than H where the flip changed only the mode/);
  assert.match(out, /c\.bin: a binary change the check does not accept/);
});

test('a binary the flip deleted, deleted in F too, is accepted; kept in F, refused', t => {
  const repo = planted(t, {base: {'c.bin': bytes(1)}, flip: {'c.bin': null}, h: {}});
  const clean = repo.run(repo.refs.F);
  assert.equal(clean.status, 0, clean.out);
  assert.match(clean.out, /^- entry `absent`$/m);
  const kept = repo.commitOn(repo.refs.F, {'c.bin': bytes(1)});
  assert.equal(repo.run(kept).status, 1);
});

// Notes (F's closing check): a note is keyed by its hunk's body and the hunk's occurrence among the hunks of that body,
// "<id>#<n>" or "flip:<id>#<n>", so each occurrence needs its own note and one note never covers two hunks.
test('two identical flip hunks need a note each: one note leaves the second unaccounted', t => {
  const region = ['p', 'q', 'r', 'X', 's', 't', 'u'];
  const file = lines => `${lines.join('\n')}\n`;
  const before = [...region, 'one', 'two', 'three', 'four', 'five', ...region];
  const repo = planted(t, {base: {'r.txt': file(before)}, flip: {'r.txt': file(before.map(l => (l === 'X' ? 'Y' : l)))}, h: {}});
  const clean = repo.run(repo.refs.F);
  assert.equal(clean.status, 0, clean.out);
  assert.equal(clean.out.match(/^- same `[0-9a-f]{12}#[12]` /gm)?.length, 2, clean.out);
  // F keeps H's r.txt: both of the flip's hunks are unpaired, and they have one body.
  const dropped = repo.commitOn(repo.refs.H, {});
  const ids = [...repo.run(dropped).out.matchAll(/^- flip `([0-9a-f]{12})#([12])` /gm)];
  assert.deepEqual(ids.map(m => m[2]), ['1', '2']);
  assert.equal(ids[0][1], ids[1][1]);
  const id = ids[0][1];
  const one = repo.run(dropped, {'r.txt': {[`flip:${id}#1`]: 'left out'}});
  assert.equal(one.status, 1, one.out);
  assert.match(one.out, new RegExp(`r\\.txt: the flip's hunk ${id}#2 .* has no note`));
  const bare = repo.run(dropped, {'r.txt': {[`flip:${id}`]: 'left out'}});
  assert.equal(bare.status, 1, bare.out);
  assert.match(bare.out, new RegExp(`r\\.txt: the note for flip:${id} names no unpaired hunk`));
  const extra = repo.run(dropped, {'r.txt': {[`flip:${id}#1`]: 'left out', [`flip:${id}#2`]: 'left out', [`flip:${id}#3`]: 'left out'}});
  assert.equal(extra.status, 1, extra.out);
  assert.match(extra.out, new RegExp(`r\\.txt: the note for flip:${id}#3 names no unpaired hunk`));
  const each = repo.run(dropped, {'r.txt': {[`flip:${id}#1`]: 'left out', [`flip:${id}#2`]: 'left out'}});
  assert.equal(each.status, 0, each.out);
});

// The check's own directory (ruling 1372): set apart from the comparison, and named in the output whether or not any of
// it is in git diff H F. A copy of the script inside the scratch repository makes `evidence/` its own directory there.
test('the check names its own directory as set apart, with files of it in git diff H F or none', t => {
  const repo = scratchRepo(t);
  mkdirSync(join(repo.dir, 'evidence'));
  const copy = join(repo.dir, 'evidence', 'flip-merge-check.mjs');
  copyFileSync(SCRIPT, copy);
  writeFileSync(join(repo.dir, 'evidence', 'notes.json'), '{}');
  const run = f => spawnSync(process.execPath, [copy, repo.refs.H, f, repo.refs.base, repo.refs.flip, '--notes', join(repo.dir, 'evidence', 'notes.json')], {cwd: repo.dir, encoding: 'utf8'});
  const none = run(repo.refs.F);
  assert.equal(none.status, 0, none.stdout);
  assert.match(none.stdout, /^This check's own evidence directory, `evidence\/`, is set apart; no file of it is in git diff H F\.$/m);
  repo.git('checkout', '-q', repo.refs.F);
  repo.git('add', '--', 'evidence');
  repo.git('commit', '-q', '-m', 'the check committed');
  const carried = run(repo.git('rev-parse', 'HEAD'));
  assert.equal(carried.status, 0, carried.stdout);
  assert.match(carried.stdout, /^This check's own evidence directory, `evidence\/`, is set apart from the comparison: evidence\/flip-merge-check\.mjs, evidence\/notes\.json\.$/m);
});

// Files outside the flip (ruling 1385's tooling): declared in the notes under "$outside", one note each, listed with their
// hunks in a section of their own and counted apart; an undeclared one still fails the assertion.
function withTool(t) {
  const repo = planted(t, {base: {'a.txt': 'a\n'}, flip: {'a.txt': 'b\n'}, h: {}});
  return {repo, tooled: repo.commitOn(repo.refs.F, {'tool.mjs': 'export const x = 1;\n'})};
}

test('a declared, noted file outside the flip passes, listed with its hunks and counted apart', t => {
  const {repo, tooled} = withTool(t);
  const {status, out} = repo.run(tooled, {$outside: {'tool.mjs': 'a guard on the tooling'}});
  assert.equal(status, 0, out);
  assert.match(out, /^## Outside the flip \(declared\)$/m);
  assert.match(out, /^### tool\.mjs\n\n- note: a guard on the tooling\n- hunk `[0-9a-f]{12}#1` `@@ -0,0 \+1 @@`$/m);
  assert.match(out, /^Assertion passed: every file of git diff --name-only H F \(1 \+ 1 declared\) is one of the flip's 1 or declared\.$/m);
  assert.match(out, /^Declared outside the flip: 1 file\(s\): tool\.mjs \(each noted\)\.$/m);
  assert.match(repo.run(repo.refs.F).out, /^Declared outside the flip: none\.$/m);
});

test('an undeclared file outside the flip fails as before', t => {
  const {repo, tooled} = withTool(t);
  const {status, out} = repo.run(tooled);
  assert.equal(status, 1, out);
  assert.match(out, /^Assertion FAILED: 1 file\(s\) of git diff --name-only H F are outside the flip's 1: tool\.mjs$/m);
});

test('a declared file not in git diff H F, one of the flip\'s files, or with no note fails', t => {
  const {repo, tooled} = withTool(t);
  const absent = repo.run(repo.refs.F, {$outside: {'tool.mjs': 'a guard'}});
  assert.equal(absent.status, 1, absent.out);
  assert.match(absent.out, /tool\.mjs: declared outside the flip, but not in git diff H F/);
  const flipFile = repo.run(tooled, {$outside: {'tool.mjs': 'a guard', 'a.txt': 'not tooling'}});
  assert.equal(flipFile.status, 1, flipFile.out);
  assert.match(flipFile.out, /a\.txt: declared outside the flip, but it is one of the flip's files/);
  const empty = repo.run(tooled, {$outside: {'tool.mjs': ''}});
  assert.equal(empty.status, 1, empty.out);
  assert.match(empty.out, /tool\.mjs: declared outside the flip with no note/);
});
