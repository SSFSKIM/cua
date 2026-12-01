// Ruling 1227, refined by 1228 (E): sitting C split into one job per run number and a final judging job. Each run job:
// the setup (the workflow's), the witness tap, its own vendor/cua pair in the lane order v/c/v by job, and its run's
// save-sheet steps, optionally filtered to the cells that need a rerun. The judge job checks the run jobs are one harness
// and one pair of engines (else it refuses), records each job's runner, combines their records (with a full run's
// beneath filtered reruns) and judges them, then runs key-route.
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {sittingPlan, SPEED_EXTRA_SAMPLES} from '../../scripts/hosted-sittings/plan.mjs';
import {createHash} from 'node:crypto';
import {baseCheck, baseLayersOf, baseRejudge, HARNESS_PATHS, jobsCheck, lastJudgedOf, readJudgeFixes, renderBaseRejudge, reportFactsOf, reportMoves, renderJobs, renderSourceRun, runJobStops, SAVE_SHEET_CELL, saveSheetVerdict, sourceRunCheck} from '../../scripts/hosted-sittings/split.mjs';
import {JOB_LIMIT_MINUTES} from '../../scripts/hosted-sittings/run.mjs';
import {parseCommand} from '../../scripts/native-matrix.mjs';

const CTX = {commit: 'c'.repeat(40), out: '/w/out', approvedRuntime: '/Users/runner/Library/Application Support/cua',
  approvedEngine: '/Users/runner/Library/Application Support/cua/engine/cua Engine.app', runId: '9-1', olderNode: null, scratch: '/t', flipped: false, pilot: false};
const plan = split => sittingPlan('c', {...CTX, split});
const flag = (argv, name) => argv[argv.indexOf(name) + 1];

test('a run job holds the witness tap, its own pair in the job\'s lane order, and its run\'s save-sheet steps; nothing judged', () => {
  const lanes = n => plan({run: n}).steps.map(s => s.id);
  assert.deepEqual(lanes(1), ['witness-tap', 'matrix-vendor-1', 'matrix-cua-1', 'save-sheet-vendor-1', 'save-sheet-cua-1']);
  assert.deepEqual(lanes(2), ['witness-tap', 'matrix-cua-2', 'matrix-vendor-2', 'save-sheet-cua-2', 'save-sheet-vendor-2']);
  assert.deepEqual(lanes(3), ['witness-tap', 'matrix-vendor-3', 'matrix-cua-3', 'save-sheet-vendor-3', 'save-sheet-cua-3']);
  const two = plan({run: 2});
  const cua = two.steps.find(s => s.id === 'matrix-cua-2'), vendor = two.steps.find(s => s.id === 'matrix-vendor-2');
  assert.deepEqual([flag(cua.argv, '--run-number'), flag(cua.argv, '--first-lane'), cua.needs], ['2', 'cua', undefined]);
  assert.deepEqual([vendor.needs, vendor.pair], [['matrix-cua-2'], '/w/out/cua/run-2/result.json'], 'the pair inside one job, chained on its put-back');
  assert.deepEqual(two.counts, [], 'a run job judges nothing');
  assert.deepEqual(two.laneOrder.runs, [{run: 2, first: 'cua'}]);
  assert.throws(() => plan({run: 4}), /run job is one of 1, 2, 3/);
});

test('a filtered run job runs only the listed cells: the matrix lanes with --only, the save-sheet steps only when listed', () => {
  const cells = ['electron/frontmost/click.point', 'savePanel/frontmost/typeText.name'];
  const matrixOnly = plan({run: 1, only: cells});
  assert.deepEqual(matrixOnly.steps.map(s => s.id), ['witness-tap', 'matrix-vendor-1', 'matrix-cua-1']);
  assert.equal(flag(matrixOnly.steps[1].argv, '--only'), cells.join(','));
  const sheetOnly = plan({run: 3, only: [SAVE_SHEET_CELL]});
  assert.deepEqual(sheetOnly.steps.map(s => s.id), ['witness-tap', 'save-sheet-vendor-3', 'save-sheet-cua-3']);
  assert.ok(plan({run: 3, only: [...cells, SAVE_SHEET_CELL]}).steps.every(s => !s.argv.includes(SAVE_SHEET_CELL)), 'the save-sheet id never reaches the matrix');
});

test('F: a run job re-times the three missed speed ops only behind --speed-extra, off by default, both lanes in its lane order', () => {
  const off = plan({run: 2}), on = plan({run: 2, speedExtra: true});
  assert.ok(off.steps.every(s => !s.id.startsWith('speed-extra')), 'flag off: nothing added');
  assert.deepEqual(on.steps.map(s => s.id), ['witness-tap', 'matrix-cua-2', 'matrix-vendor-2', 'speed-extra-cua-2', 'speed-extra-vendor-2', 'save-sheet-cua-2', 'save-sheet-vendor-2']);
  const step = on.steps.find(s => s.id === 'speed-extra-vendor-2');
  assert.deepEqual([step.argv.slice(2, 4), flag(step.argv, '--out'), flag(step.argv, '--samples'), flag(step.argv, '--run-number'), step.check, step.record, step.needs],
    [['cell', 'speed-extra'], '/w/out/speed-extra/vendor', String(SPEED_EXTRA_SAMPLES), '2', 'record', '/w/out/speed-extra/vendor/run-2/result.json', undefined]);
  assert.ok(SPEED_EXTRA_SAMPLES >= 10);
  assert.deepEqual(plan({run: 1, only: ['electron/frontmost/click.point'], speedExtra: true}).steps.map(s => s.id), ['witness-tap', 'matrix-vendor-1', 'matrix-cua-1', 'speed-extra-vendor-1', 'speed-extra-cua-1'], 'a filtered run job takes it too');
});

test('the judge job checks the jobs, combines their records (a full run beneath), judges them and runs key-route last', () => {
  const judge = plan({judge: true, jobs: ['/j/1', '/j/2', '/j/3'], runs: [1, 2, 3], base: '/b', baseRunId: '45468052791', only: ['electron/frontmost/click.point']});
  assert.deepEqual(judge.steps.map(s => s.id), ['jobs-check', 'rejudge-base', 'combine', 'summary', 'compare', 'key-route'], 'a filter without the save-sheet cell asks no save-sheet verdict');
  const [check, rejudge, combine, summary, compare] = judge.steps;
  assert.deepEqual(check.argv.slice(2), ['jobs-check', '--jobs', '/j/1,/j/2,/j/3', '--base', '/b', '--base-run-id', '45468052791', '--out', '/w/out/jobs.json']);
  assert.deepEqual([rejudge.argv.slice(2), rejudge.needs, rejudge.check], [['rejudge-base', '--base', '/b', '--out', '/w/out/base-rejudge.json'], ['jobs-check'], 'exit']);
  assert.deepEqual(combine.argv.slice(2), ['combine', '/b/sitting', '/j/1', '/j/2', '/j/3', '--out', '/w/out/combined']);
  assert.deepEqual([combine.check, combine.needs, summary.needs, compare.needs], ['verdict', ['jobs-check', 'rejudge-base'], ['jobs-check', 'rejudge-base'], ['jobs-check', 'rejudge-base']],
    'a combine problem is the judges\' missing proof, never a skip; a base read differently stops them');
  const full = plan({judge: true, jobs: ['/j/1', '/j/2', '/j/3'], runs: [1, 2, 3], base: null});
  assert.deepEqual(full.steps.map(s => s.id), ['jobs-check', 'combine', 'summary', 'compare', 'save-sheet', 'key-route']);
  // The matrix CLI takes the judge's own summary and compare steps as the plan writes them: each over the one combined dir.
  for (const id of ['summary', 'compare']) {
    const argv = full.steps.find(s => s.id === id).argv;
    assert.deepEqual(argv.slice(0, 2), ['node', 'scripts/native-matrix.mjs']);
    const parsed = parseCommand(argv.slice(2));
    assert.deepEqual([parsed.command, parsed.dirs], [id, [full.steps.find(s => s.id === 'combine').argv.at(-1)]], id);
  }
  const sheet = full.steps.find(s => s.id === 'save-sheet');
  assert.deepEqual([sheet.argv.slice(2), sheet.check, sheet.needs], [['save-sheet-verdicts', '--jobs-file', '/w/out/jobs.json', '--runs', '1,2,3'], 'verdict', ['jobs-check']], 'every run asked, both lanes');
  assert.deepEqual(full.split, {judge: true, jobs: ['/j/1', '/j/2', '/j/3'], runs: [1, 2, 3], base: null}, 'the plan carries its split, so the run command knows a run job from the judge');
  assert.deepEqual([summary.argv.slice(3, 4), compare.argv.slice(3, 4)], [['/w/out/combined'], ['/w/out/combined']], 'the judges read the lanes and any speed-extra records combine wrote');
  assert.deepEqual(judge.counts, ['/w/out/combined/vendor', '/w/out/combined/cua', '/j/1/save-sheet', '/j/2/save-sheet', '/j/3/save-sheet']);
  assert.deepEqual(plan({judge: true, jobs: ['/j/1'], runs: [1], base: null}).steps[0].argv.slice(2), ['jobs-check', '--jobs', '/j/1', '--out', '/w/out/jobs.json']);
});

// Ruling 1239: the base of a later filtered run is rebuilt from the raw committed records with the current combine, in
// layers: the full run's records, then each judged rerun's run-job records, then the new run jobs; never an already
// combined result.
test('a layered base: combine takes the full run\'s records, each rerun layer\'s run jobs, then the new jobs; jobs-check and rejudge-base take every layer', () => {
  const layers = ['/b/sitting', '/s/jobs/m5-sitting-c-run-1-1/sitting', '/s/jobs/m5-sitting-c-run-2-1/sitting'];
  const judge = plan({judge: true, jobs: ['/j/1', '/j/2'], runs: [1, 2], base: '/b,/s', baseRunId: '45468052791,46069842660', baseRecords: layers, only: ['electron/frontmost/click.point']});
  const [check, rejudge, combine] = judge.steps;
  assert.deepEqual(check.argv.slice(2), ['jobs-check', '--jobs', '/j/1,/j/2', '--base', '/b,/s', '--base-run-id', '45468052791,46069842660', '--out', '/w/out/jobs.json']);
  assert.deepEqual(rejudge.argv.slice(2), ['rejudge-base', '--base', '/b,/s', '--out', '/w/out/base-rejudge.json']);
  assert.deepEqual(combine.argv.slice(2), ['combine', ...layers, '/j/1', '/j/2', '--out', '/w/out/combined']);
});

test('baseLayersOf: the first directory\'s records under sitting/, each later one\'s run jobs\' records, in name order; a later one with no run jobs refuses', () => {
  const listed = {'/s/jobs': ['m5-sitting-c-run-2-1', 'm5-sitting-c-run-1-1'], '/t/jobs': []};
  const list = dir => listed[dir] ?? null;
  assert.deepEqual(baseLayersOf(['/b'], {list}), [{dir: '/b', records: ['/b/sitting']}]);
  assert.deepEqual(baseLayersOf(['/b', '/s'], {list}), [{dir: '/b', records: ['/b/sitting']}, {dir: '/s', records: ['/s/jobs/m5-sitting-c-run-1-1/sitting', '/s/jobs/m5-sitting-c-run-2-1/sitting']}]);
  for (const later of ['/t', '/u']) assert.throws(() => baseLayersOf(['/b', later], {list}), /holds no run jobs/);
});

// Ruling 1239: one fix-declaration (expected/judge-fixes.json): the commit that changed how the judge reads the same
// records, its ruling, and the exact ids it may move. Its one rule: the differences it explains are those it lists.
test('a judge\'s fix explains exactly the cells it lists, citing its ruling; anything outside the list refuses', () => {
  const CONTROL = 'method textedit/frontmost/click.control';
  const fix = {commit: 'ad285cedf', ruling: '1239', ids: [CONTROL]};
  const moved = baseCells({[CONTROL]: {verdict: 'better'}});
  const r = baseRejudge(baseCells({}), moved, {fixes: [fix]});
  assert.deepEqual(r.refused, []);
  assert.deepEqual(r.differences.map(d => [d.cell, d.was, d.now, d.by.kind, d.by.declaration, d.by.ruling]), [[CONTROL, 'equal', 'better', 'fix', 'ad285cedf', '1239']]);
  assert.match(renderBaseRejudge({...r, at: 'c0b2ce8f1'}).join('\n'), /^- method textedit\/frontmost\/click\.control: equal, now better \(expected: the judge's fix ad285cedf, ruling 1239\)$/m);
  // Outside the list, or the list empty: refused. A fix that cites no ruling or names no commit explains nothing.
  assert.equal(baseRejudge(baseCells({}), baseCells({[CONTROL]: {verdict: 'better'}, [DRAG]: {verdict: 'equal'}}), {fixes: [fix]}).refused.length, 1);
  assert.equal(baseRejudge(baseCells({}), moved, {fixes: [{...fix, ids: []}]}).refused.length, 1);
  assert.equal(baseRejudge(baseCells({}), moved, {fixes: [{...fix, ruling: undefined}]}).refused.length, 1);
  assert.equal(baseRejudge(baseCells({}), moved, {fixes: [{...fix, commit: ''}]}).refused.length, 1);
});

test('the committed fix-declarations: ad285cedf under ruling 1239 with the two openPanel cells design approved (ruling 1248), c48c7322a\'s new paste-route row under ruling 1341', () => {
  assert.deepEqual(readJudgeFixes().map(f => [f.commit, f.ruling, f.ids]), [
    ['ad285cedf', '1239', ['method openPanel/background/getAXState.panel@finder', 'method openPanel/background/click.cancel@finder']],
    ['c48c7322a', '1341', ['intervention chrome/intervention.firesPaste']],
  ]);
});

// Ruling 1248 C: the report-level moves between the base's rebuild and its own judgment, printed as information and
// never judged: the cells that do not qualify, the owner's lines, the composing-retries section, not interfering.
const judged = ({unqualified = 0, cells = 3, owner = [], retries = {lines: ['r']}, cua = [2, 2], vendor = [2, 2]} = {}) => ({
  cells: Array.from({length: cells}, (_, i) => ({qualifies: i >= unqualified})), owner, composingRetries: retries,
  interference: {cua: {ok: cua[0], rows: cua[1]}, vendor: {ok: vendor[0], rows: vendor[1]}}});
const renderRetries = c => c.lines;
test('ruling 1248 C: the report-level facts of a judgment, and the moves between two, each with its before and after', () => {
  assert.deepEqual(reportFactsOf(judged({unqualified: 1, owner: ['o1'], cua: [3, 4]}), {renderComposingRetries: renderRetries}),
    {unqualified: '1 of 3', owner: ['o1'], composingRetries: ['r'], notInterfering: 'cua 3/4, vendor 2/2'});
  const was = reportFactsOf(judged({unqualified: 2, cells: 4, owner: ['o1', 'o2', 'o3'], retries: {lines: ['old']}, cua: [3, 4]}), {renderComposingRetries: renderRetries});
  const now = reportFactsOf(judged({unqualified: 1, owner: ['o1', 'o4'], retries: {lines: ['new']}, cua: [4, 4]}), {renderComposingRetries: renderRetries});
  assert.deepEqual(reportMoves(was, now), [
    {field: 'cells that do not qualify', was: '2 of 4', now: '1 of 3'},
    {field: 'owner lines', left: ['o2', 'o3'], arrived: ['o4']},
    {field: 'the composing-retries section', was: ['old'], now: ['new']},
    {field: 'not interfering', was: 'cua 3/4, vendor 2/2', now: 'cua 4/4, vendor 2/2'},
  ]);
  assert.deepEqual(reportMoves(was, was), []);
  const lines = renderBaseRejudge({at: 'c0', differences: [], refused: [], reportMoves: reportMoves(was, now)}).join('\n');
  assert.match(lines, /^### Report-level changes \(informational, never judged; ruling 1248\)$/m);
  assert.match(lines, /^- cells that do not qualify: 2 of 4, now 1 of 3$/m);
  assert.match(lines, /^- owner line left: o2$/m);
  assert.match(lines, /^- owner line arrived: o4$/m);
  assert.match(lines, /^- not interfering: cua 3\/4, vendor 2\/2, now cua 4\/4, vendor 2\/2$/m);
  assert.match(lines, /^- the composing-retries section: was$/m);
  assert.doesNotMatch(renderBaseRejudge({at: 'c0', differences: [], refused: [], reportMoves: []}).join('\n'), /Report-level/);
  // Never judged: moves alone refuse nothing.
  assert.deepEqual(baseRejudge(baseCells({}), baseCells({})).refused, []);
});

// A job's record as the judge reads it: its results (each with the runner, commit and lanes) and its hardware.
const job = (dir, {run = 1, commit = 'h1', vendor = '26.924.1001281', cua = '0.3.0', build = 'b1', id = '50', attempt = '1', planId = 'full', hardware = {model: 'VirtualMac2,1', cpus: 3},
  cells = ['matrix'], sheetCommit = commit, report = {steps: []}} = {}) => ({dir, hardware, report,
  results: cells.flatMap(cell => ['vendor', 'cua'].map(engine => ({result: {cell, complete: true, lanes: [{engine, version: engine === 'vendor' ? vendor : cua, ...(engine === 'cua' ? {build} : {})}],
    meta: {run, commit: cell === 'matrix' ? commit : sheetCommit, ...(cell === 'matrix' ? {planId, plan: {scenes: run === 1 ? ['textedit', 'electron'] : ['textedit']}} : {}),
      runner: {image: {name: 'macos27', version: '20261104'}, run: {id, attempt}, vm: {id: `vm-${dir}`}, engine: {engineVersion: cua}}}}})))});
// A recorded plan's scenes, as ../native-matrix/run.mjs scenesOf reads them (here the fixture names them).
const scenesOf = plan => plan.scenes;

test('the judge refuses jobs of another harness commit or engine version, and records each job\'s runner and hardware', () => {
  const ok = jobsCheck([job('/j/1', {run: 1}), job('/j/2', {run: 2, attempt: '2'}), job('/j/3', {run: 3})]);
  assert.deepEqual(ok.refused, []);
  assert.deepEqual(ok.jobs.map(j => [j.dir, j.runs, j.runId, j.attempt, j.image, j.vm, j.hardware.model]),
    [['/j/1', [1], '50', '1', 'macos27 20261104', 'vm-/j/1', 'VirtualMac2,1'], ['/j/2', [2], '50', '2', 'macos27 20261104', 'vm-/j/2', 'VirtualMac2,1'], ['/j/3', [3], '50', '1', 'macos27 20261104', 'vm-/j/3', 'VirtualMac2,1']]);
  assert.match(jobsCheck([job('/j/1'), job('/j/2', {run: 2, commit: 'h2'})]).refused[0], /^the jobs ran more than one harness commit: h1 \(\/j\/1\), h2 \(\/j\/2\)$/);
  assert.match(jobsCheck([job('/j/1'), job('/j/2', {run: 2, cua: '0.3.1'})]).refused[0], /^the jobs ran more than one cua engine version: 0\.3\.0 build b1 \(\/j\/1\), 0\.3\.1 build b1 \(\/j\/2\)$/);
  assert.match(jobsCheck([job('/j/1'), job('/j/2', {run: 2, build: 'b2'})]).refused[0], /more than one cua engine version: 0\.3\.0 build b1 .*0\.3\.0 build b2/, 'the build counts, not only the version');
  // Every record a job wrote names its commit: a save-sheet record of another commit refuses too (split review).
  assert.match(jobsCheck([job('/j/1', {cells: ['matrix', 'intervention-save-sheet'], sheetCommit: 'h9'})]).refused[0], /^the jobs ran more than one harness commit: h1 \(\/j\/1\), h9 \(\/j\/1\)$/);
  assert.match(jobsCheck([job('/j/1'), job('/j/2', {run: 2, vendor: '27.0'})]).refused[0], /more than one vendor version/);
  assert.match(jobsCheck([job('/j/1'), job('/j/2', {run: 1})]).refused[0], /^run 1 was run by more than one job/);
  // Beneath filtered reruns a full run of another commit is allowed, both recorded; a full job over it is not, nor
  // engines other than the base's exactly (ruling 1230).
  const over = jobsCheck([job('/j/1', {planId: 'filtered', commit: 'h3'})], {base: job('/b', {commit: 'h0', id: '45468052791'})});
  assert.deepEqual([over.refused, over.commits], [[], {jobs: ['h3'], base: ['h0']}]);
  assert.match(jobsCheck([job('/j/1', {planId: 'filtered', build: 'b2'})], {base: job('/b', {commit: 'h0'})}).refused[0], /^\/j\/1 ran the cua engine version and build 0\.3\.0 build b2, the base \/b 0\.3\.0 build b1: a rerun combines only over the same engines \(ruling 1230\)$/);
  assert.match(jobsCheck([job('/j/1', {planId: 'filtered', vendor: '27.0'})], {base: job('/b', {commit: 'h0'})}).refused[0], /^\/j\/1 ran the vendor version 27\.0, the base/);
  // A save-sheet-only rerun job (no matrix record) still names its run and runner.
  assert.deepEqual(jobsCheck([job('/j/1', {cells: ['intervention-save-sheet'], run: 3})]).jobs.map(j => [j.runs, j.runId]), [[[3], '50']]);
  assert.match(jobsCheck([job('/j/1')], {base: job('/b', {commit: 'h0'})}).refused[0], /^\/j\/1 is a full run job over a full run beneath it/);
  assert.deepEqual(jobsCheck([job('/j/1', {hardware: null})]).jobs[0].hardware, null);
});

test('the sitting report lists every job with its runner, hardware, scenes and save-sheet verdicts, the commits and the judge\'s refusal', () => {
  const report = {steps: [{id: 'save-sheet-vendor-2', status: 'PASS'}, {id: 'save-sheet-cua-2', status: 'FAIL', reason: 'cua acted'}, {id: 'matrix-cua-2', status: 'PASS'}]};
  const lines = renderJobs(jobsCheck([job('/j/1'), job('/j/2', {run: 2, commit: 'h2', hardware: null, report})], {scenesOf})).join('\n');
  assert.match(lines, /^\| \/j\/1 \| 1 \| 50 \| 1 \| macos27 20261104 \| vm-\/j\/1 \| model VirtualMac2,1, cpus 3 \| textedit, electron \| - \|$/m);
  assert.match(lines, /^\| \/j\/2 \| 2 \| 50 \| 1 \| macos27 20261104 \| vm-\/j\/2 \| unread \| textedit \| save-sheet-vendor-2 PASS, save-sheet-cua-2 FAIL \|$/m);
  assert.match(lines, /^- \/j\/2 save-sheet-cua-2: FAIL \(cua acted\)$/m);
  assert.match(lines, /^Harness commits: the jobs h1, h2\.$/m);
  assert.match(lines, /^Refused to judge: the jobs ran more than one harness commit/m);
  assert.deepEqual(renderJobs(null), []);
});

test('the workflow\'s split form: a run job per run number, each attempt its own artifact, and a judge after them all', () => {
  const workflow = fs.readFileSync(new URL('../../.github/workflows/m5-sittings.yml', import.meta.url), 'utf8');
  const job = id => { const at = workflow.indexOf(`\n  ${id}:\n`); assert.ok(at > 0, id); const rest = workflow.slice(at + 1); const end = rest.slice(1).search(/\n  [a-z_]+:\n/); return end < 0 ? rest : rest.slice(0, end + 1); };
  assert.match(job('sitting'), /inputs\.form != 'split'/, 'the one-job sitting stands down for the split form');
  const run = job('split_run'), judge = job('split_judge');
  assert.match(run, /inputs\.form == 'split' && inputs\.sitting == 'c'/);
  assert.match(run, /run: \$\{\{ fromJSON\(format\('\[\{0\}\]', inputs\.split_runs\)\) \}\}/);
  assert.match(run, /name: m5-sitting-c-run-\$\{\{ matrix\.run \}\}-\$\{\{ github\.run_attempt \}\}/);
  assert.match(run, /hardware\.json/);
  assert.match(run, /run c --out "\$RUNNER_TEMP\/m5-out\/sitting" "\$\{flags\[@\]\}"/);
  assert.match(run, /flags=\(--split-run "\$RUN"\)\n\s+\[ -n "\$FILTER" \] && flags\+=\(--only "\$FILTER"\)\n\s+\[ "\$SPEED_EXTRA" = true \] && flags\+=\(--speed-extra\)/);
  assert.match(workflow, /speed_extra:\n.*\n\s+type: boolean\n\s+default: false/, 'F\'s flag is off unless a dispatch sets it');
  for (const j of [run, judge]) assert.equal(Number(/timeout-minutes: (\d+)/.exec(j)?.[1]), JOB_LIMIT_MINUTES);
  assert.match(judge, /needs: \[engine, split_run\]/);
  assert.doesNotMatch(judge, /needs\.split_run\.result/, 'I3: a run job fails only on a stop; the judge runs on whatever artifacts there are, one missing failing it closed');
  assert.match(judge, /\[ -n "\$dir" \] \|\| \{ echo "no artifact of run job \$run"; exit 1; \}/);
  // The run numbers once, spaces stripped ("1, 2, 3" is 1,2,3), for the attempts loop and the judge's --runs alike.
  assert.match(judge, /runs=\$\{SPLIT_RUNS\/\/\[\[:space:\]\]\/\}\n.*\n\s+echo "M5_RUNS=\$runs" >> "\$GITHUB_ENV"/);
  assert.match(judge, /for run in \$\{M5_RUNS\/\/,\/ \}; do/);
  assert.doesNotMatch(judge.slice(judge.indexOf('M5_RUNS=')), /\$SPLIT_RUNS|\$\{SPLIT_RUNS/, 'no step after it reads the raw input');
  assert.match(judge, /pattern: m5-sitting-c-run-\*/);
  // H1: the base is the committed directory, never an artifact; only a judge-only dispatch's run jobs come from another run.
  assert.equal((judge.match(/run-id:/g) ?? []).length, 1);
  assert.match(judge, /- if: inputs\.jobs_run_id != ''\n\s+uses: actions\/download-artifact@[0-9a-f]{40} # v8\.0\.1\n\s+with:\n\s+pattern: m5-sitting-c-run-\*\n\s+path: \$\{\{ runner\.temp \}\}\/m5-jobs\n\s+run-id: \$\{\{ inputs\.jobs_run_id \}\}\n\s+github-token: \$\{\{ github\.token \}\}/);
  assert.match(judge, /- if: inputs\.jobs_run_id == ''\n\s+uses: actions\/download-artifact@[0-9a-f]{40} # v8\.0\.1\n\s+with:\n\s+pattern: m5-sitting-c-run-\*\n\s+path: \$\{\{ runner\.temp \}\}\/m5-jobs\n/);
  // Ruling 1239: base_run_id names the layers in order, the full run first; each is the one committed directory naming it.
  assert.match(judge, /for id in \$\{ids\/\/,\/ \}; do\n\s+readmes=\(\)\n\s+while IFS= read -r f; do readmes\+=\("\$f"\); done < <\(grep -l "actions\/runs\/\$id\)" docs\/evidence\/\*\/README\.md \|\| true\)/);
  assert.match(judge, /\[ "\$\{#readmes\[@\]\}" -eq 1 \] \|\| \{ echo .*exactly one must"; exit 1; \}/, 'two committed bases naming a run refuse');
  assert.match(judge, /echo "M5_BASE=\$\(IFS=,; echo "\$\{bases\[\*\]\}"\)" >> "\$GITHUB_ENV"\n\s+echo "M5_BASE_RUN_ID=\$ids" >> "\$GITHUB_ENV"/);
  assert.match(judge, /flags=\(--split-judge --jobs "\$M5_JOBS" --runs "\$M5_RUNS"\)\n\s+\[ -n "\$\{M5_BASE:-\}" \] && flags\+=\(--base "\$M5_BASE" --base-run-id "\$M5_BASE_RUN_ID"\)\n\s+\[ -n "\$FILTER" \] && flags\+=\(--only "\$FILTER"\)/);
  assert.match(judge, /tee "\$RUNNER_TEMP\/m5-out\/sitting\/attempts\.md"/, 'every attempt listed in sitting.md too');
  assert.match(job('split_refused'), /inputs\.form == 'split' && inputs\.sitting != 'c'[\s\S]*exit 2/);
  assert.match(judge, /name: m5-sitting-c-judge-\$\{\{ github\.run_attempt \}\}/);
});

// Ruling 1234: a judge-only dispatch (jobs_run_id, its attempt and drawing commit pinned) skips the run jobs and judges
// the source run's, checked by source-run before anything is judged.
test('the workflow\'s judge-only dispatch: no run job, the source run\'s artifacts, and source-run before the judging', () => {
  const workflow = WORKFLOW(), jobs = new Map(jobsOf(workflow).map(j => [j.id, j.text]));
  for (const input of ['jobs_run_id', 'jobs_run_attempt', 'jobs_commit']) assert.match(workflow, new RegExp(`\\n      ${input}:\\n.*\\n\\s+type: string\\n\\s+default: ''`), input);
  assert.match(jobs.get('split_run'), /if: \$\{\{ !cancelled\(\) && .*inputs\.jobs_run_id == '' && needs\.engine\.result == 'success' \}\}/);
  const judge = jobs.get('split_judge');
  // A skipped split_run leaves the judge running: its condition is a status function's, never needs.split_run's result.
  assert.match(judge, /needs: \[engine, split_run\]\n\s+if: \$\{\{ !cancelled\(\) && /);
  assert.doesNotMatch(judge, /needs\.split_run/);
  assert.match(judge, /permissions:\n\s+contents: read\n\s+actions: read\n/);
  assert.match(judge, /\[\[ "\$JOBS_RUN_ID" =~ \^\[0-9\]\+\$ && "\$JOBS_RUN_ATTEMPT" =~ \^\[0-9\]\+\$ && "\$JOBS_COMMIT" =~ \^\[0-9a-f\]\{40\}\$ \]\]/);
  const step = judge.slice(judge.indexOf('- name: The source run (a judge-only dispatch)'));
  assert.match(step, /^- name: The source run \(a judge-only dispatch\)\n\s+if: inputs\.jobs_run_id != ''\n\s+shell: bash\n\s+env:\n\s+GH_TOKEN: \$\{\{ github\.token \}\}/);
  for (const call of ['gh api "$api" > "$src/run.json"', 'gh api --paginate --slurp "$api/jobs?filter=all&per_page=100" > "$src/jobs.json"', 'gh api --paginate --slurp "$api/artifacts?per_page=100" > "$src/artifacts.json"']) assert.ok(step.includes(call), call);
  assert.match(step, /node scripts\/hosted-sittings\.mjs source-run --jobs "\$M5_JOBS" --source "\$src" --run-id "\$JOBS_RUN_ID" --attempt "\$JOBS_RUN_ATTEMPT" --commit "\$JOBS_COMMIT" \\\n\s+--repo "\$GITHUB_REPOSITORY" --runs "\$M5_RUNS" --only "\$FILTER" \$\{flags\[@\]\+"\$\{flags\[@\]\}"\} --out "\$RUNNER_TEMP\/m5-out\/sitting\/source-run\.json"/);
  // Before anything is judged: after the run jobs are listed, before the judge's own setup and steps.
  const at = name => judge.indexOf(`- name: ${name}`);
  assert.ok(at('The run jobs (every attempt listed, each run\'s latest judged)') < at('The source run (a judge-only dispatch)') && at('The source run (a judge-only dispatch)') < at('The judge'));
});

// Ruling 1378: ruling 1377's sheet diagnostic runs only on its own dispatch input, off by default: the run job exports
// its flag on that input alone, refuses it beside anything but the save-sheet cell on one run, and no judge follows it.
test('the workflow\'s sheet diagnostic is off by default, the save-sheet cell alone on one run, and never judged', () => {
  const workflow = fs.readFileSync(new URL('../../.github/workflows/m5-sittings.yml', import.meta.url), 'utf8');
  assert.match(workflow, /sheet_diagnostic:\n.*\n\s+type: boolean\n\s+default: false/);
  const jobs = Object.fromEntries(jobsOf(workflow).map(j => [j.id, j.text]));
  assert.deepEqual(Object.keys(jobs).filter(id => /CUA_SHEET_DIAGNOSTIC|SHEET_DIAGNOSTIC: /.test(jobs[id])), ['split_run']);
  assert.match(jobs.split_run, /SHEET_DIAGNOSTIC: \$\{\{ inputs\.sheet_diagnostic \}\}/);
  assert.match(jobs.split_run, /\[ "\$SHEET_DIAGNOSTIC" = true \] && export CUA_SHEET_DIAGNOSTIC=1/);
  assert.equal((workflow.match(/CUA_SHEET_DIAGNOSTIC/g) ?? []).length, 1, 'exported in one place');
  assert.match(jobs.split_run, /\[ "\$FILTER" = textedit\/intervention\.saveSheet \][\s\S]*exit 2; \}/);
  assert.match(jobs.split_judge, /inputs\.sheet_diagnostic != true/);
});

// A macOS runner's `shell: bash` is /bin/bash 3.2: a bash-4 builtin or expansion dies there, mid-job.
const WORKFLOW = () => fs.readFileSync(new URL('../../.github/workflows/m5-sittings.yml', import.meta.url), 'utf8');
const jobsOf = workflow => {
  const body = workflow.slice(workflow.indexOf('\njobs:\n') + 7);
  return body.split(/\n(?=  [a-z_]+:\n)/).map(text => ({id: /^ {2}([a-z_]+):/.exec(text)?.[1], text})).filter(j => j.id);
};
test('the workflow\'s macOS jobs use nothing bash 3.2 lacks: no mapfile, readarray, declare -A or case-changing expansions', () => {
  const macos = jobsOf(WORKFLOW()).filter(j => !/runs-on: ubuntu-/.test(j.text));
  assert.ok(macos.length >= 4, macos.map(j => j.id).join(', '));
  for (const {id, text} of macos) for (const [what, pattern] of [['mapfile', /\bmapfile\b/], ['readarray', /\breadarray\b/], ['declare -A', /\bdeclare\s+-[a-zA-Z]*A/], ['${var,,} or ${var^^}', /\$\{[A-Za-z_][A-Za-z0-9_]*(\[[^\]]*\])?(,,?|\^\^?)\}/]]) {
    assert.doesNotMatch(text, pattern, `${id}: ${what} is bash 4`);
  }
});

// The judge's base lookup, run as its step runs it (`set -euo pipefail`, /bin/bash: 3.2 on macOS): exactly one committed
// README naming the run sets M5_BASE; none, or two, refuses, naming them.
test('the judge\'s base lookup under the runner\'s bash: one README names the base, none or two refuse', () => {
  const step = /\n {10}if \[ -n "\$BASE_RUN_ID" \]; then\n[\s\S]*?\n {10}fi\n/.exec(WORKFLOW())?.[0];
  assert.ok(step, 'the base lookup');
  const lookup = (readmes, baseRunId = '45468052791') => {
    const root = fs.mkdtempSync(join(tmpdir(), 'base-lookup-'));
    try {
      readmes.forEach((runId, i) => {
        const dir = join(root, 'docs', 'evidence', `base-${i}`);
        fs.mkdirSync(dir, {recursive: true});
        fs.writeFileSync(join(dir, 'README.md'), `The full run: [run](https://github.com/o/r/actions/runs/${runId})\n`);
        fs.writeFileSync(join(dir, 'digests.sha256'), '');
      });
      const env = join(root, 'env');
      const r = spawnSync('/bin/bash', ['-c', `set -euo pipefail\n${step}`], {cwd: root, encoding: 'utf8', env: {PATH: process.env.PATH, BASE_RUN_ID: baseRunId, GITHUB_ENV: env}});
      return {status: r.status, out: r.stdout + r.stderr, env: fs.existsSync(env) ? fs.readFileSync(env, 'utf8') : ''};
    } finally { fs.rmSync(root, {recursive: true, force: true}); }
  };
  const one = lookup(['45468052791', '1']);
  assert.deepEqual([one.status, one.env], [0, 'M5_BASE=docs/evidence/base-0\nM5_BASE_RUN_ID=45468052791\n'], one.out);
  // Ruling 1239: the layers in the order given, each the one README naming its run; spaces stripped.
  const layered = lookup(['46069842660', '45468052791'], '45468052791, 46069842660');
  assert.deepEqual([layered.status, layered.env], [0, 'M5_BASE=docs/evidence/base-1,docs/evidence/base-0\nM5_BASE_RUN_ID=45468052791,46069842660\n'], layered.out);
  assert.match(lookup(['45468052791'], '45468052791,46069842660').out, /^0 committed bases name run 46069842660 \(none\): exactly one must$/m);
  assert.equal(lookup(['45468052791'], '45468052791;1').status, 2);
  const none = lookup(['1']);
  assert.equal(none.status, 1, none.out);
  assert.match(none.out, /^0 committed bases name run 45468052791 \(none\): exactly one must$/m);
  const two = lookup(['45468052791', '45468052791']);
  assert.equal(two.status, 1, two.out);
  assert.match(two.out, /^2 committed bases name run 45468052791 \(docs\/evidence\/base-0\/README\.md docs\/evidence\/base-1\/README\.md\): exactly one must$/m);
});

// Ruling 1234: a judge-only dispatch judges the run jobs of an earlier run (jobs_run_id) without re-running them, and
// only when that run is this workflow's in this repo, completed at its pinned attempt and drawing commit, every artifact
// judged is that run's at that commit and the latest attempt of its run job, that job concluded success, its records
// name that run, attempt and commit, the dispatch's runs, filter and speed_extra are what the records ran, and nothing
// under native/, src/ or package.json differs between the drawing commit and the judging one.
const SHA = '313fbf534c6dcfe8495318fb8441b67a35d87ccd', JUDGING = 'a'.repeat(40), RUN_ID = '46052931439';
const PICKED_FILTER = ['savePanel/frontmost/typeText.name', 'electron/frontmost/click.point'];
const resolveFilter = ids => new Set(ids.map(id => `method ${id}`));
function source({runs = [1, 2, 3], attempts = {}, over = {}} = {}) {
  const at = n => attempts[n] ?? 1;
  const record = (n, cell, meta = {}) => ({result: {cell, lanes: [{engine: 'vendor'}], rows: [], meta: {run: n, commit: SHA, runner: {run: {id: RUN_ID, attempt: String(at(n))}}, ...meta}}});
  const picked = runs.map(n => ({name: `m5-sitting-c-run-${n}-${at(n)}`, results: [record(n, 'matrix', {planId: 'filtered', filter: PICKED_FILTER.map(id => `method ${id}`)}), record(n, 'intervention-save-sheet'), record(n, 'speed-extra', {planId: 'speed-extra'})]}));
  return {
    run: {id: Number(RUN_ID), repository: {full_name: 'SSFSKIM/cua'}, path: '.github/workflows/m5-sittings.yml', status: 'completed', conclusion: 'failure', run_attempt: 1, head_sha: SHA, event: 'workflow_dispatch'},
    jobs: runs.map(n => ({name: `split_run (${n})`, run_attempt: at(n), conclusion: 'success'})),
    artifacts: runs.map(n => ({name: `m5-sitting-c-run-${n}-${at(n)}`, expired: false, workflow_run: {id: Number(RUN_ID), head_sha: SHA}})),
    picked, pin: {runId: RUN_ID, attempt: '1', commit: SHA, repo: 'SSFSKIM/cua'},
    inputs: {runs: [1, 2, 3], only: [SAVE_SHEET_CELL, ...PICKED_FILTER], speedExtra: true}, resolveFilter, diff: {clean: true}, judging: JUDGING, ...over,
  };
}
test('a judge-only dispatch: the source run, its artifacts, jobs and records checked against the pin and the dispatch\'s inputs', () => {
  const ok = sourceRunCheck(source());
  assert.deepEqual(ok.refused, []);
  assert.deepEqual([ok.runId, ok.attempt, ok.drawing, ok.judging], [RUN_ID, 1, SHA, JUDGING]);
  const text = renderSourceRun(ok).join('\n');
  assert.match(text, /^## The source run \(a judge-only dispatch, ruling 1234\)$/m);
  assert.match(text, new RegExp(`^- source run: ${RUN_ID}, attempt 1 \\(\\.github/workflows/m5-sittings\\.yml, completed\\)$`, 'm'));
  assert.match(text, new RegExp(`^- drawing commit \\(the run jobs'\\): ${SHA}$`, 'm'));
  assert.match(text, new RegExp(`^- judging commit \\(this judge's\\): ${JUDGING}$`, 'm'));
  assert.match(text, /^- run 2: m5-sitting-c-run-2-1, attempt 1$/m);
  const refused = (over, why) => { const r = sourceRunCheck({...source(), ...over}); assert.ok(r.refused.some(x => why.test(x)), `${why}\n${r.refused.join('\n')}`); };
  const base = source();
  refused({run: {...base.run, path: '.github/workflows/other.yml'}}, /is of \.github\/workflows\/other\.yml, not \.github\/workflows\/m5-sittings\.yml/);
  refused({run: {...base.run, repository: {full_name: 'someone/cua'}}}, /is of someone\/cua, not SSFSKIM\/cua/);
  refused({run: {...base.run, status: 'in_progress'}}, /is in_progress, not completed/);
  refused({run: {...base.run, run_attempt: 2}}, /is at attempt 2, not the pinned 1/);
  refused({run: {...base.run, head_sha: 'b'.repeat(40)}}, /ran b{40}, not the pinned drawing commit/);
  // The harness the jobs ran: the engine and server sources and the package's own manifest and lock.
  assert.deepEqual(HARNESS_PATHS, ['native', 'src', 'package.json', 'package-lock.json']);
  refused({diff: {clean: false}}, /the drawing commit and the judging commit differ under native, src, package\.json or package-lock\.json/);
  refused({artifacts: base.artifacts.slice(1)}, /m5-sitting-c-run-1-1 is not among run 46052931439's artifacts/);
  refused({artifacts: base.artifacts.map((a, i) => (i ? a : {...a, workflow_run: {id: 1, head_sha: SHA}}))}, /m5-sitting-c-run-1-1 is run 1's artifact, not run 46052931439's/);
  refused({artifacts: base.artifacts.map((a, i) => (i ? a : {...a, workflow_run: {id: Number(RUN_ID), head_sha: 'c'.repeat(40)}}))}, /m5-sitting-c-run-1-1 was made at c{40}, not the pinned drawing commit/);
  refused({artifacts: [...base.artifacts, {name: 'm5-sitting-c-run-1-2', expired: false, workflow_run: {id: Number(RUN_ID), head_sha: SHA}}]}, /run job 1's latest attempt among run 46052931439's artifacts is 2; the judge picked 1/);
  refused({jobs: base.jobs.map((j, i) => (i ? j : {...j, conclusion: 'failure'}))}, /run job 1 \(attempt 1\) concluded failure, not success/);
  refused({picked: base.picked.map((p, i) => (i ? p : {...p, results: p.results.map(r => ({result: {...r.result, meta: {...r.result.meta, runner: {run: {id: RUN_ID, attempt: '2'}}}}}))}))}, /m5-sitting-c-run-1-1: 3 record\(s\) name another run or attempt than 46052931439 attempt 1/);
  refused({picked: base.picked.map((p, i) => (i ? p : {...p, results: p.results.map(r => ({result: {...r.result, meta: {...r.result.meta, commit: 'd'.repeat(40)}}}))}))}, /m5-sitting-c-run-1-1's records ran d{40}, not the pinned drawing commit/);
  // The dispatch's inputs against what the records ran.
  refused({inputs: {...base.inputs, runs: [1, 2]}}, /the judge was handed runs 1, 2, 3; this dispatch's runs are 1, 2/);
  refused({inputs: {...base.inputs, speedExtra: false}}, /m5-sitting-c-run-1-1 has speed-extra records; this dispatch's speed_extra is false/);
  refused({inputs: {...base.inputs, only: PICKED_FILTER}}, /m5-sitting-c-run-1-1 has save-sheet records; this dispatch's filter does not run the save-sheet cell/);
  refused({inputs: {...base.inputs, only: [SAVE_SHEET_CELL, PICKED_FILTER[0]]}}, /m5-sitting-c-run-1-1 ran the filter of 2 cell\(s\); this dispatch's filter resolves to 1/);
  refused({inputs: {...base.inputs, only: []}}, /m5-sitting-c-run-1-1 is a filtered rerun; this dispatch's filter is empty/);
  refused({resolveFilter: () => { throw new Error('--only names nope'); }}, /this dispatch's filter does not resolve: --only names nope/);
  const twice = sourceRunCheck(source({attempts: {2: 2}, over: {run: {...source().run, run_attempt: 2}, pin: {...source().pin, attempt: '2'}}}));
  assert.deepEqual(twice.refused, [], 'a run job re-run in a later attempt is judged at that attempt');
  assert.match(renderSourceRun({...twice, refused: ['x']}).join('\n'), /^Refused to judge: x\.$/m);
});

test('the CLI: a split option outside a split sitting C refuses, and jobs-check reads each job\'s hardware beside it', () => {
  const cli = (...args) => spawnSync(process.execPath, ['scripts/hosted-sittings.mjs', ...args], {encoding: 'utf8'});
  const refused = (args, why) => { const r = cli('plan', ...args); assert.equal(r.status, 2, `${args.join(' ')}: ${r.stderr}`); assert.match(r.stderr, why); };
  refused(['c', '--out', '/w/out', '--split-judge'], /--split-judge --jobs/);
  refused(['b', '--out', '/w/out', '--split-run', '1'], /only sitting C is split/);
  refused(['c', '--out', '/w/out', '--only', 'x'], /belong to a split sitting C/);
  refused(['c', '--out', '/w/out', '--split-run', 'two'], /--split-run <run number>/);
  refused(['c', '--out', '/w/out', '--speed-extra'], /belong to a split sitting C/);
  refused(['c', '--out', '/w/out', '--split-judge', '--jobs', '/j/1', '--speed-extra'], /--split-judge --jobs/);
  const root = fs.mkdtempSync(join(tmpdir(), 'split-cli-')), sitting = join(root, 'job-1', 'sitting');
  fs.mkdirSync(join(sitting, 'cua'), {recursive: true});
  fs.writeFileSync(join(sitting, 'sitting.json'), JSON.stringify({steps: []}));
  fs.writeFileSync(join(root, 'job-1', 'hardware.json'), JSON.stringify({model: 'VirtualMac2,1'}));
  const out = join(root, 'jobs.json'), check = cli('jobs-check', '--jobs', sitting, '--out', out);
  assert.equal(check.status, 0, check.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')).jobs.map(j => [j.dir, j.hardware]), [[sitting, {model: 'VirtualMac2,1'}]]);
  // A record under the job that cannot be read refuses it (scalpel-4#6).
  fs.mkdirSync(join(sitting, 'cua', 'run-1'), {recursive: true});
  fs.writeFileSync(join(sitting, 'cua', 'run-1', 'result.json'), '{not json');
  const unread = cli('jobs-check', '--jobs', sitting, '--out', out);
  assert.equal(unread.status, 2, unread.stderr);
  assert.match(JSON.parse(fs.readFileSync(out, 'utf8')).refused[0], /holds records that could not be read \(.*cua\/run-1: not JSON/);
  fs.rmSync(root, {recursive: true, force: true});
});

// H1 against the committed base itself: its digests hold; a tampered copy is refused before anything reads it.
test('jobs-check reads the committed base only when its digests hold: the real directory passes, a tampered copy refuses', () => {
  const cli = (...args) => spawnSync(process.execPath, ['scripts/hosted-sittings.mjs', ...args], {encoding: 'utf8'});
  const root = fs.mkdtempSync(join(tmpdir(), 'split-base-')), base = join(root, 'base'), job = join(root, 'job', 'sitting');
  fs.cpSync('docs/evidence/2026-11-24-m5-sitting-c-full', base, {recursive: true});
  fs.mkdirSync(job, {recursive: true});
  fs.writeFileSync(join(job, 'sitting.json'), JSON.stringify({steps: []}));
  try {
    const ok = cli('jobs-check', '--jobs', job, '--base', base, '--base-run-id', '45468052791', '--out', join(root, 'jobs.json'));
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.equal(JSON.parse(fs.readFileSync(join(root, 'jobs.json'), 'utf8')).base.runs.join(','), '1,2,3');
    assert.equal(cli('jobs-check', '--jobs', job, '--base', base, '--base-run-id', '1', '--out', join(root, 'jobs.json')).status, 2, 'another base run id');
    const file = join(base, 'sitting', 'cua', 'run-2', 'result.json');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"ok": true', '"ok": false'));
    const tampered = cli('jobs-check', '--jobs', job, '--base', base, '--base-run-id', '45468052791', '--out', join(root, 'jobs.json'));
    assert.equal(tampered.status, 2);
    assert.match(JSON.parse(fs.readFileSync(join(root, 'jobs.json'), 'utf8')).refused[0], /^the base's sitting\/cua\/run-2\/result\.json does not match digests\.sha256/);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

// Ruling 1239 against the committed records: the two layers (45468052791's full run, 46052931439's run jobs, judged by
// 46069842660) checked by their digests and READMEs, each layer's jobs against the full run's engines.
const FULL_BASE = 'docs/evidence/2026-11-24-m5-sitting-c-full', SPLIT_BASE = 'docs/evidence/2026-11-27-m5-sitting-c-split';
test('jobs-check over a layered base: each layer by its own digests and README, the rerun layer\'s jobs against the full run\'s engines', () => {
  const cli = (...args) => spawnSync(process.execPath, ['scripts/hosted-sittings.mjs', ...args], {encoding: 'utf8'});
  const root = fs.mkdtempSync(join(tmpdir(), 'split-layers-')), job = join(root, 'job', 'sitting');
  fs.mkdirSync(job, {recursive: true});
  fs.writeFileSync(join(job, 'sitting.json'), JSON.stringify({steps: []}));
  try {
    const out = join(root, 'jobs.json');
    const ok = cli('jobs-check', '--jobs', job, '--base', `${FULL_BASE},${SPLIT_BASE}`, '--base-run-id', '45468052791,46069842660', '--out', out);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const check = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(check.layers.map(l => [l.runId, l.jobs.map(j => j.runs.join(','))]), [['46069842660', ['1', '2', '3']]]);
    assert.deepEqual(check.refused, []);
    // The ids name the layers in order: swapped, each README names another run.
    assert.equal(cli('jobs-check', '--jobs', job, '--base', `${FULL_BASE},${SPLIT_BASE}`, '--base-run-id', '46069842660,45468052791', '--out', out).status, 2);
    // One id for two layers is a usage error.
    assert.equal(cli('jobs-check', '--jobs', job, '--base', `${FULL_BASE},${SPLIT_BASE}`, '--base-run-id', '45468052791', '--out', out).status, 2);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

// The CLI's judge plan over the committed layers: the rerun layer's run jobs found under it, in name order.
test('plan c --split-judge over a layered base: combine reads the full run\'s records, then the rerun layer\'s run jobs, then the new jobs', async () => {
  const {RUNNER_RECORD_IN_HOME} = await import('../../scripts/hosted-sittings/runner.mjs');
  const home = fs.mkdtempSync(join(tmpdir(), 'split-plan-home-'));
  fs.mkdirSync(join(home, RUNNER_RECORD_IN_HOME, '..'), {recursive: true});
  fs.writeFileSync(join(home, RUNNER_RECORD_IN_HOME), JSON.stringify({install: {home: '/H'}, engine: {bundle: '/E.app'}}));
  const cli = (...args) => spawnSync(process.execPath, ['scripts/hosted-sittings.mjs', 'plan', 'c', '--out', join(home, 'out'), '--split-judge', '--jobs', '/j/1', '--runs', '1', '--only', 'x', ...args], {encoding: 'utf8', env: {...process.env, HOME: home}});
  try {
    const r = cli('--base', `${FULL_BASE},${SPLIT_BASE}`, '--base-run-id', '45468052791,46069842660');
    assert.equal(r.status, 0, r.stderr);
    const steps = JSON.parse(r.stdout).steps, combine = steps.find(st => st.id === 'combine').argv;
    const relative = d => (d.includes('docs/evidence/') ? d.slice(d.indexOf('docs/evidence/')) : d);
    assert.deepEqual(combine.slice(3, -2).map(relative), [`${FULL_BASE}/sitting`, ...[1, 2, 3].map(n => `${SPLIT_BASE}/jobs/m5-sitting-c-run-${n}-1/sitting`), '/j/1']);
    assert.match(flag(steps.find(st => st.id === 'jobs-check').argv, '--base-run-id'), /^45468052791,46069842660$/);
    // One id for two layers, or a rerun layer with no run jobs, is refused before anything runs.
    assert.equal(cli('--base', `${FULL_BASE},${SPLIT_BASE}`, '--base-run-id', '45468052791').status, 2);
    const r2 = cli('--base', `${FULL_BASE},${FULL_BASE}`, '--base-run-id', '45468052791,45468052791');
    assert.equal(r2.status, 2);
    assert.match(r2.stderr, /holds no run jobs/);
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
});

// The two-layer rebuild against the judgment recorded at c0b2ce8f1 (that commit's own combine and judge over the same raw
// records), cell by cell: the four differences each explained, the two openPanel cells by ad285cedf's declaration
// (ruling 1248), so the judging goes on. The paste route's intervention row is an observation (rulings 1355 and 1358):
// no judged cell on either side, so no difference. Needs c0b2ce8f1 in the checkout's history.
const HAS_JUDGING_COMMIT = spawnSync('git', ['cat-file', '-e', 'c0b2ce8f1b01a2fda19f3d384f40557feb96fa7b^{commit}']).status === 0;
test('rejudge-base over the committed layers: the rebuild\'s differences from the judgment recorded at c0b2ce8f1', {skip: HAS_JUDGING_COMMIT ? false : 'c0b2ce8f1 is not in this checkout'}, () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'split-rejudge-')), out = join(root, 'base-rejudge.json');
  try {
    const r = spawnSync(process.execPath, ['scripts/hosted-sittings.mjs', 'rejudge-base', '--base', `${FULL_BASE},${SPLIT_BASE}`, '--out', out], {encoding: 'utf8'});
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(report.at, 'c0b2ce8f1b01a2fda19f3d384f40557feb96fa7b');
    assert.deepEqual(report.differences.map(d => [d.cell, d.was, d.now, d.expected, d.by?.kind ?? null]).sort((a, b) => a[0].localeCompare(b[0])), [
      ['method openPanel/background/click.cancel@finder', 'no-verdict', 'equal', true, 'fix'],
      ['method openPanel/background/getAXState.panel@finder', 'no-verdict', 'equal', true, 'fix'],
      ['speed textedit/method.panel.typeText.search', 'no-verdict', 'not judged', true, 'not judged'],
      // #593's acceptance (1240) was withdrawn (ruling 1285); the owner accepted the row again under #614 (ruling 1315),
      // so its missed re-measurement now reads accepted, explained by that acceptance.
      ['speed textedit/method.typeText.replace', 'missed-remeasured', 'accepted-miss', true, 'accepted miss'],
    ]);
    assert.deepEqual(report.refused, []);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    // Ruling 1248 C: the report-level moves, printed with their before and after, never judged.
    const moves = Object.fromEntries(report.reportMoves.map(m => [m.field, m]));
    assert.deepEqual(Object.keys(moves), ['cells that do not qualify', 'owner lines', 'the composing-retries section', 'not interfering']);
    // The paste route's cell left the judged cells (an observation, rulings 1355 and 1358), one that did not qualify.
    assert.deepEqual([moves['cells that do not qualify'].was, moves['cells that do not qualify'].now], ['4 of 418', '1 of 417']);
    assert.deepEqual([moves['owner lines'].left.map(l => /^speed: ([\w/.]+) /.exec(l)?.[1]), moves['owner lines'].arrived],
      [['electron/method.paste.replace', 'textedit/method.paste.replace', 'textedit/method.typeText.replace'], []]);
    assert.ok(moves['the composing-retries section'].was.some(l => /vendor 0 retries in 0 group\(s\), 2 never composed/.test(l)));
    assert.ok(moves['the composing-retries section'].now.some(l => /vendor 3 retries in 2 group\(s\), 0 never composed/.test(l)));
    assert.deepEqual([moves['not interfering'].was, moves['not interfering'].now], ['cua 379/382, vendor 379/382', 'cua 381/384, vendor 381/384']);
    assert.match(r.stdout, /^### Report-level changes \(informational, never judged; ruling 1248\)$/m);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

// I3 of the split review: a run job fails only on a harness or infrastructure stop; its verdicts ride to the judge.
test('a run job stops only on a runtime error, a driver failure, a missing record or a skipped step, never on a verdict', () => {
  const step = (id, status, reason = null) => ({id, status, reason});
  assert.deepEqual(runJobStops({steps: [step('matrix-vendor-1', 'PASS'), step('save-sheet-cua-1', 'FAIL', 'cua run-1 sample 1 FAIL (cua acted)'), step('matrix-cua-1', 'NO VERDICT', 'venue: apart'),
    step('save-sheet-vendor-1', 'NO VERDICT', 'set_value no verdict')]}), []);
  assert.deepEqual(runJobStops({steps: [step('matrix-vendor-1', 'FAIL', 'runtime error: no record at /o/vendor/run-1/result.json (exit 1)'), step('matrix-cua-1', 'SKIP', 'needs matrix-vendor-1, which wrote no record'),
    step('save-sheet-cua-1', 'FAIL', 'driver failure: no textedit/intervention.saveSheet sample recorded in /x'), step('witness-tap', 'FAIL', 'cleanup: not confirmed')]}).map(s => s.id),
    ['matrix-vendor-1', 'matrix-cua-1', 'save-sheet-cua-1', 'witness-tap']);
  assert.deepEqual(runJobStops(null).map(s => s.id), ['sitting.json'], 'no report at all is a stop');
});

test('the judge\'s save-sheet verdict is the worst the run jobs recorded, each named; every run and lane asked must be there', () => {
  const jobs = [{dir: '/j/1', saveSheet: [{id: 'save-sheet-vendor-1', status: 'PASS'}, {id: 'save-sheet-cua-1', status: 'NO VERDICT', reason: 'no witness'}]},
    {dir: '/j/2', saveSheet: [{id: 'save-sheet-vendor-2', status: 'PASS'}, {id: 'save-sheet-cua-2', status: 'FAIL', reason: 'cua acted'}]}];
  const v = saveSheetVerdict({jobs}, {runs: [1, 2]});
  assert.equal(v.verdict, 'FAIL');
  assert.deepEqual(v.lines, ['/j/1 save-sheet-vendor-1: PASS', '/j/1 save-sheet-cua-1: NO VERDICT (no witness)', '/j/2 save-sheet-vendor-2: PASS', '/j/2 save-sheet-cua-2: FAIL (cua acted)']);
  const both = {dir: '/j/1', saveSheet: [{id: 'save-sheet-vendor-1', status: 'PASS'}, {id: 'save-sheet-cua-1', status: 'PASS'}]};
  assert.equal(saveSheetVerdict({jobs: [both]}, {runs: [1]}).verdict, 'PASS');
  // One cua step and no vendor step is no proof (the split verification's case).
  const lone = saveSheetVerdict({jobs: [{dir: '/j/1', saveSheet: [{id: 'save-sheet-cua-1', status: 'PASS'}]}]}, {runs: [1]});
  assert.equal(lone.verdict, 'NO VERDICT');
  assert.ok(lone.lines.includes('save-sheet-vendor-1: not recorded by any run job'), lone.lines.join('\n'));
  assert.equal(saveSheetVerdict({jobs: [{dir: '/j/1', saveSheet: []}]}, {runs: [1]}).verdict, 'NO VERDICT');
  // A step that ended in a harness stop is a stop, never the cell's FAIL.
  const stopped = saveSheetVerdict({jobs: [{dir: '/j/1', saveSheet: [{id: 'save-sheet-vendor-1', status: 'PASS'}, {id: 'save-sheet-cua-1', status: 'FAIL', reason: 'runtime error: no record at /o/save-sheet/cua/run-1/result.json (exit 1)'}]}]}, {runs: [1]});
  assert.equal(stopped.verdict, 'NO VERDICT');
  assert.ok(stopped.lines.includes('/j/1 save-sheet-cua-1: stopped, not judged (runtime error: no record at /o/save-sheet/cua/run-1/result.json (exit 1))'), stopped.lines.join('\n'));
});

// The split verification: the judge runs after a run job stopped (gated on !cancelled()), so a stopped job is refused by
// name, and a save-sheet-only rerun whose run job 2 stopped is no proof, never a PASS.
test('a stopped run job is refused by name, and a save-sheet-only rerun whose run job 2 stopped gives NO VERDICT', () => {
  const stops = {steps: [{id: 'save-sheet-cua-2', status: 'FAIL', reason: 'runtime error: ended by SIGTERM'}, {id: 'save-sheet-vendor-2', status: 'SKIP', reason: 'needs save-sheet-cua-2'}]};
  const sheetOnly = (dir, run, report) => job(dir, {run, cells: ['intervention-save-sheet'], planId: 'filtered', report});
  const check = jobsCheck([sheetOnly('/j/1', 1), sheetOnly('/j/2', 2, stops)], {base: job('/b', {commit: 'h0'})});
  assert.ok(check.refused.some(r => /^\/j\/2 stopped \(save-sheet-cua-2 FAIL: runtime error: ended by SIGTERM; save-sheet-vendor-2 SKIP: needs save-sheet-cua-2\): re-run it before judging$/.test(r)), check.refused.join('\n'));
  assert.match(jobsCheck([job('/j/1', {report: null})]).refused[0], /^\/j\/1 stopped \(sitting\.json FAIL: the run job wrote no sitting report\)/);
  const passed = {steps: [{id: 'save-sheet-vendor-1', status: 'PASS'}, {id: 'save-sheet-cua-1', status: 'PASS'}]};
  const jobs = jobsCheck([sheetOnly('/j/1', 1, passed), sheetOnly('/j/2', 2, stops)]).jobs;
  const v = saveSheetVerdict({jobs}, {runs: [1, 2]});
  assert.equal(v.verdict, 'NO VERDICT', v.lines.join('\n'));
});

// Whole-branch review (scalpel-4#6): a run job's artifact is judged only on every record it scheduled. A record that
// could not be read (the artifact reader's problems), or a scheduled lane whose step did not stop and that has no record
// at all, refuses the job by name: a save-sheet-only split runs no matrix comparison, so a lost record would otherwise
// leave its step's PASS to grade the sitting. An incomplete record is the judge's to read when its step reported it as
// no verdict (or a failure); a PASS resting on an incomplete record alone is refused (HIGH re-review D): a save-sheet-only
// split has no matrix judge to re-read it, so the step's PASS would grade the sitting on a record that proves nothing.
test('a run job with an unreadable record, or a scheduled lane that ran and has no record, is refused by name', () => {
  const passed = {steps: [{id: 'save-sheet-vendor-1', status: 'PASS'}, {id: 'save-sheet-cua-1', status: 'PASS'}]};
  const sheetOnly = o => job('/j/1', {run: 1, cells: ['intervention-save-sheet'], planId: 'filtered', report: passed, ...o});
  assert.deepEqual(jobsCheck([sheetOnly()]).refused, []);
  const lost = sheetOnly();
  lost.results = lost.results.filter(r => r.result.lanes[0].engine !== 'cua');
  assert.deepEqual(jobsCheck([lost]).refused, ['/j/1 holds no record of save-sheet-cua-1, whose step PASS: its artifact is not the run\'s whole record']);
  const unread = {...sheetOnly(), problems: ['/j/1/save-sheet/cua/run-1/result.json: rows: not an array']};
  assert.deepEqual(jobsCheck([unread]).refused, ['/j/1 holds records that could not be read (/j/1/save-sheet/cua/run-1/result.json: rows: not an array)']);
  // An incomplete record whose step said PASS is refused by name; one its step reported as NO VERDICT is the judge's.
  const incomplete = sheetOnly();
  incomplete.results[0].result.complete = false;
  assert.deepEqual(jobsCheck([incomplete]).refused, ['/j/1 holds only an incomplete record of save-sheet-vendor-1, whose step PASS: a verdict needs a complete record']);
  const unread2 = sheetOnly();
  delete unread2.results[0].result.complete;
  assert.deepEqual(jobsCheck([unread2]).refused, ['/j/1 holds only an incomplete record of save-sheet-vendor-1, whose step PASS: a verdict needs a complete record'], 'a record not marked complete is no complete one');
  const honest = sheetOnly({report: {steps: [{id: 'save-sheet-vendor-1', status: 'NO VERDICT', reason: 'alert: stopped'}, passed.steps[1]]}});
  honest.results[0].result.complete = false;
  assert.deepEqual(jobsCheck([honest]).refused, []);
  assert.equal(saveSheetVerdict(jobsCheck([honest]), {runs: [1]}).verdict, 'NO VERDICT');
  // A step that stopped is refused as a stop, once.
  const stopped = sheetOnly({report: {steps: [passed.steps[0], {id: 'save-sheet-cua-1', status: 'FAIL', reason: 'runtime error: no record at /x (exit 1)'}]}});
  stopped.results = stopped.results.filter(r => r.result.lanes[0].engine !== 'cua');
  assert.deepEqual(jobsCheck([stopped]).refused.length, 1);
  assert.match(jobsCheck([stopped]).refused[0], /^\/j\/1 stopped/);
});

// H1: the base read from its committed directory, every result.json checked against digests.sha256 first.
test('the base is judged only when every result.json under it matches digests.sha256 and its README names the base run id', () => {
  const files = {'sitting/vendor/run-1/result.json': 'v1', 'sitting/cua/run-1/result.json': 'c1'};
  const sha = text => createHash('sha256').update(text).digest('hex');
  const io = over => ({digests: Object.entries(files).map(([p, t]) => `${sha(t)}  ${p}`).join('\n') + '\n', readme: 'run [45468052791](https://example/actions/runs/45468052791)',
    results: Object.keys(files), sha: path => (path in files ? sha(files[path]) : null), ...over});
  assert.deepEqual(baseCheck(io(), {runId: '45468052791'}), []);
  assert.match(baseCheck(io({sha: path => (path === 'sitting/cua/run-1/result.json' ? sha('tampered') : sha(files[path]))}), {runId: '45468052791'})[0], /^the base's sitting\/cua\/run-1\/result\.json does not match digests\.sha256/);
  assert.match(baseCheck(io({results: [...Object.keys(files), 'sitting/save-sheet/cua/run-1/result.json']}), {runId: '45468052791'})[0], /^the base's sitting\/save-sheet\/cua\/run-1\/result\.json is not in digests\.sha256/);
  assert.match(baseCheck(io({sha: path => (path === 'sitting/vendor/run-1/result.json' ? null : sha(files[path]))}), {runId: '45468052791'})[0], /^the base's sitting\/vendor\/run-1\/result\.json, in digests\.sha256, is missing/);
  assert.match(baseCheck(io({digests: null}), {runId: '45468052791'})[0], /^the base has no digests\.sha256/);
  assert.match(baseCheck(io(), {runId: '1'})[0], /^the base's README does not name run 1/);
});

// R1 (ruling 1230): the base's stored rows re-judged by the new judge, against its judgment at its own commit. Ruling
// 1234: a difference is expected only where a declaration of this commit that cites its ruling explains it: a departure
// now declared, a ticketed not-judged rule's row now not judged.
const DRAG = 'method chrome/background/drag.select@textedit', NAME_TIMING = 'speed textedit/method.savePanel.typeText.name';
const baseCells = over => [{section: 'method', id: 'chrome/background/drag.select@textedit', verdict: 'worse'}, {section: 'method', id: 'textedit/frontmost/click.control', verdict: 'equal'},
  {section: 'speed', id: 'textedit/getAXState', verdict: 'beat'}, {section: 'speed', id: 'textedit/method.savePanel.typeText.name', verdict: 'no-verdict'}]
  .map(c => ({...c, ...(over[`${c.section} ${c.id}`] ?? {})})).filter(c => c.verdict !== null);
test('the base re-judged: the declared departure and #592\'s not-judged row differ as their declarations say, each listed with its ticket and ruling', () => {
  const fine = baseRejudge(baseCells({}), baseCells({[DRAG]: {verdict: 'declared'}, [NAME_TIMING]: {verdict: null}}));
  assert.deepEqual(fine.refused, []);
  assert.deepEqual(fine.differences.map(d => [d.cell, d.was, d.now, d.expected, d.by.kind, d.by.ticket, d.by.ruling]),
    [[DRAG, 'worse', 'declared', true, 'departure', '#282', '1228'], [NAME_TIMING, 'no-verdict', 'not judged', true, 'not judged', '#592', '1231']]);
  const text = renderBaseRejudge({...fine, at: 'bfa8cf486'}).join('\n');
  assert.match(text, /^- method chrome\/background\/drag\.select@textedit: worse, now declared \(expected: the declared departure, ticket #282, ruling 1228: Decision Log, 2026-11-05, #282/m);
  assert.match(text, /^- speed textedit\/method\.savePanel\.typeText\.name: no-verdict, now not judged \(expected: the not-judged rule savePanelNameTiming, ticket #592, ruling 1231\)$/m);
  assert.doesNotMatch(text, /^Refused to judge/m);
});

test('the base re-judged: the Open panel search case\'s timing leaves the judgment under #588, citing ruling 1235', () => {
  const SEARCH_TIMING = {section: 'speed', id: 'textedit/method.panel.typeText.search', verdict: 'no-verdict'};
  const r = baseRejudge([...baseCells({}), SEARCH_TIMING], baseCells({}));
  assert.deepEqual(r.refused, []);
  assert.deepEqual(r.differences.map(d => [d.cell, d.was, d.now, d.by.declaration, d.by.ticket, d.by.ruling]),
    [['speed textedit/method.panel.typeText.search', 'no-verdict', 'not judged', 'openPanelSearchTiming', '#588', '1235']]);
});

// Ruling 1240: an accepted miss (departures.json's acceptedMisses) moves its op from a miss the owner had pending to
// accepted; rejudge-base reads that move as explained by the entry's ruling citation, and nothing else of it.
test('the base re-judged: a miss the owner accepted reads accepted, explained by its declaration\'s ticket and ruling', () => {
  const TYPE = {section: 'speed', id: 'textedit/method.typeText.replace', verdict: 'missed-remeasured'};
  const accepted = {section: 'speed', id: 'textedit/method.typeText.replace', ticket: '#593', ruling: '1240'};
  const r = baseRejudge([...baseCells({}), TYPE], [...baseCells({}), {...TYPE, verdict: 'accepted-miss'}], {acceptedMisses: [accepted]});
  assert.deepEqual(r.refused, []);
  assert.deepEqual(r.differences.map(d => [d.cell, d.was, d.now, d.by.kind, d.by.ticket, d.by.ruling]), [['speed textedit/method.typeText.replace', 'missed-remeasured', 'accepted-miss', 'accepted miss', '#593', '1240']]);
  assert.match(renderBaseRejudge({...r, at: 'c0b2ce8f1'}).join('\n'), /^- speed textedit\/method\.typeText\.replace: missed-remeasured, now accepted-miss \(expected: the accepted miss, ticket #593, ruling 1240\)$/m);
  // A plain miss accepted the same way; no ruling, or another move, explains nothing.
  assert.deepEqual(baseRejudge([{...TYPE, verdict: 'missed'}], [{...TYPE, verdict: 'accepted-miss'}], {acceptedMisses: [accepted]}).refused, []);
  assert.equal(baseRejudge([TYPE], [{...TYPE, verdict: 'accepted-miss'}], {acceptedMisses: [{...accepted, ruling: undefined}]}).refused.length, 1);
  assert.equal(baseRejudge([TYPE], [{...TYPE, verdict: 'beat-remeasured'}], {acceptedMisses: [accepted]}).refused.length, 1);
  // Ruling 1309: a held entry applies to nothing, so it explains no move to accepted.
  assert.equal(baseRejudge([TYPE], [{...TYPE, verdict: 'accepted-miss'}], {acceptedMisses: [{...accepted, held: {ruling: '1309', why: 'held until the owner answers'}}]}).refused.length, 1);
});

// Ruling 1285: #593 closed by measurement, its acceptance withdrawn. A base row that read accepted and now reads a miss
// is explained by the withdrawal's ruling citation, and only that move.
test('the base re-judged: an acceptance withdrawn explains its row going from accepted back to a miss', () => {
  const TYPE = {section: 'speed', id: 'textedit/method.typeText.replace', verdict: 'accepted-miss'};
  const off = {section: 'speed', id: 'textedit/method.typeText.replace', ticket: '#593', accepted: '1240', ruling: '1285', why: '#593 closed'};
  const r = baseRejudge([...baseCells({}), TYPE], [...baseCells({}), {...TYPE, verdict: 'missed'}], {acceptedMisses: [], withdrawn: [off]});
  assert.deepEqual(r.refused, []);
  assert.deepEqual(r.differences.map(d => [d.cell, d.was, d.now, d.by.kind, d.by.ticket, d.by.ruling]), [['speed textedit/method.typeText.replace', 'accepted-miss', 'missed', 'withdrawn acceptance', '#593', '1285']]);
  assert.match(renderBaseRejudge({...r, at: '4a0a82b13'}).join('\n'), /^- speed textedit\/method\.typeText\.replace: accepted-miss, now missed \(expected: the acceptance withdrawn, ticket #593, ruling 1285\)$/m);
  assert.deepEqual(baseRejudge([TYPE], [{...TYPE, verdict: 'missed-remeasured'}], {acceptedMisses: [], withdrawn: [off]}).refused, []);
  // No ruling, or another move, explains nothing.
  assert.equal(baseRejudge([TYPE], [{...TYPE, verdict: 'missed'}], {acceptedMisses: [], withdrawn: [{...off, ruling: undefined}]}).refused.length, 1);
  assert.equal(baseRejudge([TYPE], [{...TYPE, verdict: 'beat'}], {acceptedMisses: [], withdrawn: [off]}).refused.length, 1);
  // The committed withdrawal is read by default.
  assert.deepEqual(baseRejudge([TYPE], [{...TYPE, verdict: 'missed'}], {acceptedMisses: []}).refused, []);
});

test('the base re-judged: what no declaration explains refuses, a row leaving the judgment with no rule and a declared row changing verdict while judged among them', () => {
  const refusedOn = (over, options) => baseRejudge(baseCells({}), baseCells(over), options).refused;
  assert.deepEqual(refusedOn({'method textedit/frontmost/click.control': {verdict: 'worse'}}), ['the new judge reads the base differently from its own judgment at its commit: method textedit/frontmost/click.control equal, now worse']);
  // Moved to not judged with no rule.
  assert.match(refusedOn({'method textedit/frontmost/click.control': {verdict: null}})[0], /method textedit\/frontmost\/click\.control equal, now not judged$/);
  // The departure's row leaving the judgment, or changing verdict otherwise than to declared.
  assert.match(refusedOn({[DRAG]: {verdict: null}})[0], /drag\.select@textedit worse, now not judged$/);
  assert.match(refusedOn({[DRAG]: {verdict: 'equal'}})[0], /drag\.select@textedit worse, now equal$/);
  // The not-judged rule's row changing verdict while it stays judged.
  assert.match(refusedOn({[NAME_TIMING]: {verdict: 'beat'}})[0], /savePanel\.typeText\.name no-verdict, now beat$/);
  const shown = renderBaseRejudge({...baseRejudge(baseCells({}), baseCells({'method textedit/frontmost/click.control': {verdict: 'worse'}})), at: 'bfa8cf486'}).join('\n');
  assert.match(shown, /^Refused to judge: the new judge reads the base differently/m);
});

test('the base re-judged: a declaration with a ticket but no ruling explains nothing, even one the base\'s commit already had', () => {
  const CONTROL = 'method textedit/frontmost/click.control';
  const rule = {section: 'method', condition: 'fresh', matches: id => id === 'textedit/frontmost/click.control', cause: 'a new rule', ticket: '#999'};
  const gone = {[CONTROL]: {verdict: null}};
  assert.match(baseRejudge(baseCells({}), baseCells(gone), {rules: [rule]}).refused[0], /click\.control equal, now not judged$/);
  // The same rule citing its ruling explains it.
  assert.deepEqual(baseRejudge(baseCells({}), baseCells(gone), {rules: [{...rule, ruling: '1299'}]}).refused, []);
  // A rule with no ticket explains nothing, ruling or not.
  assert.equal(baseRejudge(baseCells({}), baseCells(gone), {rules: [{...rule, ticket: undefined, ruling: '1299'}]}).refused.length, 1);
  // Ruling 1234 keeps it that strict: having declared the row at the base's commit is no citation (the option is gone).
  const atBase = baseRejudge(baseCells({}), baseCells(gone), {rules: [rule], declaredAtBase: cell => cell === CONTROL});
  assert.deepEqual([atBase.refused.length, atBase.differences[0].expected, atBase.differences[0].by], [1, false, undefined]);
  assert.doesNotMatch(renderBaseRejudge(atBase).join('\n'), /base's commit\)/);
  // A departure with no ruling, the same.
  const departure = {section: 'method', id: 'chrome/background/drag.select@textedit', decision: 'Decision Log, #282'};
  assert.equal(baseRejudge(baseCells({}), baseCells({[DRAG]: {verdict: 'declared'}}), {departures: [departure]}).refused.length, 1);
  assert.equal(baseRejudge(baseCells({}), baseCells({[DRAG]: {verdict: 'declared'}}), {departures: [departure], declaredAtBase: cell => cell === DRAG}).refused.length, 1);
  assert.deepEqual(baseRejudge(baseCells({}), baseCells({[DRAG]: {verdict: 'declared'}}), {departures: [{...departure, ruling: '1228'}]}).refused, []);
});

// Ruling 1248 A(1): the proof run, a filtered split with no base. Its judge checks the jobs, then judges their own
// filtered runs pairwise on the proof cells alone: no rejudge-base, no combine; jobs-check records the jobs' cua build
// against the last judged sitting C's, read from the committed evidence, as information.
test('the proof run\'s judge: jobs-check, then summary and compare over the jobs themselves with --proof, never rejudge-base or combine', () => {
  const only = ['textedit/concurrent.sheet@electron', 'openPanel/background/getAXState.panel@finder'];
  const proof = plan({judge: true, jobs: ['/j/1', '/j/2', '/j/3'], runs: [1, 2, 3], base: null, only});
  assert.deepEqual(proof.steps.map(s => s.id), ['jobs-check', 'summary', 'compare', 'key-route']);
  const [check, summary, compare] = proof.steps;
  assert.deepEqual(check.argv.slice(2), ['jobs-check', '--jobs', '/j/1,/j/2,/j/3', '--out', '/w/out/jobs.json']);
  assert.deepEqual(summary.argv.slice(2), ['summary', '/j/1', '/j/2', '/j/3', '--proof', only.join(','), '--out', '/w/out/summary.md']);
  assert.deepEqual(compare.argv.slice(2), ['compare', '/j/1', '/j/2', '/j/3', '--proof', only.join(','), '--out', '/w/out/comparison.md']);
  assert.deepEqual([summary.needs, compare.needs, compare.check], [['jobs-check'], ['jobs-check'], 'verdict']);
  for (const step of [summary, compare]) assert.deepEqual(parseCommand(step.argv.slice(2)).proof, only, 'the matrix CLI takes the step as written');
  assert.ok(proof.steps.every(s => !['rejudge-base', 'combine'].includes(s.argv[2])), 'nothing of the base, nothing combined');
  assert.match(proof.title, /\(proof run: 2 cells, no base\)$/);
  // Ruling 1362 (r6 item 1): an observation in the filter is no proof cell: counted out, named apart; alone, refused.
  const observed = plan({judge: true, jobs: ['/j/1'], runs: [1], base: null, only: ['chrome/intervention.firesPaste', 'textedit/intervention.fires']});
  assert.match(observed.title, /\(proof run: 1 cell, no base\)$/);
  assert.equal(observed.proves, 'the proof run\'s 1 cell alone, judged pairwise on this build\'s runs (ruling 1248), chrome/intervention.firesPaste beside it an observation, never judged; none of the sitting\'s acceptance');
  assert.throws(() => plan({judge: true, jobs: ['/j/1'], runs: [1], base: null, only: ['chrome/intervention.firesPaste']}), /names only observation cells/);
  assert.equal(proof.proves, 'the proof run\'s 2 cells alone, judged pairwise on this build\'s runs (ruling 1248); none of the sitting\'s acceptance');
  assert.deepEqual(proof.counts, ['/j/1/vendor', '/j/1/cua', '/j/1/save-sheet', '/j/2/vendor', '/j/2/cua', '/j/2/save-sheet', '/j/3/vendor', '/j/3/cua', '/j/3/save-sheet']);
  // The save sheet in the filter keeps its verdict step; the matrix's proof never names it.
  const withSheet = plan({judge: true, jobs: ['/j/1'], runs: [1], base: null, only: [...only, SAVE_SHEET_CELL]});
  assert.deepEqual(withSheet.steps.map(s => s.id), ['jobs-check', 'summary', 'compare', 'save-sheet', 'key-route']);
  assert.equal(flag(withSheet.steps[1].argv, '--proof'), only.join(','));
  // A full split (no filter, no base) is judged as before: combined over nothing, every cell.
  assert.deepEqual(plan({judge: true, jobs: ['/j/1', '/j/2', '/j/3'], runs: [1, 2, 3], base: null}).steps.map(s => s.id), ['jobs-check', 'combine', 'summary', 'compare', 'save-sheet', 'key-route']);
});

test('jobs-check records the jobs\' cua build against the last judged sitting C\'s, never refusing on it', () => {
  const last = {dir: 'docs/evidence/x-m5-sitting-c-split', cua: ['0.3.0 build b1']};
  const other = jobsCheck([job('/j/1', {planId: 'filtered', build: 'b2'})], {lastJudged: last});
  assert.deepEqual([other.refused, other.lastJudged], [[], {dir: last.dir, cua: ['0.3.0 build b1'], jobs: ['0.3.0 build b2'], same: false}]);
  assert.match(renderJobs(other).join('\n'), /^The cua engine against the last judged sitting C \(docs\/evidence\/x-m5-sitting-c-split\): 0\.3\.0 build b1 then, 0\.3\.0 build b2 in these jobs: a new build \(recorded, never refused; ruling 1248\)\.$/m);
  assert.equal(jobsCheck([job('/j/1', {planId: 'filtered'})], {lastJudged: last}).lastJudged.same, true);
  // The jobs still agree with each other on the build.
  assert.match(jobsCheck([job('/j/1', {planId: 'filtered'}), job('/j/2', {run: 2, planId: 'filtered', build: 'b2'})], {lastJudged: last}).refused[0], /more than one cua engine version/);
});

// The review of the 1248 round: the last judged C is information only, so a comparator that cannot be read never stops
// jobs-check. It is chosen by the cua build the directory's records actually name, in whatever layout they were
// committed (a proof run's evidence may come later in a layout of its own); a directory that names none is skipped,
// said so, and an older one taken.
test('the last judged sitting C: the newest *-m5-sitting-c-* directory whose records name a cua build, the others skipped with why, unavailable said and never thrown', () => {
  const records = {
    '2026-11-24-m5-sitting-c-full': job('/x', {build: 'b0'}).results,
    '2026-11-27-m5-sitting-c-split': job('/x', {build: 'b1'}).results,
    '2026-11-28-m5-sitting-c-proof': job('/x', {build: 'b2', cells: ['speed-extra']}).results.filter(r => r.result.lanes[0].engine === 'vendor'),
    '2026-11-29-m5-sitting-c-later': null,
    '2026-11-26-m5-sitting-b': job('/x', {build: 'b9'}).results,
  };
  const resultsOf = name => { if (records[name] === null) throw new Error('ENOENT: no such file or directory'); return {results: records[name], problems: []}; };
  const last = lastJudgedOf({list: () => Object.keys(records), resultsOf});
  assert.deepEqual(last, {dir: 'docs/evidence/2026-11-27-m5-sitting-c-split', cua: ['0.3.0 build b1'], skipped: [
    {dir: 'docs/evidence/2026-11-29-m5-sitting-c-later', why: 'its records could not be read: ENOENT: no such file or directory'},
    {dir: 'docs/evidence/2026-11-28-m5-sitting-c-proof', why: 'its records name no cua build'}]});
  const check = jobsCheck([job('/j/1', {planId: 'filtered', build: 'b2'})], {lastJudged: last});
  assert.deepEqual([check.refused, check.lastJudged.same, check.lastJudged.skipped.length], [[], false, 2]);
  assert.match(renderJobs(check).join('\n'), /^The cua engine against the last judged sitting C \(docs\/evidence\/2026-11-27-m5-sitting-c-split\): 0\.3\.0 build b1 then, 0\.3\.0 build b2 in these jobs: a new build; newer evidence skipped: docs\/evidence\/2026-11-29-m5-sitting-c-later \(its records could not be read: ENOENT: no such file or directory\), docs\/evidence\/2026-11-28-m5-sitting-c-proof \(its records name no cua build\) \(recorded, never refused; ruling 1248\)\.$/m);
  // None to compare with: said as information, jobs-check still judging the jobs.
  const none = lastJudgedOf({list: () => ['2026-11-28-m5-sitting-c-proof', '2026-11-29-m5-sitting-c-later'], resultsOf});
  assert.deepEqual(none, {unavailable: 'no docs/evidence/*-m5-sitting-c-* directory holds a cua record (2 skipped)', skipped: [
    {dir: 'docs/evidence/2026-11-29-m5-sitting-c-later', why: 'its records could not be read: ENOENT: no such file or directory'},
    {dir: 'docs/evidence/2026-11-28-m5-sitting-c-proof', why: 'its records name no cua build'}]});
  const unchecked = jobsCheck([job('/j/1', {planId: 'filtered'})], {lastJudged: none});
  assert.deepEqual([unchecked.refused, unchecked.lastJudged.unavailable], [[], none.unavailable]);
  assert.match(renderJobs(unchecked).join('\n'), /^The cua engine against the last judged sitting C: last judged C unavailable: no docs\/evidence\/\*-m5-sitting-c-\* directory holds a cua record \(2 skipped\); skipped: docs\/evidence\/2026-11-29-m5-sitting-c-later \(its records could not be read: ENOENT: no such file or directory\), docs\/evidence\/2026-11-28-m5-sitting-c-proof \(its records name no cua build\) \(recorded, never refused; ruling 1248\)\.$/m);
  assert.deepEqual(lastJudgedOf({list: () => ['2026-11-26-m5-sitting-b'], resultsOf}), {unavailable: 'no docs/evidence/*-m5-sitting-c-* directory is committed', skipped: []});
  assert.deepEqual(lastJudgedOf({list: () => { throw new Error('EACCES: permission denied'); }, resultsOf}), {unavailable: 'docs/evidence could not be listed: EACCES: permission denied', skipped: []});
  assert.match(renderJobs(jobsCheck([job('/j/1')], {lastJudged: {unavailable: 'docs/evidence could not be listed: EACCES', skipped: []}})).join('\n'),
    /^The cua engine against the last judged sitting C: last judged C unavailable: docs\/evidence could not be listed: EACCES \(recorded, never refused; ruling 1248\)\.$/m);
});

// Two sittings of one date: the later run (the larger run id) is the last judged, whatever its name sorts as.
test('the last judged sitting C among directories of one date is the one whose records name the later run', () => {
  const records = {
    '2026-11-28-m5-sitting-c-proof-587': job('/x', {build: 'b1', id: '46095539139'}).results,
    '2026-11-28-m5-sitting-c-full-0.3.3': job('/x', {build: 'b3', id: '46165236186'}).results,
    '2026-11-27-m5-sitting-c-split': job('/x', {build: 'b0', id: '46069842660'}).results,
  };
  assert.deepEqual(lastJudgedOf({list: () => Object.keys(records), resultsOf: name => ({results: records[name], problems: []})}),
    {dir: 'docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3', cua: ['0.3.0 build b3'], skipped: []});
  // A stopped attempt's cua record that never attested an engine (no build) is not a build the directory names.
  const stopped = job('/x', {build: 'b3', id: '46204340204'}).results;
  const unattested = structuredClone(stopped.find(r => r.result.lanes[0].engine === 'cua'));
  delete unattested.result.lanes[0].build;
  assert.deepEqual(lastJudgedOf({list: () => ['2026-11-29-m5-sitting-c-full-1288'], resultsOf: () => ({results: [...stopped, unattested], problems: []})}),
    {dir: 'docs/evidence/2026-11-29-m5-sitting-c-full-1288', cua: ['0.3.0 build b3'], skipped: []});
  // A newer same-day directory whose only cua record is unattested still orders by its run id: it is said as skipped.
  const older = job('/x', {build: 'b3', id: '46204340204'}).results;
  const lone = structuredClone(job('/x', {build: 'b4', id: '46300000000'}).results.filter(r => r.result.lanes[0].engine === 'cua'));
  for (const r of lone) delete r.result.lanes[0].build;
  const pair = {'2026-11-29-m5-sitting-c-a': lone, '2026-11-29-m5-sitting-c-b': older};
  assert.deepEqual(lastJudgedOf({list: () => Object.keys(pair), resultsOf: name => ({results: pair[name], problems: []})}),
    {dir: 'docs/evidence/2026-11-29-m5-sitting-c-b', cua: ['0.3.0 build b3'], skipped: [{dir: 'docs/evidence/2026-11-29-m5-sitting-c-a', why: 'its records name no cua build'}]});
});

// Review of the warm-up round (6a): a directory whose read yields no record, or some record that could not be parsed,
// is unreadable as one that throws is: first in its date, so it is said as skipped, never passed over in silence for a
// same-date directory with a smaller run id.
test('the last judged sitting C: a directory with no records, or with records that could not be parsed, is unreadable and listed as skipped', () => {
  const records = {
    '2026-11-28-m5-sitting-c-full-0.3.3': {results: job('/x', {build: 'b3', id: '46165236186'}).results, problems: []},
    '2026-11-28-m5-sitting-c-empty': {results: [], problems: []},
    '2026-11-28-m5-sitting-c-torn': {results: job('/x', {build: 'b4', id: '46200000000'}).results, problems: ['/r/cua/run-1/result.json: Unexpected end of JSON input']},
    '2026-11-27-m5-sitting-c-split': {results: job('/x', {build: 'b0', id: '46069842660'}).results, problems: []},
  };
  const last = lastJudgedOf({list: () => Object.keys(records), resultsOf: name => records[name]});
  assert.equal(last.dir, 'docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3');
  assert.deepEqual(last.skipped.map(s => s.dir).sort(), ['docs/evidence/2026-11-28-m5-sitting-c-empty', 'docs/evidence/2026-11-28-m5-sitting-c-torn']);
  assert.deepEqual(Object.fromEntries(last.skipped.map(s => [s.dir.slice('docs/evidence/'.length), s.why])), {
    '2026-11-28-m5-sitting-c-empty': 'its records could not be read: it holds no cell record',
    '2026-11-28-m5-sitting-c-torn': 'its records could not be read: 1 record(s) could not be parsed'});
});

test('jobs-check with no base reads the last judged sitting C\'s build from the committed evidence', () => {
  const cli = (...args) => spawnSync(process.execPath, ['scripts/hosted-sittings.mjs', ...args], {encoding: 'utf8'});
  const root = fs.mkdtempSync(join(tmpdir(), 'split-last-')), out = join(root, 'jobs.json');
  try {
    // The newest committed sitting C is whichever was committed last, so it is read here, not named (the newest date,
    // then the largest run id its jobs' records name): its own run jobs, checked against it, are the same build.
    // The run jobs' artifacts sit under `jobs/` or, as downloaded whole, under `run-<id>/`: the script reads either
    // (lastJudgedOf, whatever the layout).
    const holderOf = d => ['jobs', ...(fs.existsSync(d) ? fs.readdirSync(d).filter(n => /^run-\d+$/.test(n)) : [])].map(n => `${d}/${n}`).find(h => fs.existsSync(h));
    const runIdOf = d => { const h = holderOf(`docs/evidence/${d}`); return Math.max(-1, ...(h ? fs.readdirSync(h) : [])
      .map(n => `${h}/${n}/sitting/cua`).filter(c => fs.existsSync(c))
      .map(c => Number(JSON.parse(fs.readFileSync(`${c}/${fs.readdirSync(c)[0]}/result.json`, 'utf8')).meta?.runner?.run?.id ?? -1))); };
    const dated = fs.readdirSync('docs/evidence').filter(d => /^\d{4}-\d{2}-\d{2}-m5-sitting-c-/.test(d)).sort();
    const day = dated.at(-1).slice(0, 10);
    const newest = `docs/evidence/${dated.filter(d => d.startsWith(day)).sort((a, b) => runIdOf(b) - runIdOf(a))[0]}`;
    // Each run's latest attempt, as the judge takes it (m5-sitting-c-run-<run>-<attempt>): an earlier one that stopped is
    // kept in the evidence but never handed to jobs-check.
    const latest = new Map(), holder = holderOf(newest);
    for (const n of fs.readdirSync(holder)) {
      const [, run, attempt] = /^m5-sitting-c-run-(\d+)-(\d+)$/.exec(n) ?? [];
      if (run && Number(attempt) > (latest.get(run)?.attempt ?? 0)) latest.set(run, {attempt: Number(attempt), name: n});
    }
    const jobs = [...latest.values()].map(l => l.name).sort().map(n => `${holder}/${n}/sitting`).filter(d => fs.existsSync(`${d}/cua`));
    const r = cli('jobs-check', '--jobs', jobs.join(','), '--out', out);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const {lastJudged} = JSON.parse(fs.readFileSync(out, 'utf8'));
    const lane = JSON.parse(fs.readFileSync(`${jobs[0]}/cua/${fs.readdirSync(`${jobs[0]}/cua`)[0]}/result.json`, 'utf8')).lanes[0];
    assert.deepEqual([lastJudged.dir, lastJudged.cua, lastJudged.same], [newest, [`${lane.version} build ${lane.build}`], true]);
    assert.ok(/^[0-9a-f]{64}$/.test(lane.build));
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

test('the workflow takes a filter with no base_run_id as a proof run (ruling 1248): the run jobs never refuse it, and the judge gets no base', () => {
  const workflow = WORKFLOW();
  assert.doesNotMatch(workflow, /a filter needs base_run_id/);
  assert.match(workflow, /base_run_id:\n\s+description: "[^"]*empty with a filter: a proof run \(ruling 1248\)/);
  assert.match(workflow, /\[ -n "\$\{M5_BASE:-\}" \] && flags\+=\(--base "\$M5_BASE" --base-run-id "\$M5_BASE_RUN_ID"\)\n\s+\[ -n "\$FILTER" \] && flags\+=\(--only "\$FILTER"\)/);
});

// Ruling 1282 (2) and 1284 (#612): for a lane that stopped, the run-job section says that a capture exists, where it
// was taken, its file and what it could not parse, and the put-back's scenes-down per app, and sets the call the lane
// gave up on beside its peers of the same run and cell: the vendor's same call, and cua's own other samples of it across
// the run's complete records of that cell (the review's Important 5). A late answer is its engine's outcome (an envelope
// that succeeded with timeoutReached is that error), its time approximate when it is. A cua call is cua's finding citing
// #612 when it lasted at least 90% of the 122 s request bound, by the engine's own request time or the call's own
// duration (ruling 1290); a scene bind's, whose own cell may spend that long, only on the engine's word. Recorded, never
// judged.
test('the run jobs: a stopped lane\'s capture, its scenes-down per app, its stalled call beside the same cell\'s peers; the engine\'s own deadline is cua\'s #612 finding', () => {
  const restore = 'method textedit/frontmost/setValue.document act';
  const j = job('/j/1', {cells: ['matrix', 'speed-extra']});
  const lane = (engine, cell) => j.results.find(r => r.result.lanes[0].engine === engine && r.result.cell === cell).result;
  for (const r of j.results) r.result.complete = true;
  lane('vendor', 'speed-extra').meta.callTimes = {[restore]: [800, 820, 900]};
  // The matrix cell's same label is another cell's call: never a speed-extra call's peer.
  lane('vendor', 'matrix').meta.callTimes = {[restore]: [90_000]};
  lane('cua', 'matrix').meta.callTimes = {[restore]: [95_000], 'method chrome/frontmost/typeText.replace act': [125_000, 2_000]};
  lane('cua', 'matrix').meta.slowCalls = [{label: 'method chrome/frontmost/typeText.replace act', sample: 3, ms: 125_000, engineMs: 118_400, errorName: null},
    {label: 'bind:chrome', sample: 1, ms: 119_000, engineMs: null, errorName: null}];
  // Another complete cua speed-extra record of the same run: its samples are the stopped one's peers too.
  j.results.push({result: {...structuredClone(lane('cua', 'speed-extra')), meta: {...structuredClone(lane('cua', 'speed-extra').meta), callTimes: {[restore]: [740]}}}});
  Object.assign(lane('cua', 'speed-extra'), {complete: false, putBack: {ok: true, steps: {'scenes-down': {ok: true, down: true, scenes: [
    {scene: 'textedit', down: true, stopped: 0, remaining: 0, skipped: 'gone or no longer the run\'s launch'}, {scene: 'chrome', down: true, stopped: 1, remaining: 0}]}}}});
  Object.assign(lane('cua', 'speed-extra').meta, {callTimes: {[restore]: [700, 760]},
    stopCapture: {captured: true, where: 'lane timeout', file: 'stop-capture.json', processes: [{role: 'serve'}, {role: 'engine'}], reports: 1, unparsed: {'sample: no call graph': 1}, refusedHere: {'gate: refused': 2},
      inFlight: {label: restore, sample: 2, sentAt: '2026-11-28T21:15:04.000Z', limitMs: 197_000, answered: true, answeredAt: '2026-11-28T21:18:40.000Z', durationMs: 216_000,
        answer: {transport: 'ok', isError: false, errorName: 'timeoutReached', engineMs: null}, when: 'after', approximate: true}}});
  const check = jobsCheck([j]);
  assert.deepEqual(check.refused, []);
  const text = renderJobs(check).join('\n');
  assert.match(text, /^### Stopped lanes \(ruling 1282 \(2\): recorded, never judged\)$/m);
  assert.match(text, /^- \/j\/1 cua run 1 \(speed-extra\): captured at the lane timeout: stop-capture\.json; 2 process\(es\) sampled, 1 report\(s\); unparsed: sample: no call graph 1, gate: refused \(here\) 2$/m);
  assert.match(text, /^  - in flight: method textedit\/frontmost\/setValue\.document act \(sample 2\), sent 2026-11-28T21:15:04\.000Z, answered after approximately 216\.0 s \(timeoutReached\), after the capture \(its time approximate: the run's device steps held the controller\), past the lane's limit \(197 s\); \*\*cua finding \(#612\)\*\*: the call's own duration 216\.0 s with the engine's timeoutReached: at least 90% of its 122 s request bound; the vendor's same call in run 1 \(speed-extra\): median 820 ms \(n = 3\); cua's other samples in run 1 \(speed-extra\): median 740 ms \(n = 3\)$/m);
  assert.match(text, /^  - scenes-down: textedit down \(gone or no longer the run's launch\), chrome down \(1 stopped\)$/m);
  assert.match(text, /^- \*\*cua finding \(#612\)\*\*: \/j\/1 cua run 1 \(matrix\): method chrome\/frontmost\/typeText\.replace act \(sample 3\) lasted near its request bound: the engine's own request time 118\.4 s: at least 90% of its 122 s request bound, though within the lane's limit; the call's wall time 125\.0 s; the vendor's same call in run 1 \(matrix\): none recorded; cua's other samples in run 1 \(matrix\): median 2000 ms \(n = 1\) \(a report line, not a judged cell\)$/m);
  // A scene bind slow by its wall time alone is no finding: its own cell may spend that long without the engine.
  assert.doesNotMatch(text, /bind:chrome/);
  // A late answer is the finding by the same predicate, ok envelope or not: past the lane's limit, its own duration is
  // always past 90% of the request bound, whatever its last engine request took; a scene bind's only on the engine's word.
  const inFlight = lane('cua', 'speed-extra').meta.stopCapture.inFlight;
  inFlight.answer = {transport: 'ok', isError: false, errorName: null, engineMs: 118_400};
  assert.match(renderJobs(jobsCheck([j])).join('\n'), /answered after approximately 216\.0 s \(ok\), after the capture .*; \*\*cua finding \(#612\)\*\*: the engine's own request time 118\.4 s: at least 90% of its 122 s request bound;/);
  inFlight.answer = {transport: 'ok', isError: false, errorName: null, engineMs: 4_000};
  assert.match(renderJobs(jobsCheck([j])).join('\n'), /\*\*cua finding \(#612\)\*\*: the call's own duration 216\.0 s, its last engine request 4\.0 s: at least 90% of its 122 s request bound;/);
  inFlight.label = 'bind:textedit';
  assert.doesNotMatch(renderJobs(jobsCheck([j])).join('\n'), /in flight: .*#612/);
  inFlight.label = 'lane first cell';
  assert.doesNotMatch(renderJobs(jobsCheck([j])).join('\n'), /in flight: .*#612/);
  inFlight.label = restore;
  // A lane that completed, with no slow call: nothing of either, and #612's clean run said, with the attempt it rests on.
  const clean = renderJobs(jobsCheck([scheduledJob('/j/2')])).join('\n');
  assert.doesNotMatch(clean, /Stopped lanes|cua finding/);
  assert.match(clean, /^#612 \(ruling 1284\): no recorded #612 finding \(no lane stopped, and no recorded cua call at its engine's deadline; a cell records its last engine request's time alone\) in the attempts judged here, each run's latest available artifact; every job at its first attempt\.$/m);
  const rerun = jobsCheck([scheduledJob('/j/2')]);
  rerun.jobs[0].attempt = 2;
  assert.match(renderJobs(rerun).join('\n'), /each run's latest available artifact; rerun, their earlier attempts not read here: \/j\/2 \(attempt 2\)\.$/m);
  assert.doesNotMatch(text, /^#612 \(ruling 1284\)/m);
});

// A job whose sitting report scheduled its matrix lanes, each with a complete record (the clean line's ground).
const scheduledJob = (dir, o = {}) => {
  const j = job(dir, {...o, report: {steps: [{id: 'witness-tap', status: 'PASS'}, {id: 'matrix-vendor-1', status: 'PASS'}, {id: 'matrix-cua-1', status: 'PASS'}]}});
  for (const r of j.results) r.result.complete = true;
  return j;
};

// The review of 5129cf3e8, Important 2 and 3: the clean line only where every scheduled lane has an admitted, complete
// record and the judge refused nothing; else why it is not stated. Never "no call reached its deadline": a cell records
// its last engine request's time alone.
test('#612\'s clean line is not stated beside a missing lane, a dropped record or a refused job', () => {
  const lanes = text => text.split('\n').filter(l => l.startsWith('#612 (ruling 1284)'));
  // matrix-cua-1 wrote no record: the step FAIL, the record absent.
  const noRecord = scheduledJob('/j/1');
  noRecord.report.steps[2] = {id: 'matrix-cua-1', status: 'FAIL', reason: 'runtime error: no record at /x (exit 1)'};
  noRecord.results = noRecord.results.filter(r => r.result.lanes[0].engine !== 'cua');
  const refused = renderJobs(jobsCheck([noRecord])).join('\n');
  assert.match(refused, /^Refused to judge:/m);
  assert.deepEqual(lanes(refused), ['#612 (ruling 1284): no clean run stated: the judge refused these jobs.']);
  // A record the artifact reader dropped (the step passed, its record unread): refused (scalpel-4#6, below), not clean.
  const dropped = scheduledJob('/j/1');
  dropped.results = dropped.results.filter(r => r.result.lanes[0].engine !== 'vendor');
  assert.deepEqual(lanes(renderJobs(jobsCheck([dropped])).join('\n')), ['#612 (ruling 1284): no clean run stated: the judge refused these jobs.']);
  // An incomplete record is no complete one.
  const incomplete = scheduledJob('/j/1');
  incomplete.results[0].result.complete = false;
  assert.ok(!/no recorded #612 finding/.test(renderJobs(jobsCheck([incomplete])).join('\n')));
  // A job that scheduled no lane proves nothing.
  assert.deepEqual(lanes(renderJobs(jobsCheck([job('/j/1')])).join('\n')), ['#612 (ruling 1284): no clean run stated: a job scheduled no lane.']);
  assert.doesNotMatch(renderJobs(jobsCheck([scheduledJob('/j/1')])).join('\n'), /no cua call reached/);
});

// Ruling 1290: #612's finding is a call that lasted at least 90% of the 122 s request bound, by the engine's own request
// time or by the call's own duration, with or without timeoutReached or an engine time: past that the client has all
// but given up on the engine. An expected refusal is not exempt, and a timeoutReached well inside the bound is none:
// 46204340204's windowless getAXState on Finder, the engine's designed 5 s wait for a window, refused as the cell
// expects and recorded as a slow call. A scene bind (BIND_MS, its own cell's launch and window polling) is the finding
// only on the engine's word. A timed call the run's record did not list as slow (meta.callTimes) is read as well.
test('#612\'s finding keys on the call\'s duration against the 122 s request bound, never on timeoutReached alone', () => {
  const withSlow = (j, slowCalls, callTimes = null) => {
    for (const r of j.results) if (r.result.lanes[0].engine === 'cua') Object.assign(r.result.meta, {slowCalls, ...(callTimes ? {callTimes} : {})});
    return jobsCheck([j]);
  };
  const slowOf = (slowCalls, callTimes) => withSlow(scheduledJob('/j/1'), slowCalls, callTimes).jobs[0].slow.map(c => c.label);
  const noWindow = {label: 'method windowless/background/getAXState.noWindow@finder act', sample: 2, ms: 5120, engineMs: null, errorName: 'timeoutReached'};
  assert.deepEqual(slowOf([noWindow]), []);
  assert.deepEqual(slowOf([{...noWindow, engineMs: 5_000}]), []);
  // At or above 0.9 x 122 s, with or without timeoutReached or an engine time, an expected refusal or not.
  assert.deepEqual(slowOf([{...noWindow, label: 'a', engineMs: 109_800}, {...noWindow, label: 'b', engineMs: 110_000, errorName: null},
    {...noWindow, label: 'c', ms: 110_000}, {...noWindow, label: 'd', engineMs: 109_700}, {...noWindow, label: 'e', ms: 150_000, errorName: null},
    {...noWindow, label: 'f', ms: 109_700, errorName: null}]), ['a', 'b', 'c', 'e']);
  // A scene bind's own duration is no finding without the engine's word; with it, it is.
  assert.deepEqual(slowOf([{label: 'bind:chrome', sample: 1, ms: 119_000, engineMs: null, errorName: null},
    {label: 'bind:textedit', sample: 1, ms: 119_000, engineMs: null, errorName: 'timeoutReached'}, {label: 'bind:electron', sample: 1, ms: 5_000, engineMs: 115_000, errorName: null}]),
  ['bind:textedit', 'bind:electron']);
  // A timed call the record did not list: its duration alone, under its label, in call order; a listed one not twice.
  const timed = withSlow(scheduledJob('/j/1'), [{...noWindow, label: 'g', ms: 111_000}], {g: [111_000], h: [900, 112_000], 'bind:finder': [118_000]}).jobs[0].slow;
  assert.deepEqual(timed.map(c => [c.label, c.sample, c.call ?? null]), [['g', 2, null], ['h', null, 2]]);
  // A listed call claims one timing of its label and duration: a second call of the same time is its own finding.
  const twice = withSlow(scheduledJob('/j/1'), [{...noWindow, label: 'g', ms: 111_000}], {g: [111_000, 111_000]}).jobs[0].slow;
  assert.deepEqual(twice.map(c => [c.label, c.sample, c.call ?? null]), [['g', 2, null], ['g', null, 2]]);
  // The lane's first cell (BIND_MS, the serve's start) is a harness step like a bind: its duration alone is none.
  assert.deepEqual(slowOf([{label: 'lane first cell', sample: 1, ms: 119_000, engineMs: null, errorName: null}]), []);
  assert.match(renderJobs(withSlow(scheduledJob('/j/1'), [], {h: [900, 112_000]})).join('\n'),
    /^- \*\*cua finding \(#612\)\*\*: \/j\/1 cua run 1 \(matrix\): h \(call 2 under its label\) lasted near its request bound: the call's own duration 112\.0 s, no engine time recorded: at least 90% of its 122 s request bound, though within the lane's limit;/m);
  // The windowless refusal leaves the clean line stated.
  const text = renderJobs(withSlow(scheduledJob('/j/1'), [noWindow])).join('\n');
  assert.match(text, /^#612 \(ruling 1284\): no recorded #612 finding/m);
  assert.doesNotMatch(text, /cua finding \(#612\)/);
});
