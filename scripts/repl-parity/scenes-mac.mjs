// The macOS scenes (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Verification system part 2 "Scenes"
// and part 5; Interfaces, NativeMacScenes), promoted in M1b from the M0 spike's scripts/spike/engine/scenes.mjs (kept as
// M0's record): four harness-owned windows, one per app family, each in a process addressed by a path that names exactly
// one process on either engine.
//
//   textedit  AppKit text. TextEdit (/System/Applications/TextEdit.app), launched by the run on a run-owned rich-text
//             document, in English (-AppleLanguages) so its controls' names are the ones the targets name, and with
//             state restoration ignored and no untitled window or Open panel at launch so the document is its only
//             window; `up` records it only once it has stayed TextEdit's one on-screen window (awaitOnlyWindow).
//   finder    AppKit lists. Finder's process is the system's and is never the run's; only its window on a run-owned
//             folder of 200 files is. Its fixed state is list view with no row selected and with the sidebar, the status
//             bar and the path bar hidden (./scenes-mac-finder.mjs), so the window carries nothing the run does not own
//             and its golden is compared as full text. The driver sets it (`setup`) through the engine with the run's
//             window in front, since nothing outside an engine may script Finder without an Automation prompt, and
//             restores what the hiding changed (`teardown`, then `down finder`).
//   chrome    Chrome for Testing at the pinned version (scripts/native-matrix/fixtures/chrome-for-testing.json), placed in
//             the harness cache, with a fresh --user-data-dir per launch under the run directory (removed by down, so a
//             restart is a first run like the first launch) and the loopback scene page
//             (scripts/native-matrix/fixtures/scene-page.mjs) served by a detached process of the run. `up` returns once
//             the page has reported its load to that server (a beacon after `load`; no DevTools port is opened), and
//             its fixed state is the page with its tree filled (chromePageProblems), which the driver reads until it
//             holds (scripts/native-matrix/goldens-device.mjs settledState).
//   electron  The Electron fixture app (scripts/native-matrix/fixtures/electron-fixture.mjs) with its own bundle id and a
//             scratch user-data directory under the run directory.
//
// Refusals (`refusals`): the harness does not start, and no scene comes up, while a process runs Chrome for Testing's or
// the fixture's bundle id that the run did not start, while TextEdit runs and is not the run's (its windows may be the
// owner's), or while Finder has a window that is not the run's and is new since the sitting began (./finder-baseline.mjs:
// the owner's own Finder windows, open when the sitting's prepare took its snapshot, are never refused, closed or
// moved; the snapshot is read only for a lane naming its sitting, `--finder-baseline <preparedAt>`, and without it
// every Finder window on screen counts). Only the run's own processes are ever stopped: a pid
// recorded at the run's own launch, signalled only while it is still that launch; Finder is never signalled.
//
// What a driver (the goldens recorder, the matrix) does with a scene, in order: `preflight`; `up <scene>`, whose record
// carries the scene's `setup` steps; the setup steps (`activate` through `activate <scene>`, each `pressKey` through the
// engine and the key guard with the step's `guard`, scripts/accept/key-guard.mjs; Finder's `visibleState` and `chrome`
// steps observe the run's window through the engine and toggle by what it shows, scripts/native-matrix/goldens-device.mjs); `fixedStateProblems` on the engine's
// Skyshot of the scene window before anything of it is recorded; the cells; `teardown-steps <scene>` and those steps;
// `down <scene>`, which stops the run's process or, for Finder, checks the run's window is gone, that Finder shows no
// other window on screen (one would be a window the run left), and writes back and reads back any preference the hiding
// still leaves changed (`restore-finder` does that alone, for a run that died). Finder is never activated without the
// run's window on screen: with none, Finder answers the activation by opening a window of its own (pilot B).
//
// Pairings for the non-interference cells: the user window of a cell is the scene window of another family (TextEdit ↔
// Finder, Chrome ↔ TextEdit, Electron ↔ Finder), taken in both directions so every scene is driven in the background
// regime. Concurrent use has TextEdit as the user window with Finder and Chrome driven; its sheet variant drives TextEdit
// (super+w on a dirty untitled document) under the Electron fixture's text field.
//
// Targets: per scene, ten finding-elements targets fixed from the fixtures' ground truth before either engine's text is
// seen: every control the harness put into the page and the fixture, and for TextEdit and Finder the run's own content
// (document, folder, file names) plus window controls found by subrole and the format bar's controls by the English names
// AppKit's NSTextRulerAccessory nib carries. Each names its AX role and what finds it (a name or value with its `match`
// mode, a subrole or an orientation); `source` says where the name comes from. Each scene's `typing` says where text
// typed into it lands and how that is read back, its `window` the title prefix its window's header carries, and its
// `action` the element the action-sequence golden clicks (./scenes-mac-text.mjs's actionIndex resolves it on an
// observation's text).
//
// Device-side CLI, run from the harness checkout on the Mac that shows the scenes (over ssh); one JSON line on stdout,
// exit 1 on an error or refusal:
//   node scripts/repl-parity/scenes-mac.mjs describe                        the definitions (no device access)
//   node scripts/repl-parity/scenes-mac.mjs preflight --run <dir>           the refusal check (exit 1 when any holds)
//   node scripts/repl-parity/scenes-mac.mjs place-chrome [--cache <root>]   place the pinned Chrome for Testing
//   node scripts/repl-parity/scenes-mac.mjs build-electron [--cache <root>] build the Electron fixture app
//   node scripts/repl-parity/scenes-mac.mjs up <scene> --run <dir> [--chrome-app <app>] [--electron-app <app>]
//                                                [--electron-arg <switch>]…   the fixture launched with these switches too
//                                                [--page counters]   Chrome on the counters page (#187's slot), whose
//                                                beacons the page server keeps, numbers only, in <dir>/chrome-page-counters.json
//                                                [--page popup]   the counters page whose script opens a popup window
//                                                when the kit posts to its server (#187's isolating slot, C3); this launch
//                                                alone adds --disable-popup-blocking
//                                                [--page pointerdown]   the shared page plus ruling 1168's
//                                                pointerdown-only button, the native matrix's alone
//   node scripts/repl-parity/scenes-mac.mjs activate <scene> --run <dir>    the run's process to the front (exit 1 if not)
//   node scripts/repl-parity/scenes-mac.mjs teardown-steps <scene> --run <dir>
//   node scripts/repl-parity/scenes-mac.mjs down <scene|all> --run <dir>   (exit 1 when something stays up or changed)
//   node scripts/repl-parity/scenes-mac.mjs restore-finder                  Finder's saved preferences written back
//   node scripts/repl-parity/scenes-mac.mjs finder-baseline take --prepared-at <time> | clear
//                                                the sitting's Finder snapshot (./finder-baseline.mjs); preflight, up
//                                                and down take --finder-baseline <time> to read it for that sitting
//   node scripts/repl-parity/scenes-mac.mjs front                           FrontWindowProbe's reading
//   node scripts/repl-parity/scenes-mac.mjs frontmost                       the frontmost app's {pid, bundleId} (lsappinfo)
//   node scripts/repl-parity/scenes-mac.mjs reactivate --bundle-id <id> --pid <n>   that app back in front (reactivateApp)
// `<dir>` is the run directory (absolute; created 0700); the run's scene state is `<dir>/scenes.json`.
import * as fs from 'node:fs';
import {basename, dirname, join, isAbsolute} from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PAGE_CONTROLS, PAGE_INITIAL, PAGE_TITLE, PAGE_VARIANTS, startScenePage} from '../native-matrix/fixtures/scene-page.mjs';
import {FIXTURE_BUNDLE_ID, FIXTURE_CONTROLS, FIXTURE_INITIAL, FOCUS_SWITCH, buildElectronFixture} from '../native-matrix/fixtures/electron-fixture.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from '../native-matrix/fixtures/chrome-for-testing.mjs';
import {
  activateApp, activateProcess, appWindows, appWindowState, awaitOwnLaunch, enginePids, frontmostProcess, frontWindow, windowOrder, openApp, readFinderPreferences, runningApps,
  showFolder, stopRecorded, writeFinderPreference,
} from './scenes-mac-device.mjs';
import {
  CLOSE_WINDOW_KEY, DESELECT_ALL_KEY, FINDER_DOMAIN, FINDER_FRAME, FINDER_PARTS, LIST_VIEW_KEY, SAVED_PREFERENCES, clearSavedPreferences, finderWindowProblems, preferenceWrites,
  readSavedPreferences, saveOriginalPreferences, savedRecordDistrust,
} from './scenes-mac-finder.mjs';
import {windowTitleOf} from './scenes-mac-text.mjs';
import {FINDER_BASELINE, bootedAt, clearFinderBaseline, newFinderWindows, readFinderBaseline, sittingBaseline, windowText, writeFinderBaseline} from './finder-baseline.mjs';
import {isSameLaunch, launchOf} from '../accept/fixture-app.mjs';
import {quote} from '../browser-parity/topology.mjs';
import {PARITY_CHECKOUT} from '../native-baseline/remote.mjs';
import {isGithubHosted, readRunnerRecord, venueFramesOf, venueTextEditViewOf} from '../hosted-sittings/runner.mjs';

const SCRIPT = fileURLToPath(import.meta.url);
export const TEXTEDIT_BUNDLE_ID = 'com.apple.TextEdit';
export const FINDER_BUNDLE_ID = 'com.apple.finder';

// TextEdit's run-owned document: a title line, one bold line (so the text area's attributed value has styling for the
// engine's valueMarkdown to render), and enough short lines to need the vertical scroll bar. The whole plain text stays
// under the engine's valueMarkdown cap (native/engine Walk.swift markdownMaxLength, 2,000 characters): the engine
// fetches the Markdown only for a value at most that long, so the document's observations carry it.
const TEXTEDIT_DOCUMENT = 'cua-scene.rtf';
export const TEXTEDIT_STYLED_LINE = 'Bold scene line';
export const TEXTEDIT_MARKDOWN_CAP = 2000;
const TEXTEDIT_LINES = ['cua scene document', TEXTEDIT_STYLED_LINE, ...Array.from({length: 60}, (_, i) => `Line ${String(i + 1).padStart(2, '0')}`)];
const rtfLine = line => (line === TEXTEDIT_STYLED_LINE ? `{\\b ${line}}` : line);
// The layouts the document can open in: TextEdit's default (wrapped to the window), or `wide-page` (M2b.1b's horizontal
// scroll cell): page layout (`\\viewkind1`, TextEdit's Wrap to Page) zoomed to 200% (`\\viewscale200`), so the page
// is wider than the scene window and its scroll area has horizontally scrollable content. The zoom is what does it:
// TextEdit ignores the paper width (`\\paperw28800`, 1440 points in twips) for the page view and lays the page out on
// its own paper size, which fits the window, its horizontal bar disabled (hold 1, 2026-10-21).
export const TEXTEDIT_LAYOUTS = Object.freeze({default: '', 'wide-page': '\\paperw28800\\paperh15840\\viewkind1\\viewscale200'});
// `view` ({width, height} in whole points, or none): TextEdit's own saved view size (`\\viewwN\\viewhN`, twips, 20 a
// point), which AppKit's RTF reader returns as NSViewSizeDocumentAttribute and TextEdit sizes the document's window from;
// without it an opened RTF takes its paper's width. Only a hosted runner's venue asks for one (ruling 1169;
// ../hosted-sittings/venue.mjs TEXTEDIT_DOCUMENT_VIEW): the words are inserted after the font table and nothing else
// changes, so the text and its attribute runs are the mini's, and with no view the bytes are.
const isPoints = n => Number.isSafeInteger(n) && n > 0;
export const textEditViewWords = view => {
  if (!isPoints(view?.width) || !isPoints(view?.height)) throw new Error(`a TextEdit view size is whole positive points {width, height}, not ${JSON.stringify(view)}`);
  return `\\vieww${view.width * 20}\\viewh${view.height * 20}`;
};
export const textEditDocument = ({layout = 'default', view = null} = {}) => {
  if (!Object.hasOwn(TEXTEDIT_LAYOUTS, layout)) throw new Error(`unknown TextEdit layout ${layout}; one of ${Object.keys(TEXTEDIT_LAYOUTS).join(', ')}`);
  const viewWords = view === null ? '' : textEditViewWords(view);
  return {name: TEXTEDIT_DOCUMENT, lines: [...TEXTEDIT_LINES],
    rtf: `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fswiss Helvetica;}}${viewWords}${TEXTEDIT_LAYOUTS[layout]}\\f0\\fs28 ${TEXTEDIT_LINES.map(rtfLine).join('\\par\n')}}\n`};
};

// Finder's run-owned folder: 200 files named without an extension, so the owner's show-extensions setting cannot change
// what a row is called.
const FINDER_FOLDER = 'cua-scene-finder';
// File 150 is the typing target and carries a long fixed name (240 ASCII characters, well inside APFS's 255-byte limit,
// still sorting between 149 and 151), so typing it is a long action: concurrent use needs the probe's post to fall
// inside the action's interval.
export const FINDER_TYPING_NAME = (() => {
  const head = 'scene-file-150-', filler = 'the-quick-brown-fox-jumps-over-the-lazy-dog-';
  return (head + filler.repeat(6)).slice(0, 240).replace(/-$/, 'x');
})();
const finderName = n => (n === 150 ? FINDER_TYPING_NAME : `scene-file-${String(n).padStart(3, '0')}`);
// Every file's modification and access time, set at up: a fixed date long past, so Finder's Date Modified column (whose
// cell is also the action's target) prints the same absolute date in every recording, never "Today" and the minute
// the run wrote the file.
export const FINDER_FILES_MODIFIED = '2026-01-15T12:00:00.000Z';
export const finderFolderFiles = () => Array.from({length: 200}, (_, i) => finderName(i + 1));

// A target is found by its `name` or `value` (compared as `match` says: `exact`, or `prefix` where the run cannot fix the
// whole text), or, unnamed, by its `subrole` or `orientation`.
const control = source => ({id, role, name}) => ({id, role, name, match: 'exact', source});
const windowButtons = [
  {id: 'close', role: 'AXButton', subrole: 'AXCloseButton', source: 'system-ui'},
  {id: 'minimize', role: 'AXButton', subrole: 'AXMinimizeButton', source: 'system-ui'},
  {id: 'fullScreen', role: 'AXButton', subrole: 'AXFullScreenButton', source: 'system-ui'},
];
const OPEN = 'open -g -a <app> through LaunchServices (-n for a new instance); pid recorded with its launch time';
const STOP = 'SIGTERM to the recorded pid while it is still that launch, then up to 5 s for it to exit';

export const SCENES = Object.freeze({
  textedit: {
    id: 'textedit', family: 'AppKit text', bundleId: TEXTEDIT_BUNDLE_ID, app: '/System/Applications/TextEdit.app', process: 'run',
    fixedState: {document: TEXTEDIT_DOCUMENT, format: 'rtf', lines: TEXTEDIT_LINES.length, firstLine: TEXTEDIT_LINES[0], styledLine: TEXTEDIT_STYLED_LINE, uiLanguage: 'en', windows: 1},
    // The title, with or without the `.rtf` the owner's show-extensions setting decides: a prefix.
    window: {title: 'cua-scene'},
    action: {click: TEXTEDIT_LINES[0]},
    placement: 'as TextEdit places a document window; recorded at up',
    // NSRequiresOpenUntitledWindowAtLaunch NO, in this process's argument domain only: AppKit's launch step that opens an
    // untitled document, or in its place the app-centric Open panel (NSShowAppCentricOpenPanelInsteadOfUntitledFile),
    // when no window is open yet is skipped. TextEdit reads the run's document concurrently, so that step could find
    // no window and raise the panel beside it (2026-10-31, twice). Read from AppKit (macOS 26.6.2, dyld_info
    // -disassemble): the open event's completion block (-[NSApplication _handleAEOpenEvent:]_block_invoke) calls
    // _doOpenUntitled only when _requiresOpeningUntitledWindowAtLaunch, no open or print event was handled and no window
    // is open; that gate is _NSGetBoolAppConfig of this key, read through NSUserDefaults, so a launch argument sets it.
    // NSCloseAlwaysConfirmsChanges NO, likewise (ruling 1292): System Settings' "Ask to keep changes when closing
    // documents" for this process alone, off whatever the image sets, so closing the edited run document (the warm-up's
    // put-back, reopenTextEdit) saves it in place as TextEdit autosaves and raises no save prompt. Off is macOS's own
    // default (the Lion behaviour), so this pins the default against an image that turns it on; it covers documents
    // that have a file. An untitled document with changes still asks on close (save it or delete it), so the cases'
    // save sheet on a new document (concurrent.sheet, #212's) is untouched: it passed under the default in 46204340204.
    launchArgs: ['-AppleLanguages', '(en)', '-ApplePersistenceIgnoreState', 'YES', '-NSRequiresOpenUntitledWindowAtLaunch', 'NO', '-NSCloseAlwaysConfirmsChanges', 'NO'],
    start: `${OPEN}, the run's document as the file`, stop: `${STOP}; the driver quits it through the engine first where it can (super+q, as the baseline does)`,
    typing: {target: 'document', mode: 'text', readBack: 'the document\'s AXValue contains the text sent'},
    targets: [
      {id: 'document', role: 'AXTextArea', value: TEXTEDIT_LINES[0], match: 'prefix', source: 'run'},
      // The title, with or without the `.rtf` the owner's show-extensions setting decides: a prefix.
      {id: 'window', role: 'AXWindow', name: 'cua-scene', match: 'prefix', source: 'run'},
      {id: 'styles', role: 'AXPopUpButton', name: 'Styles', match: 'exact', source: 'app-ui'},
      {id: 'alignment', role: 'AXRadioGroup', name: 'Alignment', match: 'exact', source: 'app-ui'},
      {id: 'spacing', role: 'AXPopUpButton', name: 'Spacing', match: 'exact', source: 'app-ui'},
      {id: 'lists', role: 'AXPopUpButton', name: 'Lists', match: 'exact', source: 'app-ui'},
      ...windowButtons,
      {id: 'scrollBar', role: 'AXScrollBar', orientation: 'AXVerticalOrientation', source: 'system-ui'},
    ],
  },
  finder: {
    id: 'finder', family: 'AppKit lists', bundleId: FINDER_BUNDLE_ID, app: '/System/Library/CoreServices/Finder.app', process: 'system',
    fixedState: {folder: FINDER_FOLDER, files: 200, modified: FINDER_FILES_MODIFIED, view: 'list', selection: null, chrome: {sidebar: false, statusBar: false, pathBar: false}, windows: 1},
    window: {title: FINDER_FOLDER},
    // A cell of row 005 other than its name: a click on a selected row's name starts a rename.
    action: {click: {rowCellOf: finderName(5)}},
    placement: 'as Finder places a folder window; recorded at up',
    start: 'open -g -a Finder <the run\'s folder>; the new window\'s number recorded', stop: 'never signalled; the driver toggles back what setup hid and closes the run\'s window through the engine (teardown-steps), and down checks it is gone and writes back any Finder preference still changed',
    // Type-select on the run's list, not the toolbar search field: a search would fill the run's window with the
    // owner's file names (a Spotlight query), and the field may be collapsed to a button. Typing a row's name selects it.
    // At the keyed route's ~1 ms per character the typed name spans about 240 ms: too short to aim a manual keystroke
    // at, so the matrix schedules the probe's post for Finder with `keystroke --at` inside the expected interval.
    typing: {target: 'file150', mode: 'type-select', text: FINDER_TYPING_NAME, readBack: 'the selected AXRow\'s name equals the text sent',
      expectedIntervalMs: FINDER_TYPING_NAME.length, keystroke: 'probe keystroke --at, scheduled inside the expected interval'},
    targets: [
      ...[1, 2, 50, 100, 125, 150, 199, 200].map(n => ({id: `file${String(n).padStart(3, '0')}`, role: 'AXRow', name: finderName(n), match: 'exact', source: 'run'})),
      {id: 'window', role: 'AXWindow', name: FINDER_FOLDER, match: 'exact', source: 'run'},
      windowButtons[0],
    ],
  },
  chrome: {
    id: 'chrome', family: 'Chromium web content', bundleId: CHROME_FOR_TESTING_BUNDLE_ID, app: null, process: 'run',
    fixedState: {title: PAGE_TITLE, page: PAGE_INITIAL, windows: 1},
    window: {title: PAGE_TITLE},
    action: {click: 'Scene option'},
    placement: {x: 80, y: 60, width: 1000, height: 760},
    start: `${OPEN}; the page served first by a detached process of the run`, stop: `${STOP}; the page server likewise`,
    typing: {target: 'notes', mode: 'text', readBack: 'the textarea\'s AXValue contains the text sent'},
    targets: PAGE_CONTROLS.map(control('fixture')),
  },
  electron: {
    id: 'electron', family: 'Electron', bundleId: FIXTURE_BUNDLE_ID, app: null, process: 'run',
    fixedState: {title: 'cua Electron fixture', fixture: FIXTURE_INITIAL, windows: 1},
    window: {title: 'cua Electron fixture'},
    action: {click: 'Fixture button'},
    placement: {x: 140, y: 100, width: 720, height: 560},
    start: OPEN, stop: STOP,
    typing: {target: 'text', mode: 'text', readBack: 'the text field\'s AXValue contains the text sent'},
    targets: FIXTURE_CONTROLS.map(control('fixture')),
  },
});
export const SCENE_IDS = Object.keys(SCENES);
// The scenes whose tree follows their window's frame: Finder's list exposes only the rows its window's height shows
// (hold 2b: rows 0-19 on one lane, 0-18 on the other). Setup pins its outer frame after the chrome toggles; each run still records the frame it read
// and the native-mac diff pairs two lanes only when it is one frame (native-mac-diff.mjs checkPair). The Electron
// fixture's six-row list always fits, and its window, like Chrome's, is placed by the run.
export const LIST_BEARING_SCENES = Object.freeze(['finder']);
const sceneOf = id => { if (!Object.hasOwn(SCENES, id)) throw new Error(`unknown scene ${id}; one of ${SCENE_IDS.join(', ')}`); return SCENES[id]; };

// The three pairs part 2 names, each taken in both directions; a driven scene's user window is the first pair naming it.
export const PAIRS = Object.freeze([['textedit', 'finder'], ['chrome', 'textedit'], ['electron', 'finder']]);
export const BACKGROUND_PAIRINGS = Object.freeze(PAIRS.flatMap(([a, b]) => [{driven: a, user: b}, {driven: b, user: a}]));
export const userWindowFor = driven => { sceneOf(driven); return BACKGROUND_PAIRINGS.find(p => p.driven === driven).user; };
// Concurrent use: a long typeText into each driven scene's typing target while a keystroke lands in TextEdit's document.
export const CONCURRENT_USE = Object.freeze({user: 'textedit', userTarget: SCENES.textedit.typing.target, driven: ['finder', 'chrome']});
// Its sheet variant: TextEdit opens the keep-or-delete sheet on super+w over a dirty untitled document (the run's saved
// document autosaves and closes without one), while the keystroke lands in the Electron fixture's text field. The
// driver runs `setup` then `steps` in order, every step on the driven TextEdit; the keystroke is posted during the last.
export const CONCURRENT_USE_SHEET = Object.freeze({user: 'electron', userTarget: SCENES.electron.typing.target, driven: 'textedit',
  document: 'untitled',
  setup: [{activate: 'electron'}],
  steps: [{pressKey: 'super+n'}, {typeText: 'cua sheet variant'}, {pressKey: 'super+w', expect: 'sheet', keystrokeDuring: true}]});

// The windows that are a person's: layer 0 (front-window.swift already filters) and at least 100 points each way, which
// leaves out the menu-bar-sized, never-on-screen windows Finder keeps.
export const documentWindows = windows => windows.filter(w => w.bounds.width >= 100 && w.bounds.height >= 100);
// The document windows the Finder refusal counts: only those on screen. Finder itself holds an off-screen layer-0
// window of document size, which a relaunch recreates with a new window number (observed 2026-10-19; the spec's
// Decision Log), and an off-screen window is never the focused or main window the engine observes, so it is reported
// as a note and does not refuse. A hidden Finder (Cmd-H) is the exception: every one of its windows reads off screen
// and comes back the moment the run activates Finder, so a hidden Finder refuses on its own (`finder_hidden`).
export const refusingWindows = windows => windows.filter(w => w.onScreen === true);

// The run's own processes and Finder window from its state: a recorded pid counts only while it is the same launch.
export function ownedProcesses(state, {launchOf: launch = launchOf} = {}) {
  const pids = new Set();
  for (const [id, record] of Object.entries(state.scenes ?? {})) {
    if (id === 'finder') continue;
    for (const r of [record, record.page]) if (r?.pid && isSameLaunch(r, {launchOf: launch})) pids.add(r.pid);
  }
  return {pids, finderWindow: state.scenes?.finder?.window?.number ?? null};
}

// The refusal preconditions. `running`: the processes of Chrome for Testing's, the fixture's and TextEdit's bundle ids;
// `finderWindows`: Finder's on-screen document windows; `finderHidden`: whether Finder is hidden (null: Finder runs but
// the reading failed, which refuses too, since a hidden Finder's windows would pass as off screen); `owned`:
// ownedProcesses(); `finderBaseline`: the sitting's snapshot (./finder-baseline.mjs), whose windows never refuse;
// `finderPresent`: the numbers of every window Finder has, on screen or not. -> [{code, message, pids? | windows?}].
export function refusals({running, finderWindows, finderHidden = false, owned, finderBaseline = null, finderPresent = finderWindows.map(w => w.number)}) {
  const out = [];
  for (const bundleId of [CHROME_FOR_TESTING_BUNDLE_ID, FIXTURE_BUNDLE_ID]) {
    const pids = running.filter(p => p.bundleId === bundleId && !owned.pids.has(p.pid)).map(p => p.pid);
    if (pids.length) out.push({code: 'foreign_scene_process', pids, message: `a process the run did not start runs ${bundleId}; quit it and re-run`});
  }
  const textEdit = running.filter(p => p.bundleId === TEXTEDIT_BUNDLE_ID && !owned.pids.has(p.pid)).map(p => p.pid);
  if (textEdit.length) out.push({code: 'textedit_running', pids: textEdit, message: 'TextEdit is running and is not the run\'s: its windows may be the owner\'s; quit it and re-run'});
  const foreign = newFinderWindows(finderWindows.filter(w => w.number !== owned.finderWindow), finderBaseline, finderPresent);
  if (foreign.length) out.push({code: 'finder_window', windows: foreign.map(w => w.number),
    message: `Finder has a window that is not the run's${finderBaseline ? ' and was not there when the sitting began' : ''} (${foreign.map(windowText).join('; ')}); close it and re-run`});
  if (finderHidden === true) out.push({code: 'finder_hidden', message: 'Finder is hidden; unhide it (click Finder in the Dock) and re-run'});
  if (finderHidden === null) out.push({code: 'finder_hidden_unknown', message: 'could not read whether Finder is hidden; re-run, and if it persists check front-window.swift\'s NSRunningApplication read over this session'});
  return out;
}

// Plain data for the driver: the definitions, pairings and targets.
export const describeScenes = () => ({scenes: SCENES, pairs: PAIRS, pairings: BACKGROUND_PAIRINGS, concurrentUse: CONCURRENT_USE, concurrentUseSheet: CONCURRENT_USE_SHEET});

// ---- On an observation's text: the scene window --------------------------------------------------------------------

// Whether an observation's text is of the scene's window: its header's title begins with the scene's `window.title`.
// The action's element is resolved by ./scenes-mac-text.mjs's actionIndex.
export const isSceneWindow = (text, id) => windowTitleOf(text)?.startsWith(sceneOf(id).window.title) ?? false;

// ---- The driver's steps around a scene ----------------------------------------------------------------------------------

// The key guard's target for a key into a scene: its process by pid, and for Finder (the system's process, which also
// holds the owner's windows) the run's window on top.
export const guardOf = (id, record) => ({pid: record.pid, bundleId: sceneOf(id).bundleId, ...(id === 'finder' ? {window: record.window.number} : {})});

// The steps that take a scene from up to its fixed state, in order: `{activate: <scene>}` (the `activate` command) and
// `{pressKey, guard}` (through the engine, sent only while the key guard finds `guard` in front). Finder: in front, list
// view, nothing selected, then `{visibleState: 'record'}` (the window's chrome as the owner sees it, observed before any
// toggle and saved beside the keys) and one `{chrome: <part>, shown: false}` per part (its toggle sent only while the
// window still shows it, at most twice; scenes-mac-finder.mjs toggleUntil). The preference keys do not say what the
// window draws, so they choose nothing here. Finally UserProbe pins the outer frame after the toggles that resize
// Finder, with checked CG read-back: at `finderFrame` (FINDER_FRAME; on a hosted runner the venue's, ruling 1169). The
// other scenes come up in their fixed state. -> [step].
export function setupSteps(id, record, {finderFrame = FINDER_FRAME} = {}) {
  if (sceneOf(id).id !== 'finder') return [];
  const guard = guardOf(id, record);
  return [{activate: 'finder'}, {pressKey: LIST_VIEW_KEY, guard}, {pressKey: DESELECT_ALL_KEY, guard}, {visibleState: 'record', guard},
    ...FINDER_PARTS.map(part => ({chrome: part, shown: false, guard})), {finderFrame}];
}
// The steps before `down`: Finder in front, each part toggled by observation until the window shows the saved
// `visible` chrome, `{visibleState: 'restored'}` (marked in the saved record), then the run's window closed. Without a
// saved visible state (a run that died before its setup observed) nothing was toggled and nothing is. The other scenes
// need none: down stops the run's process. -> [step].
export function teardownSteps(id, record, {visible = null} = {}) {
  if (sceneOf(id).id !== 'finder') return [];
  const guard = guardOf(id, record);
  const chrome = visible ? [...FINDER_PARTS.map(part => ({chrome: part, shown: visible[part] === true, guard})), {visibleState: 'restored'}] : [];
  return [{activate: 'finder'}, ...chrome, {pressKey: CLOSE_WINDOW_KEY, closes: 'window', guard}];
}

// The page's controls whose value Chromium exposes only once its accessibility tree has filled: the heading's level, the
// checkbox's and the radio buttons' states. The M1b.5 sitting kept a fixed state taken before they had filled (each
// carried an empty value; seconds later they read `Value: 1`, `0`, `1`, `0`), so every restart, observed later, differed
// from it in exactly those lines. Neither engine waits for a web area's contents (Enablement waits for the web area
// itself, as the vendor does), so the scene defines its fixed state as the filled page and the driver reads until it is.
const PAGE_VALUED = PAGE_CONTROLS.filter(c => ['AXHeading', 'AXCheckBox', 'AXRadioButton'].includes(c.role));
const subtreeEnd = (nodes, i) => { let j = i + 1; while (j < nodes.length && nodes[j].depth > nodes[i].depth) j++; return j; };
// What keeps a Skyshot of the Chrome scene from showing the filled page. -> [] or [{code: 'page_filling', controls, message}].
export function chromePageProblems(shot) {
  const nodes = Array.isArray(shot?.nodes) ? shot.nodes : [];
  const area = nodes.findIndex(n => n.role === 'AXWebArea' && n.title === PAGE_TITLE);
  const inside = area < 0 ? [] : nodes.slice(area + 1, subtreeEnd(nodes, area));
  const filled = control => inside.some(n => n.role === control.role && n.title === control.name && n.value !== '' && n.value !== null && n.value !== undefined);
  const missing = area < 0 ? PAGE_VALUED.map(c => c.id) : PAGE_VALUED.filter(c => !filled(c)).map(c => c.id);
  if (!missing.length) return [];
  return [{code: 'page_filling', controls: missing, message: area < 0 ? 'the scene page\'s web area is not in the window yet; observe again'
    : 'the scene page\'s controls do not carry their values yet (Chromium is still filling its tree); observe again'}];
}

// What keeps a Skyshot of the Electron scene from showing the fixture's page: its web area (titled as the window) and,
// inside it, every control the fixture puts on screen, by role and name (Chromium names a control by its title, its
// description or, for text, its value). Hold 2b's cua lane read the window with its second container empty, and the side
// reads had accepted that state, since the fixture's process is wholly the run's. The check is the side reads' (the
// state the lane's texts are kept against); a lane's own read without the page is still a difference in the diff.
// -> [] or [{code: 'page_filling', controls, message}].
const nameOf = node => [node.title, node.description, node.value];
export function electronPageProblems(shot) {
  const nodes = Array.isArray(shot?.nodes) ? shot.nodes : [];
  const area = nodes.findIndex(n => n.role === 'AXWebArea' && n.title === SCENES.electron.fixedState.title);
  const inside = area < 0 ? [] : nodes.slice(area + 1, subtreeEnd(nodes, area));
  const missing = FIXTURE_CONTROLS.filter(c => !inside.some(n => n.role === c.role && nameOf(n).includes(c.name))).map(c => c.id);
  if (!missing.length) return [];
  return [{code: 'page_filling', controls: missing, message: area < 0 ? 'the Electron fixture\'s web area is not in the window yet; observe again'
    : 'the Electron fixture\'s page does not hold all its controls yet; observe again'}];
}

// What the run owns in its Finder window, from the scene's record.
export const finderOwned = record => ({folder: basename(record.folder), folderPath: record.folder, files: finderFolderFiles()});
// What keeps an engine's Skyshot of the scene window from being the scene's fixed state, checked before anything of it
// is recorded: Finder's window by ./scenes-mac-finder.mjs; Chrome's page filled (chromePageProblems); Electron's page
// there (electronPageProblems); TextEdit's process is wholly the run's. -> [{code, message}].
export function fixedStateProblems(id, skyshot, record) {
  const scene = sceneOf(id).id;
  if (scene === 'finder') return finderWindowProblems(skyshot, finderOwned(record));
  if (scene === 'chrome') return chromePageProblems(skyshot);
  if (scene === 'electron') return electronPageProblems(skyshot);
  return [];
}

// ---- Device side ----------------------------------------------------------------------------------------------------

const STATE = 'scenes.json';
export const readState = run => { try { return JSON.parse(fs.readFileSync(join(run, STATE), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return {scenes: {}}; throw error; } };
export function writeState(run, state) {
  const temporary = join(run, `.${STATE}.${process.pid}`);
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2) + '\n', {mode: 0o600});
  fs.renameSync(temporary, join(run, STATE));
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// `env`, `platform`: the device's own, which the venue's reads check; `vm`: this machine's identity, which must be the
// record's (../hosted-sittings/runner.mjs boundVenue; vmIdentity when not given).
export const defaultIo = ({env = process.env, platform = process.platform, vm} = {}) => ({
  runningApps, appWindows, appWindowState, openApp, activateApp, showFolder, activateProcess, awaitOwnLaunch, stopRecorded, launchOf, now: Date.now, sleep,
  frontmostProcess: () => frontmostProcess(), frontWindow: () => frontWindow(), windowOrder: ({skipPids}) => windowOrder({skipPids}), enginePids: () => enginePids(),
  finderPid: () => runningApps(FINDER_BUNDLE_ID)[0]?.pid ?? null,
  finderPreferences: () => readFinderPreferences(), writeFinderPreference: (key, value) => writeFinderPreference(key, value), savedPreferencesFile: SAVED_PREFERENCES,
  finderBaselineFile: FINDER_BASELINE, bootedAt: () => bootedAt(),
  placeChrome: () => placeChromeForTesting(), buildElectron: () => buildElectronFixture(), spawnPage, pageLoaded: run => readPageLoaded(run),
  venueFrames: () => venueFramesOf(readRunnerRecord(), {env, platform, vm}), venueTextEditView: () => venueTextEditViewOf(readRunnerRecord(), {env, platform, vm}),
  hosted: () => isGithubHosted(env, platform),
});

// What the refusal check reads on the device. `sitting`: the lane's sitting (the journal's preparedAt), whose Finder
// snapshot is read only while it is that sitting's and this boot's (`finderBaseline`: {takenAt} when read, {ignored}
// when not; absent with no sitting).
export function preflight({run, io = defaultIo(), sitting = null}) {
  const running = [CHROME_FOR_TESTING_BUNDLE_ID, FIXTURE_BUNDLE_ID, TEXTEDIT_BUNDLE_ID].flatMap(id => io.runningApps(id));
  const finder = io.finderPid();
  const {windows, hidden} = finder ? io.appWindowState(finder) : {windows: [], hidden: false};
  const documents = documentWindows(windows);
  const finderWindows = refusingWindows(documents);
  const offScreen = documents.filter(w => !finderWindows.includes(w)).map(w => ({number: w.number, bounds: w.bounds}));
  const owned = ownedProcesses(readState(run), {launchOf: io.launchOf});
  const {baseline, ignored} = sitting ? sittingBaseline(readFinderBaseline(io.finderBaselineFile), {preparedAt: sitting, boot: io.bootedAt()}) : {baseline: null};
  return {refusals: refusals({running, finderWindows, finderHidden: hidden, owned, finderBaseline: baseline, finderPresent: windows.map(w => w.number)}), finderPid: finder, finderHidden: hidden,
    ...(sitting ? {finderBaseline: baseline ? {takenAt: baseline.takenAt} : {ignored}} : {}),
    finderWindows: finderWindows.map(w => w.number),
    ...(offScreen.length ? {finderOffScreenWindows: offScreen, finderOffScreenNote: 'Finder windows not on screen do not refuse: never the focused or main window'} : {})};
}
class Refused extends Error { constructor(list) { super(list.map(r => r.message).join('; ')); this.refusals = list; } }

// A new document window of `pid` (one not in `before`), polled for up to `boundMs`. With `onScreenOnly` (Finder, Chrome
// for Testing and the Electron fixture) only an on-screen window counts and more than one is an error: the run's window
// must be the one its open showed, never one of Finder's own off-screen windows, a document-size window a Chromium app
// lists but never shows, nor a window someone opened beside it. -> {number, bounds}.
async function awaitWindow(pid, {before = [], io, boundMs = 20_000, onScreenOnly = false}) {
  for (const t0 = io.now(); ;) {
    const fresh = documentWindows(io.appWindows(pid)).filter(w => !before.includes(w.number) && (!onScreenOnly || w.onScreen === true));
    if (onScreenOnly && fresh.length > 1) throw new Error(`${fresh.length} new windows of process ${pid} appeared (${fresh.map(w => w.number).join(', ')}); none is recorded as the run's`);
    if (fresh.length) return {number: fresh[0].number, bounds: fresh[0].bounds};
    if (io.now() - t0 >= boundMs) throw new Error(`no new window of process ${pid} within ${boundMs} ms`);
    await io.sleep(250);
  }
}
// Starts `app` as a new process of `bundleId` (none of which may run). -> {pid, at}, retained before waiting for a window.
async function startOwn({app, bundleId, files, args, io}) {
  const before = io.runningApps(bundleId).map(p => p.pid), startedAt = io.now();
  io.openApp({app, files, args, newInstance: true});
  return io.awaitOwnLaunch({bundleId, before, startedAt});
}
// How long TextEdit's one on-screen window must stay its only one before `up` records it: past the 1.3 s after which
// it raised its Open panel beside the document at launch (the unified log of 2026-10-31 14:00:28-30 PDT).
export const TEXTEDIT_HOLD_MS = 2500;
// TextEdit's window once it is the process's one on-screen document window and has stayed so for `holdMs`, polled for
// up to `boundMs`. The run's own launch opened only the run's document, ignoring saved state and with no untitled
// window at launch, so that window is the document's; the probe reads no window names (it never needs Screen
// Recording), so its title is checked later, by the engine's own reading (fixedStateProblems, the target guards). A
// second on-screen window is an error, never a choice: it would be the one in front. -> {number, bounds}.
async function awaitOnlyWindow(pid, {io, boundMs = 20_000, holdMs = TEXTEDIT_HOLD_MS}) {
  let alone = null;
  for (const t0 = io.now(); ;) {
    const shown = documentWindows(io.appWindows(pid)).filter(w => w.onScreen === true);
    if (shown.length > 1) throw new Error(`TextEdit has ${shown.length} on-screen windows (${shown.map(w => w.number).join(', ')}); the run's document must be its only one (a second at launch is likely its Open panel): none is recorded`);
    if (shown.length === 1 && alone?.number === shown[0].number) {
      if (io.now() - alone.since >= holdMs) return {number: shown[0].number, bounds: shown[0].bounds};
    } else {
      alone = shown.length === 1 ? {number: shown[0].number, since: io.now()} : null;
    }
    if (io.now() - t0 >= boundMs) {
      throw new Error(alone ? `TextEdit's window ${alone.number} was not its only one for ${holdMs} ms within ${boundMs} ms` : `no on-screen window of TextEdit (process ${pid}) within ${boundMs} ms`);
    }
    await io.sleep(250);
  }
}
// TextEdit's run document put back pristine (ruling 1292; ../native-matrix/matrix-device.mjs field-reopen), swapped so
// TextEdit never has no window (no window, it could be terminated or show its Open panel): a pristine copy opened first
// beside the edited one, then the edited one closed. The copy is the fixture's own bytes (textEditDocument, the record's
// layout and view) under the same file name, so the same window title, in a directory of its own (`reopened-<n>`
// beside the run's file: opening the edited document's own path only brings it forward). It opens in the same TextEdit
// process (`open -g -a`, no -n: the running instance takes it, so its pid, which R3's witness taps, the key guard checks
// and the lanes' binds name, stays the run's), as its one new on-screen window, held for `holdMs` (awaitNewWindow). Then
// `verify(window)` reads it (-> {ok: true, ...} | {fail}: the harness's digest check), and only then `close({pid,
// bounds})` closes the edited window (-> {pressed, sheet} | {fail}; the launch argument NSCloseAlwaysConfirmsChanges NO
// keeps the close from prompting, and a sheet it raised all the same is answered Don't Save or left unanswered), and
// `place(window, frame)` moves the copy to the scene's frame (-> {bounds} | {why, reason}), which the window list must
// then show it at. That frame is the one the edited window had at the first swap, kept on the scene's record (`frame`),
// so a second try after a copy left elsewhere aims where the first did, never at that copy's own frame. The copy, its
// path and window, is the scene's record from the close on. A new document is a new NSDocument and text view: no undo history,
// no text the typing left. Fail-closed, with why: a venue view the device no longer gives (venue-unbound, #560), a
// TextEdit that is no longer the recorded process (relaunched), a copy that did not open alone (reopen-failed) or did not verify (verify's own), a close not pressed (close-failed), a sheet
// not answered (sheet-unanswered) or a window still open after it (still-open), a frame not put back or not listed there
// (frame-changed). Before the close, a failure closes the copy again (it is unedited: no prompt), so the edited window
// stays the scene's. -> {reopened: true, window, previous, verified, closed} | {reopened: false, why, reason, window?,
// verified?, closed?}: `window` the copy's window once it is the scene's, where the window list shows it.
export const REOPEN_CLOSE_MS = 10_000;
const nearFrame = (a, b) => ['x', 'y', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) <= 2);
const frameText = b => [b.x, b.y, b.width, b.height].join(',');
// The run's document's new window: one on-screen document window of `pid` not in `before`, the only new one for `holdMs`.
async function awaitNewWindow(pid, {before, io, boundMs = 20_000, holdMs = TEXTEDIT_HOLD_MS}) {
  let alone = null;
  for (const t0 = io.now(); ;) {
    const fresh = documentWindows(io.appWindows(pid)).filter(w => w.onScreen === true && !before.includes(w.number));
    if (fresh.length > 1) throw new Error(`TextEdit showed ${fresh.length} new on-screen windows (${fresh.map(w => w.number).join(', ')}); the run's copy must be its only new one`);
    if (fresh.length === 1 && alone?.number === fresh[0].number) {
      if (io.now() - alone.since >= holdMs) return {number: fresh[0].number, bounds: fresh[0].bounds};
    } else alone = fresh.length === 1 ? {number: fresh[0].number, since: io.now()} : null;
    if (io.now() - t0 >= boundMs) throw new Error(alone ? `TextEdit's new window ${alone.number} was not its only new one for ${holdMs} ms within ${boundMs} ms` : `no new on-screen window of TextEdit (process ${pid}) within ${boundMs} ms`);
    await io.sleep(250);
  }
}
export async function reopenTextEdit({run, io = defaultIo(), verify, close, place, boundMs = REOPEN_CLOSE_MS}) {
  const state = readState(run), record = state.scenes.textedit;
  if (!Number.isSafeInteger(record?.pid) || !Number.isSafeInteger(record?.window?.number) || !record.document) return {reopened: false, why: 'scene-not-up', reason: 'the textedit scene is not up in this run'};
  const previous = record.window.number;
  const alive = () => io.runningApps(TEXTEDIT_BUNDLE_ID).some(p => p.pid === record.pid);
  const relaunched = when => ({reopened: false, why: 'relaunched', reason: `TextEdit (process ${record.pid}) is no longer running ${when}: the run's binds, taps and guards name that process`});
  if (!alive()) return relaunched('before its copy was opened');
  const shown = () => documentWindows(io.appWindows(record.pid));
  const old = shown().find(w => w.number === previous) ?? null;
  if (!old) return {reopened: false, why: 'window-off-screen', reason: `the scene's window ${previous} is not on screen: nothing to swap`};
  // A document opened with the venue's view size (a hosted runner's) is copied with it only while the venue still gives
  // that view, read again from the device's runner record bound to this VM and boot (#560, io.venueTextEditView): a
  // record missing, replaced or of another VM or boot writes no hosted view, and nothing is written or opened.
  const view = record.documentView?.view ?? null;
  if (view) {
    const fresh = io.venueTextEditView?.() ?? null;
    if (fresh?.width !== view.width || fresh?.height !== view.height) {
      return {reopened: false, why: 'venue-unbound', reason: `the venue's TextEdit view ${fresh ? `is ${fresh.width}x${fresh.height}` : 'is no longer given (no runner record of this machine and boot)'}, not the one the document was opened with (${view.width}x${view.height}): nothing was written or opened`};
    }
  }
  const reopened = (record.reopened ?? 0) + 1, frame = record.frame ?? old.bounds;
  const dir = join(dirname(record.document), `reopened-${reopened}`);
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  const document = join(dir, basename(record.document));
  fs.writeFileSync(document, textEditDocument({layout: record.layout ?? 'default', view}).rtf, {mode: 0o600});
  const before = shown().map(w => w.number);
  io.openApp({app: record.app, files: [document]});
  let window;
  try { window = await awaitNewWindow(record.pid, {before, io}); } catch (error) {
    return {reopened: false, why: 'reopen-failed', reason: error.message};
  }
  if (!alive()) return relaunched('after its copy was opened');
  // Before the close, a failure leaves the edited window the scene's: the copy, unedited, closed again.
  const undo = async failed => { await close({pid: record.pid, bounds: window.bounds}); return {reopened: false, ...failed}; };
  const verified = await verify(window);
  if (verified?.fail) return undo({...verified.fail, verified});
  const closed = await close({pid: record.pid, bounds: old.bounds});
  if (closed?.fail) return undo({...closed.fail, verified, closed});
  if (closed?.pressed !== 0) return undo({why: 'close-failed', reason: `window ${previous}'s close button was not pressed (${closed?.pressed ?? 'no button found'})`, verified, closed});
  if (closed.sheet === 'unanswered') return undo({why: 'sheet-unanswered', reason: `closing window ${previous} raised a sheet with no Don't Save button: it was left unanswered`, verified, closed});
  for (const t0 = io.now(); shown().some(w => w.number === previous);) {
    if (io.now() - t0 >= boundMs) return undo({why: 'still-open', reason: `window ${previous} was still open ${boundMs} ms after its close button was pressed${closed.sheet === 'answered' ? ' and its sheet answered Don\'t Save' : ''}`, verified, closed});
    await io.sleep(250);
  }
  if (!alive()) return relaunched('after its edited window closed');
  const write = w => writeState(run, {...state, scenes: {...state.scenes, textedit: {...record, document, window: w, frame, reopened}}});
  write(window);
  const placed = await place(window, frame);
  if (placed?.why) return {reopened: false, why: placed.why, reason: placed.reason, window, verified, closed};
  // Put back only where the window list shows it: the move's own read-back is Accessibility's, the binds' the list's.
  const listed = shown().find(w => w.number === window.number) ?? null;
  const at = {number: window.number, bounds: listed?.bounds ?? placed.bounds};
  write(at);
  if (!listed || !nearFrame(listed.bounds, frame)) {
    return {reopened: false, why: 'frame-changed', reason: `window ${window.number} is listed ${listed ? `at ${frameText(listed.bounds)}` : 'nowhere'} after its move, not at the scene's ${frameText(frame)}`, window: at, verified, closed};
  }
  return {reopened: true, window: at, previous, verified, closed};
}
// Launches `app` and waits for its window (`awaitOne`: awaitWindow's new window by default); a launch whose window never
// comes is stopped again, since it is the run's. -> {pid, at, window}.
async function launchOwn({io, awaitOne = pid => awaitWindow(pid, {io}), ...options}) {
  const launch = await startOwn({...options, io});
  try { return {...launch, window: await awaitOne(launch.pid)}; }
  catch (error) { await io.stopRecorded(launch); throw error; }
}
// How long `up chrome` waits, once Chrome's window is there, for the page to report its load (scene-page.mjs's beacon):
// a loopback page loads in well under a second, so the bound only catches a page that never loads (a blocked script, a
// crashed renderer, a tab that is not the page).
export const PAGE_LOAD_MS = 15_000;
async function awaitPageLoad(run, page, {io, boundMs = PAGE_LOAD_MS, pollMs = 100}) {
  for (const t0 = io.now(); ;) {
    const loaded = io.pageLoaded(run);
    // Only this launch's server's report: spawnPage removed any earlier one, and the port names the server.
    if (loaded?.port === page.port) return loaded;
    if (io.now() - t0 >= boundMs) throw new Error(`the scene page did not report its load within ${boundMs} ms (no beacon from ${page.url}); Chrome and the page are stopped`);
    await io.sleep(pollMs);
  }
}
const placementArgs = ({x, y, width, height}) => [`--window-position=${x},${y}`, `--window-size=${width},${height}`];
// Chrome for Testing's switches: its own profile, no first-run, sync, default-browser or keychain prompt, no network
// beyond the loopback page (no component updates, no media-router discovery, which would ask for Local Network access),
// no translation (the page also declares itself untranslatable, scene-page.mjs, and the profile turns the offer off,
// chromePreferences), and no argument but the URL that is not a switch: Chrome opens every non-switch argument as a
// tab (chromeArgsProblems). AI Mode off (AimEnabled, its kill switch; ruling 1370): Chrome 155 shows "Ask Google or type a
// URL" in the omnibox only once AI Mode's server eligibility, fetched at startup into the launch's new profile, says
// eligible, else "Search Google or type a URL" (chrome/browser/ui/views/omnibox/omnibox_placeholder_util.cc,
// components/omnibox/browser/aim_eligibility_service.cc; AimServerEligibilityEnabled and AimServerRequestOnStartupEnabled
// are on by default in aim_eligibility_service_features.cc), so which one a launch showed raced that fetch: sitting B
// on H read one on each lane. With it off, every launch shows the second, the one every committed chrome golden reads.
// Not a field trial: no study of the pinned build's testing config touches these features on mac.
export const CHROME_DISABLED_FEATURES = Object.freeze(['MediaRouter', 'DialMediaRouteProvider', 'Translate', 'TranslateUI', 'OptimizationHints', 'AimEnabled']);
// `popups`: the popup page's launch (#187's isolating slot, C3), whose script opens its popup with no user gesture, which
// Chrome's popup blocker would refuse: that launch alone adds --disable-popup-blocking.
export const chromeArgs = ({userDataDir, url, placement = SCENES.chrome.placement, popups = false}) => [
  `--user-data-dir=${userDataDir}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--password-store=basic',
  '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps',
  `--disable-features=${CHROME_DISABLED_FEATURES.join(',')}`, ...(popups ? ['--disable-popup-blocking'] : []), ...placementArgs(placement), '--new-window', url];
// The arguments of a Chrome launch that are not switches, other than the page's URL at the end. Chrome opens each as a
// tab: the first sitting's `-AppleLanguages (en-US)` pair (the per-process UI language, 5bb0d13f) left `(en-US)` as
// such an argument, the diagnosis of U3 read from the code and the records: a tab of that name opened beside the scene
// page, the window's title became another tab's, and every guarded Chrome cell refused on both lanes alike ("the scene
// window was not the app's front window"), while the MacBook's earlier Chrome trees, which passed, predate the pair.
// The second sitting's check.sceneWindow row (the title and the tabs) confirms or refutes it. -> [argument].
export const chromeArgsProblems = args => args.slice(0, -1).filter(a => !a.startsWith('--'));
// The scene page is English and the sitting's Macs run in Korean, so Chrome for Testing would offer to translate it (a
// bubble in the fixed state, seen in the MacBook window although Translate was disabled as a feature). The guards are
// the page's notranslate declaration, the profile's translate preference off with English accepted, and the disabled
// features. Chrome's own UI follows the system's language (Korean on the sitting's Macs): --lang does not set it on
// macOS, and the per-process AppleLanguages pair cannot be passed without the stray tab above. The scene's targets are
// the page's controls, whose names are the page's own, so no check depends on Chrome's UI language.
export const chromePreferences = () => ({translate: {enabled: false}, intl: {accept_languages: 'en-US,en'}});
// Every launch of the scene, a restart included, gets a new profile under the run directory holding only
// chromePreferences, so each is Chrome's first run. A restart on the first launch's profile came up as a later run of
// it: the omnibox's placeholder turned from "Search Google or type a URL" to "Ask Google or type a URL" (the mini's
// goldens recording, 2026-10-20), so the fixed state never matched again. The likely cause, read from Chromium's source
// and not observed: the AI-mode eligibility a run fetches is stored in the profile and read at the next start
// (components/omnibox/browser/aim_eligibility_service.cc). Down removes the profile once Chrome has exited.
// -> the profile's path.
function freshChromeProfile(run) {
  const userDataDir = fs.mkdtempSync(join(run, 'chrome-user-data-'));
  fs.mkdirSync(join(userDataDir, 'Default'), {mode: 0o700});
  fs.writeFileSync(join(userDataDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
  return userDataDir;
}
// `extra`: Chromium switches the fixture is launched with besides its own (#244's variant: a feature turned on), each a
// `--` switch, since Electron would take any other argument for a path to open.
export const electronArgs = ({userDataDir, placement = SCENES.electron.placement, extra = []}) => [
  `--cua-fixture-user-data=${userDataDir}`, `--cua-fixture-bounds=${[placement.x, placement.y, placement.width, placement.height].join(',')}`, FOCUS_SWITCH, ...extra];

// Brings one scene up. -> the scene's record: {scene, app, bundleId, pid, at?, window, setup, ...}, where `setup` lists
// the driver's steps to the fixed state (setupSteps). Finder's also carries the chrome `preferences` read before its
// window opened, and `savedPreferences` says when the owner's values were saved and whether that record was `kept`
// from earlier (this run's earlier up, or a run that died before restoring them). `electronExtra`: the fixture's extra
// switches (electronArgs), kept in its record as `extraArgs`.
// On a GitHub-hosted runner the device's runner record names the venue setup chose clear of replayd's alerts (ruling
// 1169; ../hosted-sittings/venue.mjs): Chrome for Testing and the fixture are launched at its frames and Finder's
// window pinned at its own, so every scene the device brings up there, whichever driver asks, stands where both sides
// stand. Elsewhere (no record) each scene keeps its own frame. Chrome's and the fixture's record keep the frame they
// were launched at (`launchFrame`: {frame, from: 'venue' | 'scene'}).
const launchFrameOf = (id, frames) => (frames?.[id] ? {frame: frames[id], from: 'venue'} : {frame: SCENES[id].placement, from: 'scene'});
export async function upScene(id, {run, chromeApp, electronApp, electronExtra = [], layout, page, io = defaultIo(), sitting = null}) {
  const scene = sceneOf(id), state = readState(run);
  if (state.scenes[id]) throw new Error(`scene ${id} is already up in this run; bring it down first`);
  if (layout !== undefined && id !== 'textedit') throw new Error('--layout applies to the textedit scene only');
  const pageProblem = pageVariantProblem(id, page);
  if (pageProblem) throw new Error(pageProblem);
  if (electronExtra.length && id !== 'electron') throw new Error('--electron-arg applies to the electron scene only');
  const notSwitch = electronExtra.find(a => typeof a !== 'string' || !/^--[\w-]/.test(a));
  if (notSwitch !== undefined) throw new Error(`--electron-arg takes a switch (--name or --name=value), not ${JSON.stringify(notSwitch)}`);
  const checked = preflight({run, io, sitting});
  if (checked.refusals.length) throw new Refused(checked.refusals);
  const frames = io.venueFrames?.() ?? null;
  let record;
  if (id === 'textedit') {
    // On a hosted runner the venue's view size, so the opened document's window stands clear of the alerts (ruling 1169).
    const view = io.venueTextEditView?.() ?? null;
    const doc = textEditDocument({layout, view}), dir = join(run, 'textedit'), file = join(dir, doc.name);
    fs.mkdirSync(dir, {recursive: true, mode: 0o700});
    fs.writeFileSync(file, doc.rtf, {mode: 0o600});
    record = {app: scene.app, document: file, ...(layout && layout !== 'default' ? {layout} : {}), ...(view ? {documentView: {view, from: 'venue'}} : {}), ...await launchOwn({app: scene.app, bundleId: scene.bundleId, files: [file], args: scene.launchArgs, io,
      awaitOne: pid => awaitOnlyWindow(pid, {io})})};
  } else if (id === 'finder') {
    const folder = join(run, 'finder', FINDER_FOLDER), pid = checked.finderPid;
    if (!pid) throw new Error('Finder is not running');
    fs.mkdirSync(folder, {recursive: true, mode: 0o700});
    const modified = new Date(FINDER_FILES_MODIFIED);
    for (const name of finderFolderFiles()) {
      fs.writeFileSync(join(folder, name), `${name}\n`, {mode: 0o600});
      fs.utimesSync(join(folder, name), modified, modified);
    }
    // Read before the window opens: the owner's values, to be written back at down. A kept record that cannot say what
    // the owner's windows showed refuses here: restoring from it would leave the run's toggles in Finder's windows, and
    // this run's setup would take its hidden window for the owner's.
    const preferences = io.finderPreferences(), existing = readSavedPreferences(io.savedPreferencesFile);
    const distrust = existing && savedRecordDistrust(existing, preferences);
    if (distrust) throw new Error(`Finder's saved preferences (${io.savedPreferencesFile}) cannot be restored from: ${distrust}. Run \`node scripts/repl-parity/scenes-mac.mjs restore-finder\` to write the keys back, set the sidebar, status bar and path bar in Finder's View menu as you had them, then bring the scene up again`);
    // Every window Finder has right before the open, on screen or not, is not the run's.
    const before = documentWindows(io.appWindows(pid)).map(w => w.number);
    io.openApp({app: scene.app, files: [folder]});
    const window = await awaitWindow(pid, {before, io, onScreenOnly: true});
    // Saved once the run owns its window (no toggle can follow a failed up), from the reading taken before the open.
    const {savedAt, kept} = saveOriginalPreferences(io.savedPreferencesFile, preferences);
    // `before` is kept: down finder holds every window on screen then that is not among them, nor the run's, as one the
    // run left, by number alone.
    record = {app: scene.app, folder, pid, window, finderBefore: before, preferences, savedPreferences: {savedAt, kept}};
  } else if (id === 'chrome') {
    const app = chromeApp ?? (await io.placeChrome()).appPath, userDataDir = freshChromeProfile(run);
    record = {scene: id, bundleId: scene.bundleId, app, userDataDir, launchFrame: launchFrameOf(id, frames)};
    try {
      record.page = await io.spawnPage(run, page === undefined ? {} : {page});
      // An open can start Chrome without yielding an unambiguous launch identity.
      record.launchAttempted = true;
      Object.assign(record, await startOwn({app, bundleId: scene.bundleId, args: chromeArgs({userDataDir, url: record.page.url, popups: page === 'popup', placement: record.launchFrame.frame}), io}));
      // On screen only: a fresh Chrome for Testing can list another document-size window ahead of the one it shows, and
      // up recorded that one (#187's slot of 2026-11-05: 64065 recorded, 64056 the only one on screen).
      record.window = await awaitWindow(record.pid, {io, onScreenOnly: true});
      // Up returns once the page has loaded, not when the window appears: the window comes before the page's document.
      record.page.loadedAt = (await awaitPageLoad(run, record.page, {io})).at;
    } catch (error) {
      // Use down's cleanup even before up completed: remove the profile only after both processes stop, or keep their
      // launch identities and the profile in state so a later down can finish (including when stopping itself throws).
      writeState(run, {...state, scenes: {...state.scenes, [id]: record}});
      await downScene(id, {run, io});
      throw error;
    }
  } else {
    const app = electronApp ?? io.buildElectron().appPath, userDataDir = join(run, 'electron-user-data');
    fs.mkdirSync(userDataDir, {recursive: true, mode: 0o700});
    const launchFrame = launchFrameOf(id, frames);
    // The window the fixture shows (it is Chromium: a document-size window it lists but never shows can come first, as
    // Chrome's did in #187's slot; pilot B's vendor side recorded one, run 45274556933).
    record = {app, userDataDir, ...(electronExtra.length ? {extraArgs: [...electronExtra]} : {}), launchFrame,
      ...await launchOwn({app, bundleId: scene.bundleId, args: electronArgs({userDataDir, extra: electronExtra, placement: launchFrame.frame}), io,
        awaitOne: pid => awaitWindow(pid, {io, onScreenOnly: true})})};
  }
  record = {scene: id, bundleId: scene.bundleId, ...record};
  record.setup = setupSteps(id, record, frames?.finder ? {finderFrame: frames.finder} : {});
  writeState(run, {...state, scenes: {...state.scenes, [id]: record}});
  return record;
}

const recordOf = (id, run) => {
  const record = readState(run).scenes[sceneOf(id).id];
  if (!record) throw new Error(`scene ${id} is not up in this run`);
  return record;
};

// Brings an up scene's process to the front (`open -a`, which activates the running instance) and polls for up to
// `boundMs` until the frontmost process is the run's, by pid, and for Finder until the run's window (by its number) is
// its top window. When Finder is in front with any layer-0 window above the run's, the run's folder is opened
// again (`open -a Finder <folder>`), once: Finder brings the window already showing that folder to the front and
// touches no other. Only while the run's window is on screen, since otherwise the open would make a new window. Nor is
// Finder activated at all unless one on-screen reading before the activation shows the run's window: an activated
// Finder with no window on screen opens a new one (pilot B). That reading also serves the first poll, so Finder's
// activation costs no extra probe: an activation puts no other process's window above Finder's, so the run's window on
// top before it is on top after it once Finder is frontmost; but a raise waits for a reading taken after it.
// -> {scene, ok, frontmost, topWindow?, raised?, runWindow?, reason?, windowOrder?, framePin?, toTop?}; ok false names what was in front instead and,
// for Finder, where the run's window stood (`runWindow`: its place among Finder's on-screen windows, front first, and
// its bounds; null when it is not among them), nothing guessed.
// `top` (a user window's activation for a background row; ruling 1221, H2): Finder's path stays as it is, its raise the
// folder opened again, and is said as `toTop` below; any other scene's also waits, within the
// same bound, until the run's window is the top layer-0 window, as Finder's does: `open -a` can make the process
// frontmost with its window not on top. Only when that wait misses, and only on a GitHub-hosted runner, is the run's own
// window raised (AXRaise through the harness's helper, `io.raiseWindow`; ../native-matrix/panel-ax.swift raise, which
// refuses off a hosted runner too), once, and read on top within `raiseMs`; off a hosted runner a miss is not ok and
// nothing is raised. `toTop`: {path 'waited' | 'raised', ms since the activation, topBefore (the top window at the first
// reading with the process frontmost: its bundle, number and layer, whether it is the run's process's; an owner's Claude
// or Chrome by name alone), raise? (the helper's answer)}.
export async function activateScene(id, {run, io = defaultIo(), boundMs = 5000, pollMs = 250, top = false, raiseMs = 2000}) {
  const record = recordOf(id, run), finder = sceneOf(id).id === 'finder', waitsTop = top && !finder;
  // The engine's own windows (the agent cursor's display-wide panel, #235, ordered above the window it acts in and never
  // key) are passed over, as every front reading of the harness passes over them; any other process's window counts.
  const skipPids = io.enginePids();
  let frontmost = null, topWindow = null, order = [], raised = false;
  const finish = out => {
    const windowOrder = windowOrderEvidence(order, record);
    const result = {...out, windowOrder, ...(record.framePin ? {framePin: record.framePin} : {})};
    // Also keep device-side evidence when an enclosing setup/teardown throws and its caller retains only a sentence.
    fs.appendFileSync(join(run, 'activation-guards.jsonl'), JSON.stringify({at: io.now(), ...result}) + '\n', {mode: 0o600});
    return result;
  };
  if (finder) {
    order = io.windowOrder({skipPids});
    if (!order.some(w => w.ownerPid === record.pid && w.number === record.window.number && w.onScreen !== false)) return finish({scene: id, ok: false, frontmost: null, runWindow: null,
      reason: 'the run\'s Finder window is not on screen (closed, minimized or on another Space): Finder is not activated, since an activated Finder with no window on screen opens a new one'});
  }
  io.activateApp(record.app);
  let readBefore = finder, reads = 0, topBefore, skippedBefore = [], skippedAtTop = [];
  const t0 = io.now(), isRun = w => w?.ownerPid === record.pid && w.number === record.window.number;
  // The top wait's reading (fix wave I5): every on-screen window, the engine's own (skipPids: both roots' processes,
  // the vendor's CUAService overlay as cua's cursor) passed over here and kept, as h3's read keeps them.
  const topOrder = () => {
    const all = io.windowOrder({skipPids: []});
    skippedAtTop = all.filter(w => skipPids.includes(w.ownerPid)).slice(0, 5).map(w => ({bundleId: w.ownerBundleId ?? null, number: w.number ?? null, layer: w.layer ?? 0}));
    return all.filter(w => !skipPids.includes(w.ownerPid));
  };
  const toTop = (path, extra = {}) => ({path, ms: io.now() - t0, topBefore: topBefore ?? null, ...(skippedBefore.length ? {skipped: skippedBefore} : {}), ...extra});
  for (;;) {
    frontmost = io.frontmostProcess();
    reads += 1;
    const fresh = !readBefore;
    if (finder && fresh) order = io.windowOrder({skipPids});
    readBefore = false;
    if (frontmost?.pid === record.pid && waitsTop) {
      order = topOrder();
      if (topBefore === undefined) { topBefore = topSeen(order[0], record); skippedBefore = skippedAtTop; }
      if (isRun(order[0])) return finish({scene: id, ok: true, frontmost, reads, toTop: toTop('waited')});
    } else if (frontmost?.pid === record.pid) {
      if (!finder) return {scene: id, ok: true, frontmost, reads};
      // One CGWindowList snapshot supplies both the top and the run's position. Separate front/per-app reads can
      // disagree; a missing top reading used to be reported as a foreign window without any evidence of one.
      topWindow = order[0] ?? null;
      if (top && topBefore === undefined) topBefore = topSeen(topWindow, record);
      if (topWindow?.ownerPid === record.pid && topWindow.number === record.window.number)
        return finish({scene: id, ok: true, frontmost, topWindow: {ownerPid: topWindow.ownerPid, number: topWindow.number, bounds: topWindow.bounds}, ...(raised ? {raised} : {}),
          ...(top ? {toTop: toTop(raised ? 'raised' : 'waited')} : {})});
      const index = order.findIndex(w => w.ownerPid === record.pid && w.number === record.window.number);
      // Raising is a single attempt, not an exemption: even a run-owned blocker must be gone on a later CG read.
      if (!raised && fresh && index > 0) { io.showFolder(record.app, record.folder); raised = true; }
    }
    if (io.now() - t0 >= boundMs) break;
    await io.sleep(pollMs);
  }
  if (!finder) order = waitsTop ? topOrder() : io.windowOrder({skipPids});
  if (frontmost?.pid !== record.pid) return finish({scene: id, ok: false, frontmost: frontmost ? {bundleId: frontmost.bundleId ?? null} : null, reads, reason: `the run's process ${record.pid} is not frontmost within ${boundMs} ms`,
    ...(top ? {toTop: toTop(raised ? 'raised' : 'waited')} : {})});
  if (waitsTop) return finish(await raisedToTop({record, io, order, isRun, toTop, readOrder: topOrder, boundMs, pollMs, raiseMs, out: {scene: id, frontmost, reads}}));
  const place = runWindowPlace(order, record);
  const targetIndex = order.findIndex(w => w.ownerPid === record.pid && w.number === record.window.number);
  const foreign = targetIndex < 0 ? null : order.slice(0, targetIndex).find(w => w.ownerPid !== record.pid);
  const blocker = foreign ? windowOwner(foreign) : null;
  const reason = place === null ? "the run's window is not in the on-screen layer-0 snapshot (closed, minimized, another Space, or unreadable)"
    : blocker ? `another process's window is on top: ${blocker.name}${blocker.pid === undefined ? '' : ` (pid ${blocker.pid})`}`
    : `${place.order} other Finder window${place.order === 1 ? ' is' : 's are'} above the run's window`;
  return finish({scene: id, ok: false, frontmost, ...(blocker ? {blocker} : {}), ...(raised ? {raised} : {}), runWindow: place,
    reason: `the run's Finder is frontmost but its top window is not the run's window: ${reason}`, ...(top ? {toTop: toTop(raised ? 'raised' : 'waited')} : {})});
}
// A `top` activation whose wait missed (activateScene): on a hosted runner the run's own window raised once and read on
// top within `raiseMs`; anywhere else not ok, nothing raised. -> the activation's answer, before `finish`.
async function raisedToTop({record, io, order, isRun, toTop, readOrder, boundMs, pollMs, raiseMs, out}) {
  if (isRun(order[0])) return {...out, ok: true, toTop: toTop('waited')};
  const missed = `the run's window is not the top window within ${boundMs} ms: ${topNamed(order[0], record)} is`;
  if (io.hosted?.() !== true) return {...out, ok: false, toTop: toTop('waited'), reason: `${missed}; not raised off a GitHub-hosted runner`};
  const own = order.find(isRun);
  if (!own?.bounds) return {...out, ok: false, toTop: toTop('waited'), reason: `${missed}; it is not on screen to raise`};
  if (!io.raiseWindow) return {...out, ok: false, toTop: toTop('waited'), reason: `${missed}; no raise helper was given`};
  let raise;
  // A raise that threw is no raise (fix wave M3): its own path, not ok.
  try { raise = io.raiseWindow(record.pid, [own.bounds.x, own.bounds.y, own.bounds.width, own.bounds.height].join(',')); } catch (error) {
    const failed = String(error?.message ?? error).slice(0, 160);
    return {...out, ok: false, toTop: toTop('raiseFailed', {raise: {error: failed}}), reason: `${missed}; its raise failed: ${failed}`};
  }
  for (const r0 = io.now(); ;) {
    await io.sleep(pollMs);
    order = readOrder();
    if (isRun(order[0])) return {...out, ok: true, toTop: toTop('raised', {raise})};
    if (io.now() - r0 >= raiseMs) break;
  }
  return {...out, ok: false, toTop: toTop('raised', {raise}), reason: `the run's window is not the top window after its raise: ${topNamed(order[0], record)} is`};
}
// The top window as `toTop` keeps it, and as a reason names it: an owner's Claude or Chrome by name alone, as the
// window-order evidence keeps them; any other window by its bundle, number and layer.
const topSeen = (w, record) => {
  if (!w) return null;
  const owned = w.ownerPid === record.pid;
  return !owned && privateWindowOwner(w) ? {ownerName: w.ownerName ?? 'unknown process'} : {bundleId: w.ownerBundleId ?? null, number: w.number ?? null, layer: w.layer ?? 0, owned};
};
const topNamed = (w, record) => {
  const seen = topSeen(w, record);
  return !seen ? 'no window' : seen.ownerName ? `${seen.ownerName}'s window` : `${seen.bundleId ?? 'an unnamed process'}'s window ${seen.number}`;
};
// The run's Finder window among Finder's document windows (`windows`, as appWindows reads them: {number, bounds,
// onScreen}), or null when it is gone.
const runWindowIn = (windows, record) => windows.find(w => w.number === record.window.number) ?? null;
const finderRunWindow = (io, record) => runWindowIn(documentWindows(io.appWindows(record.pid)), record);
// The run's place among Finder's windows within that SAME on-screen ordering, never a second reading.
const runWindowPlace = (windows, record) => {
  const shown = windows.filter(w => w.ownerPid === record.pid), order = shown.findIndex(w => w.number === record.window.number);
  return order < 0 ? null : {order, bounds: shown[order].bounds};
};
const privateWindowOwner = window => /claude|chrome/i.test(`${window.ownerName ?? ''} ${window.ownerBundleId ?? ''}`);
const windowOwner = window => {
  const name = window.ownerName ?? 'unknown process';
  return privateWindowOwner(window) ? {name} : {pid: window.ownerPid, name};
};
// Prefix through the run's window. If absent, preserve the observed list and explicitly say the target was absent;
// never call those windows "above" an unobserved target. Claude/Chrome carry a name and absolutely nothing else.
const windowOrderEvidence = (windows, record) => {
  const index = windows.findIndex(w => w.ownerPid === record.pid && w.number === record.window.number);
  return {runWindowFound: index >= 0, windows: (index < 0 ? windows : windows.slice(0, index + 1)).map(w =>
    privateWindowOwner(w) ? {ownerName: w.ownerName ?? 'unknown process'}
      : {ownerPid: w.ownerPid, ownerName: w.ownerName ?? 'unknown process', layer: w.layer ?? 0, number: w.number, bounds: w.bounds})};
};

// Puts the app the owner had in front before a driver's run back in front at its end (every scene activates its own
// app, so the run otherwise leaves a scene app or Finder where the owner had, say, Terminal): only while that app still
// runs as the same process, and never a scene app, whose windows may be the run's or which the run has stopped.
// `front` is the frontmost reading taken before the run ({pid, bundleId} or null). -> {reactivated, inFront?, required?,
// reason?}: `required: false` when there is nothing to put back (nothing recorded, a scene app, the process gone), so
// a put-back that did not hold is anything else (activated but not in front, an activation refused while it runs).
export const SCENE_BUNDLE_IDS = Object.freeze(SCENE_IDS.map(id => SCENES[id].bundleId));
const REACTIVATE_WAIT_MS = 2000;
export async function reactivateApp(front, {io = defaultIo()} = {}) {
  if (!front?.bundleId) return {reactivated: false, required: false, reason: 'nothing was recorded in front'};
  if (SCENE_BUNDLE_IDS.includes(front.bundleId)) return {reactivated: false, required: false, reason: 'the app in front was a scene app; it is not brought back'};
  const runs = () => io.runningApps(front.bundleId).some(p => p.pid === front.pid);
  if (!runs()) return {reactivated: false, required: false, reason: 'the app is no longer running as the process that was in front'};
  // By pid, so another instance of the app is never the one activated and an exit after the check above launches
  // nothing (the activator refuses); then a bounded wait, since the activation completes asynchronously.
  const out = io.activateProcess({bundleId: front.bundleId, pid: front.pid});
  if (!out.activated) return {reactivated: false, ...(runs() ? {} : {required: false}), reason: out.reason};
  for (const t0 = io.now(); ;) {
    if (io.frontmostProcess()?.pid === front.pid) return {reactivated: true, inFront: true};
    if (io.now() - t0 >= REACTIVATE_WAIT_MS) return {reactivated: true, inFront: false};
    await io.sleep(100);
  }
}

// The driver's steps before `down` (teardownSteps), from the run's record and, for Finder, the owner's saved visible
// chrome. -> [step].
// Once the run's Finder window is gone there is nothing to toggle or close, and activating Finder would open a window
// of Finder's own (activateScene), so there are none.
export function teardownFor(id, {run, io = defaultIo()}) {
  const record = recordOf(id, run);
  if (sceneOf(id).id !== 'finder') return teardownSteps(id, record);
  if (!finderRunWindow(io, record)) return [];
  return teardownSteps(id, record, {visible: readSavedPreferences(io.savedPreferencesFile)?.visible ?? null});
}

// Writes back each Finder chrome key that still differs from the owner's saved value and reads them again. The keys
// alone cannot bring back what Finder's windows draw (Finder reads them only at launch), so where a visible state was
// saved, the record ends only once a teardown has also marked it restored in a window; otherwise the record is kept,
// so the next run's teardown restores it, and the output says so (`visibleRestored: false`, `visibleNote`).
// -> {preferences: {restored, wrote, remaining, savedAt, visibleRestored?, visibleNote?}} (`saved: false` instead of
// `savedAt` when nothing was saved), so the output says which run's record it restored.
//
// Finder writes its keys from its own process, later than the toggle that changed them, so a key can read as the
// owner's straight after the write and then take Finder's late value, or read Finder's value while the restore's write
// is landing (pilot B's first take-down: ShowSidebar, right after the teardown's toggle-back). So every key is read back
// after a settle (RESTORE_SETTLE_MS) and written again where it differs, until one settled reading needs no write, for
// at most RESTORE_ROUNDS rounds. A key that never reads back fails, naming the owner's value (`reason`).
export const RESTORE_SETTLE_MS = 1000, RESTORE_ROUNDS = 3;
export async function restoreFinder({io = defaultIo()} = {}) {
  const record = readSavedPreferences(io.savedPreferencesFile);
  if (!record) return {preferences: {restored: true, wrote: [], remaining: [], saved: false}};
  let current = io.finderPreferences();
  const distrust = savedRecordDistrust(record, current), wrote = new Set();
  // Each round writes every key that differs, waits the settle and reads all three again. It ends at the first round
  // that wrote nothing and whose settled reading matched the owner's values (so a successful restore takes one round
  // past its last write), or after RESTORE_ROUNDS rounds, whatever the last reading says.
  for (let round = 1; ; round++) {
    const writes = preferenceWrites(current, record.saved);
    for (const {key, value} of writes) { io.writeFinderPreference(key, value); wrote.add(key); }
    await io.sleep(RESTORE_SETTLE_MS);
    current = io.finderPreferences();
    if ((!writes.length && !preferenceWrites(current, record.saved).length) || round === RESTORE_ROUNDS) break;
  }
  const remaining = preferenceWrites(current, record.saved).map(w => w.key);
  // An untrusted record (savedRecordDistrust) has no visible state a teardown could restore: it ends once its keys are
  // back, and the owner is told to check the View menu. A trusted one with an unrestored visible state is kept.
  const visibleRestored = distrust ? false : record.visible ? Boolean(record.visibleRestoredAt) : null;
  if (!remaining.length && (distrust || visibleRestored !== false)) clearSavedPreferences(io.savedPreferencesFile);
  const visibleNote = distrust
    ? `Finder's windows may still draw a run's hidden chrome: the saved record ${distrust.replace(/^it /, '')}; set the sidebar, status bar and path bar in Finder's View menu as you had them (Finder reads the keys only at launch)`
    : 'Finder\'s windows may still draw the run\'s hidden chrome: no window was toggled back here, and Finder reads the keys only at launch; the record is kept, so the next Finder scene\'s teardown restores it (or set the parts back in Finder\'s View menu)';
  return {preferences: {restored: !remaining.length, wrote: [...wrote], remaining, savedAt: record.savedAt,
    ...(visibleRestored === null ? {} : {visibleRestored}),
    ...(visibleRestored === false ? {visibleNote} : {}),
    ...(remaining.length ? {reason: unrestored(remaining, record.saved)} : {})}};
}

// Brings one scene down: stops only what the run recorded at its launch. Finder: writes back what the hiding still
// leaves changed in Finder's preferences (restoreFinder; also with no record, for a run that died after saving), and is
// down once the run's window is gone. The keys are written back with the window still open too (a teardown that could
// not reach the window must not leave them hidden; Finder reads them only at launch, so the open window is unchanged),
// and the saved record stays until a teardown has brought the window's chrome back. -> {scene, down: boolean, ...}; a
// scene still up (a process that would not exit, Finder's window still open or a preference not restored) stays in the
// state so a later down can finish it.
// One scene's answer to `down` (downScene) as the put-back keeps it (#612): whether it is
// down and was up, how many of its processes were stopped and remained, the page server's likewise, and the fixed
// sentence of a skip ("gone or no longer the run's launch": the app had already gone before the put-back quit it); a
// Finder window left open or its residue by count. Never a pid, a window's text or a reason that may quote one.
const countOf = list => (Array.isArray(list) ? list.length : null);
const stoppedOf = s => ({stopped: countOf(s.stopped), remaining: countOf(s.remaining), ...(typeof s.skipped === 'string' ? {skipped: s.skipped} : {})});
export const sceneDownOf = a => ({scene: a?.scene ?? null, down: a?.down === true, ...(typeof a?.wasUp === 'boolean' ? {wasUp: a.wasUp} : {}),
  ...(a?.stopped && typeof a.stopped === 'object' ? stoppedOf(a.stopped) : {}), ...(a?.page && typeof a.page === 'object' ? {page: stoppedOf(a.page)} : {}),
  ...(a?.windowOpen === true ? {windowOpen: true} : {}), ...(Array.isArray(a?.residue) ? {residue: a.residue.length} : {})});

// `down all`'s journal of each scene's answer (sceneDownOf), one line as each completes; and its reading: the lines
// that parse, or null when there is no journal.
export const SCENES_DOWN_FILE = 'scenes-down.jsonl';
// Every scene down, the last up first, each answer journaled as it completes (SCENES_DOWN_FILE), so a later scene's
// throw or a cut-off step loses none of the earlier ones. -> the aggregate {down, scenes}.
export async function downAll(run, {down = downScene} = {}) {
  const journal = join(run, SCENES_DOWN_FILE);
  fs.writeFileSync(journal, '', {mode: 0o600});
  const results = [];
  for (const id of [...SCENE_IDS].reverse()) {
    const result = await down(id, {run});
    fs.appendFileSync(journal, `${JSON.stringify(sceneDownOf(result))}\n`);
    results.push(result);
  }
  return {down: results.every(r => r.down), scenes: results};
}
export function readScenesDown(run) {
  let text;
  try { text = fs.readFileSync(join(run, SCENES_DOWN_FILE), 'utf8'); } catch { return null; }
  return text.split('\n').filter(Boolean).flatMap(line => { try { const s = JSON.parse(line); return s && typeof s.scene === 'string' ? [s] : []; } catch { return []; } });
}
export async function downScene(id, {run, io = defaultIo()}) {
  sceneOf(id);
  const state = readState(run), record = state.scenes[id];
  if (!record) {
    if (id !== 'finder') return {scene: id, down: true, wasUp: false};
    const {preferences} = await restoreFinder({io});
    return {scene: id, down: preferences.restored, wasUp: false, ...(preferences.saved === false ? {} : {preferences}),
      ...(preferences.restored ? {} : {reason: preferences.reason})};
  }
  let result;
  if (id === 'finder') {
    const windows = documentWindows(io.appWindows(record.pid)), open = Boolean(runWindowIn(windows, record));
    const {preferences} = await restoreFinder({io});
    const kept = preferences.saved === false ? {} : {preferences};
    // A window on screen now (the run's gone) that Finder did not have at up is one the run left or one opened during
    // it, judged by number alone (the windows Finder had then, `finderBefore`; none recorded: every window counts):
    // never closed here, since only the run's window is the run's.
    const before = new Set(record.finderBefore ?? []);
    const left = open ? [] : refusingWindows(windows).filter(w => !before.has(w.number));
    const residue = left.map(w => w.number);
    const reasons = [
      ...(residue.length ? [`Finder has a window on screen that is not the run's and was not there when the scene came up (${left.map(windowText).join('; ')}); close it, then run down finder again`] : []),
      ...(preferences.restored ? [] : [preferences.reason])];
    if (open) result = {down: false, windowOpen: true, ...kept, reason: [`the run's Finder window is still open; send the teardown steps (teardown-steps finder), then run down again`, ...reasons].join('. ')};
    else result = {down: reasons.length === 0, ...kept, ...(residue.length ? {residue} : {}), ...(reasons.length ? {reason: reasons.join('. ')} : {})};
  } else {
    // Without a captured identity no browser is safe to signal; only absence can release an attempted launch's profile.
    const stopped = id === 'chrome' && record.launchAttempted && !record.pid
      ? {stopped: [], remaining: io.runningApps(CHROME_FOR_TESTING_BUNDLE_ID).map(p => p.pid), skipped: 'browser launch was not identified; none is safe to signal'}
      : await io.stopRecorded(record);
    const page = record.page ? await io.stopRecorded(record.page) : null;
    result = {down: !stopped.remaining.length && !page?.remaining.length, stopped, ...(page ? {page} : {})};
    // Chrome's profile is the launch's alone (freshChromeProfile): removed once Chrome has exited, never under it.
    if (id === 'chrome' && result.down) fs.rmSync(record.userDataDir, {recursive: true, force: true, maxRetries: 3});
  }
  if (result.down) { const {[id]: _, ...rest} = state.scenes; writeState(run, {...state, scenes: rest}); }
  return {scene: id, ...result};
}

// The sitting's Finder snapshot (./finder-baseline.mjs): `take` writes Finder's document windows now, on screen or not,
// for the sitting `preparedAt` in this boot, replacing an earlier sitting's; `clear` removes it.
// -> {preparedAt, bootedAt, takenAt, windows} | {cleared}.
export function finderBaseline(action, {io = defaultIo(), preparedAt} = {}) {
  if (action === 'clear') return clearFinderBaseline(io.finderBaselineFile);
  if (action !== 'take') throw new Error('finder-baseline take --prepared-at <time> | clear');
  const finder = io.finderPid();
  return writeFinderBaseline(finder ? documentWindows(io.appWindows(finder)) : [], {file: io.finderBaselineFile, at: new Date(io.now()).toISOString(), preparedAt, boot: io.bootedAt()});
}

// Why a restore did not hold: each key that did not read back, with the owner's value and the command that sets it.
const ownerValue = (key, value) => (value === null ? `unset (defaults delete ${FINDER_DOMAIN} ${key})` : `${value} (defaults write ${FINDER_DOMAIN} ${key} -bool ${value})`);
const unrestored = (remaining, saved) => `Finder's preferences did not read back as the owner's after the restore: ${remaining.map(key => `${key}: the owner's value is ${ownerValue(key, saved?.[key] ?? null)}`).join('; ')}; run restore-finder again, and if it persists set each as given (or in Finder's View menu)`;

// The page server, detached from the command that starts it so it outlives the ssh session; it writes {url, port} into
// the run directory once it listens, {port, at} once the page's load beacon arrives (PAGE_LOADED, read by
// readPageLoaded), and stops on SIGTERM. On the counters page (`page: 'counters'`) it also keeps the latest counters
// beacon, numbers only, with the time it came (PAGE_COUNTERS, read by readPageCounters); a beacon older than the one kept
// (by its sequence) is dropped.
const PAGE_LOADED = 'chrome-page-loaded.json';
export const PAGE_COUNTERS = 'chrome-page-counters.json';
const readRunJson = (run, name) => { try { return JSON.parse(fs.readFileSync(join(run, name), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
export const readPageLoaded = run => readRunJson(run, PAGE_LOADED);
// The latest counters beacon: {seq, length, counts, receivedAt}, or null before the first.
export const readPageCounters = run => readRunJson(run, PAGE_COUNTERS);
// Why `up <id> --page <page>` is refused, or null.
export function pageVariantProblem(id, page) {
  if (page === undefined) return null;
  if (id !== 'chrome') return '--page applies to the chrome scene only';
  return PAGE_VARIANTS.includes(page) ? null : `--page is ${PAGE_VARIANTS.join(' or ')}, not ${page}`;
}
export async function spawnPage(run, {boundMs = 10_000, page = 'shared'} = {}) {
  const ready = join(run, 'chrome-page.json');
  fs.rmSync(ready, {force: true});
  fs.rmSync(join(run, PAGE_LOADED), {force: true});
  fs.rmSync(join(run, PAGE_COUNTERS), {force: true});
  const child = spawn(process.execPath, [SCRIPT, 'serve-page', '--run', run, ...(page === 'shared' ? [] : ['--page', page])], {detached: true, stdio: 'ignore'});
  child.unref();
  for (const t0 = Date.now(); Date.now() - t0 < boundMs; await sleep(100)) {
    let served;
    try { served = JSON.parse(fs.readFileSync(ready, 'utf8')); } catch { continue; }
    return {pid: child.pid, at: launchOf(child.pid), url: served.url, port: served.port, ...(page === 'shared' ? {} : {variant: page})};
  }
  try { process.kill(child.pid, 'SIGTERM'); } catch {}
  throw new Error(`the scene page did not start within ${boundMs} ms`);
}
const writeAtomically = (file, value) => {
  const temporary = `${file}.${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify(value) + '\n', {mode: 0o600});
  fs.renameSync(temporary, file);
};
async function servePage(run, variant = 'shared') {
  let port = null, kept = -1;
  const onCounters = record => { if (record.seq > kept) { kept = record.seq; writeAtomically(join(run, PAGE_COUNTERS), {...record, receivedAt: Date.now()}); } };
  const page = await startScenePage({page: variant, onReady: () => writeAtomically(join(run, PAGE_LOADED), {port, at: Date.now()}), ...(variant === 'counters' || variant === 'popup' ? {onCounters} : {})});
  port = page.port;
  writeAtomically(join(run, 'chrome-page.json'), {url: page.url, port: page.port});
  process.once('SIGTERM', () => page.close().then(() => process.exit(0)));
}

// The shell command that runs this CLI in the device's harness checkout (for topology.mjs's remoteCommand).
export const sceneCommand = (args, {checkout = PARITY_CHECKOUT} = {}) => `cd ${checkout} && node scripts/repl-parity/scenes-mac.mjs ${args.map(quote).join(' ')}`;

// A command's exit status: 1 when a refusal holds, a scene stays up after down, an activation fails or Finder's
// preferences stay changed, else 0.
export const exitCodeFor = out => (out?.refusals?.length || out?.down === false || out?.ok === false || out?.preferences?.restored === false ? 1 : 0);

// ---- CLI --------------------------------------------------------------------------------------------------------------

// --electron-arg may repeat (its values are kept in order); every other flag takes its last value.
export function parse(argv) {
  const [command, ...rest] = argv, flags = {'electron-arg': []}, positional = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--electron-arg') { flags['electron-arg'].push(rest[i + 1]); i++; } else if (rest[i].startsWith('--')) { flags[rest[i].slice(2)] = rest[i + 1]; i++; } else positional.push(rest[i]);
  }
  return {command, positional, flags};
}
const runDir = flags => {
  const run = flags.run;
  if (!run || !isAbsolute(run)) throw new Error('--run <absolute directory> is required');
  fs.mkdirSync(run, {recursive: true, mode: 0o700});
  return fs.realpathSync(run);
};

export async function main(argv, {raiseWindow = null, enginePids = null} = {}) {
  const {command, positional: [target], flags} = parse(argv);
  switch (command) {
    case 'describe': return describeScenes();
    case 'preflight': return preflight({run: runDir(flags), sitting: flags['finder-baseline'] ?? null});
    case 'place-chrome': return placeChromeForTesting(flags.cache ? {cacheRoot: flags.cache} : {});
    case 'build-electron': return buildElectronFixture(flags.cache ? {cacheRoot: flags.cache} : {});
    case 'front': return frontWindow();
    case 'frontmost': return frontmostProcess();
    case 'reactivate': return reactivateApp({bundleId: flags['bundle-id'], pid: Number(flags.pid)});
    case 'up': return upScene(target, {run: runDir(flags), chromeApp: flags['chrome-app'], electronApp: flags['electron-app'], electronExtra: flags['electron-arg'], layout: flags.layout, page: flags.page,
      sitting: flags['finder-baseline'] ?? null});
    case 'activate': {
      if (flags['top-window'] !== undefined && flags['top-window'] !== 'yes') throw new Error('--top-window yes is the one value');
      const given = {...(raiseWindow ? {raiseWindow} : {}), ...(enginePids ? {enginePids} : {})};
      return activateScene(target, {run: runDir(flags), top: flags['top-window'] === 'yes', ...(Object.keys(given).length ? {io: {...defaultIo(), ...given}} : {})});
    }
    case 'teardown-steps': return {scene: target, steps: teardownFor(target, {run: runDir(flags)})};
    case 'restore-finder': return restoreFinder();
    case 'finder-baseline': return finderBaseline(target, {preparedAt: flags['prepared-at']});
    case 'down': {
      const run = runDir(flags);
      return target === 'all' ? downAll(run) : downScene(target, {run});
    }
    case 'serve-page': await servePage(runDir(flags), flags.page ?? 'shared'); return undefined;
    default: throw new Error('usage: scenes-mac.mjs describe | preflight | place-chrome | build-electron | front | up <scene> | activate <scene> | teardown-steps <scene> | down <scene|all> (--run <dir>) | restore-finder | finder-baseline take|clear');
  }
}

if (process.argv[1] && SCRIPT === fs.realpathSync(process.argv[1])) {
  main(process.argv.slice(2)).then(
    out => { if (out !== undefined) process.stdout.write(JSON.stringify(out) + '\n'); process.exitCode = exitCodeFor(out); },
    error => { process.stdout.write(JSON.stringify({error: error.message, ...(error.refusals ? {refusals: error.refusals} : {})}) + '\n'); process.exitCode = 1; });
}
