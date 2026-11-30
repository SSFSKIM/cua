// The key guard at its own boundary (scripts/native-matrix/steps.mjs sendKeys): every check of one key cell reads the
// same reading. A caller's front reading without front and key is read again, and the front check then judges that
// newer reading, never the caller's older one: the whole-branch review's scalpel-2#2, where the alert came to hold both
// front and key after the caller's reading showed TextEdit in front.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AlertGuarded, KeyGuardStop, sendKeys} from '../../scripts/native-matrix/steps.mjs';

const TEXTEDIT = {pid: 300, bundleId: 'com.apple.TextEdit'};
const ALERT = {pid: 77, bundleId: 'com.apple.UserNotificationCenter'};
const reading = front => ({reading: {frontmost: front, topWindow: null}});

function cell(fresh) {
  const sent = [], reads = [];
  const ctx = {run: '/run', watcher: null, rows: [], windows: [], records: {textedit: {pid: TEXTEDIT.pid, window: {number: 10}}},
    meta: {keySkipped: []},
    ops: {matrix: args => { reads.push(args); return fresh; }},
    lane: {js: async code => { sent.push(code); return {at: [1, 2]}; }}};
  return {ctx, sent, reads};
}

test('a key cell whose caller read TextEdit in front without front and key is judged by the newer reading: the alert holding front and key there sends nothing', async () => {
  const {ctx, sent, reads} = cell({...reading(ALERT), frontKey: {front: ALERT.bundleId, key: ALERT.bundleId}});
  await assert.rejects(sendKeys(ctx, 'cell', ['a'], {scene: 'textedit', front: reading(TEXTEDIT)}), KeyGuardStop);
  assert.equal(reads.length, 1, 'read again for front and key');
  assert.deepEqual(sent, [], 'the keys unsent');
  assert.deepEqual(ctx.meta.keySkipped, [{keys: ['a'], scene: 'textedit', front: {bundleId: ALERT.bundleId, owned: false}}]);
});

test('a key cell read again with TextEdit still front and key is sent', async () => {
  const {ctx, sent} = cell({...reading(TEXTEDIT), frontKey: {front: TEXTEDIT.bundleId, key: TEXTEDIT.bundleId}});
  await sendKeys(ctx, 'cell', ['a'], {scene: 'textedit', front: reading(TEXTEDIT)});
  assert.deepEqual(sent, ['cell']);
});

// Ruling 1141 (the review's scalpel-2#3): a system permission prompt holding the key, TextEdit in front, takes the keys
// as the capture alert would: refused (AlertGuarded), nothing sent.
test('a key cell with the Accessibility prompt holding the key and TextEdit in front is refused, the keys unsent', async () => {
  const PROMPT = 'com.apple.accessibility.universalAccessAuthWarn';
  const {ctx, sent} = cell({...reading(TEXTEDIT), frontKey: {front: TEXTEDIT.bundleId, key: PROMPT}});
  await assert.rejects(sendKeys(ctx, 'cell', ['a'], {scene: 'textedit', front: reading(TEXTEDIT)}), AlertGuarded);
  assert.deepEqual(sent, []);
  assert.deepEqual(ctx.meta.alertGuards.map(g => [g.cause, g.detail]), [['alert', `${PROMPT} holds the key`]]);
});
