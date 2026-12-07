// #663 and #664's hosted cells (scripts/native-matrix/focus-space-*.mjs): the Electron fixture's key-log page and main
// process run on doubles, and the verdicts over kept steps: what makes a sample valid, what holds, and that a row with no
// valid sample is NO VERDICT, never PASS.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as vm from 'node:vm';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {KEYLOG_SWITCH} from '../../scripts/native-matrix/fixtures/electron-fixture.mjs';
import {FOCUS_ANCHOR_PLAN, autofocusAttempt, awayProof, editorTextPoint, focusAnchorVerdict, gateResult, hereProof, noArmAttempt, paletteAttempt, plainText,
  REPLY_BOUND_MS, replyAttempt, routeThreeRow, rowOf, shotPoint, spaceMinimizedVerdict, typedKeys} from '../../scripts/native-matrix/focus-space-checks.mjs';

const FIXTURE = fileURLToPath(new URL('../../scripts/native-matrix/fixtures/electron/', import.meta.url));

// ---- the key-log page ----------------------------------------------------------------------------------------------

function keylogPage() {
  const logged = [], timers = [];
  let clock = 1000, control = null, active = null;
  const element = tag => {
    const el = {tagName: tag.toUpperCase(), attributes: {}, listeners: {}, children: [], value: '', hidden: false, _id: '',
      get id() { return this._id; }, set id(v) { this._id = v; },
      setAttribute(k, v) { this.attributes[k] = String(v); }, getAttribute(k) { return this.attributes[k] ?? null; },
      append(...nodes) { this.children.push(...nodes); }, addEventListener(type, f) { (this.listeners[type] ??= []).push(f); },
      focus() { active = this; }, fire(type, event = {}) { for (const f of this.listeners[type] ?? []) f({type, target: this, ...event}); },
      classList: {added: [], add(c) { this.added.push(c); }}};
    return el;
  };
  const body = element('body'), main = element('main');
  const document = {body, createElement: element, querySelector: s => (s === 'main' ? main : null), get activeElement() { return active ?? body; },
    hasFocus: () => false, addEventListener() {}};
  const window = {listeners: {}, addEventListener(type, f, capture) { (this.listeners[type] ??= []).push(f); }, cuaFixture: {keylog: line => logged.push(JSON.parse(line)), onControl: f => { control = f; }}};
  const context = vm.createContext({document, window, performance: {timeOrigin: 0, now: () => clock}, Math: Object.create(Math, {random: {value: () => 0.5}}),
    setTimeout: (f, ms) => { timers.push({f, at: clock + ms}); return timers.length; }, clearTimeout: id => { timers[id - 1].f = () => {}; }, JSON, String, Number, Object});
  vm.runInContext(fs.readFileSync(join(FIXTURE, 'keylog.js'), 'utf8'), context);
  const byId = id => main.children.flatMap(function walk(n) { return [n, ...(n.children ?? []).flatMap(walk)]; }).find(n => n.id === id);
  const key = (k, extra = {}) => { const target = document.activeElement, e = {key: k, code: '', metaKey: false, ctrlKey: false, altKey: false, isTrusted: true, timeStamp: clock, target, preventDefault() {}, ...extra}; for (const f of window.listeners.keydown) f(e); return e; };
  const advance = ms => { clock += ms; for (const t of timers.splice(0).sort((a, b) => a.at - b.at)) { if (t.at <= clock) t.f(); else timers.push(t); } };
  return {logged, byId, key, advance, control: request => control(request), document};
}

test('the key-log page: the fields, the palette ⌘K focuses after 30-80 ms, the move after N characters, the tabs and the controls', () => {
  const page = keylogPage();
  assert.deepEqual(page.logged.at(-1).kind, 'ready');
  assert.equal(page.document.activeElement.id, 'keysA', 'focus starts in Keys A');
  assert.deepEqual(['keysA', 'keysB', 'palette'].map(id => page.byId(id).getAttribute('aria-label')), ['Keys A', 'Keys B', 'Palette']);
  assert.equal(page.byId('palette').hidden, true);
  // ⌘K: logged as a key down with ⌘, the palette shown at once and focused only after its delay (30 + floor(0.5 * 51)).
  page.key('k', {metaKey: true});
  const open = page.logged.find(l => l.kind === 'palette-open');
  assert.equal(open.delayMs, 55);
  assert.equal(page.byId('palette').hidden, false);
  page.key('p');
  assert.equal(page.logged.filter(l => l.kind === 'key').at(-1).target, 'keysA', 'a key before the delay lands in the old field');
  page.advance(55);
  assert.equal(page.document.activeElement.id, 'palette');
  assert.ok(page.logged.some(l => l.kind === 'focus-call' && l.why === 'palette' && l.at === 1055));
  page.key('q');
  assert.equal(page.logged.filter(l => l.kind === 'key').at(-1).target, 'palette');
  // reset with a move armed after 2 characters: emptied, closed, focus in Keys A; the 2nd character's input moves focus.
  page.control({id: 'r1', op: 'reset', focus: 'keysA', moveAfter: 2});
  const answer = page.logged.at(-1);
  assert.deepEqual([answer.kind, answer.id, answer.state.active, answer.state.paletteOpen, answer.state.moveAfter], ['control', 'r1', 'keysA', false, 2]);
  const a = page.byId('keysA');
  a.value = 'a'; a.fire('input');
  assert.equal(page.document.activeElement.id, 'keysA');
  a.value = 'ab'; a.fire('input');
  assert.equal(page.document.activeElement.id, 'keysB');
  assert.equal(page.logged.filter(l => l.kind === 'focus-call' && l.why === 'move').length, 1);
  a.value = 'abc'; a.fire('input');
  assert.equal(page.logged.filter(l => l.kind === 'focus-call' && l.why === 'move').length, 1, 'moved once');
  // Tabs: Tab Two selects, Tab Dead does nothing.
  page.byId('tabTwo').fire('click');
  page.byId('tabDead').fire('click');
  assert.deepEqual(page.logged.filter(l => l.kind === 'tab').map(l => l.selected), ['tabTwo']);
  assert.equal(page.byId('tabTwo').getAttribute('aria-selected'), 'true');
  assert.equal(page.byId('tabDead').getAttribute('aria-selected'), 'false');
  page.control({id: 's1', op: 'state'});
  assert.equal(page.logged.at(-1).state.selectedTab, 'tabTwo');
  page.control({id: 'f1', op: 'focus', target: 'keysB'});
  assert.equal(page.logged.at(-1).state.active, 'keysB');
});

test('the key-log page\'s click controls: Open reply takes focus and focuses the Reply 120 ms later, Bold never takes focus, the editor resets', () => {
  const page = keylogPage();
  assert.deepEqual(['reply', 'editor', 'toolbar'].map(id => page.byId(id).getAttribute('aria-label')), ['Reply', 'Editor', 'Fixture toolbar']);
  assert.equal(page.byId('editor').getAttribute('role'), 'textbox');
  assert.equal(page.byId('reply').hidden, true);
  page.byId('replyButton').fire('click');
  assert.equal(page.document.activeElement.id, 'replyButton', 'the button takes focus as it is clicked');
  assert.equal(page.logged.filter(l => l.kind === 'reply-open').length, 1);
  page.advance(119);
  assert.equal(page.document.activeElement.id, 'replyButton');
  page.advance(1);
  assert.deepEqual([page.document.activeElement.id, page.byId('reply').hidden], ['reply', false]);
  assert.ok(page.logged.some(l => l.kind === 'focus-call' && l.why === 'reply'));
  page.control({id: 'r2', op: 'reset', focus: 'editor'});
  const reset = page.logged.at(-1).state;
  assert.deepEqual([reset.active, reset.replyOpen, reset.values.reply], ['editor', false, '']);
  assert.match(reset.values.editor, /^the editor holds one line/);
  let prevented = false;
  page.byId('bold').fire('mousedown', {preventDefault() { prevented = true; }});
  page.byId('bold').fire('click');
  assert.deepEqual([prevented, page.document.activeElement.id, page.logged.at(-1).kind], [true, 'editor', 'bold']);
  // reset's replyDelayMs: the Reply 200 ms after the click; the next reset back to 120.
  page.control({id: 'r3', op: 'reset', focus: 'keysA', replyDelayMs: 200});
  page.byId('replyButton').fire('click');
  assert.equal(page.logged.filter(l => l.kind === 'reply-open').at(-1).delayMs, 200);
  page.advance(199);
  assert.equal(page.document.activeElement.id, 'replyButton');
  page.advance(1);
  assert.equal(page.document.activeElement.id, 'reply');
  page.control({id: 'r4', op: 'reset', focus: 'keysA'});
  page.byId('replyButton').fire('click');
  assert.equal(page.logged.filter(l => l.kind === 'reply-open').at(-1).delayMs, 120);
});

// main.js under a stubbed electron, with the key-log switch: the page loaded with ?page=keylog, the page's lines and
// the app's activations appended to the log, and a control request forwarded to the page once.
test('the fixture\'s main process keeps the key log and forwards each control request once, only under the key-log switch', () => {
  assert.equal(KEYLOG_SWITCH, '--cua-fixture-page=keylog');
  const runMain = argv => {
    const source = fs.readFileSync(join(FIXTURE, 'main.js'), 'utf8');
    const loaded = [], appended = [], sent = [], appEvents = {}, ipc = {}, intervals = [], once = {};
    let ready = null, control = null;
    const window = {on() {}, once(event, f) { once[event] = f; }, showInactive() {}, focus() {}, loadFile(...a) { loaded.push(a); }, webContents: {send: (...a) => sent.push(a)}};
    const electron = {app: {whenReady: () => ({then: f => { ready = f; }}), on(event, f) { (appEvents[event] ??= []).push(f); }, setPath() {}, isAccessibilitySupportEnabled: () => false, quit() {}},
      BrowserWindow: class { constructor() { return window; } }, ipcMain: {on(channel, f) { ipc[channel] = f; }}};
    const modules = {electron, 'node:fs': {mkdtempSync: () => '/scratch', mkdirSync() {}, appendFileSync: (file, text) => appended.push([file, text]), writeFileSync() {}, renameSync() {},
      readFileSync: () => { if (control === null) throw new Error('ENOENT'); return control; }},
    'node:os': {tmpdir: () => '/tmp'}, 'node:path': {join, isAbsolute: p => p.startsWith('/')}, './counters.js': {PAGE_EVENTS: {}, createCounters: () => ({bump() {}})}};
    new Function('require', 'process', '__dirname', 'setInterval', source)(name => modules[name], {argv: ['electron', '.', ...argv], pid: 1}, '/app', f => { intervals.push(f); return {unref() {}}; });
    ready();
    return {loaded, appended, sent, appEvents, ipc, tick: () => intervals.forEach(f => f()), setControl: text => { control = text; }};
  };
  const plain = runMain(['--cua-fixture-user-data=/u']);
  assert.deepEqual(plain.loaded, [['/app/index.html', {}]]);
  assert.equal(plain.ipc['cua-fixture:keylog'], undefined, 'no key log without the switch');
  const keyed = runMain(['--cua-fixture-user-data=/u', KEYLOG_SWITCH]);
  assert.deepEqual(keyed.loaded, [['/app/index.html', {query: {page: 'keylog'}}]]);
  const lines = () => keyed.appended.filter(([file]) => file === '/u/cua-fixture-keylog.jsonl').map(([, text]) => JSON.parse(text));
  keyed.ipc['cua-fixture:keylog']({}, JSON.stringify({kind: 'key', key: 'a', target: 'keysA', at: 5}));
  keyed.ipc['cua-fixture:keylog']({}, 'not json');
  keyed.appEvents['did-become-active'].forEach(f => f());
  assert.deepEqual(lines().map(l => l.kind), ['start', 'key', 'app-active']);
  assert.ok(lines().every(l => Number.isFinite(l.mainAt)));
  keyed.tick();
  assert.deepEqual(keyed.sent, [], 'no control file yet');
  keyed.setControl(JSON.stringify({id: 'c1', op: 'state'}));
  keyed.tick(); keyed.tick();
  assert.deepEqual(keyed.sent, [['cua-fixture:control', {id: 'c1', op: 'state'}]], 'forwarded once');
});

// ---- #663 verdicts -------------------------------------------------------------------------------------------------

const key = (k, target, at, extra = {}) => ({kind: 'key', key: k, target, at, ...extra});
const keysOf = (text, target, at0, gap = 2) => [...text].map((c, i) => key(c, target, at0 + i * gap));
const ok = (meta = {}) => ({ok: true, meta});
const refused = (errorName, meta = {}, message = '') => ({ok: false, errorName, message, meta});

test('a palette attempt: valid only when the request raced the palette\'s focus; held only with every key in the palette', () => {
  const text = 'abc';
  const lines = [key('k', 'keysA', 100, {meta: true}), {kind: 'palette-open', delayMs: 50, at: 101}, {kind: 'focus-call', why: 'palette', at: 151}, ...keysOf(text, 'palette', 160)];
  const press = ok({inputRoute: 3});
  const held = paletteAttempt({text, press, type: ok({receivedAt: 120, startedAt: 160, focusSettle: {reads: 3, ms: 150}}), lines});
  assert.deepEqual([held.valid, held.held, held.requestBeforeFocusMs, held.firstKeyAfterFocusMs], [true, true, 31, 9]);
  const split = paletteAttempt({text, press, type: ok({receivedAt: 120}), lines: [...lines.slice(0, 3), key('a', 'keysA', 140), ...keysOf('bc', 'palette', 160)]});
  assert.deepEqual([split.valid, split.held, split.keys], [true, false, {keysA: 1, palette: 2}]);
  const late = paletteAttempt({text, press, type: ok({receivedAt: 200}), lines});
  assert.deepEqual([late.valid, late.invalid], [false, 'the type_text request arrived after the palette took focus']);
  assert.equal(paletteAttempt({text, press, type: ok({receivedAt: 120}), lines: lines.filter(l => l.kind !== 'palette-open')}).valid, false);
  assert.deepEqual(typedKeys(lines).map(k => k.key).join(''), 'abc', 'the ⌘K\'s own key is not text');
});

test('the autofocus control holds only with no settle; route 3\'s control fails on a userIntervened after a route-3 ⌘K', () => {
  const lines = [{kind: 'focus-call', why: 'palette', at: 100}, ...keysOf('ab', 'palette', 2000)];
  assert.deepEqual(Object.values((({valid, held}) => ({valid, held}))(autofocusAttempt({text: 'ab', press: ok({inputRoute: 3}), type: ok({receivedAt: 1700}), lines}))), [true, true]);
  assert.equal(autofocusAttempt({text: 'ab', press: ok(), type: ok({receivedAt: 1700, focusSettle: {reads: 2}}), lines}).held, false);
  const attempt = type => ({press: ok({inputRoute: 3}), type});
  assert.equal(routeThreeRow([attempt(ok())]).result, 'PASS');
  assert.equal(routeThreeRow([attempt(refused('userIntervened', {}, 'Computer Use server error -10016: The user changed \'x\'. '))]).result, 'FAIL');
  assert.equal(routeThreeRow([{press: ok({inputRoute: "2'"}), type: ok()}]).result, 'NO VERDICT');
});

test('the #663 gate: its rows, NO VERDICT never PASS', () => {
  assert.equal(plainText(5), 'the q');
  assert.deepEqual(rowOf([{valid: false}], 1, 'attempts').result, 'NO VERDICT');
  assert.equal(gateResult({a: {result: 'PASS'}, b: {result: 'NO VERDICT'}}), 'NO VERDICT');
  assert.equal(gateResult({a: {result: 'FAIL'}, b: {result: 'NO VERDICT'}}), 'FAIL');
  const stopped = focusAnchorVerdict({palette: {problem: 'x'}, autofocus: {problem: 'x'}, clickReply: {problem: 'x'}, clickField: {problem: 'x'}, clickEditor: {problem: 'x'}});
  assert.deepEqual([stopped.result, Object.keys(stopped.rows)],
    ['NO VERDICT', ['palette', 'autofocusControl', 'routeThreeControl', 'clickReply', 'clickFieldControl', 'clickEditorControl']]);
  assert.ok(Object.values(stopped.rows).every(r => r.result === 'NO VERDICT'));
  const text = 'abc';
  const lines = [key('k', 'keysA', 100, {meta: true}), {kind: 'palette-open', delayMs: 50, at: 101}, {kind: 'focus-call', why: 'palette', at: 151}, ...keysOf(text, 'palette', 160)];
  const raced = {text, press: ok({inputRoute: 3}), type: ok({receivedAt: 120, focusSettle: {reads: 3, ms: 150, changed: true}}), lines};
  const late = {text, press: ok({inputRoute: 3}), type: ok({receivedAt: 1700}), lines};
  const {reply, field, editor} = clickSteps();
  const fieldByPoint = {...field, by: 'point'};
  const passed = focusAnchorVerdict({palette: {attempts: [raced, raced, raced]}, autofocus: {attempts: [late]}, clickReply: {attempts: [reply, reply, reply]},
    clickField: {attempts: [field, fieldByPoint]}, clickEditor: {attempts: [editor, editor]}, clickBold: {attempts: [editor]}});
  assert.equal(passed.result, 'PASS', JSON.stringify(passed.rows));
  assert.equal(FOCUS_ANCHOR_PLAN.minValid.palette, 3);
  assert.deepEqual(passed.measured.reply.clickPlusKeysMs, {n: 3, median: 290, max: 290});
  assert.equal(passed.measured.bold.attempts.length, 1, 'Bold measured, not judged');
  const keysInButton = {...reply, lines: [...reply.lines.slice(0, 3), key('a', 'replyButton', 1110), ...keysOf('bc', 'reply', 1260)]};
  assert.equal(focusAnchorVerdict({clickReply: {attempts: [reply, reply, keysInButton]}}).rows.clickReply.result, 'FAIL');
  // Each click path proves itself: the element clicks cannot pass the field row for a coordinate click that was refused.
  const refusedPoint = {...fieldByPoint, click: refused('screenChangedSinceScreenshot', {receivedAt: 1000})};
  assert.equal(focusAnchorVerdict({clickField: {attempts: [field, field, refusedPoint]}}).rows.clickFieldControl.result, 'FAIL');
  const noPoint = focusAnchorVerdict({clickField: {attempts: [field, field, field]}}).rows.clickFieldControl;
  assert.deepEqual([noPoint.result, noPoint.why], ['NO VERDICT', 'no held sample by point']);
});

// A click on Open reply at 1000, answered at 1025 (the Reply focused at 1120), type_text received at 1030; a click into
// Keys B; a click on the editor's text.
function clickSteps() {
  const text = 'abc';
  const reply = {text, by: 'element', click: ok({inputRoute: 1, receivedAt: 1000}), clickAnsweredAt: 1025, lines: [{kind: 'focus-call', why: 'reply-button', at: 1001},
    {kind: 'reply-open', delayMs: 120, at: 1001}, {kind: 'focus-call', why: 'reply', at: 1120}, ...keysOf(text, 'reply', 1240)],
  type: ok({receivedAt: 1030, endedAt: 1290, focusSettle: {reads: 5, ms: 200, changed: true, click: true}})};
  const field = {text, by: 'element', click: ok({receivedAt: 1000}), type: ok({receivedAt: 1030, endedAt: 1060}), lines: keysOf(text, 'keysB', 1040)};
  const editor = {text, by: 'point', click: ok({receivedAt: 1000}), type: refused('typeUnconfirmed', {receivedAt: 1030, endedAt: 1060}), lines: keysOf(text, 'editor', 1040)};
  return {reply, field, editor};
}

test('D1\'s click cells: the late move valid only when the request raced the Reply\'s focus; the controls hold only with no settle', () => {
  const {reply, field, editor} = clickSteps();
  const held = replyAttempt(reply);
  assert.deepEqual([held.valid, held.held, held.requestBeforeFocusMs, held.firstKeyAfterFocusMs, held.clickPlusKeysMs, held.firstKeyMs], [true, true, 90, 120, 290, 240]);
  const lateRequest = replyAttempt({...reply, type: ok({receivedAt: 1200})});
  assert.deepEqual([lateRequest.valid, lateRequest.invalid], [false, 'the type_text request arrived after the Reply took focus']);
  assert.equal(held.armToFocusMs, 95);
  // The bound is the click's arm's: a slow gap between the calls does not stretch it.
  const pastBound = replyAttempt({...reply, clickAnsweredAt: 1120 - REPLY_BOUND_MS - 1, type: ok({receivedAt: 1060})});
  assert.deepEqual([pastBound.valid, pastBound.invalid], [false, `the Reply took focus past the bound (${REPLY_BOUND_MS} ms after the click's arm)`]);
  assert.equal(replyAttempt({...reply, clickAnsweredAt: 1120 - REPLY_BOUND_MS}).valid, true);
  assert.equal(replyAttempt({...reply, clickAnsweredAt: null}).valid, false, 'an untimed answer');
  assert.equal(replyAttempt({...reply, click: refused('clickUnconfirmed')}).valid, false);
  assert.deepEqual(Object.values((({valid, held}) => ({valid, held}))(noArmAttempt(field, 'keysB'))), [true, true]);
  assert.equal(noArmAttempt({...field, type: ok({focusSettle: {reads: 4, ms: 160, click: true}})}, 'keysB').held, false, 'a settle on a field click is a FAIL');
  assert.equal(noArmAttempt({...field, lines: [key('a', 'keysA', 1040), ...keysOf('bc', 'keysB', 1042)]}, 'keysB').held, false);
  assert.equal(noArmAttempt(editor, 'editor').held, false, 'a field\'s readback must succeed');
  assert.equal(noArmAttempt(editor, 'editor', {typeMustSucceed: false}).held, true, 'an editor\'s need not');
  const refusal = noArmAttempt({...editor, click: refused('screenChangedSinceScreenshot')}, 'editor', {typeMustSucceed: false});
  assert.deepEqual([refusal.valid, refusal.held], [true, false], 'a refusal on an established target fails');
});

test('the click cells\' points: a node\'s frame in the screenshot\'s pixels, the editor\'s text where the observation lists it', () => {
  const shot = {screenshot: {width: 1520, height: 1280}, window: {frame: {x: 0, y: 60, width: 760, height: 640}},
    nodes: [{role: 'AXTextArea', description: 'Editor', frame: {x: 10, y: 400, width: 430, height: 22}}, {role: 'AXStaticText', frame: {x: 15, y: 403, width: 380, height: 16}}]};
  assert.deepEqual(shotPoint(shot, {x: 100, y: 160, width: 80, height: 20}), {x: 280, y: 220});
  assert.equal(shotPoint(shot, {x: 900, y: 160, width: 80, height: 20}), null, 'outside the image');
  assert.deepEqual(editorTextPoint(shot, shot.nodes[0]), {x: Math.floor((15 + 380 * 0.3) * 2), y: Math.floor((403 + 8 - 60) * 2)});
  assert.deepEqual(editorTextPoint({...shot, nodes: [shot.nodes[0]]}, shot.nodes[0]), {x: Math.floor((10 + 43) * 2), y: Math.floor((400 + 11 - 60) * 2)});
});

// ---- #664 verdicts -------------------------------------------------------------------------------------------------

test('the Space proofs and the #664 rows: each row PASS only on its expected answer and page state, NO VERDICT without its proof', () => {
  const away = {displays: [{current: 1, spaces: [{id: 1}, {id: 5}]}], pinned: {spaces: [5], inOnscreenList: false}};
  const here = {displays: [{current: 1, spaces: [{id: 1}]}], pinned: {spaces: [1], inOnscreenList: true}};
  assert.deepEqual([awayProof(away), awayProof(here), hereProof(here), hereProof(away), awayProof({displays: [{current: 1}], pinned: {spaces: [], inOnscreenList: false}})], [true, false, true, false, false]);
  const one = {selectedTab: 'tabOne'}, two = {selectedTab: 'tabTwo'}, min = {windows: [{minimized: true}]};
  const steps = {
    tabs: {selected: {answer: ok(), before: one, after: one}, dead: {answer: refused('clickUnconfirmed'), before: one, after: one},
      unselected: {answer: ok(), before: one, after: two}, back: {answer: ok(), before: two, after: one}},
    minimized: {electron: {answer: refused('windowMinimized'), before: one, after: one, infoBefore: min, infoAfter: min, restored: true},
      appKit: {answer: ok({inputRoute: 1}), stateBefore: '0', stateAfter: '1', infoBefore: min, infoAfter: min}},
    space: {infoBeforeClick: away, infoAfterTyping: away, click: {answer: refused('windowOnAnotherSpace'), before: one}, returned: one,
      typing: {answer: refused('windowOnAnotherSpace'), lines: []}, control: {answer: ok(), before: one, after: two, info: here}},
  };
  const v = spaceMinimizedVerdict(steps);
  assert.equal(v.result, 'PASS', JSON.stringify(v.rows));
  assert.equal(Object.keys(v.rows).length, 9);
  // A success with no effect where the refusal was due is a FAIL (the #664 false success).
  assert.equal(spaceMinimizedVerdict({...steps, space: {...steps.space, click: {answer: ok(), before: one}}}).rows.anotherSpaceClick.result, 'FAIL');
  assert.equal(spaceMinimizedVerdict({...steps, tabs: {...steps.tabs, dead: {answer: ok(), before: one, after: one}}}).rows.deadTab.result, 'FAIL');
  // Not proven away: the Space rows read NO VERDICT, never PASS.
  const unproven = spaceMinimizedVerdict({...steps, space: {...steps.space, infoAfterTyping: here}});
  assert.deepEqual([unproven.rows.anotherSpaceClick.result, unproven.rows.anotherSpaceTyping.result, unproven.result], ['NO VERDICT', 'NO VERDICT', 'NO VERDICT']);
  const keyed = spaceMinimizedVerdict({...steps, space: {...steps.space, typing: {answer: refused('windowOnAnotherSpace'), lines: [key('a', 'keysA', 1)]}}});
  assert.equal(keyed.rows.anotherSpaceTyping.result, 'FAIL', 'a key reaching the page');
  assert.equal(spaceMinimizedVerdict({}).result, 'NO VERDICT');
});
