// A stopped lane's capture, the controller's side (ruling 1282 (2); run 46183449035's run job 1, #612). A lane that
// stops is captured at the first point the run knows it stopped, before anything of it is torn down (./run.mjs):
//   lane timeout   the lane gave up on a call (./steps.mjs guardLane), before the error leaves the call
//   lane connect   the lane stopped while it connected (./lane.mjs connectLane), before its client is closed
//   launch row     a launch row threw, before its cleanup quits the app it launched
//   input sections a lane error is leaving the input sections, before the owner's input source is restored
//   windowless     a lane error is leaving the windowless app's background section, before that app is quit
//   run end        the fallback, before the witness is finished, the lane closed and the put-back runs
// once only (snapshotStop: the first point's capture is the run's). Its serve, its host and its engine are sampled as
// the stop found them (./stop-capture.mjs, on the device), while the call the lane gave up on is still listened to: a
// late answer is recorded with when it came against the capture (before, during, or after it, the last approximate,
// since the run's device steps after the capture hold the controller's event loop), its transport and its engine's
// outcome (./lane.mjs outcomeOf), never a value.
//
// Admitted only when the run's hosted attestation verified this job's VM (meta.runner, ../hosted-sittings/runner.mjs
// hostedRunOf), never on the environment alone; the device checks its own record again before it takes any path. The
// controller's part and the device's fit one budget (CAPTURE_BUDGET_MS): the ssh is killed at what the budget leaves,
// and the device's own bound is that less DEVICE_MARGIN_MS, past which it kills its command groups itself.
//
// What is published (CAPTURE_FILE beside the run's result, so the job's artifact carries it, and its index in
// meta.stopCapture) is the device's answer projected again here through the one fixed schema (./stop-capture-parse.mjs
// projectCapture): fixed fields of checked types, unknown keys dropped at every level, every string gated (refusals
// counted, `refusedHere`). It is held in memory and written only after the put-back (writeStopCapture), so a write
// that hangs cannot delay the teardown. The serve's stderr is its size alone. Recorded, never judged.
import * as fs from 'node:fs';
import {join} from 'node:path';
import {projectCapture} from './stop-capture-parse.mjs';
import {REFUSALS} from './stop-capture.mjs';

export const CAPTURE_BUDGET_MS = 100_000;
export const DEVICE_MARGIN_MS = 10_000;
export const CAPTURE_FILE = 'stop-capture.json';
export const NOT_ADMITTED = 'not captured: the run\'s hosted-runner attestation (meta.runner) did not verify this job\'s VM, so nothing is sampled';
export const NO_LANE = 'not captured: the run stopped before its preflight named the lane\'s engine';
const ENGINE_STDERR = 'none: the engine is launched by open and logs to the unified log (subsystem io.github.ssfskim.cua.engine), counted in the capture\'s log';

// Whether the run may be captured: hosted, and attested by the device's own record of this job's run on this VM.
export const captureAdmitted = meta => meta?.hosted === true && meta.runner?.kind === 'github-hosted' && /^\d+$/.test(meta.runner?.run?.id ?? '') && /^\d+$/.test(meta.runner?.run?.attempt ?? '');

// The call the lane gave up on, as the capture keeps it: its label and sample, when it was sent, the lane's limit, and
// whether, when and with what it answered (outcomeOf's), and when against the capture.
function inFlightOf(t, capture) {
  if (!t) return null;
  const c = t.call;
  const when = !c.answered ? null : c.answeredAt < capture.startedAt ? 'before' : capture.endedAt === null || c.answeredAt <= capture.endedAt ? 'during' : 'after';
  return {label: t.label, sample: t.sample, sentAt: c.sentAt, limitMs: c.limitMs, answered: c.answered, answeredAt: c.answeredAt, durationMs: c.durationMs, answer: c.answer,
    ...(when ? {when, ...(when === 'after' ? {approximate: true} : {})} : {})};
}
const errorOf = error => (error?.killed || error?.signal === 'SIGKILL' ? 'the capture\'s budget was spent: its ssh was killed'
  : Number.isInteger(error?.code) ? `the device's capture exited ${error.code}` : 'the device\'s capture failed');

// The run's capture, taken once: the first caller's point (`where`) is the run's. -> a promise of nothing.
export function snapshotStop(ctx, where, client = ctx.lane?.client ?? null) {
  ctx.stopSnapshot ??= takeSnapshot(ctx, where, client).catch(() => { ctx.meta.stopCapture = {captured: false, where, error: 'the capture failed on the controller'}; });
  return ctx.stopSnapshot;
}
async function takeSnapshot(ctx, where, client) {
  if (!captureAdmitted(ctx.meta)) { ctx.meta.stopCapture = {captured: false, where, skipped: NOT_ADMITTED}; return; }
  if (!ctx.captureSpec) { ctx.meta.stopCapture = {captured: false, where, skipped: NO_LANE}; return; }
  const {lane, since} = ctx.captureSpec, run = ctx.meta.runner.run;
  const t0 = Date.now(), capture = {startedAt: new Date(t0).toISOString(), endedAt: null};
  ctx.stopCaptureWindow = capture;
  const timeoutMs = CAPTURE_BUDGET_MS - (Date.now() - t0);
  let answer = null, error = null;
  try {
    answer = await ctx.ops.liveAsync(['stop-capture', '--run', ctx.run, '--since', String(since), '--runner-run', `${run.id}:${run.attempt}`, '--bound-ms', String(timeoutMs - DEVICE_MARGIN_MS),
      ...(lane.engineExec ? ['--engine-exec', lane.engineExec] : ['--helper-root', lane.helperRoot])], {timeoutMs});
  } catch (e) { error = errorOf(e); }
  capture.endedAt = new Date().toISOString();
  const counts = {}, kept = answer?.hosted === true ? projectCapture(answer, counts) : null;
  const stderr = client?.stderrTail?.() ?? null;
  if (kept) ctx.stopCaptureRecord = {where, ...kept, refusedHere: counts};
  ctx.meta.stopCapture = {captured: kept !== null, where, startedAt: capture.startedAt, endedAt: capture.endedAt, budgetMs: CAPTURE_BUDGET_MS, ...(error ? {error} : {}),
    ...(answer && !kept ? {skipped: REFUSALS.includes(answer.skipped) ? answer.skipped : 'the device captured nothing'} : {}),
    ...(kept ? {file: CAPTURE_FILE, boundMs: kept.boundMs, spentMs: kept.spentMs, steps: kept.steps, processes: kept.processes, reports: (kept.reports ?? []).length, apps: kept.apps,
      unparsed: kept.unparsed ?? {}, refusedHere: counts} : {}),
    stderr: {serve: stderr === null ? 'none: the lane\'s client kept no stderr' : {bytes: Buffer.byteLength(stderr), lines: stderr.split('\n').filter(Boolean).length}, engine: ENGINE_STDERR},
    inFlight: inFlightOf(ctx.laneTimeout ?? null, capture)};
}

// The in-flight call as it stands once the capture is over (./run.mjs, before the lane's client is closed): an
// answer that came after the capture ended is recorded, its time approximate.
export function finishStopCapture(ctx) {
  if (ctx.meta.stopCapture && ctx.stopCaptureWindow && ctx.laneTimeout) ctx.meta.stopCapture.inFlight = inFlightOf(ctx.laneTimeout, ctx.stopCaptureWindow);
}

// The capture's file, written once the put-back is over (./run.mjs): a write that fails is said on the index, never
// thrown.
export function writeStopCapture(ctx) {
  if (!ctx.stopCaptureRecord || !ctx.out) return;
  try {
    fs.mkdirSync(ctx.out, {recursive: true});
    fs.writeFileSync(join(ctx.out, CAPTURE_FILE), `${JSON.stringify(ctx.stopCaptureRecord, null, 2)}\n`, {mode: 0o644});
  } catch (error) { if (ctx.meta.stopCapture) ctx.meta.stopCapture.writeError = typeof error?.code === 'string' && /^E[A-Z]+$/.test(error.code) ? error.code : 'unwritten'; }
}
