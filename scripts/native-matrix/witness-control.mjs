// Whether ruling 1278 (a) held, as the judge reports it (ruling 1280). Fix (a) posts R3's positive control after the
// input sections and before the launch rows (./witness.mjs postControls), because a control posted at the run's end went
// to the Electron fixture's pid that electron/background/launch@finder had quit, and every concurrent.sheet@electron
// sample was invalid for it (46165236186). The fix is proven only where both happened in one run, on each lane:
//   exercised   the lane's launch row ran through the Electron fixture's teardown (its `sceneDown`, ./run.mjs; a record
//               from before that field: the row's act ran, its `outcome` there, which only follows the teardown), and
//               at least one sheet sample was taken (its act ran: an `outcome`, no `unrun` mark). A row id alone is no
//               evidence: a launch row is pushed when the user window's activation failed before the teardown too.
//   fails       an exercised lane whose witness did not see the Electron control (no record of it counts as unseen), or
//               with a sheet sample invalid for the control unseen. A sheet sample invalid for another cause does not.
// held: no exercised lane fails, and at least one run has both lanes exercised; not held: an exercised lane fails;
// otherwise not exercised, each lane that was not named with why. Recorded, never judged: the cells keep their own
// verdicts.
export const LAUNCH_ROW = 'electron/background/launch@finder';
export const SHEET_ROW = 'textedit/concurrent.sheet@electron';
const UNSEEN = /positive control was not seen/;
const LANES = ['vendor', 'cua'];
const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const tornDown = row => row.sceneDown === true || isObject(row.outcome);
const taken = row => isObject(row.outcome) && !row.unrun;

// One lane of one run from its records' rows and witness controls. -> {engine, run, exercised, why, launchTornDown,
// sheetTaken, controlSeen: true | false | null, unseenInvalid, fails}.
function laneOf(engine, run, records) {
  const rows = records.flatMap(r => (Array.isArray(r.rows) ? r.rows : []));
  const controls = records.flatMap(r => (Array.isArray(r.meta?.witness?.controls) ? r.meta.witness.controls : []));
  const electron = controls.find(c => c?.scene === 'electron');
  const launches = rows.filter(r => r?.id === LAUNCH_ROW), sheets = rows.filter(r => r?.id === SHEET_ROW);
  const launchTornDown = launches.some(tornDown), sheetTaken = sheets.filter(taken).length;
  const why = !records.length ? 'no record of this lane'
    : !launches.length ? `no ${LAUNCH_ROW} row`
      : !launchTornDown ? `${LAUNCH_ROW} stopped before the Electron fixture's teardown`
        : !sheets.length ? `no ${SHEET_ROW} row` : !sheetTaken ? `no ${SHEET_ROW} sample was taken` : null;
  const controlSeen = electron ? electron.seen === true : null;
  const unseenInvalid = sheets.filter(r => taken(r) && typeof r.invalid === 'string' && UNSEEN.test(r.invalid)).length;
  const exercised = why === null;
  return {engine, run, exercised, why, launchTornDown, sheetTaken, controlSeen, unseenInvalid, fails: exercised && (controlSeen !== true || unseenInvalid > 0)};
}

// `full`: [{result}] of the full runs as combined. -> {verdict: 'held' | 'not held' | 'not exercised', runs: [laneOf],
// both lanes of every run named, the lanes in LANES order}.
export function witnessControlOf(full) {
  const byRun = new Map();
  for (const {result} of full) {
    const engine = result?.lanes?.[0]?.engine;
    if (!LANES.includes(engine)) continue;
    const run = result.meta?.run ?? null;
    if (!byRun.has(run)) byRun.set(run, {vendor: [], cua: []});
    byRun.get(run)[engine].push(result);
  }
  const runs = [...byRun.entries()].sort(([a], [b]) => (a ?? 0) - (b ?? 0)).flatMap(([run, lanes]) => LANES.map(engine => laneOf(engine, run, lanes[engine])));
  const bothExercised = [...byRun.keys()].some(run => runs.filter(l => l.run === run).every(l => l.exercised));
  const verdict = runs.some(l => l.fails) ? 'not held' : bothExercised ? 'held' : 'not exercised';
  return {verdict, runs};
}

const yesNo = v => (v === true ? 'yes' : v === false ? 'no' : 'unrecorded');
export function renderWitnessControl(w) {
  if (!w?.runs?.length) return [];
  const say = {held: `**held**: in a run where both lanes ran ${LAUNCH_ROW} through the Electron fixture's teardown and took a ${SHEET_ROW} sample, and on every lane that did, the witness's Electron control was seen and no sheet sample was invalid for an unseen control`,
    'not held': `**not held**: a lane that ran ${LAUNCH_ROW} through the Electron fixture's teardown and took a ${SHEET_ROW} sample had the witness's Electron control unseen (or unrecorded), or a sheet sample invalid for it`,
    'not exercised': `**not exercised**: no run had both lanes run ${LAUNCH_ROW} through the Electron fixture's teardown and take a ${SHEET_ROW} sample, so this sitting does not prove it`}[w.verdict];
  return ['## R3\'s control before the launch rows (ruling 1278 (a))', '',
    `Fix (a) posts the witness's positive control before the launch rows, which quit the Electron fixture. Whether it held: ${say}. Recorded, never judged.`, '',
    '| engine | run | exercised | launch row through the fixture\'s teardown | sheet samples taken | Electron control seen | sheet samples invalid for an unseen control | not exercised because |',
    '|---|---|---|---|---|---|---|---|',
    ...w.runs.map(r => `| ${r.engine} | ${r.run ?? '-'} | ${yesNo(r.exercised)} | ${yesNo(r.launchTornDown)} | ${r.sheetTaken} | ${yesNo(r.controlSeen)} | ${r.unseenInvalid} | ${r.why ?? '-'} |`), ''];
}
