// Ruling 1355's precedence where the judge reads a cell (scripts/native-matrix/cell-verdict.mjs judgeCell, through
// ./summary.mjs runVerdict): a cua sample that proved a failure (scripts/native-matrix/cell-result.mjs provenFailure) is
// judged though a cause would leave it without a verdict, and the failure it reads is kept; nothing else of it is.
import {test} from 'node:test';
import assert from 'node:assert/strict';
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
  // A failure the vendor shares is not cua's to prove: the promotion keeps only a worse, so the sample keeps its cause;
  // a late key is worse whatever the vendor read.
  const sameEffect = {outcome: {selected: 0}};
  const shared = judgeCell('reference', [sample('vendor', {ok: false, ...sameEffect})], [{...proven['a judged failure the watcher\'s end left invalid'], ...sameEffect}]);
  assert.deepEqual([shared.verdict, shared.account.cua.noVerdict], ['no-verdict', {invalid: 1}]);
  assert.equal(verdictOn('reference', [sample('vendor', {ok: false})], [proven['a late key on a held row']]), 'worse');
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
