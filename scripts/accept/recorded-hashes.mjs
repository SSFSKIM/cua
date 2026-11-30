// Recompute every recorded sha256 across the repo: a 64-hex string that matched a tracked file's content at BASE must
// still match a tracked file's content at HEAD. Usage (from the repo root): node scripts/accept/recorded-hashes.mjs <BASE-commit>.
// It reads tracked text files only (git grep skips binaries, so a hash recorded inside a .gz is not read). Exit 1 on a
// stale hash or a changed count of recorded hashes.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const BASE = process.argv[2];
const sha = (b) => createHash('sha256').update(b).digest('hex');
const git = (a, enc = null) => execFileSync('git', a, {maxBuffer: 1 << 30, ...(enc ? {encoding: enc} : {})});
const files = git(['ls-files', '-z'], 'latin1').split('\0').filter(Boolean);
const now = new Set();
for (const f of files) { try { now.add(sha(git(['show', `HEAD:${f}`]))); } catch {} }
const changed = git(['diff', '--name-only', '-z', BASE, 'HEAD'], 'latin1').split('\0').filter(Boolean);
const baseOfChanged = new Set();
for (const f of changed) { try { baseOfChanged.add(sha(git(['show', `${BASE}:${f}`]))); } catch {} }
const tokens = (rev) => git(['grep', '-I', '-o', '-h', '-E', '[0-9a-f]{64}', rev, '--', '.'], 'latin1').split('\n').filter(Boolean).map((l) => l.replace(/^[^:]*:/, ''));
const tb = tokens(BASE), th = tokens('HEAD');
const unchanged = (h) => now.has(h) && !baseOfChanged.has(h);
const validBase = tb.filter((h) => unchanged(h) || baseOfChanged.has(h)).length;
const validHead = th.filter((h) => now.has(h)).length;
const stale = th.filter((h) => baseOfChanged.has(h) && !now.has(h)).length;
console.log(`changed files: ${changed.length} (distinct old content hashes: ${baseOfChanged.size})`);
console.log(`64-hex strings at base: ${tb.length}, at head: ${th.length}`);
console.log(`recorded hashes matching a tracked file at base: ${validBase}, at head: ${validHead}`);
console.log(`stale (a base-valid hash of a changed file, no longer matching any tracked file): ${stale}`);
process.exit(stale === 0 && validBase === validHead && tb.length === th.length ? 0 : 1);
