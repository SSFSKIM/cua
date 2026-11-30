// T3b's hosted staged onboarding (scripts/hosted-sittings/onboarding.mjs) and its judge (onboarding-judge.mjs): the
// stages set by cua's engine's TCC rows (none, Accessibility, Screen Recording added, then Input Monitoring and post
// events), a relaunch at every stage, the product's answers recorded, and the record judged against M4's behaviour.
// Everything here is a double: a fake product that answers as M4's code does (Skyshot.swift's order of checks,
// client.mjs's owed relaunch, doctor-engine.mjs's row), so nothing touches a TCC database, an engine or a GUI.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CALLS, cuaCli, disposeSession, promptKeyException, runOnboarding, STAGES} from '../../scripts/hosted-sittings/onboarding.mjs';
import {openSession} from '../../scripts/accept/mcp-session.mjs';
import {EXPECTED, exceptedCallProblem, judgeOnboarding} from '../../scripts/hosted-sittings/onboarding-judge.mjs';
import {CLIENTS, SERVICES} from '../../scripts/hosted-sittings/tcc.mjs';
import {TIMEOUT_SENTENCE} from '../../src/repl-host/supervisor.mjs';
import {recordBindings} from './record-bindings.mjs';

const HOSTED = {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin', binding: () => ({record: {kind: 'github-hosted'}, why: null, present: true})};
const BUNDLE = '/Users/runner/Library/Application Support/cua/engine/cua Engine.app';
const ATTEST = {engine: 'cua', version: '0.3.0', build: 'b'.repeat(64)};
const PANES = {accessibility: 'Accessibility', screenRecording: 'Screen & System Audio Recording'};
const APPROVAL = {jsonrpc: '2.0', id: 'e1', method: 'elicitation/create', params: {message: 'Allow Computer Use to use "TextEdit"?', mode: 'form',
  requestedSchema: {type: 'object', properties: {}}, _meta: {connector_id: 'computer-use', codex_approval_kind: 'mcp_tool_call', tool_params: {app: 'com.apple.TextEdit'}}}};
const TEXTEDIT = 'com.apple.TextEdit', ALERT = 'com.apple.UserNotificationCenter';
// The Accessibility prompt of D's attempt 2: a layer-0 window of universalAccessAuthWarn holding the key (ruling 1316).
const PROMPT = 'com.apple.accessibility.universalAccessAuthWarn', PROMPT_PID = 41460;
const PROMPT_CLEAR = {x: 60, y: 200, width: 260, height: 300}, PROMPT_OVER = {x: 800, y: 200, width: 260, height: 300};
const DOC = {x: 700, y: 31, width: 627, height: 677};
const CONFIRMATION = {jsonrpc: '2.0', id: 'e2', method: 'elicitation/create', params: {message: 'Type ready once the owner granted it', mode: 'form', requestedSchema: {type: 'object', properties: {answer: {type: 'string'}}}}};

// The product as M4 built it, over a TCC table the doubles of grantRows and revokeRows edit. `fault` bends one behaviour.
function fakeProduct(fault = {}) {
  const rows = new Set(Object.keys(SERVICES));   // the setup's state: every row granted
  const log = [];
  let engine = {pid: 100, grants: null}, nextPid = 101, open = 0;
  const grantsNow = () => fault.rowsIgnored ? {accessibility: true, screenRecording: true, inputMonitoring: true, canPostHid: true}
    : {accessibility: rows.has('accessibility'), screenRecording: rows.has('screenRecording'), inputMonitoring: rows.has('inputMonitoring'), canPostHid: rows.has('postEvent')};
  engine.grants = grantsNow();
  if (fault.stoppedAtStart) engine = null;   // the setup stops the engine after its approve
  const launch = () => { engine = {pid: nextPid++, grants: grantsNow()}; };   // a row is read at launch only (H0)
  const decision = {entry: 'O0', commit: 'c'.repeat(40)};
  let jsCount = 0, activations = 0, sinceActivate = 0, capturesSince = 0, alertShown = false, pendingExtra = false, clientAfter = false, unreadDone = false;
  // The screen around each cell: TextEdit (pid 500) front and key, unless a fault puts an alert or another app there.
  const screen = {
    activate: () => { log.push(['activate']); activations++; sinceActivate = 0; capturesSince = 0; },
    sample: () => {
      sinceActivate++;
      if (fault.noActivation) return {front: 'com.apple.finder', keyOwnerPid: 300, keyOwnerBundleId: 'com.apple.finder', keyOwnerBounds: null, appPid: 500, alertPids: []};
      if (fault.alertAfterJs === jsCount && !alertShown) { alertShown = true; return {front: ALERT, keyOwnerPid: 900, keyOwnerBundleId: ALERT, keyOwnerBounds: null, appPid: 500, alertPids: [900]}; }
      // A key window held by another app with TextEdit front, from the third cell's activation on (stage none's two
      // cells sent clear, as in D's attempt 2): the prompt (its pid found by lsappinfo or not), or `keyHeldBy.bundle`'s.
      // The seventh read after an activation is the driver's check at dispatch (six activation reads find no TextEdit key):
      // `atDispatch` changes what it sees there (the prompt moved, its owner unread).
      if (fault.keyHeldBy && activations > 2) {
        const {bundle = PROMPT, bounds = PROMPT_CLEAR, pidFound = true, atDispatch = {}} = fault.keyHeldBy;
        const now = sinceActivate === 7 ? {bundle, bounds, ...atDispatch} : {bundle, bounds};
        return {front: TEXTEDIT, keyOwnerPid: PROMPT_PID, keyOwnerBundleId: now.bundle, keyOwnerBounds: now.bounds, keyOwnerNumber: 12, appPid: 500, alertPids: bundle === PROMPT && pidFound ? [PROMPT_PID] : []};
      }
      return {front: TEXTEDIT, keyOwnerPid: 500, keyOwnerBundleId: fault.bundleUnread ? null : TEXTEDIT, keyOwnerBounds: DOC, keyOwnerNumber: 7, appPid: 500, alertPids: []};
    },
    // The shared guard's reading of TextEdit's windows before a capture (scripts/hosted-sittings/textedit-guard.mjs
    // read): clear of the alert, unless a fault puts the document under it or leaves the screen unread. `lateAlert: n`: the
    // n-th reading after an activation finds a UserNotificationCenter window come up over the document.
    capture: () => {
      log.push(['capture']);
      capturesSince++;
      if (fault.captureUnread) return {bounds: null};
      // The guard's pid enumeration found no TextEdit window (its targets are listed apart from the front read).
      if (fault.guardNoTextEdit) return {bounds: {alerts: [{number: 90, layer: 8, bounds: {x: 382, y: 118, width: 260, height: 348}}], windows: []}};
      const doc = fault.textEditUnbounded ? null : fault.captureUnder ? {x: 79, y: 31, width: 627, height: 677} : {x: 700, y: 31, width: 627, height: 677};
      const late = fault.lateAlert === capturesSince ? [{number: 91, layer: 0, bounds: {x: 800, y: 100, width: 260, height: 200}}] : [];
      return {bounds: {alerts: [{number: 90, layer: 8, bounds: {x: 382, y: 118, width: 260, height: 348}}, ...late], windows: [{scene: 'textedit', number: 7, recorded: false, bounds: doc}]}};
    },
  };
  const saves = [];
  const grant = (grants, deps) => {
    assert.equal(deps.env.RUNNER_ENVIRONMENT, 'github-hosted');
    assert.deepEqual(grants.map(g => [g.client, g.bundle]), [[CLIENTS.engine, BUNDLE]]);
    log.push(['grant', grants[0].services.join('+')]);
    for (const s of grants[0].services) rows.add(s);
    if (fault.baselineMoved && grants[0].services.includes('screenRecording')) launch();
    if (grants[0].services.includes('screenRecording')) pendingExtra = true;   // another restart before the retry
    return {decision, rows: [{client: CLIENTS.engine, granted: grants[0].services}], missing: fault.grantMissing ? [`${CLIENTS.engine} accessibility`] : []};
  };
  const revoke = ({client, services}, deps) => {
    assert.equal(deps.env.RUNNER_ENVIRONMENT, 'github-hosted');
    assert.equal(client, CLIENTS.engine);
    log.push(['revoke', services.join('+')]);
    for (const s of services) rows.delete(s);
    return {decision, client, removed: services, remaining: []};
  };
  const json = (value, status = 0) => ({status, stdout: `${JSON.stringify(value, null, 2)}\n`, stderr: ''});
  const cli = args => {
    log.push(['cli', args.join(' ')]);
    const command = args.join(' ');
    if (command === 'engine stop') {
      if (fault.stopBusy || (engine && open > 0)) return json({ok: false, error: {code: 'engine_busy', message: 'busy'}}, 1);
      const was = engine;
      engine = null;
      return json({ok: true, ...(was ? {wasRunning: true, pid: was.pid} : {wasRunning: false})});
    }
    const extra = (fault.extraConnection && pendingExtra) || clientAfter ? 1 : 0;
    if (command === 'engine status') { pendingExtra = false; clientAfter = false; }
    if (command === 'engine status' && fault.firstStatusUnreadInC && jsCount === 5 && !unreadDone) { unreadDone = true; return {status: 1, stdout: '', stderr: 'no answer'}; }
    if (command === 'engine status') return json({bundlePath: BUNDLE, running: Boolean(engine), status: engine ? {pid: engine.pid, connections: open + extra, build: ATTEST.build, ...engine.grants} : null});
    if (command === 'doctor') {
      const g = engine?.grants ?? {};
      const missing = Object.entries(PANES).filter(([key]) => !g[key]).map(([, pane]) => `${pane} not granted`);
      const status = fault.doctorPass ? 'pass' : missing.length ? 'fail' : g.inputMonitoring ? 'warn' : 'warn';
      const detail = [...missing, g.inputMonitoring ? 'Input Monitoring granted' : 'Input Monitoring not granted, so the engine runs with intervention detection off', 'signed ad hoc'].join('; ');
      return json({engine: {permissions: {accessibility: g.accessibility === true, screenRecording: g.screenRecording === true, inputMonitoring: g.inputMonitoring === true}},
        checks: [{name: 'engine', status, detail}]}, status === 'fail' ? 1 : 0);
    }
    throw new Error(`the driver ran cua ${command}`);
  };
  const refusal = permission => {
    const steps = `cua Engine needs ${PANES[permission]}: at the console, open System Settings → Privacy & Security → ${PANES[permission]}, click "+", press ⌘⇧G and enter ${fault.noGuidance ? '/elsewhere/x.app' : BUNDLE}, then switch it on`;
    const next = permission === 'screenRecording' ? '; a relaunch of the engine is pending before screenshots can use it. Retry after granting it.' : ', then retry.';
    return {result: {isError: true, content: [{type: 'text', text: `Error: permissionsPending (-10014): ${steps}${next}`}],
      _meta: {'cua/nativeEngine': fault.vendor ? {engine: 'vendor', version: '1.0', build: 'r'} : ATTEST, 'cua/permission': permission, 'cua/errorName': 'permissionsPending'}}};
  };
  const connect = onServerRequest => {
    log.push(['connect']);
    open++;
    let owed = null, approved = false;
    return {
      initialize: async () => {},
      js: async code => {
        const call = code.includes('getScreenshot') ? 'screenRecording' : 'accessibility';
        log.push(['js', call]);
        jsCount++;
        if (fault.timeoutAtJs === jsCount) return {timedOut: true};
        if (fault.productTimeoutAtJs === jsCount) return {result: {isError: true, content: [{type: 'text', text: TIMEOUT_SENTENCE}]}};
        if (!approved) { assert.equal(onServerRequest(CONFIRMATION).action, 'decline'); approved = onServerRequest(APPROVAL).action === 'accept'; }
        if (!engine) launch();
        // A client arriving before the retry makes the engine refuse the relaunch's shutdown (busy): no relaunch, and the
        // client replays the refusal (client.mjs). clientInWindow stays connected past the status read; clientCameAndWent
        // has left by then, so the record shows one connection, as for a relaunch never attempted.
        const busy = (fault.clientInWindow || fault.clientCameAndWent) && jsCount === 5;
        if (fault.clientInWindow && jsCount === 5) clientAfter = true;
        if (owed === engine.pid && !fault.noRelaunch && !busy) { launch(); owed = null; }   // client.mjs relaunchForPermissions
        const g = engine.grants;
        if (fault.screenRecordingFirst && !g.screenRecording) { owed = engine.pid; return refusal('screenRecording'); }
        if (!g.accessibility && !fault.answersWithoutGrant) return refusal('accessibility');
        if (!g.screenRecording && !fault.answersWithoutGrant) { owed = engine.pid; return refusal('screenRecording'); }
        const payload = call === 'screenRecording' ? {onboarding: true, bytes: 48_213} : {onboarding: true, bound: true};
        return {result: {content: [{type: 'text', text: `${JSON.stringify(payload)}`}], _meta: {'cua/nativeEngine': fault.vendor ? {engine: 'vendor', version: '1.0', build: 'r'} : ATTEST}}};
      },
      close: () => { log.push(['close']); open--; return fault.closeHangs ? new Promise(() => {}) : Promise.resolve({code: 0}); },
    };
  };
  const prepare = async () => ({serveEnv: {CUA_NATIVE_ENGINE: 'cua', CUA_HOME: '/Users/runner/Library/Application Support/cua'}, expected: ATTEST, bundlePath: BUNDLE, selection: {host: 'cua', reason: 'cua_engine'}});
  const enginePids = () => { log.push(['pids']); return fault.replacedInWindow ? [999] : engine ? [engine.pid] : []; };
  return {log, saves, deps: {...HOSTED, prepare, grant, revoke, cli, connect, screen, enginePids, save: record => saves.push(structuredClone(record)), sleep: async () => {}, now: () => 1_700_000_000_000, log: () => {},
    ...(fault.closeHangs ? {closeMs: 20} : {})}};
}
const run = async fault => { const product = fakeProduct(fault); return {product, record: await runOnboarding(product.deps)}; };

test('the stages: none, Accessibility, Screen Recording added, then Input Monitoring and post events last; each sets its rows, then relaunches', async () => {
  assert.deepEqual(STAGES.map(s => [s.id, s.rows.join('+'), s.relaunch]), [
    ['none', '', 'engine stop'], ['accessibility', 'accessibility', 'engine stop'],
    ['screenRecording', 'accessibility+screenRecording', 'product'], ['full', 'accessibility+screenRecording+inputMonitoring+postEvent', 'engine stop']]);
  assert.deepEqual(Object.keys(EXPECTED), STAGES.map(s => s.id), 'every stage has its expected behaviour');
  const {product, record} = await run();
  // The capture cell reads the shared guard's capture rule after its activation, before it is sent.
  const calls = ['activate', 'js accessibility', 'cli engine status', 'activate', 'capture', 'js screenRecording', 'cli engine status', 'cli doctor'];
  assert.deepEqual(product.log.map(e => e.join(' ')), [
    'revoke accessibility+screenRecording+inputMonitoring+postEvent', 'cli engine stop', 'connect', ...calls,
    'close', 'grant accessibility', 'cli engine stop', 'connect', ...calls,
    'grant screenRecording', 'activate', 'cli engine status', 'pids', ...calls.slice(1),
    'close', 'grant inputMonitoring+postEvent', 'cli engine stop', 'connect', ...calls, 'close']);
  assert.equal(record.complete, true);
  assert.equal(record.problem, null);
});

test('a relaunch at every stage: cua engine stop and a fresh session, or, for Screen Recording, the product\'s own relaunch on the same connection', async () => {
  const {record} = await run();
  assert.deepEqual(record.stages.map(s => [s.id, s.relaunch.method, s.relaunched]), [
    ['none', 'engine stop', true], ['accessibility', 'engine stop', true], ['screenRecording', 'product', true], ['full', 'engine stop', true]]);
  const [none, ax, sr, full] = record.stages;
  assert.deepEqual(none.relaunch.stop, {ok: true, wasRunning: true, pid: 100, code: null, attempts: 1});
  assert.deepEqual([none.calls[0].statusAfter.pid, ax.relaunch.stop.pid, ax.calls[0].statusAfter.pid], [101, 101, 102]);
  // Accessibility only: the bind's refusal arms the owed relaunch, which the capture makes (still no grant: refused again).
  assert.deepEqual(ax.calls.map(c => c.statusAfter.pid), [102, 103]);
  assert.deepEqual(sr.relaunch.before, {pid: 103, connections: 1}, 're-read just before the retry');
  assert.equal(sr.relaunch.refusedBy, 103, 'the engine that last refused Screen Recording in the stage before');
  assert.deepEqual(sr.calls.map(c => c.statusAfter.pid), [104, 104], 'the recovery: the product relaunched once, on the first observation after the grant');
  assert.equal(full.calls[0].statusAfter.pid, 105);
});

test('what each stage records: the rows, the answers with cua/permission and the attestation, the capabilities read, doctor\'s engine row', async () => {
  const {record} = await run();
  assert.equal(record.kind, 'hosted-onboarding');
  assert.equal(record.hosted, true);
  assert.deepEqual([record.expected, record.bundlePath, record.app], [ATTEST, BUNDLE, 'com.apple.TextEdit']);
  const [none, ax, sr, full] = record.stages;
  assert.deepEqual(none.rows, {set: [], removed: {client: CLIENTS.engine, removed: Object.keys(SERVICES), remaining: []}, granted: null, problem: null});
  assert.deepEqual(ax.rows.granted, {rows: [{client: CLIENTS.engine, granted: ['accessibility']}], missing: []});
  const call = none.calls[0];
  assert.deepEqual([call.id, call.completion, call.isError, call.metadata.permission, call.guidance, call.errorName, call.nativeEngine], ['accessibility', 'error', true, 'accessibility', true, 'permissionsPending', ATTEST]);
  assert.match(call.errorText, /permissionsPending \(-10014\): cua Engine needs Accessibility/);
  assert.deepEqual(ax.calls.map(c => [c.metadata.permission, c.guidance]), [['screenRecording', true], ['screenRecording', true]]);
  assert.deepEqual(sr.calls.map(c => [c.completion, c.isError, c.bound, c.screenshotBytes, c.errorText]), [['returned', null, true, null, null], ['returned', null, null, 48_213, null]], 'a result with no isError is no error');
  assert.deepEqual(none.status, {read: true, running: true, pid: 101, connections: 1, build: ATTEST.build, accessibility: false, screenRecording: false, inputMonitoring: false, canPostHid: false});
  assert.deepEqual(full.status, {...none.status, pid: 105, accessibility: true, screenRecording: true, inputMonitoring: true, canPostHid: true});
  assert.deepEqual(none.doctor, {received: true, permissions: {accessibility: false, screenRecording: false, inputMonitoring: false}, engineRow: {present: true, status: 'fail', interventionOff: true}});
  assert.deepEqual(full.doctor.engineRow, {present: true, status: 'warn', interventionOff: false});
});

test('it never writes an operator\'s confirmation: no engine approve, every CLI with its input closed, and every elicitation but the app\'s approval declined', async () => {
  const {product, record} = await run();
  assert.ok(product.log.every(e => e[0] !== 'cli' || ['engine stop', 'engine status', 'doctor'].includes(e[1])), 'only stop, status and doctor; never approve');
  assert.deepEqual(record.elicitations, {accepted: 3, declined: 3}, 'one app approval per connection, as a client answers it; the confirmation-shaped form declined');
  let spawned;
  const cli = cuaCli({HOME: '/Users/runner', CUA_NATIVE_ENGINE: 'cua'}, {spawn: (command, args, options) => { spawned = {command, args, options}; return {status: 0, stdout: '{}'}; }});
  cli(['engine', 'status']);
  assert.equal(spawned.command, process.execPath);
  assert.deepEqual(spawned.args.slice(1), ['engine', 'status', '--json']);
  assert.equal(spawned.options.stdio[0], 'ignore', 'a product that waits for an operator reads the end of its input, never an answer');
  assert.equal(spawned.options.env.CUA_NATIVE_ENGINE, 'cua');
  assert.throws(() => cli(['engine', 'approve']), /never runs cua engine approve/);
});

test('a transport timeout is a wait, and the session is uncertain: no further cell on it; the next stage opens a fresh one', async () => {
  const {product, record} = await run({timeoutAtJs: 1});
  const [first, second] = record.stages[0].calls;
  assert.deepEqual([first.completion, first.waited, first.waitedBy], ['timeout', true, 'transport']);
  assert.deepEqual([second.sent, second.skipped], [false, 'the session was abandoned after a call with no answer']);
  assert.equal(product.log.filter(e => e[0] === 'js').length, 1 + 2 + 2 + 2, 'nothing more sent on the uncertain session');
  assert.equal(record.complete, true);
  assert.deepEqual(record.stages.map(s => s.id), STAGES.map(s => s.id));
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'NO VERDICT');
  assert.match(reason, /none: accessibility call: no answer within .* nothing answered it/);
});

test('the own host\'s deadline reply (execution timed out, kernel reset) is a wait too, not a refusal; the session stays in use', async () => {
  const {product, record} = await run({productTimeoutAtJs: 1});
  const [first, second] = record.stages[0].calls;
  assert.deepEqual([first.completion, first.waited, first.waitedBy], ['timeout', true, 'product deadline']);
  assert.equal(second.sent, true);
  assert.equal(product.log.filter(e => e[0] === 'js').length, 8);
  assert.match(judgeOnboarding(record).join(' '), /^NO VERDICT none: accessibility call: no answer within/);
});

test('a wait in the Accessibility stage leaves its session uncertain: the Screen Recording stage is not set, the full stage runs on a fresh session', async () => {
  const {product, record} = await run({timeoutAtJs: 3});
  const sr = record.stages[2];
  assert.match(sr.problem, /the session of the stage before was abandoned after a call with no answer/);
  assert.deepEqual(sr.calls, []);
  assert.ok(product.log.map(e => e.join(' ')).join(',').includes('grant screenRecording,close,grant inputMonitoring+postEvent,cli engine stop,connect'), 'its rows written, then the full stage as usual');
  assert.equal(record.complete, true);
  assert.match(judgeOnboarding(record).join(' '), /^NO VERDICT .*screenRecording: not set: the session of the stage before was abandoned/);
});

test('ruling 1141 around each cell: TextEdit activated and front and key first, else the cell is not sent; an alert front or key after it is recorded', async () => {
  const {record} = await run();
  const textEditKey = {front: TEXTEDIT, keyOwnerPid: 500, keyOwnerBundleId: TEXTEDIT, keyOwnerNumber: 7, keyOwnerBounds: DOC, appPid: 500, state: 'clear'};
  assert.deepEqual(record.stages[2].calls[1].frontKey, {activate: {app: TEXTEDIT, front: true, key: true}, before: textEditKey, after: textEditKey});
  assert.equal(record.stages[2].calls[1].keyException, undefined, 'TextEdit holding the key: no exception is recorded');
  const blocked = (await run({noActivation: true})).record;
  const call = blocked.stages[0].calls[0];
  assert.deepEqual([call.sent, call.skipped, call.frontKey.activate, call.frontKey.after], [false, 'activation', {app: TEXTEDIT, front: false, key: false}, null]);
  assert.match(judgeOnboarding(blocked).join(' '), /^NO VERDICT none: accessibility call: activation: TextEdit did not take front and key/);
});

// Ruling 1316: a key window held only by universalAccessAuthWarn's prompt does not block a cell that types nothing, with
// TextEdit frontmost and the prompt's window clear of TextEdit's under the shared alert guard's rule; the prompt left as
// it is. Anything else keeps the strict front-and-key rule.
test('ruling 1316: the Accessibility prompt holding the key, TextEdit front, its window clear of TextEdit\'s: the cells are sent, the prompt recorded untouched, and judged as T3b', async () => {
  const {product, record} = await run({keyHeldBy: {}});
  assert.deepEqual(record.stages[0].calls.map(c => [c.sent, c.keyException]), [[true, undefined], [true, undefined]], 'stage none: TextEdit held the key');
  for (const stage of record.stages.slice(1)) {
    for (const call of stage.calls) {
      assert.equal(call.sent, true, `${stage.id}/${call.id}`);
      assert.deepEqual(call.keyException, {ruling: 1316, bundleId: PROMPT, number: 12, bounds: PROMPT_CLEAR, textEditFrames: [{number: 7, bounds: DOC}], untouched: true, at: 'dispatch', allowed: true});
      assert.deepEqual(call.finalGuard, {at: 'dispatch', alerts: [{number: 90, layer: 8, bounds: {x: 382, y: 118, width: 260, height: 348}}], windows: [{scene: 'textedit', number: 7, bounds: DOC}]});
      assert.deepEqual(call.frontKey.activate, {app: TEXTEDIT, front: true, key: false});
      assert.deepEqual(call.frontKey.before, {front: TEXTEDIT, keyOwnerPid: PROMPT_PID, keyOwnerBundleId: PROMPT, keyOwnerNumber: 12, keyOwnerBounds: PROMPT_CLEAR, appPid: 500, state: 'alert'});
    }
  }
  // Only TextEdit is activated, once per cell; nothing else acts on the screen.
  assert.deepEqual([...new Set(product.log.map(e => e[0]))].filter(k => !['grant', 'revoke', 'cli', 'connect', 'js', 'close', 'pids'].includes(k)).sort(), ['activate', 'capture']);
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'PASS', reason);
  // The prompt's pid not found by lsappinfo: its bundle id still reads it as the prompt.
  const unlisted = (await run({keyHeldBy: {pidFound: false}})).record;
  assert.deepEqual([unlisted.stages[3].calls[1].sent, unlisted.stages[3].calls[1].frontKey.before.state], [true, 'alert']);
  assert.equal(judgeOnboarding(unlisted)[0], 'PASS');
});

test('ruling 1316 not met: the prompt over TextEdit\'s window, TextEdit\'s windows unread, or another app holding the key; each cell unsent as activation, NO VERDICT', async () => {
  const over = (await run({keyHeldBy: {bounds: PROMPT_OVER}})).record;
  const call = over.stages[1].calls[0];
  assert.deepEqual([call.sent, call.skipped, call.keyException.allowed, call.keyException.bounds, call.keyException.untouched], [false, 'activation', false, PROMPT_OVER, true]);
  assert.match(call.keyException.why, /^alert: alert window 12 \(800,200 260x300\) overlaps the textedit window 7/);
  assert.match(judgeOnboarding(over).join(' '), /^NO VERDICT accessibility: accessibility call: activation: TextEdit did not take front and key \(ruling 1316 not met: alert: alert window 12/);
  const unread = (await run({keyHeldBy: {}, captureUnread: true})).record;
  assert.deepEqual([unread.stages[1].calls[0].sent, unread.stages[1].calls[0].keyException.allowed], [false, false]);
  assert.match(unread.stages[1].calls[0].keyException.why, /^unread: /);
  const unbounded = (await run({keyHeldBy: {bounds: null}})).record;
  assert.match(unbounded.stages[1].calls[0].keyException.why, /^unread: alert window 12 has no readable bounds/);
  const textEditUnbounded = (await run({keyHeldBy: {}, textEditUnbounded: true})).record;
  assert.match(textEditUnbounded.stages[1].calls[0].keyException.why, /^unread: TextEdit window 7 has no readable frame/);
  assert.equal(textEditUnbounded.stages[1].calls[0].sent, false);
  const other = (await run({keyHeldBy: {bundle: 'com.apple.SecurityAgent'}})).record;
  assert.deepEqual([other.stages[1].calls[0].sent, other.stages[1].calls[0].skipped, other.stages[1].calls[0].keyException], [false, 'activation', undefined]);
  for (const r of [unread, unbounded, textEditUnbounded, other]) assert.equal(judgeOnboarding(r)[0], 'NO VERDICT');
});

test('ruling 1316 is checked again just before the excepted cell is sent: the prompt moved over TextEdit, or its owner unread, then the cell is not sent', async () => {
  for (const [atDispatch, why] of [[{bounds: PROMPT_OVER}, /^alert: alert window 12 \(800,200 260x300\) overlaps the textedit window 7/],
    [{bundle: null}, /^unread: the key window's owner was not read at dispatch/], [{bundle: 'com.apple.finder'}, /^the key window is com\.apple\.finder's at dispatch/]]) {
    const {product, record} = await run({keyHeldBy: {atDispatch}});
    for (const stage of record.stages.slice(1)) {
      for (const call of stage.calls) {
        assert.deepEqual([call.sent, call.skipped, call.keyException.at, call.keyException.allowed], [false, 'activation', 'dispatch', false], `${stage.id}/${call.id}`);
        assert.match(call.keyException.why, why);
      }
    }
    assert.equal(product.log.filter(e => e[0] === 'js').length, 2, 'only stage none\'s two cells, TextEdit holding the key');
    assert.equal(judgeOnboarding(record)[0], 'NO VERDICT');
  }
  // The product's relaunch retry waits for its socket after the first check: the check at dispatch comes after that wait.
  const {record} = await run({keyHeldBy: {atDispatch: {bounds: PROMPT_OVER}}});
  assert.equal(record.stages[2].relaunch.atDispatch, null, 'the retry not sent, no dispatch bracket');
});

// Review round 2, finding 3: every check of a cell from one final snapshot just before the send.
test('the final snapshot: an alert come up late over TextEdit stops the capture, excepted or not; the retry lists the engine\'s pids before it; the judge reads its guard', async () => {
  // Under the exception the final reading is the second after the activation (the first is the activation's check).
  const excepted = await run({keyHeldBy: {}, lateAlert: 2});
  for (const stage of excepted.record.stages.slice(1)) {
    const capture = stage.calls[1];
    assert.deepEqual([capture.sent, capture.skipped, capture.keyException.allowed], [false, 'alert', true], stage.id);
    assert.match(capture.alertGuard.detail, /alert window 91 \(800,100 260x200\) overlaps the textedit window 7/);
    assert.equal(capture.finalGuard.alerts.length, 2, 'the final guard recorded, the late alert in it');
  }
  assert.equal(excepted.product.log.filter(e => e[0] === 'js' && e[1] === 'screenRecording').length, 1, 'stage none\'s alone, TextEdit holding the key: no capture under the exception was sent');
  assert.equal(judgeOnboarding(excepted.record)[0], 'NO VERDICT');
  // Under the strict rule the final reading is the first.
  const strict = await run({lateAlert: 1});
  assert.deepEqual([strict.record.stages[3].calls[1].sent, strict.record.stages[3].calls[1].skipped], [false, 'alert']);
  // The retry (the Screen Recording stage's first cell, here under the exception): the engine's pids listed, then the
  // final reading, then the send, nothing between them.
  const {product} = await run({keyHeldBy: {}});
  const seq = product.log.map(e => e.join(' '));
  const retryJs = seq.indexOf('js accessibility', seq.indexOf('grant screenRecording'));
  const window = seq.slice(seq.lastIndexOf('pids', retryJs), retryJs + 1);
  assert.deepEqual(window, ['pids', 'capture', 'js accessibility']);
});

test('ruling 1316 holds only for a cell that types nothing, marked per call: a call not marked keeps the strict rule; the prompt is matched by bundle id, TextEdit must be front', () => {
  assert.deepEqual(CALLS.map(c => [c.id, c.types]), [['accessibility', false], ['screenRecording', false]]);
  const windows = {bounds: {alerts: [], windows: [{scene: 'textedit', number: 7, recorded: false, bounds: {x: 700, y: 31, width: 627, height: 677}}]}};
  const sample = {front: TEXTEDIT, keyOwnerPid: PROMPT_PID, keyOwnerBundleId: PROMPT, keyOwnerBounds: PROMPT_CLEAR, keyOwnerNumber: 12, appPid: 500, alertPids: [PROMPT_PID]};
  const read = () => windows;
  assert.equal(promptKeyException(sample, {types: false}, read).allowed, true);
  for (const call of [{types: true}, {}]) {
    const typing = promptKeyException(sample, call, read);
    assert.deepEqual([typing.allowed, typing.why], [false, 'the cell may type: a typing cell keeps the strict front-and-key rule'], JSON.stringify(call));
  }
  assert.equal(promptKeyException({...sample, keyOwnerBundleId: TEXTEDIT}, {types: false}, read), null, 'not the prompt: no exception');
  assert.equal(promptKeyException({...sample, keyOwnerBundleId: null}, {types: false}, read), null, 'the bundle id unread: no exception');
  assert.match(promptKeyException({...sample, front: 'com.apple.finder'}, {types: false}, read).why, /TextEdit is not frontmost/);
  assert.match(promptKeyException({...sample, keyOwnerPid: null}, {types: false}, read).why, /^unread: /);
  assert.match(promptKeyException(sample, {types: false}, () => ({bounds: {alerts: [], windows: []}})).why, /^unread: no TextEdit window was read/);
  assert.match(promptKeyException(sample, {types: false}, () => { throw new Error('no list'); }).why, /^unread: /);
  // Bounds that cannot be compared are unread, never clear: a TextEdit window without a frame, a prompt of no size, no list.
  const unframed = {bounds: {alerts: [], windows: [{scene: 'textedit', number: 7, recorded: false, bounds: null}]}};
  assert.match(promptKeyException(sample, {types: false}, () => unframed).why, /^unread: TextEdit window 7 has no readable frame/);
  assert.match(promptKeyException({...sample, keyOwnerBounds: {...PROMPT_CLEAR, width: 0}}, {types: false}, read).why, /^unread: alert window 12 has no readable bounds/);
  assert.match(promptKeyException(sample, {types: false}, () => ({bounds: {alerts: []}})).why, /^unread: /);
  assert.deepEqual(promptKeyException(sample, {types: false}, read).textEditFrames, [{number: 7, bounds: DOC}]);
  // The record keeps the frame only, never anything else the probe read.
  assert.deepEqual(promptKeyException({...sample, keyOwnerBounds: {...PROMPT_CLEAR, title: 'x'}}, {types: false}, read).bounds, PROMPT_CLEAR);
});

test('the judge holds ruling 1316 to its record: no exception, one refused, a reading with another key owner or app in front, or a typing cell is NO VERDICT', async () => {
  const {record} = await run({keyHeldBy: {}});
  const nv = (mutate, why) => {
    const copy = structuredClone(record);
    mutate(copy.stages[2].calls[0]);
    const [status, reason] = judgeOnboarding(copy);
    assert.equal(status, 'NO VERDICT', `${why.source}: ${reason}`);
    assert.match(reason, why);
  };
  nv(c => { delete c.keyException; }, /screenRecording: accessibility call: alert: com\.apple\.TextEdit front or key before the cell/);
  nv(c => { c.keyException.allowed = false; }, /activation: TextEdit did not take front and key/);
  nv(c => { c.keyException.bundleId = 'com.apple.SecurityAgent'; }, /activation: TextEdit did not take front and key/);
  nv(c => { c.keyException.untouched = false; }, /activation: TextEdit did not take front and key/);
  nv(c => { c.keyException.bounds = null; }, /activation: TextEdit did not take front and key/);
  nv(c => { c.frontKey.activate.front = false; }, /activation: TextEdit did not take front and key/);
  nv(c => { c.frontKey.after = {front: TEXTEDIT, keyOwnerPid: 900, keyOwnerBundleId: ALERT, state: 'alert'}; }, /alert: com\.apple\.TextEdit front or key after the cell/);
  nv(c => { c.frontKey.before = {...c.frontKey.before, front: ALERT}; }, /alert: com\.apple\.UserNotificationCenter front or key before the cell/);
  nv(c => { c.frontKey.before.state = 'unread'; }, /unread: front and key before the cell were not read/);
  // The review of 3a6d41f5c..acd00f8a8: what the record says is checked against what it shows, never taken from a flag.
  nv(c => { c.types = true; }, /activation: TextEdit did not take front and key \(ruling 1316: the cell may type\)/);
  nv(c => { c.keyException.types = true; }, /ruling 1316: the cell may type/);
  nv(c => { c.keyException.bounds = PROMPT_OVER; }, /ruling 1316: alert: alert window \? \(800,200 260x300\) overlaps the textedit window 7/);
  nv(c => { c.keyException.textEditFrames = []; }, /ruling 1316: no TextEdit frame was recorded/);
  nv(c => { c.keyException.textEditFrames[0].bounds = null; }, /ruling 1316: no TextEdit frame was recorded/);
  nv(c => { c.keyException.at = 'activation'; }, /ruling 1316: not checked at dispatch/);
  nv(c => { c.frontKey.after = {front: 'com.apple.finder', keyOwnerPid: 300, keyOwnerBundleId: 'com.apple.finder', state: 'clear'}; }, /not TextEdit's: com\.apple\.finder front, com\.apple\.finder key after the cell/);
  nv(c => { c.frontKey.before = {...c.frontKey.before, state: 'clear'}; }, /contradictory: a clear screen with com\.apple\.accessibility\.universalAccessAuthWarn holding the key before the cell/);
  nv(c => { c.frontKey.after = {front: TEXTEDIT, keyOwnerPid: 500, keyOwnerBundleId: null, state: 'clear'}; }, /unread: the key window's owner after the cell was not read/);
  // Review round 2, finding 3: the final guard is read again; finding 4: the exception describes the dispatch sample.
  const capture = (mutate, why) => {
    const copy = structuredClone(record);
    mutate(copy.stages[2].calls[1]);
    const [status, reason] = judgeOnboarding(copy);
    assert.equal(status, 'NO VERDICT', `${why.source}: ${reason}`);
    assert.match(reason, why);
  };
  capture(c => { delete c.finalGuard; }, /screenRecording: screenRecording call: .*no final guard was recorded/);
  // Review round 3, finding 2: after the call, the key is the recorded prompt window's, or TextEdit's.
  nv(c => { c.frontKey.after.keyOwnerNumber = 13; }, /screenRecording: accessibility call: not the exception's window: another .*universalAccessAuthWarn window holds the key after the cell/);
  nv(c => { c.frontKey.after.keyOwnerBounds = PROMPT_OVER; }, /not the exception's window: another .*universalAccessAuthWarn window holds the key after the cell/);
  capture(c => { c.finalGuard.alerts.push({number: 91, layer: 0, bounds: {x: 800, y: 100, width: 260, height: 200}}); }, /screenRecording call: alert: the final capture guard \(alert window 91/);
  capture(c => { c.finalGuard.windows[0].bounds = {x: 1, y: 1, width: 50, height: 50}; }, /ruling 1316: the final guard's TextEdit frames are not the exception's/);
  nv(c => { c.keyException.number = 13; }, /ruling 1316: the exception's window is not the key window at dispatch/);
  nv(c => { c.keyException.number = null; c.keyException.bounds = {x: 61, y: 200, width: 260, height: 300}; }, /ruling 1316: the exception's window is not the key window at dispatch/);
  nv(c => { c.frontKey.before = {...c.frontKey.before, keyOwnerPid: 500, keyOwnerBundleId: TEXTEDIT, keyOwnerNumber: 7, keyOwnerBounds: DOC, state: 'clear'}; },
    /ruling 1316: TextEdit held the key at dispatch, against the exception recorded/);
  // A cell sent under the strict rule is held to the same reading: TextEdit front and TextEdit's key, around it.
  const strict = (await run()).record;
  const tampered = structuredClone(strict);
  tampered.stages[3].calls[0].frontKey.after = {front: 'com.apple.finder', keyOwnerPid: 300, keyOwnerBundleId: 'com.apple.finder', state: 'clear'};
  assert.match(judgeOnboarding(tampered).join(' '), /^NO VERDICT full: accessibility call: not TextEdit's: com\.apple\.finder front, com\.apple\.finder key after the cell/);
});

// Review round 2, finding 5: the strict key is TextEdit's by the pid match, as the driver confirms it; a bundle id is
// optional there (the probe may not read one), never contradictory, and still required for the exception.
// Review round 3, finding 1: a capture cell needs a TextEdit target with a comparable frame in the final guard; the
// guard's targets are listed apart from the front read, so none is unread, never "no overlap".
test('a capture cell with no readable TextEdit target in its final guard is not sent, strict or excepted; the judge reads such a guard as unread', async () => {
  for (const fault of [{guardNoTextEdit: true}, {textEditUnbounded: true}, {guardNoTextEdit: true, keyHeldBy: {}}]) {
    const {product, record} = await run(fault);
    const capture = record.stages[3].calls[1];
    assert.deepEqual([capture.sent, capture.skipped], [false, fault.keyHeldBy ? 'activation' : 'unread'], JSON.stringify(fault));
    if (!fault.keyHeldBy) assert.match(capture.alertGuard.detail, /no TextEdit window|TextEdit window 7 has no readable frame/);
    assert.equal(product.log.filter(e => e[0] === 'js' && e[1] === 'screenRecording').length, 0, JSON.stringify(fault));
    assert.equal(judgeOnboarding(record)[0], 'NO VERDICT');
  }
  const {record} = await run();
  for (const [mutate, why] of [[g => { g.windows = []; }, /full: screenRecording call: capture guard: no TextEdit target was read/],
    [g => { g.windows[0].bounds = null; }, /full: screenRecording call: capture guard: TextEdit window 7 has no readable frame/],
    [g => { g.windows[0].scene = 'openPanel'; }, /capture guard: no TextEdit target was read/]]) {
    const copy = structuredClone(record);
    mutate(copy.stages[3].calls[1].finalGuard);
    assert.match(judgeOnboarding(copy).join(' '), why);
  }
});

test('the strict key by the pid match: an unread bundle id passes, a contradicting one is NO VERDICT; the exception still needs its bundle id', async () => {
  const unread = (await run({bundleUnread: true})).record;
  assert.equal(unread.stages[3].calls[0].frontKey.before.keyOwnerBundleId, null);
  assert.equal(judgeOnboarding(unread)[0], 'PASS', judgeOnboarding(unread)[1]);
  const contradicted = structuredClone(unread);
  contradicted.stages[3].calls[0].frontKey.after.keyOwnerBundleId = 'com.apple.finder';
  assert.match(judgeOnboarding(contradicted).join(' '), /^NO VERDICT full: accessibility call: contradictory: TextEdit's pid holds the key, but its window reads com\.apple\.finder's after the cell/);
  // Review round 3, finding 3: TextEdit's pid unread after the call alone; the dispatch reading proved it, and the key
  // window's pid is still it, so the bundle id, TextEdit's or unread, need not stand alone.
  const noPid = structuredClone(unread);
  noPid.stages[3].calls[0].frontKey.after.appPid = null;
  assert.equal(judgeOnboarding(noPid)[0], 'PASS', judgeOnboarding(noPid)[1]);
  const strictRecord = (await run()).record;
  const noPidNamed = structuredClone(strictRecord);
  noPidNamed.stages[3].calls[0].frontKey.after.appPid = null;
  assert.equal(judgeOnboarding(noPidNamed)[0], 'PASS', 'its bundle id positively TextEdit\'s');
  const otherPid = structuredClone(noPid);
  otherPid.stages[3].calls[0].frontKey.after.keyOwnerPid = 501;
  assert.match(judgeOnboarding(otherPid).join(' '), /full: accessibility call: unread: the key window's owner after the cell was not read/);
  const noPidContradicted = structuredClone(strictRecord);
  Object.assign(noPidContradicted.stages[3].calls[0].frontKey.after, {appPid: null, keyOwnerBundleId: 'com.apple.finder'});
  assert.match(judgeOnboarding(noPidContradicted).join(' '), /contradictory: TextEdit's pid holds the key, but its window reads com\.apple\.finder's after the cell/);
  const {record} = await run({keyHeldBy: {}});
  const excepted = structuredClone(record);
  excepted.stages[2].calls[0].frontKey.before.keyOwnerBundleId = null;
  assert.match(judgeOnboarding(excepted).join(' '), /screenRecording: accessibility call: activation: TextEdit did not take front and key \(ruling 1316: the exception's window is not the key window at dispatch\)/);
});

test('the judge validates an excepted cell against the cells the driver knows, not against the record', () => {
  assert.equal(exceptedCallProblem({id: 'accessibility'}, CALLS), null);
  assert.equal(exceptedCallProblem({id: 'accessibility'}, [{id: 'accessibility', types: true}]), 'the cell may type');
  assert.equal(exceptedCallProblem({id: 'accessibility'}, [{id: 'accessibility'}]), 'the cell may type', 'a cell not marked may type');
  assert.equal(exceptedCallProblem({id: 'nothing-known'}, CALLS), 'the cell may type');
});

test('an otherwise successful capture with the capture alert frontmost is NO VERDICT, never a pass', async () => {
  const {record} = await run({alertAfterJs: 6});
  const capture = record.stages[2].calls[1];
  assert.deepEqual([capture.screenshotBytes, capture.frontKey.after.state], [48_213, 'alert']);
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'NO VERDICT');
  assert.match(reason, /screenRecording: screenRecording call: alert: com\.apple\.UserNotificationCenter front or key/);
});

// The shared alert guard's capture rule (scripts/hosted-sittings/alert-guard.mjs captureCause): a window capture of a
// document under an alert may come back as the display's crop showing it, so the capture is not sent and the cell is
// NO VERDICT alert; an unread screen is NO VERDICT unread. The bind-only call is no capture and is sent as before.
test('the capture cell under the shared guard: TextEdit\'s window under an alert, or the screen unread, sends no capture; NO VERDICT, never a pass', async () => {
  const {product, record} = await run({captureUnder: true});
  const capture = record.stages[3].calls[1];
  assert.deepEqual([capture.id, capture.sent, capture.skipped], ['screenRecording', false, 'alert']);
  assert.match(capture.alertGuard.detail, /alert window 90 \(382,118 260x348\) overlaps the textedit window 7/);
  assert.equal(record.stages[3].calls[0].sent, true, 'the bind-only call is no capture');
  assert.equal(product.log.filter(e => e[0] === 'js' && e[1] === 'screenRecording').length, 0, 'no capture was ever sent');
  assert.deepEqual(record.alertGuardStop, {cause: 'alert', detail: capture.alertGuard.detail, at: 'none/screenRecording'});
  assert.deepEqual(record.alertGuardCounts['full/screenRecording'], {alert: 1, unread: 0});
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'NO VERDICT');
  assert.match(reason, /screenRecording call: alert: the alert guard refused the capture/);
  const unread = (await run({captureUnread: true})).record;
  assert.equal(unread.stages[3].calls[1].skipped, 'unread');
  assert.equal(judgeOnboarding(unread)[0], 'NO VERDICT');
  // The capture read fresh before each capture cell, after the activation; never before the bind-only one.
  const clear = await run();
  assert.equal(clear.product.log.filter(e => e[0] === 'capture').length, STAGES.length);
});

test('the record is saved before cleanup, and a cleanup that never ends is bounded and recorded', async () => {
  const {product, record} = await run({closeHangs: true});
  assert.equal(record.complete, true);
  assert.equal(record.cleanup.stuck, true);
  const beforeCleanup = product.saves.find(saved => saved.complete && saved.cleanup === null);
  assert.ok(beforeCleanup, 'the complete record was saved before the last cleanup began');
  assert.deepEqual(beforeCleanup.stages.map(s => s.id), STAGES.map(s => s.id));
  assert.equal(product.saves.at(-1).cleanup.stuck, true, 'and again after it');
});

test('a stage that cannot be set stops the run, recorded: the engine stays busy at its relaunch', async () => {
  const {product, record} = await run({stopBusy: true});
  assert.equal(record.complete, false);
  assert.equal(record.stages.length, 1);
  assert.deepEqual(record.stages[0].relaunch.stop, {ok: false, wasRunning: null, pid: null, code: 'engine_busy', attempts: 5});
  assert.match(record.stages[0].problem, /the engine could not be stopped for the stage's relaunch \(engine_busy\)/);
  assert.ok(!product.log.some(e => e[0] === 'connect'), 'no session on a stage that was not set');
  assert.match(judgeOnboarding(record)[1], /none: not set: the engine could not be stopped/);
  assert.equal(judgeOnboarding(record)[0], 'NO VERDICT');
});

test('off a GitHub-hosted macOS runner it refuses before any row, command or session', async () => {
  for (const where of [{env: {}, platform: 'darwin'}, {env: {RUNNER_ENVIRONMENT: 'self-hosted'}, platform: 'darwin'}, {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'linux'}]) {
    const product = fakeProduct();
    await assert.rejects(runOnboarding({...product.deps, ...where}), /refused/);
    assert.deepEqual(product.log, []);
  }
});

// #560, ruling 1342: each stage's TCC rows are writes after setup, bound to the machine and the boot the device's record
// names, not to the hosted marker alone: a record of another VM or boot, an unread identity or none writes no row, and
// the run stops at that stage, recorded, before its relaunch, its session or any cell.
test('#560: with the runner record not this machine\'s and this boot\'s no TCC row is written and the run stops, recorded', async t => {
  const {bound, unbound} = recordBindings(t);
  for (const [name, binding] of unbound) {
    const product = fakeProduct();
    const record = await runOnboarding({...product.deps, binding});
    assert.deepEqual(product.log, [], `${name}: no row removed or added, no engine stopped, no session, no activation`);
    assert.equal(record.complete, false, name);
    assert.match(record.problem, /^none: the TCC rows: refused: a hosted-only write is made only on the machine and in the boot the device's runner record names \(#560\): /, name);
    assert.deepEqual([record.stages.length, record.stages[0].rows.removed, record.stages[0].rows.granted], [1, null, null], name);
  }
  // Bound at each write: a binding lost after the first stage writes none of the second's rows.
  const product = fakeProduct();
  const answers = [bound, unbound[0][1]];
  const record = await runOnboarding({...product.deps, binding: () => (answers.length > 1 ? answers.shift() : answers[0])()});
  assert.deepEqual(product.log.filter(([kind]) => kind === 'revoke' || kind === 'grant'), [['revoke', Object.keys(SERVICES).join('+')]]);
  assert.match(record.problem, /^accessibility: the TCC rows: refused: .*\(#560\): written on another VM or in another boot$/);
  // The record of this machine and this boot: every stage's rows written.
  const whole = fakeProduct();
  assert.equal((await runOnboarding({...whole.deps, binding: bound})).complete, true);
  assert.equal(whole.log.filter(([kind]) => kind === 'revoke' || kind === 'grant').length, 4);
});

// ---- the judge ----

test('the product as M4 built it: every stage as expected, PASS', async () => {
  const {record} = await run();
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'PASS', reason);
  assert.match(reason, /none: refused Accessibility .*accessibility: refused Screen Recording .*screenRecording: recovered through the product's relaunch \(pid 103 → 104\).*full: .*intervention on/);
});

const verdictOf = async fault => judgeOnboarding((await run(fault)).record);
test('a wrong behaviour FAILs: a refusal naming the wrong grant, one without the steps, an answer without the grant, a wrong doctor row', async () => {
  for (const [fault, why] of [
    [{screenRecordingFirst: true}, /none: accessibility call: cua\/permission screenRecording, expected accessibility/],
    [{noGuidance: true}, /none: accessibility call: the refusal lacks the Accessibility grant's steps or the approved bundle's path/],
    [{answersWithoutGrant: true}, /none: accessibility call: answered where Accessibility is missing/],
    [{doctorPass: true}, /none: doctor's engine row is pass, expected fail/],
  ]) {
    const [status, reason] = await verdictOf(fault);
    assert.equal(status, 'FAIL', JSON.stringify(fault));
    assert.match(reason, why);
  }
});

test('missing proof is NO VERDICT: a vendor attestation (ruling 1149), rows the runner did not honour, a row not written, no record', async () => {
  for (const [fault, why] of [
    [{vendor: true}, /none: accessibility call: the cua side attested the vendor engine.*\(state 1\)/],
    [{vendor: true, rowsIgnored: true}, /none: accessibility call: the cua side attested the vendor engine.*; none: screenRecording call: the cua side attested the vendor engine/],
    [{rowsIgnored: true}, /none: not set: accessibility reads true with the stage's rows/],
    [{grantMissing: true}, /accessibility: not set: rows not read back: io\.github\.ssfskim\.cua\.engine accessibility/],
  ]) {
    const [status, reason] = await verdictOf(fault);
    assert.equal(status, 'NO VERDICT', `${JSON.stringify(fault)}: ${reason}`);
    assert.match(reason, why);
  }
  assert.deepEqual(judgeOnboarding(null, {path: '/o/onboarding.json', exit: 1}), ['NO VERDICT', 'no onboarding record at /o/onboarding.json (exit 1)']);
  assert.match(judgeOnboarding({kind: 'other'})[1], /not an onboarding record/);
  const {record} = await run();
  assert.match(judgeOnboarding({...record, stages: [record.stages[1], record.stages[0]]})[1], /ambiguous: its stages are accessibility, none/);
  assert.match(judgeOnboarding({...record, hosted: false})[1], /not a hosted run/);
  const other = structuredClone(record);
  other.stages[2].calls[1].nativeEngine.build = 'c'.repeat(64);
  assert.match(judgeOnboarding(other).join(' '), /NO VERDICT .*screenRecording: screenRecording call: the result attested engine cua version 0\.3\.0 build c{64} where engine cua version 0\.3\.0 build b{64} was expected/);
  const unread = structuredClone(record);
  unread.stages[3].doctor = {received: false, problem: 'exit 2'};
  assert.match(judgeOnboarding(unread).join(' '), /NO VERDICT .*full: doctor unread \(exit 2\)/);
});

test('ruling 1149\'s order: an answer on another engine anywhere is NO VERDICT before any FAIL; a FAIL outweighs other missing proof, an unattested result included', async () => {
  const fallback = (await run({noGuidance: true})).record;
  fallback.stages[3].calls[0].nativeEngine = {engine: 'vendor', version: '1', build: 'r'};
  const [status, reason] = judgeOnboarding(fallback);
  assert.equal(status, 'NO VERDICT');
  assert.match(reason, /^full: accessibility call: the cua side attested the vendor engine.*\(state 1\)/);
  const unattested = (await run({noGuidance: true})).record;
  unattested.stages[3].calls[0].nativeEngine = null;
  assert.equal(judgeOnboarding(unattested)[0], 'FAIL');
  assert.match(judgeOnboarding((await run()).record, {engine: 'vendor'}).join(' '), /^NO VERDICT the record's engine is cua, not the vendor side the step measures/);
});

test('the recovery is owed only after a Screen Recording refusal was observed: with none, its absence is NO VERDICT, not a FAIL', async () => {
  const {record} = await run({noRelaunch: true});
  for (const call of record.stages[1].calls) Object.assign(call, {completion: 'timeout', waited: true, isError: null, metadata: {...call.metadata, permission: null}});
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'NO VERDICT', reason);
  assert.match(reason, /screenRecording: not set: the recovery follows a Screen Recording refusal in the accessibility stage, and none was observed/);
});

test('stage none from the engine the setup left stopped: the stop finds none running, and the session\'s launch is the relaunch', async () => {
  const {record} = await run({stoppedAtStart: true});
  assert.deepEqual(record.stages[0].relaunch.stop, {ok: true, wasRunning: false, pid: null, code: null, attempts: 1});
  assert.equal(record.stages[0].relaunched, true);
  assert.equal(judgeOnboarding(record)[0], 'PASS');
});

test('missing evidence never passes and never throws: an empty record, malformed stages or calls, no read-back, no relaunch proof', async () => {
  const {record} = await run();
  const nv = (mutate, why) => {
    const copy = structuredClone(record);
    mutate(copy);
    let verdict;
    assert.doesNotThrow(() => { verdict = judgeOnboarding(copy); }, why.source);
    assert.equal(verdict[0], 'NO VERDICT', `${why.source}: ${verdict[1]}`);
    assert.match(verdict[1], why);
  };
  nv(r => { r.stages = []; }, /incomplete: 4 stage\(s\) not run/);
  nv(r => { r.stages.pop(); }, /incomplete: 1 stage\(s\) not run/);
  nv(r => { r.stages[1].calls = null; }, /accessibility: malformed: calls/);
  nv(r => { r.stages[1].calls.pop(); }, /accessibility: malformed: calls/);
  nv(r => { delete r.stages[0].calls[0].resultPresent; }, /none: malformed: accessibility call's resultPresent/);
  nv(r => { r.stages[0].calls[1].frontKey = undefined; }, /none: malformed: screenRecording call's frontKey/);
  nv(r => { r.stages[0].rows.removed = null; }, /none: not set: the rows' read-back is not recorded/);
  nv(r => { r.stages[3].rows.granted.rows[0].granted = ['inputMonitoring']; }, /full: not set: the rows' read-back is not recorded/);
  nv(r => { r.stages[1].relaunch.stop.ok = false; }, /accessibility: not set: the relaunch is not shown/);
  nv(r => { r.stages[3].relaunched = false; }, /full: not set: the relaunch is not shown/);
  nv(r => { r.stages[2] = null; }, /malformed/);
});

test('an unattested call is judged apart: its attested sibling\'s wrong permission still FAILs', async () => {
  const {record} = await run({screenRecordingFirst: true});
  record.stages[0].calls[1].nativeEngine = null;
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'FAIL');
  assert.match(reason, /none: accessibility call: cua\/permission screenRecording, expected accessibility/);
});

test('stage (c)\'s baseline is read just before the retry: a pid other than the one that refused, or another connection, is missing proof', async () => {
  const moved = judgeOnboarding((await run({baselineMoved: true})).record);
  assert.equal(moved[0], 'NO VERDICT', moved[1]);
  assert.match(moved[1], /screenRecording: not set: the engine before the retry \(pid 104\) is not the one that refused Screen Recording \(pid 103\)/);
  const busy = judgeOnboarding((await run({extraConnection: true})).record);
  assert.equal(busy[0], 'NO VERDICT', busy[1]);
  assert.match(busy[1], /screenRecording: not set: 2 connections at the engine before the retry/);
});

// ---- review round 2 ----

test('ruling 1141 holds on the retry too: an alert around it, or no attestation, with the pid unchanged is NO VERDICT, never "did not relaunch"', async () => {
  const alerted = judgeOnboarding((await run({noRelaunch: true, alertAfterJs: 5})).record);
  assert.equal(alerted[0], 'NO VERDICT', alerted[1]);
  assert.match(alerted[1], /screenRecording: accessibility call: alert: com\.apple\.UserNotificationCenter front or key after the cell/);
  const {record} = await run({noRelaunch: true});
  record.stages[2].calls[0].nativeEngine = null;
  const unattested = judgeOnboarding(record);
  assert.equal(unattested[0], 'NO VERDICT', unattested[1]);
  assert.doesNotMatch(unattested[1], /did not relaunch/);
});

test('ruling 1149 across the whole record: another engine\'s answer in a stage that is otherwise unreadable still outranks a FAIL elsewhere', async () => {
  const {record} = await run({noGuidance: true});
  record.stages[1].rows.granted = null;
  record.stages[1].calls[0].nativeEngine = {engine: 'vendor', version: '1', build: 'r'};
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'NO VERDICT', reason);
  assert.match(reason, /^accessibility: accessibility call: the cua side attested the vendor engine.*\(state 1\)/);
  delete record.stages[1].calls[0].resultPresent;
  assert.equal(judgeOnboarding(record)[0], 'NO VERDICT', 'a malformed stage is scanned too');
});

test('stage (c): TextEdit activated before the baseline, then only the socket\'s allowance, then the retry, bracketed by the engine\'s pids', async () => {
  const {product, record} = await run();
  const sr = record.stages[2];
  assert.deepEqual(sr.relaunch.atDispatch, {pids: [103]}, 'the baseline\'s engine and no other, just before the retry');
  const log = product.log.map(e => e.join(' '));
  const at = log.indexOf('grant screenRecording');
  assert.deepEqual(log.slice(at, at + 5), ['grant screenRecording', 'activate', 'cli engine status', 'pids', 'js accessibility']);
  const replaced = judgeOnboarding((await run({replacedInWindow: true})).record);
  assert.equal(replaced[0], 'NO VERDICT', replaced[1]);
  assert.match(replaced[1], /screenRecording: not set: the engine at the retry \(pids 999\) is not the baseline's \(pid 103\)/);
  const clientRecord = (await run({clientInWindow: true})).record;
  assert.equal(clientRecord.stages[2].calls[0].statusAfter.connections, 2, 'the connection count stays in the record as evidence');
  const client = judgeOnboarding(clientRecord);
  assert.equal(client[0], 'NO VERDICT', client[1]);
  assert.match(client[1], /screenRecording: the relaunch did not happen \(pid 103 throughout\); a relaunch the engine refused as busy and one never attempted answer alike \(the client replays the Screen Recording refusal\), so this is unproven/);
  const unread = (await run({firstStatusUnreadInC: true})).record;
  assert.equal(unread.stages[2].relaunched, null, 'the second cell\'s pid never stands in for the first\'s');
  assert.equal(judgeOnboarding(unread)[0], 'NO VERDICT');
});

// A real MCP-shaped child that answers initialize, never answers end_task, and ignores SIGTERM and its input's end.
const STUBBORN = `
process.on('SIGTERM', () => {});
process.stdin.on('end', () => {});
require('readline').createInterface({input: process.stdin}).on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') process.stdout.write(JSON.stringify({jsonrpc: '2.0', id: msg.id, result: {}}) + '\\n');
});
setInterval(() => {}, 1000);
`;
test('teardown owns its deadline through the escalation: a child that ignores SIGTERM is killed and its handles disposed within the bound', async () => {
  const session = openSession({args: ['-e', STUBBORN], env: process.env});
  await session.initialize();
  const started = Date.now();
  const closed = await disposeSession(session, {closeMs: 300, killWaitMs: 5_000});
  assert.ok(Date.now() - started < 5_000, `bounded (${Date.now() - started} ms)`);
  assert.equal(closed.stuck, true);
  assert.equal(closed.exited, true);
  assert.throws(() => process.kill(session.pid, 0), {code: 'ESRCH'}, 'the child is gone');
});

// ---- review round 3 ----

test('no relaunch with the pid unchanged is NO VERDICT, never FAIL: a busy refusal and a relaunch never attempted leave the same record', async () => {
  const never = await verdictOf({noRelaunch: true});
  assert.equal(never[0], 'NO VERDICT', never[1]);
  assert.match(never[1], /screenRecording: the relaunch did not happen \(pid 102 throughout\); a relaunch the engine refused as busy and one never attempted answer alike \(the client replays the Screen Recording refusal\), so this is unproven/);
  // The reviewer's case: a client connects after the baseline, blocks the shutdown, and leaves before the status read.
  const {record} = await run({clientCameAndWent: true});
  const retry = record.stages[2];
  assert.deepEqual([retry.relaunch.before.pid, retry.relaunch.atDispatch.pids, retry.calls[0].statusAfter.pid, retry.calls[0].statusAfter.connections], [103, [103], 103, 1]);
  assert.equal(retry.relaunched, false);
  const [status, reason] = judgeOnboarding(record);
  assert.equal(status, 'NO VERDICT', reason);
  assert.match(reason, /screenRecording: the relaunch did not happen \(pid 103 throughout\); a relaunch the engine refused as busy and one never attempted answer alike \(the client replays the Screen Recording refusal\), so this is unproven/);
  assert.doesNotMatch(reason, /FAIL|did not relaunch the engine/);
});
