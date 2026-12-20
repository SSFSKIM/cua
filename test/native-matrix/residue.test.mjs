// M2b.1b's residue cells: their pure verdicts and rows (scripts/native-matrix/residue-checks.mjs), the adapter to the
// matrix's CellResult, and the device side (scripts/native-matrix/residue-device.mjs) over doubles. Nothing runs live.
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SkyComputerUseError} from '../../src/services/engine/protocol.mjs';
import {validateCellResult} from '../../scripts/native-matrix/cell-result.mjs';
import {DRY_ANSWERS} from '../../scripts/native-matrix/live.mjs';
import {
  CHROME_NOT_JUDGED, HSCROLL_DEFECT, RESIDUE_CELLS, hscrollLane, hscrollStartProblem, hscrollVerticalStart, SELECT_BEFORE, SELECT_MINIMIZED, asCellResult, enablementVerdict, hscrollVerdict, minimizedSelectRanges,
  minimizedSelectVerdict, modeAt, parseAccessibilityRecord, preparedEngineSettings, rangeOf, residueGaps, residueRows, route4IdleVerdict, route4Verdict,
  ROUTE4_AUTO_ATTEMPTS, ROUTE4_AUTO_LANDS, ROUTE4_AUTO_LETTER, ROUTE4_AUTO_PAGE_TITLE, pageEventsOf, pageTarget, pressReport, route4AutoProbeArgs, route4AutoVerdict, timeStats,
} from '../../scripts/native-matrix/residue-checks.mjs';
import {HSCROLL_START, HSCROLL_VERTICAL_SCAN, ROUTE4_AUTO_TIMING, ROUTE4_HOME, enablementCheck, hscrollCheck, hscrollRead, minimizedSelectCheck, route4AutoCheck, route4Check, route4IdleCheck, stripRestoredText, textViewOf} from '../../scripts/native-matrix/residue-device.mjs';
import {probeArgsProblem} from '../../scripts/native-matrix/probe-args.mjs';
import {PAGE, pageEvent, pageServer, render as renderAuto} from '../../scripts/native-matrix/route4-auto-hosted.mjs';

const scratches = [];
const scratch = () => { const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'cua-residue-'))); scratches.push(dir); return dir; };
after(() => { for (const dir of scratches) fs.rmSync(dir, {recursive: true, force: true}); });

const GOLDEN = JSON.parse(fs.readFileSync(new URL('../native-goldens/textedit/skyshot.json', import.meta.url), 'utf8'));
const WHOLE = ['cua scene document', 'Bold scene line', ...Array.from({length: 60}, (_, i) => `Line ${String(i + 1).padStart(2, '0')}`)].join('\n');
const TEXTEDIT = {scene: 'textedit', app: '/System/Applications/TextEdit.app', bundleId: 'com.apple.TextEdit', pid: 600, window: {number: 41, bounds: {x: 0, y: 0, width: 610, height: 860}}};
const FINDER = {scene: 'finder', app: '/System/Library/CoreServices/Finder.app', pid: 700, window: {number: 42, bounds: {x: 0, y: 0, width: 900, height: 600}}};
const route = (inputRoute, posted = true, extra = {}) => ({meta: {inputRoute, startedAt: posted ? 1 : null, endedAt: posted ? 2 : null, receivedAt: 1, hidIdleMs: null, ...extra}});
const engineError = (errorName, reason) => new SkyComputerUseError({code: -10005, reason, errorName, meta: {inputRoute: null, startedAt: null, endedAt: null}});

// A TextEdit engine double: the run's document, a selection, a minimized flag, the text view the probe reads.
function textEditEngine({minimized = false, selectWhileMinimized = 'lands', clickRoute = 4, keyWindowRestored = true, clickCollapses = true, blindAfterClick = false} = {}) {
  const state = {value: WHOLE, selected: null, minimized, horizontal: 0, vertical: 0, midpointShows: true, calls: []};
  const area = () => GOLDEN.nodes.find(n => n.role === 'AXTextArea');
  const client = {
    calls: state.calls,
    async status() { return {routes: {}}; },
    async execute(method, args, options = {}) {
      state.calls.push({method, args, options});
      if (method === 'get_app_state') {
        const shot = structuredClone(GOLDEN);
        shot.app = {...shot.app, pid: TEXTEDIT.pid};
        Object.assign(shot.nodes.find(n => n.role === 'AXTextArea'), {value: state.value});
        // The observation goes through the focused element, which a minimized window does not answer.
        shot.selectedText = state.minimized || state.blind ? null : state.selected;
        shot.timings = state.minimized ? {minimized: true, focusRead: 'notAnElement'} : {};
        return {result: shot, engineMs: 1};
      }
      if (method === 'select_text') {
        if (!state.minimized || selectWhileMinimized === 'lands') state.selected = args.text;
        if (state.minimized && selectWhileMinimized === 'refused') throw engineError('windowMinimized', 'minimized');
        return {result: route(1, false), engineMs: 1};
      }
      if (method === 'click') {
        if (blindAfterClick) state.blind = true;
        if (args.element === 't49') { state.minimized = true; return {result: route(1), engineMs: 1}; }
        if (args.element === area().token) { if (clickCollapses) state.selected = null; return {result: route(clickRoute, true, clickRoute === 4 ? {keyWindowRestored} : {}), engineMs: 1}; }
      }
      if (method === 'scroll') { state.horizontal += state.scrollStep ?? 0.25; return {result: route("2'"), engineMs: 1}; }
      throw new Error(`unexpected ${method}`);
    },
    close() { state.closed = true; },
  };
  const rangeNow = () => (state.selected ? rangeOf(state.value, state.selected) : {location: 0, length: 0});
  // The probe reads the text view and, given --set-horizontal and --set-vertical, first writes the bars (unless
  // `settable` is off); `probeBroken` makes it fail, as a probe that cannot read does. `midpointShows` is a Boolean, or
  // a function of the vertical bar's value (a page view whose text area's midpoint shows only near the top).
  const probe = args => {
    assert.deepEqual(args.slice(0, 3), ['text-view', '--pid', String(TEXTEDIT.pid)]);
    if (state.probeBroken) throw new Error('the probe exited 2');
    let set;
    if (args.length > 3) {
      assert.deepEqual([args[3], args[5]], ['--set-horizontal', '--set-vertical']);
      const one = requested => ({requested, written: state.settable !== false, error: state.settable !== false ? null : -25205});
      // The horizontal start is written after the far end: the content moves when the bar takes it and scrolls it.
      set = {horizontal: {...one(Number(args[4])), contentMoved: state.settable !== false && state.scrollable !== false}, vertical: one(Number(args[6]))};
      if (state.settable !== false) { state.horizontal = Number(args[4]); state.vertical = Number(args[6]); }
      state.calls.push({method: 'probe.set', args: [Number(args[4]), Number(args[6])]});
    }
    return {...(set ? {set} : {}), pid: TEXTEDIT.pid,
      windows: [{minimized: state.minimized, textArea: {selectedRange: rangeNow(), scrollBars: {horizontal: state.horizontal, vertical: state.vertical, horizontalEnabled: state.horizontalEnabled ?? true}, midpointShows: typeof state.midpointShows === 'function' ? state.midpointShows(state.vertical) : state.midpointShows}}],
      focused: {role: state.minimized ? null : 'AXTextArea', textAreaOfWindow: state.minimized ? null : 0}};
  };
  return {state, client, probe};
}
// A lane's reading before its scroll on a horizontally scrollable page: the bar enabled, the start written and taken.
const SCROLLABLE_START = Object.freeze({horizontal: 0.5, vertical: 0.5, horizontalEnabled: true, midpointShows: true,
  set: {horizontal: {requested: 0.5, written: true, error: 0, contentMoved: true}, vertical: {requested: 0.5, written: true, error: 0}}});
const liveOf = (command, check) => ({schema: 'native-live-1', command, device: 'mini', started: '2026-10-21T10:00:00.000Z', finished: '2026-10-21T10:01:00.000Z',
  problems: [], complete: true, engine: {build: 'b'.repeat(64), engineVersion: '0.1.0'}, vendor: {release: '26.928'}, check});
const io = (extra = {}) => ({sleep: async () => {}, now: (() => { let t = 0; return () => (t += 100); })(), frontmost: () => ({pid: FINDER.pid, bundleId: 'com.apple.finder'}),
  frontWindow: () => ({topWindow: {ownerPid: FINDER.pid, number: FINDER.window.number}}), windowOnScreen: () => true, activate: async () => ({ok: true}),
  watch: {start: () => ({pid: 9}), stop: () => [{pid: 9, watch: 'activations'}, {kind: 'activated', bundleId: 'com.apple.TextEdit', pid: 600, at: 1}, {kind: 'activated', bundleId: 'com.apple.finder', pid: 700, at: 2}]},
  stop: async () => ({wasRunning: false}), ...extra});

// ---- every cell's result is a CellResult ----------------------------------------------------------------------------

test('every residue cell\'s live result, adapted, is a conforming CellResult that keeps the live fields', () => {
  assert.deepEqual(RESIDUE_CELLS, ['route4', 'minimized-select', 'enablement', 'menu', 'hscroll']);
  const works = {found: true, enabled: true, valid: true, clicked: true, click: {ok: true, route: 1}, effect: true};
  const checks = {
    route4: DRY_ANSWERS['live-device.mjs route4'],
    'minimized-select': DRY_ANSWERS['live-device.mjs minimized-select'],
    enablement: DRY_ANSWERS['live-device.mjs enablement'],
    menu: {comparison: {items: {selectAll: {cua: {label: 'acts', enabled: true, effect: true}, vendor: {label: 'acts', enabled: true, effect: true}},
      bold: {cua: {label: 'acts'}, vendor: {label: 'acts'}}}}, cua: {items: {selectAll: works, bold: works}}, vendor: {items: {selectAll: works, bold: works}}},
    hscroll: {cua: DRY_ANSWERS['live-device.mjs hscroll'], vendor: {before: SCROLLABLE_START, scroll: {found: true, scrolled: true, scrollError: null}, after: {horizontal: 0.9}, userInFront: true}},
  };
  for (const command of RESIDUE_CELLS) {
    const live = {schema: 'native-live-1', command, device: 'mini', started: '2026-10-21T10:00:00.000Z', finished: '2026-10-21T10:01:00.000Z', problems: [], complete: true, pass: true,
      engine: {build: 'b'.repeat(64), engineVersion: '0.1.0'}, vendor: {release: '26.928'}, check: checks[command], putBack: {ok: true}, frontApp: {same: true}};
    const shaped = asCellResult(command, live);
    assert.deepEqual(validateCellResult(shaped), [], command);
    assert.equal(shaped.schema, 'native-matrix-cell-1');
    assert.equal(shaped.cell, command);
    assert.equal(shaped.verdict, 'pass', command);
    assert.ok(shaped.rows.length > 0 && shaped.rows.every(r => r.section === 'residue'), command);
    assert.deepEqual(shaped.check, live.check, 'the live fields stay where the runbook reads them');
    assert.deepEqual(shaped.frontApp, {same: true});
    assert.equal(shaped.lanes[0].build, 'b'.repeat(64));
    assert.equal(shaped.lanes.length, ['menu', 'hscroll'].includes(command) ? 2 : 1, command);
  }
  const refused = asCellResult('route4', {device: 'mini', started: '2026-10-21T10:00:00.000Z', finished: '2026-10-21T10:00:01.000Z', problems: [], complete: false, refused: ['dirty']});
  assert.equal(refused.verdict, 'refused');
  assert.deepEqual(validateCellResult(refused), []);
  const incomplete = asCellResult('route4', {device: 'mini', started: '2026-10-21T10:00:00.000Z', finished: '2026-10-21T10:00:01.000Z', problems: ['the route4 check stopped: x'], complete: false,
    check: DRY_ANSWERS['live-device.mjs route4']});
  assert.equal(incomplete.verdict, 'no-verdict', 'an incomplete cell is no-verdict, never a pass or a plain fail');
});

// ---- route4 ------------------------------------------------------------------------------------------------------------

test('preparedEngineSettings: the owner\'s peerPolicy and routes copied, the scene app given route 4, nothing else', () => {
  assert.deepEqual(preparedEngineSettings(null, 'com.apple.TextEdit'), {routes: {'com.apple.TextEdit': 4}});
  assert.deepEqual(preparedEngineSettings({engine: 'cua', signingIdentity: 'ABC', peerPolicy: 'uid', routes: {'com.example.canvas': 4}}, 'com.apple.TextEdit'),
    {peerPolicy: 'uid', routes: {'com.example.canvas': 4, 'com.apple.TextEdit': 4}}, 'the signing identity and the engine setting are not the engine\'s to read');
  assert.deepEqual(preparedEngineSettings([1], 'x'), {routes: {x: 4}});
});

test('route4Check: the engine launched under a prepared home whose override it reads; the click collapses the selection by route 4, Finder and its window back; the home removed and the engine stopped', async () => {
  const run = scratch(), {client, state, probe} = textEditEngine();
  let home = null, written = null;
  const stops = [];
  client.status = async () => ({routes: JSON.parse(fs.readFileSync(join(home, '.config/cua/engine.json'), 'utf8')).routes});
  const out = await route4Check({record: TEXTEDIT, user: FINDER, run, screenshots: join(run, 'shots'),
    io: io({probe, ownerEngineSettings: () => ({signingIdentity: 'secret', routes: {'com.example.canvas': 4}}), stop: async () => { stops.push(home ? fs.existsSync(home) : null); return {wasRunning: true}; },
      clientUnderHome: given => { home = given; written = JSON.parse(fs.readFileSync(join(given, '.config/cua/engine.json'), 'utf8')); return client; }})});
  assert.equal(out.problem, undefined, out.problem);
  assert.equal(home, join(run, ROUTE4_HOME));
  assert.deepEqual(written, {routes: {'com.example.canvas': 4, 'com.apple.TextEdit': 4}});
  assert.equal((fs.statSync(join(run, ROUTE4_HOME), {throwIfNoEntry: false})), undefined, 'the prepared home is removed');
  assert.deepEqual(stops, [null, true], 'the engine stopped before the launch under the home and after the cell, before the home goes');
  assert.equal(state.closed, true);
  const {steps} = out;
  assert.deepEqual(steps.override, {read: true, routes: 2});
  assert.equal(steps.prepared, true);
  assert.deepEqual(steps.click, {ok: true, route: 4, posted: true, keyWindowRestored: true});
  assert.deepEqual(steps.after, {frontRestored: true, topWindowRestored: true});
  assert.deepEqual(steps.preparedRange, rangeOf(WHOLE, SELECT_MINIMIZED), 'the selection read by the probe, past the observation');
  assert.deepEqual(steps.landedRange, {location: 0, length: 0}, 'a caret after the click, read by the probe');
  assert.deepEqual(steps.activations.map(a => a.bundleId), ['com.apple.TextEdit', 'com.apple.finder']);
  const v = route4Verdict(steps);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(residueRows('route4', out)[0].inputRoute, 4);
  assert.doesNotMatch(JSON.stringify(out), /secret|Line 1/);
});

test('route4Check: an override the engine did not read sends nothing; the verdict calls the sample invalid, not a failure', async () => {
  const run = scratch(), {client} = textEditEngine();
  const out = await route4Check({record: TEXTEDIT, user: FINDER, run, screenshots: join(run, 'shots'), io: io({ownerEngineSettings: () => null, clientUnderHome: () => client})});
  assert.match(out.problem, /did not read its route-4 override/);
  assert.deepEqual(client.calls, []);
  const [row] = residueRows('route4', out);
  assert.match(row.invalid, /did not read the prepared home/);
  const refused = await route4Check({record: TEXTEDIT, user: FINDER, run, screenshots: join(run, 'shots'), io: io({frontmost: () => ({pid: 1}), clientUnderHome: () => assert.fail('no launch')})});
  assert.match(refused.problem, /user window/);
});

test('route4Check: a click answered by route 4 that left the selection where it was is not delivery, though the observation then shows no selection', async () => {
  const run = scratch();
  const check = async (options, after = () => {}) => {
    const engine = textEditEngine(options);
    engine.client.status = async () => ({routes: {'com.apple.TextEdit': 4}});
    const original = engine.client.execute;
    engine.client.execute = async (method, args, more) => { const out = await original(method, args, more); if (method === 'click') after(engine.state); return out; };
    return route4Check({record: TEXTEDIT, user: FINDER, run, screenshots: join(run, 'shots'), io: io({probe: engine.probe, ownerEngineSettings: () => null, clientUnderHome: () => engine.client})});
  };
  const unchanged = await check({clickCollapses: false, blindAfterClick: true});
  assert.equal(unchanged.problem, undefined, unchanged.problem);
  assert.deepEqual(unchanged.steps.click, {ok: true, route: 4, posted: true, keyWindowRestored: true}, 'the engine answered success');
  assert.deepEqual(unchanged.steps.landedRange, rangeOf(WHOLE, SELECT_MINIMIZED));
  const v = route4Verdict(unchanged.steps);
  assert.equal(v.valid, true);
  assert.equal(v.outcome.landed, false);
  assert.equal(v.ok, false);
  assert.equal(residueRows('route4', unchanged)[0].ok, false);

  const unreadable = await check({}, state => { state.probeBroken = true; });
  assert.equal(unreadable.steps.landedRange, null);
  assert.match(unreadable.steps.landedError, /exited 2/);
  assert.equal(route4Verdict(unreadable.steps).outcome.landed, false, 'an unreadable read never establishes delivery');
  assert.equal(route4Verdict(unreadable.steps).ok, false);
});

test('route4Verdict: each of the outcome, the route, the front app, the top window and the key window decides', () => {
  const steps = DRY_ANSWERS['live-device.mjs route4'].steps;
  assert.equal(route4Verdict(steps).ok, true);
  for (const [change, why] of [[{landedRange: {location: 106, length: 7}}, 'landed'], [{landedRange: null}, 'unreadable'], [{landedRange: {location: 3}}, 'no length'], [{click: {...steps.click, route: 3}}, 'route'], [{after: {frontRestored: false, topWindowRestored: true}}, 'front'],
    [{after: {frontRestored: true, topWindowRestored: false}}, 'top window'], [{click: {...steps.click, keyWindowRestored: false}}, 'key window'],
    [{click: {ok: false, errorName: 'foregroundRestoreFailed', route: 4}}, 'error']]) {
    const v = route4Verdict({...steps, ...change});
    assert.equal(v.valid, true, why);
    assert.equal(v.ok, false, why);
  }
  assert.equal(route4Verdict({...steps, prepared: false}).valid, false);
  assert.match(route4Verdict(steps).outcome.routeAdvice, /^not exercised/);
});

// ---- minimized-select --------------------------------------------------------------------------------------------------

test('minimizedSelectCheck: the write read past the observation while minimized, the engine\'s read beside it, both again once restored', async () => {
  const run = scratch();
  for (const [mode, write, read] of [['lands', 'landed', 'missed it'], ['dropped', 'did not land', 'nothing to see'], ['refused', 'refused (windowMinimized)', 'nothing to see']]) {
    const {client, probe, state} = textEditEngine({selectWhileMinimized: mode});
    const out = stripRestoredText(await minimizedSelectCheck({record: TEXTEDIT, client, screenshots: join(run, 'shots'),
      io: io({probe, windowOnScreen: () => !state.minimized, activate: async () => { state.minimized = false; return {ok: true}; }})}));
    assert.equal(out.problem, undefined, out.problem);
    assert.deepEqual(out.steps.expected, minimizedSelectRanges(WHOLE));
    assert.equal(out.steps.select.minimizedBefore && out.steps.select.minimizedAfter, true);
    assert.equal(out.steps.restore.onScreen, true, 'the window is back whatever happened');
    const v = minimizedSelectVerdict(out.steps);
    assert.equal(v.valid, true, JSON.stringify(v));
    assert.equal(v.write, write, mode);
    assert.equal(v.read, read, mode);
    if (mode === 'lands') {
      assert.match(v.decision, /^keep select_text.*a read gap/);
      assert.deepEqual(v.restored, {probe: true, engine: true});
      assert.deepEqual(residueRows('minimized-select', out).map(r => [r.id, r.ok]), [['minimized-select/textedit/write', true], ['minimized-select/textedit/read', false]]);
    }
    if (mode === 'dropped') {
      assert.match(v.decision, /^refuse select_text/);
      const rows = residueRows('minimized-select', out);
      assert.equal(rows[0].ok, false);
      assert.match(rows[1].invalid, /did not land/);
    }
    assert.doesNotMatch(JSON.stringify(out), /Line 0[2-9]|cua scene document/, 'no document text beyond the cell\'s own line');
  }
});

test('minimizedSelectVerdict: a window that came back mid-measure, or a prior selection that did not read, makes it invalid', () => {
  const steps = DRY_ANSWERS['live-device.mjs minimized-select'].steps;
  assert.equal(minimizedSelectVerdict(steps).write, 'landed');
  assert.equal(minimizedSelectVerdict(steps).read, 'saw it');
  assert.match(minimizedSelectVerdict({...steps, probeMinimized: {...steps.probeMinimized, minimizedAfter: false}}).invalid, /not minimized around probeMinimized/);
  assert.match(minimizedSelectVerdict({...steps, prior: {ok: true, range: null}}).invalid, /did not read back/);
  assert.equal(minimizedSelectVerdict({...steps, probeMinimized: {...steps.probeMinimized, range: {location: 5, length: 2}}}).write, 'landed elsewhere');
  assert.deepEqual(rangeOf('a Line 10 b', 'Line 10'), {location: 2, length: 7});
  assert.equal(rangeOf('Line 10 Line 10', 'Line 10'), null, 'twice is ambiguous');
  assert.notEqual(SELECT_BEFORE, SELECT_MINIMIZED);
});

test('textViewOf: the window with a text area, its range and bars; errors and missing reads kept as such', () => {
  assert.deepEqual(textViewOf({pid: 1, windows: [{minimized: false, textArea: null}, {minimized: true, textArea: {selectedRange: {location: 3, length: 4}, scrollBars: {horizontal: 0.5, vertical: null, horizontalEnabled: false}}}],
    focused: {role: 'AXTextArea', textAreaOfWindow: 1}}), {minimized: true, range: {location: 3, length: 4}, horizontal: 0.5, vertical: null, horizontalEnabled: false, midpointShows: null,
    focusedRole: 'AXTextArea', focusedIsTextArea: true});
  assert.equal(textViewOf({windows: [{textArea: {scrollBars: {horizontal: 0.5}}}]}).horizontalEnabled, null, 'an unread enablement is no reading');
  assert.match(textViewOf({error: 'this bundle has no Accessibility grant'}).error, /grant/);
  assert.match(textViewOf({windows: [{textArea: null}]}).error, /no window/);
});

// ---- enablement --------------------------------------------------------------------------------------------------------

test('enablementCheck: Chromium\'s own mode from the fixture\'s record: off before, on after each observation, off after each close', async () => {
  const run = scratch(), record = {scene: 'electron', app: '/f/Fixture.app', pid: 800, userDataDir: run, window: {number: 3}};
  const file = join(run, 'cua-fixture-accessibility.jsonl');
  let t = 1000;
  const append = enabled => fs.appendFileSync(file, `${JSON.stringify({at: t, enabled, source: 'event'})}\n`);
  append(false);
  const order = [];
  const out = await enablementCheck({record, screenshots: join(run, 'shots'), io: io({now: () => (t += 10), readFile: f => fs.readFileSync(f, 'utf8'),
    client: () => {
      const n = order.filter(e => e.startsWith('open')).length + 1;
      order.push(`open ${n}`);
      return {async execute(method) {
        order.push(`${method} ${n}`);
        append(true);
        return {result: {app: {pid: 800}, nodes: [], screenshot: null, timings: {enablementPrior: n === 1 ? 'false' : 'true', enabled: n === 1 ? 'AXManualAccessibility' : undefined}}};
      }, close() { order.push(`close ${n}`); t += 5; append(false); }};
    }})});
  assert.deepEqual(order, ['open 1', 'get_app_state 1', 'close 1', 'open 2', 'get_app_state 2', 'close 2']);
  assert.equal(out.steps.initial, false);
  const v = enablementVerdict(out.steps);
  assert.equal(v.released, true, JSON.stringify(v));
  assert.deepEqual(v.cycles.map(c => c.attributePrior), ['false', 'true'], 'the attribute\'s readback is recorded beside, and a stale true does not decide');
  assert.deepEqual(residueRows('enablement', out).map(r => r.ok), [true, true]);
});

test('enablementVerdict: a mode already on before the cell, or a close the mode outlived, is not a release', () => {
  assert.match(enablementVerdict({initial: true, cycles: []}).invalid, /read on before the cell/);
  const kept = enablementVerdict({initial: false, cycles: [{enabledAt: 1, closedAt: 2, releasedAt: null}]});
  assert.equal(kept.released, false);
  assert.deepEqual(residueRows('enablement', {steps: {initial: false, cycles: [{enabledAt: 1, closedAt: 2, releasedAt: null}]}}).map(r => r.ok), [false]);
  assert.deepEqual(residueRows('enablement', {steps: {initial: null, cycles: []}}).map(r => Boolean(r.invalid)), [true, true]);
  const record = parseAccessibilityRecord('{"at":1,"enabled":false,"source":"start"}\nnot json\n{"at":5,"enabled":true,"source":"event"}\n');
  assert.equal(record.length, 2);
  assert.equal(modeAt(record, 4), false);
  assert.equal(modeAt(record, 5), true);
  assert.equal(modeAt(record, 0), null);
  assert.match(CHROME_NOT_JUDGED, /not judged/);
});

// ---- hscroll -----------------------------------------------------------------------------------------------------------

test('hscrollCheck: cua\'s lane sets both bars mid-way by the probe, then scrolls the text area right one page, read back before and after', async () => {
  const run = scratch(), {client, probe, state} = textEditEngine();
  const out = await hscrollCheck({record: TEXTEDIT, user: FINDER, client, screenshots: join(run, 'shots'), io: io({probe})});
  const setAt = state.calls.findLastIndex(c => c.method === 'probe.set'), scrollAt = state.calls.findIndex(c => c.method === 'scroll');
  assert.ok(setAt >= 0 && setAt < scrollAt, 'the bars are set before the scroll');
  assert.deepEqual(state.calls[setAt].args, [HSCROLL_START, 0.5], 'a midpoint showing everywhere: the vertical start centred on it');
  assert.deepEqual(state.calls[scrollAt].args, {app: TEXTEDIT.app, element: GOLDEN.nodes.find(n => n.role === 'AXTextArea').token, direction: 'right', pages: 1});
  assert.deepEqual(state.calls[scrollAt].options, {lineage: GOLDEN.lineage, observedRevision: GOLDEN.revision});
  assert.deepEqual([out.before.horizontal, out.after.horizontal], [0.5, 0.75]);
  assert.equal(out.before.midpointShows, true, 'the element scroll\'s preparation has nothing to do');
  assert.deepEqual(out.before.set.horizontal, {requested: 0.5, written: true, error: null, contentMoved: true});
  assert.equal(out.before.horizontalEnabled, true);
  assert.deepEqual(out.scroll, {ok: true, route: "2'", posted: true});
  assert.equal(out.userInFront, true);
  assert.equal(hscrollLane(out, 'cua').direction, 'right');
  const none = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: textEditEngine().client, screenshots: join(run, 'shots'),
    io: io({probe: () => ({pid: 600, windows: [{minimized: false, textArea: {selectedRange: null}}]})})});
  assert.match(none.problem, /no horizontal scroll bar/);
  const broken = textEditEngine();
  const afterError = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: broken.client, screenshots: join(run, 'shots'),
    io: io({probe: args => { if (args.length === 3) broken.state.probeBroken = true; return broken.probe(args); }})});
  assert.match(afterError.after.error, /exited 2/);
  assert.match(hscrollLane(afterError, 'cua').invalid, /not read after the scroll \(the probe exited 2\)/, 'an after-probe error is no reading, not a motion of none');
});

test('hscrollLane: a lane is judged only from a mid-way start the element scroll\'s preparation leaves alone, a scroll carried out, and both readings', async () => {
  const run = scratch(), engine = textEditEngine();
  engine.state.settable = false;
  const out = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: engine.client, screenshots: join(run, 'shots'), io: io({probe: engine.probe})});
  assert.deepEqual(out.before.set.horizontal, {requested: 0.5, written: false, error: -25205, contentMoved: false});
  assert.match(hscrollLane(out, 'cua').invalid, /did not start mid-way \(read 0\).*; nothing was sent$/);
  assert.equal(hscrollLane(out, 'cua').direction, null);
  assert.equal(engine.state.calls.some(c => c.method === 'scroll'), false, 'an unusable start sends nothing');

  const hidden = textEditEngine();
  hidden.state.midpointShows = false;
  const moved = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: hidden.client, screenshots: join(run, 'shots'), io: io({probe: hidden.probe})});
  assert.match(hscrollLane(moved, 'cua').invalid, /midpoint did not show/);
  assert.equal(hidden.state.calls.some(c => c.method === 'scroll'), false);

  const good = {before: SCROLLABLE_START, after: {horizontal: 0.9}, userInFront: true};
  assert.equal(hscrollLane({...good, scroll: {ok: true, posted: true}}, 'cua').valid, true);
  assert.equal(hscrollLane({...good, after: {horizontal: Number.NaN}, scroll: {ok: true, posted: true}}, 'cua').valid, false, 'a reading must be finite');
  assert.match(hscrollLane({...good, scroll: {found: false, scrolled: false, scrollError: null}}, 'vendor').invalid, /not carried out \(the vendor found no text area\)/);
  assert.match(hscrollLane({...good, scroll: {found: true, scrolled: false, scrollError: 'boom'}}, 'vendor').invalid, /not carried out \(boom\)/);
  assert.match(hscrollLane({...good, scroll: {ok: false, errorName: 'userIntervened', posted: false}}, 'cua').invalid, /userIntervened/, 'an intervention says nothing');
  const failed = hscrollLane({...good, scroll: {ok: false, errorName: 'cannotClickOffscreenElement', posted: false}}, 'cua');
  assert.deepEqual([failed.valid, failed.sent, failed.moved, failed.direction], [true, false, false, null], 'cua\'s own failure to scroll is its failure, whatever the bar did');
});

test('hscroll: a disabled horizontal bar, or content the start\'s write did not move, is no horizontally scrollable content: no verdict, nothing sent', async () => {
  // Hold 1 (2026-10-21): TextEdit's page view within its window reads back the written 0.5 from a disabled bar.
  const run = scratch(), disabled = textEditEngine();
  Object.assign(disabled.state, {horizontalEnabled: false, scrollable: false});
  const out = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: disabled.client, screenshots: join(run, 'shots'), io: io({probe: disabled.probe})});
  assert.equal(out.before.horizontal, 0.5, 'the written value reads back');
  assert.match(out.problem, /^no horizontally scrollable content: the horizontal scroll bar is disabled; nothing was sent$/);
  assert.equal(disabled.state.calls.some(c => c.method === 'scroll'), false);
  assert.equal(out.scroll, undefined);

  const still = textEditEngine();
  still.state.scrollable = false;
  const unmoved = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: still.client, screenshots: join(run, 'shots'), io: io({probe: still.probe})});
  assert.match(unmoved.problem, /^no horizontally scrollable content: the content did not move when the start was written/);
  assert.equal(still.state.calls.some(c => c.method === 'scroll'), false);

  const start = patch => ({...SCROLLABLE_START, ...patch});
  assert.equal(hscrollStartProblem(SCROLLABLE_START), null);
  assert.match(hscrollStartProblem(start({horizontalEnabled: false})), /^no horizontally scrollable content: the horizontal scroll bar is disabled$/);
  assert.match(hscrollStartProblem(start({set: {horizontal: {...SCROLLABLE_START.set.horizontal, contentMoved: false}}})), /the content did not move when the start was written/);
  assert.match(hscrollStartProblem(start({set: {horizontal: {...SCROLLABLE_START.set.horizontal, contentMoved: null}}})), /its position could not be read/);
  assert.match(hscrollStartProblem(start({set: undefined})), /^no horizontally scrollable content/, 'a start never shown to move the content proves nothing');
  assert.equal(hscrollStartProblem(start({horizontalEnabled: null})), null, 'content that moved is scrollable whatever the enablement read');
  assert.match(hscrollStartProblem({error: 'the probe exited 2'}), /no horizontal scroll bar to read \(the probe exited 2\)/);

  // The vendor's lane read so: no verdict, whatever its scroll did.
  const {cua, vendor} = hscrollLanes();
  const unscrollable = {...vendor(0.5), before: start({horizontalEnabled: false, set: {horizontal: {...SCROLLABLE_START.set.horizontal, contentMoved: false}}})};
  assert.match(hscrollLane(unscrollable, 'vendor').invalid, /^no horizontally scrollable content/);
  const verdict = hscrollVerdict(cua(0.9), unscrollable);
  assert.match(verdict.verdict, /^no verdict/);
  assert.equal(verdict.vendorDefect, false, 'never the declared defect');
  const rows = residueRows('hscroll', {cua: cua(0.9), vendor: unscrollable});
  assert.match(rows[1].invalid, /^no horizontally scrollable content/);
  assert.equal(rows[1].declared, undefined);
  assert.equal(asCellResult('hscroll', liveOf('hscroll', {cua: cua(0.9), vendor: unscrollable})).verdict, 'no-verdict');
});

test('hscrollVerticalStart: the middle of the longest run of vertical values at which the midpoint showed, or null', () => {
  const scan = shown => HSCROLL_VERTICAL_SCAN.map(vertical => ({vertical, midpointShows: shown.includes(vertical)}));
  assert.equal(hscrollVerticalStart(scan([0.1, 0.2, 0.3])), 0.2);
  assert.equal(hscrollVerticalStart(scan([0, 0.1])), 0.05);
  assert.equal(hscrollVerticalStart(scan([0.1, 0.6, 0.7, 0.8])), 0.7, 'the longest run');
  assert.equal(hscrollVerticalStart(scan(HSCROLL_VERTICAL_SCAN)), 0.5);
  assert.equal(hscrollVerticalStart(scan([])), null);
  assert.equal(hscrollVerticalStart([]), null);
});

test('hscrollRead with a start: the horizontal start, and the vertical one at which the text area\'s midpoint shows, written last', async () => {
  // Hold 2a (2026-10-21): the wide page at 200% in page view, 0.5/0.5 showed the gap between pages, not the first page's midpoint.
  const engine = textEditEngine();
  engine.state.midpointShows = vertical => vertical >= 0.1 - 1e-9 && vertical <= 0.3 + 1e-9;
  const before = await hscrollRead({record: TEXTEDIT, io: io({probe: engine.probe}), start: HSCROLL_START});
  const sets = engine.state.calls.filter(c => c.method === 'probe.set').map(c => c.args);
  assert.deepEqual(sets.slice(0, -1), HSCROLL_VERTICAL_SCAN.map(v => [HSCROLL_START, v]), 'every vertical candidate read, the horizontal start each time');
  assert.equal(sets.at(-1)[0], HSCROLL_START);
  assert.ok(Math.abs(sets.at(-1)[1] - 0.2) < 1e-9, 'the last write centres the midpoint\'s run');
  assert.equal(before.midpointShows, true);
  assert.equal(before.horizontal, HSCROLL_START);
  assert.equal(before.set.horizontal.contentMoved, true, 'the start\'s own write moved the content');
  assert.deepEqual(before.midpointShownAt.map(v => Math.round(v * 10) / 10), [0.1, 0.2, 0.3], 'the scan is recorded');
  assert.equal(hscrollStartProblem(before), null);

  const nowhere = textEditEngine();
  nowhere.state.midpointShows = false;
  const hidden = await hscrollRead({record: TEXTEDIT, io: io({probe: nowhere.probe}), start: HSCROLL_START});
  assert.deepEqual(nowhere.state.calls.filter(c => c.method === 'probe.set').at(-1).args, [HSCROLL_START, HSCROLL_START], 'nowhere shown: mid-way, and refused');
  assert.deepEqual(hidden.midpointShownAt, []);
  assert.match(hscrollStartProblem(hidden), /midpoint did not show/);

  const plain = textEditEngine();
  const read = await hscrollRead({record: TEXTEDIT, io: io({probe: plain.probe})});
  assert.equal(plain.state.calls.some(c => c.method === 'probe.set'), false, 'without a start, nothing is written');
  assert.equal(Object.hasOwn(read, 'midpointShownAt'), false);
});

test('hscrollCheck: a midpoint that shows only off the mid-way vertical start is brought into view before the scroll, and the lane is judged', async () => {
  const run = scratch(), engine = textEditEngine();
  engine.state.midpointShows = vertical => vertical <= 0.2 + 1e-9;
  const out = await hscrollCheck({record: TEXTEDIT, user: FINDER, client: engine.client, screenshots: join(run, 'shots'), io: io({probe: engine.probe})});
  assert.equal(out.problem, undefined);
  assert.equal(out.before.midpointShows, true);
  assert.ok(engine.state.calls.findLastIndex(c => c.method === 'probe.set') < engine.state.calls.findIndex(c => c.method === 'scroll'));
  assert.equal(hscrollLane(out, 'cua').direction, 'right');
});

test('hscrollLane: the direction is the sign of the bar\'s move from mid-way: right, left, or none', () => {
  const lane = after => hscrollLane({before: SCROLLABLE_START, scroll: {ok: true, posted: true}, after: {horizontal: after}, userInFront: true}, 'cua');
  assert.deepEqual([0.9, 0.1, 0.5, 0.5005].map(a => lane(a).direction), ['right', 'left', 'none', 'none']);
  assert.deepEqual([0.9, 0.1, 0.5].map(a => lane(a).moved), [true, false, false]);
});

const hscrollLanes = () => {
  const lane = (after, scroll) => ({before: SCROLLABLE_START, scroll, after: {horizontal: after}, userInFront: true});
  const cua = after => lane(after, {ok: true, route: "2'", posted: true}), vendor = after => lane(after, {found: true, scrolled: true, scrollError: null});
  return {cua, vendor};
};

test('hscrollVerdict: moved as cua\'s is equivalent; moved nothing is the vendor\'s declared defect and the cell passes; moved opposite is a sign difference and the cell fails', () => {
  const {cua, vendor} = hscrollLanes();
  const cell = (c, v) => asCellResult('hscroll', liveOf('hscroll', {cua: c, vendor: v}));

  assert.equal(hscrollVerdict(cua(0.9), vendor(0.9)).verdict, 'equivalent: the vendor\'s moves as cua\'s does');
  assert.equal(cell(cua(0.9), vendor(0.9)).verdict, 'pass');

  const defect = hscrollVerdict(cua(0.9), vendor(0.5));
  assert.equal(defect.vendorDefect, true);
  assert.match(defect.verdict, /^vendor defect/);
  const rows = residueRows('hscroll', {cua: cua(0.9), vendor: vendor(0.5)});
  assert.deepEqual(rows.map(r => [r.engine, r.ok, r.outcome.direction]), [['cua', true, 'right'], ['vendor', false, 'none']]);
  assert.deepEqual(rows[1].declared, {kind: 'vendor-defect', cause: HSCROLL_DEFECT});
  assert.deepEqual(validateCellResult(cell(cua(0.9), vendor(0.5))), []);
  assert.equal(cell(cua(0.9), vendor(0.5)).verdict, 'pass', 'finding the declared defect is the cell doing its job');

  const opposite = hscrollVerdict(cua(0.9), vendor(0.1));
  assert.equal(opposite.oppositeSign, true);
  assert.equal(opposite.vendorDefect, false);
  assert.equal(opposite.verdict, 'opposite sign: the vendor\'s scroll moves left where cua\'s moves right');
  assert.equal(residueRows('hscroll', {cua: cua(0.9), vendor: vendor(0.1)})[1].declared, undefined, 'a sign difference is not the declared defect');
  assert.equal(cell(cua(0.9), vendor(0.1)).verdict, 'fail');

  assert.equal(hscrollVerdict(cua(0.5), vendor(0.9)).verdict, 'cua\'s horizontal scroll moves nothing');
  assert.equal(hscrollVerdict(cua(0.1), vendor(0.1)).verdict, 'equivalent: the vendor\'s moves as cua\'s does');
  assert.equal(residueRows('hscroll', {cua: cua(0.1), vendor: vendor(0.1)})[0].ok, false, 'cua moving left when asked right is not ok');
  assert.match(hscrollVerdict({before: {horizontal: null}}, vendor(0.9)).verdict, /^no verdict/);
});

test('hscrollVerdict: nothing is compared or declared without a scroll carried out and both readings on each lane', () => {
  const {cua, vendor} = hscrollLanes();
  const cases = {
    'the vendor found no text area': [cua(0.9), {...vendor(0.5), scroll: {found: false, scrolled: false, scrollError: null}}],
    'the vendor\'s scroll threw, caught in its cell': [cua(0.9), {...vendor(0.5), scroll: {found: true, scrolled: false, scrollError: 'AX error'}}],
    'the vendor\'s after-probe failed': [cua(0.9), {...vendor(0.5), after: {error: 'the probe exited 2'}}],
    'cua\'s scroll failed though the bar moved': [{...cua(0.9), scroll: {ok: false, errorName: 'cannotClickOffscreenElement', posted: false}}, vendor(0.5)],
  };
  for (const [why, [c, v]] of Object.entries(cases)) {
    const verdict = hscrollVerdict(c, v);
    assert.equal(verdict.vendorDefect, false, why);
    const rows = residueRows('hscroll', {cua: c, vendor: v});
    assert.ok(rows.every(r => r.declared === undefined), why);
    assert.notEqual(asCellResult('hscroll', liveOf('hscroll', {cua: c, vendor: v})).verdict, 'pass', why);
  }
  assert.match(hscrollVerdict(...cases['cua\'s scroll failed though the bar moved']).verdict, /^cua's scroll failed \(cannotClickOffscreenElement\)/);
});

// ---- Mandatory evidence ------------------------------------------------------------------------------------------------

test('a cell whose mandatory lane or item gave no valid evidence is incomplete and never passes; its invalid rows stay', () => {
  const works = {found: true, enabled: true, valid: true, clicked: true, click: {ok: true, route: 1}, effect: true};
  const menu = cuaItem => ({comparison: {items: {selectAll: {cua: cuaItem, vendor: {label: 'acts', enabled: true, effect: true}}, bold: {cua: cuaItem, vendor: {label: 'acts', enabled: true, effect: true}}}},
    cua: {items: {selectAll: works, bold: works}}, vendor: {items: {selectAll: works, bold: works}}});
  const invalidCua = menu({label: 'invalid'});
  const shaped = asCellResult('menu', liveOf('menu', invalidCua));
  assert.notEqual(shaped.verdict, 'pass');
  assert.equal(shaped.complete, false);
  assert.deepEqual(shaped.rows.filter(r => r.engine === 'cua').map(r => r.invalid), ['the item is invalid', 'the item is invalid'], 'the invalid rows are kept');
  assert.deepEqual(residueGaps('menu', shaped.rows), ['menu/textedit-behind-finder/selectAll (cua): the item is invalid', 'menu/textedit-behind-finder/bold (cua): the item is invalid']);
  assert.ok(residueGaps('menu', shaped.rows).every(gap => shaped.problems.includes(`no valid evidence: ${gap}`)));
  assert.deepEqual(validateCellResult(shaped), []);

  const vendorMissing = {comparison: {items: {selectAll: {cua: {label: 'acts'}}, bold: {cua: {label: 'acts'}}}}};
  assert.deepEqual(residueGaps('menu', residueRows('menu', vendorMissing)), ['menu/textedit-behind-finder/selectAll (vendor): not measured', 'menu/textedit-behind-finder/bold (vendor): not measured']);
  assert.notEqual(asCellResult('menu', liveOf('menu', vendorMissing)).verdict, 'pass');

  const {cua, vendor} = hscrollLanes();
  const cuaBehind = asCellResult('hscroll', liveOf('hscroll', {cua: {...cua(0.9), userInFront: false}, vendor: vendor(0.9)}));
  assert.notEqual(cuaBehind.verdict, 'pass');
  assert.equal(cuaBehind.rows[0].invalid, 'the user window left the front');

  const allInvalid = asCellResult('enablement', liveOf('enablement', {steps: {initial: true, cycles: []}}));
  assert.equal(allInvalid.verdict, 'no-verdict');
  assert.equal(allInvalid.complete, false);
  assert.deepEqual(residueGaps('route4', residueRows('route4', DRY_ANSWERS['live-device.mjs route4'])), []);
});

test('minimizedSelectVerdict: only the minimized-window refusal with nothing posted is a refusal; a timeout or an intervention says nothing; any other error is a failure', () => {
  const steps = DRY_ANSWERS['live-device.mjs minimized-select'].steps;
  const errored = (errorName, posted = false) => ({steps: {...steps, select: {ok: false, errorName, message: 'x', posted, minimizedBefore: true, minimizedAfter: true},
    probeMinimized: {...steps.probeMinimized, range: steps.expected.before}, engineMinimized: {...steps.engineMinimized, selectedText: null}}});
  const cell = check => asCellResult('minimized-select', liveOf('minimized-select', check));

  const refused = minimizedSelectVerdict(errored('windowMinimized').steps);
  assert.equal(refused.write, 'refused (windowMinimized)');
  assert.equal(cell(errored('windowMinimized')).verdict, 'pass');

  const postedThenRefused = minimizedSelectVerdict(errored('windowMinimized', true).steps);
  assert.equal(postedThenRefused.write, 'failed (windowMinimized, after posting)');
  assert.equal(cell(errored('windowMinimized', true)).verdict, 'fail');

  for (const name of ['timeoutReached', 'userIntervened']) {
    const v = minimizedSelectVerdict(errored(name).steps);
    assert.equal(v.valid, false, name);
    assert.match(v.invalid, new RegExp(`select_text ended ${name}`), name);
    const shaped = cell(errored(name));
    assert.equal(shaped.verdict, 'no-verdict', name);
    assert.equal(shaped.complete, false, name);
  }

  const invalidElement = minimizedSelectVerdict(errored('elementNoLongerValid').steps);
  assert.equal(invalidElement.valid, true);
  assert.equal(invalidElement.write, 'failed (elementNoLongerValid)');
  assert.equal(invalidElement.decision, null);
  const rows = residueRows('minimized-select', errored('elementNoLongerValid'));
  assert.equal(rows[0].ok, false);
  assert.equal(cell(errored('elementNoLongerValid')).verdict, 'fail');
});

// ---- route4-idle (#655) ---------------------------------------------------------------------------------------------

const IDLE_FIXTURE = {app: '/tmp/Route4IdleFixture.app', bundleId: 'dev.cua.route4-idle-fixture', pid: 801};
const IDLE_TEXTEDIT = {app: '/System/Applications/TextEdit.app', pid: 600};
// The engine and the machine of the route4-idle cell as doubles: a clock that moves only when slept, probes that type
// into TextEdit at their `--at`, and an engine that refuses a route-4 click while a key is within the bound (as
// ForegroundAssist does) unless `refuses` is false, and whose own posts reset the reading when `ownPostsCount`.
function idleWorld({refuses = true, ownPostsCount = false, override = true, typedReachFixture = false} = {}) {
  const w = {now: 1_000_000, lastPress: 0, textEdit: '', fixture: '', sent: [], probes: []};
  const reading = () => Math.min(w.now - w.lastPress, 2_147_483_647);
  const typeDue = () => { for (const p of w.probes) if (!p.done && p.at <= w.now) { p.done = true; w.lastPress = p.at; if (typedReachFixture) w.fixture += p.text; else w.textEdit += p.text; } };
  const meta = extra => ({inputRoute: 4, startedAt: null, endedAt: null, receivedAt: w.now, ...extra});
  const client = {
    status: async () => ({routes: override ? {[IDLE_FIXTURE.bundleId]: 4} : {}}),
    execute: async (method, args) => {
      typeDue();
      w.sent.push(method);
      w.now += 20;
      if (method === 'get_app_state') return {result: {lineage: 'L', nodes: [{role: 'AXTextArea', token: 't', value: args.app === IDLE_TEXTEDIT.app ? w.textEdit : w.fixture}]}};
      if (method === 'type_text') { w.textEdit += args.text; if (ownPostsCount) w.lastPress = w.now; return {result: {meta: {inputRoute: "2'", startedAt: w.now - 5, endedAt: w.now, receivedAt: w.now - 20}}}; }
      const before = reading();
      if (refuses && before < 1_000) {
        throw Object.assign(new Error(`Computer Use server error -10016: The user is still interacting with '${args.app}' or another app: a key or mouse button was pressed on this Mac within the last 1000 ms, so '${args.app}' was not brought to the front for its foreground click. Wait 5 seconds and retry. The requested input was refused before its first step.`),
          {errorName: 'userIntervened', meta: meta({foregroundIdle: {beforeActivationMs: before}, interruption: {phase: 'beforeAction', effects: []}})});
      }
      const result = {meta: meta({startedAt: w.now, endedAt: w.now + 1, foregroundIdle: {beforeActivationMs: before, beforePostMs: before + 10}})};
      if (ownPostsCount) w.lastPress = w.now;
      w.now += 1;
      return {result};
    },
  };
  const io = {
    client, now: () => w.now, sleep: async ms => { w.now += ms; typeDue(); },
    frontmost: () => ({pid: IDLE_TEXTEDIT.pid}),
    frontWindow: () => ({topWindow: {ownerPid: IDLE_TEXTEDIT.pid, bounds: {x: 0, y: 25, width: 600, height: 400}}}),
    probeLaunch: args => { w.now += 300; const p = {at: Number(args[args.indexOf('--at') + 1]), text: args.at(-1), done: false}; w.probes.push(p); return p; },
    probeAwait: p => { if (!p.done) { w.now = Math.max(w.now, p.at); typeDue(); } return {exitStatus: 0, postedAt: p.at, units: p.text.length}; },
    fixtureText: () => w.fixture,
  };
  return {w, io};
}

test('route4-idle: a click refused while the typing goes on, the control not refused, passes', async () => {
  const {io} = idleWorld();
  const {steps, problem} = await route4IdleCheck({record: {fixture: IDLE_FIXTURE, textEdit: IDLE_TEXTEDIT}, io});
  assert.equal(problem, undefined);
  const v = route4IdleVerdict(steps);
  assert.equal(v.valid, true, v.invalid);
  assert.deepEqual(v.failures, []);
  assert.equal(v.ok, true);
  assert.ok(v.outcome.refusalReading.beforeActivationMs < 1_000);
  assert.ok(steps.launchSlackMs > 0, 'the probes were launched inside the lead');
});

test('route4-idle: an engine that does not refuse fails, as does one whose own posts count as the person\'s', async () => {
  const unguarded = idleWorld({refuses: false, typedReachFixture: true});
  const missed = route4IdleVerdict((await route4IdleCheck({record: {fixture: IDLE_FIXTURE, textEdit: IDLE_TEXTEDIT}, io: unguarded.io})).steps);
  assert.equal(missed.ok, false);
  assert.ok(missed.failures.includes('refusedByIdleCheck'));
  assert.ok(missed.failures.includes('fixtureUntouchedByTyping'));
  const selfRefusing = idleWorld({ownPostsCount: true});
  const own = route4IdleVerdict((await route4IdleCheck({record: {fixture: IDLE_FIXTURE, textEdit: IDLE_TEXTEDIT}, io: selfRefusing.io})).steps);
  assert.equal(own.valid, true, own.invalid);
  assert.deepEqual(own.failures, ['controlClicksNotRefused']);
});

test('route4-idle: no override, or a click outside the typing, has no verdict', async () => {
  const none = await route4IdleCheck({record: {fixture: IDLE_FIXTURE, textEdit: IDLE_TEXTEDIT}, io: idleWorld({override: false}).io});
  assert.match(none.problem, /override/);
  const {io} = idleWorld();
  const {steps} = await route4IdleCheck({record: {fixture: IDLE_FIXTURE, textEdit: IDLE_TEXTEDIT}, io, timing: {leadMs: 6_000, spacingMs: 400, clickAfterMs: 5_000, quietMs: 2_000}});
  const v = route4IdleVerdict(steps);
  assert.equal(v.valid, false);
  assert.match(v.invalid, /while the typing went on/);
});

// The control proves its claim only with its times (the re-review of 5fa31054f..74d07e3f1): each click's own events
// within the bound of the engine's previous posting, and each reading longer than that window.
test('route4-idle: a control posted past the bound, or missing a time, has no verdict; a reading no longer than its window fails', async () => {
  const passing = async () => (await route4IdleCheck({record: {fixture: IDLE_FIXTURE, textEdit: IDLE_TEXTEDIT}, io: idleWorld().io})).steps;
  const late = await passing();
  // Received at once but posted 1.5 s after the click before it: the readings may postdate the window's end.
  late.controlClicks[1].meta.startedAt = late.controlClicks[0].meta.endedAt + 1_500;
  late.controlClicks[1].meta.receivedAt = late.controlClicks[0].meta.endedAt + 5;
  assert.equal(route4IdleVerdict(late).valid, false);
  for (const drop of [s => { s.typeText.meta.endedAt = null; }, s => { s.controlClicks[0].meta.endedAt = undefined; }, s => { s.controlClicks[1].meta.startedAt = null; }]) {
    const missing = await passing();
    drop(missing);
    const v = route4IdleVerdict(missing);
    assert.equal(v.valid, false, JSON.stringify(v.outcome.controlWindowsMs));
    assert.equal(v.ok, false);
  }
  const reset = await passing();
  // A reading no longer than the time since the engine's own previous post: what a reset by that post would read.
  const window = reset.controlClicks[0].meta.startedAt - reset.typeText.meta.endedAt;
  reset.controlClicks[0].meta.foregroundIdle = {beforeActivationMs: 1_000 + window, beforePostMs: window};
  const v = route4IdleVerdict(reset);
  assert.equal(v.valid, true, v.invalid);
  assert.deepEqual(v.failures, ['controlClicksNotRefused']);
});

// ---- route4-auto (#654) ---------------------------------------------------------------------------------------------

const AUTO_CHROME = {app: '/cache/Google Chrome for Testing.app', bundleId: 'com.google.chrome.for.testing'};
const AUTO_TEXTEDIT = {app: '/System/Applications/TextEdit.app', pid: 600};
const AUTO_WINDOW = {x: 0, y: 60, width: 800, height: 600};
const AUTO_AREA = {x: 0, y: 145, width: 800, height: 515};
const autoShot = (area = AUTO_AREA) => ({lineage: 'L', window: {title: ROUTE4_AUTO_PAGE_TITLE, frame: AUTO_WINDOW}, screenshot: {url: 'none', width: 1600, height: 1200, scale: 2},
  nodes: [{role: 'AXWindow', frame: AUTO_WINDOW}, {role: 'AXWebArea', title: ROUTE4_AUTO_PAGE_TITLE, frame: area}]});
const noteFor = app => `A key or mouse button was pressed on this Mac while '${app}' was in front for its click, so that input may have reached '${app}' instead of the app the user was using; tell the user before going on.`;
const inFlightFor = app => `The user is still interacting with '${app}' or another app: a key or mouse button was pressed while '${app}' was in front for its foreground click, so no pointer event was posted, and that press may have reached '${app}'. Wait 5 seconds and retry.`;

// The machine and engine of the route4-auto cell as doubles: a clock that moves when slept or asked, the page's event
// record, an engine that takes a refused background click by route 4 (`reason`, `restored`, `lands`, `doubled`) unless
// engine.json's routes give Chrome for Testing 3, and keystroke probes whose key reaches the page during an attempt's
// click as `keys` says per attempt: `after` the click's events (reported unless `reportKeys` is false), `before` them
// (refused at the posting boundary), `textEdit` (the person's app), or none.
function autoWorld({reason = 'autoForeground', restored = true, lands = true, doubled = false, keys = ['after', 'before', null, 'textEdit', 'after', null, null, null], reportKeys = true,
  optOutPosts = false, routeRead = null} = {}) {
  const w = {now: 5_000_000, routes: {}, events: [], textEdit: '', front: AUTO_TEXTEDIT.pid, probes: [], clicks: 0, relaunches: []};
  const tick = (ms = 10) => (w.now += ms);
  const page = (type, extra = {}) => w.events.push({type, isTrusted: true, at: w.now, ...extra});
  const client = {
    status: async () => ({routes: routeRead ?? w.routes}),
    close() {},
    execute: async (method, args) => {
      tick();
      if (method === 'get_app_state') {
        if (args.app === AUTO_TEXTEDIT.app) return {result: {lineage: 'T', nodes: [{role: 'AXTextArea', value: w.textEdit}]}};
        assert.equal(args.includeScreenshot, true);
        return {result: autoShot()};
      }
      assert.equal(method, 'click');
      assert.ok(Number.isInteger(args.x) && Number.isInteger(args.y) && args.element === undefined, 'a coordinate click');
      const receivedAt = w.now;
      if (w.routes[AUTO_CHROME.bundleId] === 3 && !optOutPosts) {
        throw new SkyComputerUseError({code: -10005, errorName: 'backgroundClickRefused', reason: 'The click was not sent: route 3 refused it.', meta: {inputRoute: 3, startedAt: null, endedAt: null, receivedAt}});
      }
      const probe = w.probes.find(p => !p.done && p.at <= w.now);
      const mode = probe ? keys[w.probes.indexOf(probe)] : null;
      if (probe) probe.done = true;
      const idle = {beforeActivationMs: 1_600, beforePostMs: 1_650};
      const base = {inputRoute: 4, receivedAt, ...(reason ? {foregroundReason: reason} : {}), foregroundRestored: restored};
      if (mode === 'before') {
        tick(); page('keydown', {key: ROUTE4_AUTO_LETTER}); probe.sentAt = w.now;
        throw new SkyComputerUseError({code: -10016, errorName: 'userIntervened', reason: inFlightFor(args.app),
          meta: {...base, startedAt: null, endedAt: null, foregroundIdle: {...idle, beforePostMs: 5}, interruption: {phase: 'inFlight', effects: ['foregroundActivation']}}});
      }
      tick();
      const startedAt = w.now;
      if (lands) { page('click', {button: 0}); if (doubled) page('click', {button: 0}); }
      tick();
      if (mode === 'after') { page('keydown', {key: ROUTE4_AUTO_LETTER}); probe.sentAt = w.now; }
      // In the gap, the key lands in TextEdit as the restore beats it (run 47641168176); after it, outside the gap.
      if (mode === 'inGap') { w.textEdit += ROUTE4_AUTO_LETTER; probe.sentAt = w.now; }
      tick(30);
      if (mode === 'textEdit') { w.textEdit += ROUTE4_AUTO_LETTER; probe.sentAt = w.now + 100; }
      if (!restored) w.front = 900;
      const pressed = (mode === 'after' || mode === 'inGap') && reportKeys;
      return {result: {meta: {...base, startedAt, endedAt: startedAt + 1, foregroundPressedInFront: pressed, foregroundIdle: {...idle, afterRestoreMs: pressed ? 5 : 1_700, gapMs: 42 + w.clicks++}},
        ...(pressed ? {note: noteFor(args.app)} : {})}};
    },
  };
  const io = {
    now: () => w.now, sleep: async ms => { w.now += ms; }, screenshots: '/tmp/none',
    relaunch: async routes => { w.relaunches.push(routes); w.routes = routes ?? {}; return client; },
    frontmost: () => ({pid: w.front}),
    chromeWindow: () => ({pid: 900, bounds: AUTO_WINDOW}),
    probeLaunch: args => {
      assert.equal(probeArgsProblem('engine', args), null, args.join(' '));
      tick(400);
      const probe = {pid: 70 + w.probes.length, at: Number(args[args.indexOf('--at') + 1]), done: false};
      w.probes.push(probe);
      return probe;
    },
    probeAwait: probe => (probe.sentAt ? {exitStatus: 0, sentAt: probe.sentAt, sentDoneAt: probe.sentAt + 1, units: 1}
      : {exitStatus: 4, error: 'the named window did not come in front within 5000 ms; nothing was sent'}),
    events: () => w.events,
  };
  return {w, io};
}
const autoRun = async (options, record = {chrome: AUTO_CHROME, textEdit: AUTO_TEXTEDIT}) => {
  const world = autoWorld(options);
  const {steps} = await route4AutoCheck({record, io: world.io});
  return {world, steps, v: route4AutoVerdict(steps)};
};

test('route4-auto: clicks that land by the automatic route, keys in front reported either way, and the opt-out refused, pass', async () => {
  const {world, steps, v} = await autoRun();
  assert.equal(v.result, 'PASS', JSON.stringify({failures: v.failures, unjudged: v.unjudged}));
  assert.equal(v.ok, true);
  assert.deepEqual(world.w.relaunches, [null, {[AUTO_CHROME.bundleId]: 3}]);
  assert.equal(steps.lands.clicks.length, ROUTE4_AUTO_LANDS);
  assert.equal(steps.keyInFront.attempts.length, ROUTE4_AUTO_ATTEMPTS);
  assert.deepEqual(v.outcome.gapMs.stats, {count: 3, min: 42, median: 43, max: 44});
  assert.deepEqual(v.outcome.attempts.slice(0, 4).map(a => [a.pageGotKey, a.report, a.pageClicks, a.textEditGotKey]),
    [[true, 'note', 1, false], [true, 'inFlight', 0, false], [false, null, 1, false], [false, null, 1, true]]);
  assert.equal(v.outcome.optOut.errorName, 'backgroundClickRefused');
  assert.equal(v.outcome.optOut.code, -10005);
  assert.equal(v.outcome.optOut.route, 3);
  // Every click waited out the machine's quiet after the cell's own last press.
  for (const c of [...steps.lands.clicks, ...steps.keyInFront.attempts, steps.optOut]) assert.ok(c.quietMs >= 1_200, String(c.quietMs));
  // The probe was launched ahead of its start.
  assert.ok(steps.keyInFront.attempts.every(a => a.launchSlackMs > 0));
});

test('route4-auto: a doubled click, a click that did not land, no automatic reason, or a restore that failed, fails', async () => {
  const doubled = (await autoRun({doubled: true})).v;
  assert.equal(doubled.result, 'FAIL');
  assert.ok(doubled.failures.includes('landsOnceOnPage'));
  assert.ok(doubled.failures.includes('keyAttemptClicksAsAnswered'));
  const missed = (await autoRun({lands: false})).v;
  assert.equal(missed.result, 'FAIL');
  assert.ok(missed.failures.includes('landsOnceOnPage'));
  const reasonless = (await autoRun({reason: null})).v;
  assert.deepEqual(reasonless.failures, ['landsByAutoForeground', 'plainUseLands']);
  const override = (await autoRun({reason: 'override'})).v;
  assert.deepEqual(override.failures, ['landsByAutoForeground', 'plainUseLands']);
  // The person's app left behind: a failure, though the phases after it then stopped on their preconditions.
  const stuck = await autoRun({restored: false});
  assert.equal(stuck.v.result, 'FAIL');
  assert.ok(stuck.v.failures.includes('landsByAutoForeground') && stuck.v.failures.includes('landsTextEditBack'));
  assert.match(stuck.steps.lands.problem, /TextEdit was not frontmost before click 2/);
  assert.equal(stuck.steps.lands.clicks.length, 1);
  assert.equal(stuck.steps.optOut.answer, undefined, 'nothing more was sent');
});

test('route4-auto: a key that reached the page unreported fails; no key reaching the page is no verdict, not a pass', async () => {
  const unreported = (await autoRun({reportKeys: false})).v;
  assert.equal(unreported.result, 'FAIL');
  assert.deepEqual(unreported.failures, ['keysOnPageReported', 'keyAfterPostReported'], 'a detector that always answers false fails');
  // The review's reproduction: a trusted key on the page before a successful click's events, unreported, fails, whatever
  // its timing bucket.
  const unreportedEarly = await autoRun();
  const ok = unreportedEarly.steps.keyInFront.attempts.find(a => a.events?.keys > 0 && a.answer?.ok === true);
  ok.probe.sentAt = ok.answer.meta.startedAt - 500;
  ok.events.keyTimes = [ok.answer.meta.startedAt - 400];
  ok.answer.meta.foregroundPressedInFront = false;
  delete ok.answer.note;
  assert.ok(route4AutoVerdict(unreportedEarly.steps).failures.includes('keysOnPageReported'));
  const none = (await autoRun({keys: [null, 'textEdit', null, null, null, null, null, null]})).v;
  assert.equal(none.result, 'NO VERDICT');
  assert.deepEqual(none.failures, []);
  assert.match(none.unjudged.keyAfterPostReported, /not exercised: no attempt of 32 put a key into the page after the click's posting ended/);
  assert.equal(none.checks.keyAttemptClicksAsAnswered, true);
  // A key sent in the gap that landed in the person's TextEdit exercises nothing, reported or not: still no verdict.
  for (const reportKeys of [true, false]) {
    const inGap = (await autoRun({keys: [null, 'inGap', null, null, null, null, null, null], reportKeys})).v;
    assert.equal(inGap.result, 'NO VERDICT', String(reportKeys));
    assert.equal(inGap.outcome.attempts[1].afterPost, false);
  }
  // Stops at the posting boundary alone are judged apart and do not exercise the gap's check.
  const before = (await autoRun({keys: [null, 'before', null, null, null, null, null, null]})).v;
  assert.equal(before.result, 'NO VERDICT');
  assert.equal(before.checks.keysOnPageReported, true);
  assert.deepEqual(before.outcome.keysOnPage, {all: 1, afterPost: 0, unposted: 1, unqualified: 0});
  // Ordered by the stamps, not by the request: probes stamped 500 ms before the click's events, whose keys the page then
  // got, are unqualified, and the gap's check is not exercised by them (the review's sixteen early probes).
  const early = await autoRun();
  for (const a of early.steps.keyInFront.attempts) if (a.events?.keys > 0 && a.answer?.ok === true) a.probe.sentAt = a.answer.meta.startedAt - 500;
  const earlyV = route4AutoVerdict(early.steps);
  assert.equal(earlyV.result, 'NO VERDICT');
  assert.equal(earlyV.outcome.keysOnPage.afterPost, 0);
  assert.ok(earlyV.outcome.keysOnPage.unqualified > 0);
  // And the page's own stamp before the events disqualifies a key the probe stamped after them.
  const disagree = await autoRun();
  for (const a of disagree.steps.keyInFront.attempts) if (a.events?.keys > 0 && a.answer?.ok === true) a.events.keyTimes = [a.answer.meta.startedAt - 1];
  assert.equal(route4AutoVerdict(disagree.steps).outcome.keysOnPage.afterPost, 0);
  // Against the end of the posting, strictly: a key stamped in the posting's last millisecond is unqualified.
  const same = await autoRun();
  for (const a of same.steps.keyInFront.attempts) if (a.events?.keys > 0 && a.answer?.ok === true) {
    a.probe.sentAt = a.answer.meta.endedAt;
    a.events.keyTimes = [a.answer.meta.endedAt + 5];
  }
  const sameV = route4AutoVerdict(same.steps);
  assert.equal(sameV.outcome.keysOnPage.afterPost, 0);
  assert.equal(sameV.result, 'NO VERDICT');
  // The intervention guard's stop with the notice at its end reports the key too (run 47642679498's attempts 4, 14, 16).
  const changed = {ok: false, errorName: 'userIntervened', message: "Computer Use server error -10016: The user changed '/A.app'. Re-query the latest state. The action was stopped part-way. What may have taken effect: the app brought to the front for its foreground click. Nothing was undone. A key or mouse button was pressed on this Mac while '/A.app' was in front for its click, so that",
    meta: {interruption: {phase: 'inFlight', effects: ['foregroundActivation']}, foregroundPressedInFront: true}};
  assert.equal(pressReport(changed), 'notice');
  assert.equal(pressReport({...changed, meta: {...changed.meta, foregroundPressedInFront: false}}), null, 'the flag is required');
});

test('route4-auto: plain use counts every paced click, and any declined or idle-refused one fails it', async () => {
  const {steps, v} = await autoRun();
  assert.equal(steps.plainUse.clicks.length, 12);
  assert.ok(steps.plainUse.clicks.every(c => c.paceMs >= 1_500 && c.paceMs <= 3_000));
  assert.deepEqual([v.checks.plainUseLands, v.outcome.plainUse.sent, v.outcome.plainUse.landed, v.outcome.plainUse.declined], [true, 12, 12, []]);
  steps.plainUse.clicks[4].answer = {ok: false, errorName: 'screenChangedSinceScreenshot', meta: {inputRoute: 4}};
  const declined = route4AutoVerdict(steps);
  assert.deepEqual(declined.failures, ['plainUseLands']);
  assert.deepEqual(declined.outcome.plainUse.declined, ['screenChangedSinceScreenshot']);
});

test('route4-auto: an opted-out click that went through, or landed, fails', async () => {
  const {v} = await autoRun({optOutPosts: true});
  assert.equal(v.result, 'FAIL');
  assert.deepEqual(v.failures, ['optOutRefused', 'optOutNothingOnPage']);
  const posted = await autoRun();
  posted.steps.optOut.answer.meta.startedAt = 12;
  assert.deepEqual(route4AutoVerdict(posted.steps).failures, ['optOutRefused']);
  const landed = await autoRun();
  landed.steps.optOut.events.clicks = 1;
  assert.deepEqual(route4AutoVerdict(landed.steps).failures, ['optOutNothingOnPage']);
  const reasoned = await autoRun();
  reasoned.steps.optOut.answer.meta.foregroundReason = 'autoForeground';
  assert.deepEqual(route4AutoVerdict(reasoned.steps).failures, ['optOutRefused']);
});

test('route4-auto: a route the engine did not read as planned sends nothing and has no verdict', async () => {
  // Route 4 read for Chrome for Testing at the start: lands and the key phase send nothing; the opt-out reads 4, not 3.
  const {world, steps, v} = await autoRun({routeRead: {[AUTO_CHROME.bundleId]: 4}});
  assert.match(steps.lands.problem, /read route 4 for Chrome for Testing where it should have none/);
  assert.match(steps.optOut.problem, /read route 4 for Chrome for Testing, not 3/);
  assert.equal(world.w.clicks, 0);
  assert.equal(world.w.events.length, 0);
  assert.equal(v.result, 'NO VERDICT');
  assert.deepEqual(v.failures, []);
  assert.deepEqual(Object.keys(v.unjudged).sort(), Object.keys(v.checks).sort());
});

test('route4-auto: a page the observation does not show steady sends nothing', async () => {
  const world = autoWorld();
  const execute = world.io.relaunch;
  world.io.relaunch = async routes => { const client = await execute(routes); const inner = client.execute; return {...client, execute: async (m, a) => (m === 'get_app_state' && a.app === AUTO_CHROME.app ? {result: {...autoShot(), nodes: []}} : inner(m, a))}; };
  const {steps} = await route4AutoCheck({record: {chrome: AUTO_CHROME, textEdit: AUTO_TEXTEDIT}, io: world.io, timing: {...ROUTE4_AUTO_TIMING, warmMs: 2_000}});
  assert.match(steps.lands.problem, /not found at one point/);
  assert.match(steps.keyInFront.problem, /not in the observation before attempt 1/);
  assert.match(steps.optOut.problem, /not found at one point/);
  assert.equal(world.w.clicks, 0);
  assert.equal(route4AutoVerdict(steps).result, 'NO VERDICT');
});

test('pageTarget: the web area\'s centre in the screenshot\'s pixels, or null without the page or a frame', () => {
  assert.deepEqual(pageTarget(autoShot()), {x: 800, y: Math.floor((145 + 515 / 2 - 60) * 2)});
  assert.equal(pageTarget({...autoShot(), nodes: [{role: 'AXWebArea', title: 'another page', frame: AUTO_AREA}]}), null);
  assert.equal(pageTarget({...autoShot(), screenshot: null}), null);
  assert.equal(pageTarget(autoShot({x: 900, y: 145, width: 800, height: 515})), null, 'outside the image');
  assert.equal(pageTarget(autoShot({x: 0, y: 145, width: 0, height: 515})), null);
});

test('route4AutoProbeArgs: the keystroke probe\'s table takes them', () => {
  const args = route4AutoProbeArgs({pid: 900, bounds: AUTO_WINDOW, at: 1_765_000_000_000.4, awaitFrontMs: 5_000});
  assert.equal(probeArgsProblem('engine', args), null);
  assert.deepEqual(args, ['keystroke', '--user-pid', '900', '--user-bounds', '0,60,800,600', '--at', '1765000000000', '--await-front', '5000', ROUTE4_AUTO_LETTER]);
  const later = route4AutoProbeArgs({pid: 900, bounds: AUTO_WINDOW, at: 1_765_000_000_000, awaitFrontMs: 5_000, afterFrontMs: 200});
  assert.equal(probeArgsProblem('engine', later), null);
  assert.deepEqual(later.slice(-3), ['--after-front', '200', ROUTE4_AUTO_LETTER]);
});

test('pageEventsOf, timeStats and pressReport: counts, the key downs either side of the click, the stats and the two reports', () => {
  const events = [{type: 'keydown', isTrusted: true, key: 'k', at: 5}, {type: 'click', isTrusted: true, at: 11}, {type: 'click', isTrusted: false, at: 12},
    {type: 'keydown', isTrusted: true, key: 'other', at: 13}, {type: 'keydown', isTrusted: false, key: 'k', at: 14}];
  assert.deepEqual(pageEventsOf(events, {from: 10}), {clicks: 1, untrustedClicks: 1, keys: 1, keyTimes: [13], keysBefore: 1, untrustedKeys: 1, keysAreLetter: false});
  assert.deepEqual(timeStats([30, null, 10, 20, 40]), {count: 4, min: 10, median: 25, max: 40});
  assert.equal(timeStats([]), null);
  assert.equal(pressReport({ok: true, meta: {foregroundPressedInFront: true}, note: noteFor('x')}), 'note');
  assert.equal(pressReport({ok: true, meta: {foregroundPressedInFront: true}}), null, 'the flag without the sentence');
  assert.equal(pressReport({ok: true, meta: {foregroundPressedInFront: false}, note: noteFor('x')}), null);
  const inFlight = {ok: false, errorName: 'userIntervened', message: `Computer Use server error -10016: ${inFlightFor('x')}`, meta: {interruption: {phase: 'inFlight', effects: ['foregroundActivation']}}};
  assert.equal(pressReport(inFlight), 'inFlight');
  assert.equal(pressReport({...inFlight, meta: {interruption: {phase: 'beforeAction', effects: []}}}), null);
  assert.equal(pressReport({...inFlight, meta: {interruption: {phase: 'inFlight', effects: []}}}), null);
});

test('route4-auto page: a beacon kept as its type, trust, button, the key as the letter or a class, and the time', () => {
  assert.deepEqual(pageEvent(JSON.stringify({type: 'keydown', isTrusted: true, key: ROUTE4_AUTO_LETTER, at: 3})), {type: 'keydown', isTrusted: true, at: 3, key: ROUTE4_AUTO_LETTER});
  assert.equal(pageEvent(JSON.stringify({type: 'keydown', isTrusted: true, key: 'Q', at: 3})).key, 'other');
  assert.equal(pageEvent(JSON.stringify({type: 'keydown', isTrusted: true, key: 'Enter', at: 3})).key, 'special');
  assert.deepEqual(pageEvent(JSON.stringify({type: 'click', isTrusted: false, button: 0, at: 4, extra: 'x'})), {type: 'click', isTrusted: false, at: 4, button: 0});
  for (const bad of ['', '{', JSON.stringify({type: 'input', isTrusted: true, at: 1}), JSON.stringify({type: 'click', isTrusted: 'yes', at: 1}), JSON.stringify({type: 'click', isTrusted: true})]) assert.equal(pageEvent(bad), null);
  assert.match(PAGE, new RegExp(`<title>${ROUTE4_AUTO_PAGE_TITLE}</title>`));
  assert.doesNotMatch(PAGE, /tabindex|role=|<a /);
});

test('route4-auto page server: the page at /, beacons kept in arrival order, anything else 404; the report renders every check', async () => {
  const server = await pageServer();
  try {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal(await (await fetch(server.url)).text(), PAGE);
    for (const body of [JSON.stringify({type: 'click', isTrusted: true, button: 0, at: 1}), 'junk', JSON.stringify({type: 'keydown', isTrusted: true, key: 'Shift', at: 2})]) {
      assert.equal((await fetch(new URL('event', server.url), {method: 'POST', body})).status, 204);
    }
    assert.equal((await fetch(new URL('other', server.url))).status, 404);
    assert.deepEqual(server.events.map(({receivedAt, ...e}) => e), [{type: 'click', isTrusted: true, at: 1, button: 0}, {type: 'keydown', isTrusted: true, at: 2, key: 'special'}]);
  } finally { await server.close(); }
  const {steps, v} = await autoRun({keys: [null, null, null, null, null, null, null, null]});
  const md = renderAuto({result: v.result, engine: {engineVersion: '0.4.0', build: 'b'.repeat(64)}, steps, verdict: v});
  for (const name of Object.keys(v.checks)) assert.match(md, new RegExp(`- ${name}: `));
  assert.match(md, /keyAfterPostReported: no verdict \(not exercised/);
  assert.match(md, /min 42, median 43, max 44/);
  assert.match(md, /attempt 8: probe not in front/);
  assert.match(md, /opted out \(route 3\): backgroundClickRefused \(code -10005\)/);
});
