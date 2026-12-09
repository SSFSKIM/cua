// The guard-layer gate's verdict (scripts/native-matrix/guard-layer-hosted.mjs `judge`, #654): each row judged on one
// delivery, an honest answer, the person's app kept in front and, per window, the order kept or the raise caught.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {judge} from '../../scripts/native-matrix/guard-layer-hosted.mjs';

const row = ({ok = true, errorName = null, route = 3, viewDown = 1, inside = 1, front = true, stable = true, aboveAtEnd = false, rose = false} = {}) => ({
  answer: ok ? {ok, inputRoute: route} : {ok, errorName},
  saw: {viewDown, procDownInside: inside, rose},
  windows: {personFrontThroughout: front, fronts: front ? [1] : [1, 2], orderStable: stable, aboveAtEnd},
});

test('a higher-layer window passes on one delivery, ok by route 3, the front and the order kept', () => {
  for (const mode of ['floating', 'utility', 'ontop', 'plain']) assert.equal(judge(mode, row()).result, 'PASS', mode);
  assert.equal(judge('floating', row({stable: false})).result, 'FAIL');
  assert.equal(judge('plain', row({stable: false})).result, 'PASS', 'an ordinary window\'s repaired reorder');
  assert.equal(judge('plain', row({stable: false, aboveAtEnd: true})).result, 'FAIL');
  assert.equal(judge('floating', row({front: false})).result, 'FAIL');
  assert.equal(judge('floating', row({ok: false, errorName: 'activationFailed', viewDown: 0, inside: 0})).result, 'FAIL', 'the old false failure');
});

test('clickUnconfirmed, route 3\'s answer for an AppKit view, is honest for one delivery; the cell still needs that one', () => {
  const unconfirmed = extra => ({...row(extra), answer: {ok: false, errorName: 'clickUnconfirmed', inputRoute: 3}});
  assert.equal(judge('floating', unconfirmed()).result, 'PASS');
  assert.match(judge('floating', unconfirmed({viewDown: 0, inside: 0})).why, /got 0 downs/);
});

test('an answer that does not match what the control got fails, whichever way', () => {
  assert.match(judge('plain', row({viewDown: 0})).why, /answered ok/);
  assert.match(judge('rise', row({ok: false, errorName: 'activationFailed', viewDown: 1})).why, /answered activationFailed/);
  assert.match(judge('plain', row({viewDown: 2, inside: 2})).why, /answered ok|more than once/);
});

test('a window moved up a layer must be caught as activationFailed with nothing delivered inside it', () => {
  const caught = extra => row({ok: false, errorName: 'activationFailed', viewDown: 0, inside: 0, stable: false, aboveAtEnd: true, rose: true, ...extra});
  assert.equal(judge('rise', caught()).result, 'PASS');
  assert.match(judge('rise', row({rose: true, inside: 0})).why, /not caught/);
  assert.match(judge('rise', caught({rose: false})).why, /never moved up a layer/);
  assert.match(judge('rise', caught({inside: 1})).why, /1 mouse downs inside/);
});

test('a window moved up a layer is also right when the click was delivered unconfirmed, the person\'s app in front and the window not left above', () => {
  // Run 48356610344, rise #2: front=person orderStable=false aboveAtEnd=false, one down in the window
  const delivered = extra => ({...row({stable: false, aboveAtEnd: false, rose: true, ...extra}), answer: {ok: false, errorName: 'clickUnconfirmed', inputRoute: 3}});
  assert.equal(judge('rise', delivered()).result, 'PASS');
  assert.match(judge('rise', delivered({aboveAtEnd: true})).why, /left above/);
  assert.match(judge('rise', delivered({front: false})).why, /lost the front/);
  assert.match(judge('rise', delivered({rose: false})).why, /never moved up a layer/);
  assert.match(judge('rise', delivered({viewDown: 2, inside: 2})).why, /more than once/);
  assert.match(judge('rise', row({rose: true, aboveAtEnd: false})).why, /not caught/, 'an ok answer is no refusal and no unconfirmed');
  assert.match(judge('rise', {...delivered(), answer: {ok: false, errorName: 'targetGone'}}).why, /not caught|answered targetGone/);
});

test('a raise once is repaired; a raise held past the repairs is recorded, not judged on its order', () => {
  assert.equal(judge('raise-once', row({stable: false})).result, 'PASS');
  assert.equal(judge('raise-once', row({stable: false, aboveAtEnd: true})).result, 'FAIL');
  assert.equal(judge('raise-hold', row({stable: false, aboveAtEnd: true})).result, 'RECORDED');
});
