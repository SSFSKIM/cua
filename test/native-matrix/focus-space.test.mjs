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
import {FOCUS_ANCHOR_PLAN, activationAttempt, autofocusAttempt, awayProof, emojiReturnRow, twoConnectionRow, focusAnchorVerdict, gateResult, hereProof, moveAttempt, ownerRow, paletteAttempt,
  plainText, routeThreeRow, rowOf, spaceMinimizedVerdict, submitRow, typedKeys} from '../../scripts/native-matrix/focus-space-checks.mjs';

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

test('the autofocus control holds only with no settle; route 3\'s control fails on a userChanged after a route-3 ⌘K', () => {
  const lines = [{kind: 'focus-call', why: 'palette', at: 100}, ...keysOf('ab', 'palette', 2000)];
  assert.deepEqual(Object.values((({valid, held}) => ({valid, held}))(autofocusAttempt({text: 'ab', press: ok({inputRoute: 3}), type: ok({receivedAt: 1700}), lines}))), [true, true]);
  assert.equal(autofocusAttempt({text: 'ab', press: ok(), type: ok({receivedAt: 1700, focusSettle: {reads: 2}}), lines}).held, false);
  const attempt = type => ({press: ok({inputRoute: 3}), type});
  assert.equal(routeThreeRow([attempt(ok())]).result, 'PASS');
  assert.equal(routeThreeRow([attempt(refused('userIntervened', {}, 'Computer Use server error -10016: The user changed \'x\'. '))]).result, 'FAIL');
  assert.equal(routeThreeRow([{press: ok({inputRoute: "2'"}), type: ok()}]).result, 'NO VERDICT');
});

test('a move attempt: the bound is the poll\'s landing plus one interval; keys past it fail, keys queued before it are the residual', () => {
  const lines = [...keysOf('abcde', 'keysA', 1000), {kind: 'focus-call', why: 'move', at: 1010}, ...keysOf('fgh', 'keysB', 1010)];
  const watch = [{at: 990, role: 'AXTextArea'}, {at: 1020, role: 'AXTextField'}];
  const type = refused('userIntervened', {endedAt: 1016, focusChanged: {stage: 'sequence', role: 'AXTextField'}, entered: 8});
  const a = moveAttempt({type, lines, watch});
  // interval = 5 (sample) + 2 (median gap) + 10 (jitter) = 17; bound 1037; the last key in B at 1014.
  assert.deepEqual([a.valid, a.held, a.intervalMs, a.axLagMs, a.keysInB, a.keysPastBound, a.stopLagMs], [true, true, 17, 10, 3, 0, 6]);
  const tooLate = moveAttempt({type, lines: [...lines, key('z', 'keysB', 1050)], watch});
  assert.deepEqual([tooLate.held, tooLate.keysPastBound], [false, 1]);
  assert.equal(moveAttempt({type: refused('userIntervened', {endedAt: 1016, focusChanged: {stage: 'settle'}}), lines, watch}).held, false, 'a stop of another stage');
  assert.equal(moveAttempt({type: ok({endedAt: 1005}), lines, watch}).valid, false, 'the move after the last post');
  assert.equal(moveAttempt({type, lines, watch: [{at: 990, role: 'AXTextArea'}]}).valid, false, 'no landing read');
});

test('activation: valid inside the interval (with slack only for a userChanged), held only for userChanged in flight', () => {
  const lines = [...keysOf('abc', 'keysA', 1000), {kind: 'app-active', at: 1100}];
  const changed = refused('userIntervened', {startedAt: 1000, endedAt: 1090, interruption: {phase: 'inFlight'}}, 'Computer Use server error -10016: The user changed \'cua Electron Fixture\'. ');
  assert.deepEqual((({valid, held}) => [valid, held])(activationAttempt({type: changed, lines, activatedAt: 980})), [true, true]);
  const completed = activationAttempt({type: ok({startedAt: 1000, endedAt: 1200}), lines});
  assert.deepEqual([completed.valid, completed.held], [true, false], 'a success with the activation inside is a failure');
  assert.equal(activationAttempt({type: ok({startedAt: 1000, endedAt: 1090}), lines}).valid, false, 'finished before the activation');
  assert.equal(activationAttempt({type: changed, lines: [{kind: 'app-active', at: 900}]}).valid, false, 'active before the first post');
});

test('submit, owner and the gate: a refused Return with nothing logged; the owner\'s probe inside the interval; NO VERDICT never PASS', () => {
  const type = ok({startedAt: 10, endedAt: 20});
  assert.equal(submitRow({type, moved: {state: {active: 'keysB'}}, press: refused('userIntervened', {focusChanged: {stage: 'submit'}, startedAt: null}), after: []}).result, 'PASS');
  assert.equal(submitRow({type, moved: {state: {active: 'keysB'}}, press: ok({startedAt: 30}), after: [key('Enter', 'keysB', 31)]}).result, 'FAIL');
  assert.equal(submitRow({type, moved: {state: {active: 'keysA'}}, press: ok(), after: []}).result, 'NO VERDICT');
  const text = plainText(5);
  assert.equal(text, 'the q');
  const lines = keysOf(text, 'keysA', 100);
  assert.equal(ownerRow({text, type: ok({startedAt: 100, endedAt: 200}), probe: {exitStatus: 0, postedAt: 150}, lines}).result, 'PASS');
  assert.equal(ownerRow({text, type: ok({startedAt: 100, endedAt: 200}), probe: {exitStatus: 0, postedAt: 250}, lines}).result, 'NO VERDICT');
  assert.equal(ownerRow({text, type: refused('userIntervened', {startedAt: 100, endedAt: 120}), probe: {exitStatus: 0, postedAt: 110}, lines}).result, 'FAIL');
  assert.deepEqual(rowOf([{valid: false}], 1, 'attempts').result, 'NO VERDICT');
  assert.equal(gateResult({a: {result: 'PASS'}, b: {result: 'NO VERDICT'}}), 'NO VERDICT');
  assert.equal(gateResult({a: {result: 'FAIL'}, b: {result: 'NO VERDICT'}}), 'FAIL');
  // A gate whose steps all stopped reads NO VERDICT on every row but the controls that need no sample.
  const v = focusAnchorVerdict({palette: {problem: 'x'}, autofocus: {problem: 'x'}, move: {problem: 'x'}, steady: {problem: 'x'}, submit: {problem: 'x'}, submitControl: {problem: 'x'}, activation: {problem: 'x'}, owner: {problem: 'x'}});
  assert.equal(v.result, 'NO VERDICT');
  assert.ok(Object.values(v.rows).every(r => r.result === 'NO VERDICT'));
  assert.equal(FOCUS_ANCHOR_PLAN.minValid.palette, 3);
});

test('two connections: valid only with each text whole in its field and focus where the row puts it; A\'s Return lands in Keys A, or is refused when focus stayed in B', () => {
  const {a, b} = FOCUS_ANCHOR_PLAN.twoConnectionText;
  const lines = [...keysOf(a, 'keysA', 100), ...keysOf(b, 'keysB', 500)];
  const base = {typeA: ok(), typeB: ok(), lines};
  const back = {...base, focusBeforeReturn: {state: {active: 'keysA'}}};
  assert.equal(twoConnectionRow({...back, press: ok({startedAt: 900}), after: [key('Enter', 'keysA', 901)]}, {back: true}).result, 'PASS');
  assert.equal(twoConnectionRow({...back, press: refused('userIntervened', {focusChanged: {stage: 'submit'}}), after: []}, {back: true}).result, 'FAIL', 'A\'s anchor lost');
  assert.equal(twoConnectionRow({...back, lines: keysOf(a, 'keysA', 100), press: ok(), after: []}, {back: true}).result, 'NO VERDICT', 'B\'s text never landed');
  const stay = {...base, focusBeforeReturn: {state: {active: 'keysB'}}};
  assert.equal(twoConnectionRow({...stay, press: refused('userIntervened', {focusChanged: {stage: 'submit'}, startedAt: null}), after: []}, {back: false}).result, 'PASS');
  assert.equal(twoConnectionRow({...stay, press: ok({startedAt: 900}), after: [key('Enter', 'keysB', 901)]}, {back: false}).result, 'FAIL');
});

test('the emoji Return: NO VERDICT unless the text took the paste route and is in Keys A; held when the Enter lands there', () => {
  const text = FOCUS_ANCHOR_PLAN.emojiText;
  const typed = {state: {values: {keysA: text}}}, final = {state: {values: {keysA: `${text}\n`}}};
  const row = (type, press, after) => emojiReturnRow({text, type, typed, press, after, final});
  assert.equal(row(ok({inputRoute: 'paste'}), ok(), [key('Enter', 'keysA', 1)]).result, 'PASS');
  assert.equal(row(ok({inputRoute: 'paste'}), refused('userIntervened', {focusChanged: {stage: 'submit'}}), []).result, 'FAIL');
  assert.equal(row(ok({inputRoute: "2'"}), ok(), [key('Enter', 'keysA', 1)]).result, 'NO VERDICT');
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
