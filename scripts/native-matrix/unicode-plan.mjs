// The Korean and Unicode matrix's plan (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Verification
// system part 6, Acceptance 4; run by ./unicode-run.mjs as the `unicode` section of a matrix run, `cell korean`).
//
// typeText and paste of each string into TextEdit's document, the Chrome page's textarea and the Electron fixture's
// field, under five conditions, in this order:
//   latin       the Latin source (ABC) selected, the field's scene in front
//   midSwitch   the Latin source, then `--probe input-source <Korean> --at` switching it during a long keyed typeText,
//               which must stop with inputSourceChanged stating no number (#616), the field holding a prefix of the
//               text, or, stopped before any key down, 0 with the field unchanged
//   korean      the Korean source (2-Set) selected, the field's scene in front
//   composing   the Korean source, a Hangul composition in progress in the user window (the probe's ANSI r into another
//               scene's field, in front), the field's scene behind it; the user's field must keep its value through
//               every row (the focus probe's hash)
//   perContext  the per-context preference on, the driven scene holding the Korean source in its context (selected while
//               it was in front) and the user window in front under the Latin source: the case the Text rule routes to
//               paste; valid only when the readings show it held. Its rows run and are reported, out of every verdict
//               (NOT_JUDGED, ruling 1119)
// and one pressKey row, `r k`, under the Latin and the Korean source, which must enter `rk` under Latin and compose 가
// under Korean 2-Set engaged (PRESS_KEY, ruling 1119). Every row is read back inside its cell and compared by SHA-256
// with the expected string; a mismatch is a failed row. Nothing here declares a row: the matrix's one declaration
// mechanism is R3's declared-departures file (./departures.mjs), which may name a Unicode row only where cua refused or
// answered unconfirmed and the vendor answered ok, and never the pressKey row.
import {ABC, KOREAN_2SET} from './live-checks.mjs';
import {NOT_JUDGED} from './not-judged.mjs';
import {emptyField, fieldCheck} from './probe-plan.mjs';
import {sha256Hex} from './matrix-text.mjs';
import {TEXT_FIELDS, TYPED} from './plan.mjs';
import {SETTLE_CAP_MS, SETTLE_STABLE_MS, settleRead} from './settle-read.mjs';

const j = JSON.stringify;
export {ABC, KOREAN_2SET};
export const UNICODE_STRINGS = Object.freeze([
  {id: 'latin', text: TYPED}, {id: 'hangul', text: '한글 테스트'}, {id: 'jamo', text: 'ㄱㄴㄷ'}, {id: 'mixed', text: '가나다 abc 123'},
  {id: 'emoji', text: '😀 이모지'}, {id: 'combining', text: 'é'}, {id: 'kanji', text: '日本語'}, {id: 'lines', text: '줄1\n줄2'},
  // Acceptance 4's string, read back in TextEdit's document under both sources.
  {id: 'acceptance4', text: '한글 테스트 😀'},
].map(Object.freeze));
export const UNICODE_FIELDS = Object.freeze(['textedit', 'chrome', 'electron']);
export const UNICODE_METHODS = Object.freeze(['typeText', 'paste']);
// The pressKey row: r then k. pressKey sends physical keys, which the active input method composes (ruling 1119, #189):
// under the Latin source they enter rk, under Korean 2-Set engaged (its source and layout read after the refocus,
// ./unicode-run.mjs koreanIn) they compose 가. One row id under both; the text read back is the condition's. typeText
// keeps its exact-text contract: its rows expect the string sent under either source.
export const PRESS_KEY = Object.freeze({id: 'rk', keys: 'r k', expected: Object.freeze({latin: 'rk', korean: '가'})});
const pressKeyString = condition => Object.freeze({id: PRESS_KEY.id, keys: PRESS_KEY.keys, text: PRESS_KEY.expected[condition]});
// Whether a Unicode row id is the pressKey row's, which no departure may name (ruling 1119).
export const isPressKeyRow = id => typeof id === 'string' && id.endsWith(`/pressKey.${PRESS_KEY.id}`);
// Whether a Unicode row is the mid-switch's, judged by its answer and the prefix it measured (midSwitchAnswer, #616), not
// by an absolute expected string: ruling 1144's shared failures are not its.
export const isMidSwitchRow = id => typeof id === 'string' && id.split('/')[1] === 'midSwitch';
// The conditions whose rows run and are reported but are out of every verdict (./not-judged.mjs).
export {NOT_JUDGED};
// The mid-switch row's long keyed text, so the switch lands inside it.
export const MID_SWITCH = Object.freeze({id: 'long', text: Array.from({length: 24}, () => TYPED).join(' ')});
// The engine's inputSourceChanged sentence (native/engine/Sources/Engine/Input.swift inputSourceChanged): after a key
// down went out (#616, ruling 1299), no number, "part-way, so cua could not confirm how much was entered"; before any,
// "after 0 of <total> characters". A count other than 0 is an engine before #616's. The cell sees a plain Error (the
// REPL's boundary), so the stop is told by this sentence in its message, never by an error name.
export const INPUT_SOURCE_CHANGED = /The input source changed (?:after (\d+) of (\d+) characters|part-way, so cua could not confirm how much was entered;)/;

// #616 (ruling 1300): a mid-switch stop's answer judged by what its sentence says, agreeing with the meta. After a key
// down ('none', no number): no `cua/entered`, `cua/enteredRange` {0, the text's length}, no beforeInput. Before any key
// down ('zero'): "after 0 of <the text's length>", `cua/entered` 0, `cua/beforeInput` true, no range, and the field
// unchanged (empty). A number anywhere else ('count') never agrees. The field holding a prefix of the text, at most
// its length, is the caller's to check too (its hash).
// -> {answer: 'none' | 'zero' | 'count' | null, sentenceAgrees}
export function midSwitchAnswer(message, {entered = null, enteredRange = null, beforeInput = null, length = null, total}) {
  const m = typeof message === 'string' ? INPUT_SOURCE_CHANGED.exec(message) : null;
  if (!m) return {answer: null, sentenceAgrees: false};
  const measured = Number.isInteger(length) && length <= total;
  if (m[1] === undefined) {
    return {answer: 'none', sentenceAgrees: measured && entered == null && beforeInput !== true && enteredRange?.low === 0 && enteredRange?.high === total && total > 0};
  }
  if (Number(m[1]) !== 0) return {answer: 'count', sentenceAgrees: false};
  return {answer: 'zero', sentenceAgrees: measured && Number(m[2]) === total && entered === 0 && beforeInput === true && enteredRange == null && length === 0};
}
// The background conditions' user window per field: another scene's text field (TextEdit's own with Electron's).
export const UNICODE_USERS = Object.freeze({textedit: 'electron', chrome: 'textedit', electron: 'textedit'});
// The composition: the ANSI key r under Korean 2-Set, which the input method holds as ㄱ until committed.
export const COMPOSITION = Object.freeze({key: 'r', composed: 'ㄱ'});
export const CONDITIONS = Object.freeze(['latin', 'midSwitch', 'korean', 'composing', 'perContext']);
export const UNICODE_PLAN = Object.freeze({fields: UNICODE_FIELDS, conditions: CONDITIONS});

// A row's id: `<field>/<condition>[@<user>]/<method>.<string>`.
export const unicodeRowId = ({field, condition, user = null, method, string}) => `${field}/${condition}${user ? `@${user}` : ''}/${method}.${string.id}`;

// The rows an acceptance item names, absolute: they land exactly on cua whatever the vendor does (S L239), so neither a
// declared departure nor a shared limit satisfies them. Acceptance 4: typeText of its string into TextEdit's document,
// under the Latin and the Korean source (the string's other rows, other fields and methods, are the matrix's own).
const ACCEPTANCE_4 = UNICODE_STRINGS.find(s => s.id === 'acceptance4');
export const ACCEPTANCE_ROWS = Object.freeze(['latin', 'korean'].map(condition => unicodeRowId({field: 'textedit', condition, method: 'typeText', string: ACCEPTANCE_4})));
export const isAcceptanceRow = id => ACCEPTANCE_ROWS.includes(id);

// A row's case (./matrix-cells.mjs caseCells): the field emptied and focused, one facade call sent under the key guard,
// the field read back by hash; the pressKey row's once it settles (settledFieldCheck).
export function unicodeCase({field, method, string}) {
  const act = method === 'pressKey' ? `await __app.pressKey(${j(string.keys)});` : `await __app.${method}(${j(string.text)});`;
  return {method, case: string.id, expect: 'outcome', keys: method === 'pressKey' ? string.keys.split(' ') : [method],
    prepare: emptyField(field), act, check: method === 'pressKey' ? settledFieldCheck(field, string.text) : fieldCheck(field, string.text)};
}

// The pressKey row's read-back (ruling 1197): a field's accessibility value can trail the input method composing its
// keys (pilot C-2's vendor read ㄱ for r k in Chrome and Electron, 가 in TextEdit), so the field is read until it settles
// (./settle-read.mjs, the same cell on both lanes). The last reading is judged as ./probe-plan.mjs fieldCheck's one is,
// and the outcome adds how many reads it took (`reads`) and how long after the first the last was taken (`settleMs`).
export {SETTLE_CAP_MS, SETTLE_STABLE_MS};
const settledFieldCheck = (scene, expected) => `const __want = ${j(sha256Hex(expected))};
${settleRead({find: TEXT_FIELDS[scene], done: 'sha256Hex(__value) === __want'})}
const __hash = sha256Hex(__value);
const exact = __hash === __want;
return {ok: exact, outcome: {exact, nfcEqual: __value.normalize("NFC") === ${j(expected.normalize('NFC'))}, length: __value.length, expectedLength: ${expected.length}, hash: __hash, reads: __reads, settleMs: Math.round(__last - __from), ...(__late ? {late: true} : {})}};`;

// Every row of `plan` ({fields, conditions}) in run order. -> [{condition, field, user, regime, method, string, id}].
export function unicodeRowsOf(plan) {
  const out = [];
  const add = (condition, field, method, string) => {
    const user = ['composing', 'perContext'].includes(condition) ? UNICODE_USERS[field] : null;
    out.push({condition, field, user, regime: user ? 'background' : 'frontmost', method, string, id: unicodeRowId({field, condition, user, method, string})});
  };
  for (const condition of CONDITIONS.filter(c => plan.conditions.includes(c))) {
    for (const field of UNICODE_FIELDS.filter(f => plan.fields.includes(f))) {
      if (condition === 'midSwitch') { add(condition, field, 'typeText', MID_SWITCH); continue; }
      for (const string of UNICODE_STRINGS) for (const method of UNICODE_METHODS) add(condition, field, method, string);
      if (condition === 'latin' || condition === 'korean') add(condition, field, 'pressKey', pressKeyString(condition));
    }
  }
  return out;
}
