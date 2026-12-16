// One lane of the native matrix on a device (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Verification
// system parts 4 and 5; `scripts/native-matrix.mjs run|cell`): for each of --runs runs, the whole hold from the
// admission to the put-back, and one CellResult (./cell-result.mjs) in `<out>/run-<n>/result.json`.
//
// A run, in order:
//   1. this checkout clean (the device's harness checkout must be at its commit), then the live hold's `begin`
//      (./live-device.mjs: the refusals, the owner's front app and Finder saved on the device, the engine stopped)
//   2. the approved home prepared under the admission (scripts/native-baseline/prepare.mjs, which stops the engine
//      again), the serve's preflight for --host and --engine, the approved engine checked against --approved-engine and
//      this checkout's build
//   3. the plan's scenes up (scripts/repl-parity/scenes-mac.mjs) with Finder's setup steps, each window that would
//      overlap an alert window moved clear of it (placeScenes, ruling 1154), then the engine those steps used stopped,
//      so the lane's engine is the one its first call launches; the window readers compiled once into the run directory,
//      and the screen's windows kept as the paste rows' alert baseline (./matrix-device.mjs)
//   4. the activation watcher started (`watch start`, its pid kept), the lane connected (./lane.mjs), every scene bound
//      by path with its window brought to the front first, so the bind's text (getApp emits it) is the run's own window
//   4a. the warm-up (ruling 1278 (b), ./warm-up-run.mjs): one typeText through the lane's engine into each text venue up,
//      each field put back by the harness's own Accessibility write, recorded (meta.warmUp) and never judged; on a
//      GitHub-hosted runner only
//   5. the frontmost regime: each target's app activated (a harness step), its speed cells (getAXState, getScreenshot,
//      listApps; --samples each) and finding-elements cell, then its method cases (./plan.mjs); TextEdit's Open panel
//      and Save sheet each case on an opening of its own, placed in the strip and closed by the harness (./panels.mjs);
//      every case's timing row written, a case that ended untimed NO VERDICT by its own cause (fillTimings)
//   6. the background regime: per pairing the user scene activated, its window read as the user window, and each case
//      of the driven target run with the oracle's reading before and after the act (./matrix-device.mjs read, the focus
//      probe after); keys only through the key guard's user-window case; a paste or typeText act only between two alert
//      checks; the windowless app (the "app with no window" refusal) brought up for its pairing and quit after it
//   6a. the input sections (inputSections): the owner's input source and per-context preference saved on the device,
//      the Latin source selected with the preference off; the probe cells (./probe-run.mjs: concurrent use on Finder and
//      Chrome behind TextEdit's document, its sheet variant behind the Electron fixture, intervention fires and the
//      pre-action refusal on TextEdit in front), then the Korean and Unicode matrix (./unicode-run.mjs); the source and
//      the preference restored after, whatever happened
//   7. the launch path (the Electron fixture; TextEdit's is an owner option, ./plan.mjs OWNER_OPTIONS): the user
//      window in front, the scene down, the launch's intent journaled on the device, the app observed by its path
//      through the engine's own call (its text never leaves the cell), the launched process journaled by pid and start
//      time, the oracle read, the outcome read, and the launched process quit in a `finally`
//   7a. the key-route cell alone (ruling 1198, a diagnostic writing no row): TextEdit's Open panel, the device's AX half
//      and taps around one Escape, the panel closed (./key-route-run.mjs)
//   8. end_task; the watcher's liveness read once more, the watcher stopped and every activation it saw accounted for
//      against the steps' device-clock windows (./oracle.mjs accountActivations); the lane closed; every journaled
//      launch quit (an intent kept); the Electron fixture's accessibility record exported into the run's output unless
//      the launch path's down already did (exportElectronMode); the live hold's `recover` (the put-back: Finder's chrome and keys, every scene down, the input source
//      and per-context preference, the engine stopped, the apps and Finder checked, the owner's front app by activation
//      alone); the launch intents settled once the recovery stopped the serve and the engine (the put-back again when
//      that quit an app); the approved home's cleanup (the engine stopped again); the engine and helper attestations
//      judged
//
// Coverage is proven, never assumed: every step that can activate an app answers its device-clock window (`at`; a js
// cell's from ./lane.mjs), the watcher's liveness is read with every oracle reading and once before it is stopped, and an
// activation no step accounts for, a watcher gone or a record lost leaves the run incomplete (its judged rows invalid).
//
// Nothing of a window the run does not own leaves the device: cells return judgments and counts, the device reads
// return the run's own pids and other apps' bundle ids. The owner's Chrome and Claude Desktop are never touched: the
// scenes are Chrome for Testing and the run's own fixture, the put-back restores the front app by activation alone.
// A key is sent only under scripts/accept/key-guard.mjs; a skip whose front is not one of the run's windows (the owner
// at the Mac) stops the run. A possible system alert around a paste stops the run without touching it.
import * as fs from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {quote} from '../browser-parity/topology.mjs';
import {AX_FULL, LIST_APPS, SCRATCH_GUARD, SCREENSHOT} from '../native-baseline/cells.mjs';
import {assertEngineOptions, checkApprovedEngine, engineProblem} from '../native-baseline/engine.mjs';
import {HOSTS} from '../native-baseline/remote.mjs';
import {hostedRunOf} from '../hosted-sittings/runner.mjs';
import {BACKGROUND_PAIRINGS, CONCURRENT_USE, CONCURRENT_USE_SHEET, SCENES} from '../repl-parity/scenes-mac.mjs';
import {cellResult, invalidateJudged, validateCellResult, writeCellResult} from './cell-result.mjs';
import {checkVendorPreflight} from './goldens.mjs';
import {BIND} from './goldens-cells.mjs';
import {PROBE_POINTS, takeProbeReading} from './probe-readings.mjs';
import {BIND_MS, LaneTimeout, connectLane, helpersOf} from './lane.mjs';
import {caseCells, findingCell, launchCell, launchCheckCell, selectCell} from './matrix-cells.mjs';
import {accountActivations, judgeInterference, userWindowOf} from './oracle.mjs';
import {manifestOf} from './manifest.mjs';
import {caseId, casesOf, FOCUS_REASONS, isPanelTarget, MATRIX_SCENE_ARGS, methodTimingId, OWNER_OPTIONS, SCENE_OF, SPEED_EXTRA, SPEED_EXTRA_JUDGE, speedExtraCases, speedExtraOpIds, speedExtraOps, WINDOWLESS_BUNDLE_ID} from './plan.mjs';
import {closePanel, closeUntitledDocument, openPanelOf, PanelCloseStopped, panelWindowsIn, PanelStuck, tagOpening, untitledDocument} from './panels.mjs';
import {finishProbeWitness, isObservationRow, PROBE_ROWS, probeCells, ResetBlocked, SHEET_DIAGNOSTIC_ENV} from './probe-run.mjs';
import {finishWitness, postControls, rowPosts, startWitness} from './witness.mjs';
import {keyRouteSection, refuseKeyRouteOffRunner, refuseKeyRouteUnattested} from './key-route-run.mjs';
import {guardCause, sendsPointer} from './alert-guard.mjs';
import {placeWindows} from '../hosted-sittings/alert-guard.mjs';
import {activate, activated, activationOf, AlertGuarded, appsOf, caseRow, device, focusOf, js, keyReading, mark, notActivated, PASTING, push, read, readKeyAt, skippedReadings, step, Stop,
  activateUser, guardLane, guardRow, keepToTop, noteGuard, userWindowSeen} from './steps.mjs';
import {ABC, UNICODE_PLAN, unicodeRowsOf} from './unicode-plan.mjs';
import {malformedBaseline, ownerInputNow, venueInputMarks} from './owner-input.mjs';
import {REFOCUS_THROUGH, unicodeSection} from './unicode-run.mjs';
import {FixtureChanged, typingWarmUp} from './warm-up-run.mjs';
import {finishStopCapture, snapshotStop, writeStopCapture} from './stop-capture-run.mjs';

export {PASTING};

export const DEFAULT_RUN = 'Library/Caches/cua-harness/native-matrix';
export const DEFAULT_RUNS = 3;
export const DEFAULT_SAMPLES = 10;
export const REFUSED = 2;
const SCENE_ORDER = ['textedit', 'finder', 'chrome', 'electron'];

// The whole matrix, and what each registry cell runs of it (./registry.mjs). `id` names the plan in every result
// (meta.planId); only a 'full' plan's results count toward the verdict (./summary.mjs).
export const FULL_PLAN = Object.freeze({
  id: 'full', frontmost: ['textedit', 'openPanel', 'savePanel', 'finder', 'chrome', 'electron'], speed: true, finding: true,
  background: [...BACKGROUND_PAIRINGS, {driven: 'openPanel', user: 'finder'}, {driven: 'windowless', user: 'finder'}],
  // The probe cells (./probe-run.mjs) and the Korean and Unicode matrix (./unicode-run.mjs), between the background
  // regime and the launch path (which leaves its scene down).
  concurrent: CONCURRENT_USE.driven, sheet: true, intervention: ['fires', 'firesPaste', 'preAction'], unicode: UNICODE_PLAN,
  launch: [{scene: 'textedit', user: 'finder'}, {scene: 'electron', user: 'finder'}],
});
const EMPTY_PLAN = {frontmost: [], speed: false, finding: false, background: [], concurrent: [], sheet: false, intervention: [], unicode: null, launch: []};
// The speed-extra cell's rows (ruling 1228, F; ./plan.mjs SPEED_EXTRA): the timings the judge judges those ops on alone
// (ruling 1232), and the controls' it reports beside their base.
export const SPEED_EXTRA_IDS = Object.freeze(Object.keys(SPEED_EXTRA).flatMap(t => [...speedExtraCases(t, 'timed').map(c => methodTimingId(t, c)), ...speedExtraOpIds(t)]));
export const SPEED_CONTROL_IDS = Object.freeze(Object.keys(SPEED_EXTRA).flatMap(t => speedExtraCases(t, 'control').map(c => methodTimingId(t, c))));
const NARROWABLE = [...FULL_PLAN.frontmost, 'windowless'];
// A plan narrowed to one target (and for the background, one user): the registry's `cell <name> --scene --user`. Its id
// is 'full' only for the whole matrix.
export function planOf(kind, {scene = null, user = null} = {}) {
  if (scene !== null && !NARROWABLE.includes(scene)) throw new Error(`--scene is one of ${NARROWABLE.join(', ')}`);
  if (user !== null && !SCENE_ORDER.includes(user)) throw new Error(`--user is one of ${SCENE_ORDER.join(', ')}`);
  const plan = narrowed(kind, {scene, user});
  if (!plan.frontmost.length && !plan.background.length && !plan.launch.length && !plan.concurrent.length && !plan.sheet && !plan.intervention.length && !plan.unicode?.fields.length && !plan.keyRoute) {
    const option = OWNER_OPTIONS.find(o => kind === 'launch' && o.section === 'launch' && o.id.startsWith(`${scene}/`));
    throw new Error(`the ${kind} cell has nothing to run for${scene ? ` --scene ${scene}` : ''}${user ? ` --user ${user}` : ''}${option ? `: ${option.option} (${option.reason})` : ''}`);
  }
  const id = kind === 'matrix' && scene === null && user === null ? 'full' : `${kind}${scene ? `:${scene}` : ''}${user ? `@${user}` : ''}`;
  return {...plan, id};
}
function narrowed(kind, {scene, user}) {
  // --scene names a target exactly: textedit is the document, openPanel its Open panel, savePanel its Save sheet.
  const front = t => !scene || t === scene;
  const back = p => (!scene || p.driven === scene) && (!user || p.user === user);
  switch (kind) {
    case 'matrix': return {...FULL_PLAN, frontmost: FULL_PLAN.frontmost.filter(front), background: FULL_PLAN.background.filter(back), launch: FULL_PLAN.launch.filter(l => !scene || l.scene === scene)};
    case 'method': return {...EMPTY_PLAN, frontmost: FULL_PLAN.frontmost.filter(front), background: FULL_PLAN.background.filter(back)};
    case 'speed': return {...EMPTY_PLAN, frontmost: FULL_PLAN.frontmost.filter(t => !isPanelTarget(t) && front(t)), speed: true, onlyMeasures: true};
    case 'finding': return {...EMPTY_PLAN, frontmost: FULL_PLAN.frontmost.filter(t => !isPanelTarget(t) && front(t)), finding: true, onlyMeasures: true};
    // Ruling 1228 (F): the missed ops' timings and their controls' (ruling 1232), --samples each; the cases run for them
    // record nothing else.
    case 'speed-extra': {
      const targets = FULL_PLAN.frontmost.filter(t => SPEED_EXTRA[t] && front(t));
      return {...EMPTY_PLAN, frontmost: targets, speed: true, speedExtra: true,
        only: new Set(targets.flatMap(t => [...speedExtraOpIds(t), ...speedExtraCases(t, 'timed', 'control').map(c => methodTimingId(t, c))].map(id => `speed ${id}`)))};
    }
    case 'background': return {...EMPTY_PLAN, background: FULL_PLAN.background.filter(back)};
    case 'launch': return {...EMPTY_PLAN, launch: FULL_PLAN.launch.filter(l => !scene || l.scene === scene)};
    // The probe cells: concurrent use narrows to a driven scene (its user window is TextEdit's), the others are one each.
    case 'concurrent-use': return {...EMPTY_PLAN, concurrent: FULL_PLAN.concurrent.filter(d => (!scene || d === scene) && (!user || user === CONCURRENT_USE.user))};
    case 'concurrent-use-sheet': return {...EMPTY_PLAN, sheet: (!scene || scene === CONCURRENT_USE_SHEET.driven) && (!user || user === CONCURRENT_USE_SHEET.user)};
    case 'intervention-fires': return {...EMPTY_PLAN, intervention: !scene || scene === 'textedit' ? ['fires'] : []};
    // Ruling 1341: intervention fires on cua's paste route, Chrome's.
    case 'intervention-fires-paste': return {...EMPTY_PLAN, intervention: !scene || scene === 'chrome' ? ['firesPaste'] : []};
    case 'pre-action-refusal': return {...EMPTY_PLAN, intervention: !scene || scene === 'textedit' ? ['preAction'] : []};
    // #212's save sheet: its gate's own cell, not a row of the full matrix.
    case 'intervention-save-sheet': return {...EMPTY_PLAN, intervention: !scene || scene === 'textedit' ? ['saveSheet'] : []};
    // The Korean and Unicode matrix narrows to one field.
    case 'korean': return {...EMPTY_PLAN, unicode: {...UNICODE_PLAN, fields: UNICODE_PLAN.fields.filter(f => !scene || f === scene)}};
    // Ruling 1198's diagnostic (./key-route-run.mjs): TextEdit's Open panel alone, no row of the matrix.
    case 'key-route': return {...EMPTY_PLAN, keyRoute: !scene || scene === 'openPanel'};
    default: throw new Error(`no plan ${kind}`);
  }
}
// A filtered rerun of the full matrix (ruling 1228): the cells `ids` names (each a cell's id, or a section's name for all
// of its cells; speed and finding are measures, never filtered) run in the units that hold them, each unit's cases in the
// full run's order (a frontmost target's sequence, a background pairing, a Unicode field, a probe), so no listed cell
// depends on a case that no longer runs before it; the unit's other cases run unrecorded (./steps.mjs push). The unit is
// not the full run's whole: its speed and finding cells (the scene's getAXState, getScreenshot and listApps samples, the
// finding-elements reads that run before its cases there) are skipped, so a filtered case follows its scene's
// activation without them. A frontmost case's own timing (`speed <scene>/method.<case>`) is a cell it may name too
// (ruling 1292): its case runs in its unit as ever and only that timing is recorded (`timings`); the scenes' speed ops
// and the finding reads stay measures, never filtered. Its id is
// 'filtered': it never counts on its own, only combined with the full run's records of its run number (./combine.mjs).
const FILTER_SECTIONS = Object.freeze(['method', 'launch', 'concurrent', 'intervention', 'unicode']);
export function filteredPlan(ids) {
  if (!ids?.length) throw new Error('--only names no cell');
  const keyOf = r => `${r.section} ${r.id}`;
  const cells = manifestOf({run: 1, samples: 1}, {...FULL_PLAN, speed: false, finding: false, timings: true});
  const only = new Set();
  for (const want of ids) {
    const hits = FILTER_SECTIONS.includes(want) ? cells.filter(r => r.section === want) : cells.filter(r => r.id === want || keyOf(r) === want);
    if (!hits.length || (!FILTER_SECTIONS.includes(want) && hits.length > 1)) throw new Error(`--only names ${want}, ${hits.length ? 'in more than one section: name it as <section> <id>' : 'no judged cell of the matrix outside the scenes\' speed ops and finding'}`);
    for (const r of hits) only.add(keyOf(r));
  }
  // Ruling 1362: an observation (./probe-run.mjs isObservationRow, rulings 1355 and 1358) runs beside a judged cell and is
  // reported, never judged: a filter of observations alone would be a proof of nothing.
  if (!proofCoverage({only}).judged.length) throw new Error(`--only names only observation cells (${[...only].join(', ')}): a proof needs a judged cell`);
  const holds = unit => manifestOf({run: 1, samples: 1}, {...EMPTY_PLAN, timings: true, ...unit}).some(r => only.has(keyOf(r)));
  const fields = UNICODE_PLAN.fields.filter(f => holds({unicode: {...UNICODE_PLAN, fields: [f]}}));
  return {...EMPTY_PLAN, frontmost: FULL_PLAN.frontmost.filter(t => holds({frontmost: [t]})), background: FULL_PLAN.background.filter(p => holds({background: [p]})),
    launch: FULL_PLAN.launch.filter(l => holds({launch: [l]})), concurrent: FULL_PLAN.concurrent.filter(d => holds({concurrent: [d]})), sheet: holds({sheet: true}),
    intervention: FULL_PLAN.intervention.filter(k => holds({intervention: [k]})), unicode: fields.length ? {...UNICODE_PLAN, fields} : null,
    timings: [...only].some(cell => cell.startsWith('speed ')), only, id: 'filtered'};
}
// A filtered plan's cells (`section id` keys) split into the judged and the observed: its coverage is the judged alone.
export function proofCoverage({only}) {
  const observed = [...only].filter(key => isObservationRow({section: key.slice(0, key.indexOf(' ')), id: key.slice(key.indexOf(' ') + 1)}));
  return {judged: [...only].filter(key => !observed.includes(key)), observed};
}
// The scenes a plan brings up.
export const scenesOf = plan => SCENE_ORDER.filter(id => plan.frontmost.some(t => SCENE_OF[t] === id)
  || plan.background.some(p => SCENE_OF[p.driven] === id || p.user === id) || plan.launch.some(l => (l.scene === id && id !== 'textedit') || l.user === id)
  || (plan.concurrent ?? []).some(d => d === id || CONCURRENT_USE.user === id) || (plan.sheet && [CONCURRENT_USE_SHEET.driven, CONCURRENT_USE_SHEET.user].includes(id))
  || ((plan.intervention?.some(k => k !== 'firesPaste') || plan.keyRoute) && id === 'textedit') || (plan.intervention?.includes('firesPaste') && id === 'chrome') || unicodeRowsOf(plan.unicode ?? {fields: [], conditions: []}).some(r => r.field === id || r.user === id
    // The Korean source is read only after its target is refocused through another scene (./unicode-run.mjs koreanIn).
    || (r.condition === 'korean' && REFOCUS_THROUGH[r.field] === id)));

// options: {device, host, engine, approvedRuntime, approvedEngine, out, runs, samples, run (the device directory), plan
// (planOf's), cell (the registry name the results answer), sitting (the sitting's id, in every result)}; io: {ops
// (./lane.mjs matrixOps), connect, controllerCheckout(), log, dryRun, interrupt: {signal}, now}. -> 0 every run complete
// and passed, 1 otherwise, 2 refused before anything on the device changed; 130/143 on an interrupt (the put-back ran).
export async function runMatrix(options, io) {
  const {host, engine, approvedRuntime, approvedEngine, out, runNumber, samples = DEFAULT_SAMPLES, sitting} = options;
  // --run-number n: exactly run n of a hold split by run, unless --runs says more (counted from n).
  const first = runNumber ?? 1, runs = options.runs ?? (runNumber === undefined ? DEFAULT_RUNS : 1);
  if (!HOSTS.includes(host)) throw new Error('run needs --host vendor|cua');
  assertEngineOptions({platform: 'darwin', surface: 'computer', host, engine, approvedEngine});
  if (!/^\/[^\0\n]*$/.test(approvedRuntime ?? '')) throw new Error('run needs --approved-runtime <the approved CUA_HOME, an absolute path>');
  if (!Number.isSafeInteger(runs) || runs < 1) throw new Error('--runs needs a positive integer');
  if (!Number.isSafeInteger(first) || first < 1) throw new Error('--run-number needs a positive integer');
  if (!Number.isSafeInteger(samples) || samples < 1) throw new Error('--samples needs a positive integer');
  if (!/^[\w.-]+$/.test(sitting ?? '')) throw new Error('run needs --sitting <id> (letters, digits, dot, dash, underscore): every lane of one hold names the same');
  if (options.firstLane !== undefined && !HOSTS.includes(options.firstLane)) throw new Error('--first-lane takes vendor or cua');
  if (!out) throw new Error('run needs --out <dir>');
  refuseKeyRouteOffRunner(options.plan, io);
  const base = resolve(out);
  const dirs = Array.from({length: runs}, (_, i) => join(base, `run-${first + i}`));
  if (!io.dryRun) for (const dir of dirs) if (fs.existsSync(join(dir, 'result.json'))) throw new Error(`${dir} already holds a result: choose a new --out`);
  let worst = 0;
  for (const [i, dir] of dirs.entries()) {
    const code = await runOnce({...options, runs, samples, n: first + i, dir}, io);
    if (code === REFUSED) return REFUSED;
    if (io.interrupt?.signal) return io.interrupt.signal === 'SIGINT' ? 130 : 143;
    worst = Math.max(worst, code);
  }
  return worst;
}

async function runOnce(options, io) {
  const {device, host, engine, approvedRuntime, approvedEngine, n, dir, samples, sitting, plan = FULL_PLAN, cell: cellName = 'matrix', firstLane} = options;
  const {ops, log = console.log, dryRun = false} = io;
  const now = io.now ?? Date.now;
  const interrupt = io.interrupt ?? {signal: null};
  const started = new Date().toISOString();
  const rows = [], problems = [];
  const meta = {run: n, host, engine, samples, sitting, planId: plan.id ?? 'full',
    plan: {frontmost: plan.frontmost, background: plan.background, launch: plan.launch, speed: plan.speed, finding: plan.finding, concurrent: plan.concurrent ?? [],
      sheet: plan.sheet ?? false, intervention: plan.intervention ?? [], unicode: plan.unicode ?? null},
    elicitations: [], keySkipped: [],
    // Where the run ran (./front-key.mjs): on a GitHub-hosted runner every judged sample needs its front/key readings.
    // The controller's environment until the preflight, then with the device's own record (meta.runner, hostedRunOf).
    // The serve the lane starts runs with a cleared environment (../native-baseline/remote.mjs), so cua's launcher
    // takes its default desktop mode, the shared one.
    hosted: (io.env ?? process.env).RUNNER_ENVIRONMENT === 'github-hosted', desktopMode: 'shared',
    // The lane that ran first in this run number and this lane's place (ruling 1226: a sitting alternates it).
    ...(firstLane ? {laneOrder: {first: firstLane, position: firstLane === engine ? 1 : 2}} : {}),
    // A filtered rerun's cells (ruling 1228), as `<section> <id>`.
    ...(plan.only ? {filter: [...plan.only]} : {}),
    // Ruling 1293: the speed-extra cell's records name the rule they are judged by (./plan.mjs SPEED_EXTRA_JUDGE).
    ...(plan.speedExtra ? {speedExtraJudge: SPEED_EXTRA_JUDGE} : {})};
  let refused = false, complete = false, putBack, lanes = [{host, engine, build: null, version: null}];
  const write = () => {
    // A narrowed cell is judged on its own (summary counts only the whole matrix's runs): its verdict judges the oracle.
    const result = cellResult({cell: cellName, device, started, lanes, complete, refused, problems, rows, putBack, meta, judgesInterference: plan.id !== 'full'});
    if (dryRun) { const bad = validateCellResult(result); log(`dry: the result ${bad.length ? `does not conform: ${bad.join('; ')}` : `conforms (${rows.length} rows, verdict ${result.verdict})`}`); return result; }
    writeCellResult(dir, result);
    return result;
  };

  const controller = io.controllerCheckout();
  meta.controller = {commit: controller.commit ?? null, dirty: controller.dirty ?? null};
  const refusals = [];
  if (!controller.commit) refusals.push('this checkout\'s commit could not be read');
  if (controller.dirty) refusals.push('this checkout has uncommitted changes to tracked files: the matrix runs a reviewed commit; commit or stash them');
  const run = options.run ?? `${ops.home()}/${DEFAULT_RUN}`;
  meta.runDir = run;
  ops.journalTo?.(run);
  let begun = null;
  if (!refusals.length) {
    try { begun = ops.live(['begin', '--run', run, '--commit', controller.commit]); } catch (error) {
      problems.push(`begin failed: ${error.message}`);
      putBack = recover(ops, run, problems);
      write();
      log(`run ${n} INCOMPLETE: begin failed (${error.message}); the put-back ran`);
      return 1;
    }
  }
  refusals.push(...(begun?.refusals ?? []));
  if (refusals.length) {
    refused = true; problems.push(...refusals); write();
    log(`refused: ${refusals.join('; ')}`);
    return REFUSED;
  }
  meta.load = {before: deviceLoad(ops, run)};
  meta.frontApp = {saved: begun.frontmost?.bundleId ?? null};
  meta.engineStopAtStart = begun.engineStop ?? null;
  log(`run ${n}: the owner's front app (${meta.frontApp.saved ?? 'none'}) is saved on the device and the engine stopped; if this run dies: node scripts/native-matrix.mjs cleanup --device ${device} --run ${quote(run)} --preparation ${quote(join(dir, 'preparation.json'))}`);

  const checkpoint = async () => {
    await new Promise(done => setImmediate(done));
    if (interrupt.signal) throw new Stop(`interrupted by ${interrupt.signal}`);
  };
  // windows: every step's device-clock window [{kind, key, at}]; judged: the rows whose activations are charged, by key.
  // activated: the last activate step and its own check (./steps.mjs step), the activate step a row's readings name.
  // posted: the scenes a probe typed into, by when (./steps.mjs quiet); latin: the probe cells' source precondition;
  // perContextOff: the preference read off, the Unicode matrix's precondition for every condition but its own.
  // ownerInput: off a hosted runner, the owner's {source, perContext}, which nothing changes (ruling 1188); null on one.
  // venueMissing: the input sources the runner's setup could not enable (ruling 1189), never selected.
  // out: the run's output directory for its exports (none on a dry run); electronExported: the Electron fixture's
  // accessibility record already exported (exportElectronMode).
  const ctx = {ops, run, rows, problems, meta, samples, n, engine, approvedRuntime, approvedEngine, records: {}, lane: null, checkpoint, log, now, sleep: io.sleep ?? (ms => new Promise(done => setTimeout(done, ms))),
    watcher: null, witness: null, windows: [], judged: new Map(), posted: {}, activated: null, latin: false, perContextOff: false, ownerInput: null, venueMissing: [], out: dryRun ? null : dir, electronExported: false,
    only: plan.only ?? null, sheetDiagnostic: (io.env ?? process.env)[SHEET_DIAGNOSTIC_ENV] === '1'};
  let prepared = null, pre = null, laneStarted = null;
  const helpers = [];
  const snapshot = () => {
    const at = now();
    for (const h of helpersOf(ops.helpers(), pre.runtimeRoot, pre.engine?.installed?.bundlePath ?? null)) {
      const during = h.ageSeconds !== null && h.ageSeconds * 1000 <= at - laneStarted;
      const seen = helpers.find(x => x.path === h.path && x.kind === h.kind && x.origin === h.origin);
      if (seen) seen.startedDuringRun ||= during; else helpers.push({...h, startedDuringRun: during});
    }
  };
  try {
    prepared = ops.prepare(approvedRuntime);
    if (!dryRun) {
      fs.mkdirSync(dir, {recursive: true});
      fs.writeFileSync(join(dir, 'preparation.json'), `${JSON.stringify({device, prepared, run}, null, 2)}\n`, {mode: 0o600});
    }
    if (!prepared.engineStop) throw new Error('the device\'s preparation did not stop cua\'s engine (prepare.mjs): is the harness checkout at this checkout\'s commit?');
    pre = ops.preflight({host, engine, approvedEngine, prepared});
    checkVendorPreflight(pre, prepared, {commit: controller.commit, why: 'the matrix runs the reviewed commit on the device and here'});
    const {approved, checkoutBuild} = checkApprovedEngine(pre.engine, approvedEngine);
    meta.nativeEngine = {requested: engine, approved, checkoutBuild, attested: [], unattested: 0};
    meta.runtime = {release: pre.release};
    Object.assign(meta, {commit: pre.commit, hardware: pre.hardware ?? null, os: pre.os ?? null, display: pre.display ?? null});
    // On a GitHub-hosted runner the device's own record of this job's run (../hosted-sittings/runner.mjs): meta.hosted
    // from both sides, meta.runner the run's attestation, its install the approved runtime and engine this run serves.
    Object.assign(meta, hostedRunOf(pre.runner ?? null, io.env ?? process.env, {approvedRuntime, approvedEngine, ...(io.vmIdentity ? {controllerVm: io.vmIdentity} : {})}));
    refuseKeyRouteUnattested(plan, meta, io);
    // What a stopped lane's capture samples (./stop-capture-run.mjs): the lane's engine by its executable, the run's start.
    ctx.captureSpec = {lane: engine === 'cua' ? {engineExec: `${pre.engine?.installed?.bundlePath ?? approvedEngine}/Contents/MacOS/cua-engine`} : {helperRoot: pre.runtimeRoot ?? approvedRuntime},
      since: Date.parse(started)};
    ctx.onLaneStop = where => snapshotStop(ctx, where);

    const scenes = scenesOf(plan);
    meta.fixtures = {
      ...(scenes.includes('chrome') ? {chrome: ops.scenes(['place-chrome'])} : {}),
      ...(scenes.includes('electron') ? {electron: ops.scenes(['build-electron'])} : {}),
    };
    const scenePreflight = ops.scenes(['preflight', '--run', run]);
    if (scenePreflight?.refusals?.length) throw new Error(`the scenes refuse: ${scenePreflight.refusals.map(r => r.message).join('; ')}`);
    for (const id of scenes) {
      await checkpoint();
      // The web scenes in the matrix's own variants (ruling 1168: the pointerdown-only button, ./plan.mjs MATRIX_SCENE_ARGS).
      const extra = id === 'chrome' ? ['--chrome-app', meta.fixtures.chrome.appPath, ...MATRIX_SCENE_ARGS.chrome]
        : id === 'electron' ? ['--electron-app', meta.fixtures.electron.appPath, ...MATRIX_SCENE_ARGS.electron] : [];
      ctx.records[id] = ops.scenes(['up', id, '--run', run, ...extra]);
      ops.goldens(['steps', id, '--run', run, '--phase', 'setup']);
    }
    await placeScenes(ctx);
    // Finder's setup steps drove cua's engine socket: stopped, so the lane's engine is the one the lane launches.
    meta.engineStopAfterSetup = ops.goldens(['engine-stop']);
    ops.matrix(['compile', '--run', run]);
    ops.matrix(['alerts', 'baseline', '--run', run]);
    laneStarted = now();
    const watch = ops.live(['watch', 'start', '--run', run]);
    if (!Number.isSafeInteger(watch?.pid)) throw new Error('the activation watcher did not report its pid: no row could prove its coverage');
    ctx.watcher = watch.pid;
    // R3's witness (ruling 1225, ./witness.mjs): the user app of the concurrent cells tapped from here to the run's end,
    // TextEdit for #212's save sheet (ruling 1228: whether the probe's key reached it before cua's receipt), and the
    // Electron fixture for the sheet variant (ruling 1238: the same question of its opening), each by its scene record's
    // pid, the one the user window is found by (./probe-run.mjs userField).
    startWitness(ctx, [...new Set([...(plan.concurrent ?? []).map(driven => PROBE_ROWS.concurrent(driven).user), ...(plan.intervention?.includes('saveSheet') ? ['textedit'] : []),
      ...(plan.sheet ? [PROBE_ROWS.sheet.user] : [])])]);
    const stderrFile = dryRun ? undefined : join(mkdtempSync(join(tmpdir(), 'cua-matrix-serve-')), 'serve-stderr.txt');
    // A lane that stops while it connects is captured before its client is closed.
    const onStop = (error, client) => {
      if (error instanceof LaneTimeout) ctx.laneTimeout = {label: 'lane first cell', sample: n, call: error.call};
      return snapshotStop(ctx, 'lane connect', client);
    };
    ctx.lane = guardLane(ctx, await connectLane({ops, pre, prepared, host, engine, connect: io.connect, bundleIds: [...SCENE_ORDER.map(id => SCENES[id].bundleId), WINDOWLESS_BUNDLE_ID], meta, stderrFile, onStop}));
    for (const id of scenes) await bindScene(ctx, id);
    // TextEdit's document reopened by the warm-up's put-back (ruling 1292, ./warm-up-run.mjs) is a new window: bound again.
    ctx.rebind = (id, {confirm}) => bindScene(ctx, id, {again: true, confirm});
    snapshot();
    // Ruling 1278 (b): each text venue typed into once through the lane's engine and put back by the harness, before any
    // judged row (./warm-up-run.mjs); the Korean composition's is the input sections' (./unicode-run.mjs).
    await typingWarmUp(ctx, scenes);
    // Ruling 1292: TextEdit's state as this lane meets it at row 0, read by the harness's helper, recorded and never judged.
    takeProbeReading(ctx, PROBE_POINTS.rowZero);
    for (const target of plan.frontmost) await frontmostTarget(ctx, target, plan);
    for (const pairing of plan.background) await backgroundPairing(ctx, pairing);
    await inputSections(ctx, plan);
    // R3's positive control while every tapped pid is still the one tapped: the launch rows quit the Electron fixture.
    await postControls(ctx);
    for (const launch of plan.launch) await launchRow(ctx, launch);
    if (plan.keyRoute) await keyRouteSection(ctx);
    snapshot();
    try { await ctx.lane.client.call('end_task'); } catch (error) { problems.push(`end_task failed: ${error.message}`); }
    complete = true;
  } catch (error) {
    problems.push(error instanceof Stop ? `stopped: ${error.message}` : error.message);
    // A harness cell (no row of its own: a fixture's reset, the Save sheet's untitled document) the alert guard refused
    // stops the run rather than click where an alert is: its proof is missing, not failed (../hosted-sittings/checks.mjs).
    if (error instanceof AlertGuarded) {
      meta.alertGuardStop = {cause: error.guard.category, detail: error.guard.detail};
      recordUnrun(ctx, plan, error.guard);
    } else if (error instanceof ResetBlocked) {
      // A held fixture's reset the alert held, or the guard refused (./probe-run.mjs resetHeldFixture; T8e review, Minor
      // 2): its samples after are NO VERDICT by that cause too, never missing.
      recordUnrun(ctx, plan, error.guard, 'a held fixture could not be reset');
    } else if (error instanceof PanelCloseStopped) {
      // The key guard stopped a panel's close (./panels.mjs): its samples after are recorded, NO VERDICT by the guard's
      // cause, its message naming what the device's cancel then left.
      meta.panelCloseStop = {cause: error.guard.category, detail: error.guard.detail, device: error.device};
      recordUnrun(ctx, plan, error.guard, 'the key guard stopped a panel\'s close');
    } else if (error instanceof FixtureChanged) {
      // A fixture the warm-up's typing changed and the harness could not put back (ruling 1278 (b), ./warm-up-run.mjs):
      // every planned sample NO VERDICT by that cause, none judged on the changed fixture.
      meta.warmUpStop = {venue: error.venue, why: error.why};
      recordUnrun(ctx, plan, null, `the warm-up left ${error.venue}'s fixture changed (${error.why})`);
    } else if (error instanceof PanelStuck) {
      // A panel nothing closed (./panels.mjs closePanel, ruling 1195): its samples after are recorded, invalid by it.
      recordUnrun(ctx, plan, null, error.message);
    }
    log(`run ${n} stopped: ${error.message}`);
  } finally {
    // Ruling 1282 (2): a lane that stopped is captured as the stop found it, before anything of it is torn down (the
    // witness finished, the lane closed, the put-back's scenes-down and apps-check): ./stop-capture-run.mjs. The fallback
    // of the points that capture it first (a lane timeout, a connect's stop, a launch row's throw); once only.
    if (!complete || problems.length) await snapshotStop(ctx, 'run end');
    let witnessed = null;
    try { witnessed = await finishWitness(ctx); } catch (error) { problems.push(`R3's witness tap could not be finished: ${error.message}`); }
    finishProbeWitness(ctx, witnessed);
    if (ctx.watcher !== null) finishWatch(ctx, witnessed);
    // The call the lane gave up on as it stands before its client is closed (a late answer after the capture).
    finishStopCapture(ctx);
    if (ctx.lane) { try { await ctx.lane.client.close(); } catch {} }
    quitLaunched(ctx);
    exportElectronMode(ctx);
    putBack = settleLaunches(ctx, recover(ops, run, problems));
    // The stopped lane's capture, held in memory until the put-back was over.
    writeStopCapture(ctx);
    try {
      const front = ops.scenes(['frontmost']);
      meta.frontApp.now = front?.bundleId ?? null;
      meta.frontApp.same = meta.frontApp.saved ? meta.frontApp.now === meta.frontApp.saved : null;
    } catch (error) { meta.frontApp.error = error.message; }
    if (prepared) {
      try {
        const cleaned = ops.cleanup(prepared);
        meta.preparationCleanup = cleaned;
        if (cleaned?.removed !== true) problems.push('the approved home\'s cleanup was not confirmed');
        if (cleaned?.engineStop?.error) problems.push(`cua's engine did not stop when the run ended: ${cleaned.engineStop.error}`);
        if (!dryRun && cleaned?.removed === true) fs.rmSync(join(dir, 'preparation.json'), {force: true});
      } catch (error) { problems.push(`the approved home's cleanup failed: ${error.message}`); }
    }
    if (meta.nativeEngine && laneStarted !== null) {
      meta.service = {helpers};
      const issue = engineProblem(meta, 'this run');
      if (issue) problems.push(issue);
      const attested = meta.nativeEngine.attested[0];
      if (attested) lanes = [{host: meta.hostAttestation?.host ?? host, engine: attested.engine, build: attested.build, version: attested.version}];
    }
    complete = complete && problems.length === 0;
    meta.load.after = deviceLoad(ops, run);
    meta.finished = new Date().toISOString();
    const result = write();
    log(`run ${n} ${complete ? result.verdict.toUpperCase() : 'INCOMPLETE'}${dryRun ? ' (dry run: the answers were made up, nothing ran)' : `: ${join(dir, 'result.json')}`}`);
    return complete && result.verdict === 'pass' ? 0 : 1;
  }
}

// The sections that switch the input source or post a probe's keys: the probe cells under the Latin source with the
// per-context preference off, then the Korean and Unicode matrix. The owner's source and preference are saved on the
// device before the first switch (the live harness's record, ./matrix-device.mjs source save) and restored after,
// whatever happened; the record stays for the put-back, which verifies them again. Only a GitHub-hosted runner's
// device switches anything (ruling 1188, ./hitoolbox.mjs): off one the owner's values are read and kept as they are
// (`ctx.ownerInput`), and a row they do not allow is NO VERDICT, its cause naming what it needed (./owner-input.mjs).
async function inputSections(ctx, plan) {
  if (!(plan.concurrent?.length || plan.sheet || plan.intervention?.length || plan.unicode?.fields.length)) return;
  const state = device(ctx, ['source', 'state']);
  // The sources the runner's setup could not enable (ruling 1189): never selected; the rows needing them are NO VERDICT
  // `venue` (./owner-input.mjs venueInputCause).
  ctx.venueMissing = Array.isArray(state?.venueMissing) ? state.venueMissing : [];
  // Read only: off a hosted runner (ruling 1188), or on one whose baseline the restore could not put back (`venue`,
  // the preference read malformed), refused before anything is written or selected.
  const readOnly = async (refused, venue = null) => {
    // The first reading; the probe cells and the Unicode fields read again at each boundary (./owner-input.mjs).
    ownerInputNow(ctx, state, 'start');
    if (venue) ctx.venueReadOnly = venue;
    ctx.meta.inputSource = {written: false, refused, owner: ctx.ownerInput, perContextOff: ctx.perContextOff, latin: ctx.latin};
    await probeCells(ctx, plan);
    if (plan.unicode?.fields.length) await unicodeSection(ctx, plan.unicode);
  };
  if (state?.writable !== true) return readOnly(state?.refused ?? 'the device did not say it may write the input source');
  const unsupported = malformedBaseline(state.perContext);
  if (unsupported) return readOnly(unsupported, unsupported);
  // The save validates its own reading too: one malformed by now is refused there, with no record and nothing switched.
  const saved = device(ctx, ['source', 'save']);
  if (saved?.refused) return readOnly(saved.refused, saved.refused);
  ctx.meta.inputSource = {savedNow: saved?.kept === false};
  try {
    const off = device(ctx, ['source', 'per-context', '--value', 'off']);
    const latin = ctx.venueMissing.includes(ABC) ? null : device(ctx, ['source', 'select', '--source', ABC]);
    ctx.perContextOff = off?.perContext === false;
    ctx.latin = ctx.perContextOff && latin?.selected === true && latin.current === ABC;
    Object.assign(ctx.meta.inputSource, {perContextOff: ctx.perContextOff, latin: ctx.latin, ...(ctx.venueMissing.length ? {venueMissing: ctx.venueMissing} : {})});
    await probeCells(ctx, plan);
    if (plan.unicode?.fields.length) await unicodeSection(ctx, plan.unicode);
  } catch (error) {
    // The lane stops here: captured before the owner's input source is restored (./stop-capture-run.mjs).
    await snapshotStop(ctx, 'input sections');
    throw error;
  } finally {
    try {
      const restored = device(ctx, ['source', 'restore']);
      ctx.meta.inputSource.restored = restored?.sourceRestored === true && restored?.perContextRestored === true;
      if (!ctx.meta.inputSource.restored) ctx.problems.push(`the owner's input source and per-context preference were not restored after the input sections${restored?.skipped ? ` (${restored.skipped})` : restored?.reason ? `: ${restored.reason}` : ''}; the put-back tries again`);
    } catch (error) { ctx.problems.push(`the input source's restore failed: ${error.message}; the put-back tries again`); }
  }
}

// The Electron fixture's whole accessibility record (./matrix-device.mjs electron-mode: its mode's readings with their
// times, nothing else), exported into the run's output (ELECTRON_MODE_FILE) before the scene goes down (the launch row's
// down, else the put-back), once: the rows' `electronMode` is the latest reading at each act, this the whole account.
// A diagnostic: a failed export is recorded in meta.electronMode, never the run's problem.
export const ELECTRON_MODE_FILE = 'electron-accessibility.jsonl';
function exportElectronMode(ctx) {
  if (ctx.electronExported || !ctx.records.electron) return;
  ctx.electronExported = true;
  try {
    const {records} = ctx.ops.matrix(['electron-mode', '--run', ctx.run]) ?? {};
    if (!Array.isArray(records)) { ctx.meta.electronMode = {error: 'the fixture wrote no accessibility record'}; return; }
    if (ctx.out) fs.writeFileSync(join(ctx.out, ELECTRON_MODE_FILE), records.map(r => `${JSON.stringify(r)}\n`).join(''), {mode: 0o600});
    ctx.meta.electronMode = {file: ELECTRON_MODE_FILE, records: records.length};
  } catch (error) { ctx.meta.electronMode = {error: String(error.message).slice(0, 300)}; }
}

// The device's load averages and uptime (./matrix-device.mjs load), read before the run's work and after its put-back
// for the hold's record; a failed read is recorded, never the run's problem. -> {loadavg, uptimeS, cpus} or {error}.
function deviceLoad(ops, run) {
  try { return ops.matrix(['load', '--run', run])?.answer ?? {error: 'no answer'}; } catch (error) { return {error: error.message}; }
}

// The live hold's recovery and put-back (./live-device.mjs recover). `stopped`: the work that could still launch an app
// is shown stopped (the run's serve and CLIs stopped, so the put-back ran, and its engine-stop step held). -> its answer,
// a failure recorded as a problem.
function recover(ops, run, problems) {
  try {
    const answer = ops.live(['recover', '--run', run]);
    if (answer?.ok !== true) problems.push(`the put-back did not hold${answer?.manual ? `: ${answer.manual}` : ''}`);
    const stopped = Boolean(answer?.putBack) && answer.putBack.steps?.['engine-stop']?.ok === true;
    return {ok: answer?.ok === true, stopped, ...(answer?.putBack ? {steps: answer.putBack.steps ?? null} : {}), ...(answer?.manual ? {manual: answer.manual} : {})};
  } catch (error) { problems.push(`the put-back failed: ${error.message}`); return {ok: false, stopped: false, error: error.message}; }
}

// The launches' end, after the recovery (./matrix-device.mjs launched settle): only once the work that could still
// launch is shown stopped are the intents reconciled and cleared, so a request in flight when the run (or its
// controller) died cannot launch an app after its intent is gone. What the settle had to quit was running through the
// put-back's apps check, so the put-back runs once more. `ctx`: {ops, run, problems}. -> the put-back's answer.
function settleLaunches(ctx, recovered) {
  if (!recovered.stopped) {
    ctx.problems.push('the launch intents are kept: the recovery did not show the serve and the engine stopped; run cleanup again once it has');
    return recovered;
  }
  let settled;
  try { settled = ctx.ops.matrix(['launched', 'settle', '--run', ctx.run]); } catch (error) { ctx.problems.push(`the launch intents could not be settled: ${error.message}`); return recovered; }
  if (settled?.pending) ctx.problems.push(`${settled.pending} launch intent(s) kept: an app still appeared after the engine stopped; run cleanup again`);
  if (settled?.remaining) ctx.problems.push(`${settled.remaining} app(s) a launch left did not quit`);
  if (!settled?.quit) return recovered;
  ctx.problems.push(`${settled.quit} app(s) a launch left appeared only after the run's quit, and were quit after the recovery`);
  return recover(ctx.ops, ctx.run, ctx.problems);
}

// Every launch the run journaled quit while it is still the same process (./matrix-device.mjs launched quit). -> the
// answer, or null when it failed (recorded as a problem).
function quitLaunched(ctx) {
  try {
    const quit = ctx.ops.matrix(['launched', 'quit', '--run', ctx.run]);
    if (quit?.remaining) ctx.problems.push(`${quit.remaining} app(s) the run launched did not quit`);
    return quit;
  } catch (error) { ctx.problems.push(`the run's launched apps could not be quit: ${error.message}`); return null; }
}

// A concurrent row's windows for R3's witness: the judged one from its act's start (`actFrom`, the oracle's) to the end of
// every window marked under its key (the check's), and the prepare's before it. -> {at: [from, to] | null, prepare}.
function witnessWindows(windows, key, actFrom) {
  const own = windows.filter(w => w.kind === 'row' && w.key === key);
  if (!own.length || !Number.isFinite(actFrom)) return {at: null, prepare: null};
  const from = Math.min(...own.map(w => w.at[0])), to = Math.max(...own.map(w => w.at[1]));
  return {at: [actFrom, to], prepare: from < actFrom ? [from, actFrom] : null};
}

// The watcher's end: its liveness read once more (alive now and the same pid running the probe: alive throughout),
// then stopped, and every activation it saw accounted for. A dead watcher or a lost record leaves every judged row
// invalid and the run incomplete; an activation no step accounts for leaves the run incomplete.
// A concurrent row (its oracle carries the user's landing) is judged with R3's witness of its span (`witnessed`,
// ./witness.mjs rowPosts; null when no tap came up), kept on the row (`witness`, posts by target pid and kind alone); a
// row R3 alone would decide on a witness with a gap is NO VERDICT (invalid), what is missing named.
function finishWatch(ctx, witnessed = null) {
  let alive = false, activations = null;
  try { alive = read(ctx).watcher === true; } catch (error) { ctx.problems.push(`the activation watcher's liveness could not be read: ${error.message}`); }
  try { activations = ctx.ops.live(['watch', 'stop', '--run', ctx.run]).activations ?? null; } catch (error) { ctx.problems.push(`the activation watcher could not be read: ${error.message}`); }
  if (!alive || !Array.isArray(activations)) {
    ctx.problems.push(!alive ? 'the activation watcher was not running at the end: its coverage of the run is not proven' : 'the activation watcher\'s record was lost');
    for (const {row} of ctx.judged.values()) invalidateJudged(row, 'the activation watcher\'s coverage was not proven');
    return;
  }
  const {byRow, accounted, unaccounted} = accountActivations(activations, ctx.windows);
  for (const [key, judged] of ctx.judged) {
    const seen = byRow[key] ?? [];
    if (judged.oracle) {
      const concurrent = judged.oracle.userLanded !== undefined && judged.oracle.userLanded !== null;
      const posts = concurrent && witnessed ? rowPosts(witnessed, {userPid: judged.oracle.userPid, ...witnessWindows(ctx.windows, key, judged.oracle.actFrom)}) : null;
      if (posts) judged.row.witness = {gaps: posts.gaps, others: posts.others, prepare: posts.prepare, probe: posts.probe};
      judged.row.interference = judgeInterference({...judged.oracle, activations: seen, posts});
      if (judged.row.interference.noVerdict) invalidateJudged(judged.row, `R3's witness: ${judged.row.interference.noVerdict}`);
    }
    else judged.row.activations = seen.length;
  }
  // A row that ended invalid is judged by nothing: what fell in it is kept as that row's, never dropped.
  const inInvalid = Object.entries(byRow).filter(([key]) => !ctx.judged.has(key))
    .flatMap(([key, events]) => events.map(e => ({kind: 'invalid-row', key, bundleId: e.bundleId ?? null, at: e.at ?? null})));
  ctx.meta.activations = {accounted: [...accounted, ...inInvalid], unaccounted: unaccounted.map(e => ({bundleId: e.bundleId ?? null, at: e.at ?? null}))};
  if (unaccounted.length) ctx.problems.push(`${unaccounted.length} activation(s) fell in no step of the run: not accounted for`);
}

// ---- the placement ------------------------------------------------------------------------------------------------------

// The run's scene windows placed clear of the alert windows (ruling 1154; ./alert-guard.mjs clearFrame), so the alert
// guard need not refuse their pointer cells: read once its scenes are up and set up, each window that overlaps an alert
// moved, the same size, by the smallest move on its display, through the frame probe (./matrix-device.mjs place), and
// read back, where the probe can move it (Finder's: every other window is recorded where it was read, with why). Both sides run it alike; the alerts stay put once raised (H0 (ii)), so both put each window in one place.
// meta.placement keeps the alert windows' bounds and, per scene, where its window was (`from`) and where it was put
// (`to`, `matched` the read-back), or why it stayed (`reason`); `unread` when the screen was not read, which places
// nothing and leaves the guard to refuse what would overlap.
const frameArg = frame => [frame.x, frame.y, frame.width, frame.height].join(',');
// One placed window as the run's meta keeps it (../hosted-sittings/alert-guard.mjs placeWindows' entry, its scene and
// number left to the key).
const placedEntry = ({scene: _scene, number: _number, ...entry}) => entry;
// The lane's engine bound to a scene's app (the run's bind cell), the scene's own window in front first: getApp emits its
// text, so that text is the run's. `again`: TextEdit's document reopened (ruling 1292), its new window bound as the first
// was, once `confirm` (the warm-up's: the new window the key window in front; it throws when it is not) holds with the
// scene in front. A scene that does not come to the front or is not bound stops the run. -> {front: true, bound: true}.
async function bindScene(ctx, id, {again = false, confirm = null} = {}) {
  const front = activate(ctx, id);
  if (!front?.ok) throw new Error(`${id} did not come to the front before its ${again ? 'bind after its document was reopened' : 'bind'} (${front?.reason ?? 'no answer'})`);
  confirm?.();
  // The same cell under the same label as the first bind (../hosted-sittings/split.mjs reads a bind's time as one).
  const bound = await js(ctx, 'setup', `bind:${id}`, BIND(id, ctx.records[id].app, ctx.engine), {timeoutMs: BIND_MS});
  if (!bound.ok) throw new Error(`${id} could not be bound${again ? ' after its document was reopened' : ''}: ${bound.error}`);
  return {front: true, bound: true};
}
async function placeScenes(ctx) {
  const bounds = read(ctx, null, {alertBounds: true})?.alertBounds ?? null;
  // The scenes' recorded windows: the ones up placed; a window a cell opens later is the guard's alone.
  const placed = await placeWindows(bounds, {select: w => w.recorded && w.scene !== 'openPanel',
    move: ({scene, frame}) => ctx.ops.matrix(['place', '--run', ctx.run, '--scene', scene, '--frame', frameArg(frame)])?.answer ?? null});
  ctx.meta.placement = placed.unread ? {unread: true} : {alerts: placed.alerts, scenes: Object.fromEntries(placed.windows.map(w => [w.scene, placedEntry(w)]))};
}

// A run the alert guard stopped (a harness cell refused): every sample its plan still had to take recorded NO VERDICT by
// the guard's cause, as an activation that did not take records its target's (skippedTarget), so the per-cell counts see
// them (./manifest.mjs manifestOf, the rows the judge expects). With no `guard` (a panel nothing closed, PanelStuck), each
// is invalid by `why`.
// Each row also carries the stop (`unrun`: {reason, after}, the row the run stopped after), so the other lane's sample of
// it is judged NO VERDICT vendorStopped where it rests on this one (./cell-verdict.mjs), never unpaired without a cause.
function recordUnrun(ctx, plan, guard, why = 'the alert guard refused a harness cell') {
  const have = new Set(ctx.rows.map(r => `${r.section} ${r.id} ${r.sample}`));
  const unrun = {reason: guard ? `${why} (${guard.detail})` : why, after: ctx.rows.at(-1)?.id ?? null};
  const mark = {...(guard ? guardRow({category: guard.category, detail: `not run: the run stopped when ${why} (${guard.detail})`}) : {invalid: `not run: the run stopped: ${why}`}), unrun};
  for (const {section, id, sample, expect} of manifestOf({run: ctx.n, samples: ctx.samples}, plan)) {
    if (have.has(`${section} ${id} ${sample}`)) continue;
    push(ctx, {section, id, engine: ctx.engine, sample, ok: false, ...(section === 'method' ? {regime: id.split('/')[1], expect} : {}), ...mark});
  }
}

// ---- the regimes --------------------------------------------------------------------------------------------------------

// Every case of a target left invalid for one reason (its precondition could not be set up).
const invalidCases = (ctx, target, regime, reason, user = null) => caseRows(ctx, target, regime, {invalid: reason}, user);
// Every case of a target (or those of `cases`) pushed with `extra` (its invalid reason, or the readings of an activation
// that did not take).
const caseRows = (ctx, target, regime, extra, user = null, cases = casesOf(target, regime)) => {
  for (const c of cases) push(ctx, {section: 'method', id: caseId(target, regime, c, user), engine: ctx.engine, sample: ctx.n, ok: false, scene: SCENE_OF[target], target, regime,
    method: c.method, case: c.case, expect: c.expect, ...(user ? {user} : {}), ...extra});
};
// Every sample a frontmost target planned, skipped because its activation did not take front and key (./steps.mjs
// notActivated): its cases and their timings, and the scene's speed and finding rows, each carrying the activate step's
// own check, so no planned sample vanishes and none is invalid (ruling 1141). `held`: the mark of a key the capture
// alert held (./steps.mjs AlertHeld `row`), on every case and its timing.
function skippedTarget(ctx, target, plan, frontKey, held = {}) {
  if (plan.speedExtra) return speedExtraRows(ctx, target, {frontKey, ...held});
  const scene = SCENE_OF[target], measured = {...frontKey, apps: [SCENES[scene].bundleId]};
  if (!plan.onlyMeasures) caseRows(ctx, target, 'frontmost', {frontKey, ...held});
  if ((plan.speed || plan.timings) && !plan.onlyMeasures) for (const c of casesOf(target, 'frontmost')) push(ctx, {section: 'speed', id: methodTimingId(target, c), engine: ctx.engine, sample: ctx.n, ok: false, frontKey, ...held});
  if (isPanelTarget(target)) return;
  if (plan.speed) for (const op of SPEED_OPS) for (let i = 1; i <= ctx.samples; i++)
    push(ctx, {section: 'speed', id: `${scene}/${op}`, engine: ctx.engine, sample: (ctx.n - 1) * ctx.samples + i, ok: false, scene, frontKey: measured});
  if (plan.finding) for (const id of [...SCENES[scene].targets.map(t => `target.${t.id}`), 'lines', 'ids'])
    push(ctx, {section: 'finding', id: `${scene}/${id}`, engine: ctx.engine, sample: ctx.n, ok: false, scene, frontKey: measured});
}

async function frontmostTarget(ctx, target, plan) {
  if (isPanelTarget(target)) await panelTarget(ctx, target, plan);
  else await sceneTarget(ctx, target, plan);
  if (!plan.speedExtra) fillTimings(ctx, target, plan);
}
async function sceneTarget(ctx, target, plan) {
  const scene = SCENE_OF[target];
  const front = activate(ctx, scene);
  const skipped = notActivated(ctx, scene, appsOf(target));
  if (skipped) return skippedTarget(ctx, target, plan, skipped);
  if (!front?.ok) {
    if (plan.speedExtra) return speedExtraRows(ctx, target, {invalid: `the scene did not come to the front (${front?.reason ?? 'no answer'})`});
    if (!plan.onlyMeasures) invalidCases(ctx, target, 'frontmost', `the scene did not come to the front (${front?.reason ?? 'no answer'})`);
    return;
  }
  if (plan.speedExtra) return speedExtraSamples(ctx, target, plan);
  if (plan.speed) await speedCells(ctx, scene);
  if (plan.finding) await findingRows(ctx, scene);
  if (!plan.onlyMeasures) for (const c of casesOf(target, 'frontmost')) await caseRow(ctx, target, 'frontmost', c, {speed: plan.speed || plan.timings === true});
}

// A panel target (./panels.mjs): each case on an opening of its own, placed in the strip and closed by the harness, so a
// case that closes the panel (its Escape, its Cancel) leaves the next one a panel of its own. An opening outside the
// strip leaves its case NO VERDICT `venue` (ruling 1195), unsent. The Save sheet's untitled document is made once before
// its cases and closed after them.
// The Save sheet's untitled document is the run's own window for the savePanel target's cases and its close
// (./steps.mjs ownKeyWindowNumber): the target is the case in force until its document is closed.
async function panelTarget(ctx, target, plan) {
  if (plan.onlyMeasures) return;
  if (target !== 'savePanel') return panelCases(ctx, target, plan);
  ctx.caseOwner = 'savePanel/frontmost';
  try { return await panelCases(ctx, target, plan); } finally { ctx.caseOwner = null; ctx.ownWindow = null; }
}
async function panelCases(ctx, target, plan) {
  const apps = appsOf(target);
  if (target === 'savePanel') {
    const made = await untitledDocument(ctx, apps);
    if (made?.skipped) return skippedTarget(ctx, target, plan, made.skipped, made.held);
    if (made) return invalidCases(ctx, target, 'frontmost', made.problem);
  }
  for (const c of casesOf(target, 'frontmost')) {
    await ctx.checkpoint();
    const from = ctx.rows.length, opening = caseId(target, 'frontmost', c);
    try {
      const opened = await openPanelOf(ctx, target, apps, opening);
      if (opened?.skipped) caseRows(ctx, target, 'frontmost', {frontKey: opened.skipped, ...opened.held}, null, [c]);
      else if (opened?.problem) caseRows(ctx, target, 'frontmost', {invalid: opened.problem}, null, [c]);
      else if (opened?.venue) caseRows(ctx, target, 'frontmost', venueInputMarks(opened.venue), null, [c]);
      else await panelCase(ctx, target, 'frontmost', c, {speed: plan.speed || plan.timings === true});
      if (ctx.panelOpen) await closePanel(ctx, target, {from});
    } finally { tagOpening(ctx, from, opening); }
  }
  if (target === 'savePanel') await closeUntitledDocument(ctx);
}

// Every frontmost case's timing row (./manifest.mjs: one per case and run), for a case that ended before it was timed
// (not prepared, its act not sent, its opening skipped or outside the strip): the case row's own marks, so the sample is
// NO VERDICT by the same cause, never missing (pilot C-2's vendor `chrome/method.drag.select`).
const TIMING_MARKS = Object.freeze(['invalid', 'frontKey', 'alertGuard', 'alertHeld', 'venueInput', 'ownerInput', 'ownerSitting', 'panelClose', 'error', 'opening', 'unrun']);

// A panel's case on its opening. Under ruling 1203's fallback (ctx.panelFallback, ./panels.mjs placePanel: the Open panel
// clamped short of the strip on a hosted runner) a case whose act sends a pointer event is left to the owner's sitting,
// unsent (NO VERDICT `ownerSitting`, ./front-key.mjs); a key case runs with the alert guard narrowed to the element its
// input lands on (ctx.elementGuard, ./steps.mjs elementGuardCause); any other case (the panel's observation) runs as
// ever.
const ownerSittingMarks = detail => ({ok: false, ownerSitting: detail, invalid: detail});
// A panel case not prepared for its field's focus (pilot C-4) keeps the device's reading beside the prepare's own
// (`deviceFocus`), read outside either engine by ./panel-ax.swift: the panel's focused element (whether it lies in the
// panel, its frame, role, subrole and AXIdentifier) and the case's field (`field`: its frame and the element hit at its
// centre, `hit.isField` whether a click there lands on it), and whether the focused element is that field
// (`fieldFocused`: its frame the field's, or the field's own subrole or identifier). With the prepare's `seen` that
// tells a click that missed (the field not focused on the device), a focus read blind to the panel service's element
// (the field focused on the device, the trailer naming none) and a field not found again (`after.field` null) apart
// (ruling 1214); or why a part was not read.
const unfocusedRow = row => typeof row?.invalid === 'string' && row.invalid.startsWith('not prepared: ') && Object.values(FOCUS_REASONS).some(r => row.invalid.includes(r));
const FIELD_ELEMENTS = Object.freeze({openPanel: {kind: 'search', is: e => e?.subrole === 'AXSearchField'}, savePanel: {kind: 'name', is: e => e?.identifier === 'saveAsNameTextField'}});
const sameFrame = (a, b) => Boolean(a && b) && ['x', 'y', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) <= 2);
function panelElementRead(ctx, window, element, {hit = false} = {}) {
  try { return device(ctx, ['panel', 'element', '--window', String(window), '--element', element, ...(hit ? ['--with', 'hit'] : [])]); } catch (error) {
    if (error instanceof Stop) throw error;
    return {refused: String(error?.message ?? error).split('\n')[0].slice(0, 160)};
  }
}
// The panel's window as it is now (ruling 1219, h4: the number placement found may be gone after the prepare's click):
// looked up again as placement looks (./panels.mjs panelWindowsIn), the one found now when there is exactly one, else the
// placed one. -> {placed, now, number, candidates?}.
function panelWindowNow(ctx) {
  const placed = ctx.panelWindows?.length === 1 ? ctx.panelWindows[0] : null;
  const found = panelWindowsIn(read(ctx, null, {alertBounds: true})?.alertBounds ?? null, ctx.panelKnown ?? null);
  const now = found?.length === 1 ? found[0].number : null;
  return {placed, now, number: now ?? placed, ...(found && found.length > 1 ? {candidates: found.map(w => w.number)} : {})};
}
function deviceFocusOf(ctx, target) {
  const windows = ctx.panelWindows ?? [];
  if (windows.length > 1) return {unread: `${windows.length} panel windows`};
  const {number, ...panelWindow} = panelWindowNow(ctx);
  if (number === null) return {unread: 'the panel\'s window is not known', panelWindow};
  const element = (kind, options) => panelElementRead(ctx, number, kind, options);
  const answer = element('focused');
  if (answer?.refused) return {unread: answer.refused, panelWindow};
  const focused = {panelWindow, inWindow: answer?.inWindow ?? null, frame: answer?.frame ?? null, ...(answer?.focusedElement ?? {role: null, subrole: null, identifier: null})};
  const known = FIELD_ELEMENTS[target];
  if (!known) return focused;
  const field = element(known.kind, {hit: true});
  if (field?.refused) return {...focused, field: {kind: known.kind, unread: field.refused}, fieldFocused: null};
  return {...focused, field: {kind: known.kind, frame: field?.frame ?? null, hit: field?.hit ?? null}, fieldFocused: fieldFocusedOf(answer, field, known)};
}
// Whether the panel's focused element is the case's field: true on its identity (subrole or AXIdentifier) or its frame;
// false only where the device proves otherwise (the focus outside the panel, or in it at a frame other than the
// field's); null where the focus or the field was not read, so a blind read is never counted a missed click.
function fieldFocusedOf(answer, field, known) {
  if (answer?.inWindow === false) return false;
  if (answer?.inWindow !== true) return null;
  if (known.is(answer.focusedElement) || sameFrame(answer.frame, field?.frame)) return true;
  return answer.frame && field?.frame ? false : null;
}
async function panelCase(ctx, target, regime, c, options = {}) {
  const row = await panelCaseRow(ctx, target, regime, c, options);
  if (unfocusedRow(row)) row.deviceFocus = deviceFocusOf(ctx, target);
  return row;
}
async function panelCaseRow(ctx, target, regime, c, options) {
  const fallback = ctx.panelFallback;
  if (!fallback) return caseRow(ctx, target, regime, c, options);
  if (sendsPointer(caseCells(target, c).act)) {
    return caseRows(ctx, target, regime, ownerSittingMarks(`left to the owner's sitting, unsent: ${fallback.detail}; a pointer cell on it could land under an alert`), options.user ?? null, [c]);
  }
  if (!c.keys) return caseRow(ctx, target, regime, c, options);
  ctx.elementGuard = fallback;
  try { return await caseRow(ctx, target, regime, c, options); } finally { ctx.elementGuard = null; }
}
function fillTimings(ctx, target, plan, cases = casesOf(target, 'frontmost')) {
  if (!(plan.speed || plan.timings) || plan.onlyMeasures) return;
  const timed = new Set(ctx.rows.filter(r => r.section === 'speed' && r.sample === ctx.n).map(r => r.id));
  for (const c of cases) {
    const id = methodTimingId(target, c);
    if (timed.has(id)) continue;
    const row = ctx.rows.findLast(r => r.section === 'method' && r.id === caseId(target, 'frontmost', c) && r.sample === ctx.n);
    const marks = row ? Object.fromEntries(TIMING_MARKS.filter(k => row[k] !== undefined).map(k => [k, row[k]])) : {};
    push(ctx, {section: 'speed', id, engine: ctx.engine, sample: ctx.n, ok: false, ...marks, ...(marks.invalid || marks.frontKey ? {} : {invalid: 'the case was not timed'})});
  }
}

// The speed-extra cell's samples of a target (ruling 1228, F): its scene's speed ops first (ruling 1292), --samples each
// as the full run's speed cells take them before the cases, sample ids 1 to --samples; then each sample its timed and
// control cases on their own prepares, as the full run's sequence runs them, then its restoring cases (recorded
// nothing: the plan's `only`), so every sample finds its field as the first did. A sample's number is its row's (ctx.n
// stands for it while the cases run: their rows' only use).
async function speedExtraSamples(ctx, target, plan) {
  const run = ctx.n;
  // Ruling 1292: TextEdit's state just before the cell's first TextEdit row, as at row 0.
  if (target === 'textedit') takeProbeReading(ctx, PROBE_POINTS.speedExtra);
  try {
    const ops = speedExtraOps(target);
    if (ops.length) {
      ctx.n = 1;
      await speedCells(ctx, SCENE_OF[target], SPEED_CELLS.filter(([op]) => ops.includes(op)));
    }
    for (let k = 1; k <= ctx.samples; k++) {
      ctx.n = k;
      for (const c of speedExtraCases(target, 'timed', 'control')) {
        await caseRow(ctx, target, 'frontmost', c, {speed: true});
        fillTimings(ctx, target, plan, [c]);
      }
      for (const c of speedExtraCases(target, 'restore')) await caseRow(ctx, target, 'frontmost', c, {speed: true});
    }
  } finally { ctx.n = run; }
}
// Every sample of a speed-extra target that could not run, with the cause.
function speedExtraRows(ctx, target, marks) {
  for (let k = 1; k <= ctx.samples; k++) for (const id of [...speedExtraOpIds(target), ...speedExtraCases(target, 'timed', 'control').map(c => methodTimingId(target, c))]) {
    push(ctx, {section: 'speed', id, engine: ctx.engine, sample: k, ok: false, ...marks});
  }
}

// A pairing whose driven target is a panel is one opening: its rows carry the opening's id (./panels.mjs tagOpening).
async function backgroundPairing(ctx, pairing) {
  const from = ctx.rows.length;
  ctx.userToTop = null;
  try { return await pairingRows(ctx, pairing, from); } finally {
    if (isPanelTarget(pairing.driven)) tagOpening(ctx, from, pairingOpening(pairing));
    keepToTop(ctx, from);
  }
}
const pairingOpening = ({driven, user}) => `${driven}/background@${user}`;
async function pairingRows(ctx, {driven, user}, from) {
  if (driven === 'openPanel') {
    const failed = await openPanelOf(ctx, driven, appsOf(driven, user), pairingOpening({driven, user}));
    if (failed?.skipped) return caseRows(ctx, driven, 'background', {frontKey: failed.skipped, ...failed.held}, user);
    if (failed?.problem) return invalidCases(ctx, driven, 'background', failed.problem, user);
    if (failed?.venue) {
      caseRows(ctx, driven, 'background', venueInputMarks(failed.venue), user);
      return closePanel(ctx, driven, {from});
    }
  }
  try {
    if (driven === 'windowless') {
      const up = ctx.ops.matrix(['windowless', 'up', '--run', ctx.run]);
      mark(ctx, 'harness', 'windowless-up', up?.at, []);
      if (!Number.isSafeInteger(up?.answer?.pid)) return invalidCases(ctx, driven, 'background', 'the windowless app did not come up', user);
    }
    const front = activateUser(ctx, user);
    const skipped = notActivated(ctx, user, appsOf(driven, user));
    const r0 = front?.ok && !skipped ? read(ctx, null, {frontKey: true}) : null;
    const userWindow = r0 ? userWindowOf(r0.reading, ctx.records[user].pid) : null;
    if (skipped) caseRows(ctx, driven, 'background', {frontKey: skipped}, user);
    else if (!userWindow) caseRows(ctx, driven, 'background', {invalid: `the user window (${user}) did not come to the front`, userWindowSeen: userWindowSeen(ctx, user, front, r0)}, user);
    else for (const c of casesOf(driven, 'background')) await panelCase(ctx, driven, 'background', c, {user, userWindow});
  } catch (error) {
    // The lane stops here: captured before the windowless app is quit (./stop-capture-run.mjs).
    if (driven === 'windowless') await snapshotStop(ctx, 'windowless');
    throw error;
  } finally {
    if (driven === 'windowless') quitLaunched(ctx);
  }
  if (driven === 'openPanel' && ctx.panelOpen) await closePanel(ctx, driven, {from, activateFirst: true});
}

// The speed ops, each the baseline's own cell (./manifest.mjs SPEED_OPS names them).
const SPEED_CELLS = Object.freeze([['getAXState', AX_FULL], ['getScreenshot', SCREENSHOT], ['listApps', LIST_APPS]]);
export const SPEED_OPS = Object.freeze(SPEED_CELLS.map(([op]) => op));

// The speed cells of one scene: the baseline's own observation cells on the scene's app (`cells`: all of them, or the
// speed-extra cell's), --samples each, the screenshot series bracketed by the scene-in-front guard as the baseline
// brackets it.
async function speedCells(ctx, scene, cells = SPEED_CELLS) {
  const selected = await js(ctx, 'measure', `select:${scene}`, selectCell(scene));
  const reason = !selected.ok ? `the selection failed: ${selected.error}` : !selected.value?.inFront ? 'the scene window was not the app\'s front window' : null;
  // Each sample's front/key readings at its own call's boundaries: the reading after one call is the next call's before,
  // nothing running between them; after the screenshot series' scratch guard (a cell of its own) the next reads afresh.
  // The sample's measure window runs from its before-read to its after-read (measured), so an activation those reads
  // saw (an alert's, say) is the measurement's, as it would be during the call.
  let boundary = null;
  for (const [op, code] of cells) {
    const series = [];
    for (let i = 1; i <= ctx.samples; i++) {
      const row = {section: 'speed', id: `${scene}/${op}`, engine: ctx.engine, sample: (ctx.n - 1) * ctx.samples + i, ok: false, scene};
      if (reason) { push(ctx, {...row, invalid: reason}); continue; }
      await ctx.checkpoint();
      // A screenshot of a window under an alert could be the vendor's display crop showing the alert (./alert-guard.mjs):
      // NO VERDICT at its fresh read, unsent.
      if (op === 'getScreenshot') {
        const cause = guardCause(read(ctx, null, {alertBounds: true})?.alertBounds ?? null, {}, {scenes: [scene]});
        if (cause) { noteGuard(ctx, cause); boundary = null; push(ctx, {...row, ...guardRow(cause)}); continue; }
      }
      const before = boundary ?? readKeyAt(ctx);
      const r = await measured(ctx, `${scene}/${op}`, code, before, () => (boundary = readKeyAt(ctx)));
      series.push(push(ctx, {...row, ok: r.ok && !r.value?.invalid, inCellMs: r.inCellMs, wallMs: r.wallMs, ...(r.value?.invalid ? {invalid: r.value.invalid} : {}),
        ...(r.ok ? {} : {error: r.error}), frontKey: measuredReadings(ctx, scene, before.reading, boundary.reading)}));
    }
    if (op === 'getScreenshot' && !reason) {
      const guard = await js(ctx, 'measure', `${scene}/scratch-guard`, SCRATCH_GUARD);
      boundary = null;
      if (!guard.ok || !guard.value?.scratchInFront) for (const row of series) row.invalid ??= 'the scene window left the front during the series';
    }
  }
}

// A measured call (a speed sample, the finding cell) with its front/key reads, one measure window from the before-read's
// start (`before`, ./steps.mjs readKeyAt) to the after-read's end (`readAfter`, run once the call returned): only the
// reads beside the call widen it, never anything else the run does. -> the call's result.
async function measured(ctx, key, code, before, readAfter) {
  const r = await ctx.lane.js(code);
  const after = readAfter();
  const from = before.at?.[0] ?? r.at?.[0], to = after.at?.[1] ?? r.at?.[1];
  mark(ctx, 'measure', key, [from, to]);
  return r;
}

// The front/key readings of a measured call (a speed sample's, the finding cell's; ./front-key.mjs): the scene's own
// activate step and the readings at the call's two boundaries.
function measuredReadings(ctx, scene, before, after) {
  const app = SCENES[scene].bundleId;
  return {apps: [app], activate: activationOf(ctx, app), before, after};
}

// The finding-elements cell of one scene: one row per target, the line measures and the ID count.
async function findingRows(ctx, scene) {
  await ctx.checkpoint();
  const before = readKeyAt(ctx);
  let after = null, r;
  try { r = await measured(ctx, `${scene}/finding`, findingCell(scene), before, () => (after = readKeyAt(ctx))); } catch (error) {
    if (!(error instanceof AlertGuarded)) throw error;
    // Finder's cell scrolls its list back up first: the alert guard refused it, unsent, and each of its rows says so.
    after = readKeyAt(ctx);
    const refused = {section: 'finding', engine: ctx.engine, sample: ctx.n, scene, ok: false, frontKey: measuredReadings(ctx, scene, before.reading, after.reading), ...error.row};
    for (const id of [...SCENES[scene].targets.map(t => `target.${t.id}`), 'lines', 'ids']) push(ctx, {...refused, id: `${scene}/${id}`});
    return;
  }
  // Finder's list range the scored observation showed (./matrix-cells.mjs FINDER_FIRST_ROWS), on each of its rows.
  const base = {section: 'finding', engine: ctx.engine, sample: ctx.n, scene, ...(r.value?.showing !== undefined ? {showing: r.value.showing} : {}),
    frontKey: measuredReadings(ctx, scene, before.reading, after.reading)};
  // An observation that failed leaves every planned finding sample its row (./manifest.mjs), each invalid by its reason.
  if (!r.ok || r.value?.invalid) {
    const failed = {...base, ok: false, invalid: r.value?.invalid ?? 'the finding cell failed', ...(r.ok ? {} : {error: r.error})};
    for (const id of [...SCENES[scene].targets.map(t => `target.${t.id}`), 'lines', 'ids']) push(ctx, {...failed, id: `${scene}/${id}`});
    return;
  }
  for (const t of r.value.targets) push(ctx, {...base, id: `${scene}/target.${t.id}`, ok: true, outcome: {found: t.found, resolved: t.resolved}});
  push(ctx, {...base, id: `${scene}/lines`, ok: true, outcome: {lines: r.value.lines, named: r.value.named, unclassified: r.value.unclassified}});
  push(ctx, {...base, id: `${scene}/ids`, ok: true, outcome: {ids: r.value.ids}});
}

// The launch path of one scene (part 4): the user window in front, then the scene down (not in front, so its quit hands
// the front to nothing), the launch's intent journaled on the device before the act is sent (so a controller that dies
// during or after the act leaves recovery the process to quit), the app observed by its path while it is not running
// (launchCell: the text stays in the cell), the process the engine launched journaled precisely (pid and start time),
// the oracle read, the outcome read; the launched process quit in a `finally`, whatever failed. The row's outcome (the
// launch reached the scene's own window) is its `ok`, judged apart from its interference (the oracle).
async function launchRow(ctx, launch) {
  const from = ctx.rows.length;
  ctx.userToTop = null;
  try { return await launchRowOf(ctx, launch); } finally { keepToTop(ctx, from); }
}
async function launchRowOf(ctx, {scene, user}) {
  await ctx.checkpoint();
  const key = `row:${ctx.rows.length}`;
  const row = {section: 'launch', id: `${scene}/background/launch@${user}`, engine: ctx.engine, sample: ctx.n, ok: false, scene, user, regime: 'background', method: 'getApp', case: 'launch'};
  // TextEdit's launch needs no scene up: it is launched by its own path, from a state the run never touched.
  const app = ctx.records[scene]?.app ?? SCENES[scene].app;
  const front = activateUser(ctx, user);
  const skipped = notActivated(ctx, user, [SCENES[scene].bundleId, SCENES[user].bundleId]);
  if (skipped) return push(ctx, {...row, frontKey: skipped});
  if (!front?.ok) return push(ctx, {...row, invalid: `the user window (${user}) did not come to the front`, userWindowSeen: userWindowSeen(ctx, user, front, null)});
  if (scene === 'electron') exportElectronMode(ctx);
  const down = step(ctx, ['down', scene]);
  if (!down?.down) return push(ctx, {...row, invalid: `the scene could not be brought down first (${down?.reason ?? 'no answer'})`});
  // The row's own evidence that the scene (the Electron fixture R3's control targets) was torn down before the launch
  // (./witness-control.mjs, ruling 1278 (a)): every row pushed from here on carries it.
  row.sceneDown = true;
  const before = read(ctx, null, {frontKey: true, windowOrder: true});
  const userApp = SCENES[user].bundleId, apps = [SCENES[scene].bundleId, userApp];
  if (!activated(ctx, userApp)) return push(ctx, {...row, frontKey: {...skippedReadings(ctx, apps, userApp), before: keyReading(before)}});
  const userWindow = userWindowOf(before.reading, ctx.records[user].pid);
  if (!userWindow) return push(ctx, {...row, invalid: `the user window (${user}) was not in front before the launch`});
  if (before.watcher !== true) return push(ctx, {...row, invalid: 'the activation watcher was not running before the launch'});
  const readings = {apps, activate: activationOf(ctx, userApp), before: keyReading(before)};
  let from = null, to = null, recorded = null, threw = false;
  try {
    const intent = ctx.ops.matrix(['launched', 'intent', scene, '--run', ctx.run]);
    if (!Number.isSafeInteger(intent?.at)) return push(ctx, {...row, invalid: 'the launch\'s intent could not be journaled: nothing was sent'});
    const record = () => ctx.ops.matrix(['launched', 'record', scene, '--run', ctx.run, '--since', String(intent.at)]);
    const act = await ctx.lane.js(launchCell(scene, app)).finally(() => { recorded = record(); });
    // The row's window runs from its front/key read before the launch to the one after its check: what those reads saw
    // is the row's.
    [from, to] = act.at ?? [null, null];
    from = before.at?.[0] ?? from;
    if (!act.ok) return push(ctx, {...row, invalid: 'the launch cell failed', error: act.error});
    Object.assign(row, {inCellMs: act.value.actMs, wallMs: act.wallMs, inputRoute: act.route, ...(act.value.error ? {error: act.value.error} : {})});
    const after = read(ctx, focusOf(userWindow), {windowOrder: true});
    const check = await ctx.lane.js(launchCheckCell(scene, app));
    to = check.at?.[1] ?? to;
    const late = readKeyAt(ctx);
    to = late.at?.[1] ?? to;
    row.frontKey = {...readings, after: late.reading};
    const outcome = {...(check.value?.outcome ?? {}), threw: act.value.threw, launched: recorded?.recorded === true};
    Object.assign(row, {ok: check.ok && check.value?.ok === true && !act.value.threw && recorded?.recorded === true, outcome, ...(check.ok ? {} : {error: check.error})});
    if (after.watcher !== true) return push(ctx, {...row, ok: false, invalid: 'the activation watcher was not running after the launch'});
    push(ctx, row);
    ctx.judged.set(key, {row, oracle: {before: before.reading, after: after.reading, named: {before: before.frontWindow?.top ?? null, after: after.frontWindow?.top ?? null}, focus: after.focus ?? null, inputRoute: act.route, foregroundReason: act.foregroundReason ?? null, scene, userPid: userWindow.pid,
      launched: SCENES[scene].bundleId, order: {before: before.windowOrder ?? null, after: after.windowOrder ?? null}, targets: [SCENES[scene].bundleId],
      userWindow: {pid: userWindow.pid, number: before.reading?.topWindow?.number ?? null}}});
    return row;
  } catch (error) {
    threw = true;
    throw error;
  } finally {
    if (from !== null) mark(ctx, 'row', key, [from, to ?? from]);
    // A launch row that threw stopped the run: captured before its cleanup quits the app it launched.
    if (threw) await snapshotStop(ctx, 'launch row');
    const quit = quitLaunched(ctx);
    if (quit) row.outcome = {...(row.outcome ?? {}), quit: quit.quit};
  }
}

// The cleanup of a run that died (`native-matrix.mjs cleanup`): every launch the run journaled quit (while still the
// same process), the live hold's recovery and put-back, the launch intents settled once the recovery stopped what could
// still launch (and the put-back again when that quit an app), then the approved home's cleanup from the run's
// preparation.json when there is one. -> 0 when all held, else 1.
export function cleanupMatrix({device, run, preparation}, io) {
  const {ops, log = console.log} = io;
  const problems = [];
  const dirRun = run ?? `${ops.home()}/${DEFAULT_RUN}`;
  ops.journalTo?.(dirRun);
  quitLaunched({ops, run: dirRun, problems});
  const putBack = settleLaunches({ops, run: dirRun, problems}, recover(ops, dirRun, problems));
  if (preparation) {
    const saved = JSON.parse(fs.readFileSync(preparation, 'utf8'));
    if (saved.device !== device) throw new Error(`${preparation} is a preparation on ${saved.device}, not ${device}`);
    try {
      const cleaned = ops.cleanup(saved.prepared);
      if (cleaned?.removed !== true) problems.push('the approved home\'s cleanup was not confirmed');
      else if (!io.dryRun) fs.rmSync(preparation, {force: true});
    } catch (error) { problems.push(`the approved home's cleanup failed: ${error.message}`); }
  }
  log(`cleanup ${problems.length ? `INCOMPLETE: ${problems.join('; ')}` : 'done'}${putBack.manual ? `; the recovery needs you: ${putBack.manual}` : ''}`);
  return problems.length ? 1 : 0;
}
