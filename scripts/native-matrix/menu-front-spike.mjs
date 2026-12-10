#!/usr/bin/env node
// #683's spike (probe/683-menu-front only): why a menu press that opens a window leaves the driven app in front of the
// person's, on a GitHub-hosted macOS runner after the checkout's engine is built and approved in a disposable home that
// is $HOME here. A 2 ms front sampler (./order-watch.swift) runs throughout.
//   pairs   Finder's File > New Finder Window behind TextEdit; TextEdit's File > New behind Finder; TextEdit's Edit >
//           Select All behind Finder (a press that opens no window).
//   modes   raw      AXPress on the item from ./menu-press.swift, nothing else (no activation anywhere)
//           release  ./menu-press.swift: subtype 1 to the pid, AXPress, subtype 2 as the press returns
//           hold     the same, subtype 2 held 2 s (past the window's showing)
//           engine   the engine's own client in shared mode: the menu record, then the item by its element
//   each mode REPS times per pair, interleaved; per row: whether the target took the front after the press, when, and
//   whether it still held it at the row's end; when the target's window list changed.
//   node scripts/native-matrix/menu-front-spike.mjs --out <dir>
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';

const FINDER = 'com.apple.finder';
const ORDER_WATCH = fileURLToPath(new URL('./order-watch.swift', import.meta.url));
const MENU_PRESS = fileURLToPath(new URL('./menu-press.swift', import.meta.url));
const REPS = 6;
const AFTER_MS = 2500;
const PAIRS = [
  {name: 'finder-new-window', target: FINDER, person: TEXTEDIT_BUNDLE_ID, bar: 'File', item: 'New Finder Window'},
  {name: 'textedit-new', target: TEXTEDIT_BUNDLE_ID, person: FINDER, bar: 'File', item: 'New'},
  {name: 'textedit-select-all', target: TEXTEDIT_BUNDLE_ID, person: FINDER, bar: 'Edit', item: 'Select All'},
];
const MODES = ['raw', 'release', 'hold', 'engine'];

const osa = (...lines) => execFileSync('/usr/bin/osascript', lines.flatMap(line => ['-e', line]), {encoding: 'utf8', timeout: 20_000}).trim();
const bounded = error => String(error?.message ?? error).slice(0, 400);

function sampler(path, pids) {
  const child = spawn(path, ['2', pids.join(',')], {stdio: ['pipe', 'pipe', 'inherit']});
  const lines = [];
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    for (let i; (i = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
      try { const r = JSON.parse(line); if (!r.done) lines.push(r); } catch {}
    }
  });
  const stop = () => new Promise(resolve => { child.once('close', resolve); child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); });
  return {lines, stop};
}
// One row's reading of the sampler between `from` and `to`: the target's first front after `pressAt` (ms after it), the
// front at the end, and when the target's on-screen window list first changed after `pressAt`.
export function rowReading(lines, {from, to, pressAt, target, person}) {
  const frontOf = row => (row.cps > 0 ? row.cps : row.front);
  let before = null;
  for (const l of lines) { if (l.t < from) before = l; else break; }
  const seen = [before, ...lines.filter(l => l.t >= from && l.t <= to)].filter(Boolean);
  const targetOrder = row => (row.order ?? []).filter(o => o.startsWith(`${target}:`)).join(',');
  const startOrder = seen.length ? targetOrder(seen[0]) : '';
  const after = seen.filter(l => l.t >= pressAt);
  const firstFront = after.find(l => frontOf(l) === target);
  const firstNsFront = after.find(l => l.front === target);
  const firstCpsFront = after.find(l => l.cps === target);
  const windowChange = after.find(l => targetOrder(l) !== startOrder);
  const last = seen[seen.length - 1];
  return {
    targetFront: Boolean(firstFront), frontMs: firstFront ? firstFront.t - pressAt : null,
    nsFrontMs: firstNsFront ? firstNsFront.t - pressAt : null, cpsFrontMs: firstCpsFront ? firstCpsFront.t - pressAt : null,
    frontAtEnd: last ? (frontOf(last) === person ? 'person' : frontOf(last) === target ? 'target' : `other:${frontOf(last)}`) : null,
    windowMs: windowChange ? windowChange.t - pressAt : null,
    timeline: seen.map(l => ({t: l.t - pressAt, front: l.front, cps: l.cps, top: l.top, n: (l.order ?? []).filter(o => o.startsWith(`${target}:`)).length})),
  };
}

const pctl = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null;
};

function render(report) {
  const lines = [`# #683 menu-front spike: ${report.result}`, ''];
  if (report.engine) lines.push(`- engine ${report.engine.engineVersion} build ${String(report.engine.build ?? '?').slice(0, 12)}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [pair, modes] of Object.entries(report.summary ?? {})) {
    lines.push('', `## ${pair}`, '', '| mode | rows | target took the front | front at end: target | first front ms p50 / max | window ms p50 | press ms p50 |', '|---|---|---|---|---|---|---|');
    for (const [mode, s] of Object.entries(modes)) lines.push(`| ${mode} | ${s.rows} | ${s.targetFront} | ${s.lostAtEnd} | ${s.frontMsP50} / ${s.frontMsMax} | ${s.windowMsP50} | ${s.pressMsP50} |`);
  }
  return `${lines.join('\n')}\n`;
}

async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: menu-front-spike.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the menu-front spike');
  const {scratch, home, report, finish} = stage({name: 'menu-front-spike', issue: 683, out: values.out});
  let engine = null, watch = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const client = engine.client;
    const watcher = join(scratch, 'order-watch'), presser = join(scratch, 'menu-press');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', presser, MENU_PRESS], {stdio: 'inherit', timeout: 300_000});
    typingAidsOff();
    const document = join(scratch, 'person.txt'), targetDoc = join(scratch, 'target.txt');
    fs.writeFileSync(document, 'the person\n');
    fs.writeFileSync(targetDoc, 'the target document\n');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEdit = await waitFor(() => runningApps(TEXTEDIT_BUNDLE_ID)[0]?.pid, 'TextEdit is not running');
    const finder = await waitFor(() => runningApps(FINDER)[0]?.pid, 'Finder is not running');
    const pidOf = id => (id === FINDER ? finder : textEdit);
    report.pids = {textEdit, finder};
    watch = sampler(watcher, [textEdit, finder]);
    await sleep(500);

    // The pair's starting state: the target with one window of its own in the background, the person's app in front.
    const reset = async pair => {
      if (pair.target === FINDER) {
        osa('tell application "Finder" to close every Finder window');
        osa('tell application "Finder" to make new Finder window');
        execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
        await waitFor(() => frontmostProcess()?.pid === textEdit, 'TextEdit did not come to the front');
      } else {
        try { osa('tell application "TextEdit" to close (every document whose path is missing value) saving no'); } catch {}
        execFileSync('/usr/bin/open', ['-g', '-a', 'TextEdit', targetDoc], {stdio: 'ignore', timeout: 15_000});
        if (Number(osa('tell application "Finder" to count Finder windows')) === 0) osa('tell application "Finder" to make new Finder window');
        osa('tell application "Finder" to activate');
        await waitFor(() => frontmostProcess()?.pid === finder, 'Finder did not come to the front');
      }
      await sleep(600);
    };

    const engineRow = async pair => {
      const app = pair.target, r = {};
      const shot = await client.execute('get_app_state', {app, includeScreenshot: false});
      const barItem = shot.result.menuBar.find(n => n.role === 'AXMenuBarItem' && n.title === pair.bar);
      if (!barItem) throw new Error(`the menu bar lists no ${pair.bar}`);
      r.recordAt = Date.now();
      const record = await client.execute('click', {app, element: barItem.token}, {lineage: shot.result.lineage});
      r.recordMeta = record.result?.meta ?? null;
      const menu = await client.execute('get_app_state', {app, includeScreenshot: false});
      const item = menu.result.nodes.find(n => n.role === 'AXMenuItem' && n.title === pair.item);
      if (!item) throw new Error(`the ${pair.bar} menu lists no ${pair.item}`);
      r.pressStart = Date.now();
      const press = await client.execute('click', {app, element: item.token}, {lineage: menu.result.lineage});
      r.pressEnd = Date.now();
      r.pressMeta = press.result?.meta ?? null;
      r.engineMs = press.engineMs;
      return r;
    };
    const rawRow = pair => mode => JSON.parse(execFileSync(presser, [String(pidOf(pair.target)), pair.bar, pair.item, mode === 'raw' ? 'none' : mode, '2000'],
      {encoding: 'utf8', timeout: 30_000}));

    const rows = report.rows = [];
    for (const pair of PAIRS) {
      for (let rep = 0; rep < REPS; rep++) {
        for (const mode of rep % 2 ? [...MODES].reverse() : MODES) {
          const row = {pair: pair.name, mode, rep};
          try {
            await reset(pair);
            const from = Date.now();
            const done = mode === 'engine' ? await engineRow(pair) : rawRow(pair)(mode);
            Object.assign(row, done);
            if (row.error) throw new Error(row.error);
            await sleep(AFTER_MS - (Date.now() - row.pressStart));
            const to = Date.now();
            Object.assign(row, rowReading(watch.lines, {from, to, pressAt: row.pressStart, target: pidOf(pair.target), person: pidOf(pair.person)}));
            row.pressMs = row.pressEnd - row.pressStart;
            if (rep > 0) delete row.timeline;
          } catch (error) { row.problem = bounded(error); }
          rows.push(row);
          console.log(JSON.stringify({pair: row.pair, mode, rep, targetFront: row.targetFront, frontMs: row.frontMs, frontAtEnd: row.frontAtEnd, windowMs: row.windowMs, problem: row.problem}));
        }
      }
    }
    report.summary = {};
    for (const pair of PAIRS) {
      report.summary[pair.name] = {};
      for (const mode of MODES) {
        const these = rows.filter(r => r.pair === pair.name && r.mode === mode && !r.problem);
        report.summary[pair.name][mode] = {rows: these.length, problems: rows.filter(r => r.pair === pair.name && r.mode === mode && r.problem).length,
          targetFront: these.filter(r => r.targetFront).length, lostAtEnd: these.filter(r => r.frontAtEnd === 'target').length,
          frontMsP50: pctl(these.map(r => r.frontMs), 0.5), frontMsMax: pctl(these.map(r => r.frontMs), 1),
          windowMsP50: pctl(these.map(r => r.windowMs), 0.5), pressMsP50: pctl(these.map(r => r.pressMs), 0.5)};
      }
    }
    return finish(0, render);
  } catch (error) {
    report.problem = bounded(error);
    return finish(2, render);
  } finally {
    if (watch) await watch.stop();
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
