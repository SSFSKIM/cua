// Ruling 1227, refined by 1228 (E): sitting C split into one job per run number (C-1, C-2, C-3) and a final judging job.
// The judge job reads the run jobs' artifacts and refuses to judge jobs that ran more than one harness commit, vendor
// version or cua engine version (a pair is compared only with its own run's, but the three runs must be one sitting),
// or two jobs of one run number; beneath filtered reruns (../native-matrix/combine.mjs) a full run of another commit is
// allowed, but no full run job over it. Each job's runner (image, VM, attempt) and hardware are recorded, so venue
// variance shows. A job is re-run only after a recorded infrastructure or harness stop, never for its verdict: every
// attempt the judge is handed is listed.

import * as fs from 'node:fs';
import {DEADLINE_GRACE_MS, DEFAULT_DEADLINE_MS} from '../../src/services/engine/client.mjs';
import {readAcceptedMisses, readDepartures, readWithdrawnAcceptances} from '../native-matrix/departures.mjs';
import {NOT_JUDGED_RULES, notJudgedRuleOf} from '../native-matrix/not-judged.mjs';

// The save-sheet cell's id in a filter: its steps run only when it is listed (a filtered run job, ./plan.mjs).
export const SAVE_SHEET_CELL = 'textedit/intervention.saveSheet';

// The records a run job writes: its matrix lanes, #212's save-sheet cell and the speed-extra cell (F); every one names
// the job's commit and engines, so every one is checked.
const OURS = new Set(['matrix', 'intervention-save-sheet', 'speed-extra']);
const engineOf = r => r.result.lanes?.[0]?.engine ?? null;
// One job's identity as its records name it, its sitting report's save-sheet verdicts (I3 of the split review: a run job
// passes on its harness, its verdicts ride to the judge) and the scenes it brought up (H2: a filtered unit raises its
// own). -> {dir, runs, runId, attempt, planIds, image, vm, hardware, commit, vendor, cua, scenes, saveSheet}.
function jobOf({dir, results, problems = [], hardware = null, report = null}, scenesOf = () => []) {
  const ours = results.filter(({result}) => OURS.has(result?.cell)), matrix = ours.filter(({result}) => result.cell === 'matrix');
  const first = (matrix[0] ?? ours[0])?.result.meta ?? {};
  const one = values => [...new Set(values.filter(v => v !== undefined && v !== null))];
  const runner = first.runner ?? {};
  const cuaOf = r => `${r.result.meta?.runner?.engine?.engineVersion ?? r.result.lanes[0].version} build ${r.result.lanes[0].build ?? 'unrecorded'}`;
  return {dir, runs: one(ours.map(r => r.result.meta?.run)).sort((a, b) => a - b), runId: runner.run?.id ?? null, attempt: runner.run?.attempt ?? null,
    planIds: one(matrix.map(r => r.result.meta?.planId)), image: runner.image ? `${runner.image.name} ${runner.image.version}` : null, vm: runner.vm?.id ?? null, hardware,
    commit: one(ours.map(r => r.result.meta?.commit)), vendor: one(ours.filter(r => engineOf(r) === 'vendor').map(r => r.result.lanes[0].version)),
    cua: one(ours.filter(r => engineOf(r) === 'cua').map(cuaOf)), scenes: one(ours.flatMap(r => (r.result.meta?.plan ? scenesOf(r.result.meta.plan) : []))),
    saveSheet: (report?.steps ?? []).filter(s => /^save-sheet-/.test(s.id)).map(s => ({id: s.id, status: s.status, reason: s.reason ?? null})),
    lanes: scheduledLanes(report, ours), unread: problems, ...callsOf(ours)};
}
// The lanes the job's sitting report scheduled (its matrix, speed-extra and save-sheet steps, ./plan.mjs) and those of
// them with no admitted, complete record among the job's results (a step that wrote none, a record the artifact reader
// dropped, a run that stopped), and of those the ones with no record at all, complete or not (`absent`).
// -> {scheduled: [step id], missing: [step id], absent: [step id]}.
const LANE_STEP = /^(matrix|speed-extra|save-sheet)-(vendor|cua)-(\d+)$/;
const STEP_CELL = Object.freeze({matrix: 'matrix', 'speed-extra': 'speed-extra', 'save-sheet': 'intervention-save-sheet'});
// The step statuses an incomplete record can honestly stand under: no verdict, or a failure.
const ADMITS_INCOMPLETE = new Set(['NO VERDICT', 'FAIL']);
function scheduledLanes(report, ours) {
  const scheduled = (report?.steps ?? []).map(s => s?.id).filter(id => LANE_STEP.test(id ?? ''));
  const recorded = (id, complete = true) => {
    const [, kind, engine, n] = LANE_STEP.exec(id);
    return ours.some(({result}) => result.cell === STEP_CELL[kind] && result.lanes?.[0]?.engine === engine && result.meta?.run === Number(n) && (!complete || result.complete === true));
  };
  return {scheduled, missing: scheduled.filter(id => !recorded(id)), absent: scheduled.filter(id => !recorded(id, false))};
}

// Ruling 1282 (2) and 1284 (#612), recorded and never judged: each lane of the job that stopped (incomplete, or
// captured), with its capture (../native-matrix/stop-capture-run.mjs), its put-back's scenes-down per app and the call
// it gave up on; and cua's calls whose engine says they reached its deadline (../native-matrix/steps.mjs slowCalls: the
// engine's own timeoutReached, or its own request time within 10% of the deadline). Each call is set beside its peers
// in the same run and the same cell (a matrix call beside a matrix call, a speed-extra call beside a speed-extra call):
// the other engine's same call, and the lane's own engine's other samples of it, across that run's complete records of
// the cell and the stopped record itself (meta.callTimes).
// -> {stopped: [{engine, run, cell, capture, scenesDown, inFlight}], slow: [{run, cell, label, sample, ms, engineMs, errorName, other, own}]}.
const median = list => { const xs = [...list].sort((a, b) => a - b); return xs.length ? (xs.length % 2 ? xs[(xs.length - 1) / 2] : Math.round((xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2)) : null; };
const timesOf = (records, label) => records.flatMap(r => r.result.meta?.callTimes?.[label] ?? []).filter(Number.isFinite);
const withoutOne = (list, value) => { const i = list.indexOf(value); return i < 0 ? list : [...list.slice(0, i), ...list.slice(i + 1)]; };
const otherEngine = engine => (engine === 'cua' ? 'vendor' : 'cua');
// A call at its request deadline (#612; rulings 1284, 1290): it lasted within 10% of the request deadline (the engine's
// DEFAULT_DEADLINE_MS plus its grace, 122 s), by the engine's own request time (cua/engineMs) or by the call's own
// duration, with or without timeoutReached or an engine time: past that, the client has all but given up on the
// engine, the stall #612 is about. An expected refusal is not exempt; a timeoutReached well inside the deadline (the
// windowless getAXState's designed 5 s wait for a window) is no finding. One exception: a harness step whose own cell
// may spend the deadline without the engine (the scene binds and the lane's first cell, BIND_MS: the harness's own
// launch and window polling, the serve's start) is
// the finding only on the engine's word, its request time or its timeoutReached at that duration. `ms`: the call's
// duration (a slow call's own, a timed call's, a late answer's durationMs); `label`: the call's.
export const REQUEST_DEADLINE_MS = DEFAULT_DEADLINE_MS + DEADLINE_GRACE_MS;
export const NEAR_REQUEST_DEADLINE_MS = 0.9 * REQUEST_DEADLINE_MS;
const OWN_LONG_CELL = /^(?:bind:|lane first cell$)/;
const near = ms => Number.isFinite(ms) && ms >= NEAR_REQUEST_DEADLINE_MS;
export const atEngineDeadline = (c, ms = c?.ms, label = c?.label) => near(c?.engineMs)
  || (near(ms) && (!OWN_LONG_CELL.test(String(label ?? '')) || c?.errorName === 'timeoutReached'));
const deadlineText = (c, ms = c?.ms) => `${near(c?.engineMs) ? `the engine's own request time ${(c.engineMs / 1000).toFixed(1)} s${c.errorName === 'timeoutReached' ? ' (timeoutReached)' : ''}`
  : `the call's own duration ${(ms / 1000).toFixed(1)} s${c?.errorName === 'timeoutReached' ? ' with the engine\'s timeoutReached' : Number.isFinite(c?.engineMs) ? `, its last engine request ${(c.engineMs / 1000).toFixed(1)} s` : ', no engine time recorded'}`}: at least 90% of its ${REQUEST_DEADLINE_MS / 1000} s request bound`;
function callsOf(ours) {
  const stopped = [], slow = [];
  // The run's records of one engine and cell: `self` and every complete one beside it.
  const peers = (engine, run, cell, self = null) => ours.filter(r => engineOf(r) === engine && (r.result.meta?.run ?? null) === run && r.result.cell === cell
    && (r.result === self || r.result.complete !== false));
  for (const {result} of ours) {
    const meta = result.meta ?? {}, engine = result.lanes?.[0]?.engine ?? null, run = meta.run ?? null;
    const beside = label => ({other: timesOf(peers(otherEngine(engine), run, result.cell), label), own: timesOf(peers(engine, run, result.cell, result), label)});
    if (result.complete === false || meta.stopCapture) {
      const t = meta.stopCapture?.inFlight ?? null;
      stopped.push({engine, run, cell: result.cell, capture: meta.stopCapture ?? null, scenesDown: result.putBack?.steps?.['scenes-down']?.scenes ?? null,
        inFlight: t ? {...t, ...beside(t.label)} : null});
    }
    if (engine !== 'cua') continue;
    const add = c => { const peer = beside(c.label); slow.push({run, cell: result.cell, ...c, other: peer.other, own: withoutOne(peer.own, c.ms)}); };
    const listed = meta.slowCalls ?? [];
    for (const c of listed) if (atEngineDeadline(c)) add(c);
    // A call the run's record did not list as slow (it lists the engine's word alone, ../native-matrix/steps.mjs) that
    // lasted near the deadline all the same, by its timed duration (meta.callTimes, in call order under its label).
    // Each listed call stands for one timing of its label and duration, so a second call of the same time is its own.
    const unclaimed = [...listed];
    for (const [label, times] of Object.entries(meta.callTimes ?? {})) {
      (Array.isArray(times) ? times : []).forEach((ms, i) => {
        const claimed = unclaimed.findIndex(c => c.label === label && c.ms === ms);
        if (claimed >= 0) { unclaimed.splice(claimed, 1); return; }
        const c = {label, sample: null, call: i + 1, ms, engineMs: null, errorName: null};
        if (atEngineDeadline(c)) add(c);
      });
    }
  }
  return {stopped, slow};
}
const timesText = list => (list.length ? `median ${median(list)} ms (n = ${list.length})` : 'none recorded');
const besideText = (engine, run, cell, {other, own}) => `the ${otherEngine(engine)}'s same call in run ${run ?? '?'} (${cell}): ${timesText(other)}; ${engine}'s other samples in run ${run ?? '?'} (${cell}): ${timesText(own)}`;
// An answer's outcome: its transport when that failed, else its engine's error (an envelope that succeeded may carry
// one), else ok or error.
const outcomeText = a => (a?.transport && a.transport !== 'ok' ? a.transport : a?.errorName ?? (a?.isError || a?.ok === false ? 'error' : 'ok'));
const countsText = counts => Object.entries(counts ?? {}).map(([k, n]) => `${k} ${n}`).join(', ') || 'nothing';
const sceneDownText = s => `${s.scene} ${s.down ? 'down' : '**not down**'}${s.skipped ? ` (${s.skipped})` : s.wasUp === false ? ' (was not up)'
  : s.stopped || s.remaining ? ` (${[s.stopped ? `${s.stopped} stopped` : null, s.remaining ? `${s.remaining} remaining` : null].filter(Boolean).join(', ')})` : ''}`;
function flightText(s) {
  const t = s.inFlight, limit = `the lane's limit (${Math.round(t.limitMs / 1000)} s)`;
  if (!t.answered) return `no answer by ${limit}`;
  const after = `${t.approximate ? 'approximately ' : ''}${(t.durationMs / 1000).toFixed(1)} s`;
  const when = t.when ? `, ${t.when} the capture${t.approximate ? ' (its time approximate: the run\'s device steps held the controller)' : ''}` : '';
  const finding = s.engine === 'cua' && atEngineDeadline(t.answer, t.durationMs, t.label) ? `; **cua finding (#612)**: ${deadlineText(t.answer, t.durationMs)}` : '';
  return `answered after ${after} (${outcomeText(t.answer)})${when}, past ${limit}${finding}`;
}
function stoppedLines(j) {
  return (j.stopped ?? []).flatMap(s => {
    const c = s.capture;
    const head = `- ${j.dir} ${s.engine} run ${s.run ?? '?'} (${s.cell}): ${c?.captured ? `captured at the ${c.where}: ${c.file}; ${c.processes?.length ?? 0} process(es) sampled, ${c.reports ?? 0} report(s); unparsed: ${countsText({...c.unparsed, ...Object.fromEntries(Object.entries(c.refusedHere ?? {}).map(([k, n]) => [`${k} (here)`, n]))})}`
      : `not captured${c?.where ? ` (${c.where})` : ''}: ${c?.skipped ?? c?.error ?? 'no capture recorded'}`}`;
    const flight = s.inFlight ? [`  - in flight: ${s.inFlight.label} (sample ${s.inFlight.sample ?? '?'}), sent ${s.inFlight.sentAt}, ${flightText(s)}; ${besideText(s.engine, s.run, s.cell, s.inFlight)}`] : [];
    const down = s.scenesDown ? [`  - scenes-down: ${s.scenesDown.map(sceneDownText).join(', ')}`] : [];
    return [head, ...flight, ...down];
  });
}
const slowLines = j => (j.slow ?? []).map(c => `- **cua finding (#612)**: ${j.dir} cua run ${c.run ?? '?'} (${c.cell}): ${c.label} (${c.sample != null ? `sample ${c.sample}` : c.call ? `call ${c.call} under its label` : 'sample ?'}) `
  + `lasted near its request bound: ${deadlineText(c)}, though within the lane's limit; the call's wall time ${(c.ms / 1000).toFixed(1)} s; ${besideText('cua', c.run, c.cell, c)} (a report line, not a judged cell)`);

// `jobs`: [{dir, results: [{result}], hardware, report}] of the run jobs; `base`: the full run beneath filtered reruns,
// or null; `scenesOf`: a recorded plan's scenes (../native-matrix/run.mjs). Ruling 1230: the jobs agree with each other
// on harness commit and engines, and beneath filtered reruns both engines (the vendor's version, cua's engine version
// and build) are the base's exactly; both harness commits are recorded. `lastJudged` (ruling 1248, lastJudgedOf): the
// last judged sitting C's cua build, from its committed evidence, recorded against the jobs' as information, never
// refused on; when it could not be read, that said instead. -> {refused: [why], jobs: [jobOf], base: jobOf | null,
// commits: {jobs, base}, lastJudged?: {dir, cua, jobs, same, skipped?} | {unavailable, skipped?}}.
export function jobsCheck(jobs, {base = null, scenesOf, lastJudged = null} = {}) {
  const read = jobs.map(j => jobOf(j, scenesOf)), under = base ? jobOf(base, scenesOf) : null, refused = [];
  const differ = (label, pick) => {
    const seen = read.flatMap(j => pick(j).map(v => [v, j.dir]));
    if (new Set(seen.map(([v]) => v)).size > 1) refused.push(`the jobs ran more than one ${label}: ${seen.map(([v, dir]) => `${v} (${dir})`).join(', ')}`);
  };
  differ('harness commit', j => j.commit);
  differ('vendor version', j => j.vendor);
  differ('cua engine version', j => j.cua);
  const byRun = new Map();
  for (const j of read) for (const run of j.runs) byRun.set(run, [...(byRun.get(run) ?? []), j.dir]);
  for (const [run, dirs] of byRun) if (dirs.length > 1) refused.push(`run ${run} was run by more than one job (${dirs.join(', ')}): hand the judge one attempt of each`);
  // The judge runs once the run jobs ended, whatever they did (!cancelled()): a job that stopped on its harness, or wrote
  // no report, is refused by name until it is re-run (the split verification).
  for (const [j, given] of read.map((j, i) => [j, jobs[i]])) {
    const stops = runJobStops(given.report);
    if (stops.length) refused.push(`${j.dir} stopped (${stops.map(s => `${s.id} ${s.status}${s.reason ? `: ${s.reason}` : ''}`).join('; ')}): re-run it before judging`);
    // Its artifact must hold every record it scheduled, each readable: a record lost or unreadable after its step wrote
    // it would leave that step's verdict (a save-sheet PASS) to grade the sitting with nothing under it.
    if (j.unread.length) refused.push(`${j.dir} holds records that could not be read (${j.unread.join('; ')})`);
    for (const id of j.lanes.absent.filter(id => !stops.some(s => s.id === id))) {
      refused.push(`${j.dir} holds no record of ${id}, whose step ${given.report.steps.find(s => s.id === id).status}: its artifact is not the run's whole record`);
    }
    // A record that is there but not complete is the judge's to read only where its step said so (NO VERDICT, or a
    // failure): a PASS (or any other verdict) on it alone would grade the sitting with nothing proven under it, and a
    // save-sheet-only split has no matrix judge to re-read the record.
    for (const id of j.lanes.missing.filter(id => !j.lanes.absent.includes(id) && !stops.some(s => s.id === id))) {
      const status = given.report.steps.find(s => s.id === id).status;
      if (!ADMITS_INCOMPLETE.has(status)) refused.push(`${j.dir} holds only an incomplete record of ${id}, whose step ${status}: a verdict needs a complete record`);
    }
  }
  if (under) {
    for (const j of read.filter(x => x.planIds.includes('full'))) refused.push(`${j.dir} is a full run job over a full run beneath it: only filtered reruns combine with one`);
    for (const [label, key] of [['vendor version', 'vendor'], ['cua engine version and build', 'cua']]) {
      for (const j of read) if (j[key].some(v => !under[key].includes(v)) || (j[key].length && under[key].length !== 1)) {
        refused.push(`${j.dir} ran the ${label} ${j[key].join(', ') || 'none'}, the base ${under.dir} ${under[key].join(', ') || 'none'}: a rerun combines only over the same engines (ruling 1230)`);
      }
    }
  }
  const builds = [...new Set(read.flatMap(j => j.cua))], skipped = lastJudged?.skipped?.length ? {skipped: lastJudged.skipped} : {};
  return {refused, jobs: read, base: under, commits: {jobs: [...new Set(read.flatMap(j => j.commit))], base: under?.commit ?? null},
    ...(lastJudged?.unavailable ? {lastJudged: {unavailable: lastJudged.unavailable, ...skipped}}
      : lastJudged ? {lastJudged: {dir: lastJudged.dir, cua: lastJudged.cua, jobs: builds, same: builds.length > 0 && builds.every(b => lastJudged.cua.includes(b)), ...skipped}} : {})};
}

// Ruling 1248 A(1): the last judged sitting C, as its committed evidence holds it, information for jobs-check and never
// a reason to stop it: the newest docs/evidence/<date>-m5-sitting-c-* directory whose records name a cua build, read
// from whatever records it holds (`resultsOf(name)`: {results, problems}, every cell record under it, in any layout, and
// those that could not be parsed; a proof run's evidence may be committed later in one of its own), its cua builds as a
// job's are named. A newer directory that names none, or whose records cannot be read (the read throws, yields no
// record, or could not parse one), is skipped and said so. Newest by the directory's date, and among directories of one
// date by the GitHub run id their records name (ids only grow), since a name after the date says nothing of order (a
// proof run's `-proof-587` sorts after the later full run's `-full-0.3.3`); one whose records cannot be read stands
// first in its date, so it is said as skipped. -> {dir, cua: [build], skipped: [{dir, why}]} | {unavailable: why,
// skipped}.
export function lastJudgedOf({list, resultsOf}) {
  let names;
  try { names = list(); } catch (error) { return {unavailable: `docs/evidence could not be listed: ${error.message}`, skipped: []}; }
  const read = names.filter(d => /^\d{4}-\d{2}-\d{2}-m5-sitting-c-/.test(d)).sort().reverse().map(name => {
    const dir = `docs/evidence/${name}`;
    try {
      const {results, problems = []} = resultsOf(name);
      if (problems.length) throw new Error(`${problems.length} record(s) could not be parsed`);
      if (!results.length) throw new Error('it holds no cell record');
      // A cua record that names no build never reached its engine (a lane that stopped before it attested one, such as
      // a stopped attempt's save-sheet record, kept in the evidence beside its rerun): it says nothing of which build ran,
      // though its run id still orders the directory.
      const id = Number(jobOf({dir, results}).runId);
      const {cua} = jobOf({dir, results: results.filter(r => engineOf(r) !== 'cua' || r.result?.lanes?.[0]?.build)});
      return {name, dir, cua, runId: Number.isSafeInteger(id) ? id : -1};
    } catch (error) { return {name, dir, error: `its records could not be read: ${error.message}`, runId: Infinity}; }
  });
  const candidates = read.sort((a, b) => b.name.slice(0, 10).localeCompare(a.name.slice(0, 10)) || b.runId - a.runId || b.name.localeCompare(a.name)), skipped = [];
  if (!candidates.length) return {unavailable: 'no docs/evidence/*-m5-sitting-c-* directory is committed', skipped};
  for (const {dir, cua, error} of candidates) {
    if (error) { skipped.push({dir, why: error}); continue; }
    if (cua.length) return {dir, cua, skipped};
    skipped.push({dir, why: 'its records name no cua build'});
  }
  return {unavailable: `no docs/evidence/*-m5-sitting-c-* directory holds a cua record (${skipped.length} skipped)`, skipped};
}

// jobs-check's account of the last judged sitting C (ruling 1248), the directories skipped on the way named.
function lastJudgedLine(last) {
  const skipped = (last.skipped ?? []).map(s => `${s.dir} (${s.why})`).join(', ');
  if (last.unavailable) return `The cua engine against the last judged sitting C: last judged C unavailable: ${last.unavailable}${skipped ? `; skipped: ${skipped}` : ''}`;
  return `The cua engine against the last judged sitting C (${last.dir}): ${last.cua.join(', ') || 'none recorded'} then, ${last.jobs.join(', ') || 'none recorded'} in these jobs: `
    + `${last.same ? 'the same build' : 'a new build'}${skipped ? `; newer evidence skipped: ${skipped}` : ''}`;
}
// #612's line for jobs with no stopped lane and no slow call: the clean run, or why it is not stated.
function cleanLine(check) {
  const missing = check.jobs.flatMap(j => (j.lanes?.missing ?? []).map(id => `${j.dir} ${id}`));
  const scheduled = check.jobs.every(j => j.lanes?.scheduled?.length);
  if (check.refused.length || missing.length || !scheduled) {
    return `#612 (ruling 1284): no clean run stated: ${check.refused.length ? 'the judge refused these jobs' : missing.length ? `no admitted, complete record of ${missing.join(', ')}` : 'a job scheduled no lane'}.`;
  }
  const attempts = check.jobs.every(j => Number(j.attempt) === 1) ? 'every job at its first attempt'
    : `rerun, their earlier attempts not read here: ${check.jobs.filter(j => Number(j.attempt) !== 1).map(j => `${j.dir} (attempt ${j.attempt})`).join(', ')}`;
  return `#612 (ruling 1284): no recorded #612 finding (no lane stopped, and no recorded cua call at its engine's deadline; a cell records its last engine request's time alone) `
    + `in the attempts judged here, each run's latest available artifact; ${attempts}.`;
}
// The jobs as the sitting report lists them: each job's runs, run id and attempt, runner and hardware, and why the judge
// refused, when it did. -> [line].
export function renderJobs(check) {
  if (!check) return [];
  const hardware = h => (h ? Object.entries(h).map(([k, v]) => `${k} ${v}`).join(', ') : 'unread');
  const sheet = j => (j.saveSheet?.length ? j.saveSheet.map(s => `${s.id} ${s.status}`).join(', ') : '-');
  return ['## The run jobs (ruling 1228)', '', '| job | runs | run id | attempt | image | VM | hardware | scenes | save sheet |', '|---|---|---|---|---|---|---|---|---|',
    ...[...(check.base ? [{...check.base, dir: `${check.base.dir} (beneath)`}] : []), ...(check.layers ?? []).flatMap(l => l.jobs.map(j => ({...j, dir: `${j.dir} (beneath, layer ${l.runId})`}))), ...check.jobs].map(j => `| ${j.dir} | ${j.runs.join(', ')} | ${j.runId} | ${j.attempt} | ${j.image ?? '-'} | ${j.vm ?? '-'} | ${hardware(j.hardware)} | ${j.scenes?.join(', ') || '-'} | ${sheet(j)} |`),
    '', ...(check.commits ? [`Harness commits: the jobs ${check.commits.jobs.join(', ') || 'none recorded'}${check.base ? `; the base ${check.commits.base?.join(', ') || 'none recorded'}` : ''}.`, ''] : []),
    ...(check.lastJudged ? [`${lastJudgedLine(check.lastJudged)} (recorded, never refused; ruling 1248).`, ''] : []),
    ...check.jobs.flatMap(j => (j.saveSheet ?? []).filter(s => s.status !== 'PASS').map(s => `- ${j.dir} ${s.id}: ${s.status}${s.reason ? ` (${s.reason})` : ''}`)),
    ...(check.jobs.some(j => j.stopped?.length) ? ['', '### Stopped lanes (ruling 1282 (2): recorded, never judged)', '', ...check.jobs.flatMap(stoppedLines), ''] : []),
    ...(check.jobs.some(j => j.slow?.length) ? ['', ...check.jobs.flatMap(slowLines), ''] : []),
    // #612's clean run, said rather than left to an absent section (ruling 1287), and only where every lane the jobs
    // scheduled has an admitted, complete record and the judge refused nothing: a lane with no record could have
    // stopped. The judge reads each run's latest available artifact (.github/workflows/m5-sittings.yml), so a rerun
    // job's earlier attempt is named as unread here. A cell records only its last engine request's time (../native-
    // matrix/lane.mjs engineMetaOf), so the line says what was recorded, never that no request reached its deadline.
    ...(check.jobs.length && !check.jobs.some(j => j.stopped?.length || j.slow?.length) ? ['', cleanLine(check), ''] : []),
    ...(check.refused.length ? [`Refused to judge: ${check.refused.join('; ')}.`, ''] : [])];
}

// I3 of the split review: a run job fails only on a harness or infrastructure stop, never on a verdict (its verdicts ride
// in its sitting.json to the judge, saveSheetVerdict): a step whose check found a runtime error, a driver failure, a
// missing or incomplete record or an unconfirmed cleanup, or a step skipped because a step before it stopped. No report
// at all is a stop. -> [{id, status, reason}].
const STOP = /^(runtime error|driver failure|cleanup|the witness tap's record|the diagnostic's record)/;
export function runJobStops(report) {
  if (!report?.steps) return [{id: 'sitting.json', status: 'FAIL', reason: 'the run job wrote no sitting report'}];
  return report.steps.filter(s => s.status === 'SKIP' || (s.status === 'FAIL' && STOP.test(s.reason ?? ''))).map(s => ({id: s.id, status: s.status, reason: s.reason ?? null}));
}

// The judge's save-sheet verdict (I3): every run asked (`runs`, the dispatch's split_runs) on both lanes must have its
// save-sheet step in some run job's report, else NO VERDICT naming it; a step that ended in a harness stop (a runtime
// error, a skip) is a stop, not judged (NO VERDICT), never the cell's FAIL; else the worst the steps recorded, each
// named. `check`: jobsCheck's. -> {verdict, lines}.
export function saveSheetVerdict(check, {runs}) {
  const steps = (check?.jobs ?? []).flatMap(j => (j.saveSheet ?? []).map(s => ({...s, dir: j.dir})));
  const stopped = s => s.status === 'SKIP' || (s.status === 'FAIL' && STOP.test(s.reason ?? ''));
  const missing = runs.flatMap(run => ['vendor', 'cua'].map(engine => `save-sheet-${engine}-${run}`)).filter(id => !steps.some(s => s.id === id));
  const statuses = [...steps.map(s => (stopped(s) ? 'NO VERDICT' : s.status)), ...missing.map(() => 'NO VERDICT')];
  const verdict = ['FAIL', 'NO VERDICT', 'OWNER', 'PASS'].find(v => statuses.includes(v)) ?? 'NO VERDICT';
  return {verdict, lines: [...steps.map(s => `${s.dir} ${s.id}: ${stopped(s) ? 'stopped, not judged' : s.status}${s.reason ? ` (${s.reason})` : ''}`),
    ...missing.map(id => `${id}: not recorded by any run job`)]};
}

// H1: the base read from its committed directory (docs/evidence/…), judged only when every result.json under it is in
// its digests.sha256 (shasum's format, paths relative to the directory) and matches, every listed file is there, and its
// README names the base run id the dispatch gave. `io`: {digests: text | null, readme: text | null, results: [relative
// path of every result.json], sha(path) -> hex | null}. -> [why it refuses].
export function baseCheck(io, {runId}) {
  if (io.digests === null || io.digests === undefined) return ['the base has no digests.sha256: its records cannot be shown to be the base run\'s'];
  const listed = new Map(io.digests.split('\n').map(l => /^([0-9a-f]{64}) [ *](.+)$/.exec(l.trim())).filter(Boolean).map(([, hash, path]) => [path, hash]));
  const out = [];
  for (const path of io.results) if (!listed.has(path)) out.push(`the base's ${path} is not in digests.sha256`);
  for (const [path, hash] of listed) {
    const got = io.sha(path);
    if (got === null) out.push(`the base's ${path}, in digests.sha256, is missing`);
    else if (got !== hash) out.push(`the base's ${path} does not match digests.sha256 (${got.slice(0, 12)}, listed ${hash.slice(0, 12)})`);
  }
  if (!new RegExp(`actions/runs/${String(runId).replace(/\D/g, '')}\\b`).test(io.readme ?? '') || !/^\d+$/.test(String(runId))) out.push(`the base's README does not name run ${runId}: the directory is not that base`);
  return out;
}

// Ruling 1239: the base of a later filtered run, in layers, rebuilt from raw committed records by the current combine
// and never read from an already combined result: the full run's committed evidence directory first (its records under
// sitting/), then each judged rerun's over it in order (its run jobs' records, jobs/<artifact>/sitting, in name order).
// `list(dir)`: the names in a directory, null when it is not one. -> [{dir, records: [dir]}].
export function baseLayersOf(dirs, {list}) {
  return dirs.map((dir, i) => {
    if (i === 0) return {dir, records: [`${dir}/sitting`]};
    const names = list(`${dir}/jobs`);
    if (!names?.length) throw new Error(`${dir} holds no run jobs (jobs/<artifact>/sitting): a rerun's layer is its run jobs' records`);
    return {dir, records: [...names].sort().map(name => `${dir}/jobs/${name}/sitting`)};
  });
}

// Ruling 1239: a fix of the judge's own (expected/judge-fixes.json, `{about, fixes: [{commit, ruling, ids}]}`): the commit
// that changed how the judge reads the same records, the ruling that approved it and the exact ids (`<section> <id>`)
// it may move. rejudge-base expects a difference it lists; anything outside the list refuses as before.
export const JUDGE_FIXES_FILE = new URL('../native-matrix/expected/judge-fixes.json', import.meta.url);
export function readJudgeFixes(file = JUDGE_FIXES_FILE) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(json?.fixes)) throw new Error(`${file.pathname ?? file}: no fixes list`);
  return json.fixes;
}

// R1 (ruling 1230): the base's stored rows judged by the new judge against its own judgment at its commit (`was`: the
// judge of that commit on the same records), cell by cell. A difference is expected only where this commit's own
// declarations explain it (ruling 1234), never by a list kept beside them:
// - a declared departure (../native-matrix/expected/departures.json) whose row stays judged on both sides and now reads
//   declared;
// - a not-judged rule with a ticket (../native-matrix/not-judged.mjs) whose row leaves the judgment (any verdict, now not
//   judged) and which the rule matches;
// - an accepted miss (departures.json's acceptedMisses, ruling 1240) whose speed row was a miss and now reads accepted,
//   never a held one (ruling 1309: it applies to nothing);
// - an acceptance withdrawn (departures.json's withdrawnAcceptances, ruling 1285) whose speed row was accepted and now
//   reads a miss;
// - a fix of the judge's own (readJudgeFixes, ruling 1239) that lists the cell.
// The declaration counts only when it cites its ruling (`ruling`), whatever the base's commit declared: one with no
// ruling explains nothing, a ticket notwithstanding. Any other difference refuses the judging, naming each cell. ->
// {differences: [{cell, was, now, expected, by?: {kind, declaration, ticket, ruling}}], refused: [why]}.
const rowKey = c => `${c.section} ${c.id}`;
const cites = d => typeof d?.ruling === 'string' && /^\d+$/.test(d.ruling);
function explanationOf({cell, was, now}, {departures, rules, acceptedMisses, withdrawn = [], fixes}) {
  const section = cell.slice(0, cell.indexOf(' ')), id = cell.slice(cell.indexOf(' ') + 1);
  const departure = departures.find(e => rowKey(e) === cell);
  if (departure && was !== 'not judged' && now === 'declared' && cites(departure)) {
    return {kind: 'departure', declaration: departure.decision ?? null, ticket: departure.ticket ?? /#\d+/.exec(departure.decision ?? '')?.[0] ?? null, ruling: departure.ruling};
  }
  const rule = notJudgedRuleOf({section, id}, rules);
  if (rule && was !== 'not judged' && now === 'not judged' && typeof rule.ticket === 'string' && rule.ticket && cites(rule)) {
    return {kind: 'not judged', declaration: rule.condition, ticket: rule.ticket, ruling: rule.ruling};
  }
  const accepted = acceptedMisses.find(e => rowKey(e) === cell && e.held === undefined);
  if (accepted && ['missed', 'missed-remeasured'].includes(was) && now === 'accepted-miss' && cites(accepted)) {
    return {kind: 'accepted miss', declaration: null, ticket: accepted.ticket ?? null, ruling: accepted.ruling};
  }
  const off = withdrawn.find(e => rowKey(e) === cell);
  if (off && was === 'accepted-miss' && ['missed', 'missed-remeasured'].includes(now) && cites(off)) {
    return {kind: 'withdrawn acceptance', declaration: off.why ?? null, ticket: off.ticket ?? null, ruling: off.ruling};
  }
  const fix = fixes.find(f => cites(f) && typeof f.commit === 'string' && f.commit && Array.isArray(f.ids) && f.ids.includes(cell));
  return fix ? {kind: 'fix', declaration: fix.commit, ticket: null, ruling: fix.ruling} : null;
}
export function baseRejudge(was, now, {departures = readDepartures(), rules = NOT_JUDGED_RULES, acceptedMisses = readAcceptedMisses(), withdrawn = readWithdrawnAcceptances(), fixes = readJudgeFixes()} = {}) {
  const before = new Map(was.map(c => [rowKey(c), c.verdict])), after = new Map(now.map(c => [rowKey(c), c.verdict]));
  const differences = [...new Set([...before.keys(), ...after.keys()])].filter(k => before.get(k) !== after.get(k)).map(cell => {
    const d = {cell, was: before.get(cell) ?? 'not judged', now: after.get(cell) ?? 'not judged'};
    const by = explanationOf(d, {departures, rules, acceptedMisses, withdrawn, fixes});
    return {...d, expected: by !== null, ...(by ? {by} : {})};
  });
  const unexpected = differences.filter(d => !d.expected);
  return {differences, refused: unexpected.length ? [`the new judge reads the base differently from its own judgment at its commit: ${unexpected.map(d => `${d.cell} ${d.was}, now ${d.now}`).join('; ')}`] : []};
}
const byText = by => (by.kind === 'fix' ? `expected: the judge's fix ${by.declaration}, ruling ${by.ruling}`
  : `expected: ${by.kind === 'departure' ? 'the declared departure' : by.kind === 'accepted miss' ? 'the accepted miss' : by.kind === 'withdrawn acceptance' ? 'the acceptance withdrawn' : `the not-judged rule ${by.declaration}`}, ticket ${by.ticket ?? 'none'}, ruling ${by.ruling}${by.kind === 'departure' && by.declaration ? `: ${by.declaration}` : ''}`);
export const renderBaseRejudge = r => (r ? ['## The base re-judged (ruling 1230)', '', `The base's records judged by this commit's judge against the judge of ${r.at ?? 'its commit'} on the same records${r.layers?.length > 1 ? `, its layers combined from their raw records by each commit's own combine (ruling 1239): ${r.layers.join(', then ')}` : ''}. A difference is expected only where a declaration of this commit that cites its ruling explains it (ruling 1234).`, '',
  ...(r.differences.length ? r.differences.map(d => `- ${d.cell}: ${d.was}, now ${d.now}${d.by ? ` (${byText(d.by)})` : d.expected ? ' (expected)' : ''}`) : ['- no cell reads differently']), '',
  ...(r.refused.length ? [`Refused to judge: ${r.refused.join('; ')}.`, ''] : []), ...renderReportMoves(r.reportMoves ?? [])] : []);

// Ruling 1248 C: the report-level facts of one judgment (its judge's object; `renderComposingRetries` the renderer of
// the same commit, so each judgment's section reads as its own report printed it). -> {unqualified, owner,
// composingRetries, notInterfering}.
export function reportFactsOf(j, {renderComposingRetries}) {
  const share = engine => `${j.interference[engine].ok}/${j.interference[engine].rows}`;
  return {unqualified: `${j.cells.filter(c => !c.qualifies).length} of ${j.cells.length}`, owner: [...j.owner], composingRetries: renderComposingRetries(j.composingRetries),
    notInterfering: `cua ${share('cua')}, vendor ${share('vendor')}`};
}
// What moved between two judgments' facts (`was` the base's own commit's, `now` this one's), each with its before and
// after; information for the reader, never a check: nothing here refuses (ruling 1248 C). -> [{field, was, now} |
// {field: 'owner lines', left, arrived}].
const sameLines = (a, b) => a.length === b.length && a.every((l, i) => l === b[i]);
export function reportMoves(was, now) {
  const moves = [];
  if (was.unqualified !== now.unqualified) moves.push({field: 'cells that do not qualify', was: was.unqualified, now: now.unqualified});
  const left = was.owner.filter(l => !now.owner.includes(l)), arrived = now.owner.filter(l => !was.owner.includes(l));
  if (left.length || arrived.length) moves.push({field: 'owner lines', left, arrived});
  if (!sameLines(was.composingRetries, now.composingRetries)) moves.push({field: 'the composing-retries section', was: was.composingRetries, now: now.composingRetries});
  if (was.notInterfering !== now.notInterfering) moves.push({field: 'not interfering', was: was.notInterfering, now: now.notInterfering});
  return moves;
}
const quoted = lines => lines.map(l => `    > ${l}`);
function renderReportMoves(moves) {
  if (!moves.length) return [];
  return ['### Report-level changes (informational, never judged; ruling 1248)', '', 'What the report itself prints differently between the two judgments, each with its before and after. Nothing here is compared or refuses.', '',
    ...moves.flatMap(m => (m.field === 'owner lines' ? [...m.left.map(l => `- owner line left: ${l}`), ...m.arrived.map(l => `- owner line arrived: ${l}`)]
      : Array.isArray(m.was) ? [`- ${m.field}: was`, ...quoted(m.was), '  now', ...quoted(m.now)] : [`- ${m.field}: ${m.was}, now ${m.now}`])), ''];
}

// Ruling 1234: a judge-only dispatch (the workflow's jobs_run_id) judges the run jobs of an earlier run of this
// workflow without re-running them. Before anything is judged: that run is this workflow's in this repo (`pin.repo`),
// completed, at the pinned attempt and drawing commit; every artifact the judge picked is among that run's (the API's
// list: its run id and head commit) and the latest attempt of its run job there, that job (of that attempt) concluded
// success, and its records name that run, that attempt and the drawing commit; the runs, filter and speed_extra this
// dispatch gives are what the records ran (their meta.run, the matrix records' meta.filter as `resolveFilter` resolves
// the dispatch's filter, the save-sheet and speed-extra records being there); and nothing under native/, src/ or
// package.json or package-lock.json differs between the drawing and the judging commit (`diff`, the caller's git diff
// over HARNESS_PATHS). jobs-check still
// applies as before. `run`, `jobs`, `artifacts`: the API's run, its jobs of every attempt, its artifacts; `picked`:
// [{name, results}] the artifacts the judge took, by artifact name. -> {runId, attempt, workflow, drawing, judging,
// picked: [{run, name, attempt}], compared, refused: [why]}.
export const SOURCE_WORKFLOW = '.github/workflows/m5-sittings.yml';
// The harness the run jobs ran, which a judge-only dispatch's judging commit must not change (the caller's git diff).
export const HARNESS_PATHS = Object.freeze(['native', 'src', 'package.json', 'package-lock.json']);
const RUN_ARTIFACT = /^m5-sitting-c-run-(\d+)-(\d+)$/;
export function sourceRunCheck({run, jobs = [], artifacts = [], picked = [], pin, inputs, resolveFilter, diff, judging}) {
  const id = String(pin.runId), attempt = Number(pin.attempt), refused = [];
  if (String(run?.id) !== id) refused.push(`the API's run is ${run?.id ?? 'none'}, not the pinned ${id}`);
  if (run?.repository?.full_name !== pin.repo) refused.push(`run ${id} is of ${run?.repository?.full_name ?? 'no repository'}, not ${pin.repo}`);
  if (!String(run?.path ?? '').startsWith(SOURCE_WORKFLOW)) refused.push(`run ${id} is of ${run?.path ?? 'no workflow'}, not ${SOURCE_WORKFLOW}`);
  if (run?.status !== 'completed') refused.push(`run ${id} is ${run?.status ?? 'unread'}, not completed`);
  if (Number(run?.run_attempt) !== attempt) refused.push(`run ${id} is at attempt ${run?.run_attempt ?? 'unread'}, not the pinned ${attempt}: an attempt other than the pinned one is not judged`);
  if (run?.head_sha !== pin.commit) refused.push(`run ${id} ran ${run?.head_sha ?? 'no commit'}, not the pinned drawing commit ${pin.commit}`);
  if (!diff?.clean) refused.push(`the drawing commit and the judging commit differ under ${HARNESS_PATHS.slice(0, -1).join(', ')} or ${HARNESS_PATHS.at(-1)}${diff?.error ? ` (${diff.error})` : ''}: the jobs ran another harness than this judge reads`);
  let want = null;
  const cells = inputs.only.filter(c => c !== SAVE_SHEET_CELL), wantSheet = !inputs.only.length || inputs.only.includes(SAVE_SHEET_CELL);
  if (cells.length) { try { want = [...resolveFilter(cells)].sort(); } catch (error) { refused.push(`this dispatch's filter does not resolve: ${error.message}`); } }
  const out = [];
  for (const {name, results} of picked) {
    const m = RUN_ARTIFACT.exec(name);
    if (!m) { refused.push(`${name} is not a run job's artifact`); continue; }
    const n = Number(m[1]), at = Number(m[2]);
    out.push({run: n, name, attempt: at});
    const listed = artifacts.find(a => a.name === name);
    if (!listed) refused.push(`${name} is not among run ${id}'s artifacts`);
    else {
      if (String(listed.workflow_run?.id) !== id) refused.push(`${name} is run ${listed.workflow_run?.id ?? 'unknown'}'s artifact, not run ${id}'s`);
      if (listed.workflow_run?.head_sha !== pin.commit) refused.push(`${name} was made at ${listed.workflow_run?.head_sha ?? 'no commit'}, not the pinned drawing commit ${pin.commit}`);
      if (listed.expired) refused.push(`${name} has expired`);
    }
    const latest = Math.max(...artifacts.map(a => RUN_ARTIFACT.exec(a.name)).filter(x => x && Number(x[1]) === n).map(x => Number(x[2])));
    if (latest !== at && Number.isFinite(latest)) refused.push(`run job ${n}'s latest attempt among run ${id}'s artifacts is ${latest}; the judge picked ${at}`);
    if (at > attempt) refused.push(`${name} is of attempt ${at}, past the pinned ${attempt}`);
    const job = jobs.find(j => j.name === `split_run (${n})` && Number(j.run_attempt) === at);
    if (job?.conclusion !== 'success') refused.push(`run job ${n} (attempt ${at}) concluded ${job?.conclusion ?? 'unread'}, not success`);
    const ours = results.filter(r => OURS.has(r.result?.cell));
    const elsewhere = ours.filter(r => String(r.result.meta?.runner?.run?.id) !== id || Number(r.result.meta?.runner?.run?.attempt) !== at);
    if (elsewhere.length) refused.push(`${name}: ${elsewhere.length} record(s) name another run or attempt than ${id} attempt ${at}`);
    const commits = [...new Set(ours.map(r => r.result.meta?.commit))];
    if (commits.length !== 1 || commits[0] !== pin.commit) refused.push(`${name}'s records ran ${commits.join(', ') || 'no commit'}, not the pinned drawing commit ${pin.commit}`);
    if (ours.some(r => r.result.meta?.run !== n)) refused.push(`${name}'s records name another run number than ${n}`);
    // The dispatch's inputs against what the records ran.
    const matrix = ours.filter(r => r.result.cell === 'matrix'), sheet = ours.some(r => r.result.cell === 'intervention-save-sheet'), extra = ours.some(r => r.result.cell === 'speed-extra');
    if (extra !== inputs.speedExtra) refused.push(`${name} ${extra ? 'has' : 'has no'} speed-extra records; this dispatch's speed_extra is ${inputs.speedExtra}`);
    if (sheet !== wantSheet) refused.push(`${name} ${sheet ? 'has' : 'has no'} save-sheet records; this dispatch's filter ${wantSheet ? 'runs' : 'does not run'} the save-sheet cell`);
    if (!inputs.only.length) {
      if (!matrix.length || matrix.some(r => r.result.meta?.planId !== 'full')) refused.push(`${name} is ${matrix.length ? 'a filtered rerun' : 'no matrix run'}; this dispatch's filter is empty`);
    } else if (!cells.length) {
      if (matrix.length) refused.push(`${name} ran matrix cells; this dispatch's filter names the save-sheet cell alone`);
    } else if (want) {
      if (!matrix.length) refused.push(`${name} has no matrix records; this dispatch's filter names ${want.length} matrix cell(s)`);
      for (const r of matrix) {
        const got = [...(r.result.meta?.filter ?? [])].sort();
        if (r.result.meta?.planId !== 'filtered') refused.push(`${name} is a full run job; this dispatch's filter names ${want.length} cell(s)`);
        else if (JSON.stringify(got) !== JSON.stringify(want)) {
          const apart = [...got.filter(c => !want.includes(c)), ...want.filter(c => !got.includes(c))];
          refused.push(`${name} ran the filter of ${got.length} cell(s); this dispatch's filter resolves to ${want.length} (they differ in ${apart.slice(0, 3).join(', ')}${apart.length > 3 ? ', …' : ''})`);
        }
      }
    }
  }
  const handed = [...new Set(out.map(p => p.run))].sort((a, b) => a - b), asked = [...inputs.runs].sort((a, b) => a - b);
  if (JSON.stringify(handed) !== JSON.stringify(asked)) refused.push(`the judge was handed runs ${handed.join(', ') || 'none'}; this dispatch's runs are ${asked.join(', ')}`);
  return {runId: id, attempt, workflow: SOURCE_WORKFLOW, status: run?.status ?? null, drawing: pin.commit, judging, picked: out.sort((a, b) => a.run - b.run),
    compared: 'the runs, filter and speed_extra against the run jobs\' own records (meta.run, the matrix records\' meta.filter, the save-sheet and speed-extra records)', refused: [...new Set(refused)]};
}
export const renderSourceRun = r => (r ? ['## The source run (a judge-only dispatch, ruling 1234)', '',
  `- source run: ${r.runId}, attempt ${r.attempt} (${r.workflow}, ${r.status ?? 'unread'})`, `- drawing commit (the run jobs'): ${r.drawing}`, `- judging commit (this judge's): ${r.judging}`,
  ...r.picked.map(p => `- run ${p.run}: ${p.name}, attempt ${p.attempt}`), `- compared: ${r.compared}`, '',
  ...(r.refused.length ? [`Refused to judge: ${r.refused.join('; ')}.`, ''] : [])] : []);
