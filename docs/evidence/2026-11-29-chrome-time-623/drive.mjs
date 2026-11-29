#!/usr/bin/env node
// #623's live proof: cua's browser service from a given tree (main's limits or #623's) driving a hidden tab whose
// renderer is starved, and a tab that shows, through the real host and the real extension on a run-owned Chrome for
// Testing (run.sh starts them, as #610's pre-flight run.sh does). The service runs under a fake node_repl runtime, as
// test/browser-service/support/service-on-host.mjs runs it: a real Unix socket to the host, the turn metadata, the
// turn-ended hook. Every executeCdp request the service sends is timed at the socket (sent to answered).
//   node drive.mjs --tree <cua tree> --socket <host socket> --chrome-pid <pid> --out <rows.jsonl> --label <label>
//        [--starve 1] [--period 2000] [--run 50] [--burners <cores>] [--click-trials 6] [--type-trials 3] [--showing-trials 3]
// Phases, each a turn of its own so each first action attaches its tab again, as a task's first action does:
//   1 setup: the window's own tab claimed and opened on showing.localhost; a tab created (inactive, the product's
//     default) and opened on hidden.localhost; the renderers that appeared for it noted; both tabs marked handoff.
//   then, with --starve 1, one CPU burner per core started (burner.py, always busy) and the hidden tab's renderer let
//   run 50 ms of every 2 s (starver.py);
//   2 a first cua_click on the hidden tab's button (its first press puts the tab in Chrome's one-frame-a-second state),
//   3 the measured cua_clicks, each a task of its own; 4 10-character pressSequentially into its field, each a task
//   of its own after the field was cleared in another, so each typing is its task's first use of the tab;
//   5 the same clicks and typing on the tab that shows;
//   then the starving stopped; 6 each page's own account: clicks counted, the field's value (the last typing's).
import {appendFileSync, readFileSync, writeFileSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {cpus, endianness, loadavg} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), SOCKET = need('socket'), OUT = need('out'), LABEL = need('label');
const CHROME_PID = Number(need('chrome-pid'));
const STARVE = args.starve === '1';
const PERIOD = Number(args.period ?? 2000), RUN = Number(args.run ?? 50), BURNERS = Number(args.burners ?? cpus().length);
const CLICK_TRIALS = Number(args['click-trials'] ?? 6), TYPE_TRIALS = Number(args['type-trials'] ?? 3), SHOWING_TRIALS = Number(args['showing-trials'] ?? 3);
const HERE = dirname(fileURLToPath(import.meta.url));
const LE = endianness() === 'LE';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({label: LABEL, at: new Date().toISOString(), ...row}) + '\n');

// --- the fixture: one page per tab, each on its own site so they never share a renderer
const page = cell => `<!doctype html><meta charset="utf-8"><title>cua623-${cell}</title>
<body style="margin:0;font:16px sans-serif">
<button id="go" style="position:absolute;left:40px;top:40px;width:200px;height:80px">go</button>
<input id="field" type="text" style="position:absolute;left:40px;top:160px;width:300px;height:30px">
<script>
window.__clicks = 0;
document.getElementById('go').addEventListener('click', () => { window.__clicks++; });
</script>`;
const server = await new Promise((resolve, reject) => {
  const s = createServer((req, res) => {
    const cell = new URL(req.url, 'http://x').searchParams.get('cell') ?? 'none';
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
    res.end(page(cell.replace(/[^a-z0-9-]/g, '')));
  });
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const PORT = server.address().port;
const server6 = await new Promise(resolve => {
  const s = createServer((req, res) => server.emit('request', req, res));
  s.once('error', () => resolve(null));
  s.listen(PORT, '::1', () => resolve(s));
});
const urlOf = cell => `http://${cell}.localhost:${PORT}/?cell=${cell}`;

// --- every executeCdp timed at the socket
let phase = 'setup';
const pending = new Map();
const commands = [];
function frames() {
  let buffered = Buffer.alloc(0);
  return chunk => {
    buffered = Buffer.concat([buffered, chunk]);
    const out = [];
    while (buffered.length >= 4) {
      const n = LE ? buffered.readUInt32LE(0) : buffered.readUInt32BE(0);
      if (buffered.length < 4 + n) break;
      out.push(JSON.parse(buffered.subarray(4, 4 + n).toString('utf8')));
      buffered = buffered.subarray(4 + n);
    }
    return out;
  };
}
const nativePipe = {
  async createConnection(path) {
    const socket = connect(path);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    const decode = frames();
    socket.on('data', chunk => {
      for (const message of decode(chunk)) {
        const sent = pending.get(message.id);
        if (sent == null) continue;
        pending.delete(message.id);
        commands.push({...sent, ms: Math.round((performance.now() - sent.t0) * 10) / 10, ok: !('error' in message),
          ...('error' in message ? {error: String(message.error?.message ?? '').slice(0, 160)} : {})});
        delete commands.at(-1).t0;
      }
    });
    return Object.freeze({
      write(bytes) {
        try {
          const m = JSON.parse(Buffer.from(bytes).subarray(4).toString('utf8'));
          if (m.method === 'executeCdp') pending.set(m.id, {phase, tabId: m.params.target?.tabId, method: m.params.method,
            type: m.params.commandParams?.type, timeoutMs: m.params.timeoutMs, preserve: m.params.preserveDebuggerOnTimeout === true, t0: performance.now()});
          else if (m.method === 'attach') pending.set(m.id, {phase, tabId: m.params.tabId, method: 'attach', t0: performance.now()});
        } catch {}
        socket.write(bytes);
      },
      on: (event, listener) => socket.on(event, listener),
      off: (event, listener) => socket.off(event, listener),
      end: () => socket.end(),
    });
  },
};

// --- the service under a fake node_repl runtime
const {createBrowserService} = await import(pathToFileURL(join(TREE, 'src/browser-service/index.mjs')).href);
const turnHandlers = new Set();
const meta = {current: {session_id: 'live-623', turn_id: 'turn-1'}};
const runtime = {
  env: {BROWSER_USE_BACKEND_PATHS: SOCKET, BROWSER_USE_AVAILABLE_BACKENDS: 'chrome'},
  get requestMeta() { return {'x-codex-turn-metadata': meta.current}; },
  nativePipe,
  addTurnEndedHandler(handler) { turnHandlers.add(handler); return () => turnHandlers.delete(handler); },
};
const service = createBrowserService({runtime});
const rpc = (method, params) => service.handleRpc({method, params});
let turn = 1;
const endTurn = async () => {
  await Promise.all([...turnHandlers].map(h => h.run(meta.current)));
  turn += 1;
  meta.current = {session_id: 'live-623', turn_id: `turn-${turn}`};
};

// One command, timed, its outcome recorded with the commands it sent.
async function act(name, params) {
  phase = name;
  const from = commands.length;
  const t0 = performance.now();
  let outcome;
  try { outcome = {ok: true, value: await rpc('execute', params)}; } catch (error) { outcome = {ok: false, error: String(error?.message ?? error)}; }
  const ms = Math.round(performance.now() - t0);
  await sleep(200);
  const sent = commands.slice(from);
  record({kind: 'action', name, ms, ...outcome, commands: sent.length, maxCommandMs: Math.max(0, ...sent.map(c => c.ms)), load: loadavg()});
  for (const c of sent) record({kind: 'command', action: name, ...c});
  console.log(`${LABEL} ${name}: ${outcome.ok ? 'ok' : 'FAILED'} in ${ms} ms, ${sent.length} commands, slowest ${Math.max(0, ...sent.map(c => c.ms))} ms${outcome.ok ? '' : ` :: ${outcome.error}`}`);
  return outcome;
}

const renderers = () => spawnSync('ps', ['-axo', 'pid=,pgid=,args='], {encoding: 'utf8'}).stdout.split('\n')
  .map(line => line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(m => m && Number(m[2]) === CHROME_PID && m[3].includes('--type=renderer'))
  .map(m => Number(m[1]));
const cpuTime = pid => {
  try {
    const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' ');
    return Number(fields[11]) + Number(fields[12]);
  } catch { return 0; }
};
const burners = [];
const stopStarving = () => { for (const b of burners.splice(0)) { try { b.kill('SIGTERM'); } catch {} } };
process.on('exit', stopStarving);

try {
  await rpc('setup', {environment: 'codex-app'});
  const [browser] = await rpc('execute', {type: 'list_browsers'});
  const b = browser.id;
  const open = await rpc('execute', {type: 'browser_user_open_tabs', browser_id: b});
  const own = (Array.isArray(open) ? open : open.tabs ?? []).find(t => /^about:blank/.test(t.url ?? ''));
  if (own == null) throw new Error(`no about:blank tab to claim: ${JSON.stringify(open)}`);
  const showing = (await rpc('execute', {type: 'browser_user_claim_tab', browser_id: b, tab_id: own.id})).id ?? own.id;
  await rpc('execute', {type: 'navigate_tab_url', browser_id: b, tab_id: showing, url: urlOf('showing')});
  const {id: hidden} = await rpc('execute', {type: 'create_tab', browser_id: b});
  await rpc('execute', {type: 'navigate_tab_url', browser_id: b, tab_id: hidden, url: urlOf('hidden')});
  await sleep(500);
  // The tab's renderer: the one whose CPU time grows while the tab's page spins (Chrome keeps a spare renderer, so the
  // process that appeared with the tab need not be its own).
  const busiest = async tab => {
    const before = new Map(renderers().map(pid => [pid, cpuTime(pid)]));
    await rpc('execute', {type: 'playwright_evaluate', browser_id: b, tab_id: tab, timeout_ms: 20000,
      script: 'const end = performance.now() + 600; while (performance.now() < end) {} return true;'});
    const grown = [...before].map(([pid, t]) => [pid, cpuTime(pid) - t]).sort((x, y) => y[1] - x[1]);
    return {pid: grown[0][0], ticks: grown.slice(0, 3)};
  };
  const hiddenRenderer = await busiest(hidden);
  const showingRenderer = await busiest(showing);
  if (hiddenRenderer.pid === showingRenderer.pid) throw new Error('the two tabs share a renderer');
  const starved = [hiddenRenderer.pid];
  record({kind: 'renderers', hidden: hiddenRenderer, showing: showingRenderer});
  record({kind: 'setup', showing, hidden, starved, port: PORT, burners: STARVE ? BURNERS : 0, period: PERIOD, run: RUN, cores: cpus().length});
  console.log(`${LABEL} setup: showing tab ${showing}, hidden tab ${hidden}, its renderers ${starved.join(',')}`);
  const handoff = async () => {
    for (const tab of [showing, hidden]) await rpc('execute', {type: 'mark_tab', browser_id: b, tab_id: tab, status: 'handoff'});
    await endTurn();
  };
  await handoff();

  if (STARVE) {
    for (let i = 0; i < BURNERS; i++) burners.push(spawn('python3', ['-I', join(HERE, 'burner.py'), '1000', '1000'], {stdio: 'ignore'}));
    for (const pid of starved) burners.push(spawn('python3', ['-I', join(HERE, 'starver.py'), String(pid), String(PERIOD), String(RUN)], {stdio: 'ignore'}));
    writeFileSync(`${OUT}.burners`, burners.map(p => p.pid).join(' '));
    await sleep(2000);
    record({kind: 'starve', starved, burners: BURNERS, period: PERIOD, run: RUN, running: burners.filter(p => p.exitCode == null).length});
    console.log(`${LABEL} starving: renderer ${starved.join(',')} runs ${RUN} ms of every ${PERIOD} ms; ${BURNERS} burners`);
  }

  const button = {x: 140, y: 80};
  // The first press puts a tab no window shows into Chrome's one-frame-a-second state (#610, Linux): from then on a
  // mouse move waits in the renderer for the next frame. The measured clicks are the next tasks'.
  await act('hidden first click', {type: 'cua_click', browser_id: b, tab_id: hidden, ...button});
  await handoff();
  // Each trial is a task of its own: its first action attaches the tab again, as an agent's next task does.
  const outcomes = {};
  const trial = async (name, tab, params) => {
    const outcome = await act(name, {browser_id: b, tab_id: tab, ...params});
    (outcomes[name.replace(/ \d+$/, '')] ??= []).push(outcome.ok);
    await handoff();
  };
  for (let i = 1; i <= CLICK_TRIALS; i++) await trial(`hidden click ${i}`, hidden, {type: 'cua_click', ...button});
  for (let i = 1; i <= TYPE_TRIALS; i++) {
    // The field cleared in a task of its own, so that each typing is its task's first use of the tab (#623 review P3).
    await rpc('execute', {type: 'playwright_locator_fill', browser_id: b, tab_id: hidden, selector: '#field', value: '', timeout_ms: 20000}).catch(() => {});
    await handoff();
    await trial(`hidden pressSequentially 10 ${i}`, hidden, {type: 'playwright_locator_press_sequentially', selector: '#field', value: 'abcdefghij'});
  }
  for (let i = 1; i <= SHOWING_TRIALS; i++) {
    await trial(`showing click ${i}`, showing, {type: 'cua_click', ...button});
    await rpc('execute', {type: 'playwright_locator_fill', browser_id: b, tab_id: showing, selector: '#field', value: ''}).catch(() => {});
    await handoff();
    await trial(`showing pressSequentially 10 ${i}`, showing, {type: 'playwright_locator_press_sequentially', selector: '#field', value: 'abcdefghij'});
  }
  record({kind: 'outcomes', outcomes});
  console.log(`${LABEL} outcomes: ${Object.entries(outcomes).map(([k, v]) => `${k} ${v.filter(Boolean).length}/${v.length}`).join('; ')}`);

  stopStarving();
  await sleep(3000);
  phase = 'read back';
  const read = async tab => {
    try {
      return (await rpc('execute', {type: 'playwright_evaluate', browser_id: b, tab_id: tab, timeout_ms: 20000,
        script: 'return {clicks: window.__clicks, value: document.getElementById("field").value};'})).value;
    } catch (error) { return {error: String(error?.message ?? error)}; }
  };
  const pages = {hidden: await read(hidden), showing: await read(showing)};
  record({kind: 'pages', ...pages});
  console.log(`${LABEL} pages: ${JSON.stringify(pages)}`);
  await endTurn();
} catch (error) {
  record({kind: 'error', error: String(error?.stack ?? error)});
  console.error(error);
  process.exitCode = 1;
} finally {
  stopStarving();
  await service.dispose().catch(() => {});
  server.close();
  server6?.close();
}
