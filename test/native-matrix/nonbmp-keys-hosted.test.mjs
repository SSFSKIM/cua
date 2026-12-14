// The nonbmp-keys gate's judge (scripts/native-matrix/nonbmp-keys-hosted.mjs, #420): what each row and lane needs of the
// run's readings, on rows shaped as the live run records them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHROMIUM_LANES, EMOJI_REPS, KEYED_ROUTE, LANES, REPS, SECRET, SECRET_REPS, TEXTS, median, planRows, rowProblems, shapeOf, verdict}
  from '../../scripts/native-matrix/nonbmp-keys-hosted.mjs';

const read = {confirmed: true};
const ok = {ok: true, meta: {inputRoute: KEYED_ROUTE, entered: 6, typeReadback: read}};
const rowOf = (planned, over = {}) => ({...planned, shape: 'exact', front: 'person', pageFocus: false,
  answer: planned.secret ? {ok: true, meta: {inputRoute: KEYED_ROUTE, typeReadback: {...read, secure: true, confirmation: 'length'}}} : ok,
  ...(planned.secret ? {pasteboardWrites: 0} : {}), ...over});
const passing = () => {
  const rows = LANES.flatMap(lane => planRows(lane).map(p => rowOf(p)));
  return {reps: REPS, rows, lanes: Object.fromEntries(LANES.map(lane => [lane, {pasteboardWrites: 0}]))};
};

test('a value is exact, missing only its scalars above U+FFFF, or other', () => {
  assert.equal(shapeOf(TEXTS.emoji, TEXTS.emoji), 'exact');
  assert.equal(shapeOf('abcd', TEXTS.emoji), 'missing');
  assert.equal(shapeOf('aéb   !', TEXTS.bmp), 'other', 'main\'s loss of BMP runs in background Chromium');
  assert.equal(shapeOf(null, TEXTS.emoji), 'unread');
});

test('each lane\'s plan: every field and text twice, the emoji text to 20 on plain and password, and the secrets, in Chromium', () => {
  const texts = Object.keys(TEXTS).length;
  for (const lane of CHROMIUM_LANES) {
    const rows = planRows(lane);
    assert.equal(rows.length, REPS * 5 * texts + (EMOJI_REPS - REPS) * 2 + SECRET_REPS, lane);
    for (const field of ['input', 'password']) assert.equal(rows.filter(r => r.field === field && r.text === 'emoji').length, EMOJI_REPS, `${lane}/${field}`);
    assert.equal(rows.filter(r => r.secret && r.field === 'password').length, SECRET_REPS);
  }
  assert.equal(planRows('safari').length, REPS * 5 * texts);
  assert.equal(planRows('textedit').length, REPS * texts);
  assert.ok(planRows('textedit').every(r => r.field === 'document'));
  assert.ok(SECRET.length > [...SECRET].length, 'the secret holds a character above U+FFFF');
});

test('a Chromium row passes exact, confirmed and keyed; anything else is named', () => {
  const planned = {lane: 'chrome', field: 'input', text: 'emoji', rep: 0};
  assert.deepEqual(rowProblems(rowOf(planned)), []);
  assert.deepEqual(rowProblems(rowOf(planned, {shape: 'missing', answer: {ok: false, errorName: 'typeUnconfirmed', meta: {inputRoute: KEYED_ROUTE}}})),
    ['not exact: missing', 'answered typeUnconfirmed']);
  assert.deepEqual(rowProblems(rowOf(planned, {answer: {ok: true, meta: {inputRoute: 'paste', typeReadback: read}}})), ['route "paste"'], 'the paste route is gone');
  assert.deepEqual(rowProblems(rowOf(planned, {shape: 'other'})), ['wrong success: other', 'not exact: other']);
  assert.deepEqual(rowProblems(rowOf(planned, {answer: {ok: true, meta: {inputRoute: KEYED_ROUTE, typeReadback: {confirmed: false}}}})),
    ['success not confirmed by the read-back'], 'a success with no field read back (#587) is no confirmation');
  // A page with focus takes even main's runs: such a row proves nothing about the background.
  assert.deepEqual(rowProblems(rowOf(planned, {pageFocus: true})), ['the page had focus while it took input']);
  assert.deepEqual(rowProblems(rowOf(planned, {pageFocus: undefined})), ['the page reported no focus state']);
  assert.deepEqual(rowProblems(rowOf(planned, {front: 'other'})), ['the person\'s app was not in front after the call (other)']);
});

test('a secret row passes keyed with no pasteboard write and no count; a control row needs only its exact text', () => {
  const secret = {lane: 'electron-maws', field: 'password', text: 'secret', rep: 0, secret: true};
  assert.deepEqual(rowProblems(rowOf(secret)), []);
  assert.deepEqual(rowProblems(rowOf(secret, {pasteboardWrites: 2})), ['pasteboard writes 2']);
  assert.deepEqual(rowProblems(rowOf(secret, {pasteboardWrites: null})), ['pasteboard writes unread']);
  assert.deepEqual(rowProblems(rowOf(secret, {answer: {ok: true, meta: {inputRoute: KEYED_ROUTE, entered: 11, typeReadback: read}}})), ['a concealed answer carried a count']);
  const control = {lane: 'safari', field: 'model', text: 'more', rep: 1};
  assert.deepEqual(rowProblems(rowOf(control, {answer: {ok: false, errorName: 'typeUnconfirmed'}})), []);
  assert.deepEqual(rowProblems(rowOf(control, {shape: 'missing', answer: {ok: false}})), ['not exact: missing']);
  assert.deepEqual(rowProblems(rowOf(control, {problem: 'TextEdit did not come back to the front'})), ['harness: TextEdit did not come back to the front']);
});

test('the verdict: every row clean, every lane whole, the emoji text 20 of 20 per Chromium lane on plain and password, no pasteboard write', () => {
  assert.deepEqual(verdict(passing()), {pass: true, failures: []});

  const missingOne = passing();
  const at = missingOne.rows.findIndex(r => r.lane === 'electron' && r.field === 'password' && r.text === 'emoji');
  missingOne.rows[at] = {...missingOne.rows[at], shape: 'missing', answer: {ok: false, errorName: 'typeUnconfirmed', meta: {inputRoute: KEYED_ROUTE}}};
  const judged = verdict(missingOne);
  assert.equal(judged.pass, false);
  assert.ok(judged.failures.includes(`electron/password: emoji text ${EMOJI_REPS - 1} of ${EMOJI_REPS} exact and confirmed (${EMOJI_REPS} required)`), judged.failures.join('\n'));

  const short = passing();
  short.rows = short.rows.filter(r => !(r.lane === 'textedit' && r.rep === 1));
  assert.ok(verdict(short).failures.some(f => /^textedit: \d+ of \d+ rows ran$/.test(f)));

  const pasted = passing();
  pasted.lanes.chrome.pasteboardWrites = 2;
  assert.ok(verdict(pasted).failures.includes('chrome: the pasteboard was written 2 times'));

  const absent = passing();
  delete absent.lanes.safari;
  assert.ok(verdict(absent).failures.includes('safari: the lane did not run'));

  // A shortened run never qualifies: with no reps the plan would hold only the emoji and secret rows.
  const shortened = {...passing(), reps: 0};
  shortened.rows = LANES.flatMap(lane => planRows(lane, {reps: 0}).map(p => rowOf(p)));
  assert.ok(verdict(shortened).failures.includes(`reps 0: a qualification runs ${REPS} to ${EMOJI_REPS}`));
});

test('the median takes the lower middle of the finite numbers', () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2);
  assert.equal(median([null, undefined]), null);
});
