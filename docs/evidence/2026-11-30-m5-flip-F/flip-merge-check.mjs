// Ruling 1368's check of commit F, the merge of the frozen head H into the macOS flip branch (#117 M5, refs #506): what
// F changes on top of H is the flip's own diff and the conflicts' resolutions, nothing else, and the flip's own diff is
// all in F.
//
//   node docs/evidence/2026-11-30-m5-flip-F/flip-merge-check.mjs <H> <F> <base> <flipHead> [--notes <file>]
//   (from the repository root; the notes default to resolution-notes.json beside this script)
//
// The flip's files are `git diff --name-only <base> <flipHead>`. In each, the hunks of `git diff <H> <F>` and of the
// flip's own diff `git diff <base> <flipHead>` are paired one for one where their bodies (the context, removed and added
// lines, not the @@ line, whose line numbers move) are byte-identical. Every hunk left unpaired needs its own note, keyed
// by its key "<id>#<n>": <id> the first 12 hex digits of the SHA-256 of its body, <n> its occurrence (from 1, in diff
// order) among the file's hunks of that body on its side, so two hunks of one body never share a note. A hunk of
// `git diff H F` is noted under "<key>" (a resolution), a hunk of the flip's diff under "flip:<key>" (what replaced or
// absorbed it in F). Notes are {"<file>": {"<note key>": "<note>"}}; a note no unpaired hunk takes is refused. The
// report prints hunks by their line ranges and ids, never their text (the evidence's privacy scan,
// scripts/accept/privacy.mjs).
//
// Hunks say nothing of a file's mode or type, nor of a binary file. So each of the flip's files must also be in F what the
// flip made it, by its tree entry: where the flip changed the entry's mode, type or existence, F's entry is the flip
// head's; elsewhere it is H's; where the flip changed only the mode, F's bytes are H's. The real F has no binary change,
// so one is refused, on either diff, but the flip's exact mode-only change and a binary the flip deleted, deleted in F.
//
// Every name list and tree entry is read NUL-separated, and every per-file query takes its path literally; a path git
// would quote (a control character, a double quote, a backslash, anything beyond ASCII) is refused, never read.
//
// The check's own directory (this script, its notes and its report) is set apart from the file list and named in the
// report: an F built on top of the committed check carries it.
//
// A file outside the flip's that F changes on purpose (tooling that needs F's code, ruling 1385) is declared in the notes
// under "$outside": {"<file>": "<note>"}, one note each. Its hunks of `git diff H F` are listed by key under "Outside the
// flip (declared)", it is counted apart from the flip's files, and a declaration fails when its file is not in the diff,
// is one of the flip's files, or has no note.
//
// Exits 1 when a file of `git diff --name-only <H> <F>` is outside the flip's files and undeclared, when a declaration
// fails, when an unpaired hunk has no note or a note names no unpaired hunk, or when a tree entry or a binary file is not
// what the flip made it; 2 on a usage error.
// The report goes to stdout and is deterministic: files in git's path order, hunks in diff order.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
const notesAt = args.indexOf('--notes');
const notesPath = notesAt === -1 ? join(dirname(fileURLToPath(import.meta.url)), 'resolution-notes.json') : args[notesAt + 1];
const [h, f, base, flipHead] = notesAt === -1 ? args : [...args.slice(0, notesAt), ...args.slice(notesAt + 2)];
if (!flipHead || !notesPath) {
  process.stderr.write('usage: node flip-merge-check.mjs <H> <F> <base> <flipHead> [--notes <file>]\n');
  process.exit(2);
}

// Fixed options, so a user's diff configuration cannot move a hunk boundary, and literal pathspecs, so a file's query
// takes that file alone whatever characters its name holds.
const git = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', '--literal-pathspecs', ...args], {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--diff-algorithm=myers', '-U3'];
const sha = ref => git('rev-parse', '--verify', `${ref}^{commit}`).trim();
// A name list read NUL-separated, so no name comes back quoted.
const names = (a, b) => git(...DIFF, '--name-only', '-z', a, b).split('\0').filter(Boolean);
// A path git would quote (a control character, a double quote, a backslash, or any character beyond ASCII): the real F
// has none, so the check refuses one rather than read it.
const QUOTED = /[\u0000-\u001f"\\\u007f-\u{10ffff}]/u;

// A file's hunks in `git diff a b`: [{range, body, key}], `range` the @@ line's ranges, `body` every line after it up to
// the next @@ (a "\ No newline" marker included), `key` "<id>#<n>", the body's id and its occurrence among them.
function hunks(a, b, file) {
  const out = git(...DIFF, a, b, '--', file);
  const found = [];
  let current = null;
  for (const line of out.split('\n')) {
    const header = /^@@ (-\d+(?:,\d+)? \+\d+(?:,\d+)?) @@/.exec(line);
    if (header) { current = {range: header[1], lines: []}; found.push(current); }
    else if (current) current.lines.push(line);
  }
  const seen = new Map();
  return found.map(({range, lines}) => {
    while (lines.length && lines.at(-1) === '') lines.pop();
    const body = lines.join('\n');
    const id = createHash('sha256').update(body).digest('hex').slice(0, 12);
    seen.set(id, (seen.get(id) ?? 0) + 1);
    return {range, body, key: `${id}#${seen.get(id)}`};
  });
}

// A file's tree entry at `ref`: 'mode type' (a blob's mode, 100644 or 100755, a symlink's 120000, a submodule's 160000),
// or 'absent'; and its object id.
function entry(ref, file) {
  const line = git('ls-tree', '-z', ref, '--', file).split('\0').find(l => l.endsWith(`\t${file}`));
  if (!line) return {kind: 'absent', object: null};
  const [mode, type, object] = line.split('\t')[0].split(' ');
  return {kind: `${mode} ${type}`, object};
}
// Whether `git diff a b` shows `file` as binary (--numstat's "-\t-").
const binary = (a, b, file) => git(...DIFF, '--numstat', '-z', a, b, '--', file).split('\0').some(l => l.startsWith('-\t-\t'));

// Pairs `mine` and `theirs` one for one by identical body, in order -> [mine's pairing flags, theirs' pairing flags].
function pair(mine, theirs) {
  const free = new Map();
  theirs.forEach((x, i) => free.set(x.body, [...(free.get(x.body) ?? []), i]));
  const theirsPaired = theirs.map(() => false);
  const minePaired = mine.map(x => {
    const queue = free.get(x.body);
    if (!queue?.length) return false;
    theirsPaired[queue.shift()] = true;
    return true;
  });
  return [minePaired, theirsPaired];
}

const refs = {H: sha(h), F: sha(f), base: sha(base), flipHead: sha(flipHead)};
const {$outside: declared = {}, ...notes} = JSON.parse(readFileSync(notesPath, 'utf8'));
const flipFiles = names(refs.base, refs.flipHead);
const flipSet = new Set(flipFiles);
// This check's own evidence directory, which the branch carries once the check is committed (an F that merges a later
// head on top of it, ruling 1371), is set apart by name and listed, never counted as the flip's or as outside it.
const own = `${relative(git('rev-parse', '--show-toplevel').trim(), dirname(fileURLToPath(import.meta.url)))}/`;
const changed = names(refs.H, refs.F);
const evidence = changed.filter(file => file.startsWith(own));
const changedSet = new Set(changed);
const declaredFiles = Object.keys(declared).sort();
const outside = changed.filter(file => !flipSet.has(file) && !file.startsWith(own) && !Object.hasOwn(declared, file));
const problems = [];
for (const file of declaredFiles) {
  if (!changedSet.has(file)) problems.push(`${file}: declared outside the flip, but not in git diff H F`);
  if (flipSet.has(file)) problems.push(`${file}: declared outside the flip, but it is one of the flip's files`);
  if (typeof declared[file] !== 'string' || !declared[file].trim()) problems.push(`${file}: declared outside the flip with no note`);
}
// The declared files the diff holds outside the flip's: listed with their hunks and counted apart.
const besides = declaredFiles.filter(file => changedSet.has(file) && !flipSet.has(file) && !QUOTED.test(file));
const quoted = [...new Set([...flipFiles, ...changed])].filter(file => QUOTED.test(file));
for (const file of quoted) problems.push(`the check refuses a path git would quote: ${JSON.stringify(file)}`);

const lines = ['# Commit F against H: the flip\'s diff and the resolutions (ruling 1368, refs #506)', '',
  `- H: \`${refs.H}\``, `- F: \`${refs.F}\``, `- base: \`${refs.base}\``, `- flip head: \`${refs.flipHead}\``,
  `- the flip's files: ${flipFiles.length}`, '',
  'The hunks of `git diff H F` and of the flip\'s own diff are paired one for one by byte-identical body. Each hunk of',
  '`git diff H F` is listed by its ranges and key (`<id>#<n>`: the first 12 hex digits of the SHA-256 of its body, and its',
  'occurrence among the file\'s hunks of that body): `same` when',
  'paired, `other` with its note otherwise. Each unpaired hunk of the flip\'s diff follows as `flip`, with the note that',
  'says what replaced or absorbed it in F. `entry` is the file\'s tree entry in F (mode and type), which must be what the',
  'flip made it.', ''];
const summary = [];
for (const file of flipFiles.filter(name => !QUOTED.test(name))) {
  const fileNotes = notes[file] ?? {};
  const mine = hunks(refs.H, refs.F, file);
  const theirs = hunks(refs.base, refs.flipHead, file);
  const [minePaired, theirsPaired] = pair(mine, theirs);
  const keys = new Set();
  const noted = (key, what) => {
    keys.add(key);
    if (!fileNotes[key]) problems.push(`${file}: ${what} has no note`);
    return fileNotes[key] ?? 'NO NOTE';
  };
  lines.push(`## ${file}`, '');
  // The tree entry: the flip head's where the flip changed it, else H's.
  const at = {base: entry(refs.base, file), flipHead: entry(refs.flipHead, file), H: entry(refs.H, file), F: entry(refs.F, file)};
  const expected = at.base.kind !== at.flipHead.kind ? at.flipHead.kind : at.H.kind;
  if (at.F.kind !== expected) problems.push(`${file}: its entry in F is ${at.F.kind}, where the flip makes it ${expected}`);
  lines.push(`- entry \`${at.F.kind}\`${at.F.kind === expected ? '' : ` (expected \`${expected}\`)`}`);
  // Where the flip changed only the mode, F holds H's bytes.
  const modeOnly = at.base.object !== null && at.base.object === at.flipHead.object && at.base.kind !== at.flipHead.kind;
  if (modeOnly && at.F.object !== at.H.object) problems.push(`${file}: F holds other bytes than H where the flip changed only the mode`);
  // A binary file has no hunks to pair, and the real F has no binary change: one is refused, in F against H or in the
  // flip's own diff, but for the flip's exact mode-only change (F holding H's bytes) and a binary the flip deleted that
  // F has deleted too.
  if (binary(refs.H, refs.F, file) || binary(refs.base, refs.flipHead, file)) {
    const deleted = at.base.object !== null && at.flipHead.object === null && at.F.object === null;
    const ok = deleted || (modeOnly && at.F.object === at.H.object);
    if (!ok) problems.push(`${file}: a binary change the check does not accept`);
    lines.push(`- binary: ${deleted ? 'deleted, as the flip deletes it' : ok ? 'the flip\'s mode-only change, H\'s bytes' : 'refused'}`);
  }
  if (!mine.length) lines.push('- no hunk of git diff H F: F has H\'s file');
  mine.forEach((x, i) => lines.push(minePaired[i] ? `- same \`${x.key}\` \`@@ ${x.range} @@\``
    : `- other \`${x.key}\` \`@@ ${x.range} @@\`: ${noted(x.key, `hunk ${x.key} (@@ ${x.range} @@)`)}`));
  theirs.forEach((x, i) => { if (!theirsPaired[i]) lines.push(`- flip \`${x.key}\` \`@@ ${x.range} @@\`: ${noted(`flip:${x.key}`, `the flip's hunk ${x.key} (@@ ${x.range} @@), not in F as it is,`)}`); });
  for (const key of Object.keys(fileNotes).sort()) if (!keys.has(key)) problems.push(`${file}: the note for ${key} names no unpaired hunk`);
  summary.push(`| \`${file}\` | ${minePaired.filter(Boolean).length} | ${minePaired.filter(x => !x).length} | ${theirsPaired.filter(x => !x).length} |`);
  lines.push('');
}
for (const file of Object.keys(notes).sort()) if (!flipSet.has(file)) problems.push(`${file}: a note for a file outside the flip's files`);

if (besides.length) {
  lines.push('## Outside the flip (declared)', '', 'Files outside the flip\'s that F changes on purpose, each with its note; every hunk of',
    '`git diff H F` in them is listed by its key and ranges.', '');
  for (const file of besides) {
    lines.push(`### ${file}`, '', `- note: ${declared[file]}`, ...hunks(refs.H, refs.F, file).map(x => `- hunk \`${x.key}\` \`@@ ${x.range} @@\``), '');
  }
}
lines.push('## Summary', '', '| file | same | other | flip unpaired |', '|---|---|---|---|', ...summary, '');
const inFlip = changed.length - evidence.length - besides.length;
lines.push(outside.length ? `Assertion FAILED: ${outside.length} file(s) of git diff --name-only H F are outside the flip's ${flipFiles.length}: ${outside.join(', ')}`
  : besides.length ? `Assertion passed: every file of git diff --name-only H F (${inFlip} + ${besides.length} declared) is one of the flip's ${flipFiles.length} or declared.`
  : `Assertion passed: every file of git diff --name-only H F (${inFlip}) is one of the flip's ${flipFiles.length}.`);
lines.push(besides.length ? `Declared outside the flip: ${besides.length} file(s): ${besides.join(', ')} (each noted).` : 'Declared outside the flip: none.');
lines.push(`This check's own evidence directory, \`${own}\`, is set apart${evidence.length ? ` from the comparison: ${evidence.join(', ')}` : '; no file of it is in git diff H F'}.`);
lines.push(problems.length ? `Check FAILED: ${problems.join('; ')}` : 'Check passed: every unpaired hunk on either side has its note, every note names one, and every entry and binary file is what the flip made it.');
process.stdout.write(`${lines.join('\n')}\n`);
process.exit(outside.length || problems.length ? 1 : 0);
