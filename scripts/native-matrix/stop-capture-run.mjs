// A stopped lane's capture, the controller's side (ruling 1282 (2); run 46183449035's run job 1, #612). A lane that
// ends incomplete (a lane timeout, a Stop, a guard's stop, FixtureChanged, a thrown error) is captured before anything
// of it is torn down (./run.mjs: before the witness is finished, the lane closed and the put-back's scenes-down and
// apps-check run), so its serve, its host and its engine are sampled as the stop found them (./stop-capture.mjs, on the
// device). Beside the device's capture: the call the lane gave up on, still listened to (./lane.mjs LaneTimeout),
// whether it answered, when, and with what; and the serve's stderr as it stands (the engine has none: it is launched
// by open and logs to the unified log, which the capture holds). Only on a GitHub-hosted runner.
//
// Every text is redacted (./stop-capture-redact.mjs) and written beside the run's result (`stop-capture-*.txt`), so the
// job's artifact carries it; meta.stopCapture is its index: the files, the redactions by pattern, the steps and their
// bounds, the processes sampled, the scene apps running and the front app at the stop, the in-flight call. Recorded,
// never judged.
import * as fs from 'node:fs';
import {join} from 'node:path';
import {LIMITS, redactText} from './stop-capture-redact.mjs';
import {OFF_HOSTED} from './stop-capture.mjs';

// How long a call the lane gave up on is waited for before the device is sampled: a late answer's time is then exact.
export const LATE_WAIT_MS = 15_000;
const ENGINE_STDERR = 'none: the engine is launched by open and logs to the unified log (subsystem io.github.ssfskim.cua.engine), in stop-capture-log.txt';
const fileName = (...parts) => `stop-capture-${parts.map(p => String(p).replace(/[^\w.-]+/g, '-')).join('-')}.txt`;

// The call the lane gave up on, as the capture keeps it: its label and sample, when it was sent, the lane's limit, and
// whether, when and with what it answered (ok or an error name), never a value.
const inFlightOf = t => (t ? {label: t.label, sample: t.sample, sentAt: t.call.sentAt, limitMs: t.call.limitMs, answered: t.call.answered,
  answeredAt: t.call.answeredAt, durationMs: t.call.durationMs, answer: t.call.answer} : null);

// `lane`: {engineExec} or {helperRoot}, the lane's engine as ./stop-capture.mjs finds it; `since`: the run's start (ms).
export async function captureStop(ctx, {lane, since, client = null}) {
  if (ctx.meta.hosted !== true) { ctx.meta.stopCapture = {captured: false, skipped: OFF_HOSTED}; return; }
  const late = ctx.laneTimeout ?? null;
  if (late && !late.call.answered) await Promise.race([late.call.settled, ctx.sleep(LATE_WAIT_MS)]);
  const startedAt = new Date().toISOString();
  let answer = null, error = null;
  try { answer = ctx.ops.live(['stop-capture', '--run', ctx.run, '--since', String(since), ...(lane.engineExec ? ['--engine-exec', lane.engineExec] : ['--helper-root', lane.helperRoot])]); } catch (e) { error = String(e.message).slice(0, 300); }
  // An answer that came while the device was read is seen once the event loop runs again; its time is then approximate.
  await new Promise(done => setImmediate(done));
  const inFlight = inFlightOf(late);
  if (inFlight?.answered && inFlight.answeredAt > startedAt) inFlight.answeredDuringCapture = true;
  const counts = {}, files = [];
  const write = (name, text, options) => {
    const redacted = redactText(text, counts, options);
    if (ctx.out) fs.mkdirSync(ctx.out, {recursive: true});
    if (ctx.out) fs.writeFileSync(join(ctx.out, name), redacted.endsWith('\n') ? redacted : `${redacted}\n`, {mode: 0o644});
    files.push(name);
  };
  const stderr = client?.stderrTail?.() ?? null;
  if (stderr) write(fileName('serve-stderr'), stderr);
  if (answer?.hosted === true) {
    for (const s of answer.samples ?? []) if (s.text) write(fileName(s.tool, s.role, s.pid), s.text);
    if (answer.log?.text) write(fileName('log'), answer.log.text, {log: true});
    for (const [i, r] of (answer.reports ?? []).entries()) if (r.text) write(fileName('report', i + 1, redactText(r.name, counts)), r.text);
  }
  ctx.meta.stopCapture = {captured: answer?.hosted === true, at: answer?.at ?? startedAt, ...(error ? {error} : {}), ...(answer && answer.hosted !== true ? {skipped: answer.skipped ?? 'the device captured nothing'} : {}),
    ...(answer?.hosted === true ? {boundMs: answer.boundMs, spentMs: answer.spentMs, steps: answer.steps, processes: answer.processes,
      samples: (answer.samples ?? []).map(s => ({role: s.role, pid: s.pid, name: s.name, tool: s.tool, timedOut: s.timedOut, exit: s.exit})),
      log: {timedOut: answer.log?.timedOut === true, exit: answer.log?.exit ?? null, truncated: answer.log?.truncated === true},
      reports: (answer.reports ?? []).length, apps: answer.apps} : {}),
    stderr: {serve: stderr ? 'stop-capture-serve-stderr.txt' : 'none: the lane\'s client kept no stderr', engine: ENGINE_STDERR},
    inFlight, files, redactions: counts, redactionLimits: LIMITS};
}
