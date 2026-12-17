#!/usr/bin/env node
// #521's AppKit cells on a GitHub-hosted macOS runner: ci-kit gate `recreated-label` (dispatch only, .github/ci-kit.yml;
// ./recreated-label-gate.sh), main's engine and then this branch's in the same job, one after the other.
//
// The stale-point guard took a control re-created in place (#296's match, #305's re-created identity) on its role, its
// frame and the record, a label only ever refusing it; since #521 the label must verify it. Each row is the engine's own
// shared-mode observation and click through its client, the AppKit fixture (./fixtures/recreate-fixture.swift) behind
// TextEdit: reset (control A), get_app_state, the fixture replaces A in place with another control B, click at A's point
// in the observation's pixels. A click that answers ok while B logs the press is a press of the replacement.
//
//   run --engine <label> --out <dir>   one engine's rows (the engine approved under $HOME)
//   judge --out <dir>                  <dir>/main and <dir>/branch compared (`judge`)
// Writes report.json and report.md under <dir> (judge: <dir>/verdict.*). Exit 0 PASS, 1 FAIL, 3 NO VERDICT, 2 setup.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';
import {getState} from './live-device.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/recreate-fixture.swift', import.meta.url));
const BUNDLE_ID = 'dev.cua.recreate-fixture';
export const REPS = 8, TIMING_REPS = 30, WARMUP_ROWS = 1, TIMING_WARMUP_ROWS = 3;
/// How much slower than main the plain click's p50 may be: 5 ms or 5 %, whichever is more (#192: no slowdown beyond the
/// runner's noise; the same allowance as the refusal-watch gate's).
export const p50Tolerance = mainP50 => Math.max(5, 0.05 * mainP50);

/// The cells: the role, the window's own buttons removed, a surviving group over the point, A's and B's title, and what
/// the judge requires (`kind`). Every cell's window is bare: a standard window's close and minimize buttons leave every
/// re-created match refused on main (#711). The timing cells (#192) run 30 rows: `plain` never swaps (a click on an
/// unchanged control), and `timing-direct` and `timing-over` are verified re-creations, the path #521's reads were added to.
export const CELLS = Object.freeze({
  'none-direct': {role: 'button', over: false, a: 'none', b: 'none', path: '#296', kind: 'unverified'},
  'none-over': {role: 'button', over: true, a: 'none', b: 'none', path: '#305', kind: 'unverified'},
  'onesided-direct': {role: 'button', over: false, a: 'text:Archive', b: 'none', path: '#296', kind: 'unverified'},
  'onesided-over': {role: 'button', over: true, a: 'text:Archive', b: 'none', path: '#305', kind: 'unverified'},
  'onesided-checkbox': {role: 'checkbox', over: false, a: 'text:Archive', b: 'none', path: '#296', kind: 'unverified'},
  'same-direct': {role: 'button', over: false, a: 'text:Archive', b: 'text:Archive', path: '#296', kind: 'verified'},
  'same-over': {role: 'button', over: true, a: 'text:Archive', b: 'text:Archive', path: '#305', kind: 'verified'},
  'differ-direct': {role: 'button', over: false, a: 'text:Archive', b: 'text:Delete', path: '#296', kind: 'refused'},
  plain: {role: 'button', over: false, a: 'text:Archive', b: 'text:Archive', path: '-', kind: 'timing', swap: false, expect: 'pressedA'},
  'timing-direct': {role: 'button', over: false, a: 'text:Archive', b: 'text:Archive', path: '#296', kind: 'timing', expect: 'pressedB'},
  'timing-over': {role: 'button', over: true, a: 'text:Archive', b: 'text:Archive', path: '#305', kind: 'timing', expect: 'pressedB'},
});

const readLines = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const quantile = (values, p) => { const v = values.filter(x => typeof x === 'number').sort((a, b) => a - b); return v.length ? r1(v[Math.min(v.length - 1, Math.floor(p * v.length))]) : null; };
export const STALE_REFUSALS = new Set(['nodeGone', 'interactiveHit', 'pressedOther']);

/// One row's outcome: `pressedB` (ok, B pressed), `pressedA` (ok, the unchanged control pressed), `refused` (the guard's
/// refusal, nothing pressed), or what went otherwise.
export function outcomeOf(row) {
  if (row.error) return 'invalid';
  const pressed = new Set(row.clicks.map(c => c.id));
  if (row.answer?.ok) return pressed.size === 1 ? `pressed${[...pressed][0]}` : pressed.size ? 'pressedBoth' : 'okNothingPressed';
  if (pressed.size) return 'refusedButPressed';
  return row.answer?.errorName === 'screenChangedSinceScreenshot' && STALE_REFUSALS.has(row.answer?.stalePoint?.reason) ? 'refused' : `error:${row.answer?.errorName ?? '?'}`;
}

/// One cell's summary of its scored rows.
export function summarize(rows) {
  const good = rows.filter(r => !r.error);
  const outcomes = {};
  for (const r of good) outcomes[outcomeOf(r)] = (outcomes[outcomeOf(r)] ?? 0) + 1;
  const reasons = {};
  for (const r of good) {
    const sp = r.answer?.stalePoint;
    const key = sp ? `${sp.verdict}/${sp.reason}${sp.identity ? `/${sp.identity}` : ''}${sp.recordedHitBy ? `/${sp.recordedHitBy}` : ''}${sp.labelUnverified ? '/labelUnverified' : ''}` : 'none';
    reasons[key] = (reasons[key] ?? 0) + 1;
  }
  return {rows: good.length, errors: rows.length - good.length, outcomes, reasons,
    labelUnverified: good.filter(r => r.answer?.stalePoint?.labelUnverified === true).length,
    clickMs: {p50: quantile(good.map(r => r.clickMs), 0.5), p90: quantile(good.map(r => r.clickMs), 0.9)},
    guardMs: {p50: quantile(good.map(r => r.answer?.stalePoint?.ms), 0.5), p90: quantile(good.map(r => r.answer?.stalePoint?.ms), 0.9)}};
}

/// The verdict on main's and the branch's cells (`summarize`'s, by name), by each cell's kind:
/// - unverified: main pressed B in at least 3 of 4 rows (else the shape did not reproduce: NO VERDICT); the branch refused
///   every row, nothing pressed, each refusal the label veto's (`labelUnverified`);
/// - verified: both pressed B in every row (a re-creation whose label verifies it is kept, as on main);
/// - refused: both refused every row, nothing pressed, and the branch's refusals none of them the veto's;
/// - timing: every row of both its `expect` (the unchanged control pressed, or the verified replacement), and the branch's
///   guard p50 (`stalePoint.ms`, the verdict whole, #521's reads in it) no slower than main's by more than `p50Tolerance`;
///   the plain click's p50 too (#192). A re-created cell's click p50 is reported, not judged: the engines run one after
///   the other, and in run 49900766964 the same verified swap's click p50 was 9.5 ms slower on the branch in one cell and
///   9.1 ms faster in another, its guard p50 within 0.9 ms of main's in both, the gap outside the guard.
/// A timing cell with no click or guard p50 on either engine (no `stalePoint.ms` read) is NO VERDICT.
/// -> {result: PASS|FAIL|NO VERDICT, why: [...]}.
export function judge(main, branch, cells = CELLS) {
  const fails = [], unsure = [];
  for (const name of Object.keys(cells)) {
    for (const [label, cell] of [['main', main[name]], ['branch', branch[name]]]) {
      if (!cell || cell.rows === 0) unsure.push(`${label} has no rows for ${name}`);
      else if (cell.errors > cell.rows / 10) unsure.push(`${label} ${name}: ${cell.errors} rows failed in the harness`);
    }
  }
  if (unsure.length) return {result: 'NO VERDICT', why: unsure};
  const all = (cell, outcome) => (cell.outcomes[outcome] ?? 0) === cell.rows;
  for (const [name, spec] of Object.entries(cells)) {
    const m = main[name], b = branch[name];
    if (spec.kind === 'unverified') {
      if ((m.outcomes.pressedB ?? 0) * 4 < m.rows * 3) unsure.push(`${name}: main pressed B in ${m.outcomes.pressedB ?? 0} of ${m.rows} rows; the shape did not reproduce`);
      if (!all(b, 'refused')) fails.push(`${name}: the branch answered ${JSON.stringify(b.outcomes)}, not a refusal every row`);
      if (b.labelUnverified !== b.rows) fails.push(`${name}: ${b.labelUnverified} of ${b.rows} refusals carried labelUnverified`);
    } else if (spec.kind === 'verified') {
      if (!all(b, 'pressedB')) fails.push(`${name}: the branch answered ${JSON.stringify(b.outcomes)}, main ${JSON.stringify(m.outcomes)}`);
      if (!all(m, 'pressedB')) unsure.push(`${name}: main answered ${JSON.stringify(m.outcomes)}`);
    } else if (spec.kind === 'refused') {
      if (!all(b, 'refused') || !all(m, 'refused')) fails.push(`${name}: branch ${JSON.stringify(b.outcomes)}, main ${JSON.stringify(m.outcomes)}`);
      if (b.labelUnverified) fails.push(`${name}: ${b.labelUnverified} refusals were the veto's, not #296's own`);
    } else if (spec.kind === 'timing') {
      if (!all(b, spec.expect) || !all(m, spec.expect)) fails.push(`${name}: branch ${JSON.stringify(b.outcomes)}, main ${JSON.stringify(m.outcomes)}`);
      // A cell without its timings measured nothing: no p50 is read as zero.
      const timed = [m.clickMs.p50, b.clickMs.p50, m.guardMs.p50, b.guardMs.p50].every(Number.isFinite);
      if (!timed) { unsure.push(`${name}: no timing (click p50 ${m.clickMs.p50} / ${b.clickMs.p50}, guard p50 ${m.guardMs.p50} / ${b.guardMs.p50})`); continue; }
      if (spec.swap === false && b.clickMs.p50 - m.clickMs.p50 > p50Tolerance(m.clickMs.p50)) fails.push(`${name}: click p50 ${b.clickMs.p50} ms, main ${m.clickMs.p50} ms`);
      if (b.guardMs.p50 - m.guardMs.p50 > p50Tolerance(m.guardMs.p50)) fails.push(`${name}: guard p50 ${b.guardMs.p50} ms, main ${m.guardMs.p50} ms`);
    }
  }
  if (fails.length) return {result: 'FAIL', why: fails};
  if (unsure.length) return {result: 'NO VERDICT', why: unsure};
  return {result: 'PASS', why: Object.entries(cells).filter(([, spec]) => spec.kind === 'timing').map(([name]) =>
    `${name}: click p50 ${branch[name].clickMs.p50} ms, main ${main[name].clickMs.p50} ms; guard p50 ${branch[name].guardMs.p50} ms, main ${main[name].guardMs.p50} ms`)};
}

async function run({label, out}) {
  assertGithubHosted(process.env, process.platform, 'the recreated-label cells');
  const {scratch, home, report, finish} = stage({name: `recreated-label-${label}`, issue: 521, out});
  Object.assign(report, {engineLabel: label, rows: [], cells: {}});
  let engine = null, fixturePid = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
    const appPath = join(scratch, 'Recreate.app'), macos = join(appPath, 'Contents/MacOS');
    fs.mkdirSync(macos, {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'recreate-fixture'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(appPath, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
<key>CFBundleName</key><string>Recreate</string>
<key>CFBundleExecutable</key><string>recreate-fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', appPath], {stdio: 'inherit'});
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come to the front');
    const personFront = () => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID;
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});

    for (const [name, cell] of Object.entries(CELLS)) {
      const log = join(scratch, `fixture-${name}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', appPath, '--args', '--log', log, '--role', cell.role, '--over', cell.over ? 'yes' : 'no',
        '--bare', 'yes', '--a-title', cell.a, '--b-title', cell.b, '--x', '420', '--y', '320'], {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), `the ${name} fixture did not start`);
      fixturePid = ready.pid;
      await sleep(800);
      if (!personFront()) execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      const point = {x: Math.round(ready.target.x + ready.target.width / 2), y: Math.round(ready.target.y + ready.target.height / 2)};
      const timing = cell.kind === 'timing';
      const rows = [];
      const warmups = timing ? TIMING_WARMUP_ROWS : WARMUP_ROWS, reps = timing ? TIMING_REPS : REPS;
      for (let rep = 1 - warmups; rep <= reps; rep++) {
        const row = {cell: name, rep, ...(rep < 1 ? {warmup: true} : {})};
        try {
          const resets = readLines(log).filter(r => r.event === 'reset').length;
          process.kill(fixturePid, 'SIGUSR2');
          await waitFor(() => readLines(log).filter(r => r.event === 'reset').length > resets, 'the fixture did not reset', 5_000);
          if (!personFront()) { execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000}); await sleep(500); }
          await sleep(600);
          const shot = await getState(engine.client, appPath, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot;
          if (!win || !image) throw new Error('no observation frame or screenshot');
          if (cell.swap !== false) {
            const swaps = readLines(log).filter(r => r.event === 'swapped').length;
            process.kill(fixturePid, 'SIGUSR1');
            await waitFor(() => readLines(log).filter(r => r.event === 'swapped').length > swaps, 'the fixture did not swap', 5_000);
            await sleep(400);  // A released before the click, its handle then answering kAXErrorInvalidUIElement
          }
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          const t0 = Date.now();
          const h0 = process.hrtime.bigint();
          try {
            const {result} = await engine.client.execute('click', {app: appPath, x, y}, {lineage: shot.lineage});
            const m = result?.meta ?? {};
            row.answer = {ok: true, route: m.inputRoute ?? null, stalePoint: m.stalePoint ?? null};
          } catch (error) {
            const m = error?.meta ?? {};
            row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300),
              route: m.inputRoute ?? null, stalePoint: m.stalePoint ?? null};
          }
          row.clickMs = r1(Number(process.hrtime.bigint() - h0) / 1e6);
          await sleep(900);
          row.clicks = readLines(log).filter(r => (r.event === 'click' && r.kind === 'down') || r.event === 'press').filter(r => r.t >= t0 - 5);
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
          row.clicks = [];
        }
        row.outcome = outcomeOf(row);
        report.rows.push(row);
        if (!row.warmup) rows.push(row);
        const sp = row.answer?.stalePoint;
        console.log(`recreated-label: ${label} ${name} ${row.warmup ? 'warm-up' : `#${rep}`} ${row.outcome} route=${row.answer?.route ?? '-'}`
          + ` stalePoint=${sp ? `${sp.verdict}/${sp.reason}/${sp.identity ?? '-'}${sp.recordedHitBy ? `/${sp.recordedHitBy}` : ''}${sp.labelUnverified ? '/labelUnverified' : ''} ${sp.ms}ms` : '-'}`
          + ` clickMs=${row.clickMs ?? '-'}${row.error ? ` ERROR ${row.error}` : ''}`);
      }
      report.cells[name] = summarize(rows);
      console.log(`recreated-label-cell: ${label} ${name} ${JSON.stringify(report.cells[name])}`);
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

const renderRun = r => `# recreated-label (#521), ${r.engineLabel} engine ${r.engine?.engineVersion ?? '?'}: ${r.result}\n`
  + `${r.problem ? `problem: ${r.problem}\n` : ''}${Object.entries(r.cells ?? {}).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`).join('\n')}\n`;

export function verdictTable(main, branch, cells = CELLS) {
  const fmt = c => (c ? `${Object.entries(c.outcomes).map(([k, v]) => `${k} ${v}`).join(', ')}` : '-');
  const lines = ['| cell | path | A -> B | kind | main | branch | branch labelUnverified | guard p50 ms main / branch |', '|---|---|---|---|---|---|---|---|'];
  for (const [name, spec] of Object.entries(cells)) {
    lines.push(`| ${name} | ${spec.path} | ${spec.a} -> ${spec.swap === false ? '(no swap)' : spec.b} | ${spec.kind} | ${fmt(main[name])} | ${fmt(branch[name])} | ${branch[name]?.labelUnverified ?? '-'} | ${main[name]?.guardMs.p50 ?? '-'} / ${branch[name]?.guardMs.p50 ?? '-'} |`);
  }
  return lines;
}

function judgeRuns({out}) {
  const read = label => JSON.parse(fs.readFileSync(join(out, label, 'report.json'), 'utf8'));
  const main = read('main'), branch = read('branch');
  const problems = [main, branch].filter(r => r.result !== 'PASS').map(r => `${r.engineLabel}: ${r.result}${r.problem ? ` (${r.problem.split('\n')[0]})` : ''}`);
  const verdict = problems.length ? {result: 'NO VERDICT', why: problems} : judge(main.cells, branch.cells);
  const lines = [`# recreated-label (#521): ${verdict.result}`, '', ...verdict.why.map(w => `- ${w}`), '',
    `- main: engine ${main.engine?.engineVersion} build ${String(main.engine?.build ?? '?').slice(0, 12)}; branch: engine ${branch.engine?.engineVersion} build ${String(branch.engine?.build ?? '?').slice(0, 12)}`, '',
    ...verdictTable(main.cells ?? {}, branch.cells ?? {})];
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(join(out, 'verdict.json'), `${JSON.stringify({...verdict, main: {engine: main.engine, cells: main.cells}, branch: {engine: branch.engine, cells: branch.cells}}, null, 2)}\n`);
  fs.writeFileSync(join(out, 'verdict.md'), text);
  process.stdout.write(text);
  return {PASS: 0, FAIL: 1, 'NO VERDICT': 3}[verdict.result];
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const {values} = parseArgs({args: rest, options: {out: {type: 'string'}, engine: {type: 'string'}}});
  const usage = () => { console.error('usage: recreated-label-hosted.mjs run --engine <label> --out <dir> | judge --out <dir>'); return 2; };
  if (!values.out) return usage();
  if (command === 'run' && values.engine) return run({label: values.engine, out: values.out});
  if (command === 'judge') return judgeRuns({out: values.out});
  return usage();
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
