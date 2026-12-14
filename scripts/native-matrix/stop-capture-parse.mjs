// What a stopped lane's capture publishes (ruling 1282 (2)): parsed, allowlisted fields, never a sampler's, the log's
// or a report's text, since the sitting directory is uploaded as a public artifact even when the job fails. The device
// parses (./stop-capture.mjs) and both sides project its answer through one fixed schema (projectCapture): fixed fields
// of checked types, every unknown key dropped at every level, every string gated, every time an ISO or epoch-ms one.
//   a stack    each thread's heaviest path (the first child at every depth, as `sample` and spindump order them by
//              count), its innermost STACK_FRAMES frames as {symbol, binary basename, offset}; the thread's sample count
//              and whether it is the main thread. No path, no address, no thread or queue name.
//   the log    `log show --style ndjson` counted, nothing else: per process (its executable's basename) the lines, the
//              first and last times and the lines by level; per subsystem the lines; for cua's engine subsystem the
//              lines by its own category, one of the fixed list its source declares (ENGINE_LOG_CATEGORIES), else
//              `other`. No message, no format string.
//   a report   a text report (crash, hang, spin, diag): its kind, process name, exception type, termination namespace
//              and code, and the crashed (or first) thread's frames. An .ips: its numeric bug_type and process name;
//              only an ordinary JSON crash (309) has its exception, termination and crashed-thread frames read, every
//              other type (a stackshot, a watchdog, one not known) is `body: unsupported`. Only a known report name.
// Every string passes `gate`: short printable ASCII with no path, no address of a person or machine, no token shape and
// none of the matrix's own strings; what fails it, or does not parse, is counted (`counts`), never kept.
import {textEditDocument} from '../repl-parity/scenes-mac.mjs';
import {hostname} from 'node:os';
import {TOKEN_PATTERNS} from '../accept/lib.mjs';
import {ruleHits} from '../accept/privacy.mjs';
import {PASTED, TYPED, WARM_UP_TEXT} from './plan.mjs';
import {MID_SWITCH, UNICODE_STRINGS} from './unicode-plan.mjs';

export const STACK_FRAMES = 12;
export const ENGINE_SUBSYSTEM = 'io.github.ssfskim.cua.engine';
// The engine's log categories, as its source declares them (native/engine/Sources: `category: "…"`).
export const ENGINE_LOG_CATEGORIES = Object.freeze(['enablement', 'lifecycle', 'menu', 'timing', 'watch']);
const LOG_LEVELS = Object.freeze(['Default', 'Info', 'Debug', 'Error', 'Fault']);
// The strings the matrix types, pastes or opens: never published, wherever they would appear. Read at the first gate,
// not at load: the plans' modules import the run's, which may import this one before they are evaluated.
let matrixStrings = null;
export const matrixStringsOf = () => (matrixStrings ??= Object.freeze([...new Set([...textEditDocument().lines, textEditDocument().name, TYPED, PASTED, MID_SWITCH.text, WARM_UP_TEXT,
  'cua matrix set', ...UNICODE_STRINGS.flatMap(s => s.text.split('\n'))])].filter(s => s.length >= 4)));
const count = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
const PERSONAL = [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i, /\.ts\.net\b/i, /\b(?!127\.0\.0\.1\b)(?!0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b/, ...TOKEN_PATTERNS];
// A machine's identifiers no evidence privacy rule reports (ruling 1335, scalpel-1#5): a UUID (a platform UUID's shape;
// none is told from another), a serial number's shape (10 to 12 capitals and digits, both present), a MAC address.
const IDENTIFIERS = [/(?<![0-9A-Fa-f])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}(?![0-9A-Fa-f])/,
  /(?<![A-Za-z0-9])(?=[A-Z0-9]{0,11}\d)(?=[A-Z0-9]{0,11}[A-Z])[A-Z0-9]{10,12}(?![A-Za-z0-9])/, /(?<![0-9A-Fa-f:])[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}(?![0-9A-Fa-f:])/];
// This machine's own host name and its first label, whatever their shape, as a whole word (one of fewer than three
// characters, or localhost, would refuse what names no machine): a report name or a subsystem can carry it with no
// `.local`.
let ownNames = null;
const ownNamesOf = () => (ownNames ??= [...new Set([hostname(), hostname().split('.')[0]])].filter(n => n.length >= 3 && n.toLowerCase() !== 'localhost')
  .map(n => new RegExp(`(?<![A-Za-z0-9])${n.replace(/[^A-Za-z0-9]/g, c => `\\${c}`)}(?![A-Za-z0-9])`, 'i')));
const namesThisMachine = s => ownNamesOf().some(re => re.test(s));
const refused = s => typeof s !== 'string' || !s.length || s.length > 200 || !/^[\x20-\x7e]+$/.test(s) || s.includes('/')
  || PERSONAL.some(re => re.test(s)) || Object.keys(ruleHits(s)).length > 0 || IDENTIFIERS.some(re => re.test(s)) || namesThisMachine(s)
  || matrixStringsOf().some(m => s.includes(m));
// `s` when it may be published, else null (counted).
export function gate(s, counts) {
  if (refused(s)) { count(counts, 'gate: refused'); return null; }
  return s;
}
const frameOf = (symbol, binary, offset, counts) => ({symbol: gate(symbol, counts) ?? 'unparsed', binary: gate(binary, counts) ?? 'unparsed', offset: Number.isSafeInteger(offset) ? offset : null});

// Each thread's heaviest path from `lines` that follow its header: a frame is {depth, symbol, binary, offset}; the path
// takes each frame deeper than the last until one is not (the heaviest leaf reached).
function heaviest(frames) {
  const path = [];
  for (const f of frames) { if (path.length && f.depth <= path.at(-1).depth) break; path.push(f); }
  return path.slice(-STACK_FRAMES);
}
function stacks(text, {thread, frame}, counts) {
  const threads = [];
  let current = null;
  for (const line of String(text).split('\n')) {
    const t = thread(line);
    if (t) { current = {samples: t.samples, main: t.main, raw: []}; threads.push(current); continue; }
    const f = current ? frame(line) : null;
    if (f) current.raw.push(f);
  }
  return threads.map(t => ({samples: t.samples, main: t.main, frames: heaviest(t.raw).map(f => frameOf(f.symbol, f.binary, f.offset, counts))}));
}
// `sample`'s report: its call graph alone.
const SAMPLE_THREAD = /^\s*(\d+) Thread_\d+/;
const SAMPLE_FRAME = /^([\s+!:|]*)(\d+)\s+(.+?)\s+\(in ([^)]+)\)(?:\s+\+\s+(\d+))?/;
export function parseSample(text, counts) {
  const graph = /\nCall graph:\n([\s\S]*?)(?:\n\s*\n|\nTotal number in stack|\nBinary Images:|$)/.exec(`\n${text}`);
  if (!graph) { count(counts, 'sample: no call graph'); return {threads: []}; }
  return {threads: stacks(graph[1], {
    thread: line => { const m = SAMPLE_THREAD.exec(line); return m ? {samples: Number(m[1]), main: line.includes('com.apple.main-thread')} : null; },
    frame: line => { const m = SAMPLE_FRAME.exec(line); return m ? {depth: m[1].length, symbol: m[3], binary: m[4], offset: m[5] === undefined ? null : Number(m[5])} : null; },
  }, counts)};
}
// spindump's text (and a .hang or .spin report's): `<count>  <symbol> + <offset> (<binary> + <n>) [<address>]`.
const SPIN_THREAD = /^\s*Thread 0x[0-9a-f]+/i;
const SPIN_FRAME = /^(\s*)\*?(\d+)\s+(.+?)(?: \+ (\d+))? \(([^()]+?) \+ \d+\) \[0x[0-9a-f]+\]/i;
export function parseSpindump(text, counts) {
  const out = {threads: stacks(text, {
    thread: line => (SPIN_THREAD.test(line) ? {samples: Number(/(\d+) samples?/.exec(line)?.[1] ?? 0) || null, main: line.includes('com.apple.main-thread')} : null),
    frame: line => { const m = SPIN_FRAME.exec(line); return m ? {depth: m[1].length, symbol: m[3], binary: m[5], offset: m[4] === undefined ? null : Number(m[4])} : null; },
  }, counts)};
  if (!out.threads.length) count(counts, 'spindump: no thread');
  return out;
}

// `log show --style ndjson`'s lines counted. -> {processes, subsystems, engine: {category: n}, unparsed}.
const basename = path => String(path).split('/').at(-1);
export function logCounts(text, counts) {
  const processes = {}, subsystems = {}, engine = {};
  let unparsed = 0;
  for (const line of String(text).split('\n')) {
    if (!line.trim() || /^\s*(Filtering the log|Timestamp|Skipping)/.test(line)) continue;
    let e;
    try { e = JSON.parse(line); } catch { unparsed += 1; continue; }
    // The stream's own trailer (`{"finished": 1}`) is no line of the log.
    if (e && typeof e === 'object' && 'finished' in e && !('timestamp' in e)) continue;
    if (!e || typeof e !== 'object' || typeof e.timestamp !== 'string') { unparsed += 1; continue; }
    const name = gate(basename(e.processImagePath ?? ''), counts) ?? 'unparsed', level = LOG_LEVELS.includes(e.messageType) ? e.messageType : 'other';
    const p = (processes[name] ??= {count: 0, first: e.timestamp, last: e.timestamp, levels: {}});
    p.count += 1;
    if (e.timestamp < p.first) p.first = e.timestamp;
    if (e.timestamp > p.last) p.last = e.timestamp;
    p.levels[level] = (p.levels[level] ?? 0) + 1;
    const subsystem = e.subsystem ? gate(e.subsystem, counts) ?? 'unparsed' : '(none)';
    subsystems[subsystem] = (subsystems[subsystem] ?? 0) + 1;
    if (e.subsystem === ENGINE_SUBSYSTEM) {
      const category = ENGINE_LOG_CATEGORIES.includes(e.category) ? e.category : 'other';
      engine[category] = (engine[category] ?? 0) + 1;
    }
  }
  if (unparsed) counts['log: unparsed lines'] = (counts['log: unparsed lines'] ?? 0) + unparsed;
  return {processes, subsystems, engine, unparsed};
}

// A report's name as the system writes it: `<process>-<date>-<time>[…].<kind>` (or with underscores).
export const REPORT_NAME = /^[\w][\w .-]*[-_]\d{4}-\d{2}-\d{2}-\d{6}(?:[_.][\w.-]*)?\.(ips|crash|hang|spin|diag)$/;
// A report's name as it may be published: gated whole, or, when that is refused, without the part after its time (where
// the system writes the host's name: `<process>_<date>-<time>_<host>.diag`), gated again. -> the name, or null (counted).
export function reportName(name, counts) {
  if (!REPORT_NAME.test(name)) return gate(null, counts);
  if (!refused(name)) return name;
  const [, head, kind] = /^(.*?[-_]\d{4}-\d{2}-\d{2}-\d{6})(?:[_.][\w.-]*)?\.(ips|crash|hang|spin|diag)$/.exec(name);
  return gate(`${head}.${kind}`, counts);
}
// The one .ips body read: an ordinary JSON crash report's.
const IPS_CRASH = 309;
// A code of the report's grammar that also passes the gate: the grammar alone admits a serial number's shape.
const CODE = /^[A-Z][A-Z0-9_ ()]{0,63}$/;
const codeOf = (s, counts) => (typeof s === 'string' && CODE.test(s) ? gate(s, counts) : null);
const numberOf = v => (Number.isSafeInteger(v) ? v : typeof v === 'string' && /^(0x[0-9a-f]+|\d+)$/i.test(v) ? Number(v) : null);
export function parseReport(name, text, counts) {
  const ext = REPORT_NAME.exec(name)?.[1] ?? null;
  const failed = kind => { count(counts, 'report: unparsed'); return {kind, process: null, unparsed: true}; };
  if (ext === 'ips') {
    const [head, ...rest] = String(text).split('\n');
    let header, body;
    try { header = JSON.parse(head); } catch { return failed('ips'); }
    const bugType = /^\d{1,6}$/.test(String(header?.bug_type ?? '')) ? Number(header.bug_type) : null;
    // A stackshot (288), a watchdog (409) or any type not known: its body is not a crash's, and is not read.
    if (bugType !== IPS_CRASH) return {kind: 'ips', bugType, process: typeof (header?.app_name ?? header?.name) === 'string' ? gate(header.app_name ?? header.name, counts) : null, body: 'unsupported'};
    try { body = JSON.parse(rest.join('\n')); } catch { return failed('ips'); }
    const images = Array.isArray(body?.usedImages) ? body.usedImages : [];
    const thread = Array.isArray(body?.threads) ? body.threads.find(t => t?.triggered) ?? body.threads[0] : null;
    return {kind: 'crash', bugType, process: gate(body?.procName ?? header?.app_name ?? '', counts),
      exception: body?.exception ? {type: codeOf(body.exception.type, counts), signal: codeOf(body.exception.signal, counts)} : null,
      termination: body?.termination ? {namespace: codeOf(body.termination.namespace, counts), code: numberOf(body.termination.code)} : null,
      frames: (thread?.frames ?? []).slice(0, STACK_FRAMES).map(f => frameOf(f?.symbol ?? '???', images[f?.imageIndex]?.name ?? '???', f?.symbolLocation ?? null, counts))};
  }
  if (!ext) return failed('unknown');
  const field = key => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim() ?? null;
  const process = /^([^\[]+?)\s*\[\d+\]$/.exec(field('Process') ?? '')?.[1] ?? null;
  const termination = /Namespace (\w+), Code (0x[0-9a-f]+|\d+)/i.exec(field('Termination Reason') ?? '');
  const crashed = ext === 'crash' ? /^Thread \d+ Crashed:.*\n((?:\d+\s+.*\n?)+)/m.exec(text)?.[1] : null;
  const frames = crashed ? crashed.split('\n').map(l => /^\d+\s+(\S+)\s+0x[0-9a-f]+\s+(.+?)(?: \+ (\d+))?$/.exec(l)).filter(Boolean).slice(0, STACK_FRAMES).map(m => frameOf(m[2], m[1], m[3] === undefined ? null : Number(m[3]), counts))
    : parseSpindump(text, {})?.threads[0]?.frames ?? [];
  if (!process && !frames.length) return failed(ext);
  const exceptionType = codeOf(field('Exception Type')?.split(' ')[0], counts);
  return {kind: ext, process: process ? gate(process, counts) : null, exception: exceptionType ? {type: exceptionType, signal: null} : null,
    termination: termination ? {namespace: codeOf(termination[1], counts), code: numberOf(termination[2])} : null, frames};
}

// ---- the publication schema ---------------------------------------------------------------------------------------

// The fixed sentences a capture may carry, and the evidence each sampled process was taken on.
export const SKIPPED = Object.freeze({bound: 'the capture\'s bound was spent', identity: 'identity changed: the pid is no longer the run\'s process', cap: 'larger than the read cap'});
export const EVIDENCE = Object.freeze({
  serve: 'the journal\'s serve: its pid and start time',
  engine: 'the lane\'s approved executable, no probe by its arguments, started after the lane\'s serve',
  host: 'a child of the lane\'s serve, started inside the run',
  descendant: 'a descendant of the lane\'s host, started inside the run',
});
const ROLES = Object.keys(EVIDENCE), TOOLS = ['sample', 'spindump'], KINDS = ['crash', 'hang', 'spin', 'diag', 'ips', 'unknown'], WHERE = ['user', 'system'];
const MAX_LIST = 64, MAX_KEYS = 200;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/;
const int = v => (Number.isSafeInteger(v) ? v : null);
const bool = v => (typeof v === 'boolean' ? v : null);
const oneOf = (v, list) => (list.includes(v) ? v : null);
const matching = (v, re) => (typeof v === 'string' && re.test(v) ? v : null);
// A string of its field's grammar that also passes the gate (its refusal counted): a grammar can admit an identifier's
// shape (an uppercase code a serial number's).
const gated = (v, re, counts) => (matching(v, re) === null ? null : gate(v, counts));
const timeOf = v => (typeof v === 'string' && ISO_TIME.test(v) ? v : Number.isSafeInteger(v) && v > 0 ? v : null);
const textOf = (v, counts) => (typeof v === 'string' ? gate(v, counts) : null);
const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const listOf = (v, f, max = MAX_LIST) => (Array.isArray(v) ? v.slice(0, max).filter(isObject).map(f) : []);
// A map of gated keys (or of `keys` alone) to projected values; a refused key, or a value that does not project, is
// dropped.
function mapOf(v, f, counts, keys = null) {
  const out = {};
  if (!isObject(v)) return out;
  for (const [k, x] of Object.entries(v).slice(0, MAX_KEYS)) {
    const key = keys ? oneOf(k, keys) : gate(k, counts);
    const value = f(x);
    if (key !== null && value !== null) out[key] = value;
  }
  return out;
}
const STATE = /^[A-Za-z<>+]{1,8}$/;
const codeOrNull = (v, counts) => gated(v, CODE, counts);
const frameOut = (f, counts) => ({symbol: textOf(f.symbol, counts), binary: textOf(f.binary, counts), offset: int(f.offset)});
const threadOut = (t, counts) => ({samples: int(t.samples), main: bool(t.main), frames: listOf(t.frames, f => frameOut(f, counts), STACK_FRAMES)});
const skippedOf = v => oneOf(v, Object.values(SKIPPED));
// The device's answer as it may be published, and nothing else: each field of a fixed type, every unknown key at every
// level dropped, every string through the gate (its refusals counted into `counts`), every time an ISO or epoch-ms one.
// The answer's own `unparsed` counts are projected last, so the refusals counted here on the device are among them.
export function projectCapture(a, counts) {
  if (!isObject(a)) return null;
  const log = isObject(a.log) ? a.log : {}, apps = isObject(a.apps) ? a.apps : {};
  const out = {
    hosted: a.hosted === true, at: timeOf(a.at), boundMs: int(a.boundMs), spentMs: int(a.spentMs),
    steps: listOf(a.steps, s => ({name: textOf(s.name, counts), ms: int(s.ms), timedOut: bool(s.timedOut), exit: int(s.exit), groupGone: bool(s.groupGone),
      signal: gated(s.signal, /^SIG[A-Z0-9]{1,10}$/, counts), error: matching(s.error, /^(?:E[A-Z]{2,15}|spawn|unread)$/), skipped: skippedOf(s.skipped), truncated: bool(s.truncated)}), 256),
    processes: listOf(a.processes, p => ({role: oneOf(p.role, ROLES), pid: int(p.pid), name: textOf(p.name, counts), state: matching(p.state, STATE),
      evidence: oneOf(p.evidence, Object.values(EVIDENCE))})),
    stacks: listOf(a.stacks, k => ({role: oneOf(k.role, ROLES), pid: int(k.pid), name: textOf(k.name, counts), tool: oneOf(k.tool, TOOLS), state: matching(k.state, STATE),
      timedOut: bool(k.timedOut), skipped: skippedOf(k.skipped), unread: bool(k.unread), threads: listOf(k.threads, t => threadOut(t, counts), 256)})),
    log: {timedOut: bool(log.timedOut), exit: int(log.exit), truncated: bool(log.truncated),
      processes: mapOf(log.processes, p => (isObject(p) ? {count: int(p.count), first: timeOf(p.first), last: timeOf(p.last), levels: mapOf(p.levels, int, counts, [...LOG_LEVELS, 'other'])} : null), counts),
      subsystems: mapOf(log.subsystems, int, counts), engine: mapOf(log.engine, int, counts, [...ENGINE_LOG_CATEGORIES, 'other']), unparsed: int(log.unparsed)},
    reports: listOf(a.reports, r => ({where: oneOf(r.where, WHERE), name: textOf(r.name, counts), kind: oneOf(r.kind, KINDS), bugType: int(r.bugType), process: textOf(r.process, counts),
      exception: isObject(r.exception) ? {type: codeOrNull(r.exception.type, counts), signal: codeOrNull(r.exception.signal, counts)} : null,
      termination: isObject(r.termination) ? {namespace: codeOrNull(r.termination.namespace, counts), code: int(r.termination.code)} : null,
      frames: listOf(r.frames, f => frameOut(f, counts), STACK_FRAMES), skipped: skippedOf(r.skipped), unread: bool(r.unread), unparsed: bool(r.unparsed), body: oneOf(r.body, ['unsupported'])}), 20),
    apps: {front: matching(textOf(apps.front, counts), /^[\w.-]{1,200}$/), running: mapOf(apps.running, bool, counts)},
  };
  out.unparsed = mapOf(a.unparsed, int, counts);
  return out;
}
