// cua's scoped observation views and the outline past the cap (#658; src/services/engine/view.mjs and its Linux copy
// src/cua-api/view.mjs; docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Decision Log, the #658 entry).
// Over the recorded Skyshots (test/native-goldens/*/skyshot.json) and a synthetic chat window of hundreds of rows:
// a view prints the full tree's own line for every index it prints, never merges two elements into a line, leaves
// unnamed containers out, cuts lines but the root's, ends a cut line with its count; the outline replaces a plain
// observation past OUTLINE_CAP while the text stays whole; the observation's numbering is the full tree's, so an index
// read from a view or an outline names the element the full tree gives it, and a stale root is refused.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {node, skyshot} from './native-goldens/builder.mjs';
import {advanceNumbering, layout, render, renderOutline, renderView} from '../src/services/engine/render.mjs';
import {createObservations} from '../src/services/engine/observations.mjs';
import {OUTLINE_BUDGET, OUTLINE_CAP, VIEW_LINE_CAP, capText, outlineHint, viewOptions} from '../src/services/engine/view.mjs';
import {accessibility_tree} from '../src/cua-api/linux-accessibility-tree.mjs';
import {bind_linux_app, read_linux_state} from '../src/cua-api/bind-linux-app.mjs';
import {bind_mac_app} from '../src/cua-api/bind-mac-app.mjs';

const SCENES = ['finder', 'textedit', 'chrome', 'electron'];
const recorded = scene => JSON.parse(readFileSync(new URL(`./native-goldens/${scene}/skyshot.json`, import.meta.url), 'utf8'));
const LINE = /^(\t*)(\d+) (.*)$/;

// A chat window like Discord's: a channel list, then a message list whose rows (`author , text , time`) sit in unnamed
// day sections, each row with its texts and a toolbar of action buttons.
const ACTIONS = ['Add reaction', 'Reply', 'Forward', 'More'];
function chat({rows = 300, perSection = 50, lineage = 'L1', channels = 40, longRow = null} = {}) {
  const nodes = [
    node('w', 0, 'AXWindow', {roleDescription: 'standard window', title: 'Chat', actions: ['AXRaise']}),
    node('web', 1, 'AXWebArea', {roleDescription: 'HTML content', title: 'general'}),
    node('wrap', 2, 'AXGroup'),
    node('nav', 3, 'AXGroup', {description: 'Channels'}),
    ...Array.from({length: channels}, (_, i) => node(`c${i}`, 4, 'AXButton', {roleDescription: 'button', title: `channel-${i}`, actions: ['AXPress']})),
    node('main', 3, 'AXGroup'),
    node('list', 4, 'AXList', {roleDescription: 'list', description: 'Messages in general'}),
  ];
  for (let r = 0; r < rows; r++) {
    if (r % perSection === 0) nodes.push(node(`s${r / perSection}`, 5, 'AXGroup'));
    const text = r === longRow ? 'x'.repeat(1000) : `message number ${r} says something about the work`;
    nodes.push(node(`r${r}`, 6, 'AXGroup', {description: `Author ${r % 7} , ${text} , 10:${String(r % 60).padStart(2, '0')}`}),
      node(`r${r}a`, 7, 'AXStaticText', {roleDescription: 'text', value: `Author ${r % 7}`}),
      node(`r${r}m`, 7, 'AXButton', {roleDescription: 'button', title: 'Open profile', actions: ['AXPress']}),
      node(`r${r}k`, 7, 'AXToolbar', {roleDescription: 'toolbar', description: 'Message actions'}),
      ...ACTIONS.map((action, b) => node(`r${r}b${b}`, 8, 'AXButton', {roleDescription: 'button', description: action, actions: ['AXPress']})));
  }
  return skyshot(nodes, {lineage, window: {title: 'Chat', frame: {x: 0, y: 0, width: 800, height: 600}, pid: 1}});
}

// The element lines of a rendering (view or full): between the header and cua's markers, before the trailer.
function treeLines(text, sky, numbering) {
  const view = layout(sky, numbering);
  const body = text.slice(view.header.length + 1, text.length - view.trailer.length - 1);
  return body.split('\n').filter(line => LINE.test(line));
}
const fullTexts = (sky, numbering) => new Map(layout(sky, numbering).lines.map(line => LINE.exec(line)).map(m => [Number(m[2]), m[3]]));
const parsed = line => { const [, tabs, index, rest] = LINE.exec(line); return {level: tabs.length, index: Number(index), rest}; };

// Every line of a view is the full tree's line for its index, its text cut as a view cuts it (the root's never), with
// ` (+k)` at the cut; no line is an unnamed container but the root.
function assertViewOf(full, lines, {root} = {}) {
  for (const line of lines) {
    const {index, rest} = parsed(line);
    const own = full.get(index);
    assert.ok(own !== undefined, `${index} is printed by the full tree`);
    const expected = index === root ? own : capText(own);
    assert.ok(rest === expected || new RegExp(`^${expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(\\+\\d+\\)$`).test(rest), `line ${index}: ${rest}`);
    if (index !== root) assert.notEqual(own, 'container', `${index} is an unnamed container`);
  }
  const indexes = lines.map(line => parsed(line).index);
  assert.equal(new Set(indexes).size, indexes.length, 'one line per element');
}

test('the macOS service and the Linux facade carry the same view module, byte for byte', () => {
  assert.equal(readFileSync(new URL('../src/cua-api/view.mjs', import.meta.url), 'utf8'), readFileSync(new URL('../src/services/engine/view.mjs', import.meta.url), 'utf8'));
});

test('recorded Skyshots: every view prints the full tree\'s own line for each index, by depth and by root', () => {
  for (const scene of SCENES) {
    const sky = recorded(scene), numbering = advanceNumbering(null, sky), full = fullTexts(sky, numbering);
    for (const depth of [0, 1, 2, 3, 5, undefined]) {
      const text = renderView(sky, numbering, {depth});
      const lines = treeLines(text, sky, numbering);
      assertViewOf(full, lines);
      assert.ok(lines.every(line => parsed(line).level <= (depth ?? Infinity)), `${scene} depth ${depth}`);
      assert.ok(text.startsWith(layout(sky, numbering).header) && text.endsWith(layout(sky, numbering).trailer), `${scene}: the header and the trailer as the full text has them`);
    }
    for (const root of full.keys()) {
      for (const depth of [0, 1, undefined]) {
        const lines = treeLines(renderView(sky, numbering, {root, depth}), sky, numbering);
        assert.equal(parsed(lines[0]).index, root, `${scene} root ${root} prints first`);
        assert.equal(lines.filter(line => parsed(line).level === 0).length, 1);
        assertViewOf(full, lines, {root});
      }
    }
  }
});

test('recorded Skyshots: a line at the cut counts exactly the elements a deeper view prints under it', () => {
  for (const scene of SCENES) {
    const sky = recorded(scene), numbering = advanceNumbering(null, sky);
    for (const depth of [0, 1, 2]) {
      for (const line of treeLines(renderView(sky, numbering, {depth}), sky, numbering)) {
        const counted = / \(\+(\d+)\)$/.exec(line);
        const {index, level} = parsed(line);
        const under = treeLines(renderView(sky, numbering, {root: index}), sky, numbering).length - 1;
        if (level < depth) continue;
        assert.equal(counted ? Number(counted[1]) : 0, under, `${scene} ${index}`);
      }
    }
  }
});

test('unnamed containers are transparent: their children print at their level, and a view prints none of them', () => {
  const sky = chat({rows: 120}), numbering = advanceNumbering(null, sky), full = fullTexts(sky, numbering);
  const index = token => numbering.indexes.get(token);
  assert.equal(full.get(index('s0')), 'container', 'the day section is an unnamed container in the full tree');
  const rows = treeLines(renderView(sky, numbering, {root: index('list'), depth: 1}), sky, numbering);
  assert.equal(rows.length, 121, 'the list and one line per row: the sections are not lines');
  assert.deepEqual(rows.slice(1).map(line => parsed(line).index), Array.from({length: 120}, (_, r) => index(`r${r}`)));
  assert.ok(rows.slice(1).every(line => parsed(line).level === 1 && line.endsWith(' (+7)')), 'each row one level under the list, with its seven elements');
  // The window's own outline: the wrapper and the main group are unnamed too.
  const top = treeLines(renderView(sky, numbering, {depth: 2}), sky, numbering).map(parsed);
  assert.deepEqual(top.filter(line => line.level === 2).map(line => line.index), [index('nav'), index('list')]);
  assert.match(full.get(index('wrap')), /^container$/);
});

test('lines but the root\'s are cut at the cap, at a word\'s edge, their (showing …) included; a word longer than the cap is left out whole', () => {
  const sky = chat({rows: 3, longRow: 1}), numbering = advanceNumbering(null, sky);
  const row = numbering.indexes.get('r1');
  const long = treeLines(renderView(sky, numbering, {depth: 3}), sky, numbering).find(line => parsed(line).index === row);
  const own = fullTexts(sky, numbering).get(row);
  assert.equal(own.slice(0, 21), 'container Author 1 , ', 'the row\'s label: then a 1000-character word');
  assert.equal(parsed(long).rest, `container Author 1 ,…(+${own.length - 20} chars) (+7)`, 'no part of the long word is printed');
  assert.equal(parsed(treeLines(renderView(sky, numbering, {root: row, depth: 0}), sky, numbering)[0]).rest, `${own} (+7)`, 'the root\'s own line is whole');
  const words = Array.from({length: 80}, (_, i) => `word${i}`).join(' ');
  const cut = capText(words);
  assert.ok(cut.length <= VIEW_LINE_CAP + 20 && words.startsWith(cut.split('…')[0]) && /word\d+…\(\+\d+ chars\)$/.test(cut), cut);
  assert.equal(cut.split('…')[0].length + Number(/\(\+(\d+) chars\)$/.exec(cut)[1]), words.length);
  assert.equal(capText(`${'a'.repeat(VIEW_LINE_CAP - 1)}😀tail`), `…(+${VIEW_LINE_CAP + 5} chars)`, 'a token is never cut into, a surrogate pair neither');
  assert.equal(capText('short'), 'short');
  // A partial list's `(showing …)` counts toward the cap.
  const listed = skyshot([node('w', 0, 'AXWindow', {roleDescription: 'standard window', title: 'W'}),
    node('l', 1, 'AXList', {roleDescription: 'list', title: 'y '.repeat(140), shown: {ranges: Array.from({length: 30}, (_, i) => [i * 10, i * 10 + 2]), of: 900}}),
    node('i', 2, 'AXStaticText', {roleDescription: 'text', value: 'item'})]);
  const listedNumbering = advanceNumbering(null, listed);
  const line = treeLines(renderView(listed, listedNumbering, {depth: 1}), listed, listedNumbering)[1];
  assert.ok(line.length < VIEW_LINE_CAP + 30 && /…\(\+\d+ chars\) \(\+1\)$/.test(line), line);
});

test('a group is left out by its role: a menu item titled container stays', () => {
  const sky = skyshot([node('w', 0, 'AXWindow', {roleDescription: 'standard window', title: 'W'}), node('g', 1, 'AXGroup'),
    node('a', 2, 'AXButton', {roleDescription: 'button', title: 'A', actions: ['AXPress']}), node('b', 2, 'AXButton', {roleDescription: 'button', title: 'B', actions: ['AXPress']})],
  {menuBar: [node('mb', 0, 'AXMenuBar', {roleDescription: ''}), node('m', 1, 'AXMenuBarItem', {title: 'container'})]});
  const numbering = advanceNumbering(null, sky);
  const lines = treeLines(renderView(sky, numbering, {depth: 1}), sky, numbering).map(parsed);
  assert.deepEqual(lines.map(line => [line.level, line.rest]), [[0, 'standard window W'], [1, 'button A'], [1, 'button B'], [0, 'menu bar'], [1, 'container']]);
});

test('an outline leaves out a trailer past OUTLINE_TRAILER, saying so; the text keeps it', () => {
  const sky = chat();
  sky.selectedElements = Array.from({length: 120}, (_, r) => `r${r}`);
  const observations = createObservations();
  const {text, outline} = observations.read('Chat', sky, {disableDiff: true});
  assert.ok(text.includes('\nSelected:\n') && !outline.includes('\nSelected:\n'));
  assert.match(outline, /\n\[the selection or focus is \d+ characters, left out of the outline; getAXState\(\) returns it whole\]$/);
  assert.ok(outline.length <= OUTLINE_BUDGET, `${outline.length}`);
});

test('the options: root an element index and depth a level count, each a non-negative integer', () => {
  assert.deepEqual(viewOptions(undefined), {root: undefined, depth: undefined, view: false});
  assert.deepEqual(viewOptions({emit: false, disableDiffing: true}), {root: undefined, depth: undefined, view: false});
  assert.deepEqual(viewOptions({root: 0, depth: 0}), {root: 0, depth: 0, view: true});
  for (const bad of [{root: -1}, {root: 1.5}, {root: '3'}, {depth: -1}, {depth: Infinity}, {depth: null}]) assert.throws(() => viewOptions(bad), TypeError, JSON.stringify(bad));
});

test('past the cap a plain observation is shown as its outline with the hint, and returns its whole text', () => {
  const observations = createObservations();
  const sky = chat();
  const {text, outline} = observations.read('Chat', sky, {disableDiff: true});
  const numbering = advanceNumbering(null, sky);
  assert.equal(text, render(sky, numbering), 'the text is today\'s, byte for byte');
  assert.ok(text.length > OUTLINE_CAP, `${text.length}`);
  assert.ok(outline.length <= OUTLINE_BUDGET, `${outline.length}`);
  const lines = treeLines(outline, sky, numbering);
  assertViewOf(fullTexts(sky, numbering), lines);
  const list = lines.find(line => parsed(line).index === numbering.indexes.get('list'));
  assert.match(list, / \(\+2400\)$/, 'the message list at the cut, counting its 300 rows and their seven elements each');
  const hint = outline.split('\n').find(line => line.startsWith('[outline: '));
  const depth = Math.max(...lines.map(line => parsed(line).level));
  assert.equal(hint, outlineHint({length: text.length, depth, complete: false}));
  assert.equal(hint, `[outline: this observation is ${text.length} characters, past the 30000 one read prints, so the tree is shown to depth ${depth}, unnamed containers left out and long lines cut; a line ending (+k) holds k more elements. Read under one with getAXState({root: <index>, depth: 1}), or deeper with getAXState({depth: ${depth + 1}}).]`);
  // A text under the cap is shown as it is.
  const small = chat({rows: 20});
  assert.equal(createObservations().read('Chat', small, {disableDiff: true}).outline, null);
  // A diff past the cap is outlined too: every row's text changed.
  const changed = chat({lineage: 'L1'});
  for (const each of changed.nodes) if (each.description?.includes('message number')) each.description += ' (edited at 10:42 by its author)';
  const second = observations.read('Chat', changed);
  assert.match(second.text, /^The following is a diff/);
  assert.ok(second.text.length > OUTLINE_CAP, `${second.text.length}`);
  assert.ok(second.outline.startsWith('Window: "Chat", App: Example.\n0 '), second.outline.slice(0, 100));
});

test('an outline that prints every level says only that lines were cut', () => {
  const sky = chat({rows: 2, longRow: 0});
  for (const each of sky.nodes) if (each.token === 'r0') each.description = 'y'.repeat(OUTLINE_CAP + 10);
  const numbering = advanceNumbering(null, sky);
  const text = render(sky, numbering);
  const outline = renderOutline(sky, numbering, text.length);
  assert.ok(outline.length < 3000);
  assert.ok(outline.includes(`\n[outline: this observation is ${text.length} characters, past the 30000 one read prints, so its long lines are cut and unnamed containers left out. Read one element whole with getAXState({root: <index>}).]`));
});

test('views keep the lineage: an index from a full read, an outline or a view names the same element after views, and a click by it resolves to that token', () => {
  const observations = createObservations();
  const app = '/Applications/Chat.app';
  const full = observations.read(app, chat(), {disableDiff: true});
  const index = token => advanceNumbering(null, chat()).indexes.get(token);
  const fromFull = index('r150b1');
  assert.match(full.text, new RegExp(`\\n\\t+${fromFull} button Reply\\n`));
  // The outline gives the list; a view of the list gives the rows; a view of a row gives its buttons.
  const list = Number(/\n\t*(\d+) list Messages in general \(\+\d+\)/.exec(full.outline)[1]);
  const rows = observations.read(app, chat(), {root: list, depth: 1});
  const row = Number(new RegExp(`\\n\\t(\\d+) container Author 3 , message number 150 `).exec(rows.text)[1]);
  const buttons = observations.read(app, chat(), {root: row});
  const reply = Number(/\n\t\t(\d+) button Reply/.exec(buttons.text)[1]);
  assert.deepEqual([list, row, reply], [index('list'), index('r150'), index('r150b1')], 'the full tree\'s indexes');
  assert.equal(reply, fromFull);
  assert.deepEqual(observations.element(app, reply), {token: 'r150b1', lineage: 'L1'});
  // A plain read after the views is a diff with nothing changed: the same numbering.
  assert.equal(observations.read(app, chat()).text, 'There has been no change in the accessibility tree for Window: "Chat".');
});

test('a root no longer held, never issued, or of another lineage is refused, and the refused view advances nothing', () => {
  const observations = createObservations();
  const app = '/Applications/Chat.app';
  assert.throws(() => observations.read(app, chat({rows: 5}), {root: 0}), {errorName: 'elementNoLongerValid'}, 'no observation of the app yet');
  observations.read(app, chat({rows: 5}), {disableDiff: true});
  const gone = advanceNumbering(null, chat({rows: 5})).indexes.get('r4');
  const fewer = chat({rows: 4});
  assert.throws(() => observations.read(app, fewer, {root: gone}), {errorName: 'elementNoLongerValid', message: /no longer valid/});
  assert.throws(() => observations.read(app, fewer, {root: 9999}), {errorName: 'invalidElementID', message: /: 9999 is an invalid element ID$/});
  assert.throws(() => observations.read(app, chat({rows: 5, lineage: 'L2'}), {root: 0}), {errorName: 'elementNoLongerValid'});
  // The engine observed for those reads: input waits for an observation that succeeds.
  assert.throws(() => observations.element(app, gone), {errorName: 'observationRequired', message: /nothing is sent until it is observed again: call getAXState\(\) first\.$/});
  assert.throws(() => observations.ready(app), {errorName: 'observationRequired'});
  assert.match(observations.read(app, fewer).text, new RegExp(`Removed element IDs: ${gone}-${gone + 7}`), 'the last observation shown is still the baseline');
  observations.ready(app);
  // Checked before the engine is asked, against the latest observation.
  assert.throws(() => observations.checkRoot(app, gone), {errorName: 'elementNoLongerValid'});
  assert.throws(() => observations.checkRoot(app, 9999), {errorName: 'invalidElementID'});
  assert.throws(() => observations.checkRoot('/Applications/Other.app', 0), {errorName: 'elementNoLongerValid'});
  observations.checkRoot(app, 0);
  // A depth view with no root needs no earlier observation.
  assert.match(createObservations().read(app, chat({rows: 5}), {depth: 0}).text, /^Window: "Chat", App: Example\.\n0 standard window Chat, Secondary Actions: Raise \(\+\d+\)\n$/);
});

// ---- the Linux facade ----

const linuxChat = rows => accessibility_tree({id: '0', native_id: 'at:0', role: 'frame', name: 'Chat', states: ['enabled'], actions: [], children: [
  {id: '1', role: 'panel', states: ['enabled'], actions: [], children: [
    {id: '2', role: 'list', name: 'Messages', states: ['enabled'], actions: [], children: [
      {id: '3', role: 'section', states: ['enabled'], actions: [], children: Array.from({length: rows}, (_, r) => ({
        id: String(10 + r * 10), role: 'list item', name: `Author ${r % 7} , message number ${r} says something about the work , 10:00`, states: ['enabled'], actions: [], children: [
          {id: String(11 + r * 10), role: 'push button', name: 'Reply', states: ['enabled', 'focusable'], actions: ['press'], children: []},
          {id: String(12 + r * 10), role: 'push button', name: 'More', states: ['enabled', 'focusable'], actions: ['press'], children: []},
        ]}))},
      {id: '4', role: 'push button', name: 'Jump to present', states: ['enabled', 'focusable'], actions: ['press'], children: []},
    ]},
  ]},
]});
function linuxApp(rows, extra = {}) {
  const writes = [];
  const sky = {get_window_state: async request => ({window: request.window, ax_tree_source: 'at_spi', ax_tree: linuxChat(rows), screenshots: [], ...extra})};
  return {app: bind_linux_app(sky, {id: 7, app: 'chat', title: 'Chat'}), writes};
}
async function withWrites(fn) {
  const writes = [], saved = globalThis.nodeRepl;
  globalThis.nodeRepl = {write: (text, name) => writes.push({name, text: String(text)})};
  try { return {result: await fn(), writes}; } finally { globalThis.nodeRepl = saved; }
}

test('Linux: a view of the tree by root and depth, the source and truncation lines kept; an unknown root refused before anything is written', async () => {
  const {app} = linuxApp(30, {truncated: {nodes: 5, depth: 0, failed: 0}});
  const {result, writes} = await withWrites(() => app.getAXState({root: 2, depth: 1}));
  assert.equal(result, ['Accessibility source: at_spi', '2 list Messages',
    ...Array.from({length: 30}, (_, r) => `\t${10 + r * 10} list item Author ${r % 7} , message number ${r} says something about the work , 10:00 (+2)`),
    '\t4 push button Jump to present', 'Accessibility tree truncated: at least 5 elements not shown (over the element limit)'].join('\n'));
  assert.deepEqual(writes, [{name: 'cua.state', text: result}]);
  const top = await app.getAXState({depth: 0, emit: false});
  assert.equal(top.split('\n')[1], '0 frame Chat (+92)', 'the panel and the section are unnamed: not lines, not counted');
  const refused = await withWrites(() => app.getAXState({root: 9999}).catch(error => error.message));
  assert.equal(refused.result, 'Unknown element ID 9999 for this window; observe it again with getAXState() for its current IDs.');
  assert.deepEqual(refused.writes, []);
  await assert.rejects(app.getAXState({depth: -1}), TypeError);
});

test('Linux: past the cap a plain read writes the outline and its hint, and returns the whole state; read_linux_state gives both for getApp', async () => {
  const {app} = linuxApp(400);
  const {result, writes} = await withWrites(() => app.getAXState());
  assert.ok(result.length > OUTLINE_CAP && !result.includes('[outline:'));
  const shown = writes[0].text;
  assert.ok(shown.length <= OUTLINE_BUDGET, `${shown.length}`);
  assert.equal(shown, `Accessibility source: at_spi\n0 frame Chat\n\t2 list Messages (+1201)\n${outlineHint({length: result.length, depth: 1, complete: false})}`);
  const read = await read_linux_state(app, {});
  assert.deepEqual([read.state, read.shown], [result, shown]);
  const view = await read_linux_state(app, {root: 2, depth: 0});
  assert.equal(view.state, view.shown);
  assert.equal(view.shown, 'Accessibility source: at_spi\n2 list Messages (+1201)');
});

// ---- the macOS facade ----

test('macOS binder: the view options reach the service; the outline is written in the text\'s place and the text is returned', async () => {
  const requests = [];
  const sky = {get_app_state: async request => { requests.push(request); return {app: '/A.app', screenshot: null, text: 'WHOLE', ...(request.root === undefined ? {outline: 'OUTLINE'} : {})}; }};
  const app = bind_mac_app(sky, '/A.app');
  const plain = await withWrites(() => app.getAXState());
  assert.deepEqual([plain.result, plain.writes], ['WHOLE', [{name: 'cua.state', text: 'OUTLINE'}]]);
  const both = await withWrites(() => app.getAXStateAndScreenshot({root: 4, depth: 2}));
  assert.deepEqual([both.result, both.writes], [{state: 'WHOLE'}, [{name: 'cua.state', text: 'WHOLE'}]]);
  assert.deepEqual(requests, [{app: '/A.app'}, {app: '/A.app', root: 4, depth: 2}]);
});

test('macOS getApp takes the options: a view sends no disableDiff, emit false writes no state, the outline is written in the text\'s place', async () => {
  const requests = [], writes = [];
  globalThis.nodeRepl = {
    rpc: async (_name, request) => {
      if (request.type === 'setup') return {target: 'mac', methods: ['list_apps', 'get_app_state', 'click']};
      requests.push(request.args[0]);
      return {app: '/A.app', screenshot: null, text: 'WHOLE', outline: 'OUTLINE'};
    },
    write: (text, name) => writes.push({name, text: String(text)}), emitImage: async () => {},
  };
  const {create_tinysky_alt} = await import('../src/cua-api/create-tinysky-alt.mjs');
  const cua = await create_tinysky_alt({browser: false});
  writes.length = 0;
  await cua.getApp('A');
  await cua.getApp('A', {emit: false});
  await cua.getApp('A', {depth: 4, disableDiffing: true});
  await cua.getApp('A', {root: 12, depth: 1, emit: false});
  assert.deepEqual(requests, [{app: 'A', disableDiff: true}, {app: 'A', disableDiff: true}, {app: 'A', depth: 4}, {app: 'A', root: 12, depth: 1}]);
  assert.deepEqual(writes, [{name: 'cua.state', text: 'OUTLINE'}, {name: 'cua.state', text: 'OUTLINE'}]);
});

test('the documents name the cap, the outline\'s budget and the line cap the views use', () => {
  const flat = path => readFileSync(new URL(`../docs/cua-api/${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const grouped = n => n.toLocaleString('en-US');
  for (const path of ['macos/accessibility-tree.md', 'linux-engine.md']) {
    const text = flat(path);
    assert.ok(text.includes(`longer than ${grouped(OUTLINE_CAP)} characters`), path);
    assert.ok(text.includes(`fits about ${grouped(OUTLINE_BUDGET)} characters`), path);
    assert.ok(text.includes(`at ${VIEW_LINE_CAP} characters`), path);
  }
  assert.ok(flat('core.md').includes(`An app's tree past ${grouped(OUTLINE_CAP)} characters is shown as such an outline`));
  assert.ok(flat('agent-cursor.md').includes(`a tree past ${grouped(OUTLINE_CAP)} characters is shown as an outline`));
});
