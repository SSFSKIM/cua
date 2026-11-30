#!/usr/bin/env node
// #610 (ruling 1314): runs the reduced reproduction (repro-ext/, the two files the Chromium feature-request draft
// prints) in a run-owned Chrome for Testing that loaded it, without a click: it calls the extension's own run() in its
// service worker through Chrome's DevTools port, with the tab in front, which is what the button's click does.
//   node repro-run.mjs --udd <user-data-dir> --pgid <chrome's process group> --front <url prefix of the tab in front>
//        --out <rows.jsonl> --label <label>
// Beside the extension's two rows it reads which renderer each of the two tabs runs in and that renderer's standing,
// nine seconds into the extension's 15 s wait: the tab spins for 400 ms and the renderer whose CPU time grew most is
// its own (as measure.mjs --map-cells tells them apart); then ps's priority and nice value, and on macOS taskinfo's
// policy lines. That spin is the one thing this adds to what the extension does by itself.
import {appendFileSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {platform} from 'node:os';
import {join} from 'node:path';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const PGID = Number(args.pgid), LABEL = args.label ?? '', FRONT = args.front, BACK = 'https://example.com/';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(args.out, JSON.stringify({label: LABEL, at: new Date().toISOString(), ...row}) + '\n');

const [port, path] = readFileSync(join(args.udd, 'DevToolsActivePort'), 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, {once: true}); ws.addEventListener('error', () => reject(new Error('no DevTools socket')), {once: true}); });
let nextId = 0;
const waiting = new Map();
ws.addEventListener('message', event => {
  const m = JSON.parse(event.data);
  if (m.id != null && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  waiting.set(id, {resolve, reject});
  ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})}));
});

// every renderer of this Chrome: pid -> {pri, nice, cpu seconds}
function renderers() {
  const out = new Map();
  const rows = spawnSync('ps', ['-axo', 'pid=,pgid=,pri=,nice=,time=,args='], {encoding: 'utf8'}).stdout.split('\n')
    .map(line => /^\s*(\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\S+)\s+(.*)$/.exec(line)).filter(Boolean);
  for (const m of rows) {
    if (Number(m[2]) !== PGID || !m[6].includes('--type=renderer')) continue;
    const pid = Number(m[1]);
    let cpu;
    if (platform() === 'linux') {
      try { const stat = readFileSync(`/proc/${pid}/stat`, 'utf8'), f = stat.slice(stat.lastIndexOf(') ') + 2).split(' '); cpu = (Number(f[11]) + Number(f[12])) / 100; } catch { continue; }
    } else {
      const t = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(m[5]);
      cpu = t ? (Number(t[1] ?? 0) * 24 + Number(t[2] ?? 0)) * 3600 + Number(t[3]) * 60 + Number(t[4]) : 0;
    }
    out.set(pid, {pri: Number(m[3]), nice: Number(m[4]), cpu, extension: m[6].includes('--extension-process')});
  }
  return out;
}
let taskVia;                                       // which way taskinfo answered the first time: 'taskinfo', 'sudo' or 'none'
function taskPolicy(pid) {
  if (platform() !== 'darwin') return null;
  if (taskVia === 'none') return {via: 'none'};
  for (const argv of [['taskinfo', String(pid)], ['sudo', '-n', 'taskinfo', String(pid)]]) {
    if (taskVia && taskVia !== argv[0]) continue;
    const r = spawnSync(argv[0], argv.slice(1), {encoding: 'utf8', timeout: 5000});
    const lines = (r.stdout ?? '').split('\n').map(l => l.trim().replace(/\s+/g, ' '))
      .filter(l => /role|qos|darwin|suppress|\bsup\b|\bbg\b|tier|latency|throughput|apptype|lowpri|priority/i.test(l) && !l.includes('/'));
    if (r.status === 0 && lines.length) { taskVia = argv[0]; return {via: argv[0], lines: lines.slice(0, 60).map(l => l.slice(0, 110))}; }
  }
  taskVia ??= 'none';
  return {via: 'none'};
}
async function rendererOf(prefix) {
  const {targetInfos} = await send('Target.getTargets');
  const page = targetInfos.find(t => t.type === 'page' && t.url.startsWith(prefix));
  if (!page) return {found: false};
  const {sessionId} = await send('Target.attachToTarget', {targetId: page.targetId, flatten: true});
  const before = renderers();
  await send('Runtime.evaluate', {expression: '(() => { const t = performance.now(); while (performance.now() - t < 400) {} return 1; })()', returnByValue: true}, sessionId);
  const after = renderers();
  await send('Target.detachFromTarget', {sessionId});
  let pid = null, most = 0;
  for (const [p, v] of after) { const used = v.cpu - (before.get(p)?.cpu ?? 0); if (used > most) { most = used; pid = p; } }
  const was = before.get(pid);
  return {found: true, pid, cpuSeconds: Math.round(most * 100) / 100, pri: was?.pri ?? null, nice: was?.nice ?? null, task: pid == null ? null : taskPolicy(pid)};
}

record({kind: 'repro-meta', version: (await send('Browser.getVersion')).product, platform: platform(), front: FRONT, back: BACK});
let worker;
for (let i = 0; i < 40 && !worker; i++) {
  const {targetInfos} = await send('Target.getTargets');
  for (const t of targetInfos.filter(t => t.type === 'service_worker' && t.url.startsWith('chrome-extension://') && t.url.endsWith('/background.js'))) {
    const {sessionId} = await send('Target.attachToTarget', {targetId: t.targetId, flatten: true});
    const has = await send('Runtime.evaluate', {expression: 'typeof globalThis.run', returnByValue: true}, sessionId).catch(() => null);
    if (has?.result?.value === 'function') { worker = sessionId; break; }
  }
  if (!worker) await sleep(500);
}
if (!worker) { record({kind: 'repro', exception: 'the reproduction extension\'s service worker was not found'}); console.log('no service worker'); process.exit(1); }

const started = Date.now();
const probe = (async () => {
  await sleep(9000);                                   // inside the extension's settle wait: both tabs loaded and attached
  const back = await rendererOf(BACK);
  const front = await rendererOf(FRONT);
  await sleep(1500);
  const now = renderers();
  return {back: {...back, priLater: now.get(back.pid)?.pri ?? null, niceLater: now.get(back.pid)?.nice ?? null},
    front: {...front, priLater: now.get(front.pid)?.pri ?? null, niceLater: now.get(front.pid)?.nice ?? null},
    all: [...now.values()].map(v => [v.pri, v.nice, v.extension ? 'extension' : 'page'])};
})().catch(error => ({error: String(error?.message ?? error).slice(0, 200)}));
const answer = await send('Runtime.evaluate', {
  expression: `(async () => { const tabs = await chrome.tabs.query({}); const front = tabs.find(t => t.active && t.url.startsWith(${JSON.stringify(FRONT)})); if (!front) throw new Error('no tab in front at ' + ${JSON.stringify(FRONT)} + ': ' + tabs.map(t => t.url).join(' ')); return JSON.stringify(await run(front)); })()`,
  awaitPromise: true, returnByValue: true,
}, worker);
const row = {kind: 'repro', seconds: Math.round((Date.now() - started) / 1000), renderers: await probe,
  exception: answer.exceptionDetails ? String(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text).slice(0, 300) : null,
  result: answer.result?.value ? JSON.parse(answer.result.value) : null};
record(row);
const brief = r => (r ? `${r['median ms']} ms median, p95 ${r['p95 ms']}, max ${r['max ms']}, ${r['>= 250 ms']} of ${r.n} at 250 ms or more, ${r['>= 1 s']} at 1 s or more` : 'none');
console.log(`front: ${brief(row.result?.front)}; background: ${brief(row.result?.background)}; background renderer ps priority ${row.renderers?.back?.pri}, front ${row.renderers?.front?.pri}`
  + (row.exception ? `; exception: ${row.exception}` : ''));
ws.close();
process.exit(row.result ? 0 : 1);
