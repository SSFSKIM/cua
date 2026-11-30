// The panels' device commands (rulings 1195, 1196; scripts/native-matrix/matrix-device.mjs `place` for a panel and
// `panel cancel`, through the harness's own scripts/native-matrix/panel-ax.swift, never the engine under test): a
// panel's window is found on screen by number, as the Open and Save panel service's own or as a window of the run's
// TextEdit that is not its recorded document (macOS 27 lists the panel under TextEdit's pid: pilot C-2's "textedit window
// 994"), and each write is hosted only.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {execFileSync, spawnSync} from 'node:child_process';
import {main} from '../../scripts/native-matrix/matrix-device.mjs';
import {readState, textEditDocument, writeState} from '../../scripts/repl-parity/scenes-mac.mjs';
import {MOVE_REFUSED_OFF_HOSTED} from '../../scripts/hosted-sittings/runner.mjs';
import {PANEL_SERVICE} from '../../scripts/native-matrix/alert-guard.mjs';

const rect = (x, y, width, height) => ({x, y, width, height});
// `binding`: the device's runner record bound to this VM and boot, which every write after setup needs (#560).
const HOSTED = {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin', binding: () => ({record: {kind: 'github-hosted'}, why: null, present: true})};
// TextEdit's scene: pid 300, its recorded document window 10.
const TEXTEDIT = {pid: 300, window: {number: 10}};
const DOCUMENT = {ownerPid: 300, ownerName: 'TextEdit', ownerBundleId: 'com.apple.TextEdit', layer: 0, number: 10, bounds: rect(213, 78, 507, 877)};
const CENTRED = rect(520, 162, 880, 448), STRIP = rect(80, 80, 720, 440);
const panelOf = (bounds, extra = {}) => ({ownerPid: 300, ownerName: 'TextEdit', ownerBundleId: 'com.apple.TextEdit', layer: 0, number: 994, bounds, ...extra});
const withRun = async body => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'panel-device-'));
  try { writeState(dir, {scenes: {textedit: TEXTEDIT}}); return await body(dir); } finally { fs.rmSync(dir, {recursive: true, force: true}); }
};
// The window list: the panel where the AX helper last put it.
function device({at = CENTRED, owner = {}, moveTo = STRIP, closes = true} = {}) {
  const asked = [];
  let bounds = at, open = true;
  const io = {...HOSTED,
    screen: () => ({windows: [DOCUMENT, ...(open ? [panelOf(bounds, owner)] : [])], displays: [rect(0, 0, 1920, 1080)]}),
    panelAx: args => {
      asked.push(args);
      if (args[0] === 'move') { bounds = moveTo; return {trusted: true, found: true, windows: 2, size: 0, position: 0, readBack: moveTo}; }
      if (closes) open = false;
      return {trusted: true, found: true, windows: 2, via: 'cancelButton', pressed: 0, walked: 0};
    },
    probe: () => assert.fail('the engine\'s frame probe is never asked for a panel'), sleep: async () => {}};
  return {io, asked};
}

test('place for a panel: TextEdit\'s own panel window moved by the harness\'s AX helper, the frame read back from the window list', async () => {
  await withRun(async dir => {
    for (const scene of ['openPanel', 'savePanel']) {
      const {io, asked} = device();
      const out = await main(['place', '--run', dir, '--scene', scene, '--window', '994', '--frame', '80,80,720,440'], {io});
      assert.deepEqual(asked, [['move', '300', '520,162,880,448', '80,80,720,440']], scene);
      assert.deepEqual(out.answer, {requested: STRIP, readBack: STRIP, matched: true, exitStatus: null, pid: 300, ax: {trusted: true, found: true, size: 0, position: 0, readBack: STRIP}}, scene);
    }
  });
});

test('place for a panel: the service\'s own window is one too; the recorded document, an unknown number or another app\'s window is refused', async () => {
  await withRun(async dir => {
    const service = device({owner: {ownerPid: 12, ownerName: 'Open and Save Panel Service', ownerBundleId: PANEL_SERVICE}});
    const out = await main(['place', '--run', dir, '--scene', 'openPanel', '--window', '994', '--frame', '80,80,720,440'], {io: service.io});
    assert.deepEqual([out.answer.pid, service.asked[0][1]], [12, '12']);
    const {io} = device();
    await assert.rejects(main(['place', '--run', dir, '--scene', 'openPanel', '--window', '10', '--frame', '80,80,720,440'], {io}), /no panel window/);
    await assert.rejects(main(['place', '--run', dir, '--scene', 'openPanel', '--window', '995', '--frame', '80,80,720,440'], {io}), /no panel window/);
    const other = device({owner: {ownerPid: 9, ownerName: 'Owner', ownerBundleId: 'com.example.owner'}});
    await assert.rejects(main(['place', '--run', dir, '--scene', 'openPanel', '--window', '994', '--frame', '80,80,720,440'], {io: other.io}), /no panel window/);
  });
});

test('place for a panel: a move that does not take reads back where the window stands, unmatched', async () => {
  await withRun(async dir => {
    const {io} = device({moveTo: CENTRED});
    const out = await main(['place', '--run', dir, '--scene', 'openPanel', '--window', '994', '--frame', '80,80,720,440'], {io});
    assert.deepEqual([out.answer.readBack, out.answer.matched], [CENTRED, false]);
  });
});

test('off a GitHub-hosted runner no panel is moved or cancelled: refused before anything is read or asked of the helper', async () => {
  await withRun(async dir => {
    for (const off of [{env: {}, platform: 'darwin'}, {env: HOSTED.env, platform: 'linux'}]) {
      const io = {...off, panelAx: () => assert.fail('the helper is not asked'), screen: () => assert.fail('nothing read'), state: () => assert.fail('nothing read')};
      const placed = await main(['place', '--run', dir, '--scene', 'openPanel', '--window', '994', '--frame', '80,80,720,440'], {io});
      assert.deepEqual(placed.answer, {requested: STRIP, readBack: null, matched: false, exitStatus: null, refused: MOVE_REFUSED_OFF_HOSTED});
      const cancelled = await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io});
      assert.deepEqual(cancelled.answer, {closed: false, refused: MOVE_REFUSED_OFF_HOSTED});
    }
  });
});

test('panel cancel: the known panel cancelled by AX on the device and awaited gone from the window list; one that stays reads closed false', async () => {
  await withRun(async dir => {
    const {io, asked} = device();
    const out = await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io});
    assert.deepEqual(asked, [['cancel', '300', '520,162,880,448']]);
    assert.deepEqual(out.answer, {found: true, via: 'cancelButton', pressed: 0, closed: true, state: 'closed', pid: 300});
    assert.ok(Array.isArray(out.at));
    const stuck = device({closes: false});
    assert.equal((await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io: stuck.io})).answer.closed, false);
    // A window already gone: nothing to press, and closed.
    const gone = {...io, screen: () => ({windows: [DOCUMENT]})};
    assert.deepEqual((await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io: gone})).answer, {found: false, closed: true, state: 'closed'});
  });
});

// Review finding 3: the close is grounded in the device's own reading of the window list, which tells closed, still
// open and unread apart; an unread list is never a panel gone.
test('panel state: read-only, anywhere: open, closed, or unread when the window list was not read', async () => {
  await withRun(async dir => {
    for (const where of [HOSTED, {env: {}, platform: 'darwin'}]) {
      const {io, asked} = device();
      const state = async over => (await main(['panel', 'state', '--run', dir, '--window', '994'], {io: {...io, ...where, ...over}})).answer;
      assert.deepEqual(await state({}), {state: 'open'});
      assert.deepEqual(await state({screen: () => ({windows: [DOCUMENT]})}), {state: 'closed'});
      assert.deepEqual(await state({screen: () => ({windows: null})}), {state: 'unread'});
      assert.deepEqual(await state({screen: () => { throw new Error('no list'); }}), {state: 'unread'});
      assert.deepEqual(asked, [], 'nothing asked of the helper');
    }
  });
});

test('panel cancel says which: closed, still open, or unread after the press (never closed on a list it could not read)', async () => {
  await withRun(async dir => {
    const {io} = device();
    assert.equal((await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io})).answer.state, 'closed');
    const stuck = device({closes: false});
    assert.deepEqual(Object.entries((await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io: stuck.io})).answer).filter(([k]) => ['closed', 'state'].includes(k)), [['closed', false], ['state', 'open']]);
    // The list unread after the press: unread, not closed.
    let reads = 0;
    const blind = device();
    const unread = {...blind.io, screen: () => (reads++ === 0 ? blind.io.screen() : {windows: null})};
    const out = (await main(['panel', 'cancel', '--run', dir, '--window', '994'], {io: unread})).answer;
    assert.deepEqual([out.closed, out.state], [false, 'unread']);
  });
});

// Review finding 1: a Save sheet is its own window in the window list but an AXSheet child of its document in AX. The
// helper resolves it under its parent and, since a sheet takes no size or position of its own, moves the parent so the
// sheet lands at the frame's origin; the sheet's frame is read back from the window list, and the answer says so.
test('place for a Save sheet the helper resolved as an AXSheet: the parent moved, the sheet read back, the answer naming the sheet', async () => {
  await withRun(async dir => {
    const sheet = rect(400, 120, 480, 220), landed = rect(80, 80, 480, 220);
    const {io, asked} = device({at: sheet, moveTo: landed});
    const helper = io.panelAx;
    io.panelAx = args => ({...helper(args), kind: 'sheet', parentPosition: 0, size: null, position: null});
    const out = await main(['place', '--run', dir, '--scene', 'savePanel', '--window', '994', '--frame', '80,80,720,440'], {io});
    assert.deepEqual(asked, [['move', '300', '400,120,480,220', '80,80,720,440']]);
    assert.deepEqual([out.answer.readBack, out.answer.ax.kind, out.answer.ax.parentPosition], [landed, 'sheet', 0]);
  });
});

// Ruling 1203's fallback: the frame of the element a key case's input lands on, read by the AX helper with no write.
test('panel element: the focused element\'s or the search field\'s frame read by the helper; refused off a hosted runner', async () => {
  await withRun(async dir => {
    const asked = [];
    const field = rect(560, 96, 220, 22);
    const io = {...HOSTED, screen: () => ({windows: [DOCUMENT, panelOf(rect(0, 80, 880, 448))], displays: [rect(0, 0, 1920, 1080)]}),
      panelAx: args => { asked.push(args); return {trusted: true, found: true, windows: 2, kind: 'window', element: args[3], inWindow: args[3] === 'focused' ? true : null, frame: field, walked: 9}; }};
    for (const element of ['focused', 'search']) {
      const out = await main(['panel', 'element', '--run', dir, '--window', '994', '--element', element], {io});
      assert.deepEqual(out.answer, {found: true, frame: field, inWindow: element === 'focused' ? true : null, pid: 300}, element);
    }
    assert.deepEqual(asked, [['element', '300', '0,80,880,448', 'focused'], ['element', '300', '0,80,880,448', 'search']]);
    await assert.rejects(main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'cancel'], {io}), /focused, search or name/);
    const off = {env: {}, platform: 'darwin', panelAx: () => assert.fail('the helper is not asked'), screen: () => assert.fail('nothing read')};
    assert.deepEqual((await main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'focused'], {io: off})).answer, {frame: null, refused: MOVE_REFUSED_OFF_HOSTED});
  });
});

// Review finding 2 (ruling 1203): the move writes the panel's position and nothing else; no AXSize write exists for any
// read of its size to enable.
// The review of 5da67ce0a: `empty` writes only when exactly one of the app's top-level windows lies at the bounds, the
// count on its answer; the other commands keep their first-match lookup. The review of the 1248 round: the window
// written and the windows counted come from one frame scan, so geometry moving between two scans cannot make the
// window written another than the one counted unique; the other commands make no second scan.
// Ruling 1278 (b): `caret`, TextEdit's document kept around the warm-up's typing, writes into a window's contents too,
// so it finds its one window as `empty` does; so do ruling 1292's `readings` (a read of its contents) and `close`.
test('the AX helper\'s field verbs (empty, caret, readings) and its close act only with exactly one window at the bounds, its target and its count from one scan, and say how many they found', () => {
  const source = fs.readFileSync(new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url), 'utf8');
  const verb = source.slice(source.indexOf('if fieldVerbs[args[1]] != nil {'), source.indexOf('if args[1] == "element" {'));
  const scans = [...source.matchAll(/windows\.(first|filter)\(where: atBounds\)|windows\.filter\(atBounds\)/g)].map(m => m[0]);
  assert.deepEqual(scans, ['windows.filter(atBounds)', 'windows.first(where: atBounds)'], 'one scan per verb: the field verbs\' list, or the others\' first match');
  assert.match(source, /let fieldVerbs = \["empty": 6, "caret": 6, "readings": 6\]/);
  assert.match(source, /let emptyMatches: \[AXUIElement\]\? = fieldVerbs\[args\[1\]\] != nil \|\| args\[1\] == "close" \? windows\.filter\(atBounds\) : nil/);
  assert.match(source, /let topLevel: AXUIElement\? = emptyMatches\.map \{ \$0\.first \} \?\? windows\.first\(where: atBounds\)/);
  assert.doesNotMatch(source, /near\(\$0, bounds\)[^\n]*\.count/, 'no count from a scan of its own');
  assert.match(verb, /let windowMatches = emptyMatches\?\.count \?\? 0/);
  assert.match(verb, /answer\["windowMatches"\] = windowMatches/);
  assert.match(verb, /if windowMatches == 1, let topLevel \{/, 'the walk, and so the write, only under exactly one window');
  assert.match(verb, /let field: AXUIElement\? = windowMatches == 1 && matches\.count == 1 \? matches\.first : nil/, 'every field verb writes only its one field');
});

test('the AX helper\'s move writes AXPosition alone: no write of AXSize anywhere in it; its field writes write only "" or a selection', () => {
  const source = fs.readFileSync(new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url), 'utf8');
  const writes = [...source.matchAll(/AXUIElementSetAttributeValue\(\s*\w+\s*,\s*(\w+)[^,]*,\s*([^)]+)\)/g)].map(m => [m[1], m[2].trim()]);
  // The others: `empty`'s (ruling 1229(b)), a text field's AXValue, only ever ""; and the selection `caret` makes. No
  // text of TextEdit's document is written: ruling 1292 puts it back by opening its file again.
  assert.deepEqual([...new Set(writes.map(w => w[0]))], ['kAXPositionAttribute', 'kAXSelectedTextRangeAttribute', 'kAXValueAttribute']);
  assert.deepEqual(writes.filter(w => w[0] === 'kAXValueAttribute').map(w => w[1]), ['"" as CFString']);
});

// Pilot C-4: the focused element's reading names it (role, subrole, AXIdentifier), whether or not it lies in the panel.
test('panel element focused: the focused element\'s role, subrole and identifier ride on the answer', async () => {
  await withRun(async dir => {
    const field = rect(560, 96, 220, 22);
    const io = {...HOSTED, screen: () => ({windows: [DOCUMENT, panelOf(rect(0, 80, 880, 448))], displays: [rect(0, 0, 1920, 1080)]}),
      panelAx: () => ({trusted: true, found: true, windows: 2, kind: 'window', element: 'focused', inWindow: true, frame: field, walked: 9,
        focusedElement: {role: 'AXTextField', subrole: null, identifier: 'saveAsNameTextField'}})};
    const out = await main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'focused'], {io});
    assert.deepEqual(out.answer, {found: true, frame: field, inWindow: true, pid: 300, focusedElement: {role: 'AXTextField', subrole: null, identifier: 'saveAsNameTextField'}});
  });
});

// Ruling 1214, item 2: the field's own reading (`search`, or the Save sheet's `name`) with the element hit at its centre.
test('panel element search|name: the field\'s frame and the element at its centre', async () => {
  await withRun(async dir => {
    const field = rect(560, 96, 220, 22), hit = {role: 'AXTextField', subrole: null, identifier: 'saveAsNameTextField', isField: true};
    const asked = [];
    const io = {...HOSTED, screen: () => ({windows: [DOCUMENT, panelOf(rect(0, 80, 880, 448))], displays: [rect(0, 0, 1920, 1080)]}),
      panelAx: args => { asked.push(args); return {trusted: true, found: true, windows: 2, kind: 'window', element: args[3], inWindow: null, frame: field, walked: 9, ...(args[4] === 'hit' ? {hit} : {})}; }};
    const out = await main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'name', '--with', 'hit'], {io});
    assert.deepEqual(out.answer, {found: true, frame: field, inWindow: null, pid: 300, hit});
    assert.deepEqual(asked, [['element', '300', '0,80,880,448', 'name', 'hit']]);
    // The system-wide hit-test is asked for only with `--with hit` (the post-refusal diagnostic), never by the guard's
    // plain read; `hit` is the one reading `--with` names here.
    await main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'search'], {io});
    assert.deepEqual(asked.at(-1), ['element', '300', '0,80,880,448', 'search']);
    await assert.rejects(main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'search', '--with', 'front-key'], {io}), /--with hit/);
    await assert.rejects(main(['panel', 'element', '--run', dir, '--window', '994', '--element', 'focused', '--with', 'hit'], {io}), /--with hit/);
  });
});

// ---- field-empty (ruling 1229(b)): the composing groups' emptying, the same harness write on both lanes ------------

// The user windows' fields, as the engine's emptyField finds them (./plan.mjs TEXT_FIELDS): TextEdit's document text view
// by its AXIdentifier, the Electron fixture's textarea by its aria-label.
const ELECTRON = {pid: 400, window: {number: 20}};
const FIXTURE = {ownerPid: 400, ownerName: 'cua matrix fixture', ownerBundleId: 'com.example.fixture', layer: 0, number: 20, bounds: rect(900, 78, 600, 500)};
const withScenes = async body => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'field-empty-'));
  try { writeState(dir, {scenes: {textedit: TEXTEDIT, electron: ELECTRON}}); return await body(dir); } finally { fs.rmSync(dir, {recursive: true, force: true}); }
};
const emptier = (answer = {}) => {
  const asked = [];
  const io = {...HOSTED, windows: () => [DOCUMENT, FIXTURE],
    panelAx: args => { asked.push(args); return {trusted: true, found: true, windows: 1, kind: 'window', windowMatches: 1, count: 1, walked: 12, settable: true, write: 0, readBack: 0, reads: 1, ...answer}; }};
  return {io, asked};
};

test('field-empty: the user window\'s field, found as emptyField finds it, emptied by the harness\'s AX helper and read back empty', async () => {
  await withScenes(async dir => {
    const {io, asked} = emptier();
    const out = await main(['field-empty', '--run', dir, '--scene', 'textedit'], {io});
    assert.deepEqual(asked, [['empty', '300', '213,78,507,877', 'AXTextArea', 'First Text View']]);
    assert.deepEqual(out.answer, {emptied: true, count: 1, settable: true, write: 0, readBack: 0, reads: 1});
    assert.ok(Array.isArray(out.at) && out.at.length === 2);
    await main(['field-empty', '--run', dir, '--scene', 'electron'], {io});
    assert.deepEqual(asked.at(-1), ['empty', '400', '900,78,600,500', 'AXTextArea', 'Fixture text']);
  });
});

test('field-empty: a write the field refuses, a read-back not empty, or a field that cannot be told is not emptied, with why', async () => {
  await withScenes(async dir => {
    const answerOf = async (answer, scene = 'electron') => (await main(['field-empty', '--run', dir, '--scene', scene], {io: emptier(answer).io})).answer;
    assert.deepEqual(await answerOf({settable: false, write: -25205, readBack: 3, reads: 4}),
      {emptied: false, count: 1, settable: false, write: -25205, readBack: 3, reads: 4, why: 'not-empty', reason: 'the field\'s value read back 3 characters after the write (AXError -25205)'});
    assert.deepEqual((await answerOf({write: 0, readBack: null})).reason, 'the field\'s value read back nothing after the write (AXError 0)');
    assert.deepEqual(await answerOf({count: 2, settable: null, write: null, readBack: null, reads: 0}),
      {emptied: false, count: 2, settable: null, write: null, readBack: null, reads: 0, why: 'fields-ambiguous', reason: 'Accessibility lists 2 matching fields in the window: which one is the field cannot be told'});
    assert.equal((await answerOf({count: 0, settable: null, write: null, readBack: null, reads: 0})).reason, 'Accessibility lists no matching field in the window');
    assert.deepEqual(await answerOf({found: false, kind: null, count: 0, write: null, readBack: null}), {emptied: false, why: 'no-window', reason: 'Accessibility lists no window at the scene window\'s bounds'});
    assert.deepEqual(await answerOf({trusted: false}), {emptied: false, why: 'untrusted', reason: 'the helper is not trusted for Accessibility'});
    // The review of 5da67ce0a: two of the app's windows within the bounds' tolerance, so which is the scene's cannot be told.
    assert.deepEqual(await answerOf({windowMatches: 2, count: null, settable: null, write: null, readBack: null, reads: 0}),
      {emptied: false, windowMatches: 2, why: 'windows-ambiguous', reason: 'Accessibility lists 2 of the app\'s windows at the scene window\'s bounds: which one is the scene\'s cannot be told'});
    // A scene that is not up, or a window not on screen: nothing asked of the helper.
    const none = {...HOSTED, windows: () => [DOCUMENT], panelAx: () => assert.fail('the helper is not asked')};
    assert.deepEqual((await main(['field-empty', '--run', dir, '--scene', 'electron'], {io: none})).answer, {emptied: false, why: 'window-off-screen', reason: 'window 20 is not on screen'});
    await withRun(async only => assert.deepEqual((await main(['field-empty', '--run', only, '--scene', 'electron'], {io: none})).answer, {emptied: false, why: 'scene-not-up', reason: 'the scene is not up in this run'}));
    await assert.rejects(main(['field-empty', '--run', dir, '--scene', 'finder'], {io: none}), /field-empty names a user window's scene/);
  });
});

test('field-empty off a GitHub-hosted runner: refused before anything is read or asked of the helper', async () => {
  await withScenes(async dir => {
    const off = {env: {}, platform: 'darwin', panelAx: () => assert.fail('the helper is not asked'), windows: () => assert.fail('nothing read')};
    assert.deepEqual((await main(['field-empty', '--run', dir, '--scene', 'textedit'], {io: off})).answer, {emptied: false, why: 'off-hosted', refused: MOVE_REFUSED_OFF_HOSTED});
  });
});

// ---- the warm-up's neutral path (ruling 1278 (b)): Chrome's field emptied as the others are, TextEdit's document kept --

// Chrome's typing field, the page's textarea by its aria-label, as emptyField finds it (./plan.mjs TEXT_FIELDS).
const CHROME = {pid: 500, window: {number: 30}};
const PAGE = {ownerPid: 500, ownerName: 'Google Chrome for Testing', ownerBundleId: 'com.google.chrome.for.testing', layer: 0, number: 30, bounds: rect(80, 60, 1000, 760)};
const withWebScenes = async body => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'field-warm-'));
  try { writeState(dir, {scenes: {textedit: TEXTEDIT, chrome: CHROME}}); return await body(dir); } finally { fs.rmSync(dir, {recursive: true, force: true}); }
};
const DIGEST = 'a'.repeat(64);

test('field-empty names Chrome\'s field too: the page\'s textarea by its aria-label, the same write and read-back', async () => {
  await withWebScenes(async dir => {
    const asked = [];
    const io = {...HOSTED, windows: () => [DOCUMENT, PAGE],
      panelAx: args => { asked.push(args); return {trusted: true, found: true, windows: 1, kind: 'window', windowMatches: 1, count: 1, walked: 40, settable: true, write: 0, readBack: 0, reads: 1}; }};
    const out = await main(['field-empty', '--run', dir, '--scene', 'chrome'], {io});
    assert.deepEqual(asked, [['empty', '500', '80,60,1000,760', 'AXTextArea', 'Scene notes']]);
    assert.deepEqual(out.answer, {emptied: true, count: 1, settable: true, write: 0, readBack: 0, reads: 1});
  });
});

test('field-caret: the caret put at the field\'s start by the AX helper; the field\'s length and digest kept in the run directory, never in the answer', async () => {
  await withWebScenes(async dir => {
    const asked = [];
    const helper = answer => ({...HOSTED, windows: () => [DOCUMENT, PAGE],
      panelAx: (args, options) => { asked.push([args, options ?? null]); return {trusted: true, found: true, windows: 1, kind: 'window', windowMatches: 1, count: 1, walked: 12, write: 0, caret: {location: 0, length: 0}, length: 512, digest: DIGEST, ...answer}; }});
    const out = await main(['field-caret', '--run', dir, '--scene', 'textedit'], {io: helper()});
    assert.deepEqual(asked, [[['caret', '300', '213,78,507,877', 'AXTextArea', 'First Text View'], null]]);
    assert.deepEqual(out.answer, {placed: true, count: 1, write: 0, caret: {location: 0, length: 0}, length: 512});
    assert.ok(!JSON.stringify(out).includes(DIGEST), 'the digest stays on the device');
    assert.deepEqual(JSON.parse(fs.readFileSync(join(dir, 'field-textedit.kept'), 'utf8')), {length: 512, digest: DIGEST});
    assert.equal(fs.statSync(join(dir, 'field-textedit.kept')).mode & 0o777, 0o600);
    const answerOf = async answer => (await main(['field-caret', '--run', dir, '--scene', 'textedit'], {io: helper(answer)})).answer;
    assert.deepEqual(await answerOf({write: -25200, caret: {location: 40, length: 0}}),
      {placed: false, count: 1, write: -25200, caret: {location: 40, length: 0}, length: 512, why: 'caret-elsewhere', reason: 'the caret read back at 40 (length 0) after the write (AXError -25200), not at the field\'s start'});
    assert.equal((await answerOf({length: null, digest: null})).why, 'value-unread');
    assert.equal((await answerOf({digest: 'not a digest'})).why, 'value-unread');
    assert.equal((await answerOf({count: 2, write: null, caret: null, length: null, digest: null})).why, 'fields-ambiguous');
    assert.ok(!fs.existsSync(join(dir, 'field-textedit.kept')), 'a caret not placed keeps nothing for a strip to trust');
  });
});

// Ruling 1292: TextEdit's document put back pristine, swapped so TextEdit never has no window: a pristine copy of the
// run's file, under a fresh path, opened beside the edited window in the same TextEdit and read back with the kept
// length and digest; only then the edited window closed (no save sheet, or one answered Don't Save), and the copy moved
// to its frame and recorded as the scene's, its path the scene's file.
const RTF = textEditDocument().rtf;
const COPY_AT = rect(237, 102, 507, 877);
// The scenes' device reads: TextEdit (pid 300) with its edited window 10; each open adds the next window (11, 12, ...) at
// `opensAt` (TextEdit cascades a new document), unless `opens` is false. The helper's close removes the window at its
// bounds when it is a copy or `closes`, answering `sheet` for window 10; its caret reads `caret`; its move puts the window
// at the frame asked for, or at `moveTo` when set, and reads it back there; the window list then shows it at `listedAt`
// when set. The options stay live (`options`), so a test changes them between two swaps.
function swapper(given = {}) {
  const options = {opensAt: COPY_AT, closes: true, sheet: 'none', opens: true, alive: true, closeAnswer: {}, moveTo: null, listedAt: null, caret: {}, ...given};
  const asked = [], opened = [];
  let shown = [{number: 10, bounds: DOCUMENT.bounds, onScreen: true}], clock = 0, next = 11;
  const at = text => shown.find(w => rectArg(w.bounds) === text);
  const rectOf = text => { const [x, y, width, height] = text.split(',').map(Number); return rect(x, y, width, height); };
  const sceneIo = {runningApps: () => (options.alive ? [{pid: 300, bundleId: 'com.apple.TextEdit'}] : []), appWindows: () => shown, now: () => clock, sleep: async ms => { clock += ms; },
    openApp: request => { opened.push(request); if (options.opens) shown = [...shown, {number: next++, bounds: options.opensAt, onScreen: true}]; }};
  const io = {...HOSTED, sceneIo: () => sceneIo, windows: () => shown.map(w => ({...DOCUMENT, number: w.number, bounds: w.bounds})),
    panelAx: args => {
      asked.push(args);
      const w = at(args[2]);
      if (args[0] === 'close') {
        // A copy, unedited, always closes; the edited window as `closes` says.
        if (w && (w.number !== 10 || options.closes)) shown = shown.filter(x => x !== w);
        return {trusted: true, found: Boolean(w), windows: shown.length, kind: w ? 'window' : null, windowMatches: w ? 1 : 0, pressed: w ? 0 : null, sheet: w?.number === 10 ? options.sheet : 'none', answered: null, ...(w?.number === 10 ? options.closeAnswer : {})};
      }
      if (args[0] === 'move') {
        const to = options.moveTo ?? rectOf(args[3]);
        shown = shown.map(x => (x === w ? {...x, bounds: options.listedAt ?? to} : x));
        return {trusted: true, found: true, windows: 1, kind: 'window', size: null, position: 0, readBack: to};
      }
      return {trusted: true, found: true, windows: 2, kind: 'window', windowMatches: 1, count: 1, walked: 12, write: 0, caret: {location: 0, length: 0}, length: 512, digest: DIGEST, ...options.caret};
    }};
  return {io, asked, opened, options, shown: () => shown};
}
const rectArg = b => [b.x, b.y, b.width, b.height].join(',');
const withDocument = async body => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'field-reopen-'));
  const document = join(dir, 'textedit', 'cua-scene.rtf');
  try {
    fs.mkdirSync(join(dir, 'textedit'));
    fs.writeFileSync(document, 'what the typing saved');
    writeState(dir, {scenes: {textedit: {...TEXTEDIT, app: '/System/Applications/TextEdit.app', document, window: {number: 10, bounds: DOCUMENT.bounds}}}});
    fs.writeFileSync(join(dir, 'field-textedit.kept'), `${JSON.stringify({length: 512, digest: DIGEST})}\n`, {mode: 0o600});
    return await body(dir, document);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
};
const reopenOf = async (dir, io) => (await main(['field-reopen', '--run', dir, '--scene', 'textedit'], {io})).answer;

test('field-reopen: a pristine copy under a fresh path opened beside the edited window and verified by the kept digest, then the edited window closed, the copy moved to its frame and recorded', async () => {
  await withDocument(async (dir, document) => {
    const {io, asked, opened, shown} = swapper();
    const answer = await reopenOf(dir, io);
    assert.deepEqual(answer, {restored: true, reopened: true, pressed: 0, sheet: 'none', moved: 0, count: 1, length: 512, window: {number: 11}, previous: 10});
    const copy = join(dir, 'textedit', 'reopened-1', 'cua-scene.rtf');
    assert.deepEqual(opened, [{app: '/System/Applications/TextEdit.app', files: [copy]}], 'the same file name, so the same title; no new instance');
    assert.deepEqual(asked, [['caret', '300', rectArg(COPY_AT), 'AXTextArea', 'First Text View'], ['close', '300', rectArg(DOCUMENT.bounds)], ['move', '300', rectArg(COPY_AT), rectArg(DOCUMENT.bounds)]],
      'verified at its own frame before the edited window is closed; moved only once that window is gone');
    assert.equal(fs.readFileSync(copy, 'utf8'), RTF);
    assert.equal(fs.statSync(copy).mode & 0o777, 0o600);
    assert.equal(fs.readFileSync(document, 'utf8'), 'what the typing saved', 'the edited document\'s own file is left alone');
    const recorded = readState(dir).scenes.textedit;
    assert.deepEqual([recorded.pid, recorded.document, recorded.window, recorded.reopened], [300, copy, {number: 11, bounds: DOCUMENT.bounds}, 1]);
    assert.deepEqual(shown().map(w => w.number), [11]);
    assert.ok(!JSON.stringify(answer).includes(DIGEST), 'the digest stays on the device');
  });
});

test('field-reopen: a sheet the close raised is answered Don\'t Save by the helper; one it could not answer fails closed, the copy closed again and the edited window still the scene\'s', async () => {
  await withDocument(async dir => {
    const answer = await reopenOf(dir, swapper({sheet: 'answered'}).io);
    assert.deepEqual([answer.restored, answer.sheet], [true, 'answered']);
  });
  await withDocument(async (dir, document) => {
    const {io, asked, shown} = swapper({sheet: 'unanswered', closes: false});
    const answer = await reopenOf(dir, io);
    assert.deepEqual([answer.restored, answer.why, answer.sheet, answer.pressed], [false, 'sheet-unanswered', 'unanswered', 0]);
    assert.deepEqual(asked.at(-1), ['close', '300', rectArg(COPY_AT)], 'the copy taken back');
    assert.deepEqual(shown().map(w => w.number), [10]);
    assert.deepEqual([readState(dir).scenes.textedit.window.number, readState(dir).scenes.textedit.document], [10, document]);
  });
});

test('field-reopen fails closed with why: a copy not its own text, a close not pressed or that did not take, TextEdit gone, no copy, a frame not put back', async () => {
  const run = async (options, check) => withDocument(async (dir, document) => { const d = swapper(options); await check(await reopenOf(dir, d.io), d, dir, document); });
  await run({caret: {digest: 'b'.repeat(64)}}, (a, {asked, shown}) => {
    assert.deepEqual([a.restored, a.why], [false, 'not-own-text']);
    assert.ok(!asked.some(x => x[0] === 'close' && x[2] === rectArg(DOCUMENT.bounds)), 'the edited window is never closed before the copy verifies');
    assert.deepEqual(shown().map(w => w.number), [10], 'the copy closed again');
  });
  await run({caret: {length: 500}}, a => assert.equal(a.why, 'not-own-text'));
  await run({caret: {length: null, digest: null}}, a => assert.equal(a.why, 'value-unread'));
  await run({caret: {windowMatches: 2}}, a => assert.equal(a.why, 'windows-ambiguous'));
  await run({closeAnswer: {pressed: null}, closes: false}, (a, {shown}) => {
    assert.deepEqual([a.why, a.reason], ['close-failed', 'window 10\'s close button was not pressed (no button found)']);
    assert.deepEqual(shown().map(w => w.number), [10]);
  });
  await run({closes: false}, (a, d, dir, document) => {
    assert.equal(a.why, 'still-open');
    assert.equal(readState(dir).scenes.textedit.document, document);
  });
  await run({alive: false}, a => assert.equal(a.why, 'relaunched'));
  await run({opens: false}, (a, {asked}) => { assert.equal(a.why, 'reopen-failed'); assert.deepEqual(asked, []); });
  await run({moveTo: rect(213, 78, 600, 877)}, (a, d, dir) => {
    assert.deepEqual([a.restored, a.reopened, a.why, a.window], [false, true, 'frame-changed', {number: 11}], 'a copy that became the scene\'s is named by its window');
    assert.equal(readState(dir).scenes.textedit.window.number, 11, 'the copy is the scene\'s once the edited window is gone, so a second try swaps it');
  });
  // The move read back at the frame, but the window list shows the copy elsewhere: not put back.
  await run({listedAt: rect(237, 102, 507, 877)}, (a, d, dir) => {
    assert.deepEqual([a.restored, a.reopened, a.why, a.window], [false, true, 'frame-changed', {number: 11}]);
    assert.deepEqual(readState(dir).scenes.textedit.window, {number: 11, bounds: rect(237, 102, 507, 877)}, 'recorded where the list shows it');
  });
});

// Whole-build review, Important 1: a retry after a frame not put back aims at the frame the edited window had, never at
// the frame the first copy was left at, and holds only once the window list shows its copy there.
test('field-reopen: a second try after a frame not put back places its copy at the original frame, kept on the scene\'s record', async () => {
  await withDocument(async dir => {
    const d = swapper({moveTo: rect(100, 78, 507, 877)});
    const first = await reopenOf(dir, d.io);
    assert.deepEqual([first.restored, first.why, first.window], [false, 'frame-changed', {number: 11}]);
    assert.deepEqual(readState(dir).scenes.textedit.frame, DOCUMENT.bounds, 'the frame to put back is the edited window\'s, kept for the next try');
    d.options.moveTo = null;
    const second = await reopenOf(dir, d.io);
    assert.deepEqual([second.restored, second.reopened, second.window, second.previous], [true, true, {number: 12}, 11]);
    assert.deepEqual(d.asked.at(-1), ['move', '300', rectArg(COPY_AT), rectArg(DOCUMENT.bounds)], 'moved to the original frame, not to where the first copy was left');
    assert.deepEqual(d.shown(), [{number: 12, bounds: DOCUMENT.bounds, onScreen: true}]);
    const recorded = readState(dir).scenes.textedit;
    assert.deepEqual([recorded.window, recorded.frame, recorded.reopened], [{number: 12, bounds: DOCUMENT.bounds}, DOCUMENT.bounds, 2]);
  });
});

test('field-reopen: nothing kept, another scene, the scene\'s window gone, or off a hosted runner: nothing opened', async () => {
  await withDocument(async dir => {
    const {io, opened} = swapper();
    io.sceneIo().appWindows = () => [];
    assert.equal((await reopenOf(dir, io)).why, 'window-off-screen');
    assert.deepEqual(opened, []);
  });
  await withDocument(async dir => {
    fs.rmSync(join(dir, 'field-textedit.kept'));
    const {io, asked} = swapper();
    assert.deepEqual(await reopenOf(dir, io), {restored: false, why: 'not-kept', reason: 'no field-caret answer is kept for the scene: nothing was opened'});
    assert.deepEqual(asked, []);
    await assert.rejects(main(['field-reopen', '--run', dir, '--scene', 'chrome'], {io}), /field-reopen names the textedit scene/);
    const off = {env: {}, platform: 'darwin', panelAx: () => assert.fail('the helper is not asked'), windows: () => assert.fail('nothing read'), sceneIo: () => assert.fail('nothing opened')};
    assert.deepEqual(await reopenOf(dir, off), {restored: false, why: 'off-hosted', refused: MOVE_REFUSED_OFF_HOSTED});
  });
});

// #560 (the whole-branch review's scalpel-2#9): a document opened with the venue's view size (`documentView`, the
// hosted runner's) is reopened with that view only while the venue still gives it, read again from the device's runner
// record bound to this VM and boot (venueTextEditViewOf); a record missing, replaced or of another VM or boot, or a view
// that changed, opens and writes nothing. A document without the venue's view keeps the fixture's own bytes.
test('field-reopen: the venue\'s document view is read again before the copy is written; one the record no longer gives refuses, nothing written or opened', async () => {
  const VIEW = {width: 507, height: 877};
  const withView = async body => withDocument(async (dir, document) => {
    const state = readState(dir);
    writeState(dir, {...state, scenes: {...state.scenes, textedit: {...state.scenes.textedit, documentView: {view: VIEW, from: 'venue'}}}});
    return body(dir, document);
  });
  for (const fresh of [null, {width: 600, height: 877}]) {
    await withView(async dir => {
      const d = swapper();
      d.io.sceneIo().venueTextEditView = () => fresh;
      const answer = await reopenOf(dir, d.io);
      assert.deepEqual([answer.restored, answer.why], [false, 'venue-unbound'], JSON.stringify(answer));
      assert.match(answer.reason, /^the venue's TextEdit view (is 600x877|is no longer given .*), not the one the document was opened with \(507x877\): nothing was written or opened$/);
      assert.deepEqual([d.opened, d.asked], [[], []]);
      assert.ok(!fs.existsSync(join(dir, 'textedit', 'reopened-1')), 'no copy written');
    });
  }
  await withView(async dir => {
    const d = swapper();
    d.io.sceneIo().venueTextEditView = () => ({...VIEW});
    assert.equal((await reopenOf(dir, d.io)).restored, true);
    assert.equal(fs.readFileSync(join(dir, 'textedit', 'reopened-1', 'cua-scene.rtf'), 'utf8'), textEditDocument({view: VIEW}).rtf);
  });
});

// The helper's close presses only a top-level window's own close button, found as the field verbs find their window,
// and answers a sheet the close raised by its Don't Save button alone.
test('the AX helper\'s close presses the AXCloseButton of exactly one top-level window at the bounds; a sheet it raised is answered Don\'t Save, never Save', () => {
  const source = fs.readFileSync(new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url), 'utf8');
  const close = source.slice(source.indexOf('if args[1] == "close" {'), source.indexOf('if fieldVerbs[args[1]] != nil {'));
  assert.match(close, /if windowMatches == 1, let topLevel, let raw = read\(topLevel, kAXCloseButtonAttribute\)/);
  assert.match(close, /AXUIElementPerformAction\(raw as! AXUIElement, kAXPressAction as CFString\)/);
  assert.match(close, /children\(topLevel\)\.first\(where: \{ role\(\$0\) == kAXSheetRole \}\)/);
  assert.match(close, /t == "Don't Save" \|\| t == "Don\\u\{2019\}t Save"/);
  assert.doesNotMatch(close, /"Save"|"Cancel"|"Delete"/, 'no other button of the sheet is ever pressed');
  assert.match(close, /answer\["sheet"\] = "unanswered"/);
});

// ---- ruling 1292's probe readings, recorded and never judged ---------------------------------------------------------

test('readings: the window\'s element count, one timed AXValue read and the Edit > Undo item by fixed codes, read by the AX helper; refused off a hosted runner', async () => {
  await withWebScenes(async dir => {
    const asked = [];
    const helper = answer => ({...HOSTED, windows: () => [DOCUMENT, PAGE],
      panelAx: args => { asked.push(args); return {trusted: true, found: true, windows: 1, kind: 'window', windowMatches: 1, count: 1, walked: 1210, elements: 1210, capped: false, valueMs: 3.27, valueLength: 2048,
        undo: {item: 'undo', action: 'Typing', enabled: true}, ...answer}; }});
    const out = await main(['readings', '--run', dir, '--scene', 'textedit'], {io: helper()});
    assert.deepEqual(asked, [['readings', '300', '213,78,507,877', 'AXTextArea', 'First Text View']]);
    assert.deepEqual(out.answer, {read: true, count: 1, elements: 1210, capped: false, valueMs: 3.27, valueLength: 2048, undo: {item: 'undo', action: 'Typing', enabled: true}});
    const answerOf = async answer => (await main(['readings', '--run', dir, '--scene', 'textedit'], {io: helper(answer)})).answer;
    assert.deepEqual((await answerOf({undo: {item: 'Undo Typing', action: 7, enabled: 'yes'}})).undo, {item: null, action: null, enabled: null}, 'codes alone');
    assert.deepEqual((await answerOf({valueMs: null, valueLength: null})).valueMs, null);
    assert.equal((await answerOf({trusted: false})).why, 'untrusted');
    const off = {env: {}, platform: 'darwin', panelAx: () => assert.fail('the helper is not asked'), windows: () => assert.fail('nothing read')};
    assert.deepEqual((await main(['readings', '--run', dir, '--scene', 'textedit'], {io: off})).answer, {read: false, why: 'off-hosted', refused: MOVE_REFUSED_OFF_HOSTED});
  });
});

test('the AX helper\'s readings write nothing: its block makes no AX write and names the undo item by codes alone', () => {
  const source = fs.readFileSync(new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url), 'utf8');
  const readings = source.slice(source.indexOf('if args[1] == "readings" {'), source.indexOf('answer["settable"] = NSNull()'));
  assert.ok(readings.length > 0);
  assert.doesNotMatch(readings, /AXUIElementSetAttributeValue|AXUIElementPerformAction|writeRange/);
  const undo = source.slice(source.indexOf('func undoItem()'), source.indexOf('if fieldVerbs[args[1]] != nil {'));
  assert.match(undo, /out\["item"\] = cant \? "cantUndo" : "undo"/);
  assert.match(undo, /UNDO_ACTIONS\.contains\(action\) \? action : "other"/);
  assert.doesNotMatch(undo, /out\["\w+"\] = text\b/, 'never the title itself');
});

// Compiled and run off a hosted runner (no Accessibility call is made there): close and readings refuse with exit 3 as
// every verb does, and the strip that ruling 1292 replaced is no verb any more.
const swiftc = '/usr/bin/swiftc';
test('the AX helper compiles; off a GitHub-hosted runner close and readings refuse before any Accessibility call, and strip is no verb', {skip: process.platform !== 'darwin' || !fs.existsSync(swiftc)}, () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'panel-ax-'));
  try {
    const bin = join(dir, 'panel-ax');
    execFileSync(swiftc, ['-O', new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url).pathname, '-o', bin], {stdio: ['ignore', 'pipe', 'pipe'], timeout: 300_000});
    const {RUNNER_ENVIRONMENT: _, ...env} = process.env;
    const runOf = args => spawnSync(bin, args, {env: {...env, RUNNER_ENVIRONMENT: 'self-hosted'}, encoding: 'utf8', timeout: 30_000});
    for (const args of [['close', '1', '0,0,10,10'], ['readings', '1', '0,0,10,10', 'AXTextArea', 'First Text View']]) {
      const out = runOf(args);
      assert.equal(out.status, 3, out.stderr);
      assert.match(out.stderr, new RegExp(`panel-ax ${args[0]}: refused: it runs only on a GitHub-hosted runner`));
      assert.equal(out.stdout, '');
    }
    const strip = runOf(['strip', '1', '0,0,10,10', 'AXTextArea', 'First Text View']);
    assert.equal(strip.status, 64, strip.stderr);
    assert.match(strip.stderr, /^usage: panel-ax /);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

// The whole-branch review's scalpel-2#7 (ruling 1141): the helper itself checks, at the action's boundary, that the pid
// it is given is a fixture's own process (by its bundle id: a scene app the run drives, or the Open and Save panel
// service), before any Accessibility call, the trust check included; a system prompt's process, or any other, is
// refused with exit 3 and nothing on stdout. The caller's own selection is not taken on trust.
test('the AX helper refuses a pid that is no fixture\'s process before any Accessibility call; system prompts are never fixtures', () => {
  const source = fs.readFileSync(new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url), 'utf8');
  const fixtures = /let FIXTURE_BUNDLES: Set<String> = \[([^\]]*)\]/.exec(source)?.[1];
  assert.ok(fixtures, 'the helper names the fixtures\' bundle ids');
  assert.deepEqual(fixtures.split(',').map(s => s.trim().replace(/"/g, '')).sort(),
    ['com.apple.TextEdit', 'com.apple.appkit.xpc.openAndSavePanelService', 'com.apple.finder', 'com.google.chrome.for.testing', 'io.github.ssfskim.cua.fixture.electron'].sort());
  for (const prompt of ['UserNotificationCenter', 'universalAccessAuthWarn', 'SecurityAgent', 'coreservices.uiagent']) assert.ok(!fixtures.includes(prompt), prompt);
  const check = source.indexOf('guard let owner, FIXTURE_BUNDLES.contains(owner) else');
  assert.ok(check > 0, 'the ownership check');
  assert.ok(check < source.indexOf('AXIsProcessTrusted()') && check < source.indexOf('AXUIElementCreateApplication(pid)'), 'before any Accessibility call');
  assert.ok(check > source.indexOf('if ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] != "github-hosted"'), 'after the hosted check');
});

// Compiled and run as on a hosted runner against this test's own process (no window, no fixture): refused at the
// ownership check, which comes before any Accessibility call, so nothing of Accessibility is asked here.
test('the compiled AX helper refuses a pid that is no fixture\'s process, every verb, exit 3', {skip: process.platform !== 'darwin' || !fs.existsSync(swiftc)}, () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'panel-ax-'));
  try {
    const bin = join(dir, 'panel-ax');
    execFileSync(swiftc, ['-O', new URL('../../scripts/native-matrix/panel-ax.swift', import.meta.url).pathname, '-o', bin], {stdio: ['ignore', 'pipe', 'pipe'], timeout: 300_000});
    const pid = String(process.pid);
    for (const args of [['move', pid, '0,0,10,10', '20,20,10,10'], ['cancel', pid, '0,0,10,10'], ['close', pid, '0,0,10,10'], ['raise', pid, '0,0,10,10'],
      ['empty', pid, '0,0,10,10', 'AXTextArea', 'x'], ['element', pid, '0,0,10,10', 'focused']]) {
      const out = spawnSync(bin, args, {env: {...process.env, RUNNER_ENVIRONMENT: 'github-hosted'}, encoding: 'utf8', timeout: 30_000});
      assert.equal(out.status, 3, `${args[0]}: ${out.stderr}`);
      assert.match(out.stderr, new RegExp(`^panel-ax ${args[0]}: refused: pid ${pid} is .+, not a fixture's process`));
      assert.equal(out.stdout, '');
    }
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});
