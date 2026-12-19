#!/usr/bin/env node
// #716's type_text rows on #214's stage (./select-text-hosted.mjs: its loopback page, Chrome for Testing, the Electron
// fixture, Safari, the person's TextEdit as the cover), on a GitHub-hosted macOS runner (ci-kit gate `type-rich`,
// dispatch only, through ./type-rich-gate.sh), after an engine is built and approved in a disposable home that is $HOME.
//
// type_text's read-back compares the field's AXValue with what it held before, its AXSelectedTextRange replaced by the
// text. Chromium's rich text counts that range in units its value does not (no unit for a block break or an inline
// image, which AXValue shows as line breaks), and Safari's in units of its own: past the first block both answered
// typeUnconfirmed over text typed exactly (#214's fallback gate, runs 49988018867 and 50046734893).
//
//   probe   every way each lane's rich text tells where its selection lies (./select-text-ax.swift `caret`), at the
//           places the page sets its DOM selection, before and after a type_text: the reading the fix is built on.
//
//   node scripts/native-matrix/type-rich-hosted.mjs probe --out <dir>
// Writes <dir>/report.json and report.md (printed to the job log too). Exit 0 PASS, 1 FAIL, 2 the stage failed.
import * as fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {sleep, stage, stopEngine} from './focus-space-stage.mjs';
import {TARGETS, answerOf, laneFront, launchLane, personsTextEdit, quitLane, setStage} from './select-text-hosted.mjs';

export const MARKER = 'XQ';
const end = want => ({want, edge: 'end'}), start = want => ({want, edge: 'start'});
// The probe's places in the document both editors hold (a caret where `to` is not given), each named by text, each edge
// at a character: a place at a block break is the end of the block before it or the start of the one after, as named.
export const PROBE_PLACES = Object.freeze([
  {id: 'firstMid', from: end('Quarterly')},
  {id: 'firstEnd', from: end('Quarterly plan')},
  {id: 'secondStart', from: start('We keep')},
  {id: 'laterMid', from: end('no new')},
  {id: 'blockEnd', from: end('flat.')},
  {id: 'blockStart', from: start('Then')},
  {id: 'listMid', from: end('First item')},
  {id: 'listEnd', from: end('alpha step')},
  {id: 'listStart', from: start('beta step')},
  {id: 'beforeImage', from: end('Logo ')},
  {id: 'afterImage', from: start(' after image')},
  {id: 'afterBr', from: start('line two')},
  {id: 'afterSurrogate', from: end('\u{1F44D}\u{1F3FD}')},
  {id: 'docEnd', from: end('ends here.')},
  {id: 'selMid', from: start('italic'), to: end('italic')},
  {id: 'selToEnd', from: start('beta step'), to: end('beta step')},
  {id: 'selFromBreak', from: end('flat.'), to: end('Then')},
  {id: 'selAcross', from: start('budget'), to: end('Then we')},
  {id: 'returnTyped', from: end('no new'), text: 'X\nQ'},
]);
export const PROBE_LANES = Object.freeze(['chrome', 'electron', 'safari']);

const brief = a => (a ? (a.ok ? 'ok' : a.errorName ?? 'error') : '-');

async function probeRow(s, lane, row) {
  const control = (op, args = {}) => s.server.control(lane.label, op, {which: row.target, ...args});
  const locator = TARGETS[row.target].locator;
  try {
    await control('reset');
    await sleep(300);
    await laneFront(lane);
    row.selected = await control('select', {from: row.place.from, to: row.place.to ?? row.place.from});
    if (row.selected?.error) throw new Error(`the page could not select: ${row.selected.error}`);
    await sleep(250);
    row.dom = (await control('state'))?.serial ?? null;
    row.before = s.axCall(['caret', lane.pid, locator]);
    const t0 = Date.now();
    row.type = await answerOf(() => s.client.execute('type_text', {app: lane.path, text: row.place.text ?? MARKER}));
    row.wallMs = Date.now() - t0;
    await sleep(300);
    row.after = s.axCall(['caret', lane.pid, locator]);
    const typed = await control('state');
    row.typed = typed?.serial ? {text: typed.serial.text, start: typed.serial.start, end: typed.serial.end} : null;
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
  }
  return row;
}

// One JSON line per row: everything the fix's design reads, the values whole.
const logProbe = r => process.stdout.write(`${JSON.stringify({probe: true, lane: r.lane, target: r.target, id: r.place.id, dom: r.dom ? [r.dom.start, r.dom.end, r.dom.inside] : null,
  type: brief(r.type), readback: r.type?.meta?.typeReadback ?? null, message: r.type?.message ? r.type.message.slice(0, 700) : null, wallMs: r.wallMs ?? null,
  before: r.before ?? null, after: r.after ? {selectedRange: r.after.selectedRange ?? null, value: r.after.value ?? null, ranged: r.after.ranged ?? null,
    markerLength: r.after.markerLength ?? null, prefixLength: r.after.prefixLength ?? null, prefixTextLength: r.after.prefixTextLength ?? null} : null,
  domTyped: r.typed ?? null, domRest: r.dom?.text ?? null, problem: r.problem ?? null})}\n`);

async function probe(s, scratch, person, report) {
  report.rows = [];
  report.lanes = {};
  for (const label of PROBE_LANES) {
    const record = report.lanes[label] = {};
    let lane = null;
    try {
      lane = await launchLane(label, s, scratch, person);
      lane.front = true;
      Object.assign(record, {warm: lane.warm ?? null, pm: lane.pm ?? null, pmError: lane.pmError ?? null});
      for (const target of ['pm', 'ce']) {
        for (const place of PROBE_PLACES) {
          const row = await probeRow(s, lane, {lane: label, target, place});
          report.rows.push(row);
          logProbe(row);
        }
      }
      record.done = true;
    } catch (error) {
      record.problem = String(error.message).slice(0, 300);
    } finally {
      if (lane) await quitLane(lane);
    }
  }
}

const q = v => (v === null || v === undefined ? '-' : JSON.stringify(v).replace(/[\u00A0\u2028\u2029\uFFFC]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
export function render(report) {
  const lines = [`# type-rich (#716) ${report.mode}: ${report.result}`, ''];
  for (const [k, v] of Object.entries(report.versions ?? {})) lines.push(`- ${k}: ${q(v)}`);
  if (report.engine) lines.push(`- engine: ${report.engine.engineVersion} build ${String(report.engine.build).slice(0, 12)}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [lane, r] of Object.entries(report.lanes ?? {})) lines.push(`- ${lane}: ${JSON.stringify(r)}`);
  if (report.mode === 'probe') {
    lines.push('', '| lane | target | place | DOM | AXSelectedTextRange | marker prefix (length / text) | leaf | type_text | expected/actual |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of report.rows ?? []) {
      const b = r.before ?? {};
      lines.push(`| ${r.lane} | ${r.target} | ${r.place.id} | ${q(r.dom ? [r.dom.start, r.dom.end] : null)} | ${q(b.selectedRange)} | ${q(b.prefixLength)} / ${q(b.prefixTextLength)} ${q(b.prefixTail)} | ${q(b.leaf?.value)} | ${brief(r.type)} ${q(r.type?.meta?.typeReadback?.reason)} | ${q(r.type?.meta?.typeReadback?.expectedLength)}/${q(r.type?.meta?.typeReadback?.actualLength)} |`);
    }
    for (const r of (report.rows ?? []).filter(x => x.problem)) lines.push(`- ${r.lane} ${r.target} ${r.place.id}: ${r.problem}`);
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {out: {type: 'string'}}});
  const mode = positionals[0];
  if (!['probe'].includes(mode) || !values.out) { console.error('usage: type-rich-hosted.mjs probe --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the type-rich gate');
  const {scratch, home, report, finish} = stage({name: `type-rich-${mode}`, issue: 716, out: values.out});
  report.mode = mode;
  let s = null;
  try {
    s = await setStage(home, report, scratch);
    const person = await personsTextEdit(home);
    const t0 = Date.now();
    await probe(s, scratch, person, report);
    report.elapsedMs = Date.now() - t0;
    return finish(0, render);
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 900);
    return finish(2, render);
  } finally {
    try { s?.engine.client.close(); } catch {}
    stopEngine();
    try { await s?.server.close(); } catch {}
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
