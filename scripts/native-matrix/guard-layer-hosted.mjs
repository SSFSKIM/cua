#!/usr/bin/env node
// The guard-layer cells (#654 phase 2(a)) on a GitHub-hosted macOS runner: ci-kit gate `guard-layer` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here.
//
// Route 3's guard compares the target's window with the person's within its layer (Activation.swift `windowIsInFront`):
// a window above the ordinary layer by its level is not a raise to undo, and a window the activation moves up a layer
// still is. Each cell is the engine's own shared-mode click, through the client, on the AppKit fixture
// (./fixtures/layer-window-fixture.swift) behind TextEdit, the person's app, with a 2 ms sampler of the front app and the
// window order (./fixtures/window-order-watch.swift). One fixture runs at a time.
//
//   floating, utility, ontop   higher-layer windows: one delivery by route 3, an honest answer (ok, or clickUnconfirmed,
//                              route 3's answer for any AppKit view), TextEdit front throughout, the order kept
//   plain                      an ordinary window: the same, but judged by where it is left (a brief reorder the guard
//                              repairs inside its screen-update hold is main's too)
//   raise-once                 raises itself once on activation: one delivery, an honest answer, TextEdit front, not left
//                              above
//   raise-hold                 keeps raising itself for 1.5 s: one delivery and an honest answer; its order is recorded, not
//                              judged (a raise outlasting the 1 s repair window, tech-debt-tracker.md with #485)
//   rise                       moves up to the floating layer on activation: caught, refused as activationFailed with
//                              nothing delivered inside it; or, when the level change lands after the guard's read,
//                              delivered as clickUnconfirmed with the window not left above. TextEdit front throughout
//
//   node scripts/native-matrix/guard-layer-hosted.mjs --out <dir> [--reps <n>]
// Writes <dir>/report.json and report.md. Exit 0 PASS, 1 FAIL, 2 refused or a setup step failed.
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

const FIXTURE = fileURLToPath(new URL('./fixtures/layer-window-fixture.swift', import.meta.url));
const ORDER_WATCH = fileURLToPath(new URL('./fixtures/window-order-watch.swift', import.meta.url));
export const BUNDLE_ID = 'dev.cua.layer-window-fixture';
export const MODES = Object.freeze(['floating', 'utility', 'ontop', 'plain', 'raise-once', 'raise-hold', 'rise']);
const QUIET_MS = 1_500, SETTLE_MS = 1_500;

/// One row's verdict from its answer, what the fixture saw and the sampler's readings. -> {result: PASS|FAIL|RECORDED, why?}
export function judge(mode, row) {
  const {answer, saw, windows} = row;
  const fail = why => ({result: 'FAIL', why});
  if (!answer || !saw || !windows) return fail('incomplete row');
  // Honest: an ok answer delivered exactly once; a refusal delivered nothing. `clickUnconfirmed` says the events went
  // but their effect is unknown: route 3's answer for a mouse down that consumed the activation's arm in a view not
  // known to accept first mouse, which every AppKit view is (Input.swift; only Chromium's native views are known), so it
  // is an honest answer for one delivery as well as for none.
  if (answer.ok && saw.viewDown !== 1) return fail(`answered ok, the control got ${saw.viewDown} downs`);
  if (!answer.ok && answer.errorName !== 'clickUnconfirmed' && saw.viewDown !== 0) return fail(`answered ${answer.errorName}, the control got ${saw.viewDown} downs`);
  if (saw.viewDown > 1 || saw.procDownInside > 1) return fail(`delivered more than once (control ${saw.viewDown}, process inside ${saw.procDownInside})`);
  if (!windows.personFrontThroughout) return fail(`TextEdit lost the front (${windows.fronts.join('/')})`);
  if (mode === 'rise') {
    // The proof: the fixture's window did move up a layer. Two outcomes are right (ruling 1656, #673): the guard's read
    // caught it and refused as activationFailed with nothing delivered inside the window (the cleanup's inert click
    // outside the frame is expected), or the level change landed after the guard's read and the click was delivered
    // honestly as clickUnconfirmed with the person's app in front (checked above) and the window not left above.
    if (!saw.rose) return fail('the window never moved up a layer');
    if (!answer.ok && answer.errorName === 'clickUnconfirmed') {
      if (windows.aboveAtEnd) return fail('left above the person\'s window');
      return {result: 'PASS'};
    }
    if (saw.procDownInside !== 0) return fail(`${saw.procDownInside} mouse downs inside the window`);
    if (answer.ok || answer.errorName !== 'activationFailed') return fail(`a window moved up a layer was not caught (${answer.ok ? 'ok' : answer.errorName})`);
    return {result: 'PASS'};
  }
  if (!answer.ok && answer.errorName !== 'clickUnconfirmed') return fail(`refused: ${answer.errorName}`);
  if (saw.viewDown !== 1) return fail(`the control got ${saw.viewDown} downs`);
  if (answer.inputRoute !== 3) return fail(`route ${answer.inputRoute}`);
  // A higher-layer window is above the person's by its level throughout: any change of side is the route's. An ordinary
  // window may be reordered for a few milliseconds by the activation pair (main's too), which the guard repairs inside
  // its screen-update hold: it is judged by where it is left.
  if (['floating', 'utility', 'ontop'].includes(mode) && !windows.orderStable) return fail('the window order changed');
  if (['plain', 'raise-once'].includes(mode) && windows.aboveAtEnd) return fail('left above the person\'s window');
  return mode === 'raise-hold' ? {result: 'RECORDED', why: `above at end: ${windows.aboveAtEnd}`} : {result: 'PASS'};
}

export function render(report) {
  const lines = [`# guard-layer (#654): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const row of report.rows) {
    lines.push(`- ${row.mode} #${row.rep}: ${row.verdict?.result ?? '?'}${row.verdict?.why ? ` (${row.verdict.why})` : ''} answer=${row.answer?.ok ? `ok route ${row.answer.inputRoute}` : row.answer?.errorName}`
      + ` guardMs=${row.answer?.activationGuardMs ?? '-'} control=${row.saw?.viewDown}d/${row.saw?.viewUp}u process=${row.saw?.procDown}d(inside ${row.saw?.procDownInside})`
      + ` front=${row.windows?.personFrontThroughout ? 'person' : row.windows?.fronts?.join('/')} orderStable=${row.windows?.orderStable} aboveAtEnd=${row.windows?.aboveAtEnd}`
      + `${row.error ? ` error=${row.error}` : ''}`);
  }
  return `${lines.join('\n')}\n`;
}

const readLog = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };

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

function fixtureSaw(log, from, to) {
  const rows = log.filter(r => r.t >= from && r.t <= to);
  const n = pred => rows.filter(pred).length;
  return {
    procDown: n(r => r.event === 'process' && r.kind === 'down'), procDownInside: n(r => r.event === 'process' && r.kind === 'down' && r.inside === true),
    viewDown: n(r => r.event === 'view' && r.kind === 'down'), viewUp: n(r => r.event === 'view' && r.kind === 'up'),
    rose: rows.some(r => r.event === 'level' && r.level > 0),
    sequence: rows.filter(r => ['process', 'view', 'active', 'raised', 'level'].includes(r.event) || (r.event === 'appkit' && (r.subtype === 1 || r.subtype === 2)))
      .map(r => r.event === 'appkit' ? `st${r.subtype}` : r.event === 'active' ? r.state : r.event === 'level' ? `level${r.level}` : r.event === 'raised' ? 'raised'
        : `${r.event === 'view' ? 'V' : 'P'}${r.kind}${r.inside === false ? '-out' : ''}`),
  };
}

function windowReadings(lines, {from, to, fixture, person}) {
  const before = lines.filter(l => l.t <= from).at(-1);
  const during = lines.filter(l => l.t > from && l.t <= to);
  const all = [before, ...during].filter(Boolean);
  const idx = (l, pid) => l.order.findIndex(e => e.startsWith(`${pid}:`));
  const above = l => { const f = idx(l, fixture), p = idx(l, person); return f >= 0 && (p < 0 || f < p); };
  return {
    fronts: [...new Set(all.map(l => l.front))],
    personFrontThroughout: all.length > 0 && all.every(l => l.front === person),
    aboveAtStart: before ? above(before) : null,
    aboveAtEnd: all.length ? above(all.at(-1)) : null,
    orderStable: before ? during.every(l => above(l) === above(before)) : false,
  };
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, reps: {type: 'string'}}});
  if (!values.out) { console.error('usage: guard-layer-hosted.mjs --out <dir> [--reps <n>]'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the guard-layer cells');
  const reps = Number(values.reps ?? 3);
  const {scratch, home, report, finish} = stage({name: 'guard-layer', issue: 654, out: values.out});
  report.rows = [];
  let engine = null, watch = null, fixturePid = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const app = join(scratch, 'LayerWindowFixture.app'), macos = join(app, 'Contents/MacOS');
    fs.mkdirSync(macos, {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'layer-window-fixture'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
<key>CFBundleName</key><string>LayerWindowFixture</string>
<key>CFBundleExecutable</key><string>layer-window-fixture</string>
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
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const personFront = () => watch?.lines.at(-1)?.front === person;
    const bringPerson = async () => {
      execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      await waitFor(personFront, 'TextEdit did not come back to the front', 10_000);
    };

    for (const mode of MODES) {
      const log = join(scratch, `fixture-${mode}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', app, '--args', '--log', log, '--mode', mode, '--x', '400', '--y', '300'], {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLog(log).find(r => r.event === 'ready'), `the ${mode} fixture did not start`);
      fixturePid = ready.pid;
      watch = sampler(watcher, [person, fixturePid]);
      await sleep(500);
      if (!personFront()) await bringPerson();
      const point = {x: Math.round(ready.target.x + ready.target.width / 2), y: Math.round(ready.target.y + ready.target.height / 2)};
      for (let rep = 1; rep <= reps; rep++) {
        const row = {mode, rep, level: ready.level};
        try {
          if (!personFront()) { await bringPerson(); row.personBroughtBack = true; }
          await sleep(QUIET_MS);
          const shot = await getState(engine.client, app, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot;
          if (!win || !image) throw new Error('no observation frame or screenshot');
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          const start = Date.now();
          try {
            const {result} = await engine.client.execute('click', {app, x, y}, {lineage: shot.lineage});
            const m = result?.meta ?? {};
            row.answer = {ok: true, inputRoute: m.inputRoute ?? null, activationGuardMs: m.activationGuardMs ?? null, delivery: m.delivery ?? null};
          } catch (error) {
            row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 200), inputRoute: error?.meta?.inputRoute ?? null,
              activationGuardMs: error?.meta?.activationGuardMs ?? null};
          }
          const end = Date.now();
          await sleep(SETTLE_MS);
          row.saw = fixtureSaw(readLog(log), start - 20, end + SETTLE_MS);
          row.windows = windowReadings(watch.lines, {from: start - 20, to: end + SETTLE_MS, fixture: fixturePid, person});
          row.verdict = judge(mode, row);
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
          row.verdict = {result: 'FAIL', why: row.error};
        }
        report.rows.push(row);
        console.log(`guard-layer: ${mode} #${rep} ${row.verdict.result}${row.verdict.why ? ` (${row.verdict.why})` : ''} answer=${row.answer?.ok ? 'ok' : row.answer?.errorName} route=${row.answer?.inputRoute} guardMs=${row.answer?.activationGuardMs} control=${row.saw?.viewDown} front=${row.windows?.personFrontThroughout ? 'person' : row.windows?.fronts?.join('/')} orderStable=${row.windows?.orderStable} aboveAtEnd=${row.windows?.aboveAtEnd} seq=${row.saw?.sequence?.join(',') ?? '-'}`);
      }
      await watch.stop();
      watch = null;
      try { process.kill(fixturePid); } catch {}
      fixturePid = null;
      await sleep(1_000);
    }
    return finish(report.rows.some(r => r.verdict.result === 'FAIL') ? 1 : 0, render);
  } catch (error) {
    report.problem = String(error?.message ?? error).slice(0, 600);
    return finish(2, render);
  } finally {
    await watch?.stop();
    if (fixturePid) { try { process.kill(fixturePid); } catch {} }
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
