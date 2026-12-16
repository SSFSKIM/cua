#!/usr/bin/env node
// #708 on a GitHub-hosted macOS runner: ci-kit gate `full-read-index` (dispatch only, .github/ci-kit.yml), after the
// run's own engine is built and approved in a disposable home that is $HOME here. An element index the model kept from
// one full read must name the same element after the next full read, or be refused; never another element. Calculator
// (the case #205's dogfood met: 131 clicks, each one element off, each answered ok) is driven the way a cell drives it:
// cua's facade (src/cua-api/create-tinysky-alt.mjs, its Sky proxy and the macOS binder) over cua's engine service
// (src/services/engine/service.mjs, its approvals accepted) over the engine's client, one engine connection per round.
// Two lanes share the engine and Calculator, their rounds interleaved: `fix`, this checkout's facade, service and
// client; and `control`, the same three files of main before the fix (CONTROL_COMMIT, a tree the gate extracts and
// extracts from this repository's history, or --control names), which renumbers a full read from 0.
//
//   freshBind   getApp on a new connection, fix and control in turn on the same Calculator state: the same text, byte
//               for byte (the fix changes nothing of a first read).
//   rounds      per lane and round, on a new connection: getApp (the fresh bind) and the Seven key's index cached from
//               it; the clear key twice, then 1 + 2 = clicked by the bind's indexes (the view changes); getApp again
//               (a full read); a click by the cached index; then a full read to see where it landed. Then the engine
//               connection is released (as end_task does) and the app read again on the new lineage, and the cached
//               index clicked once more.
//   cost        every full read on a connection already observing (getApp again and getAXState({disableDiffing:
//               true}), the extra reads per round included) timed in the cell, p50 and p95 per lane, and the size of
//               each read.
// The fix passes every round when the cached index's line in the second read is the Seven key, the click answered ok
// and the display then reads 7; or the line is gone and the click was refused with nothing pressed. After the release
// the cached index must be refused. The control reproduces #708 in a round when that line is another element and the
// click answered ok. The gate passes when the fix passes every round and the control reproduced in at least one: else
// the cell could not tell the two apart.
//
//   node scripts/native-matrix/full-read-index-hosted.mjs --out <dir> [--control <tree>] [--rounds <n>] [--reads <n>]
// Writes <dir>/report.json and report.md. Exit 0 PASS, 1 FAIL, 2 when the stage failed.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {stopEngine} from './focus-space-stage.mjs';
import {engineNodeRepl} from './goldens-device.mjs';

export const CALCULATOR = 'com.apple.calculator';
// main before #708's fix (1dbcf4eee, the merge of #707): its service sends getApp's disableDiff to the engine and
// numbers the new lineage from 0.
export const CONTROL_COMMIT = '1dbcf4eeeec7d93a54bca6a31ee581490949c148';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const sleep = ms => new Promise(done => setTimeout(done, ms));
async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(250);
  }
}

// ---- Reading the text -------------------------------------------------------------------------------------------

// Calculator writes bidirectional marks around its numbers; they are not the model's concern here.
const plain = text => String(text ?? '').replace(/[‎‏‪-‮⁦-⁩]/g, '');
// The element lines of a text: {index, depth, text} (text after the index).
export const elementLines = text => plain(text).split('\n').flatMap(line => {
  const m = /^(\t*)(\d+) (.*)$/.exec(line);
  return m ? [{index: Number(m[2]), depth: m[1].length, text: m[3]}] : [];
});
// The text of the element line numbered `index`, or null when the text prints none.
export const lineAt = (text, index) => elementLines(text).find(line => line.index === index)?.text ?? null;

// Calculator's keys: the identifier its buttons carry (`ID: Seven`, #205's dogfood), or the glyph or word they show as
// their title or description.
export const KEYS = Object.freeze({
  clear: {id: '(?:All)?Clear', glyph: '(?:AC|C|All Clear|Clear)'},
  one: {id: 'One', glyph: '(?:1|one)'},
  two: {id: 'Two', glyph: '(?:2|two)'},
  seven: {id: 'Seven', glyph: '(?:7|seven)'},
  add: {id: 'Add', glyph: '(?:\\+|add|plus)'},
  equals: {id: 'Equals', glyph: '(?:=|equals)'},
});
export function isKey(text, key) {
  const {id, glyph} = KEYS[key];
  if (!/^button\b/.test(text ?? '')) return false;
  return new RegExp(`\\bID: ${id}(?=,|$)`).test(text) || new RegExp(`^button ${glyph}(?=,|$)`, 'i').test(text)
    || new RegExp(`\\bDescription: ${glyph}(?=,|$)`, 'i').test(text);
}
export const keyIndex = (text, key) => elementLines(text).find(line => isKey(line.text, key))?.index ?? null;
// The lines that are not buttons, which hold the display.
const displayLines = text => elementLines(text).filter(line => !/^button\b/.test(line.text)).map(line => line.text);
// Whether a read shows 7 on its own in a line the previous read did not have: the display after a 7 began a new entry.
export function showsSeven(before, after) {
  const had = new Set(displayLines(before));
  return displayLines(after).some(line => !had.has(line) && /(^|[^\d.,])7$/.test(line));
}

const quantile = (values, q) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] * 10) / 10;
};
export const summary = values => ({n: values.length, p50: quantile(values, 0.5), p95: quantile(values, 0.95)});
const REFUSALS = new Set(['elementNoLongerValid', 'invalidElementID']);

// ---- The verdict ------------------------------------------------------------------------------------------------

// One round of a lane, from what it recorded: {addressed, same, refused, landed, reproduced, afterRelease}.
export function judgeRound(round) {
  const addressed = round.second == null || round.seven == null ? null : lineAt(round.second, round.seven);
  const same = addressed !== null && isKey(addressed, 'seven');
  const refused = round.answer?.ok === false && REFUSALS.has(round.answer.errorName);
  const landed = round.answer?.ok === true && showsSeven(round.second, round.third);
  const releasedRefused = round.afterRelease?.answer?.ok === false && REFUSALS.has(round.afterRelease.answer.errorName);
  const problems = [];
  if (round.seven == null) problems.push('no Seven key in the fresh bind');
  if (round.problem) problems.push(round.problem);
  const fixPass = round.seven != null && !round.problem && ((same && landed) || (addressed === null && refused)) && releasedRefused;
  if (round.seven != null && !round.problem) {
    if (addressed !== null && !same) problems.push(`the cached index ${round.seven} names "${addressed}" after the full read`);
    if (same && !landed) problems.push(`the click on Seven answered ${round.answer?.ok ? 'ok' : round.answer?.errorName} and the display does not read 7`);
    if (addressed === null && !refused) problems.push(`the cached index is not printed and the click answered ${round.answer?.ok ? 'ok' : round.answer?.errorName}`);
    if (!releasedRefused) problems.push(`after the release the cached index answered ${round.afterRelease?.answer?.ok ? 'ok' : round.afterRelease?.answer?.errorName ?? 'nothing'}`);
  }
  return {addressed, same, refused, landed, releasedRefused, fixPass, reproduced: addressed !== null && !same && round.answer?.ok === true, problems};
}

// -> {lanes: {fix, control}, freshBind, pass}.
export function judge(run) {
  const lanes = {};
  for (const lane of ['fix', 'control']) {
    const rounds = (run.rounds ?? []).filter(round => round.lane === lane).map(round => ({round: round.round, ...judgeRound(round)}));
    lanes[lane] = {rounds: rounds.length, passed: rounds.filter(r => r.fixPass).length, reproduced: rounds.filter(r => r.reproduced).length,
      sameElement: rounds.filter(r => r.same && r.landed).length, refusedInstead: rounds.filter(r => r.addressed === null && r.refused).length,
      problems: rounds.filter(r => !r.fixPass).map(r => `round ${r.round}: ${r.problems.join('; ') || 'not passed'}`)};
  }
  const fresh = run.freshBind ?? {};
  const freshBind = {identical: typeof fresh.fix === 'string' && fresh.fix.length > 0 && fresh.fix === fresh.control && fresh.control === fresh.controlAgain,
    stable: typeof fresh.control === 'string' && fresh.control === fresh.controlAgain};
  const pass = lanes.fix.rounds > 0 && lanes.fix.passed === lanes.fix.rounds && lanes.control.reproduced > 0 && freshBind.identical;
  return {lanes, freshBind, pass};
}

export function render(report) {
  const v = report.verdict ?? {};
  const lines = [`# full-read-index (#708): ${report.result ?? '?'}`, '',
    `- engine ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; macOS ${report.os ?? '?'}; control ${String(report.control?.commit ?? '?').slice(0, 12)}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  if (v.freshBind) lines.push(`- fresh bind: fix and control ${v.freshBind.identical ? 'byte-identical' : 'DIFFER'} (control stable: ${v.freshBind.stable})`);
  lines.push('', '| lane | rounds | fix rule passed | same element pressed | refused instead | another element pressed, ok |', '|---|---|---|---|---|---|');
  for (const [lane, l] of Object.entries(v.lanes ?? {})) lines.push(`| ${lane} | ${l.rounds} | ${l.passed} | ${l.sameElement} | ${l.refusedInstead} | ${l.reproduced} |`);
  lines.push('', '| lane | full read ms p50 | p95 | n | characters p50 (second read) | first index after release |', '|---|---|---|---|---|---|');
  for (const [lane, c] of Object.entries(report.cost ?? {})) lines.push(`| ${lane} | ${c.ms?.p50 ?? '?'} | ${c.ms?.p95 ?? '?'} | ${c.ms?.n ?? 0} | ${c.chars?.p50 ?? '?'} | ${c.firstIndexAfterRelease ?? '?'} |`);
  for (const [lane, l] of Object.entries(v.lanes ?? {})) if (lane === 'fix' && l.problems.length) lines.push('', `- fix problems: ${l.problems.join(' | ')}`);
  return `${lines.join('\n')}\n`;
}

// ---- The run ----------------------------------------------------------------------------------------------------

const brief = meta => (meta ? Object.fromEntries(['cua/inputRoute', 'cua/elementClick', 'cua/engineMs'].filter(k => meta[k] != null).map(k => [k, meta[k]])) : {});
async function answerOf(fn, meta) {
  try {
    await fn();
    return {ok: true, meta: brief(meta)};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300), meta: brief(meta)};
  }
}

// A lane's stack: its facade over its service over its client, the files of `root`.
async function laneStack(root) {
  const load = path => import(pathToFileURL(join(root, path)).href);
  const [{createService}, {createEngineClient}] = await Promise.all([load('src/services/engine/service.mjs'), load('src/services/engine/client.mjs')]);
  return {root, createService, createEngineClient, facade: null, load};
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, control: {type: 'string'}, rounds: {type: 'string'}, reads: {type: 'string'}}});
  if (!values.out) { console.error('usage: full-read-index-hosted.mjs --out <dir> [--control <tree>] [--rounds <n>] [--reads <n>]'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the full-read-index cells');
  const rounds = values.rounds ? Number(values.rounds) : 8, extraReads = values.reads ? Number(values.reads) : 10;
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'full-read-index');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'full-read-index', issue: 708, started: new Date().toISOString(), control: {commit: CONTROL_COMMIT, tree: values.control ?? null}, run: {rounds: [], freshBind: {}}, timings: {fix: [], control: []}, sizes: {fix: [], control: []}};
  const write = () => {
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
  };
  let code = 2;
  const saved = globalThis.nodeRepl;
  try {
    try { report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim(); } catch {}
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    // The control's files (the facade reads its documents from docs/cua-api), from the repository's history.
    const control = values.control ? resolve(values.control) : join(scratch, 'control');
    if (!values.control) {
      fs.mkdirSync(control, {recursive: true});
      execFileSync('/bin/sh', ['-c', 'git -C "$1" archive "$2" src docs/cua-api | tar -x -C "$3"', 'sh', ROOT, CONTROL_COMMIT, control], {stdio: ['ignore', 'ignore', 'inherit'], timeout: 120_000});
    }
    if (!fs.existsSync(join(control, 'src/services/engine/service.mjs'))) throw new Error(`the control tree ${control} holds no service`);

    execFileSync('/usr/bin/open', ['-a', 'Calculator'], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => runningApps(CALCULATOR)[0]?.pid, 'Calculator did not register');
    await waitFor(() => frontmostProcess()?.bundleId === CALCULATOR, 'Calculator did not come to the front');
    await sleep(1_500);
    stopEngine();

    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const meta = {};
    const writes = [];
    let active = null;   // the service the facades' Sky proxy answers through
    globalThis.nodeRepl = {
      rpc: async (_name, request) => { const answer = await active.handleRpc(request); return answer === undefined ? null : JSON.parse(JSON.stringify(answer)); },
      write: (text, name) => { writes.push({name, text: String(text)}); }, emitImage: async () => {}, requestMeta: {}, env: {},
    };
    const lanes = {fix: await laneStack(ROOT), control: await laneStack(control)};
    // A new engine connection and service for `lane`, made the one the facades answer through.
    const connect = lane => {
      const stack = lanes[lane];
      const client = stack.createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath});
      const service = stack.createService({client, nodeRepl: {
        env: {CUA_ENGINE_SCREENSHOTS: screenshots}, requestMeta: {},
        createElicitation: async () => ({action: 'accept', content: null}),
        setResponseMeta: value => Object.assign(meta, value), emitContentItem: () => {},
        withSuspendedTimeout: fn => fn(),
      }});
      active = service;
      return client;
    };
    for (const lane of ['fix', 'control']) {
      const client = connect(lane);
      try {
        const {create_tinysky_alt} = await lanes[lane].load('src/cua-api/create-tinysky-alt.mjs');
        lanes[lane].facade = await create_tinysky_alt({browser: false});
      } finally { await client.release(); client.close(); }
    }
    const states = () => writes.filter(w => w.name === 'cua.state').map(w => w.text);
    // A read the facade writes (getApp with emit): its text and the time it took.
    const timed = async (lane, fn, {record = true} = {}) => {
      const before = states().length;
      for (const key of Object.keys(meta)) delete meta[key];
      const t0 = performance.now();
      const value = await fn();
      const ms = performance.now() - t0;
      const text = typeof value === 'string' ? value : states().slice(before).at(-1);
      if (record) { report.timings[lane].push({ms: Math.round(ms * 10) / 10, engineMs: meta['cua/engineMs'] ?? null}); report.sizes[lane].push(String(text ?? '').length); }
      return {value, text, ms};
    };
    const facadeOf = lane => lanes[lane].facade;

    // The same Calculator state read by a fresh bind on each lane: cleared first, through the fix's stack.
    {
      const client = connect('fix');
      try {
        const {value: calc, text} = await timed('fix', () => facadeOf('fix').getApp(CALCULATOR), {record: false});
        const clear = keyIndex(text, 'clear');
        for (let i = 0; i < 2 && clear != null; i++) await answerOf(() => calc.click(clear), meta);
      } finally { await client.release(); client.close(); }
      await sleep(500);
      for (const [lane, key] of [['control', 'control'], ['fix', 'fix'], ['control', 'controlAgain']]) {
        const c = connect(lane);
        try { report.run.freshBind[key] = (await timed(lane, () => facadeOf(lane).getApp(CALCULATOR), {record: false})).text; } finally { await c.release(); c.close(); }
      }
      write();
    }

    for (let r = 0; r < rounds; r++) {
      for (const lane of r % 2 === 0 ? ['control', 'fix'] : ['fix', 'control']) {
        const round = {lane, round: r};
        report.run.rounds.push(round);
        const client = connect(lane);
        try {
          const cua = facadeOf(lane);
          const first = await timed(lane, () => cua.getApp(CALCULATOR), {record: false});
          round.first = first.text;
          round.seven = keyIndex(first.text, 'seven');
          const indexes = Object.fromEntries(['clear', 'one', 'add', 'two', 'equals'].map(key => [key, keyIndex(first.text, key)]));
          round.indexes = indexes;
          const calc = first.value;
          // The view changes: cleared, then 1 + 2 =, every click by the fresh bind's indexes.
          round.changes = [];
          for (const key of ['clear', 'clear', 'one', 'add', 'two', 'equals']) {
            if (indexes[key] == null) { round.changes.push({key, missing: true}); continue; }
            round.changes.push({key, ...(await answerOf(() => calc.click(indexes[key]), meta))});
            await sleep(150);
          }
          await sleep(500);
          // The full read the model takes after the calculation, then the click by the index it kept.
          const second = await timed(lane, () => cua.getApp(CALCULATOR));
          round.second = second.text;
          const again = second.value;
          round.answer = round.seven == null ? null : await answerOf(() => again.click(round.seven), meta);
          await sleep(700);
          round.third = (await timed(lane, () => again.getAXState({disableDiffing: true, emit: false}))).text;
          for (let i = 0; i < extraReads; i++) await timed(lane, () => again.getAXState({disableDiffing: true, emit: false}));
          // The engine connection released (end_task), the app read again on a new lineage, and the cached index clicked.
          await client.release();
          const renewed = await timed(lane, () => again.getAXState({emit: false}), {record: false});
          round.afterRelease = {text: renewed.text, firstIndex: elementLines(renewed.text)[0]?.index ?? null, chars: renewed.text?.length ?? null,
            addressed: round.seven == null ? null : lineAt(renewed.text, round.seven)};
          round.afterRelease.answer = round.seven == null ? null : await answerOf(() => again.click(round.seven), meta);
          await sleep(500);
        } catch (error) {
          round.problem = String(error?.message ?? error).slice(0, 400);
        } finally {
          try { await client.release(); } catch {}
          client.close();
        }
        process.stderr.write(`full-read-index: round ${r} ${lane}: ${JSON.stringify(judgeRound(round))}\n`);
        write();
      }
    }

    report.cost = Object.fromEntries(['fix', 'control'].map(lane => [lane, {
      ms: summary(report.timings[lane].map(t => t.ms)), engineMs: summary(report.timings[lane].map(t => t.engineMs).filter(v => typeof v === 'number')),
      chars: summary(report.run.rounds.filter(r => r.lane === lane && typeof r.second === 'string').map(r => r.second.length)),
      firstIndexAfterRelease: report.run.rounds.filter(r => r.lane === lane).at(-1)?.afterRelease?.firstIndex ?? null,
    }]));
    report.verdict = judge(report.run);
    code = report.verdict.pass ? 0 : 1;
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
  } finally {
    globalThis.nodeRepl = saved;
    stopEngine();
    report.result = {0: 'PASS', 1: 'FAIL'}[code] ?? 'SETUP FAILED';
    write();
    process.stdout.write(render(report));
  }
  return code;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
