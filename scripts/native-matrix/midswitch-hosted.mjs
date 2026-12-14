#!/usr/bin/env node
// SPIKE for #186 (branch spike/186-midswitch; ci-kit gate `midswitch-186`, dispatch only; no verdict, never merged):
// what the field holds when the input source changes in the middle of a keyed type_text, against what the engine had
// posted when its source check saw the switch. On a GitHub-hosted runner after the run's own engine is built and
// approved in a disposable home that is $HOME here (as type-speed's stage), ABC and Korean 2-Set enabled through
// TISEnableInputSource (../hosted-sittings/input-sources.mjs, ruling 1189):
//   - phases: TextEdit (the system's typing aids as the image has them), the Electron fixture's Keys A, a Chrome for
//     Testing textarea, then TextEdit again with inline prediction off (relaunched): each SAMPLES times, the field emptied
//     and focused with the app in front under ABC, the native matrix's 1079-character mid-switch text typed by the
//     engine, and the probe's switch to Korean 2-Set scheduled 250-1250 ms after the call; the field read after a 1 s
//     settle (Korean still selected) and again after ABC is selected back;
//   - a prediction probe per phase: a short prefix typed (no switch), a 1.2 s wait, the switch, the field read before
//     and after, so a completion the switch commits shows as text the engine never typed.
// The engine's answer carries main's #616 contract (no number after a key down) and, on this branch only, its
// `stopPosted` diagnostic: the units sent whole, the units whose key down went out, the last event kind posted, the time
// the check saw the switch. report.json and report.md in --out.
//
//   node scripts/native-matrix/midswitch-hosted.mjs --out <dir> [--samples <n>]
import {execFileSync, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {enableInputSources} from '../hosted-sittings/input-sources.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {FIXTURE_BUNDLE_ID} from './fixtures/electron-fixture.mjs';
import {engineFor, launchKeylogFixture, sleep, stage, stopEngine, waitFor} from './focus-space-stage.mjs';
import {awaitProbe, launchProbe} from './live-device.mjs';
import {ABC, KOREAN_2SET, MID_SWITCH} from './unicode-plan.mjs';

const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
export const TEXT = MID_SWITCH.text;
const PREFIXES = ['The quick brown fox ju', 'The quick brown fox jumps over the la', 'Thank you very mu', 'See you tomor', 'Good morn', 'I will call you back in a few min'];
const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 800, height: 600});
const CHROME_KEEP_RUNNING = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-search-engine-choice-screen'];

const PAGE = `<!doctype html><html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>cua midswitch 186</title></head>
<body><textarea id="field" rows="12" cols="90" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Field"></textarea>
<script>
const f = document.getElementById('field');
let seq = 0;
const send = e => fetch('/event', {method: 'POST', body: JSON.stringify({seq: seq++, at: Date.now(), ...e})}).catch(() => {});
f.addEventListener('keydown', e => send({type: 'keydown', key: e.key.length <= 12 ? e.key : 'long', isComposing: e.isComposing, keyCode: e.keyCode}));
for (const t of ['compositionstart', 'compositionupdate', 'compositionend']) f.addEventListener(t, e => send({type: t, data: e.data}));
f.addEventListener('input', e => send({type: 'input', inputType: e.inputType, data: e.data, isComposing: e.isComposing, length: f.value.length}));
async function poll() {
  try {
    const r = await fetch('/cmd');
    if (r.status === 200) {
      const c = await r.json();
      if (c.op === 'reset') { f.value = ''; f.focus(); }
      send({type: 'control', id: c.id, op: c.op, value: f.value, active: document.activeElement === f, hasFocus: document.hasFocus()});
    }
  } catch {}
  setTimeout(poll, 50);
}
window.addEventListener('load', () => { f.focus(); send({type: 'load'}); poll(); });
</script></body></html>`;

// The Chrome page's loopback server: the page, a one-command mailbox it polls, and every event it posts.
async function pageServer() {
  const events = [];
  let pending = null, next = 0;
  const server = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      return response.end(PAGE);
    }
    if (request.method === 'GET' && request.url === '/cmd') {
      if (!pending) { response.writeHead(204); return response.end(); }
      const command = pending; pending = null;
      response.writeHead(200, {'content-type': 'application/json'});
      return response.end(JSON.stringify(command));
    }
    if (request.method === 'POST' && request.url === '/event') {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 65_536) body += chunk; });
      request.on('end', () => { try { events.push({...JSON.parse(body), receivedAt: Date.now()}); } catch {} response.writeHead(204); response.end(); });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const control = async op => {
    const id = `c${next++}`;
    pending = {id, op};
    return waitFor(() => events.find(e => e.type === 'control' && e.id === id), `the Chrome page did not answer control ${op}`, 5_000);
  };
  return {url: `http://127.0.0.1:${server.address().port}/`, events, control, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); })};
}

// An engine answer with its whole meta (value-free but for the harness's own text).
async function answerOf(fn) {
  try {
    const {result} = await fn();
    return {ok: true, meta: result?.meta ?? null};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 400), meta: error?.meta ?? null};
  }
}

const readDefault = (domain, key) => {
  const r = spawnSync('/usr/bin/defaults', ['read', domain, key], {encoding: 'utf8', timeout: 15_000});
  return r.status === 0 ? r.stdout.trim() : null;
};

// How a field's value stands against the text: its length, whether it is the text's prefix, and where it first differs.
export function againstText(value, text = TEXT) {
  if (typeof value !== 'string') return {length: null, prefix: null};
  let i = 0;
  while (i < value.length && i < text.length && value[i] === text[i]) i++;
  const prefix = i === value.length;
  return {length: value.length, prefix, ...(prefix ? {} : {firstDiff: i, tail: JSON.stringify(value.slice(Math.max(0, i - 8), i + 24))})};
}

const histogram = values => values.reduce((h, v) => { const k = String(v); h[k] = (h[k] ?? 0) + 1; return h; }, {});
export function summaryOf(rows) {
  const out = {};
  const phases = [...new Set(rows.map(r => r.phase))];
  for (const phase of phases) {
    const rs = rows.filter(r => r.phase === phase && r.kind === 'midswitch');
    const stopped = rs.filter(r => r.answer.errorName === 'inputSourceChanged');
    const keyed = stopped.filter(r => r.stop && r.stop.keyDowns > 0);
    const at = (r, k) => r.read1?.length - r.stop?.[k];
    out[phase] = {
      samples: rs.length, stopped: stopped.length, finished: rs.filter(r => r.answer.ok).length, other: rs.filter(r => !r.answer.ok && r.answer.errorName !== 'inputSourceChanged').map(r => r.answer.errorName),
      answers: histogram(stopped.map(r => (r.answer.meta?.enteredRange ? 'none{0,total}' : r.answer.meta?.entered === 0 ? `zero${r.answer.meta?.beforeInput ? '+beforeInput' : ''}` : `count:${r.answer.meta?.entered}`))),
      fieldPrefix: histogram(keyed.map(r => r.read1?.prefix)),
      fieldMinusWhole: histogram(keyed.map(r => at(r, 'whole'))),
      fieldMinusKeyDowns: histogram(keyed.map(r => at(r, 'keyDowns'))),
      lastKind: histogram(keyed.map(r => r.stop.lastKind)),
      midUnitFieldMinusWhole: histogram(keyed.filter(r => r.stop.midUnit).map(r => at(r, 'whole'))),
      boundaryFieldMinusWhole: histogram(keyed.filter(r => !r.stop.midUnit).map(r => at(r, 'whole'))),
      changedAfterAbc: histogram(keyed.map(r => (r.read2?.length ?? null) - (r.read1?.length ?? null))),
      seenLatencyMs: keyed.map(r => r.seenLatencyMs).filter(Number.isFinite).sort((a, b) => a - b),
      ...(keyed.some(r => r.delivered) ? {deliveredMinusKeyDowns: histogram(keyed.filter(r => r.delivered).map(r => r.delivered.keyDowns - r.stop.keyDowns)),
        processKeys: histogram(keyed.filter(r => r.delivered).map(r => r.delivered.process)), compositions: histogram(keyed.filter(r => r.delivered).map(r => r.delivered.compositions ?? 0))} : {}),
    };
    const ps = rows.filter(r => r.phase === phase && r.kind === 'predict');
    out[`${phase} predict`] = ps.map(r => ({prefix: r.prefix, typed: r.answer.ok ? 'ok' : r.answer.errorName, before: r.before?.length, afterSwitch: r.read1?.length, afterAbc: r.read2?.length,
      ...(r.read1?.length > r.prefix.length ? {added: r.added} : {})}));
  }
  return out;
}

const cell = v => (v === null || v === undefined ? '-' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export function render(report) {
  const lines = [`# midswitch-186 (spike, no verdict): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`,
    `- inline prediction default: ${cell(report.typingAids?.inlinePrediction)}; text completion: ${cell(report.typingAids?.textCompletion)}`, `- input sources missing: ${cell(report.inputSources?.missing)}`];
  if (report.chrome) lines.push(`- Chrome for Testing ${report.chrome.version}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [name, s] of Object.entries(report.summary ?? {})) lines.push(`- ${name}: ${JSON.stringify(s)}`);
  const head = ['phase', 'i', 'preMs', 'answer', 'entered/range', 'whole', 'keyDowns', 'lastKind', 'field1', 'prefix1', 'field2', 'seenMs', 'delivered', 'route'];
  lines.push('', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
  for (const r of (report.rows ?? []).filter(x => x.kind === 'midswitch')) {
    const m = r.answer.meta ?? {};
    lines.push(`| ${[r.phase, r.i, r.preMs, r.answer.ok ? 'ok' : r.answer.errorName, m.enteredRange ?? m.entered, r.stop?.whole, r.stop?.keyDowns, r.stop?.lastKind, r.read1?.length,
      r.read1?.prefix === false ? `NO ${r.read1.tail}` : r.read1?.prefix, r.read2?.length, r.seenLatencyMs, r.delivered, m.inputRoute].map(cell).join(' | ')} |`);
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, samples: {type: 'string'}}});
  if (!values.out) { console.error('usage: midswitch-hosted.mjs --out <dir> [--samples <n>]'); return 2; }
  const samples = values.samples === undefined ? 20 : Number(values.samples);
  assertGithubHosted(process.env, process.platform, 'the midswitch-186 spike cell');
  const {scratch, home, report, finish} = stage({name: 'midswitch-186', issue: 186, out: values.out});
  let engine = null, server = null;
  report.rows = [];
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const client = engine.client;
    report.inputSources = await enableInputSources({exec: (command, args, options) => spawnSync(command, args, {...options, encoding: 'utf8'})});
    if (report.inputSources.missing.length) throw new Error(`input sources not enabled: ${report.inputSources.missing.join(', ')}`);
    report.typingAids = {inlinePrediction: readDefault('-g', 'NSAutomaticInlinePredictionEnabled'), textCompletion: readDefault('-g', 'NSAutomaticTextCompletionEnabled'),
      indicator: readDefault('kCFPreferencesAnyApplication', 'TSMLanguageIndicatorEnabled'), osVersion: execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim()};

    const select = id => {
      const answer = awaitProbe(launchProbe(engine.bundle, ['input-source', id], {}));
      return answer?.selected === true;
    };
    if (!select(ABC)) throw new Error('ABC could not be selected');

    // The three apps: Electron's key-log fixture, Chrome for Testing on the page, TextEdit on an empty plain document.
    const fixture = await launchKeylogFixture(scratch);
    const placed = await placeChromeForTesting();
    report.chrome = {version: placed.version};
    server = await pageServer();
    const userDataDir = join(scratch, 'chrome-user-data');
    fs.mkdirSync(join(userDataDir, 'Default'), {recursive: true, mode: 0o700});
    fs.writeFileSync(join(userDataDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
    const args = chromeArgs({userDataDir, url: server.url, placement: CHROME_FRAME});
    args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => server.events.some(e => e.type === 'load'), 'the page did not load in Chrome for Testing', 180_000);
    await waitFor(() => runningApps(CHROME_FOR_TESTING_BUNDLE_ID)[0]?.pid, 'Chrome for Testing did not register');
    const openTextEdit = name => {
      const document = join(scratch, name);
      fs.writeFileSync(document, '');
      execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    };
    openTextEdit('midswitch-a.txt');
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come to the front');
    await sleep(1_500);

    const textEditArea = async () => {
      const shot = (await client.execute('get_app_state', {app: TEXTEDIT_APP, includeScreenshot: false})).result;
      const areas = (shot?.nodes ?? []).filter(n => n.role === 'AXTextArea');
      return {shot, area: areas.find(n => n.flags?.focused) ?? areas[0] ?? null};
    };
    const targets = {
      textedit: {app: TEXTEDIT_APP, bundleId: TEXTEDIT_BUNDLE_ID, activate: () => execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000}),
        reset: async () => {
          const {shot, area} = await textEditArea();
          if (!area) throw new Error('TextEdit: no AXTextArea');
          const set = await answerOf(() => client.execute('set_value', {app: TEXTEDIT_APP, element: area.token, value: ''}, {lineage: shot.lineage}));
          if (!set.ok) throw new Error(`TextEdit: set_value answered ${set.errorName}: ${set.message}`);
        },
        read: async () => (await textEditArea()).area?.value ?? null},
      electron: {app: fixture.app, bundleId: FIXTURE_BUNDLE_ID, activate: () => fixture.activate(),
        reset: async () => { await fixture.control('reset', {focus: 'keysA'}); },
        read: async () => (await fixture.control('state')).state?.values?.keysA ?? null,
        mark: () => fixture.keylog().length,
        delivered: from => {
          const keys = fixture.keylog().slice(from).filter(l => l.kind === 'key' && l.target === 'keysA');
          return {keyDowns: keys.filter(k => typeof k.key === 'string' && k.key.length === 1).length, process: keys.filter(k => k.key === 'Process').length,
            other: [...new Set(keys.filter(k => typeof k.key === 'string' && k.key.length !== 1 && k.key !== 'Process').map(k => k.key))].slice(0, 6)};
        }},
      chrome: {app: placed.appPath, bundleId: CHROME_FOR_TESTING_BUNDLE_ID, activate: () => execFileSync('/usr/bin/open', ['-a', placed.appPath], {stdio: 'ignore', timeout: 15_000}),
        reset: async () => { const c = await server.control('reset'); if (!c.active) throw new Error('Chrome: the textarea is not focused after reset'); },
        read: async () => (await server.control('state')).value ?? null,
        mark: () => server.events.length,
        delivered: from => {
          const events = server.events.slice(from);
          const keys = events.filter(e => e.type === 'keydown');
          return {keyDowns: keys.filter(k => typeof k.key === 'string' && k.key.length === 1).length, process: keys.filter(k => k.key === 'Process' || k.keyCode === 229).length,
            compositions: events.filter(e => e.type === 'compositionstart').length, composed: events.filter(e => e.type === 'compositionend').map(e => e.data).slice(0, 6)};
        }},
    };

    const front = async target => {
      for (let n = 0; n < 3; n++) {
        if (frontmostProcess()?.bundleId === target.bundleId) return true;
        await target.activate();
        await sleep(800);
      }
      return frontmostProcess()?.bundleId === target.bundleId;
    };
    const settledRead = async target => { await sleep(1_000); return target.read(); };

    const midswitch = async (phase, target, i) => {
      const row = {phase, kind: 'midswitch', i};
      if (!(await front(target))) return Object.assign(row, {invalid: `${phase} not in front: ${frontmostProcess()?.bundleId ?? 'none'}`});
      await target.reset();
      if (!select(ABC)) return Object.assign(row, {invalid: 'ABC not selected'});
      await sleep(700);
      const mark = target.mark?.() ?? null;
      row.preMs = 250 + Math.floor(Math.random() * 1000);
      const at = Date.now() + 3_000;
      const handle = launchProbe(engine.bundle, ['input-source', KOREAN_2SET, '--at', String(at)], {});
      const wait = at - row.preMs - Date.now();
      if (wait < 0) row.lateBy = -wait;
      await sleep(Math.max(0, wait));
      row.callAt = Date.now();
      row.answer = await answerOf(() => client.execute('type_text', {app: target.app, text: TEXT}));
      const probe = awaitProbe(handle);
      row.selectedAt = probe?.selectedAt ?? null;
      row.probeSelected = probe?.selected ?? null;
      const m = row.answer.meta ?? {};
      row.stop = m.stopPosted ?? null;
      row.switchInPosting = Number.isFinite(row.selectedAt) && Number.isFinite(m.startedAt) && Number.isFinite(m.endedAt) ? row.selectedAt >= m.startedAt && row.selectedAt <= m.endedAt : null;
      row.seenLatencyMs = Number.isFinite(row.stop?.seenAt) && Number.isFinite(row.selectedAt) ? row.stop.seenAt - row.selectedAt : null;
      row.read1 = againstText(await settledRead(target));
      if (mark !== null) row.delivered = target.delivered(mark);
      row.abcBack = select(ABC);
      await sleep(700);
      row.read2 = againstText(await target.read());
      return row;
    };
    const predict = async (phase, target, prefix) => {
      const row = {phase, kind: 'predict', prefix};
      if (!(await front(target))) return Object.assign(row, {invalid: `${phase} not in front`});
      await target.reset();
      if (!select(ABC)) return Object.assign(row, {invalid: 'ABC not selected'});
      await sleep(700);
      row.answer = await answerOf(() => client.execute('type_text', {app: target.app, text: prefix}));
      await sleep(1_200);
      const before = await target.read();
      row.before = {length: before?.length ?? null};
      row.switched = select(KOREAN_2SET);
      const after = await settledRead(target);
      row.read1 = {length: after?.length ?? null};
      if (typeof after === 'string' && after.length > prefix.length) row.added = JSON.stringify(after.slice(prefix.length, prefix.length + 24));
      if (typeof after === 'string' && !after.startsWith(prefix)) row.notPrefix = JSON.stringify(after.slice(0, 64));
      row.abcBack = select(ABC);
      await sleep(700);
      const back = await target.read();
      row.read2 = {length: back?.length ?? null};
      return row;
    };
    const runPhase = async (phase, target) => {
      for (const prefix of PREFIXES) {
        const row = await predict(phase, target, prefix);
        report.rows.push(row);
        process.stdout.write(`${JSON.stringify(row)}\n`);
      }
      for (let i = 0; i < samples; i++) {
        let row;
        try { row = await midswitch(phase, target, i); } catch (error) { row = {phase, kind: 'midswitch', i, problem: String(error.message).slice(0, 300), answer: {ok: false, errorName: 'harness'}}; }
        report.rows.push(row);
        process.stdout.write(`${JSON.stringify(row)}\n`);
      }
    };

    await runPhase('textedit', targets.textedit);
    await runPhase('electron', targets.electron);
    await runPhase('chrome', targets.chrome);
    // TextEdit again with inline prediction (and text completion) off, relaunched so it reads them at start.
    for (const key of ['NSAutomaticInlinePredictionEnabled', 'NSAutomaticTextCompletionEnabled']) execFileSync('/usr/bin/defaults', ['write', '-g', key, '-bool', 'false'], {stdio: 'ignore', timeout: 15_000});
    execFileSync('/usr/bin/defaults', ['write', '-g', 'ApplePersistenceIgnoreState', '-bool', 'true'], {stdio: 'ignore', timeout: 15_000});
    for (const app of runningApps(TEXTEDIT_BUNDLE_ID)) { try { process.kill(app.pid, 'SIGKILL'); } catch {} }
    await waitFor(() => runningApps(TEXTEDIT_BUNDLE_ID).length === 0, 'TextEdit did not exit');
    await sleep(1_000);
    openTextEdit('midswitch-b.txt');
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come back to the front');
    await sleep(1_500);
    await runPhase('textedit-noprediction', targets.textedit);
    report.summary = summaryOf(report.rows);
    return finish(0, render);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    report.summary = summaryOf(report.rows);
    return finish(2, render);
  } finally {
    try { engine?.client.close(); } catch {}
    try { await server?.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
