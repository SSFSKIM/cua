// The device side of a stopped lane's capture (ruling 1282 (2); run 46183449035's run job 1, #612): what was running
// at the moment a matrix lane stopped, taken before the put-back touches anything (./stop-capture-run.mjs;
// live-device.mjs stop-capture). A wedged process shows in a stack, not in a log, so the run's own processes are sampled:
//   serve    the lane's serve, the journal's `vendor serve` row (live-checks.mjs JOURNAL_FILE) whose pid and start
//            time match a running process (both lanes' serves are journaled under that label, ./live.mjs)
//   engine   the lane's engine on positive evidence that it is the lane's: its exact executable (ps's comm, the path it
//            was executed by, never a command line's substring), cua's approved bundle's cua-engine or the vendor's
//            SkyComputerUseService under the pinned runtime, started after the lane's serve; and its arguments read
//            and naming no --probe (a process whose arguments could not be read is never taken: the probe exclusion
//            fails closed)
//   host     the serve's own children: the JS host the lane talks to
// in that order, and in the slots those leave (MAX_PROCESSES) the host's own descendants, each with the evidence it was
// taken on (EVIDENCE). Every one started inside this run, and is read again just before it is sampled: a pid whose
// start or executable changed is skipped, never sampled.
//
// Only parsed, allowlisted fields leave this process (./stop-capture-parse.mjs): the sitting directory is uploaded as a
// public artifact. The samplers write their reports into a directory of their own under the system's temporary
// directory, outside any run tree, which is read (bounded), parsed and removed before the answer is written; the log
// is counted; a report is read only by a known report name, never through a symlink, and only when its size is
// within the cap before a byte is read.
//
// Every step is bounded (STEP_BOUNDS), each command in a process group of its own that is killed whole and seen gone at
// its bound, and the whole by the capture's bound (at most CAPTURE_BOUND_MS, less when the controller's budget leaves
// less), counted from the process's own start, before its admission or any file is read: a step the bound leaves no
// time for is recorded skipped. Past the bound by WATCHDOG_MARGIN_MS the device kills every group still alive and
// answers on its own (stopCaptureVerb). Only on a GitHub-hosted runner whose own record attests this job's run on this
// VM (captureRefusal), checked before the run directory or any path is taken. The answer is projectCapture's: fixed
// fields of checked types, the controller projecting it again.
import {spawn} from 'node:child_process';
import {constants as FS, existsSync} from 'node:fs';
import * as fsp from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, join} from 'node:path';
import {isGithubHosted, runnerProblems} from '../hosted-sittings/runner.mjs';
import {JOURNAL_FILE, parseJournal} from './live-checks.mjs';
import {ENGINE_SUBSYSTEM, EVIDENCE, REPORT_NAME, SKIPPED, gate, logCounts, parseReport, parseSample, parseSpindump, projectCapture, reportName} from './stop-capture-parse.mjs';

export const CAPTURE_BOUND_MS = 90_000;
export const STEP_BOUNDS = Object.freeze({ps: 5_000, sample: 15_000, log: 30_000, apps: 5_000, fs: 5_000});
export const SAMPLE_SECONDS = 3;
export const MAX_PROCESSES = 8;
export const WATCHDOG_MARGIN_MS = 2_000;
const MAX_REPORTS = 20, MAX_ENTRIES = 500, GROUP_GONE_MS = 2_000;
export const MAX_BYTES = Object.freeze({ps: 4 * 1024 * 1024, sample: 8 * 1024 * 1024, log: 16 * 1024 * 1024, report: 2 * 1024 * 1024, apps: 64 * 1024, journal: 1024 * 1024});
const SERVE_LABEL = 'vendor serve';

// ---- admission ----------------------------------------------------------------------------------------------------

// Why this device captures nothing, or null when it may: a GitHub-hosted macOS runner whose own record (the hosted
// setup's, ../hosted-sittings/runner.mjs) attests a run, names the controller's run and attempt (`runFlag`,
// `<id>:<attempt>`) and was written on this VM (`vm`, vmIdentity's reading). The environment alone is never enough.
export const OFF_HOSTED = 'off a GitHub-hosted runner nothing is captured: the owner\'s Mac is never sampled';
// Every sentence a refusal may be (the controller publishes nothing else in its place).
export const REFUSALS = Object.freeze([OFF_HOSTED, 'the device has no attested hosted-runner record: nothing is captured',
  'the device\'s hosted-runner record names another run than the controller\'s: nothing is captured', 'the device\'s hosted-runner record was not written on this VM: nothing is captured']);
export function captureRefusal({env, platform, record, vm, runFlag}) {
  if (!isGithubHosted(env, platform)) return REFUSALS[0];
  if (!record || record.error || runnerProblems(record).length) return REFUSALS[1];
  if (runFlag !== `${record.run.id}:${record.run.attempt}`) return REFUSALS[2];
  if (!vm || vm.platformUuid !== record.vm.platformUuid || vm.bootedAt !== record.vm.bootedAt) return REFUSALS[3];
  return null;
}

// ---- bounded commands ---------------------------------------------------------------------------------------------

// The process groups of the commands still running, which the watchdog kills whole.
const LIVE_GROUPS = new Set();
const groupAlive = pgid => { try { process.kill(-pgid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
const killGroup = pgid => { try { process.kill(-pgid, 'SIGKILL'); } catch {} };
export const killAllGroups = () => { for (const pgid of LIVE_GROUPS) killGroup(pgid); };
// The group of `pgid` killed and watched until it is gone, or GROUP_GONE_MS. -> whether it is gone.
async function endGroup(pgid) {
  killGroup(pgid);
  for (const t0 = Date.now(); Date.now() - t0 < GROUP_GONE_MS; await new Promise(done => setTimeout(done, 25))) if (!groupAlive(pgid)) return true;
  return !groupAlive(pgid);
}

// `command args` in a process group of its own, cut off at `timeoutMs`: the whole group killed and seen gone before
// it answers (`groupGone`), whether it ended or was cut off, so nothing it started outlives the step. Its output kept
// up to `maxBytes` (the tail when longer: a log's last lines are the stop's), or not read at all (`output: false`, a
// sampler writing its own file). -> {stdout, exit, signal, timedOut, ms, truncated, groupGone, error?}.
export function runBounded(command, args, {timeoutMs, maxBytes = 1024 * 1024, output = true, now = Date.now} = {}) {
  return new Promise(resolve => {
    const t0 = now();
    let out = Buffer.alloc(0), truncated = false, timedOut = false, settled = false, child = null, timer = null, fallback = null;
    const done = async extra => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(fallback);
      const groupGone = child?.pid ? await endGroup(child.pid) : true;
      if (child?.pid) LIVE_GROUPS.delete(child.pid);
      resolve({stdout: out.toString('utf8'), ms: now() - t0, truncated, timedOut, groupGone, ...extra});
    };
    try { child = spawn(command, args, {stdio: ['ignore', output ? 'pipe' : 'ignore', 'ignore'], detached: true, env: {...process.env, LC_ALL: 'C'}}); } catch (error) { done({exit: null, signal: null, error: error.code ?? 'spawn'}); return; }
    if (child.pid) LIVE_GROUPS.add(child.pid);
    timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
      // A process the kill cannot end at once (one in an uninterruptible wait) never closes: the step answers anyway.
      fallback = setTimeout(() => done({exit: null, signal: 'SIGKILL'}), GROUP_GONE_MS);
    }, timeoutMs);
    child.stdout?.on('data', chunk => { out = Buffer.concat([out, chunk]); if (out.length > maxBytes) { out = out.subarray(out.length - maxBytes); truncated = true; } });
    child.once('error', error => done({exit: null, signal: null, error: error.code ?? 'spawn'}));
    child.once('close', (exit, signal) => done({exit, signal}));
  });
}

// ---- bounded files ------------------------------------------------------------------------------------------------

const failure = code => Object.assign(new Error(code), {code});
// `promise`, or ETIMEDOUT past `ms` (a hung filesystem call is abandoned, the capture goes on).
const within = (promise, ms) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(failure('ETIMEDOUT')), ms); })]).finally(() => clearTimeout(timer));
};
// The device's files, each call bounded by `ms`: a directory's first MAX_ENTRIES names; a path's own status, never a
// symlink's target; a regular file's text, refused (EFBIG) when its size is past `maxBytes` before a byte is read, and
// opened without following a symlink or waiting on a pipe.
export const boundedFiles = Object.freeze({
  async list(dir, ms) {
    const deadline = Date.now() + ms, names = [];
    const d = await within(fsp.opendir(dir), ms);
    try {
      while (names.length < MAX_ENTRIES) {
        const left = deadline - Date.now();
        if (left <= 0) break;
        const entry = await within(d.read(), left);
        if (!entry) break;
        names.push(entry.name);
      }
    } finally { d.close().catch(() => {}); }
    return names;
  },
  async lstat(path, ms) {
    const s = await within(fsp.lstat(path), ms);
    return {file: s.isFile(), symlink: s.isSymbolicLink(), size: s.size, mtimeMs: s.mtimeMs};
  },
  async read(path, maxBytes, ms) {
    const handle = await within(fsp.open(path, FS.O_RDONLY | FS.O_NOFOLLOW | FS.O_NONBLOCK), ms);
    try {
      const s = await within(handle.stat(), ms);
      if (!s.isFile()) throw failure('ENOTFILE');
      if (s.size > maxBytes) throw failure('EFBIG');
      const buffer = Buffer.alloc(s.size);
      const {bytesRead} = await within(handle.read(buffer, 0, s.size, 0), ms);
      return buffer.subarray(0, bytesRead).toString('utf8');
    } finally { handle.close().catch(() => {}); }
  },
});

// ---- the run's processes ------------------------------------------------------------------------------------------

const startOf = text => String(text).trim().split(/\s+/).join(' ');
const LSTART = String.raw`(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})`;
// `ps -axo pid=,ppid=,uid=,lstart=,stat=,comm=` (the C locale) and `ps -axo pid=,args=` (null when it could not be read
// whole), joined by pid. -> [{pid, ppid, uid, start, startMs, stat, comm, args: string | null}].
export function processesOf(table, argsTable) {
  const args = new Map(String(argsTable ?? '').split('\n').map(line => /^\s*(\d+) (.*)$/.exec(line)).filter(Boolean).map(m => [Number(m[1]), m[2]]));
  return String(table).split('\n').map(line => new RegExp(String.raw`^\s*(\d+)\s+(\d+)\s+(\d+)\s+${LSTART}\s+(\S+)\s+(.+)$`).exec(line)).filter(Boolean)
    .map(([, pid, ppid, uid, start, stat, comm]) => ({pid: Number(pid), ppid: Number(ppid), uid: Number(uid), start: startOf(start), startMs: Date.parse(startOf(start)), stat, comm,
      args: args.get(Number(pid)) ?? null}));
}
// One pid read again (`ps -o lstart=,stat=,comm= -p <pid>`). -> {start, stat, comm} | null.
export function identityOf(text) {
  const m = new RegExp(String.raw`^\s*${LSTART}\s+(\S+)\s+(.+)$`).exec(String(text).split('\n')[0] ?? '');
  return m ? {start: startOf(m[1]), stat: m[2], comm: m[3]} : null;
}

// The run's processes to sample, from its journal and the process table: `lane` {engineExec} (cua: the approved
// bundle's executable) or {helperRoot} (the vendor: the pinned runtime's directory); `since` the run's start (ms), at
// or after which (to ps's second) each started. The serves, the engines (started after the lane's serve, their
// arguments read and naming no probe), the hosts, then the hosts' descendants in what slots are left.
// -> [{role, pid, start, comm, evidence}].
export function captureTargets(journal, table, lane, since) {
  const floor = Math.floor(since / 1000) * 1000;
  const live = table.filter(p => Number.isFinite(p.startMs) && p.startMs >= floor);
  const byPid = new Map(live.map(p => [p.pid, p]));
  const serves = journal.filter(e => e.kind === 'cli' && e.label === SERVE_LABEL && e.pid !== null && byPid.get(e.pid)?.start === e.start).map(e => byPid.get(e.pid));
  const serveStart = serves.length ? Math.min(...serves.map(s => s.startMs)) : null;
  const hosts = live.filter(p => serves.some(s => s.pid === p.ppid));
  const root = lane?.helperRoot ? `${lane.helperRoot.replace(/\/+$/, '')}/` : null;
  const executable = p => (lane?.engineExec ? p.comm === lane.engineExec : root ? p.comm.startsWith(root) && basename(p.comm) === 'SkyComputerUseService' : false);
  const engines = serveStart === null ? [] : live.filter(p => executable(p) && p.startMs >= serveStart && p.args !== null && !/(^| )--probe( |$)/.test(p.args));
  const descendants = [];
  for (let frontier = hosts.map(p => p.pid); frontier.length;) {
    const children = live.filter(p => frontier.includes(p.ppid));
    descendants.push(...children);
    frontier = children.map(p => p.pid);
  }
  const seen = new Set(), out = [];
  for (const [role, list] of [['serve', serves], ['engine', engines], ['host', hosts], ['descendant', descendants]]) {
    for (const p of list) if (!seen.has(p.pid)) { seen.add(p.pid); out.push({role, pid: p.pid, start: p.start, comm: p.comm, evidence: EVIDENCE[role]}); }
  }
  return out.slice(0, MAX_PROCESSES);
}

// The unified log's predicate: the scene apps', the window server's and the engines' processes, cua's engine's
// subsystem, and the run's own pids.
export function logPredicate(targets) {
  const names = ['TextEdit', 'WindowServer', 'cua-engine', 'SkyComputerUseService', ...targets.map(t => basename(t.comm)).filter(n => /^[\w .-]+$/.test(n) && n !== 'node')];
  return [...new Set(names)].map(n => `process == "${n}"`).concat(`subsystem == "${ENGINE_SUBSYSTEM}"`, ...targets.map(t => `processIdentifier == ${t.pid}`)).join(' OR ');
}

// ---- the capture --------------------------------------------------------------------------------------------------

const codeOf = error => (typeof error?.code === 'string' && /^E[A-Z]+$/.test(error.code) ? error.code : 'unread');
// The capture. `since`: the run's start (ms since the epoch), the reports' and the processes' floor; `scenes`:
// {scene: bundleId}; `boundMs`: the whole capture's bound. io: {now(), exec(command, args, options) (runBounded),
// files (boundedFiles), dir (the run's directory, its journal's), exists(path), home, tmpRoot, mkdtemp(prefix), rm(dir)};
// `startedAt`: when the bound began (the process's start), else now. -> the answer, projectCapture's fields alone.
export async function stopCapture({since, lane, scenes, boundMs = CAPTURE_BOUND_MS, startedAt = null}, io) {
  const t0 = startedAt ?? io.now(), deadline = t0 + Math.min(boundMs, CAPTURE_BOUND_MS), steps = [], unparsed = {};
  // A step's bound: its own, cut to what the capture's bound leaves; null when it leaves none.
  const boundOf = own => { const left = deadline - io.now(); return left > 1_000 ? Math.min(own, left) : null; };
  const spent = name => { steps.push({name, skipped: SKIPPED.bound}); return null; };
  const step = async (name, own, command, args, options = {}) => {
    const timeoutMs = boundOf(own);
    if (timeoutMs === null) return spent(name);
    const r = await io.exec(command, args, {timeoutMs, ...options});
    steps.push({name, ms: r.ms, timedOut: r.timedOut === true, exit: r.exit ?? null, groupGone: r.groupGone !== false, ...(r.signal ? {signal: r.signal} : {}), ...(r.error ? {error: r.error} : {}),
      ...(r.truncated ? {truncated: true} : {})});
    return r;
  };
  const file = async (name, fn) => {
    const ms = boundOf(STEP_BOUNDS.fs);
    if (ms === null) return spent(name);
    try { return await fn(ms); } catch (error) { steps.push({name, error: codeOf(error)}); return null; }
  };
  const tmp = await io.mkdtemp(join(io.tmpRoot, 'cua-stop-capture-'));
  try {
    const journal = (await file('journal', ms => io.files.read(join(io.dir, JOURNAL_FILE), MAX_BYTES.journal, ms)).then(text => (text === null ? [] : parseJournal(text))));
    const [ps, psArgs] = [await step('ps', STEP_BOUNDS.ps, '/bin/ps', ['-axo', 'pid=,ppid=,uid=,lstart=,stat=,comm='], {maxBytes: MAX_BYTES.ps}),
      await step('ps args', STEP_BOUNDS.ps, '/bin/ps', ['-axo', 'pid=,args='], {maxBytes: MAX_BYTES.ps})];
    // Arguments read whole or not at all: a process whose arguments are unknown is never taken as an engine.
    const argsWhole = psArgs && !psArgs.timedOut && psArgs.exit === 0 && !psArgs.truncated ? psArgs.stdout : null;
    const targets = ps && !ps.timedOut && ps.exit === 0 ? captureTargets(journal, processesOf(ps.stdout, argsWhole), lane, since) : [];
    const sampler = io.exists('/usr/bin/sample') ? {tool: 'sample', command: '/usr/bin/sample', args: (pid, path) => [String(pid), String(SAMPLE_SECONDS), '-file', path], parse: parseSample}
      : {tool: 'spindump', command: '/usr/sbin/spindump', args: (pid, path) => [String(pid), String(SAMPLE_SECONDS), '-onlyTarget', '-o', path], parse: parseSpindump};
    // One target: read again, then sampled into the capture's own directory, its report parsed and the text dropped.
    const stackOf = async t => {
      const name = basename(t.comm), base = {role: t.role, pid: t.pid, name: gate(name, unparsed) ?? 'unparsed', tool: sampler.tool, evidence: t.evidence};
      const now = await step(`identity ${t.role} ${t.pid}`, STEP_BOUNDS.ps, '/bin/ps', ['-o', 'lstart=,stat=,comm=', '-p', String(t.pid)], {maxBytes: 64 * 1024});
      const id = now && !now.timedOut ? identityOf(now.stdout) : null;
      if (!id || id.start !== t.start || id.comm !== t.comm) return {...base, state: null, skipped: SKIPPED.identity};
      const path = join(tmp, `${sampler.tool}-${t.pid}.txt`);
      const r = await step(`${sampler.tool} ${t.role} ${t.pid}`, STEP_BOUNDS.sample, sampler.command, sampler.args(t.pid, path), {output: false});
      if (!r) return {...base, state: gate(id.stat, unparsed), skipped: SKIPPED.bound};
      const text = await file(`read ${sampler.tool} ${t.pid}`, ms => io.files.read(path, MAX_BYTES.sample, ms));
      return {...base, state: gate(id.stat, unparsed), timedOut: r.timedOut === true, ...(text === null ? {threads: [], unread: true} : sampler.parse(text, unparsed))};
    };
    // The stacks, the log and the apps at once: none waits on another, so the bound is the slowest's.
    const [stacks, log, apps] = await Promise.all([
      Promise.all(targets.map(stackOf)),
      step('log show', STEP_BOUNDS.log, '/usr/bin/log', ['show', '--last', '10m', '--info', '--style', 'ndjson', '--predicate', logPredicate(targets)], {maxBytes: MAX_BYTES.log}),
      appsNow(scenes, step)]);
    const reports = await crashReports(since, io, file, unparsed);
    return projectCapture({hosted: true, at: new Date(t0).toISOString(), boundMs: deadline - t0, spentMs: io.now() - t0, steps,
      processes: stacks.map(({role, pid, name, state, evidence}) => ({role, pid, name, state, evidence})), stacks,
      log: {timedOut: log?.timedOut === true, exit: log?.exit ?? null, truncated: log?.truncated === true, ...(log ? logCounts(log.stdout, unparsed) : {})},
      reports, apps, unparsed}, unparsed);
  } finally { await io.rm(tmp).catch(() => {}); }
}

// Which scene apps were running and which app was in front, by LaunchServices (lsappinfo), each read bounded: bundle
// ids and booleans alone.
async function appsNow(scenes, step) {
  const front = await step('lsappinfo front', STEP_BOUNDS.apps, '/usr/bin/lsappinfo', ['front'], {maxBytes: MAX_BYTES.apps});
  const asn = /ASN:0x[0-9a-f]+-0x[0-9a-f]+:/i.exec(front?.stdout ?? '')?.[0] ?? null;
  const frontInfo = asn ? await step('lsappinfo info front', STEP_BOUNDS.apps, '/usr/bin/lsappinfo', ['info', '-only', 'bundleid', asn], {maxBytes: MAX_BYTES.apps}) : null;
  const running = {};
  for (const [scene, bundleId] of Object.entries(scenes)) {
    const r = await step(`lsappinfo ${scene}`, STEP_BOUNDS.apps, '/usr/bin/lsappinfo', ['info', '-only', 'pid', '-app', bundleId], {maxBytes: MAX_BYTES.apps});
    running[scene] = r === null || r.timedOut || r.exit !== 0 ? null : /"pid"\s*=\s*\d+/.test(r.stdout);
  }
  return {front: /"CFBundleIdentifier"\s*=\s*"([\w.-]+)"/.exec(frontInfo?.stdout ?? '')?.[1] ?? null, running};
}

// The crash, hang, spin and diagnostic reports written since the run began, the user's and the system's, newest first:
// only a known report name (REPORT_NAME), only a regular file (never a symlink), read only within the size cap.
async function crashReports(since, io, file, unparsed) {
  const found = [];
  for (const [where, dir] of [['user', join(io.home, 'Library/Logs/DiagnosticReports')], ['system', '/Library/Logs/DiagnosticReports']]) {
    const names = await file(`list ${where} reports`, ms => io.files.list(dir, ms)) ?? [];
    for (const name of names.filter(n => REPORT_NAME.test(n))) {
      const s = await file(`stat ${where} report`, ms => io.files.lstat(join(dir, name), ms));
      if (s && s.file && !s.symlink && s.mtimeMs >= since) found.push({where, name, path: join(dir, name), size: s.size, mtimeMs: s.mtimeMs});
    }
  }
  const out = [];
  for (const r of found.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, MAX_REPORTS)) {
    const head = {where: r.where, name: reportName(r.name, unparsed) ?? 'unparsed'};
    if (r.size > MAX_BYTES.report) { out.push({...head, kind: REPORT_NAME.exec(r.name)[1], skipped: SKIPPED.cap}); continue; }
    const text = await file(`read ${r.where} report`, ms => io.files.read(r.path, MAX_BYTES.report, ms));
    out.push(text === null ? {...head, kind: REPORT_NAME.exec(r.name)[1], unread: true} : {...head, ...parseReport(r.name, text, unparsed)});
  }
  return out;
}

// The device verb (live-device.mjs stop-capture). Its bound counts from the process's own start (`io.entryMs`), and its
// watchdog, which kills every command group still alive and answers on its own once the bound is past by
// WATCHDOG_MARGIN_MS, is armed before anything is read: then the admission (captureRefusal, before the run directory or
// any path from the arguments is taken), then the capture in what the bound leaves. io: stopCapture's, plus {entryMs,
// env, platform, record(), vm(), runDir(flags), scenes, answer(out) (the process's last line and exit)}.
export async function stopCaptureVerb(flags, io) {
  const now = io.now ?? Date.now, entry = io.entryMs ?? now();
  const since = Number(flags.since), boundMs = Math.min(flags['bound-ms'] === undefined ? CAPTURE_BOUND_MS : Number(flags['bound-ms']), CAPTURE_BOUND_MS);
  const lane = flags['engine-exec'] ? {engineExec: flags['engine-exec']} : flags['helper-root'] ? {helperRoot: flags['helper-root']} : null;
  const usable = Number.isSafeInteger(since) && lane && Number.isSafeInteger(boundMs) && boundMs >= 5_000;
  const watchdog = setTimeout(() => { killAllGroups(); io.answer({hosted: true, error: 'the device\'s capture bound was reached: every command group still alive was killed'}); },
    Math.max(0, entry + (usable ? boundMs : CAPTURE_BOUND_MS) + WATCHDOG_MARGIN_MS - now()));
  watchdog.unref?.();
  try {
    // Off a runner neither its record nor its VM is read.
    const refused = isGithubHosted(io.env, io.platform) ? captureRefusal({env: io.env, platform: io.platform, record: io.record(), vm: io.vm(), runFlag: flags['runner-run']}) : OFF_HOSTED;
    if (refused) return {hosted: false, skipped: refused};
    if (!usable) return null;
    const run = io.runDir(flags);
    return await stopCapture({since, lane, scenes: io.scenes, boundMs, startedAt: entry}, {...io, dir: run});
  } finally { clearTimeout(watchdog); }
}
export const deviceCaptureIo = () => ({now: Date.now, exec: runBounded, files: boundedFiles, exists: path => existsSync(path), tmpRoot: tmpdir(),
  mkdtemp: prefix => fsp.mkdtemp(prefix), rm: dir => fsp.rm(dir, {recursive: true, force: true})});
