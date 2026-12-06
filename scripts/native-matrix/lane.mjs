// The native matrix's device steps and its lane (scripts/native-matrix.mjs; docs/doperpowers/specs/2026-10-18-own-native-
// engine-design.md, Verification system part 4): the device CLIs over ssh in the harness checkout (the scenes, the
// goldens' Finder steps and engine stop, the live hold's begin, watch and recover, the matrix's own reads), the
// preparation of the approved home, and the serve of the requested host and engine (CUA_NATIVE_ENGINE pinned to
// --engine, as the native baseline's lanes are) with its MCP client. Reused, not copied: the native baseline's remote
// scripts and engine attestation, the goldens' checkout CLI and approval matcher, the live hold's bounded, journaled ssh.
import {execFile, execFileSync} from 'node:child_process';
import {quote, remoteCommand} from '../browser-parity/topology.mjs';
import {textOf} from '../browser-parity/mcp.mjs';
import {FIRST, parseCell} from '../native-baseline/cells.mjs';
import {attestEngine} from '../native-baseline/engine.mjs';
import {PARITY_CHECKOUT, classifyHelpers, preflightScript, serveCommand} from '../native-baseline/remote.mjs';
import {hostAttestationOf} from '../native-baseline.mjs';
import {SCENES} from '../repl-parity/scenes-mac.mjs';
import {checkoutCli, deviceOps, isSceneApproval} from './goldens.mjs';
import {DEADLINE_GRACE_MS, DEFAULT_DEADLINE_MS} from '../../src/services/engine/client.mjs';
import {sha256Hex} from './matrix-text.mjs';
import {probeArgsProblem} from './probe-args.mjs';
import {boundedExec, journaledScript, SSH_OPTIONS} from './live.mjs';

export const CELL_MS = 60_000, BIND_MS = 120_000;
// How long the lane waits for a call (#612). cua's engine requests run under the REPL's suspended timeout
// (src/services/engine/client.mjs: nodeRepl.withSuspendedTimeout), so a cell's own timeout_ms never spends them, and
// each has its own bound: the engine's deadline and the client's grace beyond it. The vendor's helper requests have
// the same 120 s default (timeoutSeconds, client.js:17, docs/doperpowers/research/2026-10-18-own-native-engine/
// A-contract.md §2.2) and no grace, so cua's bound covers both lanes. A call is waited for its cell's own time and one
// engine request together, plus a margin, so the harness never gives up while the engine is still within its bound.
// Only the harness's give-up point is this: the REPL cell's own timeout_ms and every judged timing (wallMs, inCellMs)
// are the cell's as before.
export const ENGINE_REQUEST_BOUND_MS = DEFAULT_DEADLINE_MS + DEADLINE_GRACE_MS;
export const LANE_MARGIN_MS = 15_000;
export const laneLimitMs = cellMs => cellMs + ENGINE_REQUEST_BOUND_MS + LANE_MARGIN_MS;
// How much longer the MCP client keeps a call the lane gave up on, so its late answer is still seen (a stop's capture
// records it, ./stop-capture-run.mjs).
const LATE_LISTEN_MS = 10 * 60_000;
// A lane call that did not answer by its limit. `call`: {sentAt, limitMs, answered, answeredAt, durationMs, answer,
// settled}, which a late answer completes (answer: outcomeOf's, the outcome alone, never a value).
export class LaneTimeout extends Error {
  constructor(method, call) {
    super(`MCP ${method} timed out after ${Math.round(call.limitMs / 1000)} s (the lane's limit)`);
    this.call = call;
  }
}
// What a call answered, by kind alone, its transport apart from its engine's outcome: an MCP answer (`transport: 'ok'`)
// whose result may still be an error, and may carry the engine's own error name though the envelope succeeded (a cell
// that caught timeoutReached answers ok with `cua/errorName` set), with the engine's own time for its last request
// (`cua/engineMs`, the client's round trip on the socket); or an MCP error (`transport: 'mcp <code>'`), no engine outcome.
export const outcomeOf = result => ({transport: 'ok', isError: result?.isError === true, errorName: result?._meta?.['cua/errorName'] ?? null,
  engineMs: Number.isFinite(result?._meta?.['cua/engineMs']) ? result._meta['cua/engineMs'] : null});
const transportError = code => ({transport: `mcp ${code}`, isError: null, errorName: null, engineMs: null});
// `client.request(method, params)` given `limitMs`: its answer, or LaneTimeout at the limit, the call still listened to.
export function requestWithin(client, method, params, limitMs) {
  const t0 = Date.now();
  const call = {sentAt: new Date(t0).toISOString(), limitMs, answered: false, answeredAt: null, durationMs: null, answer: null};
  const pending = client.request(method, params, limitMs + LATE_LISTEN_MS);
  const answered = answer => { Object.assign(call, {answered: true, answeredAt: new Date().toISOString(), durationMs: Date.now() - t0, answer}); };
  call.settled = pending.then(result => answered(outcomeOf(result)), error => {
    // A connection that closed or a client that gave up is no answer; an MCP error is the server's.
    if (Number.isInteger(error?.code)) answered(transportError(error.code));
  });
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new LaneTimeout(method, call)), limitMs); });
  return Promise.race([pending, limit]).finally(() => clearTimeout(timer));
}
const LIVE_DEVICE = 'scripts/native-matrix/live-device.mjs';
const MATRIX_DEVICE = 'scripts/native-matrix/matrix-device.mjs';
const KEY_ROUTE_DEVICE = 'scripts/native-matrix/key-route-device.mjs';
const lastJson = text => JSON.parse(String(text).trim().split('\n').at(-1));

// Every lane call's device-clock window: the code wrapped so the REPL prints, after the cell's own marker, the device's
// Date.now() before and after it, which the run lays beside the activation watcher's times (./oracle.mjs
// accountActivations). The cell envelope (scripts/native-baseline/cells.mjs cell) catches the cell's errors, so the
// line follows every cell that ran. -> the wrapped code.
export const AT_MARKER = 'CUA_MATRIX_AT ';
// The dry run's user window title, as its focus probe hands it out (a hash; ruling 1362).
export const DRY_TITLE_HASH = sha256Hex('the dry run\'s window');
export const timedCode = code => `{const __matrixAt0 = Date.now();\n${code}\nnodeRepl.write("\\n" + ${JSON.stringify(AT_MARKER)} + JSON.stringify([__matrixAt0, Date.now()]));}`;
// -> [from, to] from a result's text, or null when the line is missing.
export function atOf(text) {
  const line = String(text).split('\n').reverse().find(l => l.startsWith(AT_MARKER));
  if (!line) return null;
  const at = JSON.parse(line.slice(AT_MARKER.length));
  return Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) ? at : null;
}

// Both engines' processes with their ages, the approved bundle's `--probe` instances left out: the matrix's own
// watcher and focus probes run the approved bundle on either engine's lane, and are not its engine.
export const MATRIX_HELPER_SCRIPT = `/bin/ps -axo etime=,args= | /usr/bin/grep -E '/(SkyComputerUseService|cua-engine)( |$)' | /usr/bin/grep -v -e ' --probe ' || true`;
// MATRIX_HELPER_SCRIPT's lines as the native baseline's helper attestation classifies them (remote.mjs classifyHelpers):
// each executable's path cut from its arguments. -> [{path, kind, origin, ageSeconds}].
export function helpersOf(output, runtimeRoot, engineBundle) {
  const lines = String(output).split('\n').map(line => /^\s*(\S+)\s+(.*?\/(?:SkyComputerUseService|cua-engine))(?: .*)?$/.exec(line)).filter(Boolean)
    .filter(m => !/ --probe /.test(m.input)).map(m => `${m[1]} ${m[2]}`);
  return classifyHelpers(lines.join('\n'), runtimeRoot, engineBundle);
}

// The device steps, each a bounded ssh whose node launch is journaled in the run's journal once `journalTo(run)` named
// it (./live.mjs boundedExec). A stopped lane's capture (`liveAsync`, ./stop-capture-run.mjs) is the one step that does
// not block: the lane's late answer is still listened to while it runs, and its ssh is killed at the controller's
// remaining budget (`timeoutMs`), not a step bound of its own.
// -> {home, scenes, goldens, live, liveAsync, matrix, keyRoute, prepare, cleanup, preflight, serveSpec, helpers, journalTo}.
const execFileAsync = (command, args, options) => new Promise((resolve, reject) => {
  execFile(command, args, options, (error, stdout) => (error ? reject(Object.assign(error, {stdout})) : resolve(stdout)));
});
export function matrixOps(device, {exec = execFileSync, execAsync = execFileAsync} = {}) {
  const journal = {run: null};
  const bounded = boundedExec(exec, journal);
  const base = deviceOps(device, {exec: bounded});
  const {ssh, cli} = checkoutCli(device, {exec: bounded});
  return {
    home: base.home, scenes: base.scenes, goldens: base.goldens, prepare: base.prepare, cleanup: base.cleanup,
    live: args => cli(LIVE_DEVICE, args, {answersOnFailure: true}),
    liveAsync: async (args, {timeoutMs}) => {
      const {command, args: remote} = remoteCommand(device, `cd ${PARITY_CHECKOUT} && node ${LIVE_DEVICE} ${args.map(quote).join(' ')}`);
      const argv = command === 'ssh' ? [...SSH_OPTIONS, ...remote.slice(0, -1), journaledScript(String(remote.at(-1)), journal.run)] : remote;
      let stdout;
      try { stdout = await execAsync(command, argv, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL'}); } catch (error) {
        let answer = null;
        try { answer = lastJson(error.stdout ?? ''); } catch {}
        if (answer?.error) throw new Error(`live-device.mjs ${args[0]}: ${answer.error}`);
        throw error;
      }
      const out = lastJson(stdout);
      if (out?.error) throw new Error(`live-device.mjs ${args[0]}: ${out.error}`);
      return out;
    },
    matrix: args => cli(MATRIX_DEVICE, args),
    keyRoute: args => cli(KEY_ROUTE_DEVICE, args),
    preflight: ({host, engine, approvedEngine, prepared}) => lastJson(ssh(preflightScript({host, engine, approvedEngine, prepared, surface: 'computer'}))),
    serveSpec: ({pre, prepared, host, engine}) => {
      const serve = serveCommand({device, checkout: pre.checkout, home: pre.home, userHome: prepared.userHome, configHome: prepared.configHome, tmpdir: prepared.tmpdir,
        admission: prepared.admission, xSession: {}, host, engine, platform: 'darwin', surface: 'computer'});
      return serve.command === 'ssh' ? {...serve, args: [...SSH_OPTIONS, ...serve.args.slice(0, -1), journaledScript(serve.args.at(-1), journal.run)]} : serve;
    },
    helpers: () => ssh(MATRIX_HELPER_SCRIPT),
    journalTo: run => { journal.run = run; },
  };
}

// The engine's per-call meta on a result, as the probe cells and the web scenes' rows read it (src/services/engine/
// service.mjs, reset at each call and set on an input error too): the action's interval, the engine's receipt time, the
// idle time it measured, the characters a type_text entered, `intervention: "off"` when detection is not running, and
// the observation's own diagnostics (`cua/observation`: web enablement, the web area, the settle; the result's _meta
// only, never its text). Response meta merges across a cell's calls with each call resetting its keys, so a cell's meta
// is its last facade call's. The vendor reports none. With route 3, the activation's guard time and what its click did
// (`cua/activationClick`: "posted", or why it was skipped) when the service passes them on; on the paste route its
// value-free diagnostics (`cua/paste`, #187: which wait ended it, the read's time against ⌘V, the key focus at ⌘V); on
// an element click its plan, the ladder's reason and the hit-test's answer (`cua/elementClick`, #188); on a coordinate
// click its placement from the screenshot point to the posted events (`cua/coordinateClick`, #259). An observation's
// `cua/observation` names the focused element by index and role (#188), which ./plan.mjs focusVerdict reads. `cua/errorName`
// is the engine's own name for the error a failed call threw (backgroundClickRefused, typeUnconfirmed, …), which the REPL's
// boundary drops from the error a cell catches (the trusted worker returns a rejection's message alone, and the kernel
// rejects with a plain Error): the rows record it as `outcome.errorName` where it is present (./steps.mjs errorNameOf).
// A type_text's read-back record (`cua/typeReadback`, #354: confirmed or why not, the reads and their time, both
// lengths on a mismatch) and a cut-off key target walk's pid (`cua/keyTargetCutOff`, #582) ride on its error too, which
// a typeUnconfirmed row keeps (#590, ./steps.mjs readbackOf). An inputSourceChanged stop after a key down went out
// carries `cua/enteredRange` {0, total} in place of the count, and one before any carries `cua/beforeInput` (#616).
// -> {actionInterval, receivedAt, hidIdleMs, entered, enteredRange, beforeInput, intervention, observation, activationGuardMs, activationClick, paste,
// elementClick, coordinateClick, interruption, errorName, typeReadback, keyTargetCutOff, engineMs}, each null when absent (`engineMs`: the
// engine client's round trip for the cell's last engine request, cua/engineMs).
export const engineMetaOf = meta => Object.fromEntries([['actionInterval', 'cua/actionInterval'], ['receivedAt', 'cua/receivedAt'], ['hidIdleMs', 'cua/hidIdleMs'],
  ['entered', 'cua/entered'], ['enteredRange', 'cua/enteredRange'], ['beforeInput', 'cua/beforeInput'], ['intervention', 'cua/intervention'], ['observation', 'cua/observation'], ['activationGuardMs', 'cua/activationGuardMs'],
  ['activationClick', 'cua/activationClick'], ['paste', 'cua/paste'], ['elementClick', 'cua/elementClick'], ['coordinateClick', 'cua/coordinateClick'], ['interruption', 'cua/interruption'],
  ['errorName', 'cua/errorName'], ['typeReadback', 'cua/typeReadback'], ['keyTargetCutOff', 'cua/keyTargetCutOff'], ['engineMs', 'cua/engineMs']].map(([key, name]) => [key, meta?.[name] ?? null]));

// The lane: the serve of `host` and `engine` on the prepared home, an MCP client that accepts only the computer-use
// approval of one of the scenes' apps (recorded in meta.elicitations), and its first cell. Every js result's engine
// attestation is collected (meta.nativeEngine, ./native-baseline/engine.mjs attestEngine) and one naming another engine
// stops the lane at once; the first result attests the host. -> {client, js(code, timeoutMs) -> {ok, value|error,
// inCellMs, wallMs, route, engine, at}} (`at`: the device-clock window around the call, timedCode; `engine`: the last
// call's input meta, engineMetaOf).
// `onStop(error, client)`: called when the lane stops while it connects, before its client is closed (a stopped lane's
// capture, ./stop-capture-run.mjs).
export async function connectLane({ops, pre, prepared, host, engine, connect, bundleIds, meta, stderrFile, onStop = null, now = () => performance.now()}) {
  const client = connect({...ops.serveSpec({pre, prepared, host, engine}), clientName: 'cua-native-matrix',
    answer: msg => (isSceneApproval(msg, bundleIds) ? {action: 'accept', content: {}} : {action: 'decline'}),
    onElicitation: (row, msg) => meta.elicitations.push({t: row.t, app: msg.params?._meta?.tool_params?.app ?? null, action: row.action}),
    stderrFile});
  const closing = async error => {
    try { await onStop?.(error, client); } catch {}
    try { await client.close(); } catch {}
    throw error;
  };
  const serverInfo = await client.initialize().then(answer => answer?.serverInfo ?? null, closing);
  await client.request('tools/list').catch(closing);
  const js = async (code, timeoutMs = CELL_MS) => {
    const t0 = now();
    const result = await requestWithin(client, 'tools/call', {name: 'js', arguments: {code: timedCode(code), timeout_ms: timeoutMs}}, laneLimitMs(timeoutMs));
    const wallMs = now() - t0;
    attestEngine(meta.nativeEngine, result);
    const attested = result?._meta?.['cua/nativeEngine'];
    if (attested?.engine !== engine) throw new Error(`a result attested ${attested?.engine ? `the ${attested.engine} engine` : 'no engine'}, not the requested ${engine}: the lane stopped`);
    if (!meta.hostAttestation) {
      meta.hostAttestation = hostAttestationOf(serverInfo, result);
      if (meta.hostAttestation.host !== host) throw new Error(`the ${meta.hostAttestation.host} host answered a --host ${host} lane`);
    }
    const text = textOf(result);
    const parsed = parseCell(text);
    if (!parsed) throw new Error(`a cell printed no result marker${result?.isError ? ' (an error result)' : ''}`);
    const at = atOf(text);
    if (!at) throw new Error('a cell printed no device-clock window: its activations could not be accounted for; the lane stopped');
    const route = result?._meta?.['cua/inputRoute'];
    // #654: why route 4 carried the act (the oracle counts the engine's own fallback as owner-accepted).
    const foregroundReason = result?._meta?.['cua/foregroundReason'] ?? null;
    return {...parsed, wallMs, route: route === undefined ? null : route, foregroundReason, engine: engineMetaOf(result?._meta), at};
  };
  const first = await js(FIRST, BIND_MS).catch(closing);
  if (!first.ok) await closing(new Error(`the lane's first cell failed: ${first.error}`));
  return {client, js};
}

// ---- the dry run ------------------------------------------------------------------------------------------------------

// The keyboard layout a dry source reads with: 2-Set's own once engaged, ABC otherwise.
const dryLayout = id => (id === 'com.apple.inputmethod.Korean.2SetKorean' ? 'com.apple.keylayout.2SetHangul' : 'com.apple.keylayout.ABC');
// What a dry run's device answers: made up, each consistent with the step that asks, so the whole run's sequence is
// exercised (and logged) with nothing sent anywhere. `clock` is the made-up device clock of every `at`.
export function dryOps({log, engine, approvedEngine = '/Users/owner/Library/Application Support/cua/engine/cua Engine.app', commit, clock = Date.now}) {
  const build = 'd'.repeat(64);
  let pid = 500, home = '/Users/owner/cua-home';
  const step = (name, answer) => (...args) => { log(`dry: ${name} ${JSON.stringify(args.length === 1 ? args[0] : args)}`); return typeof answer === 'function' ? answer(...args) : answer; };
  const bounds = {x: 100, y: 100, width: 800, height: 600};
  // The scenes as up made them, and the last one activated in front: what the dry reads and key guard see.
  const records = {}, placed = {};
  let front = null;
  // The scheduled probe pending, and the focused field's hash the focus probe reads: empty once a scene is activated
  // (each probe cell empties its field after one), the keystroke's text after its finish (an ANSI r composes ㄱ).
  let pending = null, focusHash = sha256Hex(''), source = 'com.apple.keylayout.ABC';
  const reading = () => ({at: 0, frontmost: front ? {pid: front.pid, bundleId: front.bundleId, owned: true} : null,
    topWindow: front ? {ownerPid: front.pid, number: front.window.number, bounds, owned: true} : null});
  // The live hold's device answers (`live` and the capture's `liveAsync`).
  const liveAnswer = args => ({begin: {refusals: [], frontmost: {bundleId: 'com.example.owner'}, engineStop: {stopped: true}}, watch: args[1] === 'start' ? {watching: true, pid: 1} : {activations: []},
      recover: {ok: true, putBack: {ok: true, steps: {'engine-stop': {ok: true}}}},
      'stop-capture': {hosted: true, at: new Date(clock()).toISOString(), boundMs: 90_000, spentMs: 0, steps: [], processes: [], stacks: [],
        log: {timedOut: false, exit: 0, truncated: false, processes: {}, subsystems: {}, engineFormats: {}, unparsed: 0}, reports: [], apps: {front: null, running: {}}, unparsed: {}}})[args[0]] ?? {};
  return {
    home: step('home', '/Users/owner'),
    scenes: step('scenes', args => {
      switch (args[0]) {
        case 'place-chrome': return {appPath: '/tmp/chrome.app'};
        case 'build-electron': return {appPath: '/tmp/fixture.app'};
        case 'preflight': return {refusals: []};
        case 'up': return (records[args[1]] = {scene: args[1], pid: ++pid, bundleId: SCENES[args[1]].bundleId, app: `/Applications/${args[1]}.app`, window: {number: pid, bounds}});
        case 'activate': front = records[args[1]] ?? front; return {scene: args[1], ok: true};
        case 'down': return {down: true};
        case 'frontmost': return {bundleId: 'com.example.owner'};
        default: return {};
      }
    }),
    goldens: step('goldens', {steps: [], stopped: true}),
    live: step('live', liveAnswer),
    // The capture's ssh does not block (matrixOps): logged as a `live` step all the same.
    liveAsync: async args => step('live', liveAnswer)(args),
    matrix: step('matrix', args => {
      const at = [clock(), clock()];
      switch (args[0]) {
        case 'compile': return {front: 'front-window-dry', windows: 'system-windows-dry', axState: 'ax-state-dry', panelAx: 'panel-ax-dry'};
        case 'panel': return {answer: args[1] === 'state' ? {state: 'closed'} : {found: true, via: 'cancelButton', pressed: 0, closed: true, state: 'closed'}, at};
        case 'read': {
          const also = args.includes('--with') ? args[args.indexOf('--with') + 1].split(',') : [];
          return {reading: reading(), watcher: args.includes('--watcher'), at, ...(args.includes('--focus') ? {focus: {appOwned: true, appPid: front?.pid ?? null, named: true, valueHash: focusHash, titleHash: DRY_TITLE_HASH}} : {}),
            ...(args.includes('--electron-mode') ? {electronMode: {enabled: true, at: at[0]}} : {}),
            // The scene's app holding the scene window as its own key window.
            ...(args.includes('--key-window') ? {ownKey: (scene => ({scene, number: args.includes('--key-window-number') ? Number(args[args.indexOf('--key-window-number') + 1]) : records[scene]?.window.number ?? null,
              trusted: true, ok: true, frontmost: front === records[scene], focusedWindow: 'run', mainWindow: 'run'}))(args[args.indexOf('--key-window') + 1])} : {}),
            ...(also.includes('front-key') ? {frontKey: {front: front?.bundleId ?? null, key: front?.bundleId ?? null}} : {}),
            ...(also.includes('window-order') ? {windowOrder: [front, ...Object.values(records).filter(r => r !== front)].filter(Boolean)
              .map(r => ({owned: true, pid: r.pid, number: r.window.number, bundleId: r.bundleId, layer: 0}))} : {}),
            // No alert window, the scenes where they were put, one display.
            ...(also.includes('alert-bounds') ? {alertBounds: {alerts: [], windows: Object.entries(records).map(([scene, r]) => ({scene, number: r.window.number, recorded: true, bounds: placed[scene] ?? r.window.bounds})),
              displays: [{x: 0, y: 0, width: 1920, height: 1080}]}} : {})};
        }
        case 'place': {
          const [x, y, width, height] = args[args.indexOf('--frame') + 1].split(',').map(Number);
          placed[args[args.indexOf('--scene') + 1]] = {x, y, width, height};
          return {answer: {requested: {x, y, width, height}, readBack: {x, y, width, height}, matched: true, exitStatus: 0}, at};
        }
        case 'electron-mode': return {records: [{at: 0, enabled: false, source: 'start'}]};
        case 'electron-counters': return {answer: {seq: 0, at: 0, counts: {appDidBecomeActive: 0, appDidResignActive: 0}}, at};
        case 'probe': {
          // Strict as the device's parser (ruling 1370): a keystroke's arguments against the one table, refused alike.
          if (args[1] === 'keystroke') { const why = probeArgsProblem('device', args); if (why) throw new Error(`matrix-device.mjs probe keystroke: ${why}`); }
          if (args[1] !== 'finish') {
            const flag = name => args[args.indexOf(`--${name}`) + 1];
            const typed = args[1] !== 'keystroke' ? null : args.includes('--mode') && flag('text') === 'r' ? 'ㄱ' : flag('text');
            pending = {kind: args[1], scheduled: clock() + Number(flag('lead')), text: typed, source: args[1] === 'input-source' ? flag('source') : null};
            return {answer: {scheduled: pending.scheduled, pid: ++pid}, at};
          }
          const done = pending;
          pending = null;
          if (done?.kind === 'keystroke') focusHash = sha256Hex(done.text);
          if (done?.kind === 'input-source') source = done.source;
          // The keystroke's first key down goes a millisecond after its post time, past the probe's front-window read.
          const postedAt = done?.scheduled ?? clock();
          return {answer: {answer: done?.kind === 'input-source' ? {selected: true, selectedAt: done.scheduled, current: {id: done.source}}
            : {postedAt, sentAt: postedAt + 1, sentDoneAt: postedAt + 1, units: done?.text?.length ?? 0, chars: done?.text?.length ?? 0, mode: 'typed', presses: []}}, at};
        }
        case 'source':
          if (args[1] === 'select') source = args[args.indexOf('--source') + 1];
          return {answer: {state: {writable: true, current: source, layout: dryLayout(source), perContext: false},
            save: {kept: false, saved: {source: 'com.apple.keylayout.ABC', perContext: false}}, current: {current: source, layout: dryLayout(source)},
            select: {selected: true, current: source, layout: dryLayout(source)},
            'per-context': {perContext: args[args.indexOf('--value') + 1] === 'on'}, restore: {sourceRestored: true, perContextRestored: true}}[args[1]] ?? {}, at};
        case 'step':
          if (args[1] === 'activate') { front = records[args[2]] ?? front; focusHash = sha256Hex(''); }
          return {answer: args[1] === 'down' ? {down: true} : {scene: args[2], ok: true, ...(args.includes('--top-window') ? {toTop: {path: 'waited', ms: 0, topBefore: null}} : {})}, at,
            ...(args[1] === 'activate' ? {frontKey: {front: front?.bundleId ?? null, key: front?.bundleId ?? null}} : {})};
        case 'alerts': return args[1] === 'baseline' ? {baseline: 0} : {abort: false, export: {alerts: [], keywords: [], unknown: {count: 0, windows: []}}, at};
        case 'launched':
          if (args[1] === 'intent') return {at: clock(), pids: []};
          if (args[1] === 'record') return {recorded: true, pid: ++pid, candidates: 1};
          return args[1] === 'settle' ? {quit: 0, remaining: 0, pending: 0, waitedMs: 0} : {quit: 1, remaining: 0, gone: 0, pending: 0};
        case 'windowless': return {answer: {pid: ++pid, app: '/tmp/windowless.app'}, at};
        case 'load': return {answer: {loadavg: [1.5, 1.2, 1], uptimeS: 86_400, cpus: 10}, at};
        case 'document': return {answer: {ok: true, number: Number(args[args.indexOf('--window') + 1]), found: true, document: false, edited: true, editedFrom: 'window'}, at};
        case 'focused-text': return {answer: {ok: true, role: 'AXTextArea', characters: 0, selected: {location: 0, length: 0}, failed: [], errors: {}}, at};
        case 'field-empty': return {answer: {emptied: true, count: 1, settable: true, write: 0, readBack: 0, reads: 1}, at};
        // TextEdit's document kept around the warm-up's typing (ruling 1278 (b)): the caret at its start (its digest kept
        // on the device), then the document put back pristine (ruling 1292): a copy opened in a new window and read back
        // as it was, the edited one closed with no sheet, and the copy the scene's record from then on.
        case 'field-caret': return {answer: {placed: true, count: 1, write: 0, caret: {location: 0, length: 0}, length: 512}, at};
        case 'field-reopen': {
          const record = records.textedit, previous = record.window.number;
          record.window = {number: ++pid, bounds};
          return {answer: {restored: true, reopened: true, pressed: 0, sheet: 'none', moved: null, count: 1, length: 512, window: {number: record.window.number}, previous}, at};
        }
        // Ruling 1292's probe readings of TextEdit's window, recorded and never judged.
        case 'readings': return {answer: {read: true, count: 1, elements: 1210, capped: false, valueMs: 3.25, valueLength: 2048, undo: {item: 'cantUndo', action: null, enabled: false}}, at};
        case 'field-frame': return {answer: {ok: true, window: {width: 800, height: 600}, field: {x: 8, y: 160, width: 504, height: 131}}, at};
        default: return {};
      }
    }),
    prepare: step('prepare', approvedHome => ({home: (home = approvedHome), userHome: '/Users/owner', configHome: '/tmp/config', tmpdir: '/tmp/session', admission: 'dry', engineStop: {stopped: true},
      runtimeReuse: {approvedHome: home, runtimeRoot: `${home}/runtime`}})),
    cleanup: step('cleanup', {removed: true, engineStop: {stopped: true}}),
    preflight: step('preflight', ({prepared}) => ({checkout: '/Users/owner/Developer/GitHub/cua-parity', home: prepared.home, runtimeRoot: prepared.runtimeReuse.runtimeRoot, commit, dirty: false,
      release: '26.0-dry', serves: 0, engine: {checkoutBuild: build, installed: {bundlePath: approvedEngine, engineVersion: '0.0.0', build}, installedReal: approvedEngine, approvedEngineReal: approvedEngine}})),
    serveSpec: step('serve', {command: 'ssh', args: ['dry']}),
    helpers: step('helpers', () => (engine === 'cua' ? `00:00 ${approvedEngine}/Contents/MacOS/cua-engine --probe watch-activations\n00:00 ${approvedEngine}/Contents/MacOS/cua-engine`
      : `00:00 ${home}/runtime/SkyComputerUseService`)),
    // The key-route diagnostic's device (./key-route-device.mjs): the panel read once, the taps seeing nothing, the
    // panel gone after the Escape. R3's witness (--mode events, ./witness.mjs): its taps up on the pids named, seeing
    // nothing, the control posted by a helper of its own.
    keyRoute: step('key-route', argv => {
      const at = [clock(), clock()], events = argv.includes('events');
      const taps = argv.flatMap((a, i) => (a === '--pid' && argv[i + 1].includes(':') ? [{label: argv[i + 1].split(':')[0], pid: Number(argv[i + 1].split(':')[1]), created: true}] : []));
      const tap = argv[1] === 'start' ? {launched: true, ready: true, pid: ++pid, listenAccess: true, taps: events ? taps : [], ...(events ? {startedAt: at[0]} : {})}
        : events ? {exited: true, killed: false, why: 'stop', logRead: true, ready: true, startedAt: null, stoppedAt: at[1], taps: [], disabled: [], events: []}
          : {exited: true, killed: false, why: 'stop', events: []};
      return {at, answer: {
        read: {trusted: true, pid: records.textedit?.pid ?? null, actualPid: 'unavailable', chain: [], processes: {}, routes: [], cuaKeyboardTarget: records.textedit?.pid ?? null},
        tap, control: {posted: true, pid: ++pid, kind: 'flagsChanged', at: at[0]},
        panel: {trusted: true, up: false}, cancel: {found: false, closed: true}}[argv[0]] ?? {}};
    }),
    journalTo: () => {},
  };
}
// A dry client: every cell answers one made-up value carrying every field a matrix cell reads, attested as the
// requested engine; the vendor's helper path is made up to match dryOps' runtime root.
export function dryConnect({log, engine, host, clock = Date.now}) {
  return () => {
    const value = {ready: true, ok: true, inFront: true, scratchInFront: true, opened: true, closed: true, cancelled: true, panel: false, documentInFront: true, bound: true, actMs: 1, threw: false,
      targets: [], lines: 1, named: 1, unclassified: 0, ids: 0, outcome: {}, typed: true, clicked: true, sceneInFront: true, landed: true, observed: true, hash: sha256Hex(''), length: 0,
      target: 'scene-file-007', finderSelected: true, documentUnchanged: true};
    const meta = {'cua/nativeEngine': {engine, version: '0.0.0', build: engine === 'cua' ? 'd'.repeat(64) : '26.0-dry'}, ...(host === 'cua' ? {'cua/replHost': {host: 'cua'}} : {})};
    return {
      initialize: async () => ({serverInfo: {name: host === 'cua' ? 'cua-repl-host' : 'dry'}}),
      request: async (method, params) => {
        if (method !== 'tools/call') return {};
        log(`dry: js ${String(params.arguments.code).slice(0, 60).replace(/\s+/g, ' ')}…`);
        return {content: [{type: 'text', text: `CUA_NATIVE_BASELINE ${JSON.stringify({ok: true, value, inCellMs: 1})}\n${AT_MARKER}${JSON.stringify([clock(), clock()])}`}], _meta: meta};
      },
      call: async () => ({}),
      close: async () => {},
    };
  };
}
