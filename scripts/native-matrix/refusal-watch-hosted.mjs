#!/usr/bin/env node
// The refusal-watch cells (#671) on a GitHub-hosted macOS runner: ci-kit gates `refusal-watch-steal` and
// `refusal-watch-ordinary` (dispatch only, .github/ci-kit.yml; ./refusal-watch-gate.sh), each running main's engine and
// then this branch's in the same job, one after the other (both carry the engine's one bundle id, whose TCC rows the
// second approval takes over).
//
// Route 3's guard refuses a click as activationFailed when it sees the target come to the front, after making the person's
// app frontmost again; since #671 the after-action watch runs on from that refusal, so an app that activates itself
// again is put behind the person's app once more. Each row is the engine's own shared-mode click through its client
// (get_app_state, then click), on the AppKit fixture (./fixtures/steal-fixture.swift) behind TextEdit, the person's app,
// with a 2 ms sampler of the front app and the window order (./fixtures/window-order-watch.swift).
//
//   run --pass steal|ordinary --engine <label> --out <dir>   one engine's rows (the engine approved under $HOME)
//     steal     the fixture that activates itself, without and with first mouse, each until `REFUSALS_PER_CELL` refusals
//               "came to the front" or `MAX_ROWS` rows
//     ordinary  a plain window without and with first mouse, and one that raises itself once, `ORDINARY_REPS` each
//   judge --pass steal|ordinary --out <dir>                   <dir>/main and <dir>/branch compared
//     steal     PASS: the branch made at least `MIN_REFUSALS` refusals and left TextEdit in front after every row;
//               NO VERDICT when it made fewer, or when main left none behind (the fixture did not reproduce the loss)
//     ordinary  PASS: per cell, the branch answers as main does, keeps TextEdit in front and the window not above it,
//               fires a first-mouse button exactly once, and its click p50 is no slower than main's by more than `p50Tolerance`
// Writes report.json and report.md under <dir> (run: <dir>; judge: <dir>/verdict.*). Exit 0 PASS, 1 FAIL, 3 NO VERDICT,
// 2 refused or a setup step failed.
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';
import {getState} from './live-device.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/steal-fixture.swift', import.meta.url));
const ORDER_WATCH = fileURLToPath(new URL('./fixtures/window-order-watch.swift', import.meta.url));
const BUNDLE_ID = 'dev.cua.refusal-watch.steal';
const QUIET_MS = 1_000, SETTLE_MS = 1_900;
export const REFUSALS_PER_CELL = 34, MAX_ROWS = 120, MIN_REFUSALS = 60, ORDINARY_REPS = 30;
/// How much slower than main the click p50 may be: 5 ms or 5 %, whichever is more (#671's spike: rounds 1.7 ms apart). One
/// sided: the change runs nothing on the ordinary path, so only a slowdown is a regression, and the phase that runs first
/// (main's) meets the VM's warm-up (run 48283108518: main's first cell 92.9 ms with a p90 of 229.6, the branch's 87.2).
export const p50Tolerance = mainP50 => Math.max(5, 0.05 * mainP50);
/// Clicks at the start of each cell that are made as every row is and never scored: the VM's and the engine's warm-up.
export const WARMUP_ROWS = 3;
const FIXTURES = {
  steal: {mode: 'steal', firstMouse: false},
  stealFM: {mode: 'steal', firstMouse: true},
  plain: {mode: 'plain', firstMouse: false},
  plainFM: {mode: 'plain', firstMouse: true},
  raiseOnceFM: {mode: 'raise-once', firstMouse: true},
};
export const PASSES = Object.freeze({steal: ['steal', 'stealFM'], ordinary: ['plainFM', 'plain', 'raiseOnceFM']});

const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const answerKind = a => (a ? (a.ok ? 'ok' : a.errorName ?? 'error') : 'none');
/// The guard's refusal because the target came to the front, with the person's app restored (Activation.swift
/// `activate`): the one the watch runs after. A restore the system refused starts no watch, so it is not counted.
export const isFrontRefusal = a => Boolean(a && !a.ok && a.errorName === 'activationFailed'
  && /: the app came to the front, and the frontmost app was restored/.test(a.message ?? ''));
const quantile = (values, p) => { const v = [...values].sort((a, b) => a - b); return v.length ? r1(v[Math.min(v.length - 1, Math.floor(p * v.length))]) : null; };

/// One cell's summary of its rows (those with no harness error).
export function summarize(rows) {
  const good = rows.filter(r => !r.error);
  const count = pred => good.filter(pred).length;
  const refusals = good.filter(r => isFrontRefusal(r.answer));
  return {
    rows: good.length, errors: rows.length - good.length,
    answers: Object.fromEntries([...new Set(good.map(r => answerKind(r.answer)))].sort().map(k => [k, count(r => answerKind(r.answer) === k)])),
    stolen: count(r => r.saw.stolen),
    refusals: refusals.length,
    refusalsLeftBehind: refusals.filter(r => !r.windows.personFrontAtEnd).length,
    leftBehind: count(r => !r.windows.personFrontAtEnd),
    aboveAtEnd: count(r => r.windows.aboveAtEnd),
    actionsOnce: count(r => r.saw.actions === 1), actionsNone: count(r => r.saw.actions === 0), actionsMore: count(r => r.saw.actions > 1),
    // The fixture's own up freed a tracking loop the engine's events left holding a down (no delivery to trust).
    watchdog: count(r => r.saw.watchdog > 0),
    refusalFixtureFrontMs: {p50: quantile(refusals.map(r => r.windows.fixtureFrontMs), 0.5), p90: quantile(refusals.map(r => r.windows.fixtureFrontMs), 0.9),
      max: refusals.length ? Math.max(...refusals.map(r => r.windows.fixtureFrontMs)) : null},
    clickMs: {p50: quantile(good.map(r => r.clickMs), 0.5), p90: quantile(good.map(r => r.clickMs), 0.9)},
  };
}

/// The verdict on main's and the branch's cells (`summarize`'s, by cell name). -> {result: PASS|FAIL|NO VERDICT, why: [...]}.
export function judge(pass, main, branch) {
  const fails = [], unsure = [];
  const cells = PASSES[pass];
  for (const name of cells) {
    for (const [label, cell] of [['main', main[name]], ['branch', branch[name]]]) {
      if (!cell || cell.rows === 0) unsure.push(`${label} has no rows for ${name}`);
      else if (cell.errors > cell.rows / 10) unsure.push(`${label} ${name}: ${cell.errors} rows failed in the harness`);
    }
  }
  if (unsure.length) return {result: 'NO VERDICT', why: unsure};
  if (pass === 'steal') {
    const sum = (side, key) => cells.reduce((n, name) => n + side[name][key], 0);
    const refusals = sum(branch, 'refusals');
    for (const name of cells) {
      if (branch[name].leftBehind) fails.push(`branch ${name}: TextEdit not in front at the end of ${branch[name].leftBehind} rows (${branch[name].refusalsLeftBehind} after a refusal)`);
    }
    if (fails.length) return {result: 'FAIL', why: fails};
    if (refusals < MIN_REFUSALS) return {result: 'NO VERDICT', why: [`the branch made ${refusals} refusals, fewer than ${MIN_REFUSALS}`]};
    if (sum(main, 'refusalsLeftBehind') === 0) return {result: 'NO VERDICT', why: [`main left TextEdit behind after none of its ${sum(main, 'refusals')} refusals: the loss did not reproduce`]};
    return {result: 'PASS', why: [`branch: 0 of ${refusals} refusals left behind; main: ${sum(main, 'refusalsLeftBehind')} of ${sum(main, 'refusals')}`]};
  }
  for (const name of cells) {
    const m = main[name], b = branch[name];
    if (JSON.stringify(b.answers) !== JSON.stringify(m.answers)) fails.push(`${name}: answers ${JSON.stringify(b.answers)}, main ${JSON.stringify(m.answers)}`);
    if (b.leftBehind) fails.push(`${name}: TextEdit not in front at the end of ${b.leftBehind} rows`);
    if (b.aboveAtEnd) fails.push(`${name}: the window left above TextEdit in ${b.aboveAtEnd} rows`);
    if (b.watchdog > m.watchdog) fails.push(`${name}: the fixture freed a held down in ${b.watchdog} rows, main ${m.watchdog}`);
    if (FIXTURES[name].firstMouse && b.actionsOnce !== b.rows) fails.push(`${name}: the button fired exactly once in ${b.actionsOnce} of ${b.rows} rows`);
    if (b.clickMs.p50 - m.clickMs.p50 > p50Tolerance(m.clickMs.p50)) fails.push(`${name}: click p50 ${b.clickMs.p50} ms, main ${m.clickMs.p50} ms`);
  }
  return fails.length ? {result: 'FAIL', why: fails} : {result: 'PASS', why: cells.map(name => `${name}: p50 ${branch[name].clickMs.p50} ms, main ${main[name].clickMs.p50} ms`)};
}

const readLines = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };

function sampler(path, pids) {
  const child = spawn(path, ['2', pids.join(',')], {stdio: ['pipe', 'pipe', 'inherit']});
  const lines = [];
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    for (let i; (i = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
      try { const row = JSON.parse(line); if (!row.done) lines.push(row); } catch {}
    }
  });
  // Its end is caught at the spawn, so a sampler that exits early neither hangs `stop` nor lends a stale front to a row.
  let exited = false;
  const closed = new Promise(resolve => child.once('close', () => { exited = true; resolve(); }));
  const stop = () => { child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); return closed; };
  return {lines, stop, alive: () => !exited};
}

function fixtureSaw(log, from, to) {
  const rows = log.filter(r => r.t >= from && r.t <= to);
  return {stolen: rows.some(r => r.event === 'stealCall'), actions: rows.filter(r => r.event === 'action').length,
    viewDown: rows.filter(r => r.event === 'view' && r.kind === 'down').length, watchdog: rows.filter(r => r.event === 'watchdog').length};
}

// The front as the Process Manager reads it (the sampler's `cps`; NSWorkspace's follows it late).
function windowReadings(rawLines, {from, to, fixture, person}) {
  const lines = rawLines.map(l => ({...l, front: l.cps > 0 ? l.cps : l.front}));
  const before = lines.filter(l => l.t <= from).at(-1);
  const all = [before, ...lines.filter(l => l.t > from && l.t <= to)].filter(Boolean);
  const idx = (l, pid) => l.order.findIndex(e => e.startsWith(`${pid}:`));
  const above = l => { const f = idx(l, fixture), p = idx(l, person); return f >= 0 && (p < 0 || f < p); };
  let fixtureFrontMs = 0;
  for (let i = 0; i < all.length; i++) {
    const begin = Math.max(all[i].t, from), stop = i + 1 < all.length ? all[i + 1].t : to;
    if (all[i].front === fixture) fixtureFrontMs += Math.max(0, stop - begin);
  }
  return {personFrontAtEnd: all.at(-1)?.front === person, aboveAtEnd: all.length ? above(all.at(-1)) : null, fixtureFrontMs: r1(fixtureFrontMs)};
}

const renderRun = r => `# refusal-watch (#671), ${r.engineLabel} engine ${r.engine?.engineVersion ?? '?'}, pass ${r.pass}: ${r.result}\n`
  + `${r.problem ? `problem: ${r.problem}\n` : ''}${Object.entries(r.cells ?? {}).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`).join('\n')}\n`;

async function run({pass, label, out}) {
  assertGithubHosted(process.env, process.platform, 'the refusal-watch cells');
  const {scratch, home, report, finish} = stage({name: `refusal-watch-${pass}-${label}`, issue: 671, out});
  Object.assign(report, {pass, engineLabel: label, rows: [], cells: {}});
  let engine = null, watch = null, fixturePid = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
    const app = join(scratch, 'RefusalWatch.app'), macos = join(app, 'Contents/MacOS');
    fs.mkdirSync(macos, {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'steal-fixture'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
<key>CFBundleName</key><string>RefusalWatch</string>
<key>CFBundleExecutable</key><string>steal-fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'inherit'});
    const watcher = join(scratch, 'window-order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const person = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    report.person = person;
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const personFront = () => { const last = watch?.lines.at(-1); return (last?.cps > 0 ? last.cps : last?.front) === person; };
    const bringPerson = async () => {
      execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      await waitFor(personFront, 'TextEdit did not come back to the front', 10_000);
    };

    for (const name of PASSES[pass]) {
      const spec = FIXTURES[name];
      const log = join(scratch, `fixture-${name}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', app, '--args', '--log', log, '--mode', spec.mode, '--x', '400', '--y', '300',
        ...(spec.firstMouse ? ['--first-mouse', 'yes'] : [])], {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), `the ${name} fixture did not start`);
      fixturePid = ready.pid;
      watch = sampler(watcher, [person, fixturePid]);
      await sleep(500);
      if (!personFront()) await bringPerson();
      const point = {x: Math.round(ready.target.x + ready.target.width / 2), y: Math.round(ready.target.y + ready.target.height / 2)};
      const rows = [];
      const more = () => (pass === 'steal'
        ? rows.filter(r => isFrontRefusal(r.answer)).length < REFUSALS_PER_CELL && rows.length < MAX_ROWS
        : rows.length < ORDINARY_REPS);
      for (let rep = 1 - WARMUP_ROWS; more(); rep++) {
        const row = {fixture: name, rep, ...(rep < 1 ? {warmup: true} : {})};
        try {
          if (!personFront()) { await bringPerson(); row.personBroughtBack = true; }
          await sleep(QUIET_MS);
          const shot = await getState(engine.client, app, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot;
          if (!win || !image) throw new Error('no observation frame or screenshot');
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          const start = Date.now();
          const h0 = process.hrtime.bigint();
          try {
            const {result} = await engine.client.execute('click', {app, x, y}, {lineage: shot.lineage});
            row.answer = {ok: true, inputRoute: result?.meta?.inputRoute ?? null, activationGuardMs: result?.meta?.activationGuardMs ?? null};
          } catch (error) {
            row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 200),
              inputRoute: error?.meta?.inputRoute ?? null, activationGuardMs: error?.meta?.activationGuardMs ?? null};
          }
          row.clickMs = r1(Number(process.hrtime.bigint() - h0) / 1e6);
          const end = Date.now();
          await sleep(SETTLE_MS);
          const window = {from: start - 5, to: end + SETTLE_MS - 50};
          row.saw = fixtureSaw(readLines(log), window.from, window.to);
          if (!watch.alive()) throw new Error('the front sampler exited');
          row.windows = windowReadings(watch.lines, {...window, fixture: fixturePid, person});
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
        }
        if (!row.warmup) rows.push(row);
        report.rows.push(row);
        const a = row.answer;
        console.log(`refusal-watch: ${label} ${name} ${row.warmup ? 'warm-up' : `#${rep}`} answer=${answerKind(a)}${isFrontRefusal(a) ? '(front)' : ''} route=${a?.inputRoute ?? '-'} clickMs=${row.clickMs ?? '-'}`
          + ` guardMs=${a?.activationGuardMs ?? '-'} stolen=${row.saw?.stolen} actions=${row.saw?.actions} front@end=${row.windows?.personFrontAtEnd ? 'person' : 'LOST'}`
          + ` fixtureFrontMs=${row.windows?.fixtureFrontMs} above@end=${row.windows?.aboveAtEnd}${row.error ? ` ERROR ${row.error}` : ''}`);
      }
      report.cells[name] = summarize(rows);
      console.log(`refusal-watch-cell: ${label} ${name} ${JSON.stringify(report.cells[name])}`);
      await watch.stop();
      watch = null;
      try { process.kill(fixturePid); } catch {}
      fixturePid = null;
      await sleep(1_000);
    }
    return finish(0, renderRun);
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
    return finish(2, renderRun);
  } finally {
    await watch?.stop();
    if (fixturePid) { try { process.kill(fixturePid); } catch {} }
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

function judgeRuns({pass, out}) {
  const read = label => JSON.parse(fs.readFileSync(join(out, label, 'report.json'), 'utf8'));
  const main = read('main'), branch = read('branch');
  const problems = [main, branch].filter(r => r.result !== 'PASS').map(r => `${r.engineLabel}: ${r.result}${r.problem ? ` (${r.problem.split('\n')[0]})` : ''}`);
  const verdict = problems.length ? {result: 'NO VERDICT', why: problems} : judge(pass, main.cells, branch.cells);
  const lines = [`# refusal-watch (#671), pass ${pass}: ${verdict.result}`, '', ...verdict.why.map(w => `- ${w}`), '',
    `- main: engine ${main.engine?.engineVersion} build ${String(main.engine?.build ?? '?').slice(0, 12)}`,
    `- branch: engine ${branch.engine?.engineVersion} build ${String(branch.engine?.build ?? '?').slice(0, 12)}`, '',
    '| cell | engine | rows | answers | refusals (came to the front) | left behind after a refusal | left behind, any row | above at end | button fired once | click p50 / p90 ms | fixture front after a refusal p50 / p90 / max ms |',
    '|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const name of PASSES[pass]) {
    for (const [label, r] of [['main', main], ['branch', branch]]) {
      const c = r.cells?.[name];
      if (!c) continue;
      lines.push(`| ${name} | ${label} ${r.engine?.engineVersion} | ${c.rows} | ${Object.entries(c.answers).map(([k, v]) => `${k} ${v}`).join(', ')} | ${c.refusals} | ${c.refusalsLeftBehind}`
        + ` | ${c.leftBehind} | ${c.aboveAtEnd} | ${c.actionsOnce} | ${c.clickMs.p50} / ${c.clickMs.p90} | ${c.refusalFixtureFrontMs.p50 ?? '-'} / ${c.refusalFixtureFrontMs.p90 ?? '-'} / ${c.refusalFixtureFrontMs.max ?? '-'} |`);
    }
  }
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(join(out, 'verdict.json'), `${JSON.stringify({pass, ...verdict, main: {engine: main.engine, cells: main.cells}, branch: {engine: branch.engine, cells: branch.cells}}, null, 2)}\n`);
  fs.writeFileSync(join(out, 'verdict.md'), text);
  process.stdout.write(text);
  return {PASS: 0, FAIL: 1, 'NO VERDICT': 3}[verdict.result];
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const {values} = parseArgs({args: rest, options: {out: {type: 'string'}, pass: {type: 'string'}, engine: {type: 'string'}}});
  const usage = () => { console.error('usage: refusal-watch-hosted.mjs run --pass steal|ordinary --engine <label> --out <dir> | judge --pass steal|ordinary --out <dir>'); return 2; };
  if (!values.out || !PASSES[values.pass]) return usage();
  if (command === 'run' && values.engine) return run({pass: values.pass, label: values.engine, out: values.out});
  if (command === 'judge') return judgeRuns({pass: values.pass, out: values.out});
  return usage();
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
