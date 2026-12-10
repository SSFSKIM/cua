// The windowless gate's judge (scripts/native-matrix/windowless-hosted.mjs, #659): what each row needs of the run's
// readings, on readings shaped as the live run records them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceNumbering, render, screenshotUnavailable} from '../../src/services/engine/render.mjs';
import {REFUSAL, REFUSED, cellsVerdict, frontKept, refusalProblems, summary, windowlessProblems} from '../../scripts/native-matrix/windowless-hosted.mjs';

const menuBar = [{token: 'mb', depth: 0, role: 'AXMenuBar', children: 2}, {token: 'm1', depth: 1, role: 'AXMenuBarItem', title: 'Finder'},
  {token: 'm2', depth: 1, role: 'AXMenuBarItem', title: 'File'}];
const windowless = (name = 'Finder') => {
  const result = {app: {displayName: name}, lineage: 'L', revision: 1, nodes: [], menuBar, window: {title: null, frame: null, pid: 1, placement: 'noWindow'},
    screenshot: null, screenshotOmitted: 'noWindow', timings: {windowless: true}};
  return {ok: true, ms: 120, result, text: render(result, advanceNumbering(null, result)), screenshotReason: screenshotUnavailable(result)};
};
const refusal = what => ({ok: false, errorName: 'noWindowsAvailable', message: `Computer Use server error -10005: Finder ${REFUSAL(what)}`, meta: {startedAt: null}});

test('a windowless observation passes on what the renderer gives it; a reopen, a screenshot or a slow bind fails', () => {
  assert.deepEqual(windowlessProblems(windowless(), {appName: 'Finder'}), []);
  const reopened = windowless();
  reopened.result.timings.reopened = true;
  reopened.ms = 5_200;
  assert.deepEqual(windowlessProblems(reopened, {appName: 'Finder'}), ['the app was opened', 'took 5200 ms, over 2000']);
  assert.match(windowlessProblems({ok: false, errorName: 'noWindowsAvailable', message: 'No capturable window found: Finder'})[0], /observation failed/);
});

test('a refusal passes with its sentence and nothing posted', () => {
  for (const c of REFUSED) assert.deepEqual(refusalProblems(refusal(c.what), c.what), [], c.name);
  assert.deepEqual(refusalProblems({...refusal('keys'), meta: {startedAt: 5}}, 'keys'), ['input was posted']);
  assert.deepEqual(refusalProblems({ok: true}, 'keys'), ['answered ok']);
});

test('the front: every sample from before the window to its end the person\'s app', () => {
  const lines = [{t: 1, front: 7, cps: 7}, {t: 5, front: 7, cps: 9}, {t: 9, front: 7, cps: 7}];
  assert.deepEqual(frontKept(lines, {from: 2, to: 4, person: 7}), {fronts: [7], kept: true});
  assert.deepEqual(frontKept(lines, {from: 2, to: 6, person: 7}), {fronts: [7, 9], kept: false});
});

test('the cells\' verdict: every row read; another Space\'s missing Space reported, not the run\'s', () => {
  const steps = {
    background: {answer: windowless(), finderWindowsAfter: 0, windowsOnScreen: 0, frontAfter: 'person'},
    refusals: {answers: REFUSED.map(c => ({name: c.name, what: c.what, answer: refusal(c.what)})), probeOnDesktop: true, selectionBefore: 'p', selectionAfter: 'p',
      pasteboardKept: true, finderWindowsAfter: 0, front: {kept: true}},
    menu: {record: {ok: true}, press: {ok: true}, opened: true, front: {kept: true}},
    menuControl: {record: {ok: true}, press: {ok: true}, opened: true, front: {kept: true}},
    rebind: {answer: {ok: true, result: {window: {title: 'Recents'}, screenshot: {url: 'file:///x'}, nodes: [{}]}}, windowsOnScreen: 1},
    frontmost: {answer: windowless(), key: refusal('keys'), selectionBefore: 'p', selectionAfter: 'p'},
    minimized: {answer: {ok: true, result: {window: {title: 'Recents'}, screenshotOmitted: 'windowMinimized'}}, key: {ok: false, errorName: 'windowMinimized'}},
    anotherSpace: {problem: 'the Finder window did not go fullscreen on a Space of its own'},
    textedit: {answer: windowless('TextEdit')},
    applet: {answer: windowless('cua Windowless Fixture')},
  };
  const verdict = cellsVerdict(steps);
  assert.equal(verdict.result, 'PASS', JSON.stringify(verdict.rows));
  assert.equal(verdict.rows.anotherSpace.result, 'NO VERDICT');
  steps.anotherSpace = {answer: {ok: false, errorName: 'windowOnAnotherSpace'}};
  assert.equal(cellsVerdict(steps).rows.anotherSpace.result, 'PASS');
  steps.anotherSpace = {answer: windowless()};
  assert.equal(cellsVerdict(steps).result, 'FAIL', 'an app with its window on another Space is never windowless');
  steps.anotherSpace = {answer: {ok: false, errorName: 'windowOnAnotherSpace'}};
  steps.menu.front = {kept: false, fronts: [7, 8]};
  assert.deepEqual(cellsVerdict(steps).rows.menu, {result: 'FAIL', problems: ['fronts [7,8] where the windowed control\'s were undefined'], frontKept: false},
    'the windowless Finder lost the front where the windowed one kept it');
  steps.menuControl.front = {kept: false, fronts: [7, 8]};
  assert.deepEqual(cellsVerdict(steps).rows.menu, {result: 'PASS', frontKept: false}, 'both lost it: Finder\'s own, reported');
});

test('timing summaries: the median and the 90th percentile', () => {
  assert.deepEqual(summary([5, 1, 3, 2, 4, NaN]), {n: 5, p50: 3, p90: 5});
});
