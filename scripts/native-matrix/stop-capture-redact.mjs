// A stopped lane's capture made fit for the job's artifact (ruling 1282 (2); ./stop-capture-run.mjs): `sample` output,
// the unified log and the crash reports carry paths, user names and, in a log line, a window's title or a field's text.
// Each text is redacted before it is written, and what was redacted is counted by pattern:
//   private-key, token   a private-key block, a token's shape (scripts/accept/lib.mjs TOKEN_PATTERNS)
//   email, tailnet, ipv4 an address of a person or a machine (loopback and 0.0.0.0 kept)
//   home                 /Users/<name> for every name but the runner's account (`runner`)
//   opaque               a long opaque string: 40 or more hex digits, or 40 or more base64-like characters mixing
//                        cases and digits with no word in them (a mangled symbol, the stack's content, is kept)
//   matrix-text          a string the matrix types, pastes or opens (MATRIX_STRINGS), and any Hangul, Han or emoji run
//   title-line, quoted   in the log alone: a line that names a title, a value or selected text is dropped whole, and
//                        a quoted run with a space in it is replaced by its length
// What this cannot see is said in the record (LIMITS): a title logged unquoted on a line that names no title, a typed
// string that is none of the matrix's, a value from the secret store (never read here; the matrix types none).
import {textEditDocument} from '../repl-parity/scenes-mac.mjs';
import {TOKEN_PATTERNS} from '../accept/lib.mjs';
import {PASTED, TYPED} from './plan.mjs';
import {MID_SWITCH, UNICODE_STRINGS} from './unicode-plan.mjs';
import {WARM_UP_TEXT} from './warm-up-run.mjs';

const document = textEditDocument();
export const MATRIX_STRINGS = Object.freeze([...new Set([...document.lines, document.name, TYPED, PASTED, MID_SWITCH.text, WARM_UP_TEXT, 'cua matrix set',
  ...UNICODE_STRINGS.flatMap(s => s.text.split('\n'))])].filter(s => s.length >= 4 || /[^\x00-\x7f]/.test(s)).sort((a, b) => b.length - a.length));
export const LIMITS = 'a title or a field\'s text logged unquoted on a line that names no title, value or selection; a typed string that is none of the matrix\'s; a value from the secret store, which is never read here (the matrix types none)';

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const global = re => new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
const mark = (name, text) => `⟨${name} ${[...text].length}⟩`;
// A base64-like run that is an opaque value, not a symbol: cases and digits mixed, no lowercase word in it, and not a
// Swift or C++ mangled name.
const opaqueRun = run => /^[0-9a-f]{40,}$/i.test(run) || (!/^(?:_?\$[sS]|_?_Z)/.test(run) && /[A-Z]/.test(run) && /[a-z]/.test(run) && /\d/.test(run) && !/[a-z]{6}/.test(run));
const PATTERNS = [
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, () => '⟨private key⟩'],
  ...TOKEN_PATTERNS.filter(re => !/PRIVATE KEY/.test(re.source)).map(re => ['token', global(re), () => '⟨token⟩']),
  ['email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi, () => '⟨email⟩'],
  ['tailnet', /\b[\w-]+(?:\.[\w-]+)*\.ts\.net\b/gi, () => '⟨tailnet host⟩'],
  ['ipv4', /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, ip => (ip === '127.0.0.1' || ip === '0.0.0.0' ? null : '⟨ipv4⟩')],
  ['home', /\/Users\/(?!runner(?=[/\s"':]|$))[^/\s"':]+/g, () => '/Users/⟨user⟩'],
  ['matrix-text', new RegExp(MATRIX_STRINGS.map(escape).join('|'), 'g'), s => mark('matrix text', s)],
  ['matrix-text', /[\p{Script=Hangul}\p{Script=Han}\p{Extended_Pictographic}]+/gu, s => mark('matrix text', s)],
  ['opaque', /[A-Za-z0-9+/=_-]{40,}/g, (run, at, whole) => (whole[at - 1] !== '$' && opaqueRun(run) ? mark('opaque', run) : null)],
];
// In the log alone: a line that names what may carry a title or a field's text.
const TITLE_LINE = /\b(?:title|AXTitle|AXValue|AXSelectedText|AXDescription|AXPlaceholderValue|kAXValueAttribute|selected text|window name|document name)\b/i;
const QUOTED = /"([^"\n]*\s[^"\n]*)"|“([^”\n]*)”/g;

// `text` redacted, `counts` ({pattern: n}) added to. `log`: the unified log's text, whose title lines are dropped.
export function redactText(text, counts, {log = false} = {}) {
  const add = name => { counts[name] = (counts[name] ?? 0) + 1; };
  let out = String(text ?? '');
  if (log) {
    out = out.split('\n').filter(line => { if (TITLE_LINE.test(line)) { add('title-line'); return false; } return true; }).join('\n');
    out = out.replace(QUOTED, whole => { add('quoted'); return mark('quoted', whole); });
  }
  for (const [name, re, replace] of PATTERNS) {
    out = out.replace(re, (found, ...rest) => {
      const by = replace(found, rest.at(-2), rest.at(-1));
      if (by === null) return found;
      add(name);
      return by;
    });
  }
  return out;
}
