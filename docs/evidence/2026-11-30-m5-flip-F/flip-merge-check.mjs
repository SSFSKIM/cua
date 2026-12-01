// Ruling 1368's check of commit F, the merge of the frozen head H into the macOS flip branch (#117 M5, refs #506): what
// F changes on top of H is the flip's own diff and the conflicts' resolutions, nothing else.
//
//   node docs/evidence/2026-11-30-m5-flip-F/flip-merge-check.mjs <H> <F> <base> <flipHead>   (from the repository root)
//
// The flip's files are `git diff --name-only <base> <flipHead>`. For each, every hunk of `git diff <H> <F>` is either
// byte-identical (its body: the context, removed and added lines, not the @@ line, whose line numbers move) to a hunk of
// the flip's own diff `git diff <base> <flipHead>` in that file, or another hunk, which must carry its note from
// resolution-notes.json beside this script: {"<file>": {"<hunk id>": "<note>"}}, the id being the first 12 hex digits of
// the SHA-256 of the hunk's body. The report prints hunks by their line ranges and ids, never their text (the
// evidence's privacy scan, scripts/accept/privacy.mjs).
//
// The check's own directory (this script, its notes and its report) is set apart from that list and named in the report:
// an F built on top of the committed check carries it.
//
// Exits 1 when a file of `git diff --name-only <H> <F>` is outside the flip's files, when another hunk has no note, or
// when a note names no hunk of the diff; 2 on a usage error. The report goes to stdout and is deterministic: files in
// git's path order, hunks in diff order.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const [h, f, base, flipHead] = process.argv.slice(2);
if (!flipHead) {
  process.stderr.write('usage: node flip-merge-check.mjs <H> <F> <base> <flipHead>\n');
  process.exit(2);
}

// Fixed options, so a user's diff configuration cannot move a hunk boundary.
const git = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--diff-algorithm=myers', '-U3'];
const sha = ref => git('rev-parse', '--verify', `${ref}^{commit}`).trim();
const names = (a, b) => git(...DIFF, '--name-only', a, b).split('\n').filter(Boolean);

// A file's hunks in `git diff a b`: [{range, body, id}], `range` the @@ line's ranges, `body` every line after it up to
// the next @@ (a "\ No newline" marker included).
function hunks(a, b, file) {
  const out = git(...DIFF, a, b, '--', file);
  const found = [];
  let current = null;
  for (const line of out.split('\n')) {
    const header = /^@@ (-\d+(?:,\d+)? \+\d+(?:,\d+)?) @@/.exec(line);
    if (header) { current = {range: header[1], lines: []}; found.push(current); }
    else if (current) current.lines.push(line);
  }
  return found.map(({range, lines}) => {
    while (lines.length && lines.at(-1) === '') lines.pop();
    const body = lines.join('\n');
    return {range, body, id: createHash('sha256').update(body).digest('hex').slice(0, 12)};
  });
}

const refs = {H: sha(h), F: sha(f), base: sha(base), flipHead: sha(flipHead)};
const notes = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'resolution-notes.json'), 'utf8'));
const flipFiles = names(refs.base, refs.flipHead);
const flipSet = new Set(flipFiles);
// This check's own evidence directory, which the branch carries once the check is committed (an F that merges a later
// head on top of it, ruling 1371), is set apart by name and listed, never counted as the flip's or as outside it.
const own = `${relative(git('rev-parse', '--show-toplevel').trim(), dirname(fileURLToPath(import.meta.url)))}/`;
const changed = names(refs.H, refs.F);
const evidence = changed.filter(file => file.startsWith(own));
const outside = changed.filter(file => !flipSet.has(file) && !file.startsWith(own));
const problems = [];

const lines = ['# Commit F against H: the flip\'s diff and the resolutions (ruling 1368, refs #506)', '',
  `- H: \`${refs.H}\``, `- F: \`${refs.F}\``, `- base: \`${refs.base}\``, `- flip head: \`${refs.flipHead}\``,
  `- the flip's files: ${flipFiles.length}`, '',
  'Each hunk of `git diff H F` is listed by its ranges and id (the first 12 hex digits of the SHA-256 of its body): `same`',
  'when its body is byte-identical to a hunk of the flip\'s own diff in the file, `other` with its note otherwise.', ''];
const summary = [];
for (const file of flipFiles) {
  const flipBodies = new Set(hunks(refs.base, refs.flipHead, file).map(x => x.body));
  const fileNotes = notes[file] ?? {};
  const mine = hunks(refs.H, refs.F, file);
  const same = mine.filter(x => flipBodies.has(x.body));
  const other = mine.filter(x => !flipBodies.has(x.body));
  summary.push(`| \`${file}\` | ${same.length} | ${other.length} |`);
  lines.push(`## ${file}`, '');
  if (!mine.length) lines.push('No hunk: F has H\'s file.');
  for (const x of mine) {
    if (flipBodies.has(x.body)) { lines.push(`- same \`${x.id}\` \`@@ ${x.range} @@\``); continue; }
    const note = fileNotes[x.id];
    if (!note) problems.push(`${file}: hunk ${x.id} (@@ ${x.range} @@) has no note`);
    lines.push(`- other \`${x.id}\` \`@@ ${x.range} @@\`: ${note ?? 'NO NOTE'}`);
  }
  const ids = new Set(other.map(x => x.id));
  for (const id of Object.keys(fileNotes).sort()) if (!ids.has(id)) problems.push(`${file}: the note for ${id} names no other hunk of git diff H F`);
  lines.push('');
}
for (const file of Object.keys(notes).sort()) if (!flipSet.has(file)) problems.push(`${file}: a note for a file outside the flip's files`);

lines.push('## Summary', '', '| file | same | other |', '|---|---|---|', ...summary, '');
lines.push(outside.length ? `Assertion FAILED: ${outside.length} file(s) of git diff --name-only H F are outside the flip's ${flipFiles.length}: ${outside.join(', ')}`
  : `Assertion passed: every file of git diff --name-only H F (${changed.length - evidence.length}) is one of the flip's ${flipFiles.length}.`);
lines.push(evidence.length ? `This check's own evidence, set apart: ${evidence.join(', ')}.` : 'This check\'s own evidence is not in git diff H F.');
lines.push(problems.length ? `Notes FAILED: ${problems.join('; ')}` : 'Notes passed: every other hunk has its note, and every note names one.');
process.stdout.write(`${lines.join('\n')}\n`);
process.exit(outside.length || problems.length ? 1 : 0);
