#!/usr/bin/env node
// A speed diagnostic for #663's type_text (ci-kit gate `type-speed`, dispatch only; no verdict): where a type_text's
// time goes once its keys are held to the focused element. On a GitHub-hosted runner after the run's own engine is
// built and approved in a disposable home that is $HOME here, as the focus-anchor gate does (./focus-space-stage.mjs):
//   - TextEdit in front on a document of a few lines, each carrying a marker word: SAMPLES times, select_text of the
//     next marker, get_app_state, type_text of TYPED over the selection (the native matrix's typeText.replace shape);
//   - the Electron fixture's Keys A behind it, filled with the same lines by the page: the same SAMPLES times; then
//     one LONG-character type_text into an empty Keys A (and the same into TextEdit).
// Each type_text: the client's wall time around the call, and its meta's receivedAt, startedAt, endedAt, entered,
// focusSettle and typeReadback. The table is printed to the job log and kept in <dir>/report.json and report.md.
//
//   node scripts/native-matrix/type-speed-hosted.mjs --out <dir>
//
// Exit 0 once every sample ran (whatever it measured), 2 when the stage could not be set.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {plainText} from './focus-space-checks.mjs';
import {answerOf} from './focus-space-device.mjs';
import {engineFor, launchKeylogFixture, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';

const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
export const SAMPLES = 15, LONG = 600, TYPED = 'cua matrix typed';
const marker = i => `mark${String.fromCharCode(97 + i)}word`;
export const DOCUMENT = Array.from({length: SAMPLES}, (_, i) => `line ${i + 1} holds ${marker(i)} for the sample`).join('\n');
const nodesOf = shot => (Array.isArray(shot?.nodes) ? shot.nodes : []);
const field = (shot, role, name) => nodesOf(shot).find(n => n.role === role && (!name || n.title === name || n.description === name)) ?? null;

// One type_text as the table keeps it: the wall time and the meta's phases (ms), the settle and the read-back.
export function rowOf({target, i, step, wallStart, wallEnd, answer, selectMs, observeMs}) {
  const m = answer.meta ?? {}, at = k => (Number.isFinite(m[k]) ? m[k] : null);
  const span = (a, b) => (a !== null && b !== null ? b - a : null);
  return {target, i, step, ok: answer.ok, error: answer.ok ? null : answer.errorName, selectMs, observeMs, wallMs: wallEnd - wallStart,
    toReceivedMs: span(wallStart, at('receivedAt')), receivedToStartMs: span(at('receivedAt'), at('startedAt')), postingMs: span(at('startedAt'), at('endedAt')),
    afterEndMs: span(at('endedAt'), wallEnd), entered: m.entered ?? null, route: m.inputRoute ?? null, focusSettle: m.focusSettle ?? null, typeReadback: m.typeReadback ?? null};
}

const cell = v => (v === null || v === undefined ? '-' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export function render(report) {
  const head = ['target', 'i', 'step', 'ok', 'wallMs', 'toReceived', 'recv→start', 'posting', 'end→return', 'entered', 'route', 'selectMs', 'observeMs', 'focusSettle', 'typeReadback'];
  const lines = [`# type-speed (#663 diagnostic): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [name, s] of Object.entries(report.summary ?? {})) lines.push(`- ${name}: ${JSON.stringify(s)}`);
  lines.push('', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
  for (const r of report.rows ?? []) lines.push(`| ${[r.target, r.i, r.step, r.ok ? 'ok' : r.error, r.wallMs, r.toReceivedMs, r.receivedToStartMs, r.postingMs, r.afterEndMs, r.entered, r.route, r.selectMs, r.observeMs, r.focusSettle, r.typeReadback].map(cell).join(' | ')} |`);
  return `${lines.join('\n')}\n`;
}

const median = values => { const a = values.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
export function summaryOf(rows) {
  const groups = {};
  for (const r of rows) (groups[`${r.target} ${r.step}`] ??= []).push(r);
  return Object.fromEntries(Object.entries(groups).map(([k, rs]) => [k, {n: rs.length, ok: rs.filter(r => r.ok).length,
    medianWallMs: median(rs.map(r => r.wallMs)), medianRecvToStartMs: median(rs.map(r => r.receivedToStartMs)), medianPostingMs: median(rs.map(r => r.postingMs)),
    medianEndToReturnMs: median(rs.map(r => r.afterEndMs)), medianSettleMs: median(rs.map(r => r.focusSettle?.ms)), medianSnapshotMs: median(rs.map(r => r.typeReadback?.snapshotMs))}]));
}

export async function main(argv = process.argv.slice(2)) {
  // --long <n>: long bursts only, n samples of a LONG-character type_text into each app, alternating, each field reset
  // first (TextEdit's document by set_value, the fixture's Keys A by the page), past the settle window.
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, long: {type: 'string'}}});
  const longSamples = values.long === undefined ? null : Number(values.long);
  if (longSamples !== null && !(Number.isInteger(longSamples) && longSamples > 0)) { console.error('--long takes a positive integer'); return 2; }
  if (!values.out) { console.error('usage: type-speed-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the type-speed diagnostic');
  const {scratch, home, report, finish} = stage({name: 'type-speed', issue: 663, out: values.out});
  let engine = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const client = engine.client;
    const fixture = await launchKeylogFixture(scratch);
    typingAidsOff();
    const document = join(scratch, 'matrix.txt');
    fs.writeFileSync(document, `${DOCUMENT}\n`);
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come to the front');
    await sleep(1_500);
    report.rows = [];
    const timed = async fn => { const t0 = Date.now(); const answer = await answerOf(fn); return {answer, ms: Date.now() - t0}; };
    const typeOne = async ({target, i, step, app, text, selectMs = null, observeMs = null}) => {
      const wallStart = Date.now();
      const answer = await answerOf(() => client.execute('type_text', {app, text}));
      const row = rowOf({target, i, step, wallStart, wallEnd: Date.now(), answer, selectMs, observeMs});
      report.rows.push(row);
      process.stdout.write(`${JSON.stringify(row)}\n`);
      return row;
    };
    // select_text of the marker, get_app_state, type_text: the replace shape. `prepare` puts the field in its state.
    const replaceSamples = async ({target, app, role, name, prepare}) => {
      for (let i = 0; i < SAMPLES; i++) {
        await prepare(i);
        await sleep(1_200);  // past the settle window of the sample before
        const shot = (await client.execute('get_app_state', {app, includeScreenshot: false})).result;
        const area = field(shot, role, name);
        if (!area) throw new Error(`${target}: the observation shows no ${role}${name ? ` named ${name}` : ''}`);
        const select = await timed(() => client.execute('select_text', {app, element: area.token, text: marker(i)}, {lineage: shot.lineage}));
        const observe = await timed(() => client.execute('get_app_state', {app, includeScreenshot: false}));
        if (!select.answer.ok) process.stdout.write(`${target} ${i}: select_text answered ${select.answer.errorName}: ${select.answer.message}\n`);
        await typeOne({target, i, step: 'replace', app, text: TYPED, selectMs: select.ms, observeMs: observe.ms});
      }
    };
    if (longSamples !== null) {
      for (let i = 0; i < longSamples; i++) {
        await fixture.control('reset', {focus: 'keysA'});
        await sleep(1_200);
        await typeOne({target: 'Electron', i, step: `long ${LONG}`, app: fixture.app, text: plainText(LONG)});
        const shot = (await client.execute('get_app_state', {app: TEXTEDIT_APP, includeScreenshot: false})).result;
        const area = field(shot, 'AXTextArea');
        if (!area) throw new Error('TextEdit: the observation shows no AXTextArea');
        const reset = await answerOf(() => client.execute('set_value', {app: TEXTEDIT_APP, element: area.token, value: `${DOCUMENT}\n`}, {lineage: shot.lineage}));
        if (!reset.ok) process.stdout.write(`TextEdit ${i}: set_value answered ${reset.errorName}: ${reset.message}\n`);
        await sleep(1_200);
        await typeOne({target: 'TextEdit', i, step: `long ${LONG}`, app: TEXTEDIT_APP, text: plainText(LONG)});
      }
      report.summary = summaryOf(report.rows);
      return finish(0, render);
    }
    await replaceSamples({target: 'TextEdit', app: TEXTEDIT_APP, role: 'AXTextArea', prepare: async () => {}});
    await replaceSamples({target: 'Electron', app: fixture.app, role: 'AXTextArea', name: 'Keys A', prepare: async () => { await fixture.control('reset', {focus: 'keysA', fill: DOCUMENT}); }});
    await fixture.control('reset', {focus: 'keysA'});
    await sleep(1_200);
    await typeOne({target: 'Electron', i: 0, step: `long ${LONG}`, app: fixture.app, text: plainText(LONG)});
    await sleep(1_200);
    await typeOne({target: 'TextEdit', i: 0, step: `long ${LONG}`, app: TEXTEDIT_APP, text: plainText(LONG)});
    report.summary = summaryOf(report.rows);
    return finish(0, render);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    report.summary = summaryOf(report.rows ?? []);
    return finish(2, render);
  } finally {
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
