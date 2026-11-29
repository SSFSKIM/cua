// The privacy scan's home-path rule (ruling 1311). Committed evidence must not name a person's home directory:
// `/Users/<name>` on macOS and `/home/<name>` on Linux. The CI runners' own homes are the one exception, because they
// name no one. `/Users/Shared` counts as a hit: the rule is the shape, not a list of known names.
//   node scripts/accept/privacy.mjs <file|dir>...   prints `path (home path)` per file with a hit, never the matched
//   text, and exits 1 if any file hits, 0 if all are clean.
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const HOME_PATH = /\/(?:Users|home)\/[A-Za-z0-9._-]+/g;
export const RUNNER_HOMES = new Set(['/Users/runner', '/home/runner']);

export function homePathHits(text) {
  let n = 0;
  for (const [m] of text.matchAll(HOME_PATH)) if (!RUNNER_HOMES.has(m)) n++;
  return n;
}

// Each non-runner home prefix becomes `~`; everything after it stays.
export function scrubHomePaths(text) {
  return text.replace(HOME_PATH, (m) => (RUNNER_HOMES.has(m) ? m : '~'));
}

function* filesUnder(path) {
  if (!statSync(path).isDirectory()) { yield path; return; }
  for (const e of readdirSync(path, {withFileTypes: true}).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = join(path, e.name);
    if (e.isDirectory()) yield* filesUnder(p);
    else if (e.isFile()) yield p;
  }
}

// The files under `paths` (files or directories) that hit the rule.
export function scanPaths(paths) {
  const hits = [];
  for (const root of paths) {
    for (const f of filesUnder(root)) if (homePathHits(readFileSync(f, 'latin1')) > 0) hits.push(f);
  }
  return hits;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const paths = process.argv.slice(2);
  if (paths.length === 0) { console.error('usage: node scripts/accept/privacy.mjs <file|dir>...'); process.exit(2); }
  const hits = scanPaths(paths);
  for (const f of hits) console.log(`${f} (home path)`);
  process.exit(hits.length > 0 ? 1 : 0);
}
