// An accepted miss's record (ruling 1308; ./departures.mjs acceptanceReasked), built from a committed re-measure's
// evidence directory: per run, the speed-extra samples of one speed row on each lane, as the judge reads them (section
// 'speed', the row's id, ok true, `inCellMs`), through the judge's own stats (../native-baseline/summary.mjs). Also the
// pooled stats over every run, for the entry's history. Values are rounded to the microsecond (3 decimals).
//
// Where the records are: `<evidence>/sitting/combined/speed-extra/<engine>/run-<r>/result.json` when the judge left a
// combined directory (it holds the attempt the judge read, a rerun's where a job was rerun), else the one
// `<evidence>/jobs/<job>/sitting/speed-extra/<engine>/run-<r>/result.json` per run and engine. The GitHub run id is the
// records' own (meta.sitting `hosted-<run id>-…`), one for them all.
//
//   node scripts/native-matrix/acceptance-record.mjs <evidence dir> <speed id> --ruling <n>
//     -> {record, pooled} as JSON on stdout. <evidence dir> is repo-relative, and written into the record as given.
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {stats} from '../native-baseline/summary.mjs';

const SCRIPT = fileURLToPath(import.meta.url);
const REPO = fileURLToPath(new URL('../../', import.meta.url));
const ENGINES = ['cua', 'vendor'];
const round3 = v => Math.round(v * 1000) / 1000;
const runDirs = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => /^run-\d+$/.test(n)) : []);

// -> Map(run number -> {cua: path, vendor: path}).
function speedExtraFiles(evidence) {
  const files = new Map(), put = (run, engine, path) => {
    const at = files.get(run) ?? {};
    if (at[engine]) throw new Error(`${evidence}: run ${run}'s ${engine} speed-extra record is in two jobs (${at[engine]} and ${path}); a judge's sitting/combined names the one it read`);
    files.set(run, {...at, [engine]: path});
  };
  const combined = join(evidence, 'sitting', 'combined', 'speed-extra');
  const roots = fs.existsSync(combined) ? [combined]
    : fs.existsSync(join(evidence, 'jobs')) ? fs.readdirSync(join(evidence, 'jobs')).map(job => join(evidence, 'jobs', job, 'sitting', 'speed-extra')) : [];
  for (const root of roots) for (const engine of ENGINES) for (const name of runDirs(join(root, engine))) {
    const path = join(root, engine, name, 'result.json');
    if (fs.existsSync(path)) put(Number(name.slice(4)), engine, path);
  }
  if (!files.size) throw new Error(`${evidence}: no speed-extra records`);
  for (const [run, at] of files) if (!at.cua || !at.vendor) throw new Error(`${evidence}: run ${run} has a speed-extra record on one lane only`);
  return new Map([...files].sort(([a], [b]) => a - b));
}

const summaryOf = s => ({median: round3(s.median), p95: round3(s.p95)});

// `evidence` repo-relative (written as given), `id` the speed row, `ruling` the ruling that makes the run the record.
// -> {record: {ruling, run, evidence, runs: [{run, n, cua, vendor}]}, pooled: {n, cua, vendor}}; each side {median, p95}.
export function acceptanceRecord({evidence, id, ruling, root = REPO}) {
  const sittings = new Set(), samples = {cua: [], vendor: []}, runs = [];
  for (const [run, at] of speedExtraFiles(join(root, evidence))) {
    const side = {};
    for (const engine of ENGINES) {
      const result = JSON.parse(fs.readFileSync(at[engine], 'utf8'));
      sittings.add(/^hosted-(\d+)-/.exec(result.meta?.sitting ?? '')?.[1] ?? null);
      const ms = result.rows.filter(r => r.section === 'speed' && r.id === id && r.ok === true).map(r => r.inCellMs);
      side[engine] = stats(ms);
      if (!side[engine]) throw new Error(`${evidence}: run ${run}'s ${engine} record holds no usable ${id} sample`);
      samples[engine].push(...ms);
    }
    if (side.cua.n !== side.vendor.n) throw new Error(`${evidence}: run ${run} holds ${side.cua.n} cua and ${side.vendor.n} vendor ${id} samples, not one n a side`);
    runs.push({run, n: side.cua.n, cua: summaryOf(side.cua), vendor: summaryOf(side.vendor)});
  }
  if (sittings.size !== 1 || sittings.has(null)) throw new Error(`${evidence}: the speed-extra records name no one GitHub run (${[...sittings].join(', ')})`);
  const pooled = Object.fromEntries(ENGINES.map(engine => [engine, stats(samples[engine])]));
  return {record: {ruling, run: [...sittings][0], evidence, runs}, pooled: {n: pooled.cua.n, cua: summaryOf(pooled.cua), vendor: summaryOf(pooled.vendor)}};
}

function main(argv) {
  const at = argv.indexOf('--ruling'), ruling = at < 0 ? undefined : argv[at + 1];
  const [evidence, id] = argv.filter((_, i) => at < 0 || (i !== at && i !== at + 1));
  if (!evidence || !id || !/^\d+$/.test(ruling ?? '')) throw new Error('usage: acceptance-record.mjs <evidence dir> <speed id> --ruling <n>');
  console.log(JSON.stringify(acceptanceRecord({evidence, id, ruling}), null, 2));
}

if (process.argv[1] && SCRIPT === fs.realpathSync(process.argv[1])) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
