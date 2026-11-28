// The device side of a stopped lane's capture (ruling 1282 (2); run 46183449035's run job 1, #612): what was running
// at the moment a matrix lane stopped, taken before the put-back touches anything (./run.mjs; live-device.mjs
// stop-capture). A wedged process shows in a stack, not in a log, so the run's own processes are sampled:
//   serve    the lane's serve, the journal's `vendor serve` row (live-checks.mjs JOURNAL_FILE) whose pid and start
//            time match a running process (both lanes' serves are journaled under that label, ./live.mjs)
//   host     each process descended from it: the JS host the lane talks to, and what that started
//   engine   the lane's engine by its exact executable: cua's approved bundle's cua-engine (never a --probe of it), or
//            the vendor's SkyComputerUseService under the pinned runtime
// Nothing is found by a name across the system. Beside the stacks: the unified log of the last ten minutes for the
// scene apps' and the engines' processes and the run's own pids (the engine logs only there: it is launched by open),
// the crash and hang reports written since the run began, and which scene apps were running and which app was in front.
//
// Every step is bounded (STEP_BOUNDS, each cut off and recorded as such) and the whole by CAPTURE_BOUND_MS, so a wedged
// system cannot hold the capture: a step the bound leaves no time for is recorded skipped. Only on a GitHub-hosted
// runner: off one nothing is captured and the answer says so, since the owner's Mac is never sampled. The answer is
// the raw text; the controller redacts it before anything is written (./stop-capture-run.mjs).
import {spawn} from 'node:child_process';
import {basename, join} from 'node:path';

export const CAPTURE_BOUND_MS = 90_000;
export const STEP_BOUNDS = Object.freeze({sample: 15_000, log: 30_000, apps: 5_000});
export const SAMPLE_SECONDS = 3;
const MAX_PROCESSES = 8, MAX_REPORTS = 20;
const MAX_BYTES = Object.freeze({sample: 2 * 1024 * 1024, log: 8 * 1024 * 1024, report: 1024 * 1024, apps: 64 * 1024});
export const OFF_HOSTED = 'off a GitHub-hosted runner nothing is captured: the owner\'s Mac is never sampled';
const SERVE_LABEL = 'vendor serve';

// `command args` run with its own bound, its output kept up to `maxBytes` (the tail when longer: a log's last lines
// are the stop's). -> {stdout, exit, signal, timedOut, ms, truncated, error?}.
export function runBounded(command, args, {timeoutMs, maxBytes = 1024 * 1024, now = Date.now} = {}) {
  return new Promise(resolve => {
    const t0 = now();
    let out = Buffer.alloc(0), truncated = false, timedOut = false, settled = false;
    const done = extra => { if (settled) return; settled = true; clearTimeout(timer); resolve({stdout: out.toString('utf8'), ms: now() - t0, truncated, timedOut, ...extra}); };
    let child;
    try { child = spawn(command, args, {stdio: ['ignore', 'pipe', 'ignore'], env: {...process.env, LC_ALL: 'C'}}); } catch (error) { done({exit: null, signal: null, error: error.code ?? 'spawn'}); return; }
    const timer = setTimeout(() => { timedOut = true; try { child.kill('SIGKILL'); } catch {} }, timeoutMs);
    child.stdout.on('data', chunk => { out = Buffer.concat([out, chunk]); if (out.length > maxBytes) { out = out.subarray(out.length - maxBytes); truncated = true; } });
    child.once('error', error => done({exit: null, signal: null, error: error.code ?? 'spawn'}));
    child.once('close', (exit, signal) => done({exit, signal}));
  });
}

// The run's processes to sample, from its journal and the process table (live-checks.mjs parseJournal,
// parseProcessTable): `lane` {engineExec} (cua: the approved bundle's executable) or {helperRoot} (the vendor: the
// pinned runtime's directory). -> [{role, pid, name}].
export function captureTargets(journal, table, lane) {
  const byPid = new Map(table.map(p => [p.pid, p]));
  const serves = journal.filter(e => e.kind === 'cli' && e.label === SERVE_LABEL && e.pid !== null && byPid.get(e.pid)?.start === e.start).map(e => byPid.get(e.pid));
  const out = serves.map(p => ({role: 'serve', pid: p.pid, name: executableName(p.command)}));
  const seen = new Set(out.map(t => t.pid));
  for (let frontier = serves.map(p => p.pid); frontier.length;) {
    const children = table.filter(p => frontier.includes(p.ppid) && !seen.has(p.pid));
    for (const p of children) { seen.add(p.pid); out.push({role: 'host', pid: p.pid, name: executableName(p.command)}); }
    frontier = children.map(p => p.pid);
  }
  const engine = p => (lane?.engineExec ? (p.command === lane.engineExec || p.command.startsWith(`${lane.engineExec} `)) && !p.command.includes(' --probe ')
    : lane?.helperRoot ? p.command.startsWith(`${lane.helperRoot.replace(/\/+$/, '')}/`) && /\/SkyComputerUseService( |$)/.test(p.command) : false);
  for (const p of table.filter(p => engine(p) && !seen.has(p.pid))) { seen.add(p.pid); out.push({role: 'engine', pid: p.pid, name: executableName(p.command)}); }
  return out.slice(0, MAX_PROCESSES);
}
// A command line's executable name: an app bundle's binary (whose path may hold spaces) or the first word's last part.
const executableName = command => basename(/^\/.*?\.app\/Contents\/MacOS\/[^ ]+/.exec(command)?.[0] ?? command.split(' ')[0]);

// The unified log's predicate: the scene apps', the window server's and the engines' processes, cua's engine's
// subsystem, and the run's own pids.
export function logPredicate(targets) {
  const names = ['TextEdit', 'WindowServer', 'cua-engine', 'SkyComputerUseService', ...new Set(targets.map(t => t.name).filter(n => /^[\w .-]+$/.test(n) && n !== 'node'))];
  return [...new Set(names)].map(n => `process == "${n}"`).concat('subsystem == "io.github.ssfskim.cua.engine"', ...targets.map(t => `processIdentifier == ${t.pid}`)).join(' OR ');
}

// The capture. `since`: the run's start (ms since the epoch), the crash reports' floor; `scenes`: {scene: bundleId}.
// io: {env, journal(), processes(), run(command, args, options) (runBounded), exists(path), list(dir) -> [name],
// mtimeMs(path), read(path, maxBytes) -> {text, truncated}, home, now()}. -> the answer (raw text: the controller redacts).
export async function stopCapture({since, lane, scenes}, io) {
  if (io.env.RUNNER_ENVIRONMENT !== 'github-hosted') return {hosted: false, skipped: OFF_HOSTED};
  const t0 = io.now(), deadline = t0 + CAPTURE_BOUND_MS, steps = [];
  // A step's bound: its own, cut to what the capture's bound leaves; null when it leaves none.
  const boundOf = own => { const left = deadline - io.now(); return left > 1_000 ? Math.min(own, left) : null; };
  const step = async (name, own, command, args, maxBytes) => {
    const timeoutMs = boundOf(own);
    if (timeoutMs === null) { steps.push({name, skipped: 'the capture\'s bound was spent'}); return null; }
    const r = await io.run(command, args, {timeoutMs, maxBytes});
    steps.push({name, ms: r.ms, timedOut: r.timedOut, exit: r.exit ?? null, ...(r.signal ? {signal: r.signal} : {}), ...(r.error ? {error: r.error} : {}), ...(r.truncated ? {truncated: true} : {})});
    return r;
  };
  let targets = [];
  try { targets = captureTargets(io.journal(), io.processes(), lane); } catch (error) { steps.push({name: 'processes', error: String(error.code ?? 'unread')}); }
  const sampler = io.exists('/usr/bin/sample') ? {tool: 'sample', command: '/usr/bin/sample', args: pid => [String(pid), String(SAMPLE_SECONDS)]}
    : {tool: 'spindump', command: '/usr/sbin/spindump', args: pid => [String(pid), String(SAMPLE_SECONDS), '-stdout']};
  // The stacks, the log and the apps at once: none waits on another, so the bound is the slowest's.
  const [samples, log, apps] = await Promise.all([
    Promise.all(targets.map(async t => ({...t, tool: sampler.tool, ...(await step(`${sampler.tool} ${t.role} ${t.pid}`, STEP_BOUNDS.sample, sampler.command, sampler.args(t.pid), MAX_BYTES.sample) ?? {stdout: ''})}))),
    step('log show', STEP_BOUNDS.log, '/usr/bin/log', ['show', '--last', '10m', '--info', '--style', 'compact', '--predicate', logPredicate(targets)], MAX_BYTES.log),
    appsNow(scenes, step)]);
  const reports = crashReports(since, io);
  return {hosted: true, at: new Date(t0).toISOString(), boundMs: CAPTURE_BOUND_MS, spentMs: io.now() - t0, steps,
    processes: targets, samples: samples.map(s => ({role: s.role, pid: s.pid, name: s.name, tool: s.tool, text: s.stdout ?? '', timedOut: s.timedOut === true, exit: s.exit ?? null})),
    log: {text: log?.stdout ?? '', timedOut: log?.timedOut === true, exit: log?.exit ?? null, truncated: log?.truncated === true},
    reports, apps};
}

// Which scene apps were running and which app was in front, by LaunchServices (lsappinfo), each read bounded.
async function appsNow(scenes, step) {
  const front = await step('lsappinfo front', STEP_BOUNDS.apps, '/usr/bin/lsappinfo', ['front'], MAX_BYTES.apps);
  const asn = /ASN:0x[0-9a-f]+-0x[0-9a-f]+:/i.exec(front?.stdout ?? '')?.[0] ?? null;
  const frontInfo = asn ? await step('lsappinfo info front', STEP_BOUNDS.apps, '/usr/bin/lsappinfo', ['info', '-only', 'bundleid', asn], MAX_BYTES.apps) : null;
  const running = {};
  for (const [scene, bundleId] of Object.entries(scenes)) {
    const r = await step(`lsappinfo ${scene}`, STEP_BOUNDS.apps, '/usr/bin/lsappinfo', ['info', '-only', 'pid', '-app', bundleId], MAX_BYTES.apps);
    running[scene] = r === null || r.timedOut || r.exit !== 0 ? null : /"pid"\s*=\s*\d+/.test(r.stdout);
  }
  return {front: /"CFBundleIdentifier"\s*=\s*"([\w.-]+)"/.exec(frontInfo?.stdout ?? '')?.[1] ?? null, running};
}

// The crash, hang and spin reports written since the run began, the user's and the system's, newest first.
function crashReports(since, io) {
  const dirs = [['user', join(io.home, 'Library/Logs/DiagnosticReports')], ['system', '/Library/Logs/DiagnosticReports']];
  const found = [];
  for (const [where, dir] of dirs) {
    let names = [];
    try { names = io.list(dir); } catch { continue; }
    for (const name of names) {
      let mtime;
      try { mtime = io.mtimeMs(join(dir, name)); } catch { continue; }
      if (mtime >= since) found.push({where, name, mtime, path: join(dir, name)});
    }
  }
  return found.sort((a, b) => b.mtime - a.mtime).slice(0, MAX_REPORTS).map(r => {
    try { const {text, truncated} = io.read(r.path, MAX_BYTES.report); return {where: r.where, name: r.name, text, truncated}; } catch (error) { return {where: r.where, name: r.name, text: '', error: String(error.code ?? 'unread')}; }
  });
}
