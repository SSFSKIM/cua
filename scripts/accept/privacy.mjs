// The privacy scan (rulings 1311, 1312). Committed evidence must not name a person or their machine. The rules, each
// reported by file and rule name and never with the matched text: home path, email, tailnet, machine name, ipv4, ipv6,
// token, private key.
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
// An all-`x` home (`/Users/xxx`) is allowed too (ruling 1318): the scrub of the native goldens, whose rendering depends on
// the length of the path, keeps each name's length and replaces its letters with `x`.
const X_HOME = /^\/(?:Users|home)\/x+$/;

// An allowed home (a runner's or a placeholder) is exempt only when the whole path component is that name: the match ends the text or is followed by `/`,
// whitespace, a quote (" ' `), a closer () ] } >), a backslash, or one of , ; : | * ? ! < [ {  (`*` ends a name in markdown emphasis). Anything else after `runner` (`+x`,
// `@x`, `=x`; and `-x`, `.x`, `_x`, which the pattern already takes into the match) names another component: a hit.
const COMPONENT_END = /^(?:$|[\/\s"'`)\]}>\\,;:|*?!<[{])/;
const exempt = (m, text, end) => (ALLOWED_HOMES.has(m) || X_HOME.test(m)) && COMPONENT_END.test(text.slice(end, end + 1));

// [start, end) of each match of `re` in `text` that `keep(match)` admits: what a rule reports, and what a scrub withholds.
const spansOf = (re, text, keep = () => true) => [...text.matchAll(re)].filter(keep).map((m) => [m.index, m.index + m[0].length]);
const homeSpans = (text) => spansOf(HOME_PATH, text, (m) => !exempt(m[0], text, m.index + m[0].length));
export const homePathHits = (text) => homeSpans(text).length;

// Each home prefix that is not allowed becomes `~`; with `{placeholders: true}` the fixed placeholder for its system
// (`/Users/owner`, `/home/user`); with `{sameLength: true}` the same system's prefix and a run of `x` as long as the name.
// Everything after the prefix stays. Allowed homes are left as they are.
export function scrubHomePaths(text, {placeholders = false, sameLength = false} = {}) {
  return text.replace(HOME_PATH, (m, offset) => {
    if (exempt(m, text, offset + m.length)) return m;
    const system = m.slice(0, m.indexOf('/', 1));
    if (sameLength) return `${system}/${'x'.repeat(m.length - system.length - 1)}`;
    return placeholders ? PLACEHOLDER_HOMES[system] : '~';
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
// Not addresses: `name@file.json`, `unit@instance.service` and the like end in a file or unit extension; and a package
// index's Maintainer, Original-Maintainer and Uploaders lines name a project's role address, not a person using the repo.
const NOT_A_TLD = /^(?:json|jsonl|service|socket|timer|target|mount|path|slice|scope|txt|md|mjs|cjs|js|ts|yaml|yml|toml|sh|py|rs|xml|html|css|log|conf|deb|gz|tgz|zip|pem|key|lock|swift|plist|rtf)$/i;
const PACKAGE_ROLE_LINE = /^[ \t]*(?:Maintainer|Original-Maintainer|Uploaders):.*$/gim;
// (An address cannot cross a line, so one that overlaps a role line lies inside it.)
const emailSpans = (text) => {
  const roles = spansOf(PACKAGE_ROLE_LINE, text);
  return spansOf(EMAIL, text, (m) => !roles.some(([start, end]) => m.index < end && m.index + m[0].length > start)
    && !NOT_A_TLD.test(m[1].split('.').pop()) && !EMAIL_ALLOWED.some((re) => re.test(m[0]) || re.test(m[1])));
};

// Tailnet: a `.ts.net` host. The words tailscale and tailnet name a product and a concept, not a network.
const TAILNET = /[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.ts\.net\b/gi;
// Machine name: a `.local` hostname (mDNS), or a hosted runner's (HOSTED_HOST, below). `host.local` is the placeholder; the
// words MacBook and Mac mini are allowed.
export const LOCAL_HOST = /(?<![A-Za-z0-9.-])(?:[A-Za-z0-9-]+\.)*[A-Za-z0-9-]+\.local\b/g;
// A GitHub-hosted runner's hostname, which has no `.local` where a macOS diagnostic report's name carries it: two short
// alphanumeric groups, then a UUID and, as the runners name themselves, a group of 12 hex digits. `runner-host` is the
// placeholder committed evidence carries in its place (its identifiers x's).
const HEX = (n) => `[0-9A-Fa-f]{${n}}`;
export const HOSTED_HOST = new RegExp(`(?<![A-Za-z0-9.-])[A-Za-z0-9]{1,16}-[A-Za-z0-9]{1,16}-${HEX(8)}-${HEX(4)}-${HEX(4)}-${HEX(4)}-${HEX(12)}(?:-${HEX(12)})?(?![A-Za-z0-9-])`, 'g');
const machineSpans = (text) => [...spansOf(LOCAL_HOST, text, (m) => m[0] !== 'host.local'),
  ...spansOf(HOSTED_HOST, text, (m) => !m[0].startsWith('runner-host-'))];

// IPv4 addresses with valid octets. Allowed: loopback (127.x), 0.0.0.0, the limited broadcast, the documentation ranges
// (192.0.2, 198.51.100, 203.0.113), private (RFC 1918) and link-local (169.254) addresses, the reserved 240.0.0.0/4,
// four well-known public resolvers, and five version strings that have an address's shape. Public addresses and the
// 100.64.0.0/10 range (Tailscale's) are reported.
export const IPV4 = /(?<![\w.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\w]|\.\d)/g;
const IPV4_ALLOWED = /^(?:127\.|0\.0\.0\.0$|255\.255\.255\.255$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|2(?:4\d|5[0-5])\.)/;
const IPV4_KNOWN = new Set(['1.1.1.1', '8.8.8.8', '8.8.4.4', '9.9.9.9', '21.0.12.1', '24.2.7.2', '1.21.1.11', '1.4.99.1']);
export const ipv4Reportable = (ip) => !IPV4_ALLOWED.test(ip) && !IPV4_KNOWN.has(ip);
const ipv4Spans = (text) => spansOf(IPV4, text, (m) => ipv4Reportable(m[0]));

// IPv6 addresses, full or `::`-compressed, with a digit in them (so `Foo::bar` and `cafe::bad` are not). Allowed:
// `::` and `::1`, link-local (fe80::/10), unique local (fc00::/7), multicast (ff00::/8), IPv4-mapped (`::ffff:`) and the
// documentation range 2001:db8::/32. Left out: an IPv6 address written with an embedded IPv4 tail, or without a `::` and
// with fewer than eight groups; the rule reads text, not context, so a hex string joined by colons that has eight groups
// (a hash fingerprint) would hit.
const HEXTET = '[0-9A-Fa-f]{1,4}';
export const IPV6 = new RegExp(`(?<![A-Za-z0-9_:.])(?:(?:${HEXTET}:){7}${HEXTET}|(?:${HEXTET}(?::${HEXTET}){0,6})?::(?:${HEXTET}(?::${HEXTET}){0,6})?)(?![A-Za-z0-9_:])`, 'g');
const IPV6_ALLOWED = /^(?:::1?|[Ff][Ee][89AaBb][0-9A-Fa-f]:|[Ff][CcDd][0-9A-Fa-f]{2}:|[Ff][Ff][0-9A-Fa-f]{2}:|::[Ff]{4}:|2001:0?[Dd][Bb]8:)/;
export const ipv6Reportable = (a) => /[0-9]/.test(a) && !IPV6_ALLOWED.test(a);
const ipv6Spans = (text) => spansOf(IPV6, text, (m) => ipv6Reportable(m[0]));

// Token prefixes: lib.mjs's credential patterns minus the private-key header (its own rule), plus GitHub fine-grained
// tokens, a wider Slack prefix and JWT-shaped strings.
const KEY_HEADER = /-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
// Built on first use: lib.mjs re-exports tap-diagnostics.mjs, which imports this module, so lib.mjs's TOKEN_PATTERNS is
// not yet initialized while this module first evaluates.
let tokens = null;
const TOKENS = () => tokens ??= [
  ...TOKEN_PATTERNS.filter((p) => !p.source.startsWith('-----BEGIN')).map((p) => new RegExp(p.source, 'g')),
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[a-z]?-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g,
];
// Whether `text` holds a private key's header (the private-key rule).
export const hasPrivateKey = (text) => text.search(KEY_HEADER) >= 0;

// id, the name a report prints, the spans of a text the rule reports, and their count (one per start: token rules that
// match at one place are one occurrence).
export const RULES = [
  {id: 'home', label: 'home path', spans: homeSpans},
  {id: 'email', label: 'email', spans: emailSpans},
  {id: 'tailnet', label: 'tailnet', spans: (t) => spansOf(TAILNET, t)},
  {id: 'machine', label: 'machine name', spans: machineSpans},
  {id: 'ipv4', label: 'ipv4', spans: ipv4Spans},
  {id: 'ipv6', label: 'ipv6', spans: ipv6Spans},
  {id: 'token', label: 'token', spans: (t) => TOKENS().flatMap((re) => spansOf(re, t))},
  {id: 'private-key', label: 'private key', spans: (t) => spansOf(KEY_HEADER, t)},
].map((r) => ({...r, count: (t) => new Set(r.spans(t).map(([start]) => start)).size}));

// For a scrub (./tap-diagnostics.mjs): `text` with every match of the rules `ids` withheld as `mark`, overlapping
// matches withheld as one span (their union, so no part of the longest survives, a JWT's signature included).
export function redactRules(text, ids, mark = '<withheld>') {
  const spans = RULES.filter((r) => ids.includes(r.id)).flatMap((r) => r.spans(text)).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let out = '', at = 0;
  for (let i = 0; i < spans.length;) {
    let [start, end] = spans[i++];
    while (i < spans.length && spans[i][0] < end) end = Math.max(end, spans[i++][1]);
    out += text.slice(at, start) + mark;
    at = end;
  }
  return out + text.slice(at);
}

// -> {ruleId: occurrences} for the rules that hit in `text`.
export function ruleHits(text, ids = RULES.map((r) => r.id)) {
  const out = {};
  for (const r of RULES) if (ids.includes(r.id)) { const n = r.count(text); if (n > 0) out[r.id] = n; }
  return out;
}

// Images hold no text for these rules to read (their bytes would only produce chance matches); they are reviewed by eye.
const IMAGE = /\.(?:png|jpe?g|gif|webp|ico)$/i;

function* filesUnder(path) {
  if (!statSync(path).isDirectory()) { yield path; return; }
  for (const e of readdirSync(path, {withFileTypes: true}).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = join(path, e.name);
    if (e.isDirectory()) yield* filesUnder(p);
    else if (e.isFile() && !IMAGE.test(e.name)) yield p;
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
