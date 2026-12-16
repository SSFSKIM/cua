#!/usr/bin/env node
// Spike #521 (not for merge): the live cell. On a GitHub-hosted macOS runner, this checkout's engine (main's engine
// source; the branch adds only this kit and a unit test) observes the AppKit fixture (./fixture.swift) behind TextEdit in
// shared mode; then the fixture re-creates its control A in place as another control B; then the engine clicks A's point
// in the observation's pixels. A row whose click answers ok while B logged the click is a press of a replacement the
// guard kept: which variants do it, and the guard's own account (`meta.stalePoint`).
//
//   node scripts/spike-521/hosted.mjs --out <dir>   (HOME the disposable home holding the approved engine)
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} from '../native-matrix/focus-space-stage.mjs';
import {getState} from '../native-matrix/live-device.mjs';

const FIXTURE = fileURLToPath(new URL('./fixture.swift', import.meta.url));
const AX_READ = fileURLToPath(new URL('./ax-read.swift', import.meta.url));
const BUNDLE_ID = 'dev.cua.spike521.fixture';
const REPS = Number(process.env.SPIKE521_REPS ?? 5);
/// Each variant: the role, the window's own buttons kept or removed, the surviving group over the point, A's and B's title.
/// `expect` is what main is predicted to do from the source read (StalePoint.swift on 1dbcf4ee).
export const VARIANTS = {
  // Run 2: the literal shape (a CFNumber AXTitle, through a legacy-protocol element), the bare window's label classes, and
  // a standard window's verified re-creation (run 1 refused every checkbox variant there, verified included).
  'legacy-num-button-bare-direct': {impl: 'legacy', role: 'button', over: false, bare: true, a: 'num', b: 'none', path: '#296', expect: 'replacement pressed'},
  'legacy-num-button-bare-over': {impl: 'legacy', role: 'button', over: true, bare: true, a: 'num', b: 'none', path: '#305', expect: 'replacement pressed'},
  'num-checkbox-bare-direct': {role: 'checkbox', over: false, bare: true, a: 'num', b: 'none', path: '#296', expect: 'replacement pressed'},
  'onesided-button-bare-direct': {role: 'button', over: false, bare: true, a: 'text:Archive', b: 'none', path: '#296', expect: 'replacement pressed'},
  'onesided-button-bare-over': {role: 'button', over: true, bare: true, a: 'text:Archive', b: 'none', path: '#305', expect: 'replacement pressed'},
  'same-button-bare-direct': {role: 'button', over: false, bare: true, a: 'text:Archive', b: 'text:Archive', path: '#296', expect: 'kept (label verified)'},
  'differ-button-bare-direct': {role: 'button', over: false, bare: true, a: 'text:Archive', b: 'text:Delete', path: '#296', expect: 'refused nodeGone'},
  'same-checkbox-standard-direct': {role: 'checkbox', over: false, bare: false, a: 'text:Archive', b: 'text:Archive', path: '#296', expect: 'kept? (run 1: refused)'},
};

const readLines = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
const compact = n => (n ? {role: n.role ?? null, subrole: n.subrole ?? null, title: n.title ?? null, description: n.description ?? null, frame: n.frame ?? null} : null);
const holds = (f, p) => f && p.x >= f.x && p.x <= f.x + f.width && p.y >= f.y && p.y <= f.y + f.height;

export function rowVerdict(row) {
  if (row.error) return 'invalid';
  const clicked = new Set(row.clicks.map(c => c.id));
  if (row.answer?.ok) return clicked.has('B') ? (clicked.has('A') ? 'both' : 'replacement-pressed') : clicked.size ? 'landed-A?' : 'ok-nothing-clicked';
  return clicked.size ? 'refused-but-clicked' : `refused ${row.answer?.stalePoint?.reason ?? row.answer?.errorName ?? '?'}`;
}

async function run({out}) {
  assertGithubHosted(process.env, process.platform, 'spike 521');
  const {scratch, home, report, finish} = stage({name: 'spike-521', issue: 521, out});
  Object.assign(report, {rows: [], variants: {}});
  let engine = null, fixturePid = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
    const appPath = join(scratch, 'Spike521.app'), macos = join(appPath, 'Contents/MacOS');
    fs.mkdirSync(macos, {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'spike521-fixture'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(appPath, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
<key>CFBundleName</key><string>Spike521</string>
<key>CFBundleExecutable</key><string>spike521-fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', appPath], {stdio: 'inherit'});
    const axRead = join(scratch, 'ax-read');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', axRead, AX_READ], {stdio: 'inherit', timeout: 300_000});
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come to the front');
    const personFront = () => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID;
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});

    for (const [name, v] of Object.entries(VARIANTS)) {
      const log = join(scratch, `fixture-${name}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', appPath, '--args', '--log', log, '--impl', v.impl ?? 'view', '--role', v.role, '--over', v.over ? 'yes' : 'no',
        '--bare', v.bare ? 'yes' : 'no', '--a-title', v.a, '--b-title', v.b, '--x', '420', '--y', '320'], {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), `the ${name} fixture did not start`);
      fixturePid = ready.pid;
      await sleep(800);
      if (!personFront()) execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      const point = {x: Math.round(ready.target.x + ready.target.width / 2), y: Math.round(ready.target.y + ready.target.height / 2)};
      const rows = [];
      for (let rep = 0; rep <= REPS; rep++) {  // rep 0: a warm-up row, never scored
        const row = {variant: name, rep, ...(rep === 0 ? {warmup: true} : {})};
        try {
          const seqBefore = readLines(log).filter(r => r.event === 'reset').length;
          process.kill(fixturePid, 'SIGUSR2');
          await waitFor(() => readLines(log).filter(r => r.event === 'reset').length > seqBefore, 'the fixture did not reset', 5_000);
          if (!personFront()) { execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000}); await sleep(500); }
          await sleep(600);
          if (rep === 1) { try { row.axBefore = JSON.parse(execFileSync(axRead, [String(fixturePid), String(point.x), String(point.y)], {encoding: 'utf8', timeout: 10_000})); } catch (e) { row.axBefore = {error: String(e).slice(0, 200)}; } }
          const shot = await getState(engine.client, appPath, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot;
          if (!win || !image) throw new Error('no observation frame or screenshot');
          if (rep === 1) {
            const nodes = Array.isArray(shot.nodes) ? shot.nodes : [];
            row.observed = {nodeCount: nodes.length, all: nodes.map(n => ({...compact(n), children: n.children ?? n.childCount ?? undefined}))};
            const {nodes: _n, screenshot: _s, ...rest} = shot;
            row.observedRest = JSON.stringify(rest).slice(0, 2500);
          }
          const swapsBefore = readLines(log).filter(r => r.event === 'swapped').length;
          process.kill(fixturePid, 'SIGUSR1');
          await waitFor(() => readLines(log).filter(r => r.event === 'swapped').length > swapsBefore, 'the fixture did not swap', 5_000);
          await sleep(400);  // A released before the click (its handle then answers kAXErrorInvalidUIElement)
          row.aReleased = readLines(log).some(r => r.event === 'released' && r.id === 'A' && r.t >= Date.now() - 5_000);
          if (rep === 1) { try { row.axAfter = JSON.parse(execFileSync(axRead, [String(fixturePid), String(point.x), String(point.y)], {encoding: 'utf8', timeout: 10_000})); } catch (e) { row.axAfter = {error: String(e).slice(0, 200)}; } }
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          const t0 = Date.now();
          try {
            const {result} = await engine.client.execute('click', {app: appPath, x, y}, {lineage: shot.lineage});
            const m = result?.meta ?? {};
            row.answer = {ok: true, route: m.inputRoute ?? null, stalePoint: m.stalePoint ?? null};
          } catch (error) {
            const m = error?.meta ?? {};
            row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300),
              route: m.inputRoute ?? null, stalePoint: m.stalePoint ?? null};
          }
          await sleep(900);
          row.clicks = readLines(log).filter(r => (r.event === 'click' && r.kind === 'down') || r.event === 'press').filter(r => r.t >= t0 - 5);
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
          row.clicks = [];
        }
        row.verdict = rowVerdict(row);
        report.rows.push(row);
        if (!row.warmup) rows.push(row);
        const sp = row.answer?.stalePoint;
        console.log(`spike521: ${name} ${row.warmup ? 'warm-up' : `#${rep}`} ${row.verdict} ok=${row.answer?.ok} route=${row.answer?.route ?? '-'}`
          + ` stalePoint=${sp ? `${sp.verdict}/${sp.reason}/${sp.identity ?? '-'}/${sp.recordedRole ?? '-'}/${sp.hitRole ?? '-'}${sp.recordedHitBy ? `/${sp.recordedHitBy}` : ''}` : '-'}`
          + ` clicks=${row.clicks.map(c => `${c.event}:${c.id}`).join(',') || '-'} aReleased=${row.aReleased}${row.error ? ` ERROR ${row.error}` : ''}`);
        if (row.axBefore) console.log(`spike521: ${name} ax before ${JSON.stringify(row.axBefore)}`);
        if (row.axAfter) console.log(`spike521: ${name} ax after ${JSON.stringify(row.axAfter)}`);
        if (row.observed) console.log(`spike521: ${name} observed ${JSON.stringify(row.observed)}`);
        if (row.observedRest) console.log(`spike521: ${name} observation ${row.observedRest}`);
      }
      const tally = {};
      for (const r of rows) tally[r.verdict] = (tally[r.verdict] ?? 0) + 1;
      const reasons = {};
      for (const r of rows) { const sp = r.answer?.stalePoint; const k = sp ? `${sp.verdict}/${sp.reason}/${sp.identity ?? '-'}${sp.recordedHitBy ? `/${sp.recordedHitBy}` : ''}` : 'none'; reasons[k] = (reasons[k] ?? 0) + 1; }
      report.variants[name] = {...v, tally, reasons};
      console.log(`spike521-variant: ${name} ${JSON.stringify(report.variants[name])}`);
      try { process.kill(fixturePid); } catch {}
      fixturePid = null;
      await sleep(800);
    }
    return finish(0, renderRun);
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
    return finish(2, renderRun);
  } finally {
    if (fixturePid) { try { process.kill(fixturePid); } catch {} }
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

const renderRun = r => [`# spike 521, engine ${r.engine?.engineVersion ?? '?'} build ${String(r.engine?.build ?? '?').slice(0, 12)}, macOS ${r.os ?? '?'}: ${r.result}`,
  ...(r.problem ? [`problem: ${r.problem}`] : []), '',
  '| variant | path | A title -> B title | predicted on main | rows | guard verdicts |', '|---|---|---|---|---|---|',
  ...Object.entries(r.variants ?? {}).map(([k, v]) => `| ${k} | ${v.path} | ${v.a} -> ${v.b} | ${v.expect} | ${Object.entries(v.tally).map(([a, b]) => `${a} ${b}`).join(', ')} | ${Object.entries(v.reasons).map(([a, b]) => `${a} ${b}`).join(', ')} |`),
  ''].join('\n');

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {values} = parseArgs({options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: hosted.mjs --out <dir>'); process.exitCode = 2; } else process.exitCode = await run({out: values.out});
}
