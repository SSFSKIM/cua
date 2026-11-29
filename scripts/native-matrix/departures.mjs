// The native matrix's declared departures (R3 as ruled, 1108; the M4/M5 pre-flight's §7, "The judge's rule for a row
// that differs from the vendor's"): the one place a judged row of the matrix may differ from the vendor's and not fail.
// It holds one kind of entry only: cua refused, or answered unconfirmed, where the vendor answered ok. The judge
// (./summary.mjs) applies it; no run stamps it on a row, and a declaration carried on a full run's row excuses nothing.
// It replaced the Unicode matrix's expected file of named causes, so the matrix has one declaration mechanism. (Other
// cells keep their own harness's: the settle cell's from the native-mac suite's expected file, the residue cells'
// vendor defects. The oracle's owner-accepted families, `interference.declared`, are the owner's acceptances.)
//
// The file (DEPARTURES_FILE, `{about, departures: [Entry]}`). Entry:
//   section, id   the row: a judged row of the full matrix's manifest (./manifest.mjs), never a speed or finding row
//                 (measures, not answers), a method case that expects a refusal (the vendor's ok there is its refusal,
//                 so cua refusing otherwise is cua acting differently), a not-judged row (./not-judged.mjs), an
//                 acceptance row (absolute: Acceptance 4's text lands exactly whatever the vendor does, S L239) or the
//                 pressKey row (ruling 1119: it composes as the input method composes, and a row that composes
//                 otherwise fails), a caret row (#258, #259, ./caret.mjs: the pre-flight's §6, neither difference
//                 can be declared) or a pointerdown row (ruling 1168, #534: a press that reaches no pointer handler
//                 where the vendor's does is fixed)
//   vendor        {answer: 'ok'}: the vendor's answer
//   cua           {answer: 'refused' | 'unconfirmed', errorName, sentence}: cua's answer. `errorName` the engine's name
//                 for it, which must be one of that kind's (./answers.mjs REFUSAL_NAMES, UNCONFIRMED_NAMES: the kind is
//                 checked, never taken from the claim); `sentence` a regular expression's source that the answer's
//                 sentence matches, specific to the case (one that matches nothing in particular, `.*`, an alternation
//                 of short words, is refused)
//   decision      the Decision Log entry that made cua conservative there (date and title), listed beside the row under
//                 "What changes for a user"
//   capability    optional: what the vendor does there, in a few words ("made the selection"), the known capability
//                 difference the report states with what the runs measured (./summary.mjs departureMeasured)
// An entry of any other kind, or one that names no judged row, cites nothing or names no sentence, is itself a failure
// (departureProblems; the judge lists it as blocking) and applies to nothing.
//
// A cua sample is covered only with the observed pair (judged in ./cell-verdict.mjs, judgeCell): the vendor's sample of
// the same run has a verdict and answered ok (vendorAnsweredOk: its check passed and its act threw nothing), cua's act
// threw the declared error, recorded under its engine name (answeredAs; the harness records `outcome.errorName`), with
// the declared sentence, and the row's own effect check and
// interference reading held on both sides. A declaration never supplies an answer nobody observed: a cua sample that
// answered as declared beside no vendor sample with a verdict has none either (unpaired), and one beside a vendor sample
// that did not answer ok is judged as it read. The effect readings a covered sample needs (the harness's to record,
// T10b′): `outcome.unchanged` true, the case's watched state read unchanged (a refusal took no effect); for an
// unconfirmed answer, that or `outcome.effect` true, the case's own check read its intended effect though the act
// threw (an unconfirmed answer may have acted, but never otherwise than asked).
import * as fs from 'node:fs';
import {answerOf, conservativeEffect, kindOfName} from './answers.mjs';
import {cellsOf} from './manifest.mjs';
import {isCaretRow, isPointerdownRow} from './plan.mjs';
import {isAcceptanceRow, isPressKeyRow} from './unicode-plan.mjs';

export const DEPARTURES_FILE = new URL('./expected/departures.json', import.meta.url);
export const DEPARTURE_ANSWERS = Object.freeze(['refused', 'unconfirmed']);
const MEASURED = ['speed', 'finding'];

// The file's entries, unchecked (departureProblems checks them). -> [Entry].
export function readDepartures(file = DEPARTURES_FILE) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(json?.departures)) throw new Error(`${file.pathname ?? file}: no departures list`);
  return json.departures;
}

const rowName = entry => `${entry?.section} ${entry?.id}`;
const compiles = source => { try { new RegExp(source); return true; } catch { return false; } };
// The longest run of literal characters in a pattern's source (escapes, classes and operators breaking it).
const literalRun = source => Math.max(0, ...source.replace(/\\./g, '\0').replace(/\[(?:\\.|[^\]])*\]/g, '\0').replace(/[.*+?^${}()|]/g, '\0').split('\0').map(p => p.length));
export const SENTENCE_LITERAL = 10;
const tooBroad = source => new RegExp(source).test('') || literalRun(source) < SENTENCE_LITERAL;

const judgedCells = () => new Map(cellsOf().map(c => [`${c.section} ${c.id}`, c]));

// What is wrong with one entry. `judged`: the judged cells by key (`<section> <id>`). -> [sentence].
function entryProblems(entry, judged) {
  const name = rowName(entry), out = [];
  if (entry?.vendor?.answer !== 'ok' || !DEPARTURE_ANSWERS.includes(entry?.cua?.answer)) {
    out.push(`${name} is not the one declarable kind (R3): only cua refused or answered unconfirmed where the vendor answered ok may be declared (vendor ${entry?.vendor?.answer ?? 'unnamed'}, cua ${entry?.cua?.answer ?? 'unnamed'})`);
  }
  const errorName = entry?.cua?.errorName;
  if (DEPARTURE_ANSWERS.includes(entry?.cua?.answer)) {
    if (typeof errorName !== 'string' || !errorName) out.push(`${name} names no error name for cua's answer (the engine's, which decides its kind)`);
    else if (kindOfName(errorName) !== entry.cua.answer) out.push(`${name}: ${errorName} is not one of cua's ${entry.cua.answer} answers (./answers.mjs)`);
  }
  if (isAcceptanceRow(entry?.id)) out.push(`${name} is an acceptance row: it must pass on cua whatever the vendor does (S L239), so no departure covers it`);
  if (entry?.section === 'method' && isCaretRow(entry?.id)) out.push(`${name} cannot be declared: a caret row (#258, #259) differing from the vendor's is cua acting otherwise than the vendor, which is fixed, never declared (R3; the M4/M5 pre-flight's §6)`);
  if (entry?.section === 'method' && isPointerdownRow(entry?.id)) out.push(`${name} cannot be declared: the pointerdown cell (ruling 1168, #534) differing from the vendor's is a web control's pointer handler cua's press misses, which is fixed, never declared (R3)`);
  if (entry?.section === 'unicode' && isPressKeyRow(entry?.id)) out.push(`${name}: no pressKey row may be declared (ruling 1119): it composes as the active input method composes, and a row that composes otherwise fails`);
  else if (MEASURED.includes(entry?.section) || !judged.has(name)) out.push(`${name} names no judged row of the matrix (a method, launch, concurrent-use, intervention or judged Unicode row of the full manifest)`);
  else if (judged.get(name).expect === 'refusal') out.push(`${name} is a refusal case: the vendor's ok there is its refusal, and cua refusing otherwise is cua acting differently (R3)`);
  if (typeof entry?.cua?.sentence !== 'string' || !entry.cua.sentence) out.push(`${name} names no sentence for cua's answer`);
  else if (!compiles(entry.cua.sentence)) out.push(`${name}: its sentence is not a regular expression's source`);
  else if (tooBroad(entry.cua.sentence)) out.push(`${name}: its sentence is too broad: it must match the case's own answer, with at least ${SENTENCE_LITERAL} literal characters in a row and never the empty string`);
  if (typeof entry?.decision !== 'string' || !entry.decision.trim()) out.push(`${name} cites no Decision Log entry`);
  if (entry?.capability !== undefined && (typeof entry.capability !== 'string' || !entry.capability.trim())) out.push(`${name}: its capability, when given, says what the vendor does there in a few words`);
  return out;
}

// Every entry's problems, and an entry declared twice. -> [sentence]; empty when every entry is of the one kind.
export function departureProblems(list, judged = judgedCells()) {
  const out = list.flatMap(entry => entryProblems(entry, judged));
  const names = list.map(rowName);
  for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) out.push(`${name} is declared twice`);
  return out;
}

// The entries the judge applies: those with no problem of their own (a row declared twice applies neither). -> [Entry].
export function usableDepartures(list, judged = judgedCells()) {
  const names = list.map(rowName);
  return list.filter((entry, i) => entryProblems(entry, judged).length === 0 && names.indexOf(names[i]) === names.lastIndexOf(names[i]));
}

// Ruling 1240: an accepted speed miss, the owner's decision on a timing that missed the 10% beat (the file's
// `acceptedMisses`, beside the departures: {section: 'speed', id, ticket, ruling, record?, history?, held?}). The op
// stays judged and shown with its numbers; a miss it covers reads `accepted-miss`, blocks nothing and is no owner's fork
// (./summary.mjs). An entry that names no speed row of the full manifest, cites no ticket (#n) or no ruling, carries a
// malformed record, history or hold (or 1278's bound, which 1308 replaced), or is given twice applies to nothing and is
// itself blocking (acceptedMissProblems). -> [Entry].
export function readAcceptedMisses(file = DEPARTURES_FILE) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (json.acceptedMisses !== undefined && !Array.isArray(json.acceptedMisses)) throw new Error(`${file.pathname ?? file}: acceptedMisses is not a list`);
  return json.acceptedMisses ?? [];
}
function acceptedMissOwn(entry, judged) {
  const name = rowName(entry), out = [];
  if (entry?.section !== 'speed' || !judged.has(name)) out.push(`${name} names no speed row of the matrix`);
  if (typeof entry?.ticket !== 'string' || !/^#\d+$/.test(entry.ticket)) out.push(`${name} cites no ticket (#n)`);
  if (typeof entry?.ruling !== 'string' || !/^\d+$/.test(entry.ruling)) out.push(`${name} cites no ruling`);
  if (entry?.bound !== undefined) out.push(`${name} carries a bound, which ruling 1308 replaced with its record: state the record instead`);
  if (entry?.record === undefined) out.push(`${name} names no record (ruling 1308)`);
  else if (!recordWellFormed(entry.record)) out.push(`${name}'s record names no ruling, run, evidence, at least ${RECORD_RUNS} runs with distinct run numbers, or each run's n of at least ${RECORD_SAMPLES} and its cua and vendor median and p95 above 0 with finite ratios (ruling 1308)`);
  if (entry?.held !== undefined && !(digits(entry.held?.ruling) && nonEmpty(entry.held?.why))) out.push(`${name}'s held names no ruling or why`);
  if (entry?.history === undefined) out.push(`${name} names no history (ruling 1308)`);
  else {
    if (!Array.isArray(entry.history) || !entry.history.length) out.push(`${name}'s history is not a list of sittings`);
    else entry.history.forEach((h, i) => { if (!historyWellFormed(h)) out.push(`${name}'s history item ${i + 1} names no run, evidence, n, form (full or re-measure), cua and vendor median and p95 above 0, or verdict`); });
  }
  return out;
}
const positive = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const digits = v => typeof v === 'string' && /^\d+$/.test(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
const measured = x => ['cua', 'vendor'].every(k => positive(x?.[k]?.median) && positive(x?.[k]?.p95));
const count = v => Number.isSafeInteger(v) && v > 0;
// Ruling 1308: an entry's `record`, the re-measurement its acceptance is held to: {ruling, run: the GitHub run id,
// evidence, runs: [{run, n: the samples a side, cua: {median, p95}, vendor: {median, p95}}]}, each run that run's
// speed-extra samples a lane (./acceptance-record.mjs builds it from the evidence, and a test holds each committed record
// to what it computes, n included). Ruling 1308 defines it as at least RECORD_RUNS runs of at least RECORD_SAMPLES
// samples a lane, and its per-run ratios and spread must be finite numbers.
export const RECORD_RUNS = 3, RECORD_SAMPLES = 10;
const recordWellFormed = r => Boolean(r) && digits(r.ruling) && digits(r.run) && nonEmpty(r.evidence) && Array.isArray(r.runs) && r.runs.length >= RECORD_RUNS
  && r.runs.every(x => count(x?.run) && count(x?.n) && x.n >= RECORD_SAMPLES && measured(x) && MEASURES.every(k => Number.isFinite(x.cua[k] / x.vendor[k])))
  && new Set(r.runs.map(x => x.run)).size === r.runs.length && Object.values(recordSpread(r)).every(Number.isFinite);
// Ruling 1308: an entry's `history`, every sitting that measured the row: {run: the GitHub run id, evidence, n a side,
// form: 'full' (the full runs') | 're-measure' (the speed-extra n = 30), cua and vendor {median, p95}, verdict: as
// the judge printed it then, precision?: 'exact' | 'as printed'}. Shown and validated, never judged.
const HISTORY_FORMS = ['full', 're-measure'], PRECISIONS = ['exact', 'as printed'];
const historyWellFormed = h => Boolean(h) && digits(h.run) && nonEmpty(h.evidence) && count(h.n) && HISTORY_FORMS.includes(h.form)
  && measured(h) && nonEmpty(h.verdict) && (h.precision === undefined || PRECISIONS.includes(h.precision));
const MEASURES = ['median', 'p95'];
export const MARGIN_TOLERANCE = 1e-9;
// Ruling 1308: the record's run-to-run spread on each measure, the largest of its runs' cua/vendor ratios less the
// smallest. -> {median, p95}.
export function recordSpread(record) {
  const ratios = k => record.runs.map(r => r.cua[k] / r.vendor[k]);
  return Object.fromEntries(MEASURES.map(k => [k, Math.max(...ratios(k)) - Math.min(...ratios(k))]));
}
// Ruling 1308 (replacing 1278's bound): an accepted miss (an entry that validated, so with its record) holds on a
// re-measurement only while cua is worse than the vendor by no more than the record's own run-to-run spread, on median
// and p95 each: cua_k/vendor_k - 1 <= spread_k, over the re-measurement's samples, within MARGIN_TOLERANCE (a ratio at
// the margin is within it, whatever the floating point of the spread). The ratio, not cua's own milliseconds, since a
// sitting's vendor is slower or faster with its runner. Worse on either, the acceptance is re-asked: the miss is the
// owner's again, with why. A miss not re-measured is not held to the record (its n = 3 says nothing against an n = 30).
// A ratio that cannot be formed (a median or p95 of 0, or a ratio that is not finite) is no evidence of worse: that
// measure is `unread`, and the acceptance still withheld. -> null when the acceptance holds, else {worse, unread, ratios:
// {median, p95}, margins: {median, p95} (1 + spread), evidence, ruling}: `worse` the measures past their margin, `unread`
// those it could not be evaluated on.
export function acceptanceReasked(entry, s) {
  const record = entry?.record;
  if (!record || !s?.remeasured || !s.cua || !s.vendor) return null;
  const ratio = k => (positive(s.cua[k]) && positive(s.vendor[k]) && Number.isFinite(s.cua[k] / s.vendor[k]) ? s.cua[k] / s.vendor[k] : null);
  const ratios = Object.fromEntries(MEASURES.map(k => [k, ratio(k)])), spread = recordSpread(record);
  const worse = MEASURES.filter(k => ratios[k] !== null && ratios[k] - 1 > spread[k] + MARGIN_TOLERANCE), unread = MEASURES.filter(k => ratios[k] === null);
  const margins = Object.fromEntries(MEASURES.map(k => [k, 1 + spread[k]]));
  return worse.length || unread.length ? {worse, unread, ratios, margins, evidence: record.evidence, ruling: record.ruling} : null;
}
// -> [sentence].
export function acceptedMissProblems(list, judged = judgedCells()) {
  const out = list.flatMap(entry => acceptedMissOwn(entry, judged)), names = list.map(rowName);
  for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) out.push(`${name} is accepted twice`);
  return out;
}
// Ruling 1285: the accepted misses withdrawn when their ticket closed (the file's `withdrawnAcceptances`: {section, id,
// ticket, accepted, ruling, why}). They apply to nothing in a judgment; rejudge-base reads them (../hosted-sittings/split.mjs).
export function readWithdrawnAcceptances(file = DEPARTURES_FILE) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (json.withdrawnAcceptances !== undefined && !Array.isArray(json.withdrawnAcceptances)) throw new Error(`${file.pathname ?? file}: withdrawnAcceptances is not a list`);
  return json.withdrawnAcceptances ?? [];
}
// The entries the judge applies. -> [Entry].
// Well-formed entries, given once. -> [Entry].
function wellFormedAcceptedMisses(list, judged) {
  const names = list.map(rowName);
  return list.filter((entry, i) => acceptedMissOwn(entry, judged).length === 0 && names.indexOf(names[i]) === names.lastIndexOf(names[i]));
}
// The entries the judge applies: well formed and not held. -> [Entry].
export function usableAcceptedMisses(list, judged = judgedCells()) {
  return wellFormedAcceptedMisses(list, judged).filter(entry => entry.held === undefined);
}
// Ruling 1309: an entry may be `held` ({ruling, why}): kept in the file and validated, applied to nothing. Its row is
// judged as if no entry named it, and the judge names the hold on the row's owner line. -> [Entry]: the well-formed held.
export function heldAcceptedMisses(list, judged = judgedCells()) {
  return wellFormedAcceptedMisses(list, judged).filter(entry => entry.held !== undefined);
}

// Whether the vendor's row answered ok: its own check passed and its act threw nothing (a row that passed by refusing,
// a refusal case's, did not answer ok).
export const vendorAnsweredOk = row => row.ok === true && row.expect !== 'refusal' && answerOf(row).kind === 'ok';

// Whether cua's row answered as the entry declares (its recorded error name the entry's, of the entry's kind, and its
// sentence matching), and whether its own effect check read what that answer allows. -> {answered, effect}.
export function answeredAs(entry, row) {
  const said = answerOf(row);
  const answered = said.kind === entry.cua.answer && said.name === entry.cua.errorName && typeof said.sentence === 'string' && new RegExp(entry.cua.sentence).test(said.sentence);
  return {answered, effect: conservativeEffect(entry.cua.answer, row)};
}
