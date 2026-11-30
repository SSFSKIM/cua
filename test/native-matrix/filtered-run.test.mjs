// Ruling 1228 (E): a filtered rerun of the full matrix. A run job may take a list of cells (ids, or whole sections) and
// run only the units that hold them (a frontmost target's sequence, a background pairing, a Unicode field, a probe):
// every listed cell runs after the cases that ran before it in the full run's unit, so none depends on a case that no
// longer runs before it; the unit's other cases run and are not recorded. The unit's speed and finding cells are skipped
// (measures, never filtered). The result is a 'filtered' run, which never counts on its
// own: the judge combines it with the full run's records of the same run number (./combine.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combineReruns} from '../../scripts/native-matrix/combine.mjs';
import {manifestOf} from '../../scripts/native-matrix/manifest.mjs';
import {filteredPlan, proofCoverage} from '../../scripts/native-matrix/run.mjs';
import {parseCommand} from '../../scripts/native-matrix.mjs';
import {runWith} from './run-doubles.mjs';

const NAME = 'savePanel/frontmost/typeText.name', POINT = 'electron/frontmost/click.point';

test('a filtered plan runs the units holding its cells, and its manifest is exactly those cells', () => {
  const plan = filteredPlan([NAME, POINT]);
  assert.equal(plan.id, 'filtered');
  assert.deepEqual([...plan.frontmost].sort(), ['electron', 'savePanel']);
  assert.deepEqual([plan.background, plan.concurrent, plan.sheet, plan.intervention, plan.unicode, plan.launch, plan.speed, plan.finding], [[], [], false, [], null, [], false, false]);
  assert.deepEqual(manifestOf({run: 2, samples: 1}, plan).map(r => `${r.section} ${r.id}`).sort(), [`method ${POINT}`, `method ${NAME}`].sort());
  // A section by name: every one of its cells; a background row: its pairing alone.
  const probes = filteredPlan(['intervention', 'chrome/background/drag.select@textedit']);
  assert.deepEqual([probes.intervention, probes.background.map(p => `${p.driven}@${p.user}`), probes.frontmost], [['fires', 'firesPaste', 'preAction'], ['chrome@textedit'], []]);
  // A Unicode row: its field.
  const korean = filteredPlan(['textedit/latin/typeText.latin']);
  assert.deepEqual(korean.unicode.fields, ['textedit']);
});

test('a filter names judged cells of the matrix only: not the scenes\' speed ops, not finding, nothing unknown', () => {
  assert.throws(() => filteredPlan(['textedit/getAXState']), /no judged cell of the matrix outside the scenes' speed ops and finding/);
  assert.throws(() => filteredPlan(['finding textedit/lines']), /no judged cell/);
  assert.throws(() => filteredPlan(['speed']), /no judged cell/);
  assert.throws(() => filteredPlan(['nothing/here']), /no judged cell/);
  assert.throws(() => filteredPlan([]), /names no cell/);
});

// Ruling 1362 (r6 item 1): an observation (firesPaste, rulings 1355 and 1358) is no judged cell, so a filter of
// observations alone proves nothing and is refused; beside a judged cell it still runs, and its rows are kept.
test('a filter of observation cells alone is refused; beside a judged cell the observation runs and only the judged cells count', () => {
  const PASTE = 'chrome/intervention.firesPaste', FIRES = 'textedit/intervention.fires';
  assert.throws(() => filteredPlan([PASTE]), /names only observation cells \(intervention chrome\/intervention\.firesPaste\): a proof needs a judged cell/);
  assert.throws(() => filteredPlan([`intervention ${PASTE}`]), /names only observation cells/);
  const mixed = filteredPlan([PASTE, FIRES]);
  assert.deepEqual([[...mixed.only].sort(), mixed.intervention], [[`intervention ${PASTE}`, `intervention ${FIRES}`], ['fires', 'firesPaste']]);
  assert.deepEqual(proofCoverage(mixed), {judged: [`intervention ${FIRES}`], observed: [`intervention ${PASTE}`]});
});

test('a filtered run records only its cells, its filter on the meta, as a filtered plan', async () => {
  const {result} = await runWith({plan: filteredPlan([NAME, POINT])});
  assert.deepEqual(result.rows.map(r => `${r.section} ${r.id}`).sort(), [`method ${POINT}`, `method ${NAME}`].sort());
  assert.deepEqual([result.meta.planId, [...result.meta.filter].sort()], ['filtered', [`method ${POINT}`, `method ${NAME}`].sort()]);
});

test('the run command takes --only, a comma list of cells or sections', () => {
  const options = parseCommand(['run', '--device', 'd', '--host', 'cua', '--engine', 'cua', '--approved-runtime', '/H', '--approved-engine', '/E', '--sitting', 's', '--out', '/o', '--only', `${NAME},${POINT}`]);
  assert.deepEqual(options.only, [NAME, POINT]);
  assert.equal(parseCommand(['run', '--device', 'd', '--host', 'cua', '--engine', 'cua', '--approved-runtime', '/H', '--approved-engine', '/E', '--sitting', 's', '--out', '/o']).only, undefined);
});

// Ruling 1292's re-measure: run 2's four openPanel cells, one of them a frontmost case's own timing, and the three
// midSwitch typeText.long cells. A case's timing is a cell a filter may name: its case runs in its unit as ever (the
// Open panel's frontmost sequence), only that timing recorded, and combine replaces the full run's row with it.
const REMEASURE = ['openPanel/frontmost/pressKey.escape', 'openPanel/background/getAXState.panel@finder', 'openPanel/background/click.cancel@finder',
  'speed textedit/method.panel.pressKey.escape', 'textedit/midSwitch/typeText.long', 'chrome/midSwitch/typeText.long', 'electron/midSwitch/typeText.long'];
const KEYS = ['method openPanel/frontmost/pressKey.escape', 'method openPanel/background/getAXState.panel@finder', 'method openPanel/background/click.cancel@finder',
  'speed textedit/method.panel.pressKey.escape', 'unicode textedit/midSwitch/typeText.long', 'unicode chrome/midSwitch/typeText.long', 'unicode electron/midSwitch/typeText.long'];

test('ruling 1292\'s filter resolves: the openPanel units, the three fields\' Unicode units, and a case\'s own timing, its manifest exactly the seven cells', () => {
  const plan = filteredPlan(REMEASURE);
  assert.deepEqual([plan.frontmost, plan.background, plan.unicode.fields, plan.timings, plan.speed, plan.finding],
    [['openPanel'], [{driven: 'openPanel', user: 'finder'}], ['textedit', 'chrome', 'electron'], true, false, false]);
  assert.deepEqual(manifestOf({run: 2, samples: 10}, plan).map(r => `${r.section} ${r.id}`).sort(), [...KEYS].sort());
  assert.deepEqual([...filteredPlan(['textedit/method.panel.pressKey.escape']).only], ['speed textedit/method.panel.pressKey.escape'], 'by its id alone, as unique');
  assert.equal(filteredPlan(['openPanel/frontmost/pressKey.escape']).timings, false, 'a case alone records no timing');
});

test('a filtered run that names a case\'s timing records it, and no other speed row; combine puts it in the full run\'s place', async () => {
  const {result} = await runWith({plan: filteredPlan(['speed textedit/method.panel.pressKey.escape', 'openPanel/frontmost/pressKey.escape'])});
  assert.deepEqual(result.rows.map(r => `${r.section} ${r.id}`).sort(), ['method openPanel/frontmost/pressKey.escape', 'speed textedit/method.panel.pressKey.escape']);
  const timing = result.rows.find(r => r.section === 'speed');
  assert.ok(timing.ok === true && Number.isFinite(timing.inCellMs) && timing.sample === 1, JSON.stringify(timing));
  const lane = (engine, rows, meta = {}) => ({path: `/${engine}`, result: {cell: 'matrix', complete: true, lanes: [{engine, build: 'b', version: 'v'}], rows, meta: {run: 1, planId: 'full', ...meta}}});
  const row = (engine, ms, extra = {}) => ({section: 'speed', id: 'textedit/method.panel.pressKey.escape', engine, sample: 1, ok: true, inCellMs: ms, ...extra});
  const full = ['vendor', 'cua'].map(e => lane(e, [row(e, 500)]));
  const rerun = ['vendor', 'cua'].map(e => ({...lane(e, [row(e, 50)], {planId: 'filtered', filter: ['speed textedit/method.panel.pressKey.escape'], runner: {run: {id: 9, attempt: 1}}})}));
  const combined = combineReruns(full, rerun);
  assert.deepEqual(combined.problems, []);
  assert.deepEqual(combined.results.map(r => r.result.rows.map(x => [x.engine, x.inCellMs, x.evidence?.runId])), [[['vendor', 50, 9]], [['cua', 50, 9]]]);
});
