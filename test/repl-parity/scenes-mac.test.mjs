// The macOS scenes (scripts/repl-parity/scenes-mac.mjs; the own native engine spec, Verification system parts 2 and 5,
// Interfaces' NativeMacScenes; promoted in M1b from the M0 spike's scripts/spike/engine/scenes.mjs): four scene
// definitions with fixed states, setup and teardown steps, action targets and ten finding-elements targets each, the
// pairings of the non-interference and concurrent-use cells, and the refusal preconditions, judged on injected process,
// window and preference reads. Nothing here launches an app, reads this Mac's windows or writes its preferences.
import {spawnSync} from 'node:child_process';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  SCENE_IDS, SCENES, PAIRS, BACKGROUND_PAIRINGS, CONCURRENT_USE, CONCURRENT_USE_SHEET, userWindowFor, refusals,
  ownedProcesses, documentWindows, refusingWindows, finderFolderFiles, textEditDocument, describeScenes, FINDER_TYPING_NAME, TEXTEDIT_STYLED_LINE, TEXTEDIT_MARKDOWN_CAP,
  upScene, downScene, preflight, readState, TEXTEDIT_HOLD_MS, reactivateApp, CHROME_DISABLED_FEATURES, chromeArgs, chromeArgsProblems, chromePreferences, electronArgs, sceneCommand, exitCodeFor,
  setupSteps, teardownSteps, teardownFor, activateScene, restoreFinder, finderBaseline, RESTORE_ROUNDS, RESTORE_SETTLE_MS, fixedStateProblems, finderOwned, isSceneWindow, FINDER_FILES_MODIFIED, readPageLoaded, parse, defaultIo,
} from '../../scripts/repl-parity/scenes-mac.mjs';
import {indexOfTarget, indexOfRowCell, actionIndex, windowTitleOf} from '../../scripts/repl-parity/scenes-mac-text.mjs';
import {parseAsns, parseAppInfo, awaitOwnLaunch, stopRecorded, readFinderPreferences, writeFinderPreference, openApp, activateApp, activateProcess, enginePids, ACTIVATE_PROCESS_SCRIPT} from '../../scripts/repl-parity/scenes-mac-device.mjs';
import {isSameLaunch} from '../../scripts/accept/fixture-app.mjs';
import {readRunnerRecord, runnerRecord, venueInputMissingOf} from '../../scripts/hosted-sittings/runner.mjs';
import {FINDER_RECORD_SCHEMA, markVisibleRestored, readSavedPreferences, recordVisibleState} from '../../scripts/repl-parity/scenes-mac-finder.mjs';
import {newFinderWindows, readFinderBaseline} from '../../scripts/repl-parity/finder-baseline.mjs';
import {FIXTURE_BUNDLE_ID, FIXTURE_CONTROLS, POINTERDOWN_SWITCH} from '../../scripts/native-matrix/fixtures/electron-fixture.mjs';
import {PAGE_CONTROLS, PAGE_HTML, POINTERDOWN} from '../../scripts/native-matrix/fixtures/scene-page.mjs';

const CFT = 'com.google.chrome.for.testing', TEXTEDIT = 'com.apple.TextEdit';

test('four scenes, one per family, each with its own bundle id and a process the run owns except Finder\'s', () => {
  assert.deepEqual(SCENE_IDS, ['textedit', 'finder', 'chrome', 'electron']);
  assert.deepEqual(SCENE_IDS.map(id => SCENES[id].bundleId), [TEXTEDIT, 'com.apple.finder', CFT, FIXTURE_BUNDLE_ID]);
  assert.equal(FIXTURE_BUNDLE_ID, 'io.github.ssfskim.cua.fixture.electron');
  assert.deepEqual(SCENE_IDS.map(id => SCENES[id].process), ['run', 'system', 'run', 'run']);
  for (const id of SCENE_IDS) assert.equal(SCENES[id].id, id);
  assert.equal(new Set(SCENE_IDS.map(id => SCENES[id].family)).size, 4);
});

test('every scene has exactly ten targets with distinct ids, each findable by a name or value with its match mode, a subrole or an orientation', () => {
  for (const id of SCENE_IDS) {
    const {targets} = SCENES[id];
    assert.equal(targets.length, 10, id);
    assert.equal(new Set(targets.map(t => t.id)).size, 10, `${id}: target ids are distinct`);
    for (const t of targets) {
      assert.match(t.role, /^AX[A-Z]/, `${id}.${t.id} role`);
      assert.ok(t.name || t.value || t.subrole || t.orientation, `${id}.${t.id} has something to be found by`);
      if (t.name || t.value) assert.ok(['exact', 'prefix'].includes(t.match), `${id}.${t.id} declares how its text is matched`);
      else assert.equal(t.match, undefined, `${id}.${t.id} has no text to match`);
      assert.ok(['run', 'fixture', 'app-ui', 'system-ui'].includes(t.source), `${id}.${t.id} source`);
    }
  }
});

test('the Chrome and Electron targets are every control the harness put into the page and the fixture', () => {
  assert.deepEqual(SCENES.chrome.targets.map(t => t.name).sort(), PAGE_CONTROLS.map(c => c.name).sort());
  assert.deepEqual(SCENES.electron.targets.map(t => t.name).sort(), FIXTURE_CONTROLS.map(c => c.name).sort());
  for (const id of ['chrome', 'electron']) assert.ok(SCENES[id].targets.every(t => t.source === 'fixture'), id);
});

test('the Finder targets name run-owned files from the 200 the scene writes, and the TextEdit document is run content', () => {
  const files = finderFolderFiles();
  assert.equal(files.length, 200);
  assert.equal(new Set(files).size, 200);
  assert.ok(files.every(name => !name.includes('.')), 'no extension, so the owner\'s show-extensions setting cannot change a name');
  const fileTargets = SCENES.finder.targets.filter(t => t.source === 'run' && t.role === 'AXRow');
  assert.ok(fileTargets.length >= 6);
  for (const t of fileTargets) assert.ok(files.includes(t.name), t.name);
  assert.ok(fileTargets.some(t => t.name === files.at(-1)), 'the last file, far below the first screen, is a target');
  const doc = textEditDocument();
  assert.match(doc.rtf, /^\{\\rtf1/);
  const document = SCENES.textedit.targets.find(t => t.id === 'document');
  assert.equal(document.value, doc.lines[0]);
  assert.equal(document.match, 'prefix');
  // The window title may or may not show `.rtf` (the owner's setting): a prefix. Finder's rows are whole names: exact.
  assert.deepEqual(SCENES.textedit.targets.find(t => t.id === 'window'), {id: 'window', role: 'AXWindow', name: 'cua-scene', match: 'prefix', source: 'run'});
  assert.ok(fileTargets.every(t => t.match === 'exact'));
  assert.ok(doc.lines.length >= 60, 'long enough to need the vertical scroll bar target');
  assert.ok(doc.rtf.includes(doc.lines.at(-1)));
  // One bold line for valueMarkdown to render, and the whole text under the engine's Markdown cap, so the fetch happens.
  assert.ok(doc.rtf.includes(`{\\b ${TEXTEDIT_STYLED_LINE}}`));
  assert.equal(SCENES.textedit.fixedState.styledLine, TEXTEDIT_STYLED_LINE);
  assert.ok(doc.lines.join('\n').length <= TEXTEDIT_MARKDOWN_CAP, `${doc.lines.join('\n').length} characters`);
});

test('each scene\'s typing lands on one of its targets; Finder types into its list (type-select), never the search field', () => {
  for (const id of SCENE_IDS) {
    assert.ok(SCENES[id].targets.some(t => t.id === SCENES[id].typing.target), id);
    assert.match(SCENES[id].typing.readBack, /\S/, id);
  }
  const finder = SCENES.finder.typing;
  assert.equal(finder.mode, 'type-select');
  assert.equal(finder.text, SCENES.finder.targets.find(t => t.id === finder.target).name);
  // A long typed name (the concurrent-use cell needs a long action), a file the scene writes, matched exactly.
  assert.equal(finder.text, FINDER_TYPING_NAME);
  assert.equal(finder.text.length, 240);
  assert.ok(Buffer.byteLength(finder.text) < 255 && /^[a-z0-9-]+$/.test(finder.text), 'ASCII, no extension, inside APFS\'s name limit');
  assert.ok(finderFolderFiles().includes(finder.text));
  assert.equal(SCENES.finder.targets.find(t => t.id === finder.target).match, 'exact');
  assert.equal(finder.expectedIntervalMs, 240);
  assert.match(finder.keystroke, /--at/);
  const files = finderFolderFiles();
  assert.deepEqual([...files].sort(), files, 'the long name still sorts in place, between 149 and 151');
  assert.equal(files.indexOf(finder.text), 149);
  assert.ok(!SCENES.finder.targets.some(t => t.subrole === 'AXSearchField' || /search/i.test(t.id)), 'no search field target');
  assert.equal(SCENES.finder.targets.filter(t => t.role === 'AXRow').length, 8);
});

test('pairings: the three named pairs in both directions, never a scene with itself, every scene driven in background', () => {
  assert.deepEqual(PAIRS, [['textedit', 'finder'], ['chrome', 'textedit'], ['electron', 'finder']]);
  assert.equal(BACKGROUND_PAIRINGS.length, 6);
  for (const {driven, user} of BACKGROUND_PAIRINGS) {
    assert.notEqual(driven, user);
    assert.ok(SCENE_IDS.includes(driven) && SCENE_IDS.includes(user));
  }
  assert.deepEqual(new Set(BACKGROUND_PAIRINGS.map(p => p.driven)), new Set(SCENE_IDS));
  // The first pair named for a driven scene is its user window; acceptance 3's cell is TextEdit driven under Finder.
  assert.deepEqual(SCENE_IDS.map(userWindowFor), ['finder', 'textedit', 'textedit', 'finder']);
  assert.throws(() => userWindowFor('safari'), /unknown scene/);
});

test('concurrent use: TextEdit is the user window for Finder and Chrome; the sheet variant drives TextEdit under the Electron field', () => {
  assert.equal(CONCURRENT_USE.user, 'textedit');
  assert.deepEqual(CONCURRENT_USE.driven, ['finder', 'chrome']);
  assert.equal(CONCURRENT_USE_SHEET.driven, 'textedit');
  assert.equal(CONCURRENT_USE_SHEET.user, 'electron');
  assert.equal(CONCURRENT_USE_SHEET.userTarget, SCENES.electron.typing.target);
  assert.equal(CONCURRENT_USE.userTarget, SCENES.textedit.typing.target);
  // Ordered steps: the user window in front, then a new document, dirtied, then super+w with the keystroke posted during it.
  assert.deepEqual(CONCURRENT_USE_SHEET.setup, [{activate: 'electron'}]);
  assert.deepEqual(CONCURRENT_USE_SHEET.steps.map(step => Object.keys(step)[0]), ['pressKey', 'typeText', 'pressKey']);
  assert.deepEqual([CONCURRENT_USE_SHEET.steps[0].pressKey, CONCURRENT_USE_SHEET.steps[2].pressKey], ['super+n', 'super+w']);
  assert.match(CONCURRENT_USE_SHEET.steps[1].typeText, /\S/);
  assert.deepEqual(CONCURRENT_USE_SHEET.steps.map(step => step.keystrokeDuring === true), [false, false, true]);
  for (const cell of [CONCURRENT_USE, CONCURRENT_USE_SHEET]) for (const d of [cell.driven].flat()) assert.notEqual(d, cell.user);
});

test('refusals: a foreign Chrome for Testing or fixture process, a TextEdit, or a Finder window that is not the run\'s', () => {
  const none = refusals({running: [], finderWindows: [], owned: {pids: new Set(), finderWindow: null}});
  assert.deepEqual(none, []);
  const foreign = refusals({running: [{pid: 10, bundleId: CFT}, {pid: 11, bundleId: FIXTURE_BUNDLE_ID}, {pid: 12, bundleId: TEXTEDIT}],
    finderWindows: [{number: 77}], owned: {pids: new Set(), finderWindow: null}});
  assert.deepEqual(foreign.map(r => r.code), ['foreign_scene_process', 'foreign_scene_process', 'textedit_running', 'finder_window']);
  assert.deepEqual(foreign.map(r => r.pids ?? r.windows), [[10], [11], [12], [77]]);
  for (const r of foreign) assert.match(r.message, /\S/);
  // The run's own processes and its own Finder window are not refusals.
  const owned = refusals({running: [{pid: 10, bundleId: CFT}, {pid: 11, bundleId: FIXTURE_BUNDLE_ID}, {pid: 12, bundleId: TEXTEDIT}],
    finderWindows: [{number: 77}], owned: {pids: new Set([10, 11, 12]), finderWindow: 77}});
  assert.deepEqual(owned, []);
  // A second Finder window beside the run's is refused; so is a second instance of a scene's id.
  const second = refusals({running: [{pid: 10, bundleId: CFT}, {pid: 13, bundleId: CFT}], finderWindows: [{number: 77}, {number: 78}],
    owned: {pids: new Set([10]), finderWindow: 77}});
  assert.deepEqual(second.map(r => [r.code, r.pids ?? r.windows]), [['foreign_scene_process', [13]], ['finder_window', [78]]]);
  // Other apps (the owner's Chrome, MAWS's dev Electron) are never a scene's concern.
  assert.deepEqual(refusals({running: [{pid: 20, bundleId: 'com.google.Chrome'}, {pid: 21, bundleId: 'com.github.Electron'}], finderWindows: [], owned: {pids: new Set(), finderWindow: null}}), []);
});

// Ruling 1181: the owner keeps Finder windows open on the MacBook, which the harness may neither close nor move. The
// sitting's snapshot (finder-baseline.mjs) holds them, read for a lane naming its sitting only; the preflight counts
// only windows new since, and down finder those Finder did not have at the scene's up, by number alone.
const W = (number, x, onScreen = true) => ({number, bounds: {x, y: 80, width: 700, height: 400}, onScreen});
const SITTING = '2026-11-23T23:08:05.415Z';
test('a Finder window is new since the snapshot unless it was there by number, or reopened at the exact frame of one Finder no longer has', () => {
  const baseline = {preparedAt: SITTING, bootedAt: 'B0', takenAt: 'T0', windows: [W(5, 100), W(6, 300), W(7, 500, false)]};
  assert.deepEqual(newFinderWindows([W(5, 100), W(6, 300)], baseline), [], 'the snapshot\'s windows by number');
  assert.deepEqual(newFinderWindows([W(5, 140), W(7, 500)], baseline), [], 'by number wherever they moved; an off-screen one come on screen');
  // The owner closed 6 and reopened it: a new number at 6's saved frame is 6. A second window at that frame is new.
  assert.deepEqual(newFinderWindows([W(5, 100), W(61, 300), W(62, 300)], baseline).map(w => w.number), [62]);
  // A frame matches only a window Finder no longer has: beside 6 itself, a window at 6's frame is new.
  assert.deepEqual(newFinderWindows([W(6, 300), W(63, 300)], baseline).map(w => w.number), [63]);
  // The review's case: 5 still exists off screen (minimized, hidden, another Space), so it lends no frame, and a new
  // window at its frame (Finder's default for a never-resized window) is new.
  assert.deepEqual(newFinderWindows([W(212, 100)], baseline, [5, 212]).map(w => w.number), [212]);
  assert.deepEqual(newFinderWindows([W(64, 900)], baseline).map(w => w.number), [64]);
  assert.deepEqual(newFinderWindows([W(64, 900)], null).map(w => w.number), [64], 'no snapshot: every window counts');
});

test('the sitting\'s preflight passes the owner\'s windows of its snapshot and refuses, naming it, a window new since', async () => withRun(async run => {
  const owner = W(5, 100);
  const io = fakeDevice({windows: {736: [owner]}});
  // Before any snapshot (the goldens recorder, the matrix): the owner's window refuses as before.
  assert.deepEqual(preflight({run, io}).refusals.map(r => [r.code, r.windows]), [['finder_window', [5]]]);
  const taken = finderBaseline('take', {io, preparedAt: SITTING});
  assert.deepEqual([taken.preparedAt, taken.bootedAt, taken.windows], [SITTING, 'B0', [owner]]);
  assert.deepEqual(readFinderBaseline(io.finderBaselineFile).windows, [owner]);
  assert.throws(() => finderBaseline('take', {io}), /prepared sitting/, 'a snapshot is always a sitting\'s');
  const read = preflight({run, io, sitting: SITTING});
  assert.deepEqual([read.refusals, read.finderBaseline], [[], {takenAt: taken.takenAt}], 'the owner\'s window, there when the sitting began, is not refused');
  assert.deepEqual(preflight({run, io}).refusals.map(r => r.windows), [[5]], 'a driver naming no sitting reads no snapshot');
  const finder = await upScene('finder', {run, io, sitting: SITTING});
  assert.notEqual(finder.window.number, 5, 'the run\'s window is the new one, never the owner\'s');
  assert.deepEqual(finder.finderBefore, [5], 'the windows Finder had at up');
  // The run's window closed by its teardown, the owner's still open: down finder is down.
  io.windows[736] = io.windows[736].filter(w => w.number !== finder.window.number);
  assert.equal((await downScene('finder', {run, io})).down, true);
  // A window new since the snapshot is refused and named, the owner's still passed.
  io.windows[736].push(W(77, 400));
  const [refusal] = preflight({run, io, sitting: SITTING}).refusals;
  assert.deepEqual(refusal.windows, [77]);
  assert.match(refusal.message, /not the run's and was not there when the sitting began \(77 at 400,80 700x400\)/);
  assert.deepEqual(finderBaseline('clear', {io}), {cleared: true});
  assert.equal(readFinderBaseline(io.finderBaselineFile), null);
}));

// A snapshot binds to its sitting and its boot: a stale file (a sitting whose cleanup never ran, another sitting's, a
// snapshot from before a reboot, whose window numbers recur) excuses nothing, so every Finder window on screen refuses.
test('a stale snapshot is ignored: another sitting\'s, another boot\'s, or none taken, and every Finder window refuses', async () => withRun(async run => {
  const io = fakeDevice({windows: {736: [W(5, 100)]}});
  const none = preflight({run, io, sitting: SITTING});
  assert.deepEqual([none.refusals.map(r => r.windows), none.finderBaseline.ignored], [[[5]], 'no snapshot was taken for this sitting']);
  finderBaseline('take', {io, preparedAt: '2026-11-20T10:00:00.000Z'});
  const other = preflight({run, io, sitting: SITTING});
  assert.deepEqual(other.refusals.map(r => r.windows), [[5]]);
  assert.match(other.finderBaseline.ignored, /prepared at 2026-11-20T10:00:00.000Z, not 2026-11-23/);
  finderBaseline('take', {io, preparedAt: SITTING});
  io.bootedAt = () => 'B1';
  const rebooted = preflight({run, io, sitting: SITTING});
  assert.deepEqual(rebooted.refusals.map(r => r.windows), [[5]]);
  assert.match(rebooted.finderBaseline.ignored, /boot of B0, not this one \(B1\)/);
  io.bootedAt = () => null;
  assert.deepEqual(preflight({run, io, sitting: SITTING}).refusals.map(r => r.windows), [[5]], 'an unread boot binds nothing');
}));

// down finder judges by number alone against the windows Finder had at the scene's up: no frame excuses a window there.
test('down finder holds a window the scene\'s up did not see as left, even at the frame of an owner window that is gone or off screen', async () => withRun(async run => {
  const owner = W(5, 100), away = W(6, 300, false);
  const io = fakeDevice({windows: {736: [owner, away]}});
  finderBaseline('take', {io, preparedAt: SITTING});
  const finder = await upScene('finder', {run, io, sitting: SITTING});
  assert.deepEqual(finder.finderBefore, [5, 6]);
  // The run's window closed; the owner closed 5; a window of Finder's own came up at 5's frame, another at 6's.
  io.windows[736] = [away, W(212, 100), W(213, 300)];
  const down = await downScene('finder', {run, io});
  assert.deepEqual([down.down, down.residue], [false, [212, 213]]);
  assert.match(down.reason, /was not there when the scene came up \(212 at 100,80 700x400; 213 at 300,80 700x400\)/);
}));

// The snapshot is the sitting's, taken before the first lane: a window the first lane leaves is new to the second's.
test('the sitting\'s snapshot carried into the next lane: the first lane\'s leftover is refused, the owner\'s window is not', async () => {
  const owner = W(5, 100);
  const io = fakeDevice({windows: {736: [owner]}});
  finderBaseline('take', {io, preparedAt: SITTING});   // repl-parity prepare, before the first lane
  await withRun(async first => {
    const finder = await upScene('finder', {run: first, io, sitting: SITTING});
    // The first lane's take-down closed its window, but a window of Finder's own came up (pilot B's reopen window).
    io.windows[736] = [owner, W(212, 60)];
    const down = await downScene('finder', {run: first, io});
    assert.deepEqual([down.down, down.residue], [false, [212]]);
    assert.notEqual(finder.window.number, 212);
  });
  await withRun(async second => {
    const checked = preflight({run: second, io, sitting: SITTING});
    assert.deepEqual(checked.refusals.map(r => [r.code, r.windows]), [['finder_window', [212]]]);
    await assert.rejects(upScene('finder', {run: second, io, sitting: SITTING}), error => error.refusals?.[0]?.windows?.[0] === 212);
  });
  // On a hosted runner the snapshot holds no window on screen, so B behaves as before the ruling.
  const hosted = fakeDevice({windows: {736: [W(4, 0, false)]}});
  finderBaseline('take', {io: hosted, preparedAt: SITTING});
  hosted.windows[736].push(W(212, 60));
  await withRun(async run => assert.deepEqual(preflight({run, io: hosted, sitting: SITTING}).refusals.map(r => r.windows), [[212]]));
});

test('owned processes: a recorded pid counts only while it is the same launch', () => {
  const state = {scenes: {
    textedit: {pid: 12, at: 1000}, chrome: {pid: 10, at: 2000, page: {pid: 30, at: 2500}}, electron: {pid: 11, at: 3000},
    finder: {pid: 736, window: {number: 77}},
  }};
  const launches = {12: 1000, 10: 2000, 30: 2500, 11: 9999, 736: 1};
  const owned = ownedProcesses(state, {launchOf: pid => launches[pid] ?? null});
  assert.deepEqual([...owned.pids].sort((a, b) => a - b), [10, 12, 30]);   // 11 was reused; Finder's pid is never the run's
  assert.equal(owned.finderWindow, 77);
  assert.deepEqual(ownedProcesses({scenes: {}}, {launchOf: () => null}), {pids: new Set(), finderWindow: null});
});

test('document windows: Finder\'s menu-bar-sized phantom windows are not windows of the owner\'s', () => {
  const windows = [
    {number: 1, bounds: {x: 295, y: 149, width: 1067, height: 631}, onScreen: false},
    {number: 2, bounds: {x: 0, y: 0, width: 1512, height: 33}, onScreen: false},
    {number: 3, bounds: {x: 10, y: 10, width: 99, height: 400}, onScreen: true},
  ];
  assert.deepEqual(documentWindows(windows).map(w => w.number), [1]);
});

test('the Finder refusal counts only windows on screen: Finder\'s own off-screen document-sized window is a note, not a refusal', async () => {
  const windows = [
    {number: 184776, bounds: {x: 606, y: 52, width: 1067, height: 631}, onScreen: false},
    {number: 5, bounds: {x: 100, y: 100, width: 800, height: 600}, onScreen: true},
    {number: 6, bounds: {x: 100, y: 100, width: 800, height: 600}},
  ];
  assert.deepEqual(refusingWindows(documentWindows(windows)).map(w => w.number), [5], 'only an explicit onScreen counts');
  const io = fakeDevice({windows: {736: [windows[0]]}});
  let offOnly, withOwner;
  await withRun(async run => { offOnly = preflight({run, io}); });
  assert.deepEqual(offOnly.refusals, []);
  assert.deepEqual(offOnly.finderOffScreenWindows, [{number: 184776, bounds: windows[0].bounds}]);
  assert.match(offOnly.finderOffScreenNote, /do not refuse/);
  assert.equal(offOnly.note, undefined, 'the note is named for what it is about');
  assert.equal(offOnly.finderHidden, false);
  await withRun(async run => { withOwner = preflight({run, io: fakeDevice({windows: {736: [windows[0], windows[1]]}})}); });
  assert.deepEqual(withOwner.refusals.map(r => [r.code, r.windows]), [['finder_window', [5]]]);
});

test('describeScenes is plain data: the definitions, pairings and targets the driver reads, nothing of the device', () => {
  const described = JSON.parse(JSON.stringify(describeScenes()));
  assert.deepEqual(Object.keys(described.scenes), SCENE_IDS);
  assert.equal(described.pairings.length, 6);
  assert.equal(described.scenes.finder.fixedState.files, 200);
  assert.equal(described.scenes.chrome.app, null, 'the Chrome and Electron paths are the device\'s, given by up');
});

// ---- Device side, on injected reads: what is launched, recorded and stopped -------------------------------------------

// The harness-wide saved-preferences files of the fake devices, under one scratch directory removed at the end.
const PREFS_ROOT = fs.mkdtempSync(join(tmpdir(), 'cua-scenes-mac-prefs-'));
after(() => fs.rmSync(PREFS_ROOT, {recursive: true, force: true}));
let prefsFiles = 0;

// A device with the given running processes and windows; `open` starts a process of the launched app's bundle id.
// `preferences` are Finder's chrome keys as `defaults` reads them (null: unset); `writes` lists every write and a key
// in `stuck` ignores writes; `front` is what is frontmost ({pid, bundleId, topWindow}), set by `activateApp` to the
// activated app's process unless `activates` is false.
function fakeDevice({running = [], windows = {}, finderPid = 736, finderHidden = false, finderOpens = [{onScreen: true}],
  preferences = {ShowSidebar: null, ShowStatusBar: null, ShowPathbar: null}, stuck = [], activates = true} = {}) {
  const calls = [], launches = {}, created = [], writes = [];
  let nextPid = 500, clock = 1_000_000, nextWindow = 900;
  const io = {
    calls, running, windows, created, preferences, writes, front: null,
    savedPreferencesFile: join(PREFS_ROOT, `${prefsFiles}`, 'finder-preferences.json'), finderBaselineFile: join(PREFS_ROOT, `${prefsFiles++}`, 'finder-baseline.json'), bootedAt: () => 'B0',
    finderPreferences: () => ({...preferences}),
    writeFinderPreference: (key, value) => { writes.push([key, value]); if (!stuck.includes(key)) preferences[key] = value; },
    frontmostProcess: () => (io.front ? {pid: io.front.pid, bundleId: io.front.bundleId} : null),
    frontWindow: () => ({at: clock, frontmost: io.front ? {pid: io.front.pid, bundleId: io.front.bundleId} : null, topWindow: io.front?.topWindow ?? null}),
    enginePids: () => [],
    windowOrder: () => {
      const top = io.front?.topWindow;
      const own = (windows[finderPid] ?? []).filter(w => w.onScreen !== false).map(w => ({...w, ownerPid: finderPid}));
      if (!top) return own;
      return top.ownerPid === finderPid ? own : [top, ...own];
    },
    activateApp: app => {
      calls.push(['activate', app]);
      if (!activates) return;
      if (app.endsWith('Finder.app')) {
        const top = (windows[finderPid] ?? []).find(w => w.onScreen !== false) ?? null;
        io.front = {pid: finderPid, bundleId: 'com.apple.finder', topWindow: top && {ownerPid: finderPid, number: top.number}};
        return;
      }
      const bundleId = app.includes('Electron') ? FIXTURE_BUNDLE_ID : app.includes('TextEdit') ? TEXTEDIT : CFT;
      const p = running.find(r => r.bundleId === bundleId);
      io.front = p && {pid: p.pid, bundleId, topWindow: {ownerPid: p.pid, number: windows[p.pid]?.[0]?.number}};
    },
    // The run's folder opened again (activateScene's raise): recorded; a test that needs the raise to work sets its own.
    showFolder: (app, folder) => { calls.push(['show', app, folder]); },
    runningApps: id => running.filter(p => p.bundleId === id),
    appWindows: pid => windows[pid] ?? [],
    appWindowState: pid => ({windows: windows[pid] ?? [], hidden: pid === finderPid ? finderHidden : false}),
    finderPid: () => finderPid,
    launchOf: pid => launches[pid] ?? null,
    now: () => clock,
    sleep: async ms => { clock += ms; },
    openApp: request => {
      calls.push(['open', request]);
      // Finder's open shows the windows `finderOpens` describes (one on-screen window by default), recorded in `created`.
      if (request.app.endsWith('Finder.app')) {
        for (const {onScreen} of finderOpens) { const w = {number: nextWindow++, bounds: {x: 0, y: 0, width: 800, height: 600}, onScreen}; created.push(w); (windows[finderPid] ??= []).push(w); }
        return;
      }
      const bundleId = request.app.includes('Electron') ? FIXTURE_BUNDLE_ID : request.app.includes('TextEdit') ? TEXTEDIT : CFT;
      const pid = nextPid++;
      launches[pid] = clock;
      running.push({pid, bundleId});
      windows[pid] = [{number: nextWindow++, bounds: {x: 140, y: 100, width: 720, height: 560}, onScreen: true}];
    },
    awaitOwnLaunch: async ({bundleId, before}) => { const p = running.find(r => r.bundleId === bundleId && !before.includes(r.pid)); return {pid: p.pid, at: launches[p.pid]}; },
    stopRecorded: async record => {
      if (!record?.pid) return {stopped: [], remaining: [], skipped: 'not recorded'};
      calls.push(['stop', record.pid]);
      return {stopped: [record.pid], remaining: []};
    },
    spawnPage: async () => { const pid = nextPid++; launches[pid] = clock; return {pid, at: clock, url: 'http://127.0.0.1:4000/', port: 4000}; },
    // The scene page's load beacon as the page server records it: its port and when it came (null: not yet).
    pageLoaded: () => ({port: 4000, at: clock}),
    placeChrome: async () => ({appPath: '/cache/chrome-mac-arm64/Google Chrome for Testing.app'}),
    buildElectron: () => ({appPath: '/cache/44.9.0-abc/cua Electron Fixture.app'}),
  };
  return io;
}
const withRun = async fn => { const run = fs.mkdtempSync(join(tmpdir(), 'cua-scenes-mac-')); try { await fn(run); } finally { fs.rmSync(run, {recursive: true, force: true}); } };

test('lsappinfo output: ASNs from find, pid and bundle id from info (both formats)', () => {
  assert.deepEqual(parseAsns('ASN:0x0-0x2b02b-"Finder": ASN:0x0-0x1d01d-"Chrome":\n'), ['ASN:0x0-0x2b02b', 'ASN:0x0-0x1d01d']);
  assert.deepEqual(parseAsns(''), []);
  assert.deepEqual(parseAppInfo('"pid"=736\n"CFBundleIdentifier"="com.apple.finder"\n'), {pid: 736, bundleId: 'com.apple.finder'});
  assert.deepEqual(parseAppInfo('pid = 42 bundleID="com.apple.TextEdit"'), {pid: 42, bundleId: 'com.apple.TextEdit'});
  assert.equal(parseAppInfo('nothing'), null);
});

test('up refuses before launching anything while a refusal holds', async () => withRun(async run => {
  const io = fakeDevice({running: [{pid: 10, bundleId: CFT}]});
  await assert.rejects(upScene('electron', {run, io}), error => error.refusals?.[0]?.code === 'foreign_scene_process');
  assert.deepEqual(io.calls, []);
  assert.deepEqual(readState(run), {scenes: {}});
}));

test('up records the run\'s own launch with its window; a second up of the same scene is refused', async () => withRun(async run => {
  const io = fakeDevice();
  const record = await upScene('electron', {run, io});
  assert.equal(record.bundleId, FIXTURE_BUNDLE_ID);
  assert.equal(record.app, '/cache/44.9.0-abc/cua Electron Fixture.app');
  assert.ok(record.pid && record.at && record.window.number);
  const [, request] = io.calls[0];
  assert.equal(request.newInstance, true);
  assert.deepEqual(request.args, electronArgs({userDataDir: join(run, 'electron-user-data')}));
  assert.deepEqual(readState(run).scenes.electron, record);
  await assert.rejects(upScene('electron', {run, io}), /already up/);
  // The run's own process is not a refusal for the next scene.
  assert.deepEqual(preflight({run, io}).refusals, []);
}));

// Pilot B (run 45274556933): the vendor side's key-window reading found its recorded Electron window nowhere on screen
// while the fixture's one window stood at the venue's frame. The fixture is Chromium: like Chrome for Testing (#187), it
// can list a document-size window that is never shown ahead of the one it shows, so up records the window on screen.
test('up electron records the window the fixture shows, passing over a document-size window it lists off screen', async () => withRun(async run => {
  const io = fakeDevice(), list = io.appWindows;
  io.appWindows = pid => [{number: 41, bounds: {x: 0, y: 0, width: 800, height: 600}, onScreen: false}, ...list(pid)];
  const record = await upScene('electron', {run, io});
  assert.equal(record.window.number, 900);
}));

test('up electron takes extra switches after the fixture\'s own, kept in its record; anything else is refused before a launch', async () => withRun(async run => {
  const io = fakeDevice(), extra = ['--enable-features=SonomaAccessibilityActivationRefinements'];
  const record = await upScene('electron', {run, io, electronExtra: extra});
  const [, request] = io.calls[0];
  assert.deepEqual(request.args, [...electronArgs({userDataDir: join(run, 'electron-user-data')}), ...extra]);
  assert.deepEqual(record.extraArgs, extra);
  assert.deepEqual(readState(run).scenes.electron.extraArgs, extra);
  await withRun(async other => assert.equal((await upScene('electron', {run: other, io: fakeDevice()})).extraArgs, undefined, 'a plain up records none'));
  for (const [id, bad, why] of [['electron', ['a-path'], /takes a switch/], ['electron', ['--'], /takes a switch/], ['textedit', extra, /electron scene only/]]) {
    const idle = fakeDevice();
    await withRun(async other => assert.rejects(upScene(id, {run: other, io: idle, electronExtra: bad}), why));
    assert.deepEqual(idle.calls, [], `${id} ${bad}: nothing launched`);
  }
  // The CLI: --electron-arg repeats and keeps its order; a value that is itself a switch is taken as the value.
  const {positional, flags} = parse(['up', 'electron', '--run', '/r', '--electron-arg', '--a=1', '--electron-arg', '--b']);
  assert.deepEqual([positional, flags.run, flags['electron-arg']], [['electron'], '/r', ['--a=1', '--b']]);
  assert.deepEqual(parse(['up', 'electron', '--run', '/r']).flags['electron-arg'], []);
}));

test('up textedit records the document window only once it has been TextEdit\'s one on-screen window for TEXTEDIT_HOLD_MS', async () => withRun(async run => {
  // The window comes 1 s after the launch; TextEdit's off-screen and too-small windows do not count.
  const io = fakeDevice(), list = io.appWindows;
  let launchedAt = null;
  const open = io.openApp;
  io.openApp = request => { open(request); launchedAt = io.now(); };
  io.appWindows = pid => {
    const own = list(pid);
    if (launchedAt === null || io.now() - launchedAt < 1000) return [];
    return [...own, {number: 1, bounds: {x: 0, y: 0, width: 800, height: 500}, onScreen: false}, {number: 2, bounds: {x: 0, y: 0, width: 40, height: 40}, onScreen: true}];
  };
  const record = await upScene('textedit', {run, io});
  assert.equal(record.window.number, 900);
  assert.ok(io.now() - launchedAt >= 1000 + TEXTEDIT_HOLD_MS, `held ${io.now() - launchedAt} ms`);
}));

test('up textedit refuses, stopping its launch, when TextEdit shows a second on-screen window (its Open panel at launch), or never one alone', async () => withRun(async run => {
  // Twice on 2026-10-31 TextEdit raised its Open panel 1.3 s after the document: the record named the document while
  // the panel was in front, and the kit's guards refused (47652 vs 47653, 47685 vs 47686).
  for (const [label, second, pattern] of [
    ['the panel 1.3 s after the document', 1300, /TextEdit has 2 on-screen windows \(900, 47653\).*Open panel.*none is recorded/],
    ['the panel with the document', 0, /TextEdit has 2 on-screen windows/],
  ]) {
    const io = fakeDevice(), list = io.appWindows;
    let launchedAt = null;
    const open = io.openApp;
    io.openApp = request => { open(request); launchedAt = io.now(); };
    io.appWindows = pid => [...list(pid), ...(launchedAt !== null && io.now() - launchedAt >= second ? [{number: 47653, bounds: {x: 300, y: 200, width: 900, height: 500}, onScreen: true}] : [])];
    await assert.rejects(upScene('textedit', {run, io}), pattern, label);
    assert.deepEqual(io.calls.filter(c => c[0] === 'stop').length, 1, `${label}: the run's launch was stopped`);
    assert.deepEqual(readState(run), {scenes: {}}, label);
  }
  const io = fakeDevice();
  io.appWindows = () => [];
  await assert.rejects(upScene('textedit', {run, io}), /no on-screen window of TextEdit \(process \d+\) within 20000 ms/);
}));

test('up textedit --layout wide-page: the same document in page layout, zoomed to 200% so the page is wider than the window; any other layout or scene refuses', async () => withRun(async run => {
  const io = fakeDevice();
  const wide = await upScene('textedit', {run, io, layout: 'wide-page'});
  const rtf = fs.readFileSync(wide.document, 'utf8');
  assert.equal(wide.layout, 'wide-page');
  assert.match(rtf, /\\paperw28800\\paperh15840\\viewkind1\\viewscale200\\f0/, 'TextEdit ignores the paper width for the page view: only the zoom makes it scroll');
  assert.equal(rtf.replace('\\paperw28800\\paperh15840\\viewkind1\\viewscale200', ''), textEditDocument().rtf, 'only the layout differs');
  assert.equal(textEditDocument({layout: 'default'}).rtf, textEditDocument().rtf);
  assert.throws(() => textEditDocument({layout: 'narrow'}), /unknown TextEdit layout/);
  await assert.rejects(upScene('finder', {run, io, layout: 'wide-page'}), /textedit scene only/);
}));

// Ruling 1169's TextEdit document (scripts/hosted-sittings/venue.mjs TEXTEDIT_DOCUMENT_VIEW): on a hosted runner the
// opened RTF carries TextEdit's own saved view size, so its window opens inside the strip clear of the alerts. The
// control words change the view size only: the patched file is the original with `\viewwN\viewhN` inserted, in each
// layout, and nothing else; with no view the bytes are the mini's.
test('a view size adds TextEdit\'s own \\vieww and \\viewh (twips) to the document and nothing else, in each layout; none leaves the mini\'s bytes', () => {
  const view = {width: 480, height: 792};
  for (const layout of ['default', 'wide-page']) {
    const original = textEditDocument({layout}), patched = textEditDocument({layout, view});
    assert.ok(patched.rtf.includes('\\vieww9600\\viewh15840'), layout);
    assert.equal(patched.rtf.replace('\\vieww9600\\viewh15840', ''), original.rtf, `${layout}: only the view size is inserted`);
    assert.deepEqual(patched.lines, original.lines);
    assert.equal(textEditDocument({layout, view: null}).rtf, original.rtf, `${layout}: no view, the mini's bytes`);
  }
  assert.match(textEditDocument({layout: 'wide-page', view}).rtf, /\\viewkind1\\viewscale200\\f0/, 'the zoom that makes the page wider than the window stays');
  for (const bad of [{width: 0, height: 792}, {width: 480.5, height: 792}, {width: 480}, {width: '480', height: 792}]) {
    assert.throws(() => textEditDocument({view: bad}), /view size/, JSON.stringify(bad));
  }
});

// What the cells read of the document is its text and its attributes: native-mac's textedit tree (the text area's
// AXValue, and the engine's valueMarkdown, which renders the bold line), the matrix's text fields (plan.mjs TEXT_FIELDS:
// the selected text, the value, the description's alignment), the typing read-back and cursor-sitting's DOCUMENT_TEXT.
// AppKit's own converter renders both files to plain text (the text) and to HTML (each run's font, size and bold): equal
// outputs prove the view size changed none of what those cells read. What it does change, the window's size, is the
// venue's declared difference. textutil is a command-line tool: no window, nothing launched.
test('the patched document renders to the same text and attribute runs as the original, in each layout (AppKit\'s textutil)', {skip: process.platform !== 'darwin' && 'textutil is macOS\'s: the structural test above covers the bytes elsewhere'}, () => withRun(async run => {
  const convert = (file, to) => {
    const out = spawnSync('/usr/bin/textutil', ['-convert', to, '-stdout', file]);
    assert.equal(out.status, 0, String(out.stderr));
    return out.stdout.toString('utf8');
  };
  for (const layout of ['default', 'wide-page']) {
    const original = join(run, `${layout}.rtf`), patched = join(run, `${layout}-view.rtf`);
    fs.writeFileSync(original, textEditDocument({layout}).rtf);
    fs.writeFileSync(patched, textEditDocument({layout, view: {width: 480, height: 792}}).rtf);
    const text = convert(original, 'txt');
    assert.equal(convert(patched, 'txt'), text, `${layout}: the text`);
    assert.ok(text.startsWith(`${textEditDocument().lines[0]}\n`), `${layout}: the text is the document's`);
    const html = convert(original, 'html');
    assert.equal(convert(patched, 'html'), html, `${layout}: the attribute runs`);
    assert.match(html, new RegExp(`<b>${TEXTEDIT_STYLED_LINE}</b>`), `${layout}: the bold line is an attribute run`);
    // AppKit's reader takes the view size as a document attribute (its writer gives it back): TextEdit's to honour.
    assert.match(convert(patched, 'rtf'), /\\vieww9600\\viewh15840/);
    assert.doesNotMatch(convert(original, 'rtf'), /\\vieww/);
  }
}));

test('up textedit on a hosted runner writes the venue\'s view size into the run\'s document and records it; off a runner, the mini\'s bytes', async () => {
  await withRun(async run => {
    const io = Object.assign(fakeDevice(), {venueTextEditView: () => ({width: 480, height: 792})});
    const record = await upScene('textedit', {run, io, layout: 'wide-page'});
    assert.equal(fs.readFileSync(record.document, 'utf8'), textEditDocument({layout: 'wide-page', view: {width: 480, height: 792}}).rtf);
    assert.deepEqual(record.documentView, {view: {width: 480, height: 792}, from: 'venue'});
  });
  await withRun(async run => {
    const io = Object.assign(fakeDevice(), {venueTextEditView: () => null});
    const record = await upScene('textedit', {run, io});
    assert.equal(fs.readFileSync(record.document, 'utf8'), textEditDocument().rtf);
    assert.equal('documentView' in record, false);
  });
});

test('up of each scene: TextEdit on the run\'s document in English, Chrome on the page with its own profile, Finder on the run\'s folder', async () => withRun(async run => {
  const io = fakeDevice();
  const textedit = await upScene('textedit', {run, io});
  assert.equal(fs.readFileSync(textedit.document, 'utf8'), textEditDocument().rtf);
  assert.deepEqual(io.calls[0][1].files, [textedit.document]);
  assert.deepEqual(io.calls[0][1].args, ['-AppleLanguages', '(en)', '-ApplePersistenceIgnoreState', 'YES', '-NSRequiresOpenUntitledWindowAtLaunch', 'NO', '-NSCloseAlwaysConfirmsChanges', 'NO']);
  const chrome = await upScene('chrome', {run, io});
  assert.equal(chrome.page.url, 'http://127.0.0.1:4000/');
  assert.deepEqual(io.calls[1][1].args, chromeArgs({userDataDir: chrome.userDataDir, url: chrome.page.url}));
  assert.ok(io.calls[1][1].args.includes('--use-mock-keychain'));
  assert.ok(!io.calls[1][1].args.some(a => /accessibility/i.test(a)), 'Chrome is never told to turn accessibility on');
  // Every argument but the URL is a switch: Chrome opens any other argument as a tab, as the first sitting's
  // `-AppleLanguages (en-US)` pair did with `(en-US)` (U3).
  const args = io.calls[1][1].args;
  assert.equal(args.at(-1), chrome.page.url);
  assert.deepEqual(chromeArgsProblems(args), []);
  assert.deepEqual(chromeArgsProblems([...args.slice(0, -1), '-AppleLanguages', '(en-US)', args.at(-1)]), ['-AppleLanguages', '(en-US)'], 'the pair the first sitting passed');
  // The page is English and the Macs run in Korean: no translate bubble in the fixed state.
  assert.ok(!args.some(a => /^--(lang|accept-lang)=/.test(a)), 'no Chromium language switch: the page and the profile are the bubble guard');
  assert.ok(args.some(a => /^--disable-features=.*\bTranslate\b/.test(a)));
  // Ruling 1370: the omnibox placeholder is the same on every launch and both lanes. Chrome 155 picks "Ask Google or type
  // a URL" over "Search Google or type a URL" by AI Mode's server eligibility, fetched at startup into a profile that is
  // new each launch, so which one a golden reads raced the fetch (sitting B on H). AI Mode's kill switch, AimEnabled,
  // keeps the placeholder the one every committed chrome golden reads.
  assert.deepEqual(args.filter(a => a.startsWith('--disable-features=')), [`--disable-features=${CHROME_DISABLED_FEATURES.join(',')}`], 'one --disable-features, Chrome reads only the last');
  assert.ok(CHROME_DISABLED_FEATURES.includes('AimEnabled'));
  assert.match(PAGE_HTML, /<html lang="en" translate="no">/);
  assert.match(PAGE_HTML, /<meta name="google" content="notranslate">/);
  assert.deepEqual(JSON.parse(fs.readFileSync(join(chrome.userDataDir, 'Default', 'Preferences'), 'utf8')), chromePreferences());
  assert.equal(chromePreferences().translate.enabled, false);
  const finder = await upScene('finder', {run, io});
  assert.equal(finder.pid, 736);
  assert.deepEqual(fs.readdirSync(finder.folder).sort(), finderFolderFiles());
  assert.equal(io.calls[2][1].newInstance, undefined, 'Finder is never launched anew');
  assert.deepEqual(preflight({run, io}).refusals, [], 'the run\'s own TextEdit, Chrome and Finder window');
}));

test('up finder records the window the open created, never Finder\'s own off-screen window', async () => withRun(async run => {
  const offScreen = {number: 184776, bounds: {x: 606, y: 52, width: 1067, height: 631}, onScreen: false};
  const io = fakeDevice({windows: {736: [offScreen]}});
  const finder = await upScene('finder', {run, io});
  assert.equal(io.created.length, 1);
  assert.deepEqual(finder.window, {number: io.created[0].number, bounds: io.created[0].bounds}, 'the window the open created');
  assert.deepEqual(preflight({run, io}).refusals, []);
}));

test('up finder\'s before-set includes off-screen windows: one the open brings on screen is not the run\'s window', async () => withRun(async run => {
  const existing = {number: 184776, bounds: {x: 606, y: 52, width: 1067, height: 631}, onScreen: false};
  const io = fakeDevice({windows: {736: [existing]}});
  const open = io.openApp;
  io.openApp = request => { existing.onScreen = true; open(request); };   // the open also shows Finder's own window
  const finder = await upScene('finder', {run, io});
  assert.equal(io.created.length, 1);
  assert.equal(finder.window.number, io.created[0].number, 'the newly created window');
  assert.notEqual(finder.window.number, existing.number, 'not the flipped one');
}));

test('up finder accepts only an on-screen new window, and refuses to pick between several', async () => {
  await withRun(async run => {
    // The open's only new window is off screen: never the run's window; the wait runs out.
    const io = fakeDevice({finderOpens: [{onScreen: false}]});
    await assert.rejects(upScene('finder', {run, io}), /no new window/);
    assert.deepEqual(readState(run), {scenes: {}});
    assert.equal(readSavedPreferences(io.savedPreferencesFile), null, 'a failed up leaves no saved record: no toggle can follow it');
  });
  await withRun(async run => {
    // An off-screen window and an on-screen one appear: the on-screen one is the run's.
    const io = fakeDevice({finderOpens: [{onScreen: false}, {onScreen: true}]});
    const finder = await upScene('finder', {run, io});
    assert.equal(finder.window.number, io.created[1].number);
  });
  await withRun(async run => {
    // Two on-screen windows appear (someone opened one beside the run's): none is recorded.
    const io = fakeDevice({finderOpens: [{onScreen: true}, {onScreen: true}]});
    await assert.rejects(upScene('finder', {run, io}), /2 new windows/);
    assert.deepEqual(readState(run), {scenes: {}});
  });
});

test('a hidden Finder refuses: its windows read off screen until the run activates it', async () => {
  assert.deepEqual(refusals({running: [], finderWindows: [], finderHidden: true, owned: {pids: new Set(), finderWindow: null}}).map(r => [r.code, r.message]),
    [['finder_hidden', 'Finder is hidden; unhide it (click Finder in the Dock) and re-run']]);
  // Unreadable while Finder runs: refused too, since a hidden Finder's windows would read as off screen.
  assert.deepEqual(refusals({running: [], finderWindows: [], finderHidden: null, owned: {pids: new Set(), finderWindow: null}}).map(r => [r.code, r.message]),
    [['finder_hidden_unknown', 'could not read whether Finder is hidden; re-run, and if it persists check front-window.swift\'s NSRunningApplication read over this session']]);
  await withRun(async run => {
    const io = fakeDevice({finderHidden: null});
    assert.deepEqual(preflight({run, io}).refusals.map(r => r.code), ['finder_hidden_unknown']);
    await assert.rejects(upScene('finder', {run, io}), error => error.refusals?.[0]?.code === 'finder_hidden_unknown');
    assert.deepEqual(io.calls, [], 'nothing opened');
  });
  await withRun(async run => {
    // No Finder process at all: nothing to read, no hidden refusal (up finder then fails on its own).
    const io = fakeDevice({finderPid: null});
    assert.deepEqual(preflight({run, io}).refusals, []);
  });
  await withRun(async run => {
    const io = fakeDevice({finderHidden: true, windows: {736: [{number: 5, bounds: {x: 100, y: 100, width: 800, height: 600}, onScreen: false}]}});
    const checked = preflight({run, io});
    assert.deepEqual(checked.refusals.map(r => r.code), ['finder_hidden']);
    assert.equal(checked.finderHidden, true);
    await assert.rejects(upScene('finder', {run, io}), error => error.refusals?.[0]?.code === 'finder_hidden');
    assert.deepEqual(io.calls, [], 'nothing opened');
  });
});

test('down keeps the Finder scene while the run\'s window exists, even off screen (minimized or on another Space)', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  io.windows[736].find(w => w.number === finder.window.number).onScreen = false;
  const down = await downScene('finder', {run, io});
  assert.equal(down.down, false);
  assert.equal(down.windowOpen, true);
  assert.deepEqual(readState(run).scenes.finder, finder);
  assert.equal(exitCodeFor(down), 1);
}));

test('down stops only what the run recorded; Finder is never signalled and stays up while the run\'s window is open', async () => withRun(async run => {
  const io = fakeDevice();
  const chrome = await upScene('chrome', {run, io});
  const finder = await upScene('finder', {run, io});
  const down = await downScene('chrome', {run, io});
  assert.equal(down.down, true);
  assert.deepEqual(io.calls.filter(c => c[0] === 'stop').map(c => c[1]), [chrome.pid, chrome.page.pid]);
  const open = await downScene('finder', {run, io});
  assert.equal(open.down, false);
  assert.equal(open.windowOpen, true);
  assert.ok(readState(run).scenes.finder);
  io.windows[736] = io.windows[736].filter(w => w.number !== finder.window.number);   // the driver closed it through the engine
  assert.equal((await downScene('finder', {run, io})).down, true);
  assert.deepEqual(io.calls.filter(c => c[0] === 'stop').map(c => c[1]), [chrome.pid, chrome.page.pid], 'nothing of Finder\'s was stopped');
  assert.deepEqual(readState(run).scenes, {});
  assert.deepEqual(await downScene('electron', {run, io}), {scene: 'electron', down: true, wasUp: false});
}));

test('every Chrome launch, a restart included, gets a fresh profile under the run directory, written as the first; down removes it', async () => withRun(async run => {
  // A restart on the first launch's profile came up as a later run of it: the omnibox's placeholder changed (the
  // goldens recording of 2026-10-20), so the fixed state never matched again. Each launch is a first run instead.
  const io = fakeDevice();
  const first = await upScene('chrome', {run, io});
  assert.ok(first.userDataDir.startsWith(`${run}/`), 'the profile lives under the run directory');
  assert.deepEqual(io.calls[0][1].args, chromeArgs({userDataDir: first.userDataDir, url: first.page.url}));
  assert.deepEqual(chromeArgsProblems(io.calls[0][1].args), []);
  fs.writeFileSync(join(first.userDataDir, 'Local State'), '{"a later run": true}');   // what Chrome leaves in its profile
  const down = await downScene('chrome', {run, io});
  assert.equal(down.down, true);
  assert.equal(fs.existsSync(first.userDataDir), false, 'down removes the stopped launch\'s profile');
  io.running.splice(io.running.findIndex(p => p.pid === first.pid), 1);   // the stopped process is gone
  const again = await upScene('chrome', {run, io});
  assert.notEqual(again.userDataDir, first.userDataDir);
  assert.ok(again.userDataDir.startsWith(`${run}/`));
  assert.deepEqual(fs.readdirSync(again.userDataDir), ['Default'], 'nothing of an earlier launch: a first run again');
  assert.deepEqual(JSON.parse(fs.readFileSync(join(again.userDataDir, 'Default', 'Preferences'), 'utf8')), chromePreferences());
  assert.deepEqual(chromeArgsProblems(io.calls.at(-1)[1].args), []);
}));

test('a Chrome launch that would not stop keeps its profile and its record, so a later down finishes both', async () => withRun(async run => {
  const io = fakeDevice();
  const chrome = await upScene('chrome', {run, io});
  io.stopRecorded = async record => ({stopped: [], remaining: [record.pid]});
  assert.equal((await downScene('chrome', {run, io})).down, false);
  assert.ok(fs.existsSync(chrome.userDataDir), 'a running Chrome\'s profile is not removed under it');
  assert.ok(readState(run).scenes.chrome);
}));

test('a failed scene page start leaves no fresh Chrome profile or scene record', async () => withRun(async run => {
  const io = fakeDevice();
  io.spawnPage = async () => { throw new Error('scene page failed to start'); };
  await assert.rejects(upScene('chrome', {run, io}), /scene page failed to start/);
  assert.deepEqual(fs.readdirSync(run).filter(name => name.startsWith('chrome-user-data-')), []);
  assert.deepEqual(readState(run), {scenes: {}});
  assert.deepEqual(io.calls, [], 'Chrome was never launched');
}));

test('a Chrome launch whose window never appears stops Chrome and the page before removing its fresh profile', async () => withRun(async run => {
  const io = fakeDevice(), stop = io.stopRecorded;
  io.appWindows = () => [];
  io.stopRecorded = async record => {
    assert.equal(fs.readdirSync(run).filter(name => name.startsWith('chrome-user-data-')).length, 1, 'keep the profile until both processes stop');
    return stop(record);
  };
  await assert.rejects(upScene('chrome', {run, io}), /no new window/);
  assert.deepEqual(io.calls.filter(c => c[0] === 'stop').map(c => c[1]), [501, 500], 'Chrome and its page were stopped');
  assert.deepEqual(fs.readdirSync(run).filter(name => name.startsWith('chrome-user-data-')), []);
  assert.deepEqual(readState(run), {scenes: {}});
}));

for (const stubborn of ['chrome', 'page']) {
  test(`a failed Chrome launch keeps its profile and a recoverable record while ${stubborn} will not stop`, async () => withRun(async run => {
    const io = fakeDevice(), stop = io.stopRecorded;
    io.appWindows = () => [];
    io.stopRecorded = async record => {
      const role = io.running.some(p => p.pid === record.pid && p.bundleId === CFT) ? 'chrome' : 'page';
      if (role !== stubborn) return stop(record);
      io.calls.push(['stop', record.pid]);
      return {stopped: [], remaining: [record.pid]};
    };
    await assert.rejects(upScene('chrome', {run, io}), /no new window/);
    const record = readState(run).scenes.chrome;
    assert.ok(record, 'failed cleanup must keep a scene record for down');
    assert.equal(record.scene, 'chrome');
    assert.equal(record.bundleId, CFT);
    assert.equal(record.at, io.launchOf(record.pid));
    assert.equal(record.page.at, io.launchOf(record.page.pid));
    assert.ok(fs.existsSync(record.userDataDir), 'do not remove the profile until both processes are confirmed stopped');
    await assert.rejects(upScene('chrome', {run, io}), /already up/, 'a retry cannot orphan the retained profile');
    io.stopRecorded = stop;
    assert.equal((await downScene('chrome', {run, io})).down, true);
    assert.equal(fs.existsSync(record.userDataDir), false);
    assert.deepEqual(readState(run), {scenes: {}});
  }));
}

for (const capture of ['ambiguous', 'unreadable']) {
  test(`a Chrome ${capture} launch capture keeps its profile and recovery record until every browser is gone, without signalling them`, async () => withRun(async run => {
    const io = fakeDevice(), open = io.openApp, launch = io.launchOf, exited = new Set(), signalled = [];
    // Two matching processes appear together, or the browser's launch time cannot be read: neither identifies an owner.
    if (capture === 'ambiguous') io.openApp = request => { open(request); open(request); };
    io.launchOf = pid => exited.has(pid) || (capture === 'unreadable' && io.running.some(p => p.pid === pid && p.bundleId === CFT)) ? null : launch(pid);
    io.awaitOwnLaunch = options => awaitOwnLaunch({...options, apps: io.runningApps, launch: io.launchOf, boundMs: 0});
    io.stopRecorded = record => stopRecorded(record, {
      sameLaunch: r => isSameLaunch(r, {launchOf: io.launchOf}),
      quit: async pids => {
        signalled.push(...pids);
        for (const pid of pids) exited.add(pid);
        return {quit: pids, remaining: []};
      },
    });
    await assert.rejects(upScene('chrome', {run, io}), capture === 'ambiguous' ? /2 new .* processes appeared/ : /no .* process appeared/);
    assert.equal(fs.readdirSync(run).filter(name => name.startsWith('chrome-user-data-')).length, 1, 'an unidentified browser may still be using the profile');
    const record = readState(run).scenes.chrome;
    assert.ok(record, 'the failed launch must remain recoverable by a later down');
    assert.equal(record.pid, undefined, 'no browser has been identified as the run\'s');
    assert.equal(record.at, undefined);
    assert.deepEqual(signalled, [record.page.pid], 'only the page has a recorded launch to stop');
    await assert.rejects(upScene('chrome', {run, io}), /already up/, 'a retry cannot orphan the retained profile');
    // Losing one ambiguous candidate must not turn the survivor into an owned process on a later down.
    while (io.running.length) {
      const down = await downScene('chrome', {run, io});
      assert.equal(down.down, false);
      assert.equal(exitCodeFor(down), 1);
      assert.deepEqual(down.stopped.remaining, io.running.map(p => p.pid));
      assert.deepEqual(readState(run).scenes.chrome, record);
      assert.ok(fs.existsSync(record.userDataDir));
      assert.deepEqual(signalled, [record.page.pid], 'unidentified browsers are never signalled');
      io.running.pop();   // the owner quits a browser; only absence can release the profile
    }
    assert.equal((await downScene('chrome', {run, io})).down, true);
    assert.equal(fs.existsSync(record.userDataDir), false);
    assert.deepEqual(readState(run), {scenes: {}});
    assert.deepEqual(signalled, [record.page.pid]);
  }));
}

test('up chrome returns only once the page has reported its load to its own server, and records when', async () => withRun(async run => {
  const io = fakeDevice(), polls = [];
  // The beacon comes 1.5 s after the window: a stale report of an earlier page (another port) does not count.
  let windowAt = null;
  io.pageLoaded = () => {
    windowAt ??= io.now();
    polls.push(io.now());
    if (io.now() - windowAt < 1500) return io.now() - windowAt < 500 ? null : {port: 3999, at: 1};
    return {port: 4000, at: io.now()};
  };
  const record = await upScene('chrome', {run, io});
  assert.ok(polls.length > 2, 'polled until the report came');
  assert.ok(polls.at(-1) - polls[0] >= 1500, 'not before the beacon');
  assert.equal(record.page.loadedAt, polls.at(-1));
  assert.ok(record.window, 'the window was there first');
  assert.ok(readState(run).scenes.chrome, 'the scene is up once the page has loaded');
}));

test('up chrome refuses when the page never reports its load within the bound, stopping Chrome and the page before removing the profile', async () => withRun(async run => {
  const io = fakeDevice(), stop = io.stopRecorded;
  let first = null;
  io.pageLoaded = () => { first ??= io.now(); return null; };
  io.stopRecorded = async record => {
    assert.equal(fs.readdirSync(run).filter(name => name.startsWith('chrome-user-data-')).length, 1, 'keep the profile until both processes stop');
    return stop(record);
  };
  await assert.rejects(upScene('chrome', {run, io}), /scene page did not report its load within 15000 ms/);
  assert.ok(io.now() - first >= 15_000 && io.now() - first < 16_000, 'bounded');
  const chrome = io.running.find(p => p.bundleId === CFT);
  assert.deepEqual(io.calls.filter(c => c[0] === 'stop').map(c => c[1]), [chrome.pid, 500], 'Chrome and its page were stopped');
  assert.deepEqual(fs.readdirSync(run).filter(name => name.startsWith('chrome-user-data-')), []);
  assert.deepEqual(readState(run), {scenes: {}});
  // A Chrome that will not stop keeps its record and profile for down, as any failed up does.
  const io2 = fakeDevice();
  io2.pageLoaded = () => null;
  io2.stopRecorded = async record => ({stopped: [], remaining: [record.pid]});
  await withRun(async run2 => {
    await assert.rejects(upScene('chrome', {run: run2, io: io2}), /did not report its load/);
    const kept = readState(run2).scenes.chrome;
    assert.ok(kept && fs.existsSync(kept.userDataDir));
  });
}));

test('the scene page\'s load report is read from the run directory, matched to its server\'s port', () => withRun(async run => {
  assert.equal(readPageLoaded(run), null);
  fs.writeFileSync(join(run, 'chrome-page-loaded.json'), JSON.stringify({port: 4000, at: 5}));
  assert.deepEqual(readPageLoaded(run), {port: 4000, at: 5});
}));

test('Chrome\'s fixed state needs the page\'s tree filled: the sitting\'s first capture (no control values yet) is refused, the filled one passes', () => {
  // The M1b.5 sitting kept a fixed state whose heading, checkbox and radio buttons had no value yet (they filled seconds
  // later, so every restart differed from it in exactly those lines).
  const early = JSON.parse(fs.readFileSync(new URL('../../docs/doperpowers/research/2026-10-18-own-native-engine/m1b/goldens-run/goldens/chrome/skyshot.json', import.meta.url), 'utf8'));
  const filled = JSON.parse(fs.readFileSync(new URL('../native-goldens/chrome/skyshot.json', import.meta.url), 'utf8'));
  const problems = fixedStateProblems('chrome', early, {});
  assert.deepEqual(problems.map(p => p.code), ['page_filling']);
  assert.deepEqual(problems[0].controls, ['heading', 'option', 'modeA', 'modeB']);
  assert.deepEqual(fixedStateProblems('chrome', filled, {}), []);
  // No web area of the page yet (Chrome's own UI only) is the same problem.
  assert.deepEqual(fixedStateProblems('chrome', {...filled, nodes: filled.nodes.filter(n => n.role !== 'AXWebArea')}, {}).map(p => p.code), ['page_filling']);
  assert.deepEqual(fixedStateProblems('chrome', {nodes: []}, {}).map(p => p.code), ['page_filling']);
  // A clicked checkbox still carries a value: the state after an action passes.
  const clicked = {...filled, nodes: filled.nodes.map(n => (n.role === 'AXCheckBox' ? {...n, value: 1} : n))};
  assert.deepEqual(fixedStateProblems('chrome', clicked, {}), []);
});

test('stopRecorded signals only a pid that is still the recorded launch', async () => {
  const quit = [];
  const q = async pids => { quit.push(...pids); return {quit: pids, remaining: []}; };
  assert.deepEqual(await stopRecorded({pid: 5, at: 1}, {sameLaunch: () => false, quit: q}), {stopped: [], remaining: [], skipped: 'gone or no longer the run\'s launch'});
  assert.deepEqual(await stopRecorded(null, {quit: q}), {stopped: [], remaining: [], skipped: 'not recorded'});
  assert.deepEqual(quit, []);
  assert.deepEqual(await stopRecorded({pid: 5, at: 1}, {sameLaunch: () => true, quit: q}), {stopped: [5], remaining: []});
});

test('the device command runs the CLI in the harness checkout with every argument quoted', () => {
  assert.equal(sceneCommand(['up', 'chrome', '--run', '/tmp/run dir'], {checkout: '/c'}), "cd /c && node scripts/repl-parity/scenes-mac.mjs 'up' 'chrome' '--run' '/tmp/run dir'");
  assert.match(sceneCommand(['describe']), /^cd \$HOME\/Developer\/GitHub\/cua-parity && node scripts\/repl-parity\/scenes-mac\.mjs 'describe'$/);
});

test('a launch whose window never comes is stopped again and nothing is recorded', async () => withRun(async run => {
  const io = fakeDevice();
  const open = io.openApp;
  io.openApp = request => { open(request); for (const pid of Object.keys(io.windows)) if (pid !== '736') io.windows[pid] = []; };
  await assert.rejects(upScene('electron', {run, io}), /no new window/);
  assert.deepEqual(io.calls.filter(c => c[0] === 'stop').map(c => c[1]), [io.running[0].pid]);
  assert.deepEqual(readState(run), {scenes: {}});
}));

test('the CLI exits 1 on a refusal and when down leaves a scene up', () => {
  assert.equal(exitCodeFor({refusals: [{code: 'finder_window'}]}), 1);
  assert.equal(exitCodeFor({refusals: []}), 0);
  assert.equal(exitCodeFor({scene: 'finder', down: false, windowOpen: true}), 1);
  assert.equal(exitCodeFor({down: false, scenes: []}), 1);
  assert.equal(exitCodeFor({scene: 'chrome', down: true}), 0);
  assert.equal(exitCodeFor(undefined), 0);
  // M1b: an activation that did not bring the run's process to the front, and Finder preferences left changed.
  assert.equal(exitCodeFor({scene: 'finder', ok: false, reason: 'x'}), 1);
  assert.equal(exitCodeFor({scene: 'finder', ok: true}), 0);
  assert.equal(exitCodeFor({preferences: {restored: false, wrote: [], remaining: ['ShowSidebar']}}), 1);
  assert.equal(exitCodeFor({preferences: {restored: true, wrote: [], remaining: []}}), 0);
});

// ---- M1b: what the goldens recorder and the harnesses drive -----------------------------------------------------------

const golden = scene => fs.readFileSync(new URL(`../native-goldens/${scene}/vendor.txt`, import.meta.url), 'utf8');
const FINDER = 'com.apple.finder';

test('Finder\'s fixed state: list view, no row selected, every file\'s date fixed, and none of the chrome that shows what the run does not own', () => {
  assert.deepEqual(SCENES.finder.fixedState, {folder: 'cua-scene-finder', files: 200, modified: FINDER_FILES_MODIFIED, view: 'list', selection: null, chrome: {sidebar: false, statusBar: false, pathBar: false}, windows: 1});
  // Far enough in the past that Finder prints an absolute date, never "Today" or "Yesterday" and a time of the sitting.
  assert.ok(Date.parse(FINDER_FILES_MODIFIED) < Date.parse('2026-10-01T00:00:00Z'));
});

test('up finder gives every file of the run\'s folder the fixed modification and access time, so the date column is the same in every recording', async () => withRun(async run => {
  const io = fakeDevice();
  const record = await upScene('finder', {run, io});
  const names = fs.readdirSync(record.folder);
  assert.equal(names.length, 200);
  const expected = Date.parse(FINDER_FILES_MODIFIED);
  for (const name of names) {
    const {mtimeMs, atimeMs} = fs.statSync(join(record.folder, name));
    assert.equal(mtimeMs, expected, name);
    assert.equal(atimeMs, expected, name);
  }
}));

test('each scene names its window by a title prefix, as the front-window checks compare the header, and the committed goldens\' headers match', () => {
  for (const id of SCENE_IDS) {
    assert.match(SCENES[id].window.title, /\S/, id);
    assert.equal(isSceneWindow(golden(id), id), true, id);
  }
  assert.equal(windowTitleOf('Window: "cua scene page", App: Google Chrome for Testing.\n0 x'), 'cua scene page');
  assert.equal(windowTitleOf('no header'), null);
  assert.equal(isSceneWindow('Window: "Recents", App: Finder.\n', 'finder'), false);
  assert.equal(isSceneWindow(golden('chrome'), 'electron'), false);
});

// An observation text's tree, read off its tab depths: the element `levels` above `index`, and an element with its
// descendants (the lines after it deeper than it).
const treeLines = ax => String(ax).split('\n').map(line => /^(\t*)(\d+) /.exec(line)).filter(Boolean).map(m => ({depth: m[1].length, index: Number(m[2])}));
function ancestorOf(ax, index, levels) {
  const lines = treeLines(ax), i = lines.findIndex(l => l.index === index), depth = lines[i].depth - levels;
  for (let j = i - 1; j >= 0; j--) if (lines[j].depth === depth) return lines[j].index;
  return null;
}
function subtreeOf(ax, index) {
  const lines = treeLines(ax), i = lines.findIndex(l => l.index === index), out = new Set([index]);
  for (let j = i + 1; j < lines.length && lines[j].depth > lines[i].depth; j++) out.add(lines[j].index);
  return out;
}

test('the action targets resolve on the vendor\'s own text of each fixed state; Finder\'s is a cell of row 005, never its name', () => {
  assert.deepEqual(Object.fromEntries(SCENE_IDS.map(id => [id, SCENES[id].action.click])),
    {textedit: 'cua scene document', finder: {rowCellOf: 'scene-file-005'}, chrome: 'Scene option', electron: 'Fixture button'});
  for (const id of SCENE_IDS) assert.notEqual(actionIndex(golden(id), SCENES[id].action), null, id);
  // Finder's lies inside row 005 (the line two levels above its name field) and outside the cell that holds the name: a
  // click on the name of a selected row would start a rename. (The indexes are the committed recording's, so they are
  // located through the tree, not pinned.)
  const finder = golden('finder'), nameField = indexOfTarget(finder, 'scene-file-005');
  assert.notEqual(nameField, null);
  const row = subtreeOf(finder, ancestorOf(finder, nameField, 2)), nameCell = subtreeOf(finder, ancestorOf(finder, nameField, 1));
  const target = actionIndex(finder, SCENES.finder.action);
  assert.ok(row.has(target) && !nameCell.has(target), `target ${target}`);
  // Which the check tells apart: row 006's cell, after row 005's name as well, is not in row 005.
  assert.equal(row.has(indexOfRowCell(finder, 'scene-file-006')), false);
  assert.equal(indexOfRowCell(golden('finder'), 'scene-file-404'), null);
  // A part is matched whole: a longer name that begins with the target is not it.
  assert.equal(indexOfTarget('0 checkbox Scene options\n1 checkbox Scene option, Value: 0', 'Scene option'), 1);
  assert.equal(indexOfTarget('0 button Apply', 'Scene option'), null);
});

test('setup: Finder in front, list view, nothing selected, the owner\'s visible chrome recorded, then each part hidden by observation, every key guarded', () => {
  const record = {pid: 736, bundleId: FINDER, window: {number: 901}};
  const guard = {pid: 736, bundleId: FINDER, window: 901};
  // The keys do not say what the window draws (the closing hold, macOS 27), so the steps are the same whatever the
  // preferences: each part is toggled on the device only while its window still shows it.
  for (const preferences of [{}, {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, {ShowSidebar: false, ShowStatusBar: false, ShowPathbar: false}]) {
    assert.deepEqual(setupSteps('finder', record, preferences), [
      {activate: 'finder'},
      {pressKey: 'super+2', guard},
      {pressKey: 'alt+super+a', guard},
      {visibleState: 'record', guard},
      {chrome: 'sidebar', shown: false, guard},
      {chrome: 'statusBar', shown: false, guard},
      {chrome: 'pathBar', shown: false, guard},
      {finderFrame: {x: 80, y: 80, width: 920, height: 520}},
    ]);
  }
  for (const id of ['textedit', 'chrome', 'electron']) assert.deepEqual(setupSteps(id, {pid: 5, bundleId: SCENES[id].bundleId}), [], `${id} comes up in its fixed state`);
});
// Ruling 1169: on a GitHub-hosted runner the device's runner record names the venue setup chose clear of the alerts;
// every scene brought up there is launched at its frame (Chrome's switches, the fixture's bounds, Finder's pin), with no
// Accessibility write but Finder's existing probe. Off a runner (no record) each scene keeps its own frame.
test('up on a hosted runner launches each scene at the venue\'s frame and records it; off a runner each keeps its own', async () => {
  const venue = {chrome: {x: 22, y: 60, width: 800, height: 760}, electron: {x: 102, y: 100, width: 720, height: 560}, finder: {x: 22, y: 80, width: 800, height: 520}};
  await withRun(async run => {
    const io = Object.assign(fakeDevice(), {venueFrames: () => venue});
    const chrome = await upScene('chrome', {run, io});
    const chromeLaunch = io.calls[0][1];
    assert.ok(chromeLaunch.args.includes('--window-position=22,60') && chromeLaunch.args.includes('--window-size=800,760'), JSON.stringify(chromeLaunch.args));
    assert.deepEqual(chromeLaunch.args, chromeArgs({userDataDir: chrome.userDataDir, url: chrome.page.url, placement: venue.chrome}));
    assert.deepEqual(chrome.launchFrame, {frame: venue.chrome, from: 'venue'});
    const electron = await upScene('electron', {run, io});
    assert.deepEqual(io.calls.at(-1)[1].args, electronArgs({userDataDir: join(run, 'electron-user-data'), placement: venue.electron}));
    assert.ok(io.calls.at(-1)[1].args.includes('--cua-fixture-bounds=102,100,720,560'));
    assert.deepEqual(electron.launchFrame, {frame: venue.electron, from: 'venue'});
    const finder = await upScene('finder', {run, io});
    assert.deepEqual(finder.setup.at(-1), {finderFrame: venue.finder});
    assert.deepEqual(finder.setup, setupSteps('finder', finder, {finderFrame: venue.finder}));
  });
  await withRun(async run => {
    const io = Object.assign(fakeDevice(), {venueFrames: () => null});
    const chrome = await upScene('chrome', {run, io});
    assert.ok(io.calls.at(-1)[1].args.includes('--window-size=1000,760'));
    assert.deepEqual(chrome.launchFrame, {frame: SCENES.chrome.placement, from: 'scene'});
    assert.deepEqual((await upScene('finder', {run, io})).setup.at(-1), {finderFrame: {x: 80, y: 80, width: 920, height: 520}});
  });
});
// The default io reads the venue from the device's own runner record (../hosted-sittings/runner.mjs), under $HOME, with
// nothing injected: a real `up` on a runner and on the mini (no record) alike.
// A record that attests a GitHub-hosted runner, as setup writes it (../../scripts/hosted-sittings/runner.mjs runnerRecord).
const attestedRecord = venue => runnerRecord({RUNNER_ENVIRONMENT: 'github-hosted', ImageOS: 'macos26', ImageVersion: '1', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1'},
  {install: {home: '/Users/runner/Library/Application Support/cua', release: 'r1'}, engine: {bundle: '/e/cua Engine.app', build: 'b', engineVersion: '0.3.0'},
    vm: {id: 'v', platformUuid: 'u', bootedAt: '2026-11-23T00:00:00.000Z'}, venue});
// The machine attestedRecord names: its platform UUID and boot time.
const RECORDED_VM = {platformUuid: 'u', bootedAt: '2026-11-23T00:00:00.000Z'};
test('the default io reads the venue from the runner record under $HOME, only one attesting a hosted runner; with none, each scene keeps its own frame and TextEdit the mini\'s bytes', async () => {
  const home = fs.mkdtempSync(join(tmpdir(), 'scenes-home-')), saved = process.env.HOME;
  process.env.HOME = home;
  try {
    assert.equal('venueFrames' in fakeDevice(), false, 'the double leaves the venue to the default io');
    const HOSTED_DEVICE = {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin'};
    await withRun(async run => {
      const io = Object.assign(defaultIo(HOSTED_DEVICE), fakeDevice());
      assert.equal(io.venueFrames(), null, 'no runner record: no venue');
      assert.equal(io.venueTextEditView(), null, 'no runner record: the mini\'s document');
      assert.deepEqual((await upScene('electron', {run, io})).launchFrame, {frame: SCENES.electron.placement, from: 'scene'});
    });
    const electron = {x: 102, y: 100, width: 720, height: 560}, venue = {frames: {electron}, textEditDocument: {view: {width: 480, height: 792}}};
    fs.mkdirSync(join(home, '.local/share/cua-hosted'), {recursive: true});
    // Unattested (a hand-made record, say on the mini): no venue, the mini's document byte for byte.
    fs.writeFileSync(join(home, '.local/share/cua-hosted/runner.json'), JSON.stringify({venue}));
    await withRun(async run => {
      const io = Object.assign(defaultIo(HOSTED_DEVICE), fakeDevice());
      assert.deepEqual([io.venueFrames(), io.venueTextEditView()], [null, null]);
      assert.equal(fs.readFileSync((await upScene('textedit', {run, io})).document, 'utf8'), textEditDocument().rtf);
    });
    fs.writeFileSync(join(home, '.local/share/cua-hosted/runner.json'), JSON.stringify(attestedRecord(venue)));
    // An attested record on a device whose own environment is not a hosted runner's (the mini's sshd session): no venue,
    // the mini's frames and document byte for byte.
    await withRun(async run => {
      const io = Object.assign(defaultIo({env: {}, platform: 'darwin'}), fakeDevice());
      assert.deepEqual([io.venueFrames(), io.venueTextEditView()], [null, null]);
      assert.equal(fs.readFileSync((await upScene('textedit', {run, io})).document, 'utf8'), textEditDocument().rtf);
      assert.deepEqual((await upScene('electron', {run, io})).launchFrame, {frame: SCENES.electron.placement, from: 'scene'});
    });
    await withRun(async run => {
      const io = Object.assign(defaultIo({...HOSTED_DEVICE, vm: () => RECORDED_VM}), fakeDevice());
      assert.deepEqual(io.venueFrames(), {electron});
      assert.deepEqual(io.venueTextEditView(), {width: 480, height: 792});
      assert.deepEqual((await upScene('electron', {run, io})).launchFrame, {frame: electron, from: 'venue'});
    });
  } finally {
    process.env.HOME = saved;
    fs.rmSync(home, {recursive: true, force: true});
  }
});
// #560: a record is the venue's only on the machine and the boot it names (runner.mjs boundVenue). A record copied,
// restored or left over (another VM, the same VM booted again, or a machine whose identity cannot be read) gives no
// venue: TextEdit's document keeps the mini's bytes, every scene its own frame, and nothing is written under $HOME
// (TextEdit's preferences, its saved state: only setup writes those, before any record exists).
// $HOME's files and their bytes.
const filesUnder = dir => Object.fromEntries(fs.readdirSync(dir, {recursive: true}).filter(name => fs.statSync(join(dir, name)).isFile()).sort()
  .map(name => [name, fs.readFileSync(join(dir, name), 'utf8')]));
// TextEdit's state on the machine, seeded: its container's preferences and its saved application state.
const SEEDED_TEXTEDIT = {
  [join('Library', 'Containers', 'com.apple.TextEdit', 'Data', 'Library', 'Preferences', 'com.apple.TextEdit.plist')]: 'sentinel preferences',
  [join('Library', 'Saved Application State', 'com.apple.TextEdit.savedState', 'data.data')]: 'sentinel saved state',
};
async function upAgainstRecord(vm) {
  const home = fs.mkdtempSync(join(tmpdir(), 'scenes-home-')), saved = process.env.HOME;
  const frames = {electron: {x: 102, y: 100, width: 720, height: 560}, finder: {x: 22, y: 80, width: 800, height: 520}};
  const venue = {frames, textEditDocument: {view: {width: 480, height: 792}}, inputSources: {missing: ['com.apple.inputmethod.Korean.2SetKorean']}};
  const at = {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin', vm};
  let seen;
  process.env.HOME = home;
  try {
    for (const [path, text] of Object.entries(SEEDED_TEXTEDIT)) { fs.mkdirSync(join(home, path, '..'), {recursive: true}); fs.writeFileSync(join(home, path), text); }
    fs.mkdirSync(join(home, '.local/share/cua-hosted'), {recursive: true});
    fs.writeFileSync(join(home, '.local/share/cua-hosted/runner.json'), JSON.stringify(attestedRecord(venue)));
    const before = filesUnder(home);
    await withRun(async run => {
      const io = Object.assign(defaultIo(at), fakeDevice());
      const textedit = await upScene('textedit', {run, io}), electron = await upScene('electron', {run, io}), finder = await upScene('finder', {run, io});
      seen = {frames, read: [io.venueFrames(), io.venueTextEditView(), venueInputMissingOf(readRunnerRecord(home), at)],
        rtf: fs.readFileSync(textedit.document, 'utf8'), documentView: textedit.documentView ?? null,
        electron: electron.launchFrame, finder: finder.setup.at(-1), homeUnchanged: JSON.stringify(filesUnder(home)) === JSON.stringify(before), seeded: Object.keys(before)};
    });
  } finally {
    process.env.HOME = saved;
    fs.rmSync(home, {recursive: true, force: true});
  }
  return seen;
}
function assertRefused(seen) {
  assert.deepEqual(seen.read, [null, null, null], 'no venue: frames, view and input sources alike');
  assert.equal(seen.rtf, textEditDocument().rtf, 'no RTF view: the mini\'s document byte for byte');
  assert.equal(seen.documentView, null);
  assert.deepEqual(seen.electron, {frame: SCENES.electron.placement, from: 'scene'}, 'no move to a venue frame');
  assert.deepEqual(seen.finder, {finderFrame: {x: 80, y: 80, width: 920, height: 520}}, 'Finder pinned at its own frame');
  assert.ok(seen.homeUnchanged, 'TextEdit\'s preferences and saved state as seeded, nothing added under $HOME');
  for (const path of Object.keys(SEEDED_TEXTEDIT)) assert.ok(seen.seeded.includes(path), path);
}
test('#560: a record from another VM (another platform UUID) gives no venue, and nothing is written', async () => {
  assertRefused(await upAgainstRecord(() => ({...RECORDED_VM, platformUuid: 'another'})));
});
test('#560: a record from another boot of the same VM (another boot time) gives no venue, and nothing is written', async () => {
  assertRefused(await upAgainstRecord(() => ({...RECORDED_VM, bootedAt: '2026-11-24T00:00:00.000Z'})));
});
test('#560: a machine whose identity cannot be read (vmIdentity null) gives no venue, and nothing is written', async () => {
  assertRefused(await upAgainstRecord(() => null));
});
test('#560: the record of this machine and this boot gives its venue: the view, the frames, the input sources; nothing written under $HOME', async () => {
  const seen = await upAgainstRecord(() => ({...RECORDED_VM}));
  assert.deepEqual(seen.read, [seen.frames, {width: 480, height: 792}, ['com.apple.inputmethod.Korean.2SetKorean']]);
  assert.equal(seen.rtf, textEditDocument({view: {width: 480, height: 792}}).rtf);
  assert.deepEqual(seen.documentView, {view: {width: 480, height: 792}, from: 'venue'});
  assert.deepEqual(seen.electron, {frame: seen.frames.electron, from: 'venue'});
  assert.deepEqual(seen.finder, {finderFrame: seen.frames.finder});
  assert.ok(seen.homeUnchanged, 'TextEdit\'s preferences and saved state as seeded, nothing added under $HOME');
});
// Ruling 1168's pointerdown variants (the matrix's MATRIX_SCENE_ARGS) come up at the venue's frames as the shared
// scenes do: the variant is a page or a switch beside the frame, never instead of it.
test('the matrix\'s pointerdown variants come up at the venue\'s frames: Chrome\'s page and the fixture\'s switch beside its bounds', async () => {
  const venue = {chrome: {x: 22, y: 60, width: 800, height: 760}, electron: {x: 102, y: 100, width: 720, height: 560}};
  await withRun(async run => {
    const io = Object.assign(fakeDevice(), {venueFrames: () => venue});
    const chrome = await upScene('chrome', {run, io, page: POINTERDOWN.variant});
    assert.ok(io.calls[0][1].args.includes('--window-size=800,760') && io.calls[0][1].args.includes('--window-position=22,60'));
    assert.deepEqual(chrome.launchFrame, {frame: venue.chrome, from: 'venue'});
    const electron = await upScene('electron', {run, io, electronExtra: [POINTERDOWN_SWITCH]});
    assert.deepEqual(io.calls.at(-1)[1].args, ['--cua-fixture-user-data=' + join(run, 'electron-user-data'), '--cua-fixture-bounds=102,100,720,560', '--cua-fixture-focus', POINTERDOWN_SWITCH]);
    assert.deepEqual([electron.launchFrame, electron.extraArgs], [{frame: venue.electron, from: 'venue'}, [POINTERDOWN_SWITCH]]);
  });
});
test('teardown: Finder in front, each part brought back by observation to the owner\'s saved visible state, then the run\'s window closed', () => {
  const record = {pid: 736, bundleId: FINDER, window: {number: 901}};
  const guard = {pid: 736, bundleId: FINDER, window: 901};
  assert.deepEqual(teardownSteps('finder', record, {visible: {sidebar: true, statusBar: true, pathBar: false}}), [
    {activate: 'finder'},
    {chrome: 'sidebar', shown: true, guard},
    {chrome: 'statusBar', shown: true, guard},
    {chrome: 'pathBar', shown: false, guard},
    {visibleState: 'restored'},
    {pressKey: 'super+w', closes: 'window', guard},
  ]);
  // No visible state saved (a run that died before its setup observed): nothing was toggled, nothing is toggled back.
  assert.deepEqual(teardownSteps('finder', record, {visible: null}).map(s => s.pressKey ?? 'activate'), ['activate', 'super+w']);
  for (const id of ['textedit', 'chrome', 'electron']) assert.deepEqual(teardownSteps(id, {pid: 5}), []);
});
test('up finder saves the owner\'s preferences once, before the run\'s first toggle, and hands the driver its setup', async () => withRun(async run => {
  const io = fakeDevice({preferences: {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null}});
  const record = await upScene('finder', {run, io});
  assert.deepEqual(record.preferences, {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null});
  assert.deepEqual(record.setup, setupSteps('finder', record));
  assert.deepEqual(readSavedPreferences(io.savedPreferencesFile).saved, {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null});
  assert.equal(record.savedPreferences.kept, false);
  assert.equal('macosMajor' in record, false, 'no macOS version is read: the window, not a table, says what it shows');
  assert.deepEqual(io.writes, [], 'up writes no preference: the driver\'s toggles change them');
  // The driver hid both (Finder wrote the keys), closed the window without toggling back, and the run comes up again.
  Object.assign(io.preferences, {ShowSidebar: false, ShowStatusBar: false});
  io.windows[736] = [];
  await downScene('finder', {run, io});
  Object.assign(io.preferences, {ShowSidebar: false, ShowStatusBar: false});   // a later toggle, before a second up
  fs.mkdirSync(join(io.savedPreferencesFile, '..'), {recursive: true});
  fs.writeFileSync(io.savedPreferencesFile, JSON.stringify({saved: {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null}, savedAt: 'T0', schema: FINDER_RECORD_SCHEMA,
    visible: {sidebar: true, statusBar: true, pathBar: false}}));
  const again = await upScene('finder', {run, io});
  assert.deepEqual(again.savedPreferences, {savedAt: 'T0', kept: true}, 'an earlier run\'s unrestored record is reported, and kept');
  assert.deepEqual(readSavedPreferences(io.savedPreferencesFile).saved, {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null}, 'the owner\'s values are kept');
}));
test('down finder, once the run\'s window is gone, writes back each key that still differs and ends the saved record', async () => withRun(async run => {
  const io = fakeDevice({preferences: {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null}});
  const record = await upScene('finder', {run, io});
  Object.assign(io.preferences, {ShowSidebar: false, ShowStatusBar: false});   // the setup's toggles
  recordVisibleState(io.savedPreferencesFile, {sidebar: true, statusBar: true, pathBar: false});
  // While the window is open the scene stays up, but the keys are written back all the same (vendor run 3's put-back
  // left them hidden when its teardown could not reach the window); the record is kept for the window's chrome.
  const open = await downScene('finder', {run, io});
  assert.equal(open.down, false);
  assert.equal(open.windowOpen, true);
  assert.deepEqual(io.writes, [['ShowSidebar', null], ['ShowStatusBar', true]]);
  assert.equal(open.preferences.restored, true);
  assert.equal(open.preferences.visibleRestored, false);
  assert.ok(readSavedPreferences(io.savedPreferencesFile).visible, 'the record stays for the teardown to restore the window');
  assert.ok(readState(run).scenes.finder);
  io.writes.length = 0;
  Object.assign(io.preferences, {ShowSidebar: false, ShowStatusBar: false});   // as the setup left them, for the rest
  const steps = teardownFor('finder', {run, io});
  assert.deepEqual(steps.map(s => s.chrome ?? s.visibleState ?? s.pressKey ?? 'activate'), ['activate', 'sidebar', 'statusBar', 'pathBar', 'restored', 'super+w']);
  assert.deepEqual(steps.filter(s => s.chrome).map(s => s.shown), [true, true, false], 'to the visible state the setup recorded');
  // The driver's teardown brought them back (the status bar's key now 1) and marked it, then closed the window.
  Object.assign(io.preferences, {ShowSidebar: true, ShowStatusBar: true});
  markVisibleRestored(io.savedPreferencesFile);
  io.windows[736] = io.windows[736].filter(w => w.number !== record.window.number);
  const down = await downScene('finder', {run, io});
  assert.equal(down.down, true);
  assert.deepEqual(down.preferences, {restored: true, wrote: ['ShowSidebar'], remaining: [], savedAt: record.savedPreferences.savedAt, visibleRestored: true});
  assert.match(record.savedPreferences.savedAt, /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual(io.writes, [['ShowSidebar', null]]);
  assert.deepEqual(io.preferences, {ShowSidebar: null, ShowStatusBar: true, ShowPathbar: null});
  assert.equal(readSavedPreferences(io.savedPreferencesFile), null);
  assert.deepEqual(readState(run).scenes, {});
}));

test('a dead run\'s keys are written back without a window, the visible state reported unrestored and kept for the next run to restore', async () => withRun(async run => {
  // A run hid the chrome and died with its window gone: no window to toggle in, so restore-finder writes the keys
  // only, says the visible state is not restored, and keeps the record (keys and visible state) for the next up.
  const io = fakeDevice({preferences: {ShowSidebar: false, ShowStatusBar: false, ShowPathbar: null}});
  fs.mkdirSync(join(io.savedPreferencesFile, '..'), {recursive: true});
  fs.writeFileSync(io.savedPreferencesFile, JSON.stringify({saved: {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, savedAt: 'T0', schema: FINDER_RECORD_SCHEMA,
    visible: {sidebar: true, statusBar: true, pathBar: false}, toggles: {sidebar: 1, statusBar: 2}}));
  const out = await restoreFinder({io});
  assert.equal(out.preferences.restored, true, 'every key is its saved value');
  assert.equal(out.preferences.visibleRestored, false);
  assert.match(out.preferences.visibleNote, /no window/);
  assert.deepEqual(io.preferences, {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null});
  assert.deepEqual(readSavedPreferences(io.savedPreferencesFile).visible, {sidebar: true, statusBar: true, pathBar: false}, 'kept for the next run');
  assert.equal(exitCodeFor(out), 0, 'the keys are back; the visible state is reported, not failed on');
  // The next run keeps the owner's record, and its teardown brings the window to that visible state.
  const record = await upScene('finder', {run, io});
  assert.equal(record.savedPreferences.kept, true);
  assert.deepEqual(teardownFor('finder', {run, io}).filter(s => s.chrome).map(s => [s.chrome, s.shown]), [['sidebar', true], ['statusBar', true], ['pathBar', false]]);
}));
test('a key Finder will not take back keeps the scene down false and the saved record, so a later down or restore finishes it', async () => withRun(async run => {
  const io = fakeDevice({preferences: {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, stuck: ['ShowSidebar']});
  const {savedPreferences: {savedAt}} = await upScene('finder', {run, io});
  // The setup observed and hid the sidebar; the teardown brought the window back and marked it.
  recordVisibleState(io.savedPreferencesFile, {sidebar: true, statusBar: false, pathBar: false});
  markVisibleRestored(io.savedPreferencesFile);
  io.preferences.ShowSidebar = false;
  io.windows[736] = [];
  const down = await downScene('finder', {run, io});
  assert.equal(down.down, false);
  const {reason, ...preferences} = down.preferences;
  assert.deepEqual(preferences, {restored: false, wrote: ['ShowSidebar'], remaining: ['ShowSidebar'], savedAt, visibleRestored: true});
  assert.equal(down.reason, reason);
  assert.equal(io.writes.length, RESTORE_ROUNDS, 'written again each round, RESTORE_ROUNDS times');
  assert.ok(readSavedPreferences(io.savedPreferencesFile));
  assert.equal(exitCodeFor(down), 1);
  io.preferences.ShowSidebar = true;   // the owner, or Finder, put it back
  assert.deepEqual((await restoreFinder({io})).preferences, {restored: true, wrote: [], remaining: [], savedAt, visibleRestored: true});
  assert.equal(readSavedPreferences(io.savedPreferencesFile), null);
}));

test('down finder and restore-finder with no Finder record still restore what an earlier run saved; nothing saved is a no-op', async () => withRun(async run => {
  const io = fakeDevice({preferences: {ShowSidebar: false, ShowStatusBar: null, ShowPathbar: null}});
  assert.deepEqual(await restoreFinder({io}), {preferences: {restored: true, wrote: [], remaining: [], saved: false}});
  fs.mkdirSync(join(io.savedPreferencesFile, '..'), {recursive: true});
  // An earlier run whose teardown brought its window back but which died before its down.
  fs.writeFileSync(io.savedPreferencesFile, JSON.stringify({saved: {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, savedAt: 'T0', schema: FINDER_RECORD_SCHEMA,
    visible: {sidebar: true, statusBar: false, pathBar: false}, visibleRestoredAt: 'T1'}));
  const down = await downScene('finder', {run, io});
  assert.deepEqual(down, {scene: 'finder', down: true, wasUp: false, preferences: {restored: true, wrote: ['ShowSidebar'], remaining: [], savedAt: 'T0', visibleRestored: true}});
  assert.equal(io.preferences.ShowSidebar, true);
  assert.equal(readSavedPreferences(io.savedPreferencesFile), null);
}));

test('activate brings the run\'s process to the front and checks it by pid; Finder also needs the run\'s window on top', async () => withRun(async run => {
  const io = fakeDevice();
  const chrome = await upScene('chrome', {run, io});
  // `reads`: the frontmost reads the poll took (ruling 1219, h2: a user window not in front keeps what its activation saw).
  assert.deepEqual(await activateScene('chrome', {run, io}), {scene: 'chrome', ok: true, frontmost: {pid: chrome.pid, bundleId: CFT}, reads: 1});
  assert.deepEqual(io.calls.filter(c => c[0] === 'activate'), [['activate', chrome.app]]);
  const finder = await upScene('finder', {run, io});
  const front = await activateScene('finder', {run, io});
  assert.equal(front.ok, true);
  assert.equal(front.topWindow.ownerPid, 736);
  assert.equal(front.topWindow.number, finder.window.number);
  // Another of Finder's windows on top: the run's Finder is not in front.
  io.windows[736].unshift({number: 5, bounds: {x: 0, y: 0, width: 800, height: 600}, onScreen: true});
  const other = await activateScene('finder', {run, io});
  assert.equal(other.ok, false);
  assert.match(other.reason, /not the run's window/);
  await assert.rejects(activateScene('electron', {run, io}), /not up/);
}));

test('activate brings the run\'s Finder window back above Finder\'s other windows by opening the run\'s folder again, once', async () => withRun(async run => {
  // Vendor run 3's put-back: Finder in front, its top window not the run's; the teardown sent nothing and left the
  // run's window open with the chrome keys hidden. Opening the run's folder again makes Finder bring the window showing
  // it to the front; no other window is touched.
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  io.windows[736].unshift({number: 5, bounds: {x: 0, y: 0, width: 800, height: 600}, onScreen: true});
  io.showFolder = (app, folder) => {
    io.calls.push(['show', app, folder]);
    const mine = io.windows[736].find(w => w.number === finder.window.number);
    io.windows[736] = [mine, ...io.windows[736].filter(w => w !== mine)];
    io.front = {...io.front, topWindow: {ownerPid: 736, number: mine.number}};
  };
  const front = await activateScene('finder', {run, io});
  assert.equal(front.ok, true);
  assert.equal(front.raised, true);
  assert.deepEqual(io.calls.filter(c => c[0] === 'show'), [['show', finder.app, finder.folder]]);
}));

test('activate says why the run\'s Finder window is not on top, and raises it once from behind any window', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  io.showFolder = (...args) => io.calls.push(['show', ...args]);
  // Another process's window above Finder's, before the activation as after it: attempt the exact folder raise, but do
  // not exempt the blocker.
  io.front = {pid: 736, bundleId: 'com.apple.finder', topWindow: {ownerPid: 4242, number: 77}};
  io.activateApp = app => { io.calls.push(['activate', app]); io.front = {pid: 736, bundleId: 'com.apple.finder', topWindow: {ownerPid: 4242, number: 77}}; };
  const overlay = await activateScene('finder', {run, io});
  assert.equal(overlay.ok, false);
  assert.match(overlay.reason, /another process's window is on top/);
  assert.deepEqual(overlay.runWindow, {order: 0, bounds: finder.window.bounds});
  // Another Finder window stays above the run's whatever the raise did: the reason counts them.
  io.windows[736].unshift({number: 5, bounds: {x: 0, y: 0, width: 800, height: 600}, onScreen: true});
  io.activateApp = app => { io.calls.push(['activate', app]); io.front = {pid: 736, bundleId: 'com.apple.finder', topWindow: {ownerPid: 736, number: 5}}; };
  const behind = await activateScene('finder', {run, io});
  assert.equal(behind.ok, false);
  assert.match(behind.reason, /1 other Finder window is above the run's window/);
  assert.equal(io.calls.filter(c => c[0] === 'show').length, 2, 'one raise per activation');
  // The run's window off screen (minimized, another Space) or gone: opening the folder would open a new window, so no raise.
  io.windows[736] = io.windows[736].filter(w => w.number !== finder.window.number);
  const gone = await activateScene('finder', {run, io});
  assert.match(gone.reason, /not on screen/);
  assert.equal(gone.runWindow, null);
  assert.equal(io.calls.filter(c => c[0] === 'show').length, 2, 'no raise without the run\'s window on screen');
}));

// Pilot B (run 45285337366): the Finder scene's first take-down closed the run's window, its down failed on a key, and
// the retry's teardown activated Finder (`open -a Finder`). Finder, with no window on screen, answered that reopen with
// a new window of its own, which the take-down then left behind and the next lane's preflight refused. Finder is never
// activated without the run's window on screen, so nothing of the harness can make a window that is not the run's.
test('activate finder sends nothing while the run\'s window is not on screen: gone, minimized or on another Space', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  const mine = () => io.windows[736].find(w => w.number === finder.window.number);
  mine().onScreen = false;
  const off = await activateScene('finder', {run, io});
  assert.deepEqual([off.ok, off.runWindow], [false, null]);
  assert.match(off.reason, /the run's Finder window is not on screen.*not activated/);
  io.windows[736] = io.windows[736].filter(w => w !== mine());
  const gone = await activateScene('finder', {run, io});
  assert.equal(gone.ok, false);
  assert.match(gone.reason, /not on screen/);
  assert.deepEqual(io.calls.filter(c => c[0] === 'activate' || c[0] === 'show'), [], 'Finder was neither activated nor asked to show a folder');
  assert.equal(exitCodeFor(gone), 1);
  // The refusal keeps the same device-side evidence as every activation: the on-screen order it read.
  const logged = fs.readFileSync(join(run, 'activation-guards.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)).at(-1);
  assert.deepEqual([logged.ok, logged.reason, logged.windowOrder.runWindowFound], [false, gone.reason, false]);
}));

// One on-screen reading before Finder's activation decides whether to activate, and stands for the first poll: an
// activation that holds at once reads the window order once, as before the check was added.
test('activate finder reads the window order once when the run\'s window is already in front', async () => withRun(async run => {
  const io = fakeDevice();
  await upScene('finder', {run, io});
  const order = io.windowOrder;
  let reads = 0;
  io.windowOrder = args => { reads++; return order(args); };
  const front = await activateScene('finder', {run, io});
  assert.equal(front.ok, true);
  assert.equal(reads, 1);
}));

test('teardown steps for finder are none once the run\'s window is gone: nothing to toggle, nothing to close, nothing activated', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  recordVisibleState(io.savedPreferencesFile, {sidebar: true, statusBar: false, pathBar: false});
  assert.deepEqual(teardownFor('finder', {run, io}).map(s => s.chrome ?? s.visibleState ?? s.pressKey ?? 'activate'), ['activate', 'sidebar', 'statusBar', 'pathBar', 'restored', 'super+w']);
  io.windows[736] = io.windows[736].filter(w => w.number !== finder.window.number);
  assert.deepEqual(teardownFor('finder', {run, io}), []);
}));

// The take-down's last word on Finder: once the run's window is gone, no window of Finder's may be on screen. The
// preflight refused any at up, so one now is a window the run left (or the owner opened mid-run): the scene stays up,
// named, and the next lane is never started into it. The harness never closes it: only the run's window is the run's.
test('down finder stays false while Finder shows a window on screen that is not the run\'s, naming it', async () => withRun(async run => {
  const io = fakeDevice();
  await upScene('finder', {run, io});
  io.windows[736] = [{number: 4, bounds: {x: 0, y: 0, width: 1000, height: 700}, onScreen: false},   // Finder's own off-screen window
    {number: 212, bounds: {x: 60, y: 90, width: 920, height: 436}, onScreen: true}];
  const left = await downScene('finder', {run, io});
  assert.equal(left.down, false);
  assert.deepEqual(left.residue, [212]);
  assert.match(left.reason, /Finder has a window on screen that is not the run's and was not there when the scene came up \(212 at 60,90 920x436\).*close it/);
  assert.ok(readState(run).scenes.finder, 'kept, so a later down finishes it');
  assert.equal(exitCodeFor(left), 1);
  io.windows[736] = io.windows[736].filter(w => w.number !== 212);
  assert.equal((await downScene('finder', {run, io})).down, true);
}));

// Every Finder key the scene changes is written back and read back after a settle: Finder writes its own keys from its
// process, later than the toggle that changed them, so a read straight after the write can pass while Finder's own
// write is still to land, or fail while it is landing (pilot B's first take-down: ShowSidebar, right after the
// teardown's toggle-back; its retry seconds later read back).
const savedRecord = (io, saved, extra = {}) => {
  fs.mkdirSync(join(io.savedPreferencesFile, '..'), {recursive: true});
  fs.writeFileSync(io.savedPreferencesFile, JSON.stringify({saved: {ShowSidebar: saved, ShowStatusBar: null, ShowPathbar: null}, savedAt: 'T0', schema: FINDER_RECORD_SCHEMA, ...extra}));
};
test('restore-finder reads each key back after a settle, writing again what Finder\'s own late write undid', async () => {
  // A record with no visible state, and a trusted one whose window chrome a teardown restored: both end once read back.
  for (const extra of [{}, {visible: {sidebar: true, statusBar: false, pathBar: false}, visibleRestoredAt: 'T1'}]) for (const saved of [true, false, null]) {
    const runs = saved === true ? false : true;
    // Finder's own write of the run's value lands once, after the restore's first write.
    const io = fakeDevice({preferences: {ShowSidebar: runs, ShowStatusBar: null, ShowPathbar: null}});
    savedRecord(io, saved, extra);
    let late = true;
    const sleep = io.sleep, slept = [];
    io.sleep = async ms => { slept.push(ms); await sleep(ms); if (late && io.writes.length) { io.preferences.ShowSidebar = runs; late = false; } };
    const out = await restoreFinder({io});
    assert.equal(out.preferences.restored, true, `saved ${saved}`);
    if (extra.visible) assert.equal(out.preferences.visibleRestored, true);
    assert.deepEqual(io.writes, [['ShowSidebar', saved], ['ShowSidebar', saved]], `written again after Finder's late write (saved ${saved})`);
    assert.deepEqual(slept, [RESTORE_SETTLE_MS, RESTORE_SETTLE_MS, RESTORE_SETTLE_MS], 'a settle after each write and one confirming round');
    assert.equal(io.preferences.ShowSidebar, saved);
    assert.equal(readSavedPreferences(io.savedPreferencesFile), null, 'the record is cleared once every key reads back');
    // A key that reads as the owner's at first, which Finder's pending write then changes, is caught by the settle.
    const quiet = fakeDevice({preferences: {ShowSidebar: saved, ShowStatusBar: null, ShowPathbar: null}});
    savedRecord(quiet, saved);
    let pending = true;
    const quietSleep = quiet.sleep;
    quiet.sleep = async ms => { await quietSleep(ms); if (pending) { quiet.preferences.ShowSidebar = runs; pending = false; } };
    assert.equal((await restoreFinder({io: quiet})).preferences.restored, true);
    assert.deepEqual(quiet.writes, [['ShowSidebar', saved]]);
  }
});

// A restore that does not read back fails loudly, naming each key and the owner's value, so a person can set it.
test('a Finder key that does not read back fails naming the key and the owner\'s value, for a Boolean and an unset one', async () => {
  for (const [saved, says] of [[true, /ShowSidebar: the owner's value is true \(defaults write com\.apple\.finder ShowSidebar -bool true\)/],
    [false, /ShowSidebar: the owner's value is false \(defaults write com\.apple\.finder ShowSidebar -bool false\)/],
    [null, /ShowSidebar: the owner's value is unset \(defaults delete com\.apple\.finder ShowSidebar\)/]]) {
    await withRun(async run => {
      const io = fakeDevice({preferences: {ShowSidebar: saved === true ? false : true, ShowStatusBar: null, ShowPathbar: null}, stuck: ['ShowSidebar']});
      savedRecord(io, saved);
      const out = await restoreFinder({io});
      assert.equal(out.preferences.restored, false);
      assert.match(out.preferences.reason, says);
      assert.equal(exitCodeFor(out), 1);
      const down = await downScene('finder', {run, io});
      assert.equal(down.down, false);
      assert.match(down.reason, says);
    });
  }
});

// Ruling 1221 (H2): a user window's activation (`top`) waits within its bound for the run's window on top, as Finder's
// does; only when the wait misses, and only on a hosted runner, is that window raised (AXRaise, the harness's own
// helper). The path taken, its time and the top window before are kept.
const topOrder = te => {
  const own = {ownerPid: te.pid, ownerBundleId: TEXTEDIT, ownerName: 'TextEdit', number: te.window.number, layer: 0, bounds: {x: 140, y: 100, width: 720, height: 560}};
  const blocker = {ownerPid: 77, ownerBundleId: 'com.example.other', ownerName: 'Other', number: 31, layer: 0, bounds: {x: 0, y: 0, width: 10, height: 10}};
  return {own, blocker};
};
test('activate with top waits for the run\'s window on top: there within the bound, nothing is raised; the path, its time and the top window before kept', async () => withRun(async run => {
  const io = fakeDevice();
  const te = await upScene('textedit', {run, io});
  const {own, blocker} = topOrder(te);
  let reads = 0;
  io.windowOrder = () => (++reads < 3 ? [blocker, own] : [own, blocker]);
  io.hosted = () => true;
  io.raiseWindow = (...a) => { io.calls.push(['raise', ...a]); return {trusted: true, found: true, raised: 0}; };
  const out = await activateScene('textedit', {run, io, top: true});
  assert.equal(out.ok, true, out.reason);
  assert.deepEqual(out.toTop, {path: 'waited', ms: 500, topBefore: {bundleId: 'com.example.other', number: 31, layer: 0, owned: false}});
  assert.deepEqual(io.calls.filter(c => c[0] === 'raise'), []);
  // Without `top`, the frontmost process alone, as before.
  const plain = await activateScene('textedit', {run, io});
  assert.equal(plain.ok, true);
  assert.equal(plain.toTop, undefined);
}));
test('activate with top on a hosted runner: a wait that misses raises the run\'s own window once, at its bounds, and reads it on top after', async () => withRun(async run => {
  const io = fakeDevice();
  const te = await upScene('textedit', {run, io});
  const {own, blocker} = topOrder(te);
  let raised = false;
  io.windowOrder = () => (raised ? [own, blocker] : [blocker, own]);
  io.hosted = () => true;
  io.raiseWindow = (pid, bounds) => { io.calls.push(['raise', pid, bounds]); raised = true; return {trusted: true, found: true, raised: 0}; };
  const out = await activateScene('textedit', {run, io, top: true, boundMs: 1000});
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.toTop.path, 'raised');
  assert.deepEqual(out.toTop.topBefore, {bundleId: 'com.example.other', number: 31, layer: 0, owned: false});
  assert.ok(out.toTop.ms >= 1000, String(out.toTop.ms));
  assert.deepEqual(out.toTop.raise, {trusted: true, found: true, raised: 0});
  assert.deepEqual(io.calls.filter(c => c[0] === 'raise'), [['raise', te.pid, '140,100,720,560']]);
  // A raise that does not take: still not on top, said, with the path.
  raised = false;
  io.raiseWindow = (pid, bounds) => { io.calls.push(['raise', pid, bounds]); return {trusted: true, found: true, raised: 0}; };
  const stuck = await activateScene('textedit', {run, io, top: true, boundMs: 1000});
  assert.equal(stuck.ok, false);
  assert.equal(stuck.toTop.path, 'raised');
  assert.match(stuck.reason, /the run's window is not the top window after its raise: com\.example\.other's window 31 is/);
  // A raise that threw is no raise (fix wave M3): its own path, the error kept, not ok.
  io.raiseWindow = () => { throw new Error('panel-ax raise: refused'); };
  const failed = await activateScene('textedit', {run, io, top: true, boundMs: 1000});
  assert.equal(failed.ok, false);
  assert.deepEqual([failed.toTop.path, failed.toTop.raise], ['raiseFailed', {error: 'panel-ax raise: refused'}]);
  assert.match(failed.reason, /; its raise failed: panel-ax raise: refused$/);
}));
// Fix wave I5: the top wait passes over the engine under test's own windows, both roots' (the vendor's CUAService
// overlay on the vendor lane, cua's cursor on cua's), as h3's read does, and keeps what it passed over.
test('activate with top passes over the engine\'s own windows, the vendor overlay among them, and keeps them', async () => withRun(async run => {
  const io = fakeDevice();
  const te = await upScene('textedit', {run, io});
  const {own, blocker} = topOrder(te);
  const overlay = {ownerPid: 900, ownerBundleId: 'com.openai.sky.CUAService', ownerName: 'CUAService', number: 77, layer: 0, bounds: {x: 0, y: 0, width: 1920, height: 1080}};
  io.windowOrder = () => [overlay, own, blocker];
  io.enginePids = () => [900];
  io.hosted = () => true;
  io.raiseWindow = (...a) => { io.calls.push(['raise', ...a]); return {raised: 0}; };
  const out = await activateScene('textedit', {run, io, top: true});
  assert.equal(out.ok, true, out.reason);
  assert.deepEqual(out.toTop, {path: 'waited', ms: 0, topBefore: {bundleId: TEXTEDIT, number: te.window.number, layer: 0, owned: true},
    skipped: [{bundleId: 'com.openai.sky.CUAService', number: 77, layer: 0}]});
  assert.deepEqual(io.calls.filter(c => c[0] === 'raise'), []);
  // Not the engine's: the overlay's process counts as any other's window on top.
  io.enginePids = () => [];
  io.hosted = () => false;
  const blocked = await activateScene('textedit', {run, io, top: true, boundMs: 500});
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.toTop.topBefore, {bundleId: 'com.openai.sky.CUAService', number: 77, layer: 0, owned: false});
}));
test('activate with top off a hosted runner: a wait that misses raises nothing and is not ok, the top window named', async () => withRun(async run => {
  const io = fakeDevice();
  const te = await upScene('textedit', {run, io});
  const {own, blocker} = topOrder(te);
  io.windowOrder = () => [blocker, own];
  io.hosted = () => false;
  io.raiseWindow = (...a) => { io.calls.push(['raise', ...a]); return {raised: 0}; };
  const out = await activateScene('textedit', {run, io, top: true, boundMs: 1000});
  assert.equal(out.ok, false);
  assert.deepEqual(out.toTop, {path: 'waited', ms: 1000, topBefore: {bundleId: 'com.example.other', number: 31, layer: 0, owned: false}});
  assert.match(out.reason, /the run's window is not the top window within 1000 ms: com\.example\.other's window 31 is; not raised off a GitHub-hosted runner/);
  assert.deepEqual(io.calls.filter(c => c[0] === 'raise'), []);
  // An owner's Chrome on top is named alone, as the window-order evidence names it.
  io.windowOrder = () => [{ownerPid: 88, ownerBundleId: 'com.google.Chrome', ownerName: 'Google Chrome', number: 5, layer: 0, bounds: own.bounds}, own];
  assert.deepEqual((await activateScene('textedit', {run, io, top: true, boundMs: 500})).toTop.topBefore, {ownerName: 'Google Chrome'});
}));
test('activate with top on Finder keeps its own path, the reopened folder its raise, and says it as `toTop`', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  const front = await activateScene('finder', {run, io, top: true});
  assert.equal(front.ok, true);
  assert.deepEqual(front.toTop, {path: 'waited', ms: 0, topBefore: {bundleId: null, number: finder.window.number, layer: 0, owned: true}});
  // Another of Finder's windows on top, which the reopened folder does not move: raised, still not ok.
  io.windows[736].unshift({number: 5, bounds: {x: 0, y: 0, width: 800, height: 600}, onScreen: true});
  const other = await activateScene('finder', {run, io, top: true});
  assert.equal(other.ok, false);
  assert.equal(other.toTop.path, 'raised');
  assert.deepEqual(other.toTop.topBefore, {bundleId: null, number: 5, layer: 0, owned: true});
  assert.equal((await activateScene('finder', {run, io})).toTop, undefined, 'only when asked');
}));

test('activate gives up after its bound when the process never comes to the front, without guessing', async () => withRun(async run => {
  const io = fakeDevice({activates: false});
  await upScene('textedit', {run, io});
  const out = await activateScene('textedit', {run, io});
  assert.equal(out.ok, false);
  assert.equal(out.frontmost, null);
  assert.match(out.reason, /not frontmost/);
  assert.ok(io.calls.filter(c => c[0] === 'activate').length === 1, 'one activation, then the poll');
}));

test('the fixed-state check: Finder\'s on its Skyshot with what the run owns, TextEdit\'s and Electron\'s processes are wholly the run\'s', () => {
  const record = {folder: '/run/finder/cua-scene-finder', window: {number: 1}};
  assert.deepEqual(finderOwned(record), {folder: 'cua-scene-finder', folderPath: '/run/finder/cua-scene-finder', files: finderFolderFiles()});
  const shot = JSON.parse(fs.readFileSync(new URL('./fixtures/finder-m0/skyshot.json', import.meta.url), 'utf8'));
  assert.deepEqual(fixedStateProblems('finder', shot, record).map(p => p.code), ['sidebar_shown', 'unowned_text'], 'M0\'s capture showed the sidebar and the status bar');
  assert.deepEqual(fixedStateProblems('textedit', {nodes: []}, {}), []);
});

test('Electron\'s fixed state needs the fixture\'s page: its web area holding every named control; hold 2b\'s empty container is refused', () => {
  // Hold 2b's cua lane read the fixture as a window whose second container was empty (12 lines against the vendor's 25),
  // and the side reads had accepted that state: the check is the side reads', so a lane read missing the page is still a
  // difference in the diff (native-mac-diff), never a state the run refuses to keep.
  const filled = JSON.parse(fs.readFileSync(new URL('../native-goldens/electron/skyshot.json', import.meta.url), 'utf8'));
  assert.deepEqual(fixedStateProblems('electron', filled, {}), []);
  const area = filled.nodes.findIndex(n => n.role === 'AXWebArea');
  const empty = {...filled, nodes: filled.nodes.slice(0, area)};
  const problems = fixedStateProblems('electron', empty, {});
  assert.deepEqual(problems.map(p => p.code), ['page_filling']);
  assert.deepEqual(problems[0].controls, FIXTURE_CONTROLS.map(c => c.id));
  assert.deepEqual(fixedStateProblems('electron', {nodes: []}, {}).map(p => p.code), ['page_filling']);
  // The web area there but a control not in it yet (its name read from the title, the description or the value).
  const noButton = {...filled, nodes: filled.nodes.filter(n => !(n.role === 'AXButton' && n.title === 'Fixture button'))};
  assert.deepEqual(fixedStateProblems('electron', noButton, {})[0].controls, ['button']);
  // A control outside the page's web area does not count.
  const outside = {...filled, nodes: filled.nodes.map((n, i) => (i > area ? {...n, depth: Math.min(n.depth, filled.nodes[area].depth)} : n))};
  assert.equal(fixedStateProblems('electron', outside, {})[0].controls.length, FIXTURE_CONTROLS.length);
  // The state after the action (the button pressed, the status changed) still has the page.
  const pressed = {...filled, nodes: filled.nodes.map(n => (n.value === 'Pressed 0 times' ? {...n, value: 'Pressed 1 time'} : n))};
  assert.deepEqual(fixedStateProblems('electron', pressed, {}), []);
});

test('device reads: Finder\'s preference keys through defaults, an unset key as null, any other failure thrown', () => {
  const calls = [];
  const exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[2] === 'ShowSidebar') return '0\n';
    if (args[2] === 'ShowStatusBar') return '1\n';
    throw Object.assign(new Error('exit 1'), {status: 1, stderr: 'The domain/default pair of (com.apple.finder, ShowPathbar) does not exist\n'});
  };
  assert.deepEqual(readFinderPreferences({exec}), {ShowSidebar: false, ShowStatusBar: true, ShowPathbar: null});
  assert.deepEqual(calls.map(c => c.slice(0, 3)), [['/usr/bin/defaults', 'read', 'com.apple.finder'], ['/usr/bin/defaults', 'read', 'com.apple.finder'], ['/usr/bin/defaults', 'read', 'com.apple.finder']]);
  assert.throws(() => readFinderPreferences({exec: () => { throw Object.assign(new Error('boom'), {status: 2, stderr: 'cfprefsd'}); }}), /boom|could not read/);
  const writes = [];
  const record = (cmd, args) => { writes.push([cmd, ...args]); return ''; };
  writeFinderPreference('ShowSidebar', true, {exec: record});
  writeFinderPreference('ShowStatusBar', false, {exec: record});
  writeFinderPreference('ShowPathbar', null, {exec: record});
  assert.deepEqual(writes, [
    ['/usr/bin/defaults', 'write', 'com.apple.finder', 'ShowSidebar', '-bool', 'true'],
    ['/usr/bin/defaults', 'write', 'com.apple.finder', 'ShowStatusBar', '-bool', 'false'],
    ['/usr/bin/defaults', 'delete', 'com.apple.finder', 'ShowPathbar'],
  ]);
  assert.throws(() => writeFinderPreference('FXPreferredViewStyle', true, {exec: record}), /not one of/);
});

// `defaults` for Finder's domain over a store of Booleans, failing on an absent key as macOS 27 does (the mini's
// recording of 2026-10-20) or, with `older`, as macOS 26 does.
function fakeDefaults(store, {older = false} = {}) {
  const calls = [];
  const absent = key => Object.assign(new Error('Command failed'), {status: 1,
    stderr: older ? `The domain/default pair of (com.apple.finder, ${key}) does not exist\n` : `Error: Could not find key '${key}' in domain 'com.apple.finder'.\n`});
  const exec = (cmd, [verb, , key, , value]) => {
    calls.push([verb, key, ...(value === undefined ? [] : [value])]);
    if (verb === 'read') { if (Object.hasOwn(store, key)) return store[key] ? '1\n' : '0\n'; throw absent(key); }
    if (verb === 'write') { store[key] = value === 'true'; return ''; }
    if (verb === 'delete') { if (!Object.hasOwn(store, key)) throw absent(key); delete store[key]; return ''; }
    throw new Error(`unexpected defaults ${verb}`);
  };
  return {exec, calls, store};
}

test('device reads: an absent key reads as null in both macOS phrasings; deleting an absent key is already restored', () => {
  for (const older of [false, true]) {
    const {exec} = fakeDefaults({ShowSidebar: false}, {older});
    assert.deepEqual(readFinderPreferences({exec}), {ShowSidebar: false, ShowStatusBar: null, ShowPathbar: null});
  }
  // Deleting a key that is already absent is the restore's goal reached, not a failure.
  const device = fakeDefaults({ShowSidebar: true});
  writeFinderPreference('ShowStatusBar', null, {exec: device.exec});
  writeFinderPreference('ShowSidebar', null, {exec: device.exec});
  assert.deepEqual(device.store, {});
  assert.deepEqual(device.calls, [['delete', 'ShowStatusBar'], ['read', 'ShowStatusBar'], ['delete', 'ShowSidebar']]);
  // A delete that fails while the key is still there is thrown.
  const stuck = (cmd, [verb]) => { if (verb === 'read') return '1\n'; throw Object.assign(new Error('Command failed'), {status: 1, stderr: 'cfprefsd'}); };
  assert.throws(() => writeFinderPreference('ShowSidebar', null, {exec: stuck}), /could not delete Finder's ShowSidebar preference/);
});

test('Finder\'s keys left unset by the owner: saved as absent and restored by deletion, never written as a Boolean', async () => withRun(async run => {
  const defaults = fakeDefaults({});
  const io = fakeDevice();
  io.finderPreferences = () => readFinderPreferences({exec: defaults.exec});
  io.writeFinderPreference = (key, value) => writeFinderPreference(key, value, {exec: defaults.exec});
  const record = await upScene('finder', {run, io});
  assert.deepEqual(record.preferences, {ShowSidebar: null, ShowStatusBar: null, ShowPathbar: null});
  assert.deepEqual(readSavedPreferences(io.savedPreferencesFile).saved, {ShowSidebar: null, ShowStatusBar: null, ShowPathbar: null}, 'absent is saved as absent');
  // Finder's toggles write explicit values (the hold: unset, then 1, then 0 for the status bar; the sidebar hidden then shown).
  Object.assign(defaults.store, {ShowSidebar: true, ShowStatusBar: false});
  io.windows[736] = io.windows[736].filter(w => w.number !== record.window.number);
  const down = await downScene('finder', {run, io});
  assert.equal(down.down, true);
  assert.deepEqual(down.preferences.wrote, ['ShowSidebar', 'ShowStatusBar']);
  assert.deepEqual(defaults.store, {}, 'every key absent again, as the owner had it');
  assert.ok(!defaults.calls.some(([verb]) => verb === 'write'), 'nothing is written in place of an absent key');
  assert.equal(readSavedPreferences(io.savedPreferencesFile), null);
}));
test('device launches: open -g for a scene\'s launch (never activating), open -a without -g for an activation', () => {
  const calls = [];
  const exec = (cmd, args) => { calls.push([cmd, ...args]); return ''; };
  openApp({app: '/A.app', files: ['/f'], args: ['--x'], newInstance: true}, {exec});
  activateApp('/A.app', {exec});
  assert.deepEqual(calls, [['/usr/bin/open', '-g', '-n', '-a', '/A.app', '/f', '--args', '--x'], ['/usr/bin/open', '-a', '/A.app']]);
});


test('a saved record from an older harness (no schema) is not trusted: up finder refuses, restore-finder writes the keys and says the windows are unrestored', async () => withRun(async run => {
  // The base commit's file: the keys only. A run from it that hid the sidebar and died left ShowSidebar 0.
  const io = fakeDevice({preferences: {ShowSidebar: false, ShowStatusBar: null, ShowPathbar: null}});
  fs.mkdirSync(join(io.savedPreferencesFile, '..'), {recursive: true});
  fs.writeFileSync(io.savedPreferencesFile, JSON.stringify({saved: {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, savedAt: 'T0'}));
  const refused = await upScene('finder', {run, io}).then(() => null, error => error);
  assert.ok(refused, 'up finder refuses');
  assert.match(refused.message, /restore-finder/);
  assert.match(refused.message, /View menu/);
  assert.deepEqual(io.calls, [], 'no window opened');
  assert.deepEqual(readState(run), {scenes: {}});
  const out = await restoreFinder({io});
  assert.equal(out.preferences.restored, true);
  assert.deepEqual(io.preferences, {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null});
  assert.equal(out.preferences.visibleRestored, false, 'not reported as success');
  assert.match(out.preferences.visibleNote, /View menu/);
  assert.equal(readSavedPreferences(io.savedPreferencesFile), null, 'the untrusted record ends once its keys are back, so up can run again');
  assert.ok((await upScene('finder', {run, io})).pid);
}));

test('a record with this schema but no visible state is trusted while its keys are untouched, and refused once they moved', async () => {
  for (const [current, trusted] of [[{ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, true], [{ShowSidebar: false, ShowStatusBar: null, ShowPathbar: null}, false]]) await withRun(async run => {
    const io = fakeDevice({preferences: current});
    fs.mkdirSync(join(io.savedPreferencesFile, '..'), {recursive: true});
    fs.writeFileSync(io.savedPreferencesFile, JSON.stringify({saved: {ShowSidebar: true, ShowStatusBar: null, ShowPathbar: null}, savedAt: 'T0', schema: FINDER_RECORD_SCHEMA}));
    const up = upScene('finder', {run, io});
    if (trusted) assert.equal((await up).savedPreferences.kept, true);
    else await assert.rejects(up, /restore-finder/);
  });
});

test('reactivate puts the owner\'s app back in front only while it runs as the same process and is not a scene app', async () => {
  // Two Terminals: the one recorded in front (321) is the one activated, addressed by its pid, never by the bundle id.
  const io = fakeDevice({running: [{pid: 654, bundleId: 'com.apple.Terminal'}, {pid: 321, bundleId: 'com.apple.Terminal'}]});
  const activated = [];
  io.activateProcess = front => { activated.push(front); io.front = {pid: front.pid, bundleId: front.bundleId}; return {activated: true}; };
  assert.deepEqual(await reactivateApp({bundleId: 'com.apple.Terminal', pid: 321}, {io}), {reactivated: true, inFront: true});
  assert.deepEqual(activated, [{bundleId: 'com.apple.Terminal', pid: 321}]);
  // The same app relaunched (another pid), quit, a scene app, or nothing recorded: nothing is activated.
  for (const [front, reason] of [[{bundleId: 'com.apple.Terminal', pid: 999}, /no longer running/], [{bundleId: 'com.apple.Notes', pid: 5}, /no longer running/],
    [{bundleId: 'com.apple.finder', pid: 736}, /scene app/], [{bundleId: CFT, pid: 7}, /scene app/], [null, /nothing/]]) {
    const out = await reactivateApp(front, {io});
    assert.deepEqual([out.reactivated, out.required], [false, false], JSON.stringify(front));
    assert.match(out.reason, reason);
  }
  assert.equal(activated.length, 1);
  // The process gone between the check and the activation: the activator, which addresses the pid, refuses; nothing is
  // launched in its place and nothing else is tried.
  const gone = () => io.running.splice(io.running.findIndex(p => p.pid === 321), 1);
  io.activateProcess = () => { gone(); return {activated: false, reason: 'the process is no longer running as com.apple.Terminal'}; };
  io.front = {pid: 77, bundleId: 'com.apple.Notes'};
  assert.deepEqual(await reactivateApp({bundleId: 'com.apple.Terminal', pid: 321}, {io}), {reactivated: false, required: false, reason: 'the process is no longer running as com.apple.Terminal'});
  // An activation refused while the process still runs: the put-back was required and did not happen.
  io.running.push({pid: 321, bundleId: 'com.apple.Terminal'});
  io.activateProcess = () => ({activated: false, reason: 'the activation was refused'});
  assert.deepEqual(await reactivateApp({bundleId: 'com.apple.Terminal', pid: 321}, {io}), {reactivated: false, reason: 'the activation was refused'});
  assert.equal(io.calls.some(c => c[0] === 'open'), false);
});

test('reactivate waits a bounded while for the activation, which LaunchServices completes asynchronously', async () => {
  const io = fakeDevice({running: [{pid: 321, bundleId: 'com.apple.Terminal'}]});
  let reads = 0;
  io.front = {pid: 77, bundleId: 'com.apple.Notes'};
  io.activateProcess = () => ({activated: true});
  io.frontmostProcess = () => (++reads >= 3 ? {pid: 321, bundleId: 'com.apple.Terminal'} : io.front);
  assert.deepEqual(await reactivateApp({bundleId: 'com.apple.Terminal', pid: 321}, {io}), {reactivated: true, inFront: true});
  io.frontmostProcess = () => ({pid: 77, bundleId: 'com.apple.Notes'});
  const t0 = io.now();
  assert.deepEqual(await reactivateApp({bundleId: 'com.apple.Terminal', pid: 321}, {io}), {reactivated: true, inFront: false});
  assert.ok(io.now() - t0 <= 2000, 'bounded');
});

test('device activation addresses the process: the activator script with the pid and bundle id, which never launches', () => {
  const calls = [];
  const out = activateProcess({bundleId: 'com.apple.Terminal', pid: 321}, {exec: (cmd, args) => { calls.push([cmd, ...args]); return '{"activated":true}\n'; }});
  assert.deepEqual(out, {activated: true});
  assert.deepEqual(calls, [['/usr/bin/swift', ACTIVATE_PROCESS_SCRIPT, '321', 'com.apple.Terminal']]);
  // The script itself: NSRunningApplication by pid, the bundle id re-checked, no LaunchServices open or launch call.
  const source = fs.readFileSync(ACTIVATE_PROCESS_SCRIPT, 'utf8');
  assert.match(source, /NSRunningApplication\(processIdentifier:/);
  assert.match(source, /bundleIdentifier/);
  assert.doesNotMatch(source, /openApplication|launchApplication|\/usr\/bin\/open|NSWorkspace\.shared\.open/);
  assert.doesNotMatch(source, /"reason": "[^"]*\\\(pid\)/, 'no pid in a reason, which reaches meta.json');
});

test('Finder activation judges one ordered snapshot, not contradictory top and per-app reads', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  // Reproduce the false attribution: legacy top read missing while the sole layer-0 window is the run's.
  io.frontWindow = () => ({topWindow: null});
  io.windowOrder = () => [{ownerPid: finder.pid, number: finder.window.number, bounds: finder.window.bounds, onScreen: true}];
  assert.equal((await activateScene('finder', {run, io})).ok, true);
}));

test('Finder missing window evidence never invents a foreign owner', async () => withRun(async run => {
  const io = fakeDevice();
  await upScene('finder', {run, io});
  io.frontWindow = () => ({topWindow: null});
  io.windowOrder = () => [];
  const out = await activateScene('finder', {run, io});
  assert.equal(out.ok, false);
  assert.doesNotMatch(out.reason, /another process/);
}));

for (const [ownerName, ownerBundleId, sensitive] of [['Terminal', 'com.apple.Terminal', false], ['Claude', 'com.anthropic.claudefordesktop', true], ['Google Chrome', 'com.google.Chrome', true]]) {
  test(`Finder refuses real ${ownerName} obstruction and reports only permitted owner metadata`, async () => withRun(async run => {
    const io = fakeDevice();
    const finder = await upScene('finder', {run, io});
    const foreign = {ownerPid: 424242, number: 778899, ownerName, ownerBundleId, bounds: {x: 1, y: 2, width: 100, height: 100}, onScreen: true};
    io.windowOrder = () => [foreign, {ownerPid: finder.pid, number: finder.window.number, bounds: finder.window.bounds, onScreen: true}];
    const out = await activateScene('finder', {run, io});
    assert.equal(out.ok, false);
    assert.match(out.reason, new RegExp(ownerName));
    assert.equal(JSON.stringify(out).includes('424242'), !sensitive);
    assert.equal(JSON.stringify(out).includes('778899'), !sensitive);
    assert.deepEqual(out.windowOrder.windows[0], sensitive ? {ownerName} : {ownerPid: 424242, ownerName, layer: 0, number: 778899, bounds: foreign.bounds});
    assert.equal(out.windowOrder.runWindowFound, true);
  }));
}


test('Finder bind and refusal evidence retain the ordered prefix through the run window only', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  const own = {ownerPid: finder.pid, ownerName: 'Finder', layer: 0, number: finder.window.number, bounds: finder.window.bounds, onScreen: true};
  const behind = {ownerPid: 999, ownerName: 'other', layer: 0, number: 88, bounds: {x: 0, y: 0, width: 2, height: 2}};
  io.windowOrder = () => [own, behind];
  const out = await activateScene('finder', {run, io});
  assert.equal(out.ok, true);
  assert.deepEqual(out.windowOrder, {runWindowFound: true, windows: [{ownerPid: finder.pid, ownerName: 'Finder', layer: 0, number: finder.window.number, bounds: finder.window.bounds}]});
}));

test('Finder raises its exact window once from behind another process and verifies the new CG order', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  const own = {ownerPid: finder.pid, number: finder.window.number, bounds: finder.window.bounds, onScreen: true};
  const blocker = {ownerPid: 62867, ownerName: 'cua Electron Fixture', number: 19108, bounds: {x: 140, y: 100, width: 720, height: 560}, onScreen: true};
  let order = [blocker, own], reads = 0;
  io.windowOrder = () => { reads++; return order; };
  io.showFolder = (app, folder) => { io.calls.push(['show', app, folder]); order = [own, blocker]; };
  const out = await activateScene('finder', {run, io});
  assert.equal(out.ok, true);
  assert.equal(out.raised, true);
  assert.ok(reads >= 2, 'opening the folder is not itself proof of being on top');
  assert.deepEqual(io.calls.filter(c => c[0] === 'show'), [['show', finder.app, finder.folder]]);
}));

test('enginePids: the processes running from the approved bundle, by path, and none without an approved engine', () => {
  const ps = [
    '  101 /Users/o/.local/share/cua/engine/cua Engine.app/Contents/MacOS/cua-engine --serve',
    '  102 /Users/o/.local/share/cua/engine/cua Engine.app/Contents/MacOS/cua-engine --probe window-frame --pid 7',
    '  103 /Users/o/.local/share/cua/engine/cua Engine.app.old/Contents/MacOS/cua-engine',
    '  104 /Applications/Other.app/Contents/MacOS/other',
  ].join('\n');
  const calls = [];
  const exec = (cmd, args) => { calls.push([cmd, ...args]); return ps; };
  assert.deepEqual(enginePids({installed: () => ({bundlePath: '/Users/o/.local/share/cua/engine/cua Engine.app'}), exec}), [101, 102]);
  assert.deepEqual(calls, [['/bin/ps', '-axo', 'pid=,command=']]);
  assert.deepEqual(enginePids({installed: () => null, exec}), []);
  assert.equal(calls.length, 1, 'no process read without an approved engine');
});

// The agent cursor (#235): the engine's display-wide panel is a layer-0 window of its own, ordered above the window it
// acts in and never key. Finder's ordering passes over the engine's windows as every other front reading of the harness
// does; a window of any other process is still an obstruction.
test('Finder activation passes over the engine\'s own cursor panel, and only the engine\'s', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  const engine = 4242;
  const panel = {ownerPid: engine, ownerName: 'cua-engine', number: 501, bounds: {x: 0, y: 0, width: 1440, height: 900}, onScreen: true};
  const own = {ownerPid: finder.pid, ownerName: 'Finder', number: finder.window.number, bounds: finder.window.bounds, onScreen: true};
  const asked = [];
  io.windowOrder = ({skipPids = []} = {}) => { asked.push(skipPids); return [panel, own].filter(w => !skipPids.includes(w.ownerPid)); };
  io.enginePids = () => [engine];
  const out = await activateScene('finder', {run, io});
  assert.equal(out.ok, true, out.reason);
  assert.ok(asked.length > 0 && asked.every(skip => skip.includes(engine)), JSON.stringify(asked));
  io.enginePids = () => [];
  const other = await activateScene('finder', {run, io, boundMs: 0});
  assert.equal(other.ok, false);
  assert.match(other.reason, /another process's window is on top: cua-engine/);
}));

test('Finder does not reopen a recorded window marked off screen to overcome a blocker', async () => withRun(async run => {
  const io = fakeDevice();
  const finder = await upScene('finder', {run, io});
  io.windowOrder = () => [{ownerPid: 62867, number: 10},
    {ownerPid: finder.pid, number: finder.window.number, bounds: finder.window.bounds, onScreen: false}];
  assert.equal((await activateScene('finder', {run, io})).ok, false);
  assert.equal(io.calls.filter(c => c[0] === 'show').length, 0);
}));

test('#526: on cua\'s lane a target ends at a multi-line Value\'s escape, only in the Value part; the vendor\'s lane and other parts match exactly', () => {
  const head = 'Window: "d", App: TextEdit.\n0 standard window d\n';
  const cua = `${head}\t\t2 text entry area (settable) ID: First Text View, Value: cua scene document\\n**Bold scene line**\\nLine 01\n`;
  const vendor = `${head}\t\t2 text entry area (settable) ID: First Text View, Value: cua scene document\n**Bold scene line**\nLine 01\n`;
  assert.equal(indexOfTarget(cua, 'cua scene document', 'cua'), 2);
  assert.equal(indexOfTarget(vendor, 'cua scene document', 'vendor'), 2);
  assert.equal(indexOfTarget(cua, 'cua scene document', 'vendor'), null, 'the vendor\'s lane keeps exact matches');
  assert.equal(indexOfTarget(cua, 'cua scene doc', 'cua'), null, 'a prefix of the line is not it');
  assert.equal(indexOfTarget(cua.replace('\\n**Bold', '\\u2028**Bold'), 'cua scene document', 'cua'), 2);
  assert.equal(indexOfTarget(cua.replace('\\n**Bold', '\\t**Bold'), 'cua scene document', 'cua'), null, 'only the escapes the renderer emits');
  // The reviewer's case: an earlier element whose title is the target and then "A" on a line of its own does not win.
  const both = `${head}\t1 button cua scene document\\nA\n\t\t2 text entry area (settable) ID: First Text View, Value: cua scene document\\nLine 01\n`;
  assert.equal(indexOfTarget(both, 'cua scene document', 'cua'), 2);
  assert.equal(actionIndex(cua, {click: 'cua scene document'}, 'cua'), 2);
  // Ruling 1182: a multi-line Value with another part after it on its line is not found, as on main.
  const notLast = `${head}\t\t2 text entry area (settable) ID: First Text View, Value: cua scene document\\nLine 01, Details: d\n`;
  assert.equal(indexOfTarget(notLast, 'cua scene document', 'cua'), null);
  globalThis.__axRendering = 'cua';
  try { assert.equal(indexOfTarget(cua, 'cua scene document'), 2, 'the lane the bind recorded'); } finally { delete globalThis.__axRendering; }
});
