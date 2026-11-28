// Whether ruling 1278 (a) held, as the judge reports it (ruling 1280). Fix (a) posts R3's positive control after the
// input sections and before the launch rows (./witness.mjs postControls), because a control posted at the run's end went
// to the Electron fixture's pid that electron/background/launch@finder had quit, and every concurrent.sheet@electron
// sample was invalid for it (46165236186). The fix is proven only by a run that has both the launch row and the sheet
// row: there, on both lanes, the witness's Electron control was seen and no sheet sample was invalid for an unseen
// control. Recorded, never judged: the cells keep their own verdicts.
export const LAUNCH_ROW = 'electron/background/launch@finder';
export const SHEET_ROW = 'textedit/concurrent.sheet@electron';
const UNSEEN = /positive control was not seen/;
const LANES = ['vendor', 'cua'];

// `full`: [{result}] of the full runs as combined. -> {verdict: 'held' | 'not held' | 'not exercised', runs: [{engine,
// run, launch, sheet, controlSeen: true | false | null, unseenInvalid}]}: `launch`/`sheet` the run held that row,
// `controlSeen` the witness's control on the Electron fixture (null when the run recorded no witness controls),
// `unseenInvalid` the sheet samples invalid for an unseen control.
export function witnessControlOf(full) {
  const runs = [];
  for (const {result} of full) {
    const engine = result.lanes?.[0]?.engine, meta = result.meta ?? {};
    if (!LANES.includes(engine)) continue;
    const rows = Array.isArray(result.rows) ? result.rows : [];
    const controls = Array.isArray(meta.witness?.controls) ? meta.witness.controls : null;
    const electron = controls?.find(c => c?.scene === 'electron');
    runs.push({engine, run: meta.run ?? null, launch: rows.some(r => r?.id === LAUNCH_ROW), sheet: rows.some(r => r?.id === SHEET_ROW),
      controlSeen: electron ? electron.seen === true : null,
      unseenInvalid: rows.filter(r => r?.id === SHEET_ROW && typeof r.invalid === 'string' && UNSEEN.test(r.invalid)).length});
  }
  runs.sort((a, b) => (a.run ?? 0) - (b.run ?? 0) || LANES.indexOf(a.engine) - LANES.indexOf(b.engine));
  const proving = runs.filter(r => r.launch && r.sheet);
  const verdict = !proving.length ? 'not exercised' : proving.every(r => r.controlSeen === true && r.unseenInvalid === 0) ? 'held' : 'not held';
  return {verdict, runs};
}

const yesNo = v => (v === true ? 'yes' : v === false ? 'no' : 'unrecorded');
export function renderWitnessControl(w) {
  if (!w?.runs?.length) return [];
  const say = {held: `**held**: in every run with both ${LAUNCH_ROW} and ${SHEET_ROW}, on both lanes, the witness's Electron control was seen and no sheet sample was invalid for an unseen control`,
    'not held': `**not held**: a run with both ${LAUNCH_ROW} and ${SHEET_ROW} had the witness's Electron control unseen, or a sheet sample invalid for it`,
    'not exercised': `**not exercised**: no run held both ${LAUNCH_ROW} and ${SHEET_ROW}, so this sitting does not prove it`}[w.verdict];
  return ['## R3\'s control before the launch rows (ruling 1278 (a))', '',
    `Fix (a) posts the witness's positive control before the launch rows, which quit the Electron fixture. Whether it held: ${say}. Recorded, never judged.`, '',
    '| engine | run | launch row | sheet row | Electron control seen | sheet samples invalid for an unseen control |', '|---|---|---|---|---|---|',
    ...w.runs.map(r => `| ${r.engine} | ${r.run ?? '-'} | ${yesNo(r.launch)} | ${yesNo(r.sheet)} | ${yesNo(r.controlSeen)} | ${r.unseenInvalid} |`), ''];
}
