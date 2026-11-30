// Public diagnostics come from structured node:test events, never parsed assertion YAML. TAP can contain unescaped
// object keys, including forged failure/closing lines. Only suite-reporter.mjs emits the JSON records read below;
// it does not forward test stdout or t.diagnostic into that channel. A failure's message and its operands are recorded
// (ruling 1326: a failure withheld whole cannot be diagnosed from the record), each scrubbed by `scrub` and capped; a
// secret-bearing test's (secretBearing) stay withheld.
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, dirname, join, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {inspect, types} from 'node:util';
import {projectSlug} from '../../src/secrets/store.mjs';
import {hasPrivateKey, redactRules, ruleHits, RULES, scrubHomePaths} from './privacy.mjs';

const ENUMS = {
  failureType: new Set(['testCodeFailure', 'subtestsFailed', 'cancelledByParent', 'testTimeoutFailure', 'hookFailed', 'testAborted', 'uncaughtException', 'unhandledRejection']),
  operator: new Set(['==', '!=', '===', '!==', 'equal', 'notEqual', 'strictEqual', 'notStrictEqual', 'deepEqual', 'notDeepEqual', 'deepStrictEqual', 'notDeepStrictEqual', 'match', 'doesNotMatch', 'throws', 'doesNotThrow', 'rejects', 'doesNotReject', 'fail', 'ifError']),
};
// Error.code is caller-controlled, not a trusted namespace. Unknown values are explicitly withheld, not shape-checked.
const CODES = new Set(['ERR_ASSERTION', 'ERR_TEST_FAILURE', 'ERR_INVALID_ARG_TYPE', 'ERR_MODULE_NOT_FOUND', 'ENOENT', 'EACCES', 'EPERM', 'EPIPE', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EADDRINUSE']);
// A withheld field: its type, and nothing derived from its value (ruling 1335: not its length).
const withheld = value => ({withheld: true, type: value === null ? 'null' : typeof value});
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
// What util.inspect renders as its text, verbatim: a part of an operand that stands for what was there.
class Verbatim {
  constructor(text) { this.text = text; }
  [inspect.custom]() { return this.text; }
}
const BINARY = new Verbatim('[binary data withheld]');
const DEPTH = 4;
class PrivateKey extends Error {}
const cleanString = text => { const out = clean(text); if (out === null) throw new PrivateKey(); return out; };
// `value` as util.inspect should render it (scalpel-1#1): every string in it, a key's included, cleaned as itself before
// util.inspect escapes it (an escape such as `\n` erases the boundary a token's shape needs); binary data (a Buffer, a
// typed array, an ArrayBuffer) withheld, since its bytes render as numbers no rule reads as text; an accessor shown, not
// called. Walked to the depth util.inspect renders, cycles kept. Throws PrivateKey for a string that holds one.
function cleanOperand(value, seen = new Map(), depth = 0) {
  if (typeof value === 'string') return cleanString(value);
  if (typeof value === 'symbol') return value.description === undefined ? value : Symbol(cleanString(value.description));
  if (typeof value === 'function') return new Verbatim(`[Function${value.name ? `: ${cleanString(value.name)}` : ''}]`);
  if (value === null || typeof value !== 'object') return value;
  if (types.isAnyArrayBuffer(value) || types.isArrayBufferView(value)) return BINARY;
  if (seen.has(value)) return seen.get(value);
  if (depth > DEPTH) return new Verbatim(Array.isArray(value) ? '[Array]' : '[Object]');
  if (types.isBoxedPrimitive(value)) return cleanOperand(value.valueOf(), seen, depth);
  if (types.isDate(value)) return new Date(value.getTime());
  if (types.isRegExp(value) || types.isNativeError(value) || value instanceof Error) return new Verbatim(`[${cleanString(String(value))}]`);
  const inner = v => cleanOperand(v, seen, depth + 1);
  if (types.isMap(value)) { const out = new Map(); seen.set(value, out); for (const [k, v] of value) out.set(inner(k), inner(v)); return out; }
  if (types.isSet(value)) { const out = new Set(); seen.set(value, out); for (const v of value) out.add(inner(v)); return out; }
  const out = Array.isArray(value) ? [] : {};
  seen.set(value, out);
  for (const key of Reflect.ownKeys(value)) {
    const property = Reflect.getOwnPropertyDescriptor(value, key);
    if (!property?.enumerable) continue;
    out[typeof key === 'string' ? cleanString(key) : cleanOperand(key)] = 'value' in property ? inner(property.value) : new Verbatim('[Getter/Setter]');
  }
  return out;
}
// An operand: a finite number, a boolean or null as itself; anything else cleaned (cleanOperand), rendered by
// util.inspect and the rendering scrubbed. The rendering keeps every string whole (maxStringLength: Infinity), so the
// scrub sees each token whole, and only the scrubbed rendering is cut (at FIELD_CHARS). One that holds a private key is
// withheld, as is one that cannot be rendered.
function operand(value) {
  if (isScalar(value)) return value;
  let rendered;
  try { rendered = inspect(cleanOperand(value), {depth: DEPTH, breakLength: Infinity, maxStringLength: Infinity}); }
  catch (error) { return error instanceof PrivateKey ? fieldWithheld(value, {why: 'private key'}) : withheld(value); }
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
// A secret-bearing test's fixture values are made to look like what the store holds, and no rule can tell them from a
// real value: its failures record no message and no operand (the content rules still run on what it does record). A
// test file is secret-bearing by what it exercises (scalpel-1#2): its name says secret, or it writes a secret reference
// (`{{secret:…}}`, what substitution resolves against a store) or imports a module whose specifier says secret
// (src/secrets/, src/services/secret-input.mjs, a secrets fixture), itself or through a helper it imports from the test tree (`<root>/test/`, or the file's own directory outside it). A product module it imports is not
// followed: the test exercises that module, not the store beneath it. A helper is the file Node resolves its specifier
// to (a relative or absolute path or a file: URL, read as a URL against its importer: a query or hash is no part of the
// file). A test file, or a helper of the tree, that cannot be read or resolved (removed; a path computed at run time)
// cannot be shown free of the store, so the test is secret-bearing.
const SECRET = /secret/i;
const SECRET_REFERENCE = /\{\{\s*secret:/;
const SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*(['"`])([^'"`\r\n]+)\1/g;
// What a specifier of `importer` names: {file} for a path or a file: URL (`computed` when a template interpolates into
// its path: the file is then the static prefix's, a directory), null for anything else (a package, a node: builtin), or
// {file: null} when it cannot be resolved.
function specifierTarget(specifier, importer) {
  const interpolated = specifier.indexOf('${'), query = specifier.search(/[?#]/);
  const computed = interpolated >= 0 && (query < 0 || interpolated < query);
  const path = computed ? specifier.slice(0, interpolated) : query >= 0 ? specifier.slice(0, query) : specifier;
  if (!/^(?:\.{0,2}\/|file:)/.test(path)) return null;
  try {
    const url = new URL(path, pathToFileURL(importer));
    return url.protocol === 'file:' ? {file: fileURLToPath(url), computed} : null;
  } catch { return {file: null, computed}; }
}
const secretBearingFiles = new Map();
function secretBearing(file, root) {
  if (typeof file !== 'string') return true;
  if (!secretBearingFiles.has(file)) {
    const tree = file.startsWith(join(root, 'test') + sep) ? join(root, 'test') + sep : dirname(file) + sep;
    const seen = new Set([file]), queue = [file];
    let found = SECRET.test(basename(file));
    while (!found && queue.length) {
      const current = queue.shift();
      let text;
      try { text = readFileSync(current, 'utf8'); } catch { found = true; break; }
      if (SECRET_REFERENCE.test(text)) { found = true; break; }
      for (const [, , specifier] of text.matchAll(SPECIFIER)) {
        if (SECRET.test(specifier)) { found = true; break; }
        const target = specifierTarget(specifier, current);
        if (!target) continue;
        if (target.file === null || (target.computed && target.file.startsWith(tree))) { found = true; break; }
        if (target.file.startsWith(tree) && !seen.has(target.file)) { seen.add(target.file); queue.push(target.file); }
      }
    }
    secretBearingFiles.set(file, found);
  }
  return secretBearingFiles.get(file);
}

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
  const secrets = secretBearing(data.file, root);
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
