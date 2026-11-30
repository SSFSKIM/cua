// The privacy scan (rulings 1311, 1312). Committed evidence must not name a person or their machine. The rules, each
// reported by file and rule name and never with the matched text: home path, email, tailnet, machine name, ipv4, token,
// private key.
//
// Home path: committed evidence must not name a person's home directory: `/Users/<name>` on macOS and `/home/<name>` on
// Linux. The CI runners' own homes and the fixed placeholders are the exceptions, because they name no one.
// `/Users/Shared` counts as a hit: the rule is the shape, not a list of known names.
//   node scripts/accept/privacy.mjs [--rules id,id] [--counts] <file|dir>...   prints `path (rule, rule)` per file
//   with a hit and exits 1 if any file hits, 0 if all are clean. --rules limits the scan to the named rules (ids in
//   RULES); --counts prints each rule's file and occurrence counts instead.
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {TOKEN_PATTERNS} from './lib.mjs';

// A home path's name is ASCII letters, digits, `.`, `_`, `-` and any non-ASCII character, so `/Users/josé/x` and
// `/home/<cjk name>/x` hit like `/Users/alice/x`. (The CLI reads files as latin1, so a UTF-8 name arrives as characters
// from U+0080 up and matches the same way, and the rewrite round-trips every byte.) The `/Users` or `/home` must start
// a path: a letter, digit, `.` or non-ASCII character right before the slash makes it a directory named `home` inside
// another path (`scratch-1/home/run/x`), not a home. A prefix such as `/mnt/c/Users/x` is therefore not matched.
export const HOME_PATH = /(?<![A-Za-z0-9.\u0080-\u{10FFFF}])\/(?:Users|home)\/[A-Za-z0-9._\u0080-\u{10FFFF}-]+/gu;
export const RUNNER_HOMES = new Set(['/Users/runner', '/home/runner']);
// The fixed absolute placeholders committed evidence carries in place of a person's home (ruling 1312). They are
// absolute so the validators that require an absolute path (scripts/repl-parity/node-provenance.mjs) pass unchanged.
export const PLACEHOLDER_HOMES = {'/Users': '/Users/owner', '/home': '/home/user'};
const ALLOWED_HOMES = new Set([...RUNNER_HOMES, ...Object.values(PLACEHOLDER_HOMES)]);

// An allowed home (a runner's or a placeholder) is exempt only when the whole path component is that name: the match ends the text or is followed by `/`,
// whitespace, a quote (" ' `), a closer () ] } >), a backslash, or one of , ; : | * ? ! < [ {  (`*` ends a name in markdown emphasis). Anything else after `runner` (`+x`,
// `@x`, `=x`; and `-x`, `.x`, `_x`, which the pattern already takes into the match) names another component: a hit.
const COMPONENT_END = /^(?:$|[\/\s"'`)\]}>\\,;:|*?!<[{])/;
const exempt = (m, text, end) => ALLOWED_HOMES.has(m) && COMPONENT_END.test(text.slice(end, end + 1));

export function homePathHits(text) {
  let n = 0;
  for (const m of text.matchAll(HOME_PATH)) if (!exempt(m[0], text, m.index + m[0].length)) n++;
  return n;
}

// Each home prefix that is not allowed becomes `~`, or with `{placeholders: true}` the fixed placeholder for its system
// (`/Users/owner`, `/home/user`); everything after it stays. Allowed homes are left as they are.
export function scrubHomePaths(text, {placeholders = false} = {}) {
  return text.replace(HOME_PATH, (m, offset) => {
    if (exempt(m, text, offset + m.length)) return m;
    return placeholders ? PLACEHOLDER_HOMES[m.slice(0, m.indexOf('/', 1))] : '~';
  });
}

// Email addresses. The domain's last label must be letters, so `pkg@1.2.3` is not one. Allowed: the reserved example
// domains, localhost, GitHub's noreply addresses and Anthropic's noreply co-author address, which name no one.
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?![A-Za-z0-9-])/g;
export const EMAIL_ALLOWED = [
  /^(?:[^@]+@)?(?:example\.(?:com|org|net)|[A-Za-z0-9-]+\.example\.(?:com|org|net)|example|test|invalid|localhost)$/i,
  /^(?:[0-9]+\+[^@]+|noreply)@(?:users\.noreply\.)?github\.com$/i,
  /^noreply@anthropic\.com$/i,
];
const emailHits = (text) => {
  let n = 0;
  for (const m of text.matchAll(EMAIL)) if (!EMAIL_ALLOWED.some((re) => re.test(m[0]) || re.test(m[1]))) n++;
  return n;
};

const TAILNET = /\.ts\.net|tailscale|tailnet/gi;
const MACHINE = /MacBook|Mac mini|[A-Za-z0-9-]+\.local\b/g;

// IPv4 addresses with valid octets. Allowed: loopback (127.x), 0.0.0.0, the limited broadcast and the documentation
// ranges (192.0.2, 198.51.100, 203.0.113). RFC 1918 and link-local addresses are reported, not allowed.
const IPV4 = /(?<![\w.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\w]|\.\d)/g;
const IPV4_ALLOWED = /^(?:127\.|0\.0\.0\.0$|255\.255\.255\.255$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/;
const ipv4Hits = (text) => [...text.matchAll(IPV4)].filter((m) => !IPV4_ALLOWED.test(m[0])).length;

// Token prefixes: lib.mjs's credential patterns minus the private-key header (its own rule), plus GitHub fine-grained
// tokens, a wider Slack prefix and JWT-shaped strings.
const KEY_HEADER = /-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
const TOKENS = [
  ...TOKEN_PATTERNS.filter((p) => !p.source.startsWith('-----BEGIN')).map((p) => new RegExp(p.source, 'g')),
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[a-z]?-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g,
];
const countAll = (re, text) => [...text.matchAll(re)].length;

// id, the name a report prints, and the rule's occurrence count in a text.
export const RULES = [
  {id: 'home', label: 'home path', count: homePathHits},
  {id: 'email', label: 'email', count: emailHits},
  {id: 'tailnet', label: 'tailnet', count: (t) => countAll(TAILNET, t)},
  {id: 'machine', label: 'machine name', count: (t) => countAll(MACHINE, t)},
  {id: 'ipv4', label: 'ipv4', count: ipv4Hits},
  {id: 'token', label: 'token', count: (t) => new Set(TOKENS.flatMap((re) => [...t.matchAll(re)].map((m) => m.index))).size},
  {id: 'private-key', label: 'private key', count: (t) => countAll(KEY_HEADER, t)},
];

// -> {ruleId: occurrences} for the rules that hit in `text`.
export function ruleHits(text, ids = RULES.map((r) => r.id)) {
  const out = {};
  for (const r of RULES) if (ids.includes(r.id)) { const n = r.count(text); if (n > 0) out[r.id] = n; }
  return out;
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

// A file's text as the rules see it: a .gz or .tgz is read decompressed (a compressed file hides what it holds), and a
// file that does not decompress is read as it is. Latin1, so every byte is one character.
export function scannableText(file) {
  const bytes = readFileSync(file);
  if (/\.(?:gz|tgz)$/.test(file)) { try { return gunzipSync(bytes).toString('latin1'); } catch { /* not gzip */ } }
  return bytes.toString('latin1');
}

// -> [{path, hits: {ruleId: occurrences}}] for the files under `paths` (files or directories) that hit a rule.
export function scanPaths(paths, ids) {
  const out = [];
  for (const root of paths) {
    for (const f of filesUnder(root)) {
      const hits = ruleHits(scannableText(f), ids);
      if (Object.keys(hits).length > 0) out.push({path: f, hits});
    }
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let ids; let counts = false; const paths = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--counts') counts = true;
    else if (args[i] === '--rules') ids = (args[++i] ?? '').split(',');
    else paths.push(args[i]);
  }
  const unknown = (ids ?? []).filter((id) => !RULES.some((r) => r.id === id));
  if (paths.length === 0 || unknown.length > 0) {
    console.error(`usage: node scripts/accept/privacy.mjs [--rules ${RULES.map((r) => r.id).join(',')}] [--counts] <file|dir>...`);
    process.exit(2);
  }
  const found = scanPaths(paths, ids);
  const label = (id) => RULES.find((r) => r.id === id).label;
  if (counts) {
    for (const r of RULES) if (!ids || ids.includes(r.id)) {
      const files = found.filter((f) => f.hits[r.id]);
      console.log(`${r.label}: ${files.length} files, ${files.reduce((n, f) => n + f.hits[r.id], 0)} occurrences`);
    }
  } else {
    for (const f of found) console.log(`${f.path} (${Object.keys(f.hits).map(label).join(', ')})`);
  }
  process.exit(found.length > 0 ? 1 : 0);
}
