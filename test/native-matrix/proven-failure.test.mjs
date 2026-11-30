// Ruling 1355's precedence where the judge reads a cell (scripts/native-matrix/cell-verdict.mjs judgeCell, through
// ./summary.mjs runVerdict): a cua sample that proved a failure (scripts/native-matrix/cell-result.mjs provenFailure) is
// judged though a cause would leave it without a verdict, and the failure it reads is kept; nothing else of it is.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invalidateJudged, provenFailure, verdictOf} from '../../scripts/native-matrix/cell-result.mjs';
import {judgeCell} from '../../scripts/native-matrix/cell-verdict.mjs';

const UNC = 'com.apple.UserNotificationCenter', TEXTEDIT = 'com.apple.TextEdit';
const LATE = [{key: 'return', afterMs: 40}];
const sample = (engine, extra = {}) => ({section: 'method', id: 'textedit/frontmost/typeText.plain', engine, sample: 1, run: 1, ok: true, outcome: {}, ...extra});
// Readings that show an alert in front before the act: NO VERDICT `alert` on a row alone (ruling 1141).
const alertReadings = {apps: [TEXTEDIT], activate: {app: TEXTEDIT, front: true, key: true}, before: {front: UNC, key: TEXTEDIT}, after: {front: TEXTEDIT, key: TEXTEDIT}};
const verdictOn = (mode, vendor, cua) => judgeCell(mode, vendor, cua).verdict;

test('a cua sample that proved a failure is judged though a cause would drop it, on its own and against the vendor', () => {
  const proven = {
    'a late key on a held row': sample('cua', {ok: false, lateKeys: LATE, alertHeld: {keys: ['return'], front: UNC}, invalid: 'held'}),
    'a late key with an alert in its readings': sample('cua', {ok: false, lateKeys: LATE, hosted: true, frontKey: alertReadings}),
    'a judged failure the watcher\'s end left invalid': sample('cua', {ok: false, invalid: 'the activation watcher\'s coverage was not proven', failedBeforeInvalid: true}),
  };
  for (const [name, c] of Object.entries(proven)) {
    assert.equal(verdictOn('own', [], [c]), 'worse', `own: ${name}`);
    assert.equal(verdictOn('reference', [sample('vendor')], [c]), 'worse', `against the vendor's pass: ${name}`);
  }
  // A proven failure the vendor shares stands as cua's failure (r5 item 4): the comparison (equal) is kept beside it as a
  // diagnostic, never the cause back; a late key is worse whatever the vendor read.
  const sameEffect = {outcome: {selected: 0}};
  const shared = judgeCell('reference', [sample('vendor', {ok: false, ...sameEffect})], [{...proven['a judged failure the watcher\'s end left invalid'], ...sameEffect}]);
  assert.deepEqual([shared.verdict, shared.account.cua.noVerdict, shared.proven], ['worse', {}, [{run: 1, sample: 1, cause: 'invalid', compared: 'equal'}]]);
  assert.equal(verdictOn('reference', [sample('vendor', {ok: false})], [proven['a late key on a held row']]), 'worse');
  // A late key with no cause, or with a declaration, is read first too (r5 item 5): worse beside the vendor's same failure.
  for (const extra of [{}, {declared: {kind: 'vendor-defect', cause: 'declared'}}])
    assert.equal(verdictOn('reference', [sample('vendor', {ok: false, ...sameEffect})], [sample('cua', {ok: false, lateKeys: LATE, ...sameEffect, ...extra})]), 'worse', JSON.stringify(extra));
  // The controls: a validity miss, a skipped act and a failure under an alert (ruling 1141) keep their cause; so does a
  // vendor sample's failure.
  const underAlert = judgeCell('own', [], [sample('cua', {ok: false, hosted: true, frontKey: alertReadings})]);
  assert.deepEqual([underAlert.verdict, underAlert.account.cua.noVerdict], ['no-verdict', {alert: 1}]);
  const miss = judgeCell('own', [], [sample('cua', {ok: false, invalid: 'the probe posted outside the interval'})]);
  assert.deepEqual([miss.verdict, miss.account.cua.noVerdict], ['no-verdict', {invalid: 1}]);
  const skipped = judgeCell('own', [], [sample('cua', {ok: false, frontKey: {...alertReadings, activate: {app: TEXTEDIT, front: false, key: true}, after: null}})]);
  assert.deepEqual([skipped.verdict, skipped.account.cua.noVerdict], ['no-verdict', {activation: 1}]);
  const vendorAlert = judgeCell('reference', [sample('vendor', {ok: false, hosted: true, frontKey: alertReadings})], [sample('cua')]);
  assert.deepEqual([vendorAlert.verdict, vendorAlert.account.vendor.noVerdict], ['no-verdict', {alert: 1}]);
});

// Ruling 1355's table: every cause that could leave a sample without a verdict, crossed with a proven failure, reads FAIL
// in the run's verdict (complete or not) and the judge's (on its own, and against the vendor's pass or the same failure).
// A late key crosses every cause; a judged failure crosses those that come after its judgment (the watcher's end, R3's
// witness) and the run stopping part-way. The controls: a validity miss, and a judged failure the sample's own
// conditions leave without a verdict (rulings 1141, 1169: what failed may be the condition's), stay dropped and NO
// VERDICT.
const SKIPPED = {...alertReadings, activate: {app: TEXTEDIT, front: false, key: true}, after: null};
const CAUSES = {
  'left to the owner\'s sitting': {ownerSitting: 'clamped', invalid: 'clamped'},
  'the run\'s frames split': {frameSplit: 'clamped'},
  'the venue\'s input source': {venueInput: 'not enabled', invalid: 'not enabled'},
  'the owner\'s input source': {ownerInput: 'not the row\'s', invalid: 'not the row\'s'},
  'a key the capture alert held': {alertHeld: {keys: ['typeText'], front: UNC}, invalid: 'held'},
  'the alert guard\'s refusal (alert)': {alertGuard: {cause: 'alert', detail: 'over the window'}, invalid: 'guarded'},
  'the alert guard\'s refusal (unread)': {alertGuard: {cause: 'unread', detail: 'no bounds'}, invalid: 'guarded'},
  'a panel\'s close': {panelClose: {cause: 'invalid', detail: 'still up'}, invalid: 'still up'},
  'the readings show the alert': {hosted: true, frontKey: alertReadings},
  'the readings missing on a hosted run': {hosted: true},
  'a skipped act': {frontKey: SKIPPED},
  'a validity miss': {invalid: 'the probe posted outside the interval'},
  'the vendor\'s run stopped before it': {unrun: {reason: 'stopped', after: 'x'}, invalid: 'not run: the run stopped: stopped'},
  'the watcher\'s end': {after: 'the activation watcher\'s coverage was not proven'},
  'R3\'s witness': {after: 'R3\'s witness: a gap'},
};
// A cua sample with `cause` and a failure: `late` (a late key) or `judged` (not ok, its own judgment, nothing more).
function crossed(cause, failure) {
  const {after, ...marks} = CAUSES[cause];
  const row = sample('cua', {ok: false, outcome: {selected: 0}, ...marks, ...(failure === 'late' ? {lateKeys: LATE} : {})});
  if (after) invalidateJudged(row, after);
  return row;
}
const readings = row => ({
  run: [verdictOf({complete: true, rows: [row]}), verdictOf({complete: false, rows: [row]})],
  judge: [verdictOn('own', [], [row]), verdictOn('reference', [sample('vendor')], [row]), verdictOn('reference', [sample('vendor', {ok: false, outcome: {selected: 0}})], [row])],
});

test('ruling 1355\'s table: every cause crossed with a proven failure reads FAIL in the run\'s verdict and the judge\'s; the controls stay dropped', () => {
  const FAIL = JSON.stringify({run: ['fail', 'fail'], judge: ['worse', 'worse', 'worse']});
  const after = new Set(['the watcher\'s end', 'R3\'s witness']);
  const missed = [];
  for (const cause of Object.keys(CAUSES)) {
    const late = crossed(cause, 'late');
    if (!provenFailure(late) || JSON.stringify(readings(late)) !== FAIL) missed.push(`late key, ${cause}: ${JSON.stringify(readings(late))}`);
    const judged = crossed(cause, 'judged');
    if (after.has(cause)) {
      // Against the vendor's same failure too: the proven failure stands (r5 item 4), the comparison a diagnostic.
      const want = JSON.stringify({run: ['fail', 'fail'], judge: ['worse', 'worse', 'worse']});
      if (!provenFailure(judged) || JSON.stringify(readings(judged)) !== want) missed.push(`judged failure, ${cause}: ${JSON.stringify(readings(judged))}`);
      continue;
    }
    // The controls: nothing proven. The judge has no verdict, never worse; the run's verdict drops an invalid row and
    // has none while the run is incomplete (a complete run's verdict reads no cause: an uninvalid row not ok fails it).
    const want = JSON.stringify({run: [judged.invalid === undefined ? 'fail' : 'no-verdict', 'no-verdict'], judge: ['no-verdict', 'no-verdict', 'no-verdict']});
    if (provenFailure(judged) || JSON.stringify(readings(judged)) !== want) missed.push(`control, ${cause}: ${JSON.stringify(readings(judged))}`);
  }
  // The run stopping part-way, crossed with a judged failure with no cause: FAIL, the incomplete run's included (the
  // vendor's same failure equal, as ever).
  const plain = readings(sample('cua', {ok: false, outcome: {selected: 0}}));
  if (JSON.stringify(plain) !== JSON.stringify({run: ['fail', 'fail'], judge: ['worse', 'worse', 'equal']})) missed.push(`judged failure, the run stopped part-way: ${JSON.stringify(plain)}`);
  assert.deepEqual(missed, []);
});
