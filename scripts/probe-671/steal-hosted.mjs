#!/usr/bin/env node
// #671 spike only (branch probe/671-steal-after-guard, never for merge): route 3's click, through the engine's own
// client as cua_repl sends it, into an AppKit app that activates itself when it believes it became active
// (./steal-fixture.swift), behind TextEdit (the person's app), on a GitHub-hosted macOS runner (ci-kit gate
// `probe-671-steal`, dispatch only). The engine is this branch's, whose per-click variant (`$HOME/.cua-spike-671`,
// native/engine/Sources/Engine/Spike671.swift) selects the option under test, and which logs its posts and every steal it
// saw to `$HOME/spike671-engine.jsonl` on the uptime clock the fixture's log shares.
//
//   node scripts/probe-671/steal-hosted.mjs --out <dir> --pass rate|steal|ordinary [--reps <n>]
//
//   rate      main only: the steal fixture without and with first mouse, then first mouse with the steal delayed
//   steal     every variant, interleaved per rep, on the two steal fixtures
//   ordinary  every variant, interleaved per rep, on a plain window (without and with first mouse) and one that raises
//             itself once: no option may change what main does there, nor slow it
// Writes <dir>/report.json and prints one `steal671:` line per row and a `steal671-cell:` line per cell.
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} from '../native-matrix/focus-space-stage.mjs';
import {getState} from '../native-matrix/live-device.mjs';

const FIXTURE = fileURLToPath(new URL('./steal-fixture.swift', import.meta.url));
const ORDER_WATCH = fileURLToPath(new URL('../native-matrix/fixtures/window-order-watch.swift', import.meta.url));
const BUNDLE_ID = 'dev.cua.probe671.steal';
const QUIET_MS = 1_000, SETTLE_MS = 1_900;
const VARIANTS = ['main', 'flag', 'repair', 'precheck', 'guard3'];
const VARIANTS2 = ['main', 'cps', 'guardwatch', 'cps+guardwatch'];
const FIXTURES = {
  stealView: {mode: 'steal', firstMouse: false, control: 'view'},
  steal: {mode: 'steal', firstMouse: false},
  stealFM: {mode: 'steal', firstMouse: true},
  stealFM10: {mode: 'steal', firstMouse: true, delay: 10},
  stealFM20: {mode: 'steal', firstMouse: true, delay: 20},
  stealFM40: {mode: 'steal', firstMouse: true, delay: 40},
  plain: {mode: 'plain', firstMouse: false},
  plainFM: {mode: 'plain', firstMouse: true},
  raiseOnceFM: {mode: 'raise-once', firstMouse: true},
};
const PASSES = {
  rate: [{fixture: 'steal', variants: ['main'], reps: 40}, {fixture: 'stealFM', variants: ['main'], reps: 40},
    {fixture: 'stealFM10', variants: ['main'], reps: 20}, {fixture: 'stealFM20', variants: ['main'], reps: 20}, {fixture: 'stealFM40', variants: ['main'], reps: 20}],
  steal: [{fixture: 'stealFM', variants: VARIANTS, reps: 30}, {fixture: 'steal', variants: VARIANTS, reps: 30}],
  ordinary: [{fixture: 'plainFM', variants: VARIANTS, reps: 30}, {fixture: 'plain', variants: VARIANTS, reps: 30}, {fixture: 'raiseOnceFM', variants: VARIANTS, reps: 30}],
  // Round 2: #654's own control (a plain view) with and without the delivery guard; the front read from the Process
  // Manager, and a watch after the guard's refusal, on the steal fixtures and the ordinary ones.
  rate2: [{fixture: 'stealView', variants: ['main', 'nodeliver'], reps: 30}, {fixture: 'stealFM', variants: ['main', 'nodeliver'], reps: 20}],
  steal2: [{fixture: 'steal', variants: VARIANTS2, reps: 30}, {fixture: 'stealFM', variants: VARIANTS2, reps: 30}],
  ordinary2: [{fixture: 'plainFM', variants: VARIANTS2, reps: 30}, {fixture: 'plain', variants: VARIANTS2, reps: 30}, {fixture: 'raiseOnceFM', variants: VARIANTS2, reps: 30}],
};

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
  const stop = () => new Promise(resolve => { child.once('close', resolve); child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); });
  return {lines, stop};
}

const r1 = v => v == null ? null : Math.round(v * 10) / 10;

// One row's reading of the fixture's and the engine's logs between `from` and `to` (Unix ms).
export function readRow(fixtureLog, engineLog, {from, to}) {
  const f = fixtureLog.filter(r => r.t >= from && r.t <= to);
  const e = engineLog.filter(r => r.t >= from && r.t <= to);
  const n = pred => f.filter(pred).length;
  const posted = e.find(r => r.kind === 'posted');
  const down = posted?.events?.find(ev => ev.type === 1), up = posted?.events?.find(ev => ev.type === 2);
  const steals = e.filter(r => r.kind === 'steal');
  const stealCall = f.find(r => r.event === 'stealCall');
  // The real activation: the first subtype 1 dequeued after the fixture's own activation call.
  const realSt1 = stealCall ? f.find(r => r.event === 'dequeue' && r.kind === 'st1' && r.u > stealCall.u) : null;
  const qDown = f.find(r => r.event === 'dequeue' && r.kind === 'down' && down && Math.abs(r.eu - down.u) < 0.5);
  const qUp = f.find(r => r.event === 'dequeue' && r.kind === 'up' && up && Math.abs(r.eu - up.u) < 0.5);
  const rel = r => (r && down ? r1(r.u - down.u) : null);
  const seq = [...f.filter(r => ['dequeue', 'process', 'window', 'view', 'action', 'watchdog', 'active', 'stealCall', 'discard', 'raised'].includes(r.event)).map(r => ({u: r.u, s:
      r.event === 'dequeue' ? `Q${r.kind}${r.depth ? `@${r.depth}` : ''}`
      : r.event === 'process' ? `P${r.kind}${r.inside === false ? '-out' : ''}`
      : r.event === 'window' ? `W${r.kind}${r.key ? 'k' : ''}`
      : r.event === 'view' ? `V${r.kind}`
      : r.event === 'action' ? 'ACTION'
      : r.event === 'watchdog' ? 'WATCHDOG'
      : r.event === 'active' ? r.state
      : r.event === 'stealCall' ? 'S'
      : r.event === 'raised' ? 'raised'
      : `X${r.level}:${r.mask}`})),
    ...e.filter(r => ['posted', 'steal', 'repairUp'].includes(r.kind)).map(r => ({u: r.u, s: r.kind === 'posted' ? 'E:posted' : r.kind === 'steal' ? `E:steal(${r.phase})` : 'E:repairUp'}))]
    .sort((a, b) => a.u - b.u).map(x => x.s);
  return {
    variant: e.find(r => r.kind === 'begin')?.variant ?? null,
    engineAnswer: e.find(r => r.kind === 'end')?.answer ?? null,
    posted: Boolean(posted),
    stealPhases: steals.map(s => s.phase),
    repairUps: e.filter(r => r.kind === 'repairUp').length,
    procDownInside: n(r => r.event === 'process' && r.kind === 'down' && r.inside === true),
    procUpInside: n(r => r.event === 'process' && r.kind === 'up' && r.inside === true),
    procDownOutside: n(r => r.event === 'process' && r.kind === 'down' && r.inside === false),
    qDown: n(r => r.event === 'dequeue' && r.kind === 'down'), qUp: n(r => r.event === 'dequeue' && r.kind === 'up'),
    qUpNested: n(r => r.event === 'dequeue' && r.kind === 'up' && r.depth > 0),
    viewUp: n(r => r.event === 'view' && r.kind === 'up'),
    guardPassed: (g => g ? {ns: g.ns, cps: g.cps, user: g.user, target: g.target} : null)(e.find(r => r.kind === 'guardPassed')),
    stealReadings: steals.map(s => ({phase: s.phase, ns: s.ns, cps: s.cps})),
    viewDown: n(r => r.event === 'view' && r.kind === 'down'), trackEnd: n(r => r.event === 'view' && r.kind === 'trackEnd'),
    actions: n(r => r.event === 'action'), watchdog: n(r => r.event === 'watchdog'),
    discards: f.filter(r => r.event === 'discard').map(r => `${r.level}:${r.mask}:${r.before}`),
    stolen: Boolean(stealCall), realActivation: Boolean(realSt1),
    // Times relative to the click's mouse down as the engine posted it (ms; negative is before).
    at: {upPosted: down && up ? r1(up.u - down.u) : null, stealCall: rel(stealCall), realSt1Dequeued: rel(realSt1), downDequeued: rel(qDown), upDequeued: rel(qUp),
      firstSteal: steals[0] ? rel(steals[0]) : null},
    seq,
  };
}

function windowReadings(rawLines, {from, to, fixture, person}) {
  // The Process Manager's front (the sampler's `cps`), which NSWorkspace's reading follows late.
  const lines = rawLines.map(l => ({...l, front: l.cps > 0 ? l.cps : l.front}));
  const before = lines.filter(l => l.t <= from).at(-1);
  const during = lines.filter(l => l.t > from && l.t <= to);
  const all = [before, ...during].filter(Boolean);
  const idx = (l, pid) => l.order.findIndex(e => e.startsWith(`${pid}:`));
  const above = l => { const f = idx(l, fixture), p = idx(l, person); return f >= 0 && (p < 0 || f < p); };
  // How long the fixture was the front app inside the window.
  let fixtureFrontMs = 0;
  for (let i = 0; i < all.length; i++) {
    const begin = Math.max(all[i].t, from), stop = i + 1 < all.length ? all[i + 1].t : to;
    if (all[i].front === fixture) fixtureFrontMs += Math.max(0, stop - begin);
  }
  return {
    fronts: [...new Set(all.map(l => l.front))],
    personFrontAtEnd: all.at(-1)?.front === person,
    fixtureFrontMs: r1(fixtureFrontMs),
    aboveAtEnd: all.length ? above(all.at(-1)) : null,
  };
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, pass: {type: 'string'}, reps: {type: 'string'}}});
  const plan = PASSES[values.pass];
  if (!values.out || !plan) { console.error('usage: steal-hosted.mjs --out <dir> --pass rate|steal|ordinary [--reps <n>]'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the #671 steal spike');
  const {scratch, home, report, finish} = stage({name: `steal671-${values.pass}`, issue: 671, out: values.out});
  report.pass = values.pass;
  report.rows = [];
  report.cells = {};
  const variantFile = join(home, '.cua-spike-671'), engineLogFile = join(home, 'spike671-engine.jsonl');
  let engine = null, watch = null, fixturePid = null;
  const render = r => `# #671 steal spike, pass ${r.pass}: ${r.result}\n${r.problem ? `problem: ${r.problem}\n` : ''}${Object.entries(r.cells).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`).join('\n')}\n`;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
    const app = join(scratch, 'Steal671.app'), macos = join(app, 'Contents/MacOS');
    fs.mkdirSync(macos, {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'steal-fixture'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
<key>CFBundleName</key><string>Steal671</string>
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
    const personFront = () => watch?.lines.at(-1)?.front === person;
    const bringPerson = async () => {
      execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      await waitFor(personFront, 'TextEdit did not come back to the front', 10_000);
    };

    for (const cell of plan) {
      const spec = FIXTURES[cell.fixture];
      const reps = Number(values.reps ?? cell.reps);
      const log = join(scratch, `fixture-${cell.fixture}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', app, '--args', '--log', log, '--mode', spec.mode, '--x', '400', '--y', '300',
        ...(spec.firstMouse ? ['--first-mouse', 'yes'] : []), ...(spec.control ? ['--control', spec.control] : []), ...(spec.delay ? ['--steal-delay', String(spec.delay)] : [])], {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), `the ${cell.fixture} fixture did not start`);
      fixturePid = ready.pid;
      watch = sampler(watcher, [person, fixturePid]);
      await sleep(500);
      if (!personFront()) await bringPerson();
      const point = {x: Math.round(ready.target.x + ready.target.width / 2), y: Math.round(ready.target.y + ready.target.height / 2)};
      for (let rep = 1; rep <= reps; rep++) {
        for (const variant of cell.variants) {
          const row = {fixture: cell.fixture, variant, rep};
          try {
            fs.writeFileSync(variantFile, `${variant}\n`);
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
              const m = result?.meta ?? {};
              row.answer = {ok: true, inputRoute: m.inputRoute ?? null, activationGuardMs: m.activationGuardMs ?? null, delivery: m.delivery ?? null};
            } catch (error) {
              row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 160), inputRoute: error?.meta?.inputRoute ?? null,
                activationGuardMs: error?.meta?.activationGuardMs ?? null, delivery: error?.meta?.delivery ?? null};
            }
            row.clickMs = Number(process.hrtime.bigint() - h0) / 1e6;
            const end = Date.now();
            await sleep(SETTLE_MS);
            row.read = readRow(readLines(log), readLines(engineLogFile), {from: start - 5, to: end + SETTLE_MS - 50});
            row.windows = windowReadings(watch.lines, {from: start - 5, to: end + SETTLE_MS - 50, fixture: fixturePid, person});
          } catch (error) {
            row.error = String(error?.message ?? error).slice(0, 300);
          }
          report.rows.push(row);
          const a = row.answer, r = row.read, d = a?.delivery;
          console.log(`steal671: ${cell.fixture}/${variant} #${rep} answer=${a?.ok ? 'ok' : a?.errorName} route=${a?.inputRoute} clickMs=${r1(row.clickMs)} guardMs=${a?.activationGuardMs} dGuardMs=${d?.guardMs ?? '-'} frontRestored=${d?.frontmostRestored ?? '-'}`
            + ` steals=${r?.stealPhases?.join('+') || '-'} repairUps=${r?.repairUps} proc=${r?.procDownInside}d/${r?.procUpInside}u q=${r?.qDown}d/${r?.qUp}u(nested ${r?.qUpNested}) view=${r?.viewDown} track=${r?.trackEnd} action=${r?.actions} watchdog=${r?.watchdog}`
            + ` stolen=${r?.stolen} at=${JSON.stringify(r?.at ?? {})} front@end=${row.windows?.personFrontAtEnd ? 'person' : row.windows?.fronts?.join('/')} fixtureFrontMs=${row.windows?.fixtureFrontMs} above@end=${row.windows?.aboveAtEnd}`
            + ` gp=${JSON.stringify(r?.guardPassed ?? null)} sr=${JSON.stringify(r?.stealReadings ?? [])} discards=${r?.discards?.join(';') || '-'} seq=${r?.seq?.join(',') ?? '-'}${row.error ? ` ERROR ${row.error}` : ''}`);
        }
      }
      for (const variant of cell.variants) {
        const rows = report.rows.filter(r => r.fixture === cell.fixture && r.variant === variant && !r.error);
        const count = pred => rows.filter(pred).length;
        const ms = rows.map(r => r.clickMs).sort((a, b) => a - b);
        const q = p => r1(ms[Math.min(ms.length - 1, Math.floor(p * ms.length))]);
        const stealAfter = r => r.read.stealPhases.some(p => p !== 'guard' && p !== 'precheck');
        report.cells[`${cell.fixture}/${variant}`] = {
          rows: rows.length,
          answers: Object.fromEntries([...new Set(rows.map(r => r.answer.ok ? 'ok' : r.answer.errorName))].map(k => [k, count(r => (r.answer.ok ? 'ok' : r.answer.errorName) === k)])),
          stealPhaseFirst: Object.fromEntries([...new Set(rows.map(r => r.read.stealPhases[0] ?? 'none'))].map(k => [k, count(r => (r.read.stealPhases[0] ?? 'none') === k)])),
          stealAfterGuard: count(stealAfter),
          posted: count(r => r.read.posted),
          downInsideNoUp: count(r => r.read.procDownInside >= 1 && r.read.procUpInside === 0),
          actionsOnce: count(r => r.read.actions === 1), actionsNone: count(r => r.read.actions === 0), actionsMore: count(r => r.read.actions > 1),
          watchdog: count(r => r.read.watchdog > 0),
          personFrontAtEnd: count(r => r.windows.personFrontAtEnd), aboveAtEnd: count(r => r.windows.aboveAtEnd),
          okButNoAction: count(r => r.answer.ok && r.read.actions !== 1),
          viewDownNoUp: count(r => r.read.viewDown >= 1 && r.read.viewUp === 0 && r.read.trackEnd === 0),
          upNotDequeued: count(r => r.read.posted && r.read.qUp === 0),
          // The guard's refusal ("came to the front"): how many left the fixture in front at the end.
          guardRefusals: count(r => r.read.stealPhases[0] === 'guard' || r.read.stealPhases[0] === 'precheck'),
          guardRefusalFrontLost: count(r => (r.read.stealPhases[0] === 'guard' || r.read.stealPhases[0] === 'precheck') && !r.windows.personFrontAtEnd),
          postedFrontLost: count(r => r.read.posted && !r.windows.personFrontAtEnd),
          // At the guard's pass: the Process Manager already had the fixture in front while NSWorkspace still read the person's app.
          guardPassedCpsTarget: count(r => r.read.guardPassed && r.read.guardPassed.cps === r.read.guardPassed.target),
          flashMs: (v => ({p50: v[Math.floor(v.length / 2)] ?? null, p90: v[Math.floor(v.length * 0.9)] ?? null, max: v.at(-1) ?? null}))(rows.filter(r => r.read.posted).map(r => r.windows.fixtureFrontMs).sort((a, b) => a - b)),
          clickMs: {p50: q(0.5), p90: q(0.9), mean: r1(ms.reduce((s, v) => s + v, 0) / (ms.length || 1))},
          guardMsP50: r1(rows.map(r => r.answer.activationGuardMs ?? 0).sort((a, b) => a - b)[Math.floor(rows.length / 2)]),
        };
        console.log(`steal671-cell: ${cell.fixture}/${variant} ${JSON.stringify(report.cells[`${cell.fixture}/${variant}`])}`);
      }
      await watch.stop();
      watch = null;
      try { process.kill(fixturePid); } catch {}
      fixturePid = null;
      await sleep(1_000);
    }
    return finish(0, render);
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
    return finish(2, render);
  } finally {
    await watch?.stop();
    if (fixturePid) { try { process.kill(fixturePid); } catch {} }
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
