// Public diagnostics come from structured node:test events, never parsed assertion YAML. TAP can contain unescaped
// object keys, including forged failure/closing lines. Only suite-reporter.mjs emits the JSON records read below;
// it does not forward test stdout or t.diagnostic into that channel. A failure's message and its operands are recorded
// (ruling 1326: a failure withheld whole cannot be diagnosed from the record), each scrubbed by `scrub` and capped; a
// secrets test file's stay withheld.
import {homedir} from 'node:os';
import {basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspect} from 'node:util';
import {projectSlug} from '../../src/secrets/store.mjs';
import {hasPrivateKey, redactRules, ruleHits, RULES, scrubHomePaths} from './privacy.mjs';

const ENUMS = {
  failureType: new Set(['testCodeFailure', 'subtestsFailed', 'cancelledByParent', 'testTimeoutFailure', 'hookFailed', 'testAborted', 'uncaughtException', 'unhandledRejection']),
  operator: new Set(['==', '!=', '===', '!==', 'equal', 'notEqual', 'strictEqual', 'notStrictEqual', 'deepEqual', 'notDeepEqual', 'deepStrictEqual', 'notDeepStrictEqual', 'match', 'doesNotMatch', 'throws', 'doesNotThrow', 'rejects', 'doesNotReject', 'fail', 'ifError']),
};
// Error.code is caller-controlled, not a trusted namespace. Unknown values are explicitly withheld, not shape-checked.
const CODES = new Set(['ERR_ASSERTION', 'ERR_TEST_FAILURE', 'ERR_INVALID_ARG_TYPE', 'ERR_MODULE_NOT_FOUND', 'ENOENT', 'EACCES', 'EPERM', 'EPIPE', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EADDRINUSE']);
const withheld = value => ({withheld: true, type: value === null ? 'null' : typeof value, ...(typeof value === 'string' ? {chars: value.length} : {})});
const isScalar = value => value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
// The reporter's own home, which the generic rule cannot be trusted with (a name with a space in it), or null for one of
// fewer than two components (`/root`), which names no one.
const ownHome = () => {
  const home = homedir().replace(/\/+$/, '');
  return home.split('/').filter(Boolean).length >= 2 ? home : null;
};
// The evidence privacy rules (privacy.mjs, ruling 1335) whose every match a scrub withholds in place: all but the home
// path's (a home becomes `~`) and the private key's (which withholds the field). Read on use: privacy.mjs imports lib.mjs,
// which re-exports this module, so RULES may not be initialized while this module evaluates.
const IN_PLACE = () => RULES.map(r => r.id).filter(id => id !== 'home' && id !== 'private-key');
// `text` with what the evidence privacy rules report taken out, or null when it holds a private key: every match of the
// IN_PLACE rules withheld (privacy.mjs redactRules); the reporter's home, as written and as the secret store's slug of it
// (src/secrets/store.mjs projectSlug: every character but an ASCII letter or digit a "-", as a project's store names a
// checkout), then any home directory (this rule's, and the privacy scan's) as `~`. Repeated until nothing changes: a
// withheld match can expose another (an address a following one's match kept from matching).
function clean(text) {
  for (let pass = 0; pass < 4; pass++) {
    if (hasPrivateKey(text)) return null;
    let next = redactRules(text, IN_PLACE());
    const home = ownHome();
    if (home) next = next.replaceAll(home, '~').replaceAll(projectSlug(home), '~');
    next = scrubHomePaths(next.replace(/\/(?:Users|home)\/[^/\s'"]+/g, '~'));
    if (next === text) break;
    text = next;
  }
  return text;
}
// Text as a record may hold it, or {why} when the field is withheld whole: `clean`, every line break escaped so nothing
// can start a line of its own, then cut at `cap` characters, marked when cut. Everything is redacted before anything is
// cut; the cut text is cleaned again (a cut can leave a hit, an address cut to a shorter one) and must then pass every
// evidence privacy rule, or the field is withheld.
function scrub(value, cap) {
  let text = clean(String(value));
  if (text === null) return {why: 'private key'};
  text = text.replace(/[\r\n\u{85}\u{2028}\u{2029}]/gu, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  text = clean(text.length > cap ? `${text.slice(0, cap)}… (${text.length - cap} more characters)` : text);
  if (text === null) return {why: 'private key'};
  return Object.keys(ruleHits(text)).length ? {why: 'privacy rule'} : text;
}
const scrubbed = text => typeof text === 'string';
export const diagnosticName = value => { const text = scrub(value, 1000); return scrubbed(text) ? text : '<withheld>'; };
// A field scrub withholds whole: what it was, and why.
const fieldWithheld = (value, {why}) => ({...withheld(value), why});
// A message, and an operand's rendering, are each at most FIELD_CHARS characters (and the mark of the cut).
const FIELD_CHARS = 4096;
// An operand: a finite number, a boolean or null as itself; anything else as its util.inspect rendering, scrubbed.
// The rendering keeps every string whole (maxStringLength: Infinity), so the scrub sees each token whole, and only the
// scrubbed rendering is cut (at FIELD_CHARS). One that cannot be rendered is withheld.
function operand(value) {
  if (isScalar(value)) return value;
  let rendered;
  try { rendered = inspect(value, {depth: 4, breakLength: Infinity, maxStringLength: Infinity}); } catch { return withheld(value); }
  const text = scrub(rendered, FIELD_CHARS);
  return scrubbed(text) ? {type: value === null ? 'null' : typeof value, inspect: text} : fieldWithheld(value, text);
}
// The message of a failure whose operands are recorded. Node's text can hold an operand it rendered and cut before any
// scrub saw it whole, so none of it is kept: its own message (generatedMessage) is a summary from the operator, and a
// message the test gave is kept only up to the diff Node appended to it, found once ANSI escapes are stripped (a colored
// heading). The operands are recorded on their own. Of node:assert's assertions, three append a diff to a caller's
// message: the deep ones under a heading (`+ actual - expected`; a partial one's, colored, without the `+`), strictEqual
// that or, for two primitives, one line `<actual> !== <expected>`. One of them whose diff is not found is withheld.
// -> the text, or null when withheld.
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const DIFF_HEADING = /\n(?:\+ )?actual - expected\n/;
const APPENDS_DIFF = new Set(['strictEqual', 'deepStrictEqual', 'partialDeepStrictEqual']);
function ownMessage(error) {
  if (error.generatedMessage === true) return `assertion failed${ENUMS.operator.has(error.operator) ? ` (${error.operator})` : ''}`;
  // Matches withheld before the escapes go too: stripping one can join a token or an address to the word beside it,
  // which erases the boundary its shape needs (the scrub redacts again after, for one the escapes split).
  const text = redactRules(error.message, IN_PLACE()).replace(ANSI, '');
  const heading = DIFF_HEADING.exec(text);
  if (heading) return text.slice(0, heading.index);
  if (!APPENDS_DIFF.has(error.operator)) return text;
  const primitives = error.operator === 'strictEqual' ? /^([\s\S]*?)\n\n[^\n]* !== [^\n]*\n?$/.exec(text) : null;
  return primitives ? primitives[1] : null;
}
// A secrets test's fixture values are generated to look like what the store holds, and no rule can tell them from a
// real value: its failures record no message and no operand.
const SECRETS_FILE = /secret/i;

export function failureDiagnostic(data, {root}) {
  const coordinate = raw => {
    if (typeof raw !== 'string' || /[()\r\n]/.test(raw)) return '<withheld>';
    if (raw.startsWith('file://')) {
      const suffix = raw.match(/(:\d+:\d+)$/)?.[1];
      if (!suffix) return '<withheld>';
      try { raw = fileURLToPath(raw.slice(0, -suffix.length)) + suffix; } catch { return '<withheld>'; }
      if (/[()\r\n]/.test(raw)) return '<withheld>';
    }
    // Error.stack is itself caller-controlled (and starts with error prose). Only the runner's independently
    // reported test file may supply a path; a forged message frame cannot introduce another private path or label.
    if (raw.replace(/:\d+:\d+$/, '') === data.file && raw.startsWith(root.replace(/\/$/, '') + '/') && /:\d+:\d+$/.test(raw))
      return diagnosticName('<repo>/' + raw.slice(root.replace(/\/$/, '').length + 1));
    return '<withheld>';
  };
  const wrapper = data.details?.error;
  const error = wrapper?.cause instanceof Error ? wrapper.cause : wrapper;
  const result = {name: diagnosticName(data.name), location: coordinate(`${data.file}:${data.line}:${data.column}`)};
  if (ENUMS.failureType.has(wrapper?.failureType)) result.failureType = wrapper.failureType;
  if (!error) return {...result, diagnosticMissing: true};
  if ('code' in error) result.code = CODES.has(error.code) ? error.code : withheld(error.code);
  if (ENUMS.operator.has(error.operator)) result.operator = error.operator;
  const secrets = typeof data.file === 'string' && SECRETS_FILE.test(basename(data.file));
  for (const key of ['expected', 'actual', 'exitCode']) if (key in error) result[key] = secrets && !isScalar(error[key]) ? withheld(error[key]) : operand(error[key]);
  if (secrets || typeof error.message !== 'string') result.error = withheld(error.message);
  else {
    const own = 'actual' in error || 'expected' in error ? ownMessage(error) : error.message;
    const message = own === null ? {why: 'the diff Node appends could not be told from the message'} : scrub(own, FIELD_CHARS);
    result.error = scrubbed(message) ? message : fieldWithheld(error.message, message);
  }
  result.stack = typeof error.stack === 'string' ? error.stack.split('\n').slice(1).map(line => {
    // Only the terminal parenthesized coordinate, or a standalone frame, can be a source location. A function label
    // may itself contain the checkout root; never search for the first root substring in the frame.
    const candidate = line.match(/\(([^()\r\n]+:\d+:\d+)\)$/)?.[1]
      ?? line.match(/^\s*at ((?:file:\/\/|\/|node:)[^()\r\n]+:\d+:\d+)$/)?.[1];
    return coordinate(candidate);
  }).filter(frame => frame !== '<withheld>').slice(0, 20) : [];
  return result;
}

export const FAILURE_PREFIX = '# cua-accept-failure ';
export const COMPLETE_PREFIX = '# cua-accept-complete ';

// Kept beside TAP-shaped counts/skip lines for the existing verdict readers, but no raw TAP assertion is trusted.
// A reporter that dies before its final root summary leaves complete:false, rather than invented diagnostics.
export function tapDiagnostics(text, {maxFailures = 100, maxRecordChars = 65536} = {}) {
  const failures = [];
  let truncated = false, complete = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith(COMPLETE_PREFIX)) {
      if (line === COMPLETE_PREFIX + 'false' || line === COMPLETE_PREFIX + 'true') {
        complete = true; truncated ||= line === COMPLETE_PREFIX + 'true';
      }
    } else if (line.startsWith(FAILURE_PREFIX)) {
      if (failures.length >= maxFailures || line.length > maxRecordChars) { truncated = true; continue; }
      try { failures.push(JSON.parse(line.slice(FAILURE_PREFIX.length))); }
      catch { truncated = true; }
    }
  }
  return {failures, truncated, complete};
}
