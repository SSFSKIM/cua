// What a stopped lane's capture publishes (ruling 1282 (2)): parsed, allowlisted fields, never a sampler's, the log's
// or a report's text, since the sitting directory is uploaded as a public artifact even when the job fails. The device
// parses (./stop-capture.mjs) and sends only these; the controller passes them through the same gate again
// (./stop-capture-run.mjs).
//   a stack    each thread's heaviest path (the first child at every depth, as `sample` and spindump order them by
//              count), its innermost STACK_FRAMES frames as {symbol, binary basename, offset}; the thread's sample count
//              and whether it is the main thread. No path, no address, no thread or queue name.
//   the log    `log show --style ndjson` counted: per process (its executable's basename) the lines, the first and last
//              times and the lines by level; per subsystem the lines; for cua's engine subsystem alone the lines by
//              category and format string (static text in the engine's source, never a message).
//   a report   its kind (crash, hang, spin, diag, jetsam), process name, exception type and signal, termination
//              namespace and code, and the crashed (or first) thread's frames. Only a known report name.
// Every string passes `gate`: short printable ASCII with no path, no address of a person or machine, no token shape and
// none of the matrix's own strings; what fails it, or does not parse, is counted (`counts`), never kept.
import {textEditDocument} from '../repl-parity/scenes-mac.mjs';
import {TOKEN_PATTERNS} from '../accept/lib.mjs';
import {PASTED, TYPED, WARM_UP_TEXT} from './plan.mjs';
import {MID_SWITCH, UNICODE_STRINGS} from './unicode-plan.mjs';

export const STACK_FRAMES = 12;
export const ENGINE_SUBSYSTEM = 'io.github.ssfskim.cua.engine';
// The strings the matrix types, pastes or opens: never published, wherever they would appear. Read at the first gate,
// not at load: the plans' modules import the run's, which may import this one before they are evaluated.
let matrixStrings = null;
export const matrixStringsOf = () => (matrixStrings ??= Object.freeze([...new Set([...textEditDocument().lines, textEditDocument().name, TYPED, PASTED, MID_SWITCH.text, WARM_UP_TEXT,
  'cua matrix set', ...UNICODE_STRINGS.flatMap(s => s.text.split('\n'))])].filter(s => s.length >= 4)));
const count = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
const PERSONAL = [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i, /\.ts\.net\b/i, /\b(?!127\.0\.0\.1\b)(?!0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b/, ...TOKEN_PATTERNS];
const refused = (s, {slash}) => typeof s !== 'string' || !s.length || s.length > 200 || !/^[\x20-\x7e]+$/.test(s) || (!slash && s.includes('/')) || /\/Users\//.test(s)
  || PERSONAL.some(re => re.test(s)) || matrixStringsOf().some(m => s.includes(m));
// `s` when it may be published, else null (counted). `slash`: a format string's, which may name a path separator.
export function gate(s, counts, {slash = false} = {}) {
  if (refused(s, {slash})) { count(counts, 'gate: refused'); return null; }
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

// `log show --style ndjson`'s lines counted. -> {processes, subsystems, engineFormats, unparsed}.
const basename = path => String(path).split('/').at(-1);
export function logCounts(text, counts) {
  const processes = {}, subsystems = {}, engineFormats = {};
  let unparsed = 0;
  for (const line of String(text).split('\n')) {
    if (!line.trim() || /^\s*(Filtering the log|Timestamp|Skipping)/.test(line)) continue;
    let e;
    try { e = JSON.parse(line); } catch { unparsed += 1; continue; }
    if (!e || typeof e !== 'object' || typeof e.timestamp !== 'string') { unparsed += 1; continue; }
    const name = gate(basename(e.processImagePath ?? ''), counts) ?? 'unparsed', level = gate(e.messageType ?? '', counts) ?? 'unparsed';
    const p = (processes[name] ??= {count: 0, first: e.timestamp, last: e.timestamp, levels: {}});
    p.count += 1;
    if (e.timestamp < p.first) p.first = e.timestamp;
    if (e.timestamp > p.last) p.last = e.timestamp;
    p.levels[level] = (p.levels[level] ?? 0) + 1;
    const subsystem = e.subsystem ? gate(e.subsystem, counts) ?? 'unparsed' : '(none)';
    subsystems[subsystem] = (subsystems[subsystem] ?? 0) + 1;
    if (e.subsystem === ENGINE_SUBSYSTEM) {
      const key = `${gate(e.category ?? '', counts) ?? 'unparsed'}: ${gate(e.formatString ?? '', counts, {slash: true}) ?? 'unparsed'}`;
      engineFormats[key] = (engineFormats[key] ?? 0) + 1;
    }
  }
  if (unparsed) counts['log: unparsed lines'] = (counts['log: unparsed lines'] ?? 0) + unparsed;
  return {processes, subsystems, engineFormats, unparsed};
}

// A report's name as the system writes it: `<process>-<date>-<time>[…].<kind>` (or with underscores).
export const REPORT_NAME = /^[\w][\w .-]*[-_]\d{4}-\d{2}-\d{2}-\d{6}(?:[_.][\w.-]*)?\.(ips|crash|hang|spin|diag)$/;
const IPS_KIND = {309: 'crash', 109: 'crash', 298: 'jetsam', 288: 'spin', 409: 'hang'};
const CODE = /^[A-Z][A-Z0-9_ ()]{0,63}$/;
const codeOf = s => (typeof s === 'string' && CODE.test(s) ? s : null);
const numberOf = v => (Number.isSafeInteger(v) ? v : typeof v === 'string' && /^(0x[0-9a-f]+|\d+)$/i.test(v) ? Number(v) : null);
export function parseReport(name, text, counts) {
  const ext = REPORT_NAME.exec(name)?.[1] ?? null;
  const failed = kind => { count(counts, 'report: unparsed'); return {kind, process: null, unparsed: true}; };
  if (ext === 'ips') {
    const [head, ...rest] = String(text).split('\n');
    let header, body;
    try { header = JSON.parse(head); body = JSON.parse(rest.join('\n')); } catch { return failed('ips'); }
    const images = Array.isArray(body?.usedImages) ? body.usedImages : [];
    const thread = Array.isArray(body?.threads) ? body.threads.find(t => t?.triggered) ?? body.threads[0] : null;
    return {kind: IPS_KIND[Number(header?.bug_type)] ?? (/^JetsamEvent/.test(name) ? 'jetsam' : 'ips'), process: gate(body?.procName ?? header?.app_name ?? '', counts),
      exception: body?.exception ? {type: codeOf(body.exception.type), signal: codeOf(body.exception.signal)} : null,
      termination: body?.termination ? {namespace: codeOf(body.termination.namespace), code: numberOf(body.termination.code)} : null,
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
  return {kind: ext, process: process ? gate(process, counts) : null, exception: codeOf(field('Exception Type')?.split(' ')[0]) ? {type: codeOf(field('Exception Type').split(' ')[0]), signal: null} : null,
    termination: termination ? {namespace: codeOf(termination[1]), code: numberOf(termination[2])} : null, frames};
}
