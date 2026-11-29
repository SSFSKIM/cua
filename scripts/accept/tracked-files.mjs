// Acceptance 10's tracked-file checks (scripts/accept-native.mjs item 10), pure over a list of paths and a reader so a
// harness can run them over any tree offline. Nothing tracked is an archive, runtime, build output, credential, socket,
// pointer or log (./lib.mjs forbiddenPaths), save the logs under the evidence trees (ruling 1310: docs/evidence/ and
// docs/doperpowers/research/, ./lib.mjs EVIDENCE_LOG_TREES); code and config never name this account's home or hold a
// token-like string (./lib.mjs personalText). Being exempt from "no logs" is not being exempt from "nothing private":
// every exempt log passes the evidence privacy scan (privacyRules), the patterns the evidence commits are scanned
// with, and a hit fails the check, named by file and rule, never by the text it matched.
import {EVIDENCE_LOG_TREES, forbiddenPaths, isExemptLog, MINI_LAYOUT_FILES, personalText, TOKEN_PATTERNS} from './lib.mjs';

export {isExemptLog};

// The GitHub-hosted runners' own homes (macOS and Linux): a path under one names no person.
export const RUNNER_HOMES = Object.freeze(['/Users/runner', '/home/runner']);
const HOME_PATH = /\/(?:Users|home)\/[A-Za-z0-9._-]+/g;
// What ends a path component in text: `/`, the end of the text, or a character a path component does not continue with.
const COMPONENT_END = /[\s"'`<>()[\]{},;:|]/;
// Whether `text` names a home other than a runner's. The runner's is exempt only as a whole component (`/Users/runner`
// then `/`, the end, or COMPONENT_END), so `/Users/runner+x/…` is a hit. Main's scripts/accept/privacy.mjs takes this
// rule (HOME_PATH as here); at the merge this function is replaced by its import.
export function namesOtherHome(text) {
  for (const match of text.matchAll(HOME_PATH)) {
    const next = text[match.index + match[0].length];
    const whole = next === undefined || next === '/' || COMPONENT_END.test(next);
    if (!(whole && RUNNER_HOMES.includes(match[0]))) return true;
  }
  return false;
}
// The evidence privacy scan's rules beside the home rule and the token patterns (./lib.mjs TOKEN_PATTERNS).
const PRIVACY = [
  ['email', [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/]],
  ['hostname', [/MacBook|Mac mini/, /[A-Za-z0-9-]+\.local\b/]],
  ['tailnet', [/\.ts\.net|tailscale|tailnet/i]],
  ['token', TOKEN_PATTERNS],
];

// The rules `text` breaks: 'home path' (a home under /Users or /home other than a runner's, namesOtherHome, or `home`,
// this account's, wherever it lies, unless it is a runner's), then PRIVACY's in order. -> [rule].
export function privacyRules(text, home) {
  const own = typeof home === 'string' && home.length > 1 && !RUNNER_HOMES.includes(home) && text.includes(`${home}/`);
  return [...(own || namesOtherHome(text) ? ['home path'] : []), ...PRIVACY.filter(([, patterns]) => patterns.some(p => p.test(text))).map(([rule]) => rule)];
}

const check = (name, status, detail) => ({name, status, detail});

// tracked: the tracked paths; read(path) -> its text; exists(path) -> whether it is in the working tree; home: this
// account's. -> {checks: [the forbidden-and-personal check, the evidence logs' privacy check], code (the code and
// config paths the personal rule read, for the item's other checks)}.
export function trackedFileChecks({tracked, read, exists, home}) {
  const badTracked = forbiddenPaths(tracked, {evidenceLogs: true});
  const code = tracked.filter(p => !p.startsWith('docs/') && !/\.md$/.test(p) && exists(p));
  // Each file by its rule (the home path or a token-like string), never the text itself.
  // On a GitHub-hosted runner the account's home is the runner's, which names no person: tests that pin the runner's
  // paths (/Users/runner/...) are no leak there, so the home rule reads only a person's home; tokens are read everywhere.
  const personHome = RUNNER_HOMES.includes(home) ? null : home;
  const personal = code.map(p => ({p, ...personalText(p, read(p), personHome)})).filter(r => r.home || r.token)
    .map(r => `${r.p} (${[r.home && 'names this user\'s home', r.token && 'token-like string'].filter(Boolean).join(', ')})`);
  // Every exempt tracked log, read whole: one that cannot be read (absent from the tree, or refused) fails by its name.
  const logs = tracked.filter(isExemptLog);
  const rulesOf = p => { try { return privacyRules(read(p), home); } catch { return ['unreadable']; } };
  const hits = logs.map(p => ({p, rules: rulesOf(p)})).filter(h => h.rules.length).map(h => `${h.p} (${h.rules.join(', ')})`);
  return {code, checks: [
    check('nothing tracked is an archive, runtime, credential, log or machine-specific token', tracked.length && !badTracked.length && !personal.length ? 'PASS' : 'FAIL',
      `${tracked.length} tracked files; forbidden: ${badTracked.join(', ') || 'none'} (logs under ${EVIDENCE_LOG_TREES.join(' and ')} are evidence, scanned below); code/config naming this user's home or holding token-like strings: ${personal.join(', ') || 'none'} (the mini's own layout is declared: ${MINI_LAYOUT_FILES.length} files, home rule only)`),
    check('every tracked evidence log passes the privacy scan', hits.length ? 'FAIL' : 'PASS',
      `${logs.length} exempt log${logs.length === 1 ? '' : 's'} scanned for home paths other than a runner's, emails, machine names, tailnet names and token-shaped strings; ${hits.length ? `hits: ${hits.join(', ')}` : 'no hit'}`),
  ]};
}
