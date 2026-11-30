#!/usr/bin/env node
// #610 (ruling 1314): when does Chrome lower a background tab's renderer, and does a DevTools session with focus
// emulation change that? On Linux, where the answer can be read off the process: through Chrome's own DevTools port,
// with no extension and no code of cua's. prio-linux.sh starts it.
//   node prio-linux.mjs --udd <user-data-dir> --pgid <chrome's process group> --out <rows.jsonl> --label <text>
// Per trial: a background tab is created (Target.createTarget, background: true) on a local page that spins the CPU
// for 400 ms once, which is how its renderer is told from the others; every renderer's nice value is read from /proc
// every 50 ms. After `--settle` ms a session is attached and Emulation.setFocusEmulationEnabled sent, then a few
// Runtime.evaluate; the nice value is read on. On Linux Chrome sets nice 5 for kBestEffort and 0 otherwise
// (base/process/process_linux.cc), given an RLIMIT_NICE that lets it come back.
import {appendFileSync, readFileSync, readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const UDD = args.udd, OUT = args.out, PGID = Number(args.pgid), LABEL = args.label ?? '';
const TRIALS = Number(args.trials ?? 3), SETTLE = Number(args.settle ?? 6000);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({label: LABEL, ...row}) + '\n');

let served = new Map();
const hung = [];
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/never') { hung.push(res); return; }          // never answered: the page stays loading
  served.set(url.searchParams.get('t'), performance.now());
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
  res.end(`<!doctype html><title>prio</title><body>p
<script>const t = performance.now(); while (performance.now() - t < 400) {}</script>
${url.searchParams.get('kind') === 'hang' ? '<img src="/never">' : ''}`);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

const [port, path] = readFileSync(join(UDD, 'DevToolsActivePort'), 'utf8').trim().split('\n');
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

// every renderer of this Chrome: pid -> {nice, cpu ticks}
function renderers() {
  const out = new Map();
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const stat = readFileSync(`/proc/${name}/stat`, 'utf8');
      const f = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');          // f[0] is field 3 (state)
      if (Number(f[2]) !== PGID) continue;                                   // field 5: pgrp
      if (!readFileSync(`/proc/${name}/cmdline`, 'utf8').includes('--type=renderer')) continue;
      out.set(Number(name), {nice: Number(f[16]), cpu: Number(f[11]) + Number(f[12])});
    } catch {}
  }
  return out;
}

const features = {};
for (const name of ['PMLoadingPageVoterV2', 'PMLoadingPageVoter', 'GlicActuationPriorityVoter', 'PMWithheldFromViewVoter', 'PMProcessPriorityPolicy']) {
  try { features[name] = (await send('SystemInfo.getFeatureState', {featureState: name})).featureEnabled; } catch (error) { features[name] = `? ${error.message}`; }
}
record({kind: 'meta', version: (await send('Browser.getVersion')).product, features});

for (const kind of ['plain', 'hang']) {
  for (let trial = 1; trial <= TRIALS; trial++) {
    const tag = `${kind}-${trial}-${Date.now()}`;
    const before = renderers();
    const t0 = performance.now();
    const samples = [];                                                       // [ms, Map]
    let stop = false;
    const sampling = (async () => { while (!stop) { samples.push([performance.now() - t0, renderers()]); await sleep(50); } })();
    const {targetId} = await send('Target.createTarget', {url: `http://127.0.0.1:${server.address().port}/?t=${tag}&kind=${kind}`, background: true});
    const events = [['created', Math.round(performance.now() - t0)]];
    await sleep(SETTLE);
    const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
    events.push(['attached', Math.round(performance.now() - t0)]);
    await sleep(1500);
    await send('Emulation.setFocusEmulationEnabled', {enabled: true}, sessionId);
    events.push(['focus-emulation', Math.round(performance.now() - t0)]);
    let state = null;
    for (let i = 0; i < 5; i++) {
      state = (await send('Runtime.evaluate', {expression: '[document.visibilityState, document.hasFocus()].join()', returnByValue: true}, sessionId)).result.value;
      await sleep(300);
    }
    events.push(['evaluated', Math.round(performance.now() - t0)]);
    await sleep(1500);
    stop = true;
    await sampling;
    // the tab's renderer: the one that used the most CPU in the first 2 s
    const at = samples.findLast(([ms]) => ms <= 2500)?.[1] ?? samples.at(-1)[1];
    let pid = null, most = 0;
    for (const [p, v] of at) {
      const used = v.cpu - (before.get(p)?.cpu ?? 0);
      if (used > most) { most = used; pid = p; }
    }
    const line = [];
    let last;
    for (const [ms, map] of samples) {
      const nice = map.get(pid)?.nice;
      if (nice !== last) { line.push([Math.round(ms), nice ?? 'gone']); last = nice; }
    }
    record({kind: 'trial', page: kind, trial, pid, cpuTicks: most, wasThere: before.has(pid), servedMs: Math.round((served.get(tag) ?? NaN) - t0), events, nice: line, state,
      others: [...samples.at(-1)[1]].filter(([p]) => p !== pid).map(([, v]) => v.nice)});
    await send('Target.closeTarget', {targetId});
    await sleep(800);
  }
}
for (const res of hung) res.destroy();
server.close();
ws.close();
