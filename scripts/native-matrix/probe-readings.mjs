// Ruling 1292's probe readings (#117 M5): in 46204340204 both engines' TextEdit rows ran slower than in 46165236186 on
// the same build and image, after the warm-up's typing into TextEdit. So each lane reads TextEdit's state at two points,
// from the harness's own device helper (./matrix-device.mjs readings, ./panel-ax.swift readings), never the engine under
// test: just before its first judged row (row 0, after the warm-up and its put-back) and, in the speed-extra cell, just
// before its first TextEdit row. Recorded on the lane's record (meta.probeReadings), listed in the report beside the
// rows, never judged.
//
// What each reading can and cannot read:
//   elements     the scene window's Accessibility tree, as an element count (breadth first, at most 5000 elements and
//                40 levels: `capped` when it stopped at 5000)
//   valueMs      one read of the document's AXValue, timed in ms on the device, with its length in UTF-16 units
//   undo         the undo count is not readable (UNDO_COUNT); Edit > Undo's item instead, by fixed codes: undo or
//                cantUndo, its action name if TextEdit's (Typing, Paste, ...) and whether it is enabled, as
//                Accessibility reads it without opening the menu (AppKit validates a menu item when it updates the
//                menu, so it may lag the document)
//   engine       the engine's observer and latch state: not exposed (ENGINE_STATE), so not read
import {FIELD_WHY} from './matrix-device.mjs';
import {device, Stop} from './steps.mjs';

export const PROBE_POINTS = Object.freeze({rowZero: 'row 0', speedExtra: 'speed-extra textedit'});
export const UNDO_COUNT = 'not readable: Accessibility exposes no undo count (the undo manager\'s levels are the app\'s own); Edit > Undo\'s title and enabled state stand for it';
// Checked against the engine's source and its probe (native/engine/Sources/Engine/main.swift's --probe modes, the
// engine methods) and the vendor runtime's methods: nothing reports either.
export const ENGINE_STATE = Object.freeze({
  cua: 'not exposed: no cua-engine --probe mode (input-source, keystroke, focus, text-view, window-frame, watch-activations, cursor) and no engine method reports its observers or its typing latch; the latch shows only per call, in a typeText reply\'s cua/typeReadback',
  vendor: 'not exposed: no method of the vendor runtime reports an observer or latch state',
});
export const OFF_HOSTED_READINGS = 'off a GitHub-hosted runner the harness\'s AX helper refuses (rulings 1188, 1292): nothing read';
const UNDO_ITEMS = ['undo', 'cantUndo'];
const numberOr = v => (Number.isFinite(v) ? v : null);

// The device's answer as the record keeps it: numbers, booleans and fixed codes. -> {read, elements, capped, valueMs,
// valueLength, undo} | {read: false, why}.
export function publicReading(a) {
  if (a?.read !== true) return {read: false, why: FIELD_WHY.includes(a?.why) ? a.why : 'other'};
  const u = a.undo ?? {};
  return {read: true, elements: Number.isSafeInteger(a.elements) ? a.elements : null, capped: typeof a.capped === 'boolean' ? a.capped : null,
    valueMs: numberOr(a.valueMs), valueLength: Number.isSafeInteger(a.valueLength) ? a.valueLength : null,
    undo: {item: UNDO_ITEMS.includes(u.item) ? u.item : null, action: typeof u.action === 'string' && /^[A-Za-z ]{1,40}$/.test(u.action) ? u.action : null,
      enabled: typeof u.enabled === 'boolean' ? u.enabled : null}};
}

// One reading at `point`, when the run brought TextEdit up: on the lane's record, with what it cannot read. A command
// that threw is recorded by its exit code alone; a Stop is the run's.
export function takeProbeReading(ctx, point) {
  if (!ctx.records.textedit) return null;
  const list = (ctx.meta.probeReadings ??= {undoCount: UNDO_COUNT, engineState: ENGINE_STATE[ctx.engine] ?? ENGINE_STATE.vendor, points: []}).points;
  let reading;
  if (ctx.meta.hosted !== true) reading = {read: false, skipped: OFF_HOSTED_READINGS};
  else {
    try { reading = publicReading(device(ctx, ['readings', '--scene', 'textedit'])); } catch (error) {
      if (error instanceof Stop) throw error;
      reading = {read: false, why: 'command-failed', ...(Number.isSafeInteger(error?.status) ? {exitCode: error.status} : {})};
    }
  }
  const entry = {point, scene: 'textedit', ...reading};
  list.push(entry);
  return entry;
}

// ---- the report ---------------------------------------------------------------------------------------------------------

const LANES = ['vendor', 'cua'];
const SOURCES = ['full', 'proof', 'rerun', 'speed-extra'];
const jobOfMeta = meta => (meta?.runner?.run?.id ? {runId: meta.runner.run.id, attempt: meta.runner.run.attempt ?? null} : null);
const laneOf = laneOrder => (laneOrder?.position === 1 ? 'first' : laneOrder?.position === 2 ? 'second' : null);

// `full`: [{result}] of the full runs as combined (a filtered rerun's readings carried as meta.probeReadingsOfReruns,
// ./combine.mjs), or a proof run's filtered runs (ruling 1248: its runs judged, labelled `proof` with their job);
// `speedExtra`: [{result}] of the speed-extra cell's records. -> {rows: [{engine, run, source, job,
// lane, point, ...reading}], notes: {undoCount, engineState: {cua, vendor}}}.
export function probeReadingsOf(full, speedExtra = []) {
  const rows = [];
  const add = (engine, run, source, readings, laneOrder, job) => {
    for (const p of Array.isArray(readings?.points) ? readings.points : []) rows.push({engine, run: run ?? null, source, job, lane: laneOf(laneOrder), ...p});
  };
  for (const {result} of full) {
    const engine = result.lanes?.[0]?.engine, meta = result.meta ?? {};
    if (!LANES.includes(engine)) continue;
    add(engine, meta.run, meta.planId === 'filtered' ? 'proof' : 'full', meta.probeReadings, meta.laneOrder, jobOfMeta(meta));
    for (const r of Array.isArray(meta.probeReadingsOfReruns) ? meta.probeReadingsOfReruns : []) {
      if (r?.engine === engine) add(engine, meta.run, 'rerun', r.readings, r.laneOrder, {runId: r.runId ?? null, attempt: r.attempt ?? null});
    }
  }
  for (const {result} of speedExtra) {
    const engine = result.lanes?.[0]?.engine, meta = result.meta ?? {};
    if (LANES.includes(engine)) add(engine, meta.run, 'speed-extra', meta.probeReadings, meta.laneOrder, jobOfMeta(meta));
  }
  rows.sort((a, b) => (a.run ?? 0) - (b.run ?? 0) || SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source)
    || String(a.job?.runId ?? '').localeCompare(String(b.job?.runId ?? '')) || LANES.indexOf(a.engine) - LANES.indexOf(b.engine));
  return {rows, notes: {undoCount: UNDO_COUNT, engineState: ENGINE_STATE}};
}

const cellOf = text => String(text).replace(/\|/g, '\\|');
const jobText = (source, job) => {
  const name = source === 'full' ? 'full run' : source === 'proof' ? 'proof run' : source === 'rerun' ? 'filtered rerun' : source;
  return source !== 'full' && job?.runId ? `${name} (job ${job.runId}, attempt ${job.attempt ?? '?'})` : name;
};
const undoText = u => (!u?.item ? 'unread' : `${u.item === 'cantUndo' ? 'Can\'t Undo' : `Undo${u.action ? ` ${u.action}` : ''}`}${u.enabled === true ? ', enabled' : u.enabled === false ? ', disabled' : ''}`);
const elementsText = r => (r.elements === null ? 'unread' : `${r.elements}${r.capped ? ' (capped)' : ''}`);
const valueText = r => (r.valueMs === null ? 'unread' : `${r.valueMs} ms (${r.valueLength ?? '?'} units)`);

// The section, nothing when no lane recorded a reading. -> [line].
export function renderProbeReadings(p) {
  if (!p?.rows.length) return [];
  return ['## Probe readings (ruling 1292)', '',
    'TextEdit\'s state as each lane met it, read by the harness\'s own Accessibility helper, never the engine under test: at row 0 (after the warm-up and its put-back) '
      + 'and, in the speed-extra cell, just before its first TextEdit row. Recorded, never judged.', '',
    `- Undo count: ${p.notes.undoCount}.`,
    `- Engine observer and latch state: cua ${p.notes.engineState.cua}; vendor ${p.notes.engineState.vendor}.`, '',
    '| engine | run | job | lane | at | AX elements | AXValue read | Edit > Undo |', '|---|---|---|---|---|---|---|---|',
    ...p.rows.map(r => `| ${r.engine} | ${r.run ?? '-'} | ${cellOf(jobText(r.source, r.job))} | ${r.lane ?? '-'} | ${r.point} | ${r.read ? elementsText(r) : cellOf(r.skipped ?? `not read (\`${r.why ?? 'other'}\`)`)} | ${r.read ? valueText(r) : '-'} | ${r.read ? cellOf(undoText(r.undo)) : '-'} |`), ''];
}
