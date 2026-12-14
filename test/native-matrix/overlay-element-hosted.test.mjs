// The overlay-element gate's judge (scripts/native-matrix/overlay-element-hosted.mjs, #470): each cell's counted N and
// what every counted row needs of the run's readings, on rows shaped as the live run records them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FRONT_NOTE, cells, chromeFront, controlCells, judgeCells, measured, routeKey, rowFailures} from '../../scripts/native-matrix/overlay-element-hosted.mjs';

const still = {windows: {firstAbove: null, aboveAtEnd: false, appFirstAbove: null, appAboveAtEnd: false}, front: {transient: false, endChanged: false}, key: {changed: false}};
const raised = {windows: {firstAbove: 30, aboveAtEnd: true, appFirstAbove: 30, appAboveAtEnd: true}, front: {transient: false, endChanged: false}, key: {changed: false}};
const fronted = {...raised, front: {before: 'com.apple.TextEdit', transient: true, endChanged: true, off: [[90, 'com.google.Chrome']], end: 'com.google.Chrome'}};
const note = 'Google Chrome\'s menu or panel is open, but opening it brought Google Chrome to the front over the person\'s window, and cua does not take the front back from an app. Tell the person if that is in their way.';
const overlayRow = (kind, how, over = {}) => ({cell: `${kind}/shared-behind/${how}`, kind, how, mode: 'shared-behind', rep: 1, effect: 'taken', ...still,
  answer: {ok: true, route: 1, posted: true, overlayClick: {kind: kind === 'omnibox' ? 'omniboxPopup' : 'permissionBubble', by: how === 'element' ? 'element' : 'axHit',
    route: 'action', confirmed: true}}, ...over});

test('the cells: the ticket\'s four rows counted to 10, every other to 6, each with its bar', () => {
  const all = cells();
  const need = Object.fromEntries(all.map(c => [c.name, c.need]));
  for (const name of ['omnibox/shared-behind/element', 'omnibox/dedicated-behind/element', 'permission/shared-behind/element', 'permission/dedicated-behind/element']) {
    assert.equal(need[name], 10, name);
  }
  assert.ok(all.every(c => c.need >= 6));
  const bar = Object.fromEntries(all.map(c => [c.name, c.bar]));
  for (const kind of ['siteinfo', 'tabsearch']) {
    for (const how of ['element', 'click']) {
      assert.equal(bar[`${kind}/shared-behind/${how}`], 'refused');
      assert.equal(bar[`${kind}/dedicated-behind/${how}`], 'frontStated', 'the coordinate click reports as the element click');
    }
  }
  assert.equal(bar['ordinary/shared-behind/element'], 'unchanged');
  assert.equal(bar['ordinary/dedicated-behind/element'], 'unchanged');
});

test('an overlay row passes taken by the overlay route, confirmed, nothing raised and the front unchanged', () => {
  assert.deepEqual(rowFailures(overlayRow('omnibox', 'element'), 'overlayTaken'), []);
  assert.deepEqual(rowFailures(overlayRow('permission', 'click'), 'overlayTaken'), []);
  // Main's answers on the spike's run: route 4 with a transient front change; route 3 with the window raised; ok with nothing.
  const route4 = overlayRow('omnibox', 'element', {answer: {ok: true, route: 4}, front: {transient: true, endChanged: false}});
  assert.deepEqual(rowFailures(route4, 'overlayTaken'), ['overlayClick null', 'overlayClick.by undefined', 'front changed']);
  const route3 = overlayRow('omnibox', 'element', {answer: {ok: true, route: 3}, ...raised});
  assert.ok(rowFailures(route3, 'overlayTaken').includes('raised'));
  const nothing = overlayRow('permission', 'element', {effect: 'nothing', answer: {ok: true, route: 3}});
  assert.ok(rowFailures(nothing, 'overlayTaken').includes('effect nothing'), 'a false success fails');
  const unconfirmed = overlayRow('permission', 'element', {answer: {ok: false, errorName: 'clickUnconfirmed', overlayClick: {kind: 'permissionBubble', by: 'element', route: 'action', confirmed: false}}});
  assert.ok(rowFailures(unconfirmed, 'overlayTaken').includes('answered clickUnconfirmed'));
});

test('a shared toolbar row passes refused with nothing sent or raised', () => {
  const refused = {...still, effect: 'nothing', answer: {ok: false, errorName: 'backgroundClickRefused', posted: false, popUpClick: {role: 'AXPopUpButton', refused: 'browserView'}}};
  assert.deepEqual(rowFailures(refused, 'refused'), []);
  const mains = {...fronted, effect: 'taken', answer: {ok: true, route: 3, posted: true}};
  assert.deepEqual(rowFailures(mains, 'refused'), ['answered ok r3', 'popUpClick null', 'posted', 'effect taken', 'raised', 'front changed']);
});

test('a dedicated toolbar row passes delivered with Chrome\'s coming to the front stated, and only then', () => {
  const stated = {...fronted, effect: 'taken', answer: {ok: true, route: 3, note, popUpClick: {role: 'AXPopUpButton', kept: 'browserView', activated: true}}};
  assert.ok(FRONT_NOTE.test(note));
  assert.deepEqual(rowFailures(stated, 'frontStated'), []);
  const silent = {...stated, answer: {ok: true, route: 3, popUpClick: {role: 'AXPopUpButton', kept: 'browserView'}}};
  assert.equal(rowFailures(silent, 'frontStated').length, 1, 'main\'s silent ok');
  assert.match(rowFailures(silent, 'frontStated')[0], /^Chrome came to the front, not stated/);
  assert.deepEqual(rowFailures({...stated, ...still}, 'frontStated'), ['stated, Chrome not seen in front']);
  // Another app in front, or a read that failed, is no evidence that Chrome came forward.
  const finder = {...stated, front: {before: 'com.apple.TextEdit', transient: true, endChanged: true, off: [[90, 'com.apple.finder']], end: 'com.apple.finder'}};
  assert.equal(chromeFront(finder), false);
  assert.deepEqual(rowFailures(finder, 'frontStated'), ['stated, Chrome not seen in front']);
  // Nothing opened (run 49255340996's coordinate click on site information): only clickUnconfirmed with the front change
  // in its sentence passes; the ok whose note says the bubble is open does not.
  const unconfirmed = {...fronted, effect: 'nothing', answer: {ok: false, errorName: 'clickUnconfirmed', route: 3,
    message: 'The click could not be confirmed: it reached Google Chrome\'s button, and no menu or panel was seen to open at it. The click brought Google Chrome to the front over the person\'s window, and cua does not take the front back from an app.',
    popUpClick: {role: 'AXPopUpButton', kept: 'browserView', activated: true}}};
  assert.deepEqual(rowFailures(unconfirmed, 'frontStated'), []);
  assert.deepEqual(rowFailures({...stated, effect: 'nothing'}, 'frontStated'), ['answered ok r3, effect nothing']);
  assert.deepEqual(rowFailures({...unconfirmed, effect: 'taken'}, 'frontStated').slice(0, 1), ['answered clickUnconfirmed r3, the bubble open']);
  // A bubble the watcher saw open and gone by the end is neither pairing.
  assert.deepEqual(rowFailures({...unconfirmed, effect: 'openedClosed'}, 'frontStated'), ['effect openedClosed']);
});

test('main\'s control runs only the dedicated toolbar clicks, reported under no bar', () => {
  assert.deepEqual(controlCells().map(c => [c.name, c.bar, c.need]),
    [['siteinfo/dedicated-behind/click', 'timing', 6], ['tabsearch/dedicated-behind/click', 'timing', 6]]);
});

test('an ordinary row passes taken by main\'s route, with neither overlay nor pop-up record', () => {
  const row = {...still, effect: 'taken', answer: {ok: true, route: 3, elementClick: {plan: 'action', reason: 'advertised'}}};
  const main = new Set([routeKey(row)]);
  assert.deepEqual(rowFailures(row, 'unchanged', main), []);
  const other = {...row, answer: {...row.answer, route: 4}};
  assert.match(rowFailures(other, 'unchanged', main)[0], /^route ok r4 action:advertised not main's/);
  assert.deepEqual(rowFailures({...row, answer: {...row.answer, overlayClick: {by: 'element'}}}, 'unchanged', main).length, 1);
});

test('a cell needs its counted N; void rows do not count, a failing counted row fails it', () => {
  const cell = {name: 'omnibox/shared-behind/element', bar: 'overlayTaken', need: 10, mode: 'shared-behind'};
  const rows = Array.from({length: 10}, (_, i) => overlayRow('omnibox', 'element', {rep: i + 1}));
  assert.equal(judgeCells(rows, [cell])[0].pass, true);
  const voided = [...rows.slice(0, 9), {cell: cell.name, rep: 10, problem: 'no overlay at the re-observation'}];
  assert.equal(measured(voided[9]), false);
  const short = judgeCells(voided, [cell])[0];
  assert.equal(short.pass, false);
  assert.equal(short.counted, 9);
  assert.equal(short.void, 1);
  const failing = judgeCells([...rows.slice(0, 9), overlayRow('omnibox', 'element', {rep: 10, ...raised})], [cell])[0];
  assert.equal(failing.pass, false);
  assert.match(failing.failing, /#10: .*raised/);
});
