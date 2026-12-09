#!/usr/bin/env node
// #654 phase 2(a), spike only (branch probe/654-activation-failed, never for merge): when route 3's guard fails
// (activationFailed) and route 4's bring-forward then carries the click, what reaches the target's process? One pass on a
// GitHub-hosted macOS runner (ci-kit gate `probe-654-actfail`, dispatch only), after the run's own engine is built and
// approved in a disposable home that is $HOME here.
//
// Stage: TextEdit in front (the person's app); the AppKit fixture (./actfail-fixture.swift) built into a throwaway .app,
// one instance per failure mode, logging every left mouse down and up its process sees (inside its window or not),
// what reaches its control, the AppKit-defined subtypes and its active state; an order sampler (./order-watch.swift)
// logging the front app and the windows' order every 2 ms for the whole run.
//
// Each row is one `--probe actfail` (the engine's own FakeActivation and ForegroundAssist), REPS per cell:
//   control-route3   plain fixture, the guard passes: shared mode's route 3 click
//   control-route4   plain fixture, route 4 alone
//   <failure>-<unwind>[-r4]  the guard fails by <failure> (timeout: a floating window; steal: the app activates itself;
//                    third: another app comes to the front), the unwind <unwind> (today | no-pair | none), then route 4
//
//   node scripts/probe-654/actfail-hosted.mjs --out <dir>
// Writes <dir>/report.json and prints one `actfail:` line per row and an `actfail-cell:` line per cell.
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {stopEngine, typingAidsOff} from '../native-matrix/focus-space-stage.mjs';

const ORDER_WATCH = fileURLToPath(new URL('./order-watch.swift', import.meta.url));
const FIXTURE = fileURLToPath(new URL('./actfail-fixture.swift', import.meta.url));
const REPS = 3;
const QUIET_MS = 1_500, SETTLE_MS = 1_500;
const FIRST_CELLS = Object.freeze([
  {id: 'control-route3', fixture: 'plain', control: 'route3'},
  {id: 'control-route3-firstmouse', fixture: 'plainFirstMouse', control: 'route3'},
  {id: 'timeout-nopair-r4-firstmouse', fixture: 'floatingFirstMouse', unwind: 'no-pair', route4: true},
  {id: 'timeout-today-r4-firstmouse', fixture: 'floatingFirstMouse', unwind: 'today', route4: true},
  {id: 'control-route4', fixture: 'plain', control: 'route4'},
  {id: 'timeout-today-r4', fixture: 'floating', unwind: 'today', route4: true},
  {id: 'timeout-nopair-r4', fixture: 'floating', unwind: 'no-pair', route4: true},
  {id: 'timeout-none-r4', fixture: 'floating', unwind: 'none', route4: true},
  {id: 'timeout-today', fixture: 'floating', unwind: 'today', route4: false},
  {id: 'timeoutTitlebar-today-r4', fixture: 'floatingTitlebar', unwind: 'today', route4: true},
  {id: 'steal-today-r4', fixture: 'steal', unwind: 'today', route4: true},
  {id: 'steal-nopair-r4', fixture: 'steal', unwind: 'no-pair', route4: true},
  {id: 'steal-none-r4', fixture: 'steal', unwind: 'none', route4: true},
  {id: 'third-today-r4', fixture: 'plain', unwind: 'today', route4: true, third: true},
  {id: 'third-nopair-r4', fixture: 'plain', unwind: 'no-pair', route4: true, third: true},
]);
// --pass layer (#654 phase 2(a), second pass): route 3's shared-mode click, guard and delivery guard included, into
// higher-layer windows (floating, utility panel, always-on-top) and normal-layer windows that raise themselves on
// activation (once: the guard repairs it; held: the guard must refuse), each under main's layer-blind order reading
// (`legacy`) and the within-layer fix (`layer`). First-mouse controls, so route 3 can deliver at all.
const LAYER_KINDS = Object.freeze(['floating', 'utility', 'ontop', 'raiseOnce', 'raiseHold', 'plainFM']);
const LAYER_CELLS = Object.freeze(LAYER_KINDS.flatMap(kind => ['legacy', 'layer'].map(order => ({id: `${kind}-${order}`, fixture: kind, control: 'route3', order}))));
const LAYER_FIXTURES = Object.freeze({
  floating: {mode: 'floating', activationPoint: 'button', x: 300, y: 300, firstMouse: true},
  utility: {mode: 'utility', activationPoint: 'button', x: 330, y: 340, firstMouse: true},
  ontop: {mode: 'ontop', activationPoint: 'button', x: 360, y: 380, firstMouse: true},
  raiseOnce: {mode: 'raise-once', activationPoint: 'button', x: 390, y: 420, firstMouse: true},
  raiseHold: {mode: 'raise-hold', activationPoint: 'button', x: 420, y: 460, firstMouse: true},
  plainFM: {mode: 'plain', activationPoint: 'button', x: 450, y: 500, firstMouse: true},
});
const FIXTURES_FIRST = Object.freeze({
  plain: {mode: 'plain', activationPoint: 'button', x: 300, y: 300},
  floating: {mode: 'floating', activationPoint: 'button', x: 320, y: 340},
  floatingTitlebar: {mode: 'floating', activationPoint: 'titlebar', x: 340, y: 380},
  steal: {mode: 'steal', activationPoint: 'button', x: 360, y: 420},
  plainFirstMouse: {mode: 'plain', activationPoint: 'button', x: 380, y: 460, firstMouse: true},
  floatingFirstMouse: {mode: 'floating', activationPoint: 'button', x: 400, y: 500, firstMouse: true},
});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(100);
  }
}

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
  const stop = () => new Promise(resolve => { child.once('close', resolve); child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); });
  return {lines, stop};
}

const readLog = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };

// The fixture's own log between `from` and `to`: process-level and view-level downs and ups, subtypes, active changes.
function fixtureCounts(log, from, to) {
  const rows = log.filter(r => r.t >= from && r.t <= to);
  const n = pred => rows.filter(pred).length;
  return {
    procDown: n(r => r.event === 'process' && r.kind === 'down'), procUp: n(r => r.event === 'process' && r.kind === 'up'),
    procDownOutside: n(r => r.event === 'process' && r.kind === 'down' && r.inside === false),
    procDownInactive: n(r => r.event === 'process' && r.kind === 'down' && r.active === false),
    viewDown: n(r => r.event === 'view' && r.kind === 'down'), viewUp: n(r => r.event === 'view' && r.kind === 'up'),
    subtypes: rows.filter(r => r.event === 'appkit').map(r => r.subtype).filter(s => s === 1 || s === 2),
    become: n(r => r.event === 'active' && r.state === 'become'), resign: n(r => r.event === 'active' && r.state === 'resign'),
    steal: n(r => r.event === 'steal'),
    sequence: rows.filter(r => r.event === 'process' || r.event === 'view' || (r.event === 'appkit' && (r.subtype === 1 || r.subtype === 2)) || r.event === 'active')
      .map(r => r.event === 'appkit' ? `st${r.subtype}` : r.event === 'active' ? r.state : `${r.event === 'view' ? 'V' : 'P'}${r.kind}${r.inside === false ? '-out' : ''}${r.active ? '' : '-inact'}`),
  };
}

// The sampler between `from` and `to`: who was in front, and whether the fixture's window was listed above the person's.
function windowReadings(lines, {from, to, fixture, person}) {
  const before = lines.filter(l => l.t <= from).at(-1);
  const during = lines.filter(l => l.t > from && l.t <= to);
  const all = [before, ...during].filter(Boolean);
  const idx = (l, pid) => l.order.findIndex(e => e.startsWith(`${pid}:`));
  const above = l => { const f = idx(l, fixture), p = idx(l, person); return f >= 0 && (p < 0 || f < p); };
  const last = all.at(-1);
  return {
    fronts: [...new Set(all.map(l => l.front))],
    fixtureFront: all.some(l => l.front === fixture),
    frontAtEnd: last?.front ?? null,
    personFrontAtEnd: last?.front === person,
    aboveAtStart: before ? above(before) : null,
    aboveAtEnd: last ? above(last) : null,
    orderStable: before ? during.every(l => above(l) === above(before)) : null,
  };
}

async function main() {
  const {values} = parseArgs({options: {out: {type: 'string'}, pass: {type: 'string'}}});
  const layerPass = values.pass === 'layer';
  const CELLS = layerPass ? LAYER_CELLS : FIRST_CELLS, FIXTURES = layerPass ? LAYER_FIXTURES : FIXTURES_FIRST;
  if (!values.out) { console.error('usage: actfail-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the activationFailed spike');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'actfail');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {spike: 'actfail', issue: 654, phase: '2a', started: new Date().toISOString(), rows: [], cells: {}, problems: []};
  const write = () => fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  let watch = null;
  const children = [];
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    const bundle = fs.realpathSync(installed.bundlePath);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    stopEngine();
    report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();

    // The fixture as an app bundle, so LaunchServices registers it and route 4 can activate it.
    const appPath = join(scratch, 'ActFail.app');
    fs.mkdirSync(join(appPath, 'Contents', 'MacOS'), {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(appPath, 'Contents', 'MacOS', 'ActFail'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(appPath, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.cua.probe654.actfail</string>
<key>CFBundleExecutable</key><string>ActFail</string>
<key>CFBundleName</key><string>ActFail</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
`);
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', appPath], {stdio: 'inherit'});
    const watcher = join(scratch, 'order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});

    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    const finderPid = runningApps('com.apple.finder')[0]?.pid ?? null;

    // One fixture instance per configuration, launched in the background behind TextEdit.
    const fixtures = {};
    for (const [name, f] of Object.entries(FIXTURES)) {
      const log = join(scratch, `fixture-${name}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '--env', 'RUNNER_ENVIRONMENT=github-hosted', '-a', appPath, '--args', '--log', log, '--mode', f.mode, '--activation-point', f.activationPoint, '--x', String(f.x), '--y', String(f.y), ...(f.firstMouse ? ['--first-mouse', 'yes'] : [])],
        {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLog(log).find(r => r.event === 'ready'), `fixture ${name} did not start`);
      fixtures[name] = {log, ...ready};
    }
    report.fixtures = Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, {pid: v.pid, frame: v.frame, target: v.target, level: v.level, activationPoint: v.activationPoint}]));
    execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => frontmostProcess()?.pid === textEditPid, 'TextEdit did not come back to the front');
    await sleep(2_000);
    report.pids = {textEdit: textEditPid, finder: finderPid, ...Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, v.pid]))};
    watch = sampler(watcher, [textEditPid, ...Object.values(fixtures).map(f => f.pid)]);
    await sleep(500);
    const latest = () => watch.lines.at(-1);
    const personFront = () => latest()?.front === textEditPid;

    const probe = async args => {
      const dir = fs.mkdtempSync(join(scratch, 'probe-'));
      const file = join(dir, 'out.json');
      const launchAt = Date.now();
      execFileSync('/usr/bin/open', ['-n', '-g', '--stdout', file, '--stderr', join(dir, 'err.txt'), '-a', bundle, '--args', '--probe', 'actfail', ...args], {stdio: 'ignore', timeout: 15_000});
      const answer = await waitFor(() => {
        try { const last = fs.readFileSync(file, 'utf8').trim().split('\n').at(-1); const parsed = last ? JSON.parse(last) : null; return parsed && 'exitStatus' in parsed ? parsed : null; } catch { return null; }
      }, 'the probe printed no answer', 30_000);
      return {launchAt, answer};
    };

    for (const cell of CELLS) {
      const f = fixtures[cell.fixture];
      const point = {x: Math.round(f.target.x + f.target.width / 2), y: Math.round(f.target.y + f.target.height / 2)};
      const rows = [];
      for (let rep = 1; rep <= REPS; rep++) {
        const row = {cell: cell.id, rep, fixture: cell.fixture, fixturePid: f.pid};
        try {
          if (!personFront()) {
            execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
            await waitFor(personFront, 'TextEdit did not come back to the front', 10_000);
            row.repairedFront = true;
          }
          await sleep(QUIET_MS);
          const args = ['--pid', String(f.pid), '--x', String(point.x), '--y', String(point.y), '--unwind', cell.unwind ?? 'today', '--route4', cell.route4 ? 'on' : 'off', ...(cell.order ? ['--order', cell.order] : []),
            ...(cell.control ? ['--control', cell.control] : []), ...(cell.third && finderPid ? ['--third', String(finderPid)] : [])];
          const {launchAt, answer} = await probe(args);
          await sleep(SETTLE_MS);
          const from = (answer.startedAt ?? launchAt) - 20, to = (answer.doneAt ?? Date.now()) + SETTLE_MS;
          Object.assign(row, {answer, fixtureSaw: fixtureCounts(readLog(f.log), from, to), windows: windowReadings(watch.lines, {from, to, fixture: f.pid, person: textEditPid})});
          const r4 = answer.route4;
          console.log(`actfail: ${cell.id} #${rep} guard=${typeof answer.guard === 'string' ? answer.guard : answer.guard?.errorName}:${(answer.guard?.message ?? '').slice(0, 60)} `
            + `kind@fail=${answer.clickKindAtFailure} after=${answer.clickKindAfterUnwind ?? '-'} unwind=${JSON.stringify(answer.deactivated ?? null)} `
            + `r4=${r4 ? `${r4.answer}${r4.errorName ? `/${r4.errorName}` : ''} restored=${r4.restored} keyWin=${r4.keyWindowRestored}` : '-'} `
            + `proc=${row.fixtureSaw.procDown}d/${row.fixtureSaw.procUp}u(out ${row.fixtureSaw.procDownOutside}) view=${row.fixtureSaw.viewDown}d/${row.fixtureSaw.viewUp}u `
            + `seq=${row.fixtureSaw.sequence.join(',')} front@end=${row.windows.personFrontAtEnd ? 'person' : row.windows.frontAtEnd} above@end=${row.windows.aboveAtEnd} orderStable=${row.windows.orderStable} delivery=${answer.delivery ? JSON.stringify({restores: answer.delivery.restores, raiseLeft: answer.delivery.raiseLeft, guardMs: answer.delivery.guardMs, transient: answer.delivery.transientRaise}) : '-'} guardMs=${answer.guardMs} repairs=${answer.afterActionRepairs ? JSON.stringify(answer.afterActionRepairs) : '-'} fronts=${row.windows.fronts.join('/')}`);
        } catch (error) {
          row.error = String(error?.message ?? error);
          console.log(`actfail: ${cell.id} #${rep} ERROR ${row.error}`);
        }
        rows.push(row);
        report.rows.push(row);
        write();
      }
      const ok = rows.filter(r => !r.error);
      const sum = key => ok.map(r => r.fixtureSaw[key]);
      report.cells[cell.id] = {rows: rows.length, orderStable: ok.filter(r => r.windows.orderStable).length, procDown: sum('procDown'), viewDown: sum('viewDown'), personFrontAtEnd: ok.filter(r => r.windows.personFrontAtEnd).length,
        guard: ok.map(r => typeof r.answer.guard === 'string' ? r.answer.guard : r.answer.guard?.errorName), route4: ok.map(r => r.answer.route4?.answer ?? null)};
      console.log(`actfail-cell: ${cell.id} ${JSON.stringify(report.cells[cell.id])}`);
    }
  } catch (error) {
    report.problems.push(String(error?.stack ?? error));
    console.error(`actfail: stage failed: ${error?.stack ?? error}`);
  } finally {
    await watch?.stop();
    report.ended = new Date().toISOString();
    write();
  }
  return report.problems.length ? 2 : 0;
}

process.exitCode = await main();
