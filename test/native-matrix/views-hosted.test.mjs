// The views gate's page and judge (scripts/native-matrix/views-hosted.mjs, ./fixtures/chat-page.mjs; #658): the page
// holds its rows in sections the engine reads whole, and the judge passes a run whose reads are the renderer's own over
// a tree shaped as the page's, and fails each cell on what it checks.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {node, skyshot} from '../native-goldens/builder.mjs';
import {createObservations} from '../../src/services/engine/observations.mjs';
import {ACTIONS, LIST_LABEL, SECTION_ROWS, chatPage, row} from '../../scripts/native-matrix/fixtures/chat-page.mjs';
import {buttonPattern, indexOf, judge, listPattern, rowLines, rowPattern} from '../../scripts/native-matrix/views-hosted.mjs';

test('the page: every row labelled author , text , time with its four actions, in sections of at most 60', () => {
  const page = chatPage({rows: 130});
  assert.equal(page.match(/<li role="listitem"/g).length, 130);
  assert.equal(page.match(/<div class="day">/g).length, 3);
  assert.ok(SECTION_ROWS <= 100, 'the engine reads every child of an element with up to 100');
  assert.ok(page.includes(`aria-label="${row(129).label}"`));
  assert.equal(page.match(/data-row="7" data-action=/g).length, ACTIONS.length);
  assert.match(row(61).label, /^Ken Thompson , Message 61: .* , 10:01$/);
});

// A tree shaped as the page's: the list's rows in unnamed sections, each row's texts and toolbar.
function chatTree(rows) {
  const nodes = [node('w', 0, 'AXWindow', {roleDescription: 'standard window', title: 'chat', actions: ['AXRaise']}),
    node('web', 1, 'AXWebArea', {roleDescription: 'HTML content', title: 'chat'}), node('main', 2, 'AXGroup'),
    node('list', 3, 'AXList', {roleDescription: 'content list', description: LIST_LABEL})];
  for (let i = 0; i < rows; i++) {
    if (i % SECTION_ROWS === 0) nodes.push(node(`s${i}`, 4, 'AXGroup'));
    nodes.push(node(`r${i}`, 5, 'AXGroup', {description: row(i).label}), node(`r${i}t`, 6, 'AXStaticText', {roleDescription: 'text', value: row(i).text}),
      node(`r${i}k`, 6, 'AXToolbar', {roleDescription: 'toolbar', description: 'Message actions'}),
      ...ACTIONS.map((action, b) => node(`r${i}b${b}`, 7, 'AXButton', {roleDescription: 'button', description: action, actions: ['AXPress']})));
  }
  return skyshot(nodes, {menuBar: [node('mb', 0, 'AXMenuBar', {roleDescription: ''}), node('m1', 1, 'AXMenuBarItem', {title: 'Finder'})]});
}

function passingRun(rows = 240) {
  const observations = createObservations(), tree = chatTree(rows);
  const plain = observations.read('A', tree, {disableDiff: true});
  const listIndex = indexOf(plain.text, listPattern);
  const rowsText = observations.read('A', tree, {root: listIndex, depth: 1}).text;
  const rowView = observations.read('A', tree, {root: indexOf(rowsText, rowPattern(rows - 1))}).text;
  const finder = createObservations().read('F', chatTree(3), {depth: 0}).text;
  return {
    plain: {written: [plain.outline]},
    plainState: {returned: plain.text, written: [plain.outline], listIndex},
    depth4: {text: observations.read('A', tree, {depth: 4}).text},
    rows: {text: rowsText, rowCount: rowLines(rowsText).length, rowsRead: rows},
    clickView: {row: rows - 1, index: indexOf(rowView, buttonPattern('Reply')), answer: {ok: true}, clicks: [{row: rows - 1, action: 'Reply'}]},
    kept: {row: rows - 2, index: 1, listAgain: listIndex, answer: {ok: true}, clicks: [{row: rows - 2, action: 'More'}]},
    emitFalse: {written: []},
    finder: {written: [finder]},
  };
}

test('the judge passes a run whose reads are the renderer\'s own over the page\'s shape', () => {
  const run = passingRun();
  assert.equal(run.rows.rowCount, 240);
  assert.deepEqual(judge(run, 240), {pass: true, cells: Object.fromEntries(['plain', 'plainState', 'depth4', 'rows', 'clickView', 'kept', 'emitFalse', 'finder'].map(name => [name, {pass: true, problems: []}]))});
});

test('the judge fails each cell on what it checks', () => {
  const failing = (mutate, cell) => { const run = passingRun(); mutate(run); const verdict = judge(run, 240); assert.equal(verdict.pass, false); assert.equal(verdict.cells[cell].pass, false, cell); return verdict.cells[cell].problems; };
  assert.ok(failing(run => { run.plain.written = [run.plainState.returned]; }, 'plain').includes('no outline hint line'));
  failing(run => { run.plainState.returned = run.plain.written[0]; }, 'plainState');
  failing(run => { run.rows.rowCount = 100; }, 'rows');
  failing(run => { run.clickView.clicks = [{row: 238, action: 'Reply'}]; }, 'clickView');
  failing(run => { run.kept.listAgain = 3; }, 'kept');
  failing(run => { run.emitFalse.written = ['x']; }, 'emitFalse');
  failing(run => { run.finder.written = [run.plainState.returned]; }, 'finder');
});
