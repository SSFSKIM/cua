// Ruling 1228 (F): the three speed ops the full sitting C missed (electron and TextEdit paste.replace, TextEdit
// typeText.replace) may be re-timed in a run job, behind a flag off by default: `--samples` more samples of each on both
// lanes, each case run on its own prepare as the full run runs it (TextEdit's document written back whole between
// samples, unrecorded), recorded as the run's extra speed samples (cell speed-extra). Ruling 1232: the judge judges those
// three ops on the extra samples alone (never pooled), the base's beside them for reference, each the owner's whatever its
// numbers; the base's most narrowly passing ops the cell can host are re-timed beside them as controls, reported and
// never judged. Without the extra samples nothing changes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cellResult, validateCellResult, writeCellResult} from '../../scripts/native-matrix/cell-result.mjs';
import {manifestOf} from '../../scripts/native-matrix/manifest.mjs';
import {MATRIX_CELLS} from '../../scripts/native-matrix/registry.mjs';
import {planOf, SPEED_CONTROL_IDS, SPEED_EXTRA_IDS} from '../../scripts/native-matrix/run.mjs';
import {judge, readResults, renderSummary} from '../../scripts/native-matrix/summary.mjs';
import {runWith} from './run-doubles.mjs';

// Ruling 1278 (c): Chrome's typeText.replace, which the full split on 0.3.3 missed on p95 alone, with them. Ruling 1292:
// TextEdit's getAXState and getScreenshot (the scene's speed ops, not method timings) and its pressKey.selectAll, and
// Chrome's pressKey.tab, the rows 46204340204 ran slower, re-measured at n = 30 beside them.
const IDS = ['chrome/method.pressKey.tab', 'chrome/method.typeText.replace', 'electron/method.paste.replace', 'textedit/getAXState', 'textedit/getScreenshot',
  'textedit/method.paste.replace', 'textedit/method.pressKey.selectAll', 'textedit/method.typeText.replace'];
// Ruling 1232's controls: the base's most narrowly passing method timings on a scene the cell can bring up.
const CONTROLS = ['chrome/method.paste.replace', 'electron/method.pressKey.tab', 'textedit/method.getAXState.tree'];

test('the speed-extra cell times its ops (method timings and TextEdit\'s speed ops) and their controls, --samples each, and is never the full plan', () => {
  assert.deepEqual([...SPEED_EXTRA_IDS].sort(), IDS);
  assert.deepEqual([...SPEED_CONTROL_IDS].sort(), CONTROLS);
  assert.ok(MATRIX_CELLS['speed-extra']);
  const plan = planOf('speed-extra');
  assert.equal(plan.id, 'speed-extra');
  assert.deepEqual([...plan.frontmost].sort(), ['chrome', 'electron', 'textedit']);
  assert.deepEqual(manifestOf({run: 2, samples: 3}, plan).map(r => `${r.id}#${r.sample}`).sort(), [...IDS, ...CONTROLS].flatMap(id => [1, 2, 3].map(s => `${id}#${s}`)).sort());
  assert.equal(planOf('matrix').speedExtra, undefined, 'the full matrix is unchanged');
});

test('a speed-extra run records each op\'s samples on its own prepare, TextEdit\'s document written back between samples', async () => {
  const calls = [];
  const {result} = await runWith({plan: planOf('speed-extra'), cellName: 'speed-extra', calls});
  // Ruling 1293: the record names the rule it is judged by; a matrix run's does not.
  assert.equal(result.meta.speedExtraJudge, 'n30');
  assert.equal((await runWith({plan: planOf('method', {scene: 'textedit'})})).result.meta.speedExtraJudge, undefined);
  assert.deepEqual(result.rows.map(r => `${r.section} ${r.id}#${r.sample}`).sort(), [...IDS, ...CONTROLS].flatMap(id => [1, 2].map(s => `speed ${id}#${s}`)).sort());
  assert.deepEqual(validateCellResult(result), []);
  // TextEdit's speed ops as the full run times them: its own observation cells, each sample measured, before its cases.
  const ops = result.rows.filter(r => ['textedit/getAXState', 'textedit/getScreenshot'].includes(r.id));
  assert.ok(ops.every(r => r.ok === true && Number.isFinite(r.inCellMs) && r.scene === 'textedit'), JSON.stringify(ops[0]));
  const index = id => result.rows.findIndex(r => r.id === id);
  assert.ok(index('textedit/getAXState') < index('textedit/getScreenshot') && index('textedit/getScreenshot') < index('textedit/method.getAXState.tree'), 'the ops series, then the cases');
  assert.equal(result.meta.planId, 'speed-extra');
  // TextEdit's two cases, then its document's whole write, once per sample.
  const writes = calls.filter(c => c.code.includes('cua matrix set')).length;
  assert.equal(writes, 2);
});

// Three full runs a side, every speed sample `ms`; the speed-extra results of `extra` runs beside them.
const OS = {name: 'macOS', version: '26.0', build: '25A354'};
const FRONT_KEY = {apps: ['com.app'], activate: {app: 'com.app', front: true, key: true}, before: {front: 'com.app', key: 'com.app'}, after: {front: 'com.app', key: 'com.app'}};
const full = (engine, run, ms) => cellResult({cell: 'matrix', device: 'mini', started: '2026-11-27T00:00:00Z', lanes: [{host: engine, engine, build: `b-${engine}`, version: 'v'}], complete: true,
  rows: manifestOf({run, samples: 2}).filter(r => r.section === 'speed').map(({section, id, sample}) => ({section, id, engine, sample, ok: true, inCellMs: ms})),
  meta: {run, samples: 2, sitting: 's1', commit: 'c', os: OS, planId: 'full', nativeEngine: {approved: {build: 'a'.repeat(64)}}}});
const extra = (engine, run, ms, n = 10, ids = IDS) => cellResult({cell: 'speed-extra', device: 'mini', started: '2026-11-27T00:00:00Z', lanes: [{host: engine, engine, build: `b-${engine}`, version: 'v'}], complete: true,
  rows: ids.flatMap(id => Array.from({length: n}, (_, i) => ({section: 'speed', id, engine, sample: i + 1, ok: true, inCellMs: typeof ms === 'function' ? ms(id, i + 1) : ms}))),
  meta: {run, samples: n, sitting: 's1', commit: 'c', os: OS, planId: 'speed-extra'}});
function judgedWith(extras, fullOf = full, {acceptedMisses = []} = {}) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'speed-extra-'));
  try {
    for (let n = 1; n <= 3; n++) for (const engine of ['vendor', 'cua']) writeCellResult(join(dir, engine, `run-${n}`), fullOf(engine, n, 40));
    extras.forEach((r, i) => writeCellResult(join(dir, 'speed-extra', `x-${i}`), r));
    const {results, problems} = readResults([dir]);
    return judge(results, problems, {departures: [], acceptedMisses});
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}

// Each of the three runs' extra samples on both lanes: the vendor's at `vendorMs`, cua's at `cuaMs`.
const everyRun = (vendorMs, cuaMs, ids = IDS) => [1, 2, 3].flatMap(run => [extra('vendor', run, vendorMs, 10, ids), extra('cua', run, cuaMs, 10, ids)]);

test('ruling 1232: the re-measured ops are judged on the re-measurement alone, n = 30 a side, the base shown beside it, a pass read as one on re-measurement', () => {
  const before = judgedWith([]);
  const after = judgedWith(everyRun(100, 40));
  for (const id of IDS) {
    const s = after.speed.find(x => x.id === id), base = before.speed.find(x => x.id === id);
    // The re-measurement alone: 30 samples a side, never the base's 3 pooled in.
    assert.deepEqual([s.beat, s.vendor.n, s.cua.n, s.vendor.median, s.cua.median], [true, 30, 30, 100, 40], id);
    assert.deepEqual(s.remeasured, {runs: [1, 2, 3], vendor: 30, cua: 30, need: {runs: 3, samples: 10}, short: []}, id);
    assert.deepEqual([s.base.vendor, s.base.cua, s.base.deltaPct, s.base.beat], [base.vendor, base.cua, base.deltaPct, false], id);
    assert.equal(after.cells.find(c => c.section === 'speed' && c.id === id).verdict, 'beat-remeasured', id);
  }
  assert.deepEqual(after.speed.filter(s => !IDS.includes(s.id)), before.speed.filter(s => !IDS.includes(s.id)), 'every other op judged as before');
  const text = renderSummary(after);
  assert.match(text, /^\| method\.paste\.replace \| 100\.0 \| 100\.0 \| 40\.0 \| 40\.0 \| -60% \| passes on re-measurement \|$/m);
  assert.doesNotMatch(text, /pooled with/);
  // The asymmetry, said plainly, and each re-measured op's base beside it.
  assert.match(text, /^8 ops were re-measured, at n = 30 a side \(the speed-extra cell, 10 samples a lane in each of runs 1, 2, 3\), and are judged on the re-measurement alone \(in the base, 8 of them missed the beat\); the other \d+ ops \(\d+ of them beating the vendor\) rest on the full runs' samples, n = 6 or 3 a side\. The base's samples are shown beside each re-measured op for reference, never pooled; a pass on re-measurement counts as a pass, and any other re-measured op stays the owner's unless it is an accepted miss \(rulings 1232, 1240\)\.$/m);
  assert.match(text, /^- method\.typeText\.replace: re-measured, n = 30 a side \(runs 1, 2, 3\); the base for reference \(n = 3 a side\): vendor median 40\.0, p95 40\.0; cua median 40\.0, p95 40\.0; change 0%; it missed the beat there$/m);
  assert.match(text, /^- \*\*Speed\*\*: \d+ of \d+ measured ops beat the vendor by at least 10% with p95 not worse, 8 of them on re-measurement \(ruling 1240\); \d+ missed \(the owner's fork\), /m);
});

// Ruling 1292: TextEdit's getAXState and getScreenshot are the scene's speed ops (`textedit/<op>`, the full run's
// SPEED_OPS samples), not method timings: judged on their re-measurement under ruling 1280's rule as the method timings
// are, exactly samples 1 to 10 a lane in each of the three runs, n = 30 a side.
test('TextEdit\'s speed ops are judged on their re-measurement at n = 30, the full runs\' samples beside them; short of the plan, not qualified', () => {
  const after = judgedWith(everyRun(100, 40));
  for (const id of ['textedit/getAXState', 'textedit/getScreenshot']) {
    const s = after.speed.find(x => x.id === id);
    assert.deepEqual([s.op, s.beat, s.vendor.n, s.cua.n, s.base.vendor.n, s.remeasured.need], [id.slice('textedit/'.length), true, 30, 30, 6, {runs: 3, samples: 10}], id);
  }
  const short = judgedWith([1, 2, 3].flatMap(run => [extra('vendor', run, 100), extra('cua', run, 40, run === 3 ? 9 : 10)]));
  assert.deepEqual(short.speed.find(x => x.id === 'textedit/getScreenshot').remeasured.short, [{run: 3, vendor: 10, cua: 9, off: ['cua']}]);
  assert.equal(short.speed.find(x => x.id === 'textedit/getScreenshot').beat, null);
});

// Whole-branch review (scalpel-4#4): a hosted run's speed sample needs its front/key readings (front-key.mjs
// frontKeyCause), the re-measurement's as the full runs': its rows carry their run's hosted mark, so a hosted
// re-measurement without readings has no usable sample and does not qualify.
test('a hosted re-measurement without front/key readings does not qualify; with them it does', () => {
  const hosted = (r, readings) => ({...r, meta: {...r.meta, hosted: true}, rows: r.rows.map(row => ({...row, ...(readings ? {frontKey: FRONT_KEY} : {})}))});
  const bare = judgedWith(everyRun(100, 40).map(r => hosted(r, false)));
  for (const id of IDS) assert.deepEqual([bare.speed.find(x => x.id === id).beat, bare.speed.find(x => x.id === id).remeasured.cua], [null, 0], id);
  const read = judgedWith(everyRun(100, 40).map(r => hosted(r, true)));
  for (const id of IDS) assert.equal(read.speed.find(x => x.id === id).beat, true, id);
});

// The split judge's compare reads its one combined dir (../hosted-sittings/plan.mjs: `compare <out>/combined`): the
// speed-extra records under it among the rest, as summary reads them.
test('compare over one combined dir reads the speed-extra records beneath it: the re-measured ops judged on their re-measurement', async () => {
  const {main} = await import('../../scripts/native-matrix.mjs');
  const dir = fs.mkdtempSync(join(tmpdir(), 'speed-extra-compare-'));
  try {
    for (let n = 1; n <= 3; n++) for (const engine of ['vendor', 'cua']) writeCellResult(join(dir, engine, `run-${n}`), full(engine, n, 40));
    everyRun(100, 40).forEach(r => writeCellResult(join(dir, 'speed-extra', r.lanes[0].engine, `run-${r.meta.run}`), r));
    const lines = [], out = join(dir, 'comparison.md');
    await main(['compare', dir, '--out', out], {log: line => lines.push(line)});
    assert.ok(lines.some(l => /^VERDICT: /.test(l)), lines.join('\n'));
    for (const id of IDS) assert.ok(!lines.some(l => l.startsWith(`  owner: speed: ${id}`)), `${id}\n${lines.join('\n')}`);
    assert.match(fs.readFileSync(out, 'utf8'), /passes on re-measurement/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('ruling 1232, as 1240 settles it: a pass on re-measurement counts as a pass; any other re-measured op is the owner\'s whatever its numbers', () => {
  const passed = judgedWith(everyRun(100, 40));
  assert.deepEqual(passed.owner.filter(o => IDS.some(id => o.includes(id))), [], 'a pass on re-measurement is no owner\'s fork (ruling 1240)');
  const missed = judgedWith(everyRun(40, 40));
  for (const id of IDS) {
    assert.equal(missed.speed.find(s => s.id === id).beat, false, id);
    assert.ok(missed.owner.some(o => o.startsWith(`speed: ${id} missed the 10% beat on re-measurement (`)), id);
  }
  assert.match(renderSummary(missed), /^\| method\.paste\.replace \| 40\.0 \| 40\.0 \| 40\.0 \| 40\.0 \| 0% \| \*\*no\*\* on re-measurement \|$/m);
  // Fewer runs re-measured than the rule asks: not qualified, NO VERDICT by cell, still the owner's.
  const short = judgedWith([extra('vendor', 2, 100), extra('cua', 2, 40)]);
  for (const id of IDS) {
    const s = short.speed.find(x => x.id === id);
    assert.deepEqual([s.beat, s.remeasured.runs], [null, [2]], id);
    assert.ok(short.owner.some(o => o.startsWith(`speed: ${id} not qualified on re-measurement (`)), id);
  }
  assert.ok(short.missing.some(m => /cell\(s\) do not qualify/.test(m)));
});

test('ruling 1232: the controls are re-measured and reported beside their base, never judged on it', () => {
  const before = judgedWith([]);
  const after = judgedWith(everyRun(id => (CONTROLS.includes(id) ? 50 : 100), 40, [...IDS, ...CONTROLS]));
  assert.deepEqual(after.speed.filter(s => !IDS.includes(s.id)), before.speed.filter(s => !IDS.includes(s.id)), 'a control\'s speed entry is the base\'s, untouched');
  assert.deepEqual(after.speedControls.map(c => [c.id, c.vendor.n, c.cua.n, c.vendor.median, c.cua.median, c.base.vendor.median]), CONTROLS.map(id => [id, 30, 30, 50, 40, 40]));
  assert.ok(after.speedControls.every(c => c.beat === undefined), 'no control carries a beat');
  assert.ok(!after.owner.some(o => CONTROLS.some(id => o.includes(id) && o.includes('re-measurement'))), after.owner.join('\n'));
  const text = renderSummary(after);
  assert.match(text, /^### Controls \(re-measured, not judged; ruling 1232\)$/m);
  assert.match(text, /^\| chrome\/method\.paste\.replace \| 50\.0 \| 50\.0 \| 40\.0 \| 40\.0 \| -20% \| 40\.0 \| 40\.0 \| 0% \|$/m);
});

test('without extra samples the speed verdict and the report are as they were', () => {
  const before = judgedWith([]);
  for (const id of IDS) assert.equal(before.speed.find(s => s.id === id).beat, false, id);
  assert.ok(before.speed.every(s => s.remeasured === undefined && s.base === undefined));
  assert.deepEqual(before.speedControls, []);
  assert.ok(before.owner.some(o => o.startsWith(`speed: ${IDS[0]} missed the 10% beat (`)));
  const text = renderSummary(before);
  assert.doesNotMatch(text, /re-measure|Controls/);
  // One lane's extra samples alone are no pair: nothing re-measured.
  const lone = judgedWith([extra('vendor', 2, 100)]);
  for (const id of IDS) assert.equal(lone.speed.find(s => s.id === id).remeasured, undefined, id);
  // Split review: taken only as the judge takes a full run's samples: each lane attesting its own side, and the run's
  // full pair one proof (pairable).
  const fallback = {...extra('cua', 2, 40), lanes: [{host: 'cua', engine: 'vendor', build: 'b-vendor', version: 'v'}]};
  for (const id of IDS) assert.equal(judgedWith([extra('vendor', 2, 100), fallback]).speed.find(s => s.id === id).remeasured, undefined, id);
  const torn = (engine, run, ms) => (engine === 'cua' && run === 2 ? {...full(engine, run, ms), meta: {...full(engine, run, ms).meta, commit: 'other'}} : full(engine, run, ms));
  for (const id of IDS) assert.equal(judgedWith([extra('vendor', 2, 100), extra('cua', 2, 40)], torn).speed.find(s => s.id === id).remeasured, undefined, id);
});

// Ruling 1240: the owner accepted textedit/method.typeText.replace's miss, #593. A declaration (departures.json's
// acceptedMisses: section speed, the id, its ticket and its ruling) keeps the op judged and shown with its numbers, reads
// "accepted miss", blocks nothing and leaves the owner's list; an entry that names no speed row or cites no ticket or
// ruling applies to nothing and is itself blocking. Ruling 1308: every entry states what the owner accepted with the
// numbers of each sitting that measured the row (`history`, shown and validated, never judged) and the re-measurement
// that is its record (`record`, per run). A later re-measurement keeps the acceptance while cua is worse than the vendor
// by no more than the record's own run-to-run spread on both median and p95: cua_k/vendor_k - 1 <= max_r - min_r of the
// record's per-run ratios. A full run's n = 3 miss is not held to it. This record's runs: median ratios 0.75, 1.25, 1
// and p95 ratios 1, 1.5, 1, so each spread is 0.5 and each margin 1.5.
const RECORD = {ruling: '1308', run: '46290854952', evidence: 'docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303', runs: [
  {run: 1, n: 10, cua: {median: 75, p95: 100}, vendor: {median: 100, p95: 100}},
  {run: 2, n: 10, cua: {median: 125, p95: 150}, vendor: {median: 100, p95: 100}},
  {run: 3, n: 10, cua: {median: 100, p95: 100}, vendor: {median: 100, p95: 100}}]};
const HISTORY = [
  {run: '46165236186', evidence: 'docs/evidence/2026-11-28-m5-sitting-c-full-0.3.3', n: 3, form: 'full', cua: {median: 187.5, p95: 376.8}, vendor: {median: 328.2, p95: 335.6}, verdict: 'accepted miss (#593, ruling 1240)', precision: 'as printed'},
  {run: '46183449035', evidence: 'docs/evidence/2026-11-28-m5-sitting-c-1278d', n: 30, form: 're-measure', cua: {median: 235.187, p95: 300.355}, vendor: {median: 275.644, p95: 321.18}, verdict: 'passes on re-measurement', precision: 'exact'}];
const ACCEPTED = {section: 'speed', id: 'textedit/method.typeText.replace', ticket: '#593', ruling: '1240', record: RECORD, history: HISTORY};
// Ruling 1309's hold (an entry kept, validated and applied to nothing).
const HELD = {ruling: '1309', why: 'held until the owner answers ruling 1308\'s question on the five near-parity rows'};
// The history as the report shows it, under an accepted miss or a held row's owner line.
const HISTORY_SHOWN = /\n {2}- history \(ruling 1308; shown, never judged\), median\/p95 ms:\n {4}- 46165236186, full, n = 3: cua 187\.5\/376\.8, vendor 328\.2\/335\.6: accepted miss \(#593, ruling 1240\)\n {4}- 46183449035, re-measure, n = 30: cua 235\.2\/300\.4, vendor 275\.6\/321\.2: passes on re-measurement\n/;
test('ruling 1240: an accepted miss is judged and shown with its numbers, read as accepted, off the owner\'s list and not blocking', () => {
  // On re-measurement: the other two pass, typeText.replace misses.
  const ms = id => (id === ACCEPTED.id ? 40 : 100);
  const plain = judgedWith(everyRun(ms, 40));
  const j = judgedWith(everyRun(ms, 40), full, {acceptedMisses: [ACCEPTED]});
  const s = j.speed.find(x => x.id === ACCEPTED.id);
  assert.deepEqual([s.beat, s.accepted, s.vendor.n, s.cua.n], [false, {ticket: '#593', ruling: '1240'}, 30, 30]);
  assert.equal(j.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'accepted-miss');
  assert.equal(plain.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'missed-remeasured');
  assert.ok(plain.owner.some(o => o.startsWith(`speed: ${ACCEPTED.id} missed the 10% beat on re-measurement (`)), plain.owner.join('\n'));
  assert.deepEqual(j.owner.filter(o => o.includes(ACCEPTED.id)), []);
  assert.deepEqual(j.blocking, plain.blocking);
  assert.deepEqual(j.acceptedMisses, [{section: 'speed', id: ACCEPTED.id, ticket: '#593', ruling: '1240', vendor: s.vendor, cua: s.cua, deltaPct: s.deltaPct, history: HISTORY, remeasured: s.remeasured}]);
  const text = renderSummary(j);
  assert.match(text, /^\| method\.typeText\.replace \| 40\.0 \| 40\.0 \| 40\.0 \| 40\.0 \| 0% \| accepted miss \(#593, ruling 1240\) \|$/m);
  assert.match(text, /^- \*\*Speed\*\*: \d+ of \d+ measured ops beat the vendor by at least 10% with p95 not worse, 7 of them on re-measurement \(ruling 1240\); 1 accepted miss \(not blocking\); \d+ missed \(the owner's fork\), /m);
  assert.match(text, /^## Accepted misses \(not blocking\)$/m);
  assert.match(text, /^- speed: textedit\/method\.typeText\.replace: accepted miss \(#593, ruling 1240\): cua 40 ms against 40 ms median, p95 40 against 40, n = 30 a side on re-measurement$/m);
  assert.match(text, new RegExp(`n = 30 a side on re-measurement${HISTORY_SHOWN.source}`));
  // Not re-measured: the plain miss accepted the same way.
  const base = judgedWith([], full, {acceptedMisses: [ACCEPTED]});
  assert.equal(base.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'accepted-miss');
  assert.ok(!base.owner.some(o => o.includes(ACCEPTED.id)));
  // A beat is no miss: the declaration applies to nothing.
  const beat = judgedWith(everyRun(100, 40), full, {acceptedMisses: [ACCEPTED]});
  assert.equal(beat.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'beat-remeasured');
  assert.deepEqual(beat.acceptedMisses, []);
});

test('ruling 1240: an accepted-miss entry that names no speed row, or cites no ticket or ruling, applies to nothing and is blocking', () => {
  for (const [entry, why] of [[{...ACCEPTED, section: 'method'}, /names no speed row/], [{...ACCEPTED, id: 'textedit/method.nothing'}, /names no speed row/],
    [{...ACCEPTED, ticket: undefined}, /cites no ticket/], [{...ACCEPTED, ruling: 'soon'}, /cites no ruling/]]) {
    const j = judgedWith([], full, {acceptedMisses: [entry]});
    assert.ok(j.blocking.some(b => /^accepted misses: /.test(b) && why.test(b)), `${JSON.stringify(entry)}\n${j.blocking.join('\n')}`);
    assert.equal(j.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'missed');
  }
});

// Ruling 1285: #593 is closed, resolved by measurement (46183449035: textedit typeText.replace at n = 30, cua 235.2/300.4
// against the vendor's 275.6/321.2), its acceptance withdrawn. Ruling 1287: the owner accepts electron's and textedit's
// paste.replace (#614); ruling 1308 makes 46290854952's re-measure their record and lists every sitting that measured them.
test('the committed declarations (ruling 1315): the five near-parity rows accepted under #614, none held, each with 1308\'s record and every sitting\'s history; #593 withdrawn under 1285', async () => {
  const {acceptedMissProblems, readAcceptedMisses, readWithdrawnAcceptances} = await import('../../scripts/native-matrix/departures.mjs');
  const entries = readAcceptedMisses();
  const FIVE = ['chrome/method.pressKey.tab', 'electron/method.paste.replace', 'textedit/getScreenshot', 'textedit/method.paste.replace', 'textedit/method.typeText.replace'];
  assert.deepEqual(entries.map(e => [e.section, e.id, e.ticket, e.ruling, e.record.ruling, e.record.run, e.record.evidence, e.record.runs.map(r => [r.run, r.n])]), FIVE.map(id => [
    'speed', id, '#614', '1315', '1308', '46290854952', 'docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303', [[1, 10], [2, 10], [3, 10]]]));
  const sixSittings = [['45468052791', 'full', 3], ['46052931439', 're-measure', 30], ['46165236186', 'full', 3],
    ['46183449035', 're-measure', 30], ['46204340204', 'full', 3], ['46290854952', 're-measure', 30]];
  for (const e of entries) {
    assert.equal('bound' in e, false, `${e.id} carries no bound (ruling 1308)`);
    assert.equal('held' in e, false, `${e.id} is not held: the owner answered (ruling 1315)`);
  }
  const byId = Object.fromEntries(entries.map(e => [e.id, e]));
  for (const id of ['electron/method.paste.replace', 'textedit/method.paste.replace', 'textedit/method.typeText.replace'])
    assert.deepEqual(byId[id].history.map(h => [h.run, h.form, h.n]), sixSittings, id);
  assert.deepEqual(byId['chrome/method.pressKey.tab'].history.map(h => [h.run, h.form, h.n]),
    [['45468052791', 'full', 3], ['46165236186', 'full', 3], ['46204340204', 'full', 3], ['46290854952', 're-measure', 30]]);
  assert.deepEqual(byId['textedit/getScreenshot'].history.map(h => [h.run, h.form, h.n]),
    [['45468052791', 'full', 30], ['46165236186', 'full', 30], ['46204340204', 'full', 30], ['46290854952', 're-measure', 30]]);
  // 1278 (d)'s re-measure, the first acceptance's own numbers, kept exactly as the bound held them.
  assert.deepEqual(['electron/method.paste.replace', 'textedit/method.paste.replace'].map(id => [byId[id].history[3].cua, byId[id].history[3].vendor]), [
    [{median: 58.006, p95: 111.465}, {median: 59.743, p95: 176.349}], [{median: 29.836, p95: 76.795}, {median: 30.576, p95: 129.691}]]);
  assert.deepEqual(acceptedMissProblems(entries), []);
  assert.deepEqual(readWithdrawnAcceptances().map(w => [w.id, w.ticket, w.accepted, w.ruling]), [['textedit/method.typeText.replace', '#593', '1240', '1285']]);
});

test('ruling 1308: the spread is derived from the record\'s runs, max - min of their cua/vendor ratios on each measure', async () => {
  const {readAcceptedMisses, recordSpread} = await import('../../scripts/native-matrix/departures.mjs');
  assert.deepEqual(recordSpread(RECORD), {median: 0.5, p95: 0.5});
  assert.deepEqual(recordSpread({...RECORD, runs: RECORD.runs.slice(0, 2)}), {median: 0.5, p95: 0.5});
  assert.deepEqual(recordSpread({...RECORD, runs: [RECORD.runs[0], RECORD.runs[2]]}), {median: 0.25, p95: 0});
  // The committed records (from the per-run ratios: textedit median 0.700, 1.134, 1.756, p95 0.875, 1.240, 1.536;
  // electron median 1.048, 0.854, 1.018, p95 0.497, 1.034, 1.088).
  const spread = id => Object.values(recordSpread(readAcceptedMisses().find(e => e.id === id).record)).map(v => v.toFixed(3));
  assert.deepEqual(spread('textedit/method.paste.replace'), ['1.057', '0.661']);
  assert.deepEqual(spread('electron/method.paste.replace'), ['0.194', '0.592']);
});

test('ruling 1308: an acceptance holds while cua/vendor - 1 is within the record\'s spread on median and p95', () => {
  // The vendor 300 throughout, cua 420: a miss (ratio 1.4) within the margin 1.5 on both measures.
  const within = judgedWith(everyRun(300, id => (id === ACCEPTED.id ? 420 : 100)), full, {acceptedMisses: [ACCEPTED]});
  const w = within.speed.find(x => x.id === ACCEPTED.id);
  assert.deepEqual([w.beat, w.accepted, w.acceptanceReasked], [false, {ticket: '#593', ruling: '1240'}, undefined]);
  assert.equal(within.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'accepted-miss');
  assert.ok(!within.owner.some(o => o.includes(ACCEPTED.id)), within.owner.join('\n'));
  // At the margin exactly (1.5): still within.
  assert.ok(judgedWith(everyRun(300, id => (id === ACCEPTED.id ? 450 : 100)), full, {acceptedMisses: [ACCEPTED]}).speed.find(x => x.id === ACCEPTED.id).accepted);
});

test('ruling 1308: re-asked when the median, or the p95, is worse than the vendor by more than the record\'s spread: the owner\'s again, with why', async () => {
  const {acceptanceReasked} = await import('../../scripts/native-matrix/departures.mjs');
  const at = (vendor, cua) => ({remeasured: {runs: [1, 2, 3]}, vendor: {median: vendor[0], p95: vendor[1]}, cua: {median: cua[0], p95: cua[1]}});
  assert.equal(acceptanceReasked(ACCEPTED, at([100, 100], [150, 150])), null);
  assert.deepEqual(acceptanceReasked(ACCEPTED, at([100, 100], [160, 140])), {worse: ['median'], unread: [], ratios: {median: 1.6, p95: 1.4}, margins: {median: 1.5, p95: 1.5}, evidence: RECORD.evidence, ruling: '1308'});
  assert.deepEqual(acceptanceReasked(ACCEPTED, at([100, 100], [140, 160])).worse, ['p95']);
  // Both measures worse, through the judge: cua 480 against the vendor's 300 (1.6 on each).
  const worse = judgedWith(everyRun(300, id => (id === ACCEPTED.id ? 480 : 100)), full, {acceptedMisses: [ACCEPTED]});
  const x = worse.speed.find(s => s.id === ACCEPTED.id);
  assert.equal(x.accepted, undefined);
  assert.deepEqual(x.acceptanceReasked.worse, ['median', 'p95']);
  assert.equal(worse.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'missed-remeasured');
  assert.deepEqual(worse.acceptedMisses, []);
  const line = worse.owner.find(o => o.startsWith(`speed: ${ACCEPTED.id} missed the 10% beat on re-measurement (`));
  assert.match(line ?? '', /; worse than the vendor by more than #593's record's run-to-run spread \(ruling 1308, docs\/evidence\/2026-11-29-m5-sitting-c-remeasure-1303\) on median and p95: cua\/vendor median 1\.600 against at most 1\.500, p95 1\.600 against at most 1\.500, so the acceptance is re-asked$/, worse.owner.join('\n'));
  // The median alone, through the judge: the vendor's samples 100 but for one in ten at 400 (median 100, p95 400), cua's
  // 160 throughout: median 1.6 against 1.5, p95 0.4.
  const tail = judgedWith(everyRun((id, sample) => (id === ACCEPTED.id && sample === 10 ? 400 : id === ACCEPTED.id ? 100 : 300), id => (id === ACCEPTED.id ? 160 : 100)), full, {acceptedMisses: [ACCEPTED]});
  const medianLine = tail.owner.find(o => o.startsWith(`speed: ${ACCEPTED.id} missed the 10% beat on re-measurement (`)) ?? '';
  assert.match(medianLine, /; worse than the vendor by more than #593's record's run-to-run spread \(ruling 1308, docs\/evidence\/2026-11-29-m5-sitting-c-remeasure-1303\) on median: cua\/vendor median 1\.600 against at most 1\.500, p95 0\.400 against at most 1\.500, so the acceptance is re-asked$/, tail.owner.join('\n'));
});

test('ruling 1308: a full run\'s miss is accepted unchecked: its n = 3 is not held to the record', () => {
  const slow = (engine, run, ms) => {
    const r = full(engine, run, ms);
    return {...r, rows: r.rows.map(row => (row.id === ACCEPTED.id && engine === 'cua' ? {...row, inCellMs: 400} : row))};
  };
  const base = judgedWith([], slow, {acceptedMisses: [ACCEPTED]});
  const s = base.speed.find(x => x.id === ACCEPTED.id);
  assert.deepEqual([s.beat, s.accepted, s.acceptanceReasked], [false, {ticket: '#593', ruling: '1240'}, undefined]);
  assert.equal(base.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'accepted-miss');
});

test('ruling 1308: a missing or malformed record or history, or a bound, is blocking, held or not, and accepts nothing', () => {
  const [run, other] = RECORD.runs, item = HISTORY[0], noRecord = {...ACCEPTED}, noHistory = {...ACCEPTED};
  delete noRecord.record;
  delete noHistory.history;
  const RECORD_WHY = /'s record names no ruling, run, evidence, at least 3 runs with distinct run numbers, or each run's n of at least 10 and its cua and vendor median and p95 above 0 with finite ratios \(ruling 1308\)$/;
  // Overflow: finite medians whose ratio is not (1e308 / 1e-308).
  const huge = {...other, cua: {median: 1e308, p95: 100}, vendor: {median: 1e-308, p95: 100}};
  for (const [entry, why] of [
    [noRecord, /names no record \(ruling 1308\)$/],
    [{...noRecord, held: HELD}, /names no record \(ruling 1308\)$/],
    [noHistory, /names no history \(ruling 1308\)$/],
    [{...ACCEPTED, record: {...RECORD, ruling: 'soon'}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, run: undefined}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, run: 46290854952}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, evidence: ''}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, other]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, other, {...RECORD.runs[2], n: 9}]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, huge, RECORD.runs[2]]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, {...other, run: 1}]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, {...other, run: 'two'}]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, {...other, n: 0}]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, {...other, n: 9.5}]}}, RECORD_WHY],
    [{...ACCEPTED, record: {...RECORD, runs: [run, {...other, vendor: {median: 0, p95: 100}}]}}, RECORD_WHY],
    [{...ACCEPTED, held: HELD, record: {...RECORD, runs: [run]}}, RECORD_WHY],
    [{...ACCEPTED, history: []}, /'s history is not a list of sittings/],
    [{...ACCEPTED, history: [{...item, verdict: ''}]}, /'s history item 1 names no run, evidence, n, form \(full or re-measure\), cua and vendor median and p95 above 0, or verdict$/],
    [{...ACCEPTED, history: [item, {...item, form: 'extra'}]}, /'s history item 2 names no run/],
    [{...ACCEPTED, history: [{...item, run: 46183449035}]}, /'s history item 1 names no run/],
    [{...ACCEPTED, history: [{...item, precision: 'rough'}]}, /'s history item 1 names no run/],
    [{...ACCEPTED, bound: {ruling: '1287'}}, /carries a bound, which ruling 1308 replaced with its record: state the record instead$/]]) {
    const j = judgedWith([], full, {acceptedMisses: [entry]});
    assert.ok(j.blocking.some(b => /^accepted misses: /.test(b) && why.test(b)), `${JSON.stringify(entry)}\n${j.blocking.join('\n')}`);
    assert.equal(j.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'missed');
    // Re-measured within the margin, it is still not accepted.
    const within = judgedWith(everyRun(300, id => (id === ACCEPTED.id ? 420 : 100)), full, {acceptedMisses: [entry]});
    assert.deepEqual([within.speed.find(x => x.id === ACCEPTED.id).accepted, within.acceptedMisses], [undefined, []], JSON.stringify(entry));
  }
});

// Ruling 1309: an entry may be held ({ruling, why}): kept and validated, applied to nothing. Its row is judged as if no
// entry named it, the hold named on its owner line; without `held` the same row reads by 1308's rule.
test('ruling 1309: a held acceptance applies to nothing: the miss stays the owner\'s, the hold named; unheld, the same row reads accepted', () => {
  const ms = id => (id === ACCEPTED.id ? 420 : 100);
  const held = judgedWith(everyRun(300, ms), full, {acceptedMisses: [{...ACCEPTED, held: HELD}]});
  const s = held.speed.find(x => x.id === ACCEPTED.id);
  assert.deepEqual([s.beat, s.accepted, s.acceptanceReasked], [false, undefined, undefined]);
  assert.equal(held.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'missed-remeasured');
  assert.deepEqual([held.acceptedMisses, held.blocking], [[], judgedWith(everyRun(300, ms)).blocking]);
  const line = held.owner.find(o => o.startsWith(`speed: ${ACCEPTED.id} missed the 10% beat on re-measurement (`));
  assert.match(line ?? '', /: the owner's whatever the numbers \(ruling 1232\); #593's acceptance \(ruling 1240\) is held by ruling 1309: held until the owner answers ruling 1308's question on the five near-parity rows$/, held.owner.join('\n'));
  // A full run's miss, held: the plain miss line, the hold named.
  const base = judgedWith([], full, {acceptedMisses: [{...ACCEPTED, held: HELD}]});
  assert.equal(base.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'missed');
  assert.match(base.owner.find(o => o.startsWith(`speed: ${ACCEPTED.id} missed the 10% beat (`)) ?? '', /\); #593's acceptance \(ruling 1240\) is held by ruling 1309: held until/, base.owner.join('\n'));
  // The report shows the held row's history under its owner line; the judge's own owner line stays one line.
  assert.match(renderSummary(held), new RegExp(`^- speed: textedit/method\\.typeText\\.replace missed the 10% beat on re-measurement .*near-parity rows${HISTORY_SHOWN.source}`, 'm'));
  assert.ok(!line.includes('\n'));
  // History never feeds the verdict: another history, the same judgment.
  const other = judgedWith(everyRun(300, ms), full, {acceptedMisses: [{...ACCEPTED, held: HELD, history: [{...HISTORY[0], cua: {median: 9999, p95: 9999}, verdict: 'no'}]}]});
  assert.deepEqual([other.owner, other.blocking, other.speed.find(x => x.id === ACCEPTED.id).beat], [held.owner, held.blocking, false]);
  // Unheld: the record's rule (ratio 1.4 within 1.5) reads it accepted.
  const unheld = judgedWith(everyRun(300, ms), full, {acceptedMisses: [ACCEPTED]});
  assert.deepEqual(unheld.speed.find(x => x.id === ACCEPTED.id).accepted, {ticket: '#593', ruling: '1240'});
  assert.ok(!unheld.owner.some(o => o.includes(ACCEPTED.id)), unheld.owner.join('\n'));
});

test('ruling 1309: a malformed hold is blocking', () => {
  for (const held of [{ruling: 'soon', why: HELD.why}, {ruling: '1309', why: ' '}, {ruling: '1309'}, 'held']) {
    const j = judgedWith([], full, {acceptedMisses: [{...ACCEPTED, held}]});
    assert.ok(j.blocking.some(b => /^accepted misses: .*'s held names no ruling or why$/.test(b)), `${JSON.stringify(held)}\n${j.blocking.join('\n')}`);
  }
});

// Review of ruling 1308: a ratio exactly at the margin is within it, whatever the floating point of the spread: per-run
// ratios 1.10, 1.20 and 1.15 (spread 0.1), then a re-measurement at 1.10.
// Re-review of ruling 1308: a record is 1308's three runs of ten samples a lane, its ratios finite. Two runs of one
// sample each spread wide enough to accept anything: they are no record.
test('ruling 1308: a record short of three runs of ten blocks and accepts not even a 9x miss; a ratio that is not finite reads unread', async () => {
  const {acceptanceReasked, RECORD_RUNS, RECORD_SAMPLES} = await import('../../scripts/native-matrix/departures.mjs');
  assert.deepEqual([RECORD_RUNS, RECORD_SAMPLES], [3, 10]);
  const thin = {...ACCEPTED, record: {...RECORD, runs: [
    {run: 1, n: 1, cua: {median: 10, p95: 10}, vendor: {median: 100, p95: 100}}, {run: 2, n: 1, cua: {median: 1000, p95: 1000}, vendor: {median: 100, p95: 100}}]}};
  const nine = judgedWith(everyRun(100, id => (id === ACCEPTED.id ? 900 : 40)), full, {acceptedMisses: [thin]});
  assert.ok(nine.blocking.some(b => /^accepted misses: .*'s record names no ruling/.test(b)), nine.blocking.join('\n'));
  assert.deepEqual([nine.speed.find(x => x.id === ACCEPTED.id).accepted, nine.acceptedMisses], [undefined, []]);
  // A current ratio that overflows is unread: the acceptance withheld.
  const at = {remeasured: {runs: [1, 2, 3]}, vendor: {median: 1e-308, p95: 100}, cua: {median: 1e308, p95: 100}};
  assert.deepEqual(acceptanceReasked(ACCEPTED, at), {worse: [], unread: ['median'], ratios: {median: null, p95: 1}, margins: {median: 1.5, p95: 1.5}, evidence: RECORD.evidence, ruling: '1308'});
});

test('ruling 1308: a ratio exactly at its margin does not re-ask; beyond it, it does', async () => {
  const {acceptanceReasked} = await import('../../scripts/native-matrix/departures.mjs');
  const runs = [110, 120, 115].map((cua, i) => ({run: i + 1, n: 10, cua: {median: cua, p95: cua}, vendor: {median: 100, p95: 100}}));
  const entry = {...ACCEPTED, record: {...RECORD, runs}};
  const at = cua => ({remeasured: {runs: [1, 2, 3]}, vendor: {median: 100, p95: 100}, cua: {median: cua, p95: cua}});
  assert.equal(acceptanceReasked(entry, at(110)), null);
  assert.deepEqual(acceptanceReasked(entry, at(110.01)).worse, ['median', 'p95']);
});

// Ruling 1308: the committed records reproduce from the committed evidence, through the script that made them.
test('ruling 1308: each committed record reproduces from its evidence directory through acceptance-record.mjs', async () => {
  const {readAcceptedMisses} = await import('../../scripts/native-matrix/departures.mjs');
  const {acceptanceRecord} = await import('../../scripts/native-matrix/acceptance-record.mjs');
  for (const e of readAcceptedMisses()) assert.deepEqual(acceptanceRecord({evidence: e.record.evidence, id: e.id, ruling: e.record.ruling}).record, e.record, e.id);
});

// 1278 (d) reran run 1 (jobs/m5-sitting-c-run-1-2): the script reads the attempt the judge read (sitting/combined), never
// attempt 1, and so reproduces the acceptance's own numbers (the old bound's, which truncated to the microsecond).
test('acceptance-record.mjs reads 1278 (d)\'s run 1 from its attempt 2, the one the judge read', async () => {
  const {acceptanceRecord} = await import('../../scripts/native-matrix/acceptance-record.mjs');
  const {stats} = await import('../../scripts/native-baseline/summary.mjs');
  const evidence = 'docs/evidence/2026-11-28-m5-sitting-c-1278d', id = 'textedit/method.paste.replace';
  const runOf = job => Object.fromEntries(['cua', 'vendor'].map(engine => {
    const result = JSON.parse(fs.readFileSync(new URL(`../../${evidence}/jobs/${job}/sitting/speed-extra/${engine}/run-1/result.json`, import.meta.url), 'utf8'));
    const s = stats(result.rows.filter(r => r.section === 'speed' && r.id === id && r.ok === true).map(r => r.inCellMs));
    return [engine, {median: Math.round(s.median * 1000) / 1000, p95: Math.round(s.p95 * 1000) / 1000}];
  }));
  const {record, pooled} = acceptanceRecord({evidence, id, ruling: '1287'});
  const first = record.runs[0];
  assert.deepEqual({cua: first.cua, vendor: first.vendor}, runOf('m5-sitting-c-run-1-2'));
  assert.notDeepEqual({cua: first.cua, vendor: first.vendor}, runOf('m5-sitting-c-run-1-1'));
  assert.equal(record.run, '46183449035');
  const committed = (await import('../../scripts/native-matrix/departures.mjs')).readAcceptedMisses().find(e => e.id === id).history.find(h => h.run === '46183449035');
  for (const side of ['cua', 'vendor']) for (const k of ['median', 'p95']) assert.ok(Math.abs(pooled[side][k] - committed[side][k]) <= 0.001 + 1e-9, `${side} ${k}`);
});

// Ruling 1308: the entries prepared for the owner's open question are evidence, never a declaration: the judge reads
// departures.json alone, and their records reproduce as the committed ones do.
test('ruling 1308: owner-question-1308.json is never read by the judge, and its records reproduce (the owner\'s answer, 1315, put them in departures.json)', async () => {
  const {readAcceptedMisses} = await import('../../scripts/native-matrix/departures.mjs');
  const {acceptanceRecord} = await import('../../scripts/native-matrix/acceptance-record.mjs');
  const file = new URL('../../docs/evidence/2026-11-29-m5-sitting-c-remeasure-1303/owner-question-1308.json', import.meta.url);
  const prepared = JSON.parse(fs.readFileSync(file, 'utf8'));
  const ids = prepared.acceptedMisses.map(e => e.id);
  assert.deepEqual(ids, ['chrome/method.pressKey.tab', 'textedit/getScreenshot', 'textedit/method.typeText.replace']);
  assert.ok(prepared.acceptedMisses.every(e => e.ticket === null && e.ruling === null), 'the owner fills ticket and ruling');
  // The judge reads departures.json alone: since ruling 1315 the same rows are there, under #614 and 1315, with the same
  // records; the question file stays as the evidence of what was asked.
  const live = Object.fromEntries(readAcceptedMisses().map(e => [e.id, e]));
  for (const e of prepared.acceptedMisses) assert.deepEqual([live[e.id]?.ticket, live[e.id]?.ruling, live[e.id]?.record], ['#614', '1315', e.record], e.id);
  // Each sitting that measured the row: 11-27 and 1278 (d) re-measured typeText.replace alone of the three.
  const full = ['45468052791', '46165236186', '46204340204', '46290854952'];
  assert.deepEqual(prepared.acceptedMisses.map(e => e.history.map(h => h.run)), [full, full,
    ['45468052791', '46052931439', '46165236186', '46183449035', '46204340204', '46290854952']]);
  // Well formed once the owner fills ticket and ruling.
  const {acceptedMissProblems} = await import('../../scripts/native-matrix/departures.mjs');
  assert.deepEqual(acceptedMissProblems(prepared.acceptedMisses.map(e => ({...e, ticket: '#1', ruling: '1'}))), []);
  for (const e of prepared.acceptedMisses) assert.deepEqual(acceptanceRecord({evidence: e.record.evidence, id: e.id, ruling: e.record.ruling}).record, e.record, e.id);
});

// Review of ruling 1278 (c): a re-measurement qualifies (a beat or a miss, the acceptance's check applied, ruling 1308's
// since) only when every re-measured run holds SPEED_EXTRA_SAMPLES usable samples on both lanes, and at least the runs the
// rule asks for were re-measured. Short of that it is not qualified: the owner's, the counts said, the acceptance not
// evaluated.
test('a re-measurement qualifies only with SPEED_EXTRA_SAMPLES usable samples in each run on both lanes; short, the owner\'s with the counts and the acceptance not evaluated', async () => {
  const {SPEED_EXTRA_SAMPLES} = await import('../../scripts/hosted-sittings/plan.mjs');
  assert.equal(SPEED_EXTRA_SAMPLES, 10);
  // Run 2's cua lane recorded 7 samples: worse than the record's margin on its numbers, but not qualified, so not held to it.
  const fewer = [1, 2, 3].flatMap(run => [extra('vendor', run, 300), extra('cua', run, id => (id === ACCEPTED.id ? 480 : 100), run === 2 ? 7 : 10)]);
  const j = judgedWith(fewer, full, {acceptedMisses: [ACCEPTED]});
  const s = j.speed.find(x => x.id === ACCEPTED.id);
  assert.deepEqual([s.beat, s.accepted, s.acceptanceReasked], [null, undefined, undefined]);
  assert.deepEqual(s.remeasured, {runs: [1, 2, 3], vendor: 30, cua: 27, need: {runs: 3, samples: 10}, short: [{run: 2, vendor: 10, cua: 7, off: ['cua']}]});
  assert.equal(j.cells.find(c => c.section === 'speed' && c.id === ACCEPTED.id).verdict, 'no-verdict');
  assert.deepEqual(j.acceptedMisses, []);
  const line = j.owner.find(o => o.startsWith(`speed: ${ACCEPTED.id} not qualified on re-measurement (`));
  assert.match(line ?? '', /^speed: textedit\/method\.typeText\.replace not qualified on re-measurement \(run 2 holds 10 vendor and 7 cua usable samples, where each re-measured run needs exactly samples 1 to 10 on each lane, each usable once \(off: cua\); cua 480 ms against 300 ms/, j.owner.join('\n'));
  assert.match(line, /: the owner's whatever the numbers \(ruling 1232\); #593's acceptance not evaluated: the re-measurement does not qualify$/);
  // An op that would pass is not qualified either: no pass on a short re-measurement.
  const other = j.speed.find(x => x.id === 'textedit/method.paste.replace');
  assert.deepEqual([other.beat, other.remeasured.short], [null, [{run: 2, vendor: 10, cua: 7, off: ['cua']}]]);
  // A sample with a cause is not usable: run 3's vendor lane holds 9.
  const invalid = r => (r.meta.run === 3 && r.lanes[0].engine === 'vendor' ? {...r, rows: r.rows.map((row, i) => (i === 0 ? {...row, ok: false, invalid: 'not prepared'} : row))} : r);
  const k = judgedWith(everyRun(100, 40).map(invalid)).speed.find(x => x.id === IDS[0]);
  assert.deepEqual([k.beat, k.remeasured.short], [null, [{run: 3, vendor: 9, cua: 10, off: ['vendor']}]]);
  // Fewer runs than the rule asks: said by count.
  const one = judgedWith([extra('vendor', 2, 100), extra('cua', 2, 40)]);
  assert.match(one.owner.find(o => o.startsWith(`speed: ${IDS[0]} not qualified on re-measurement (`)) ?? '', /^speed: \S+ not qualified on re-measurement \(1 of the 3 runs it needs re-measured; cua 40 ms/);
  // Every run full: qualified as before.
  assert.deepEqual(judgedWith(everyRun(100, 40)).speed.find(x => x.id === IDS[0]).remeasured.short, []);
});

// Review of ruling 1278 (c): the re-measurement's sentence says what the base did, by count. In the planned run both
// paste.replace ops passed in the base and are re-timed beside the two that missed.
test('the re-measurement sentence counts the re-measured ops that missed and that passed in the base, never calling them all misses', () => {
  const fastPaste = (engine, run, ms) => {
    const r = full(engine, run, ms);
    return {...r, rows: r.rows.map(row => (row.id.endsWith('paste.replace') && engine === 'vendor' ? {...row, inCellMs: 100} : row))};
  };
  const j = judgedWith(everyRun(100, 40), fastPaste);
  assert.deepEqual(IDS.map(id => j.speed.find(s => s.id === id).base.beat), [false, false, true, false, false, true, false, false]);
  const text = renderSummary(j);
  assert.match(text, /^8 ops were re-measured, at n = 30 a side \(the speed-extra cell, 10 samples a lane in each of runs 1, 2, 3\), and are judged on the re-measurement alone \(in the base, 6 of them missed the beat and 2 of them beat it\); the other \d+ ops /m);
  assert.doesNotMatch(text, /that missed in the base/);
});

// Review of ruling 1278 (c), kept by 1308: a ratio that cannot be formed (a median or p95 of 0) is no evidence of
// "worse": the record's margin could not be evaluated, said so, and the acceptance stays withheld.
test('a ratio that cannot be formed is said not evaluated, not worse, and the acceptance stays withheld', async () => {
  const {acceptanceReasked} = await import('../../scripts/native-matrix/departures.mjs');
  const at = (vendor, cua) => ({remeasured: {runs: [1, 2, 3]}, vendor: {median: vendor, p95: vendor}, cua: {median: cua, p95: cua}});
  assert.deepEqual(acceptanceReasked(ACCEPTED, at(0, 40)).worse, []);
  assert.deepEqual(acceptanceReasked(ACCEPTED, at(0, 40)).unread, ['median', 'p95']);
  assert.deepEqual(acceptanceReasked(ACCEPTED, at(300, 480)).unread, []);
  const j = judgedWith(everyRun(id => (id === ACCEPTED.id ? 0 : 300), id => (id === ACCEPTED.id ? 40 : 100)), full, {acceptedMisses: [ACCEPTED]});
  const s = j.speed.find(x => x.id === ACCEPTED.id);
  assert.deepEqual([s.beat, s.accepted], [false, undefined]);
  const line = j.owner.find(o => o.startsWith(`speed: ${ACCEPTED.id} missed the 10% beat on re-measurement (`)) ?? '';
  assert.match(line, /; #593's record's run-to-run spread \(ruling 1308, docs\/evidence\/2026-11-29-m5-sitting-c-remeasure-1303\) could not be evaluated \(cua\/vendor median unread, p95 unread\): the acceptance is withheld$/, j.owner.join('\n'));
  assert.doesNotMatch(line, /worse than/);
});

// Verification review of the qualification: the floor is no floor. A run qualifies only when each lane holds exactly
// the planned samples 1..SPEED_EXTRA_SAMPLES, each usable once: more samples than planned, the right count under other
// sample ids, or samples repeated across two records of one lane's run is not the n the record was measured at.
test('a re-measured run qualifies only with exactly samples 1..SPEED_EXTRA_SAMPLES on each lane: no extras, no gaps, no repeats', () => {
  const ids = (r, sampleOf) => ({...r, rows: r.rows.map((row, i) => ({...row, sample: sampleOf(i % 10, i)}))});
  const at = (lane, change) => [1, 2, 3].flatMap(run => ['vendor', 'cua'].map(engine => (run === 2 && engine === lane ? change(engine, run) : extra(engine, run, engine === 'vendor' ? 100 : 40))));
  const judgedOf = list => judgedWith(list).speed.find(x => x.id === IDS[0]);
  // 33 against 30: run 2's cua lane holds 11 samples.
  const more = judgedOf(at('cua', (engine, run) => extra(engine, run, 40, 11)));
  assert.deepEqual([more.beat, more.remeasured.short], [null, [{run: 2, vendor: 10, cua: 11, off: ['cua']}]]);
  // Ten usable samples whose ids are 2..11.
  const shifted = judgedOf(at('vendor', (engine, run) => ids(extra(engine, run, 100), k => k + 2)));
  assert.deepEqual([shifted.beat, shifted.remeasured.short], [null, [{run: 2, vendor: 10, cua: 10, off: ['vendor']}]]);
  // Ten usable samples from two records of the lane's run, samples 1..5 twice and 6..10 never.
  const twice = [1, 2, 3].flatMap(run => ['vendor', 'cua'].flatMap(engine => (run === 2 && engine === 'cua' ? [extra(engine, run, 40, 5), extra(engine, run, 40, 5)] : [extra(engine, run, engine === 'vendor' ? 100 : 40)])));
  const repeated = judgedOf(twice);
  assert.deepEqual([repeated.beat, repeated.remeasured.short], [null, [{run: 2, vendor: 10, cua: 10, off: ['cua']}]]);
  assert.match(judgedWith(at('cua', (engine, run) => extra(engine, run, 40, 11))).owner.find(o => o.startsWith(`speed: ${IDS[0]} not qualified on re-measurement (`)) ?? '',
    /\(run 2 holds 10 vendor and 11 cua usable samples, where each re-measured run needs exactly samples 1 to 10 on each lane, each usable once \(off: cua\); /);
  // Exactly the plan on every lane: qualified.
  assert.equal(judgedOf(everyRun(100, 40)).beat, true);
});

// Ruling 1292's re-measure as dispatched: a proof run (filtered, no base: the engine fix it waits for moves cua's
// engine version, and a rerun combines only over the same engines, ruling 1230), speed_extra on. Its seven cells are
// judged pairwise on its own filtered runs, and every speed-extra op at n = 30 on its re-measurement alone, its records
// carrying the rule they are judged by (ruling 1293: meta.speedExtraJudge "n30"); unmarked, none is.
const REMEASURE = ['openPanel/frontmost/pressKey.escape', 'openPanel/background/getAXState.panel@finder', 'openPanel/background/click.cancel@finder',
  'textedit/method.panel.pressKey.escape', 'textedit/midSwitch/typeText.long', 'chrome/midSwitch/typeText.long', 'electron/midSwitch/typeText.long'];
test('ruling 1292\'s re-measure: a proof run\'s seven cells judged pairwise on its runs, every speed-extra op judged at n = 30 with no base', async () => {
  const {filteredPlan} = await import('../../scripts/native-matrix/run.mjs');
  const plan = filteredPlan(REMEASURE);
  const filtered = (engine, run) => cellResult({cell: 'matrix', device: 'mini', started: '2026-11-29T00:00:00Z', lanes: [{host: engine, engine, build: `b-${engine}`, version: 'v'}], complete: true,
    rows: manifestOf({run, samples: 10}, plan).map(({section, id, sample, expect}) => ({section, id, engine, sample, ok: true, ...(section === 'speed' ? {inCellMs: engine === 'vendor' ? 100 : 40} : {}), ...(expect ? {expect} : {})})),
    meta: {run, samples: 10, sitting: 's1', commit: 'c', os: OS, planId: 'filtered', filter: [...plan.only], nativeEngine: {approved: {build: 'a'.repeat(64)}}}});
  const dir = fs.mkdtempSync(join(tmpdir(), 'speed-extra-proof-'));
  try {
    for (let n = 1; n <= 3; n++) for (const engine of ['vendor', 'cua']) writeCellResult(join(dir, engine, `run-${n}`), filtered(engine, n));
    // Marked, with one op beyond SPEED_EXTRA's timed set: the marker, not the set, is the gate.
    const BEYOND = 'finder/method.typeText.typeSelect';
    everyRun(100, 40, [...IDS, ...CONTROLS, BEYOND]).forEach(r => writeCellResult(join(dir, 'speed-extra', r.lanes[0].engine, `run-${r.meta.run}`), {...r, meta: {...r.meta, speedExtraJudge: 'n30'}}));
    const {results, problems} = readResults([dir]);
    const j = judge(results, problems, {departures: [], acceptedMisses: [], proof: REMEASURE});
    const beyond = j.speed.find(x => x.id === BEYOND);
    assert.deepEqual([beyond.noBase, beyond.vendor.n, beyond.cua.n, beyond.beat], [true, 30, 30, true]);
    const unmarked = judge(readResults([dir]).results.map(r => ({...r, result: {...r.result, meta: {...r.result.meta, speedExtraJudge: undefined}}})), problems, {departures: [], acceptedMisses: [], proof: REMEASURE});
    assert.deepEqual(unmarked.speed.map(s => s.id), ['textedit/method.panel.pressKey.escape'], 'unmarked: the proof cell\'s timing alone, no speed extra');
    assert.deepEqual(j.cells.map(c => `${c.section} ${c.id}`).sort(), [...plan.only].sort());
    assert.deepEqual(j.cells.map(c => [c.id, c.account.pairs, c.qualifies]).filter(([, pairs, q]) => pairs !== 3 || !q), [], 'each cell on three run pairs');
    const timing = j.speed.find(s => s.id === 'textedit/method.panel.pressKey.escape');
    assert.deepEqual([timing.noBase, timing.vendor.n, timing.cua.n, timing.beat], [undefined, 3, 3, true], 'the timing cell judged on the proof runs\' pairs');
    for (const id of IDS) {
      const s = j.speed.find(x => x.id === id);
      assert.deepEqual([s.noBase, s.vendor.n, s.cua.n, s.beat, s.remeasured.short], [true, 30, 30, true, []], id);
    }
    assert.deepEqual(j.speedControls.map(c => c.id), [...CONTROLS].sort());
    assert.ok(!j.owner.some(o => /^speed: /.test(o)), j.owner.join('\n'));
    assert.match(renderSummary(j), /^- getScreenshot: re-measured, n = 30 a side \(runs 1, 2, 3\); no base beneath it \(a proof run, ruling 1292\)$/m);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

// Whole-build review, Important 3: a proof run judges as speed extras only the records that carry the rule. A proof
// filtering a timing that is also a speed-extra op judges that timing on its own filtered runs when the extras beside
// it are unmarked, never on them.
const proofDir = async (filter, extras, {runs = 3} = {}) => {
  const {filteredPlan} = await import('../../scripts/native-matrix/run.mjs');
  const plan = filteredPlan(filter);
  const filtered = (engine, run) => cellResult({cell: 'matrix', device: 'mini', started: '2026-11-29T00:00:00Z', lanes: [{host: engine, engine, build: `b-${engine}`, version: 'v'}], complete: true,
    rows: manifestOf({run, samples: 10}, plan).map(({section, id, sample, expect}) => ({section, id, engine, sample, ok: true, ...(section === 'speed' ? {inCellMs: engine === 'vendor' ? 100 : 40} : {}), ...(expect ? {expect} : {})})),
    meta: {run, samples: 10, sitting: 's1', commit: 'c', os: OS, planId: 'filtered', filter: [...plan.only], nativeEngine: {approved: {build: 'a'.repeat(64)}}}});
  const dir = fs.mkdtempSync(join(tmpdir(), 'speed-extra-proof-'));
  for (let n = 1; n <= runs; n++) for (const engine of ['vendor', 'cua']) writeCellResult(join(dir, engine, `run-${n}`), filtered(engine, n));
  extras.forEach((r, i) => writeCellResult(join(dir, 'speed-extra', `x-${i}`), r));
  return dir;
};
const marked = list => list.map(r => ({...r, meta: {...r.meta, speedExtraJudge: 'n30'}}));
const judgedIn = (dir, options = {}) => { try { const {results, problems} = readResults([dir]); return judge(results, problems, {departures: [], acceptedMisses: [], ...options}); } finally { fs.rmSync(dir, {recursive: true, force: true}); } };
test('a proof run filtering a timing that is a speed-extra op judges it on its own runs beside unmarked extras, on the re-measurement beside marked ones', async () => {
  const TIMING = 'textedit/method.typeText.replace';
  const unmarked = judgedIn(await proofDir([TIMING], everyRun(100, 300)), {proof: [TIMING]});
  const own = unmarked.speed.find(s => s.id === TIMING);
  assert.deepEqual([own.vendor.n, own.cua.n, own.beat, own.remeasured, own.noBase], [3, 3, true, undefined, undefined], 'its three filtered timings a side, not the unmarked extras');
  assert.deepEqual(unmarked.speed.map(s => s.id), [TIMING], 'no other op judged');
  const over = judgedIn(await proofDir([TIMING], marked(everyRun(100, 300))), {proof: [TIMING]}).speed.find(s => s.id === TIMING);
  assert.deepEqual([over.vendor.n, over.cua.n, over.beat, over.base.vendor.n, over.noBase], [30, 30, false, 3, undefined], 'marked: its re-measurement, over its filtered timings');
});

// Whole-build review, Important 4: the n30 rule is exactly three runs, so exactly 30 a side: four marked runs of ten do
// not qualify, in a proof run or over a base. Unmarked records are judged as they always were (three or more runs).
test('under the n30 rule a re-measurement qualifies on exactly three runs; unmarked, on three or more as before', async () => {
  const four = (vendorMs, cuaMs) => [1, 2, 3, 4].flatMap(run => [extra('vendor', run, vendorMs), extra('cua', run, cuaMs)]);
  const id = 'textedit/getAXState';
  const proof = judgedIn(await proofDir(REMEASURE, marked(four(100, 40)), {runs: 4}), {proof: REMEASURE});
  const p = proof.speed.find(s => s.id === id);
  assert.deepEqual([p.beat, p.vendor.n, p.remeasured.runs, p.remeasured.need], [null, 40, [1, 2, 3, 4], {runs: 3, samples: 10, exact: true}]);
  assert.match(proof.owner.find(o => o.startsWith(`speed: ${id} not qualified on re-measurement (`)) ?? '', /\(4 runs re-measured, where the n30 rule takes exactly 3; /);
  // Over a base: four full runs a side, the extras of all four.
  const fullDir = extras => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'speed-extra-'));
    for (let n = 1; n <= 4; n++) for (const engine of ['vendor', 'cua']) writeCellResult(join(dir, engine, `run-${n}`), full(engine, n, 40));
    extras.forEach((r, i) => writeCellResult(join(dir, 'speed-extra', `x-${i}`), r));
    return dir;
  };
  const based = judgedIn(fullDir(marked(four(100, 40)))).speed.find(s => s.id === id);
  assert.deepEqual([based.beat, based.remeasured.need.exact], [null, true]);
  const legacy = judgedIn(fullDir(four(100, 40))).speed.find(s => s.id === id);
  assert.deepEqual([legacy.beat, legacy.vendor.n, legacy.remeasured.need], [true, 40, {runs: 3, samples: 10}], 'unmarked: judged as it was');
  assert.equal(judgedWith(marked(everyRun(100, 40))).speed.find(s => s.id === id).beat, true, 'exactly three marked runs qualify');
});
