// accept-native's whole npm test, item 1's in this checkout and item 10's in the clean clone: one run under the hard
// SUITE_TIMEOUT_MS bound (./lib.mjs), judged into one check. `run(command, args, options)` is accept-native's bounded
// runner (./bounded-run.mjs through it): the one seam, so a test stubs it and never runs npm test.
import {fileURLToPath} from 'node:url';
import {judgeSkips, skipReasons, suiteEnv, suiteVerdict, SUITE_TIMEOUT_MS, tapDiagnostics, testReporterEnv, testSummary} from './lib.mjs';

const REPORTER = fileURLToPath(new URL('./suite-reporter.mjs', import.meta.url));
const seconds = ms => `${(ms / 1000).toFixed(1)} s`;
const ended = r => r.timedOut ? `timed out after ${seconds(r.ms)}` : `exit ${r.code ?? r.error ?? r.signal}`;
const noisy = text => /\b(ExperimentalWarning|DeprecationWarning|Warning:)/.test(text);

// -> [the `${label}npm test` check {name, status, detail, totals, diagnostics}].
export async function suiteChecks(cwd, {label, run}) {
  const node = await run('npm', ['test'], {cwd, env: testReporterEnv(suiteEnv(), {reporter: REPORTER}), timeoutMs: SUITE_TIMEOUT_MS});
  const summary = testSummary(node.stdout);
  const {totals} = summary;
  // Keep bounded, scrubbed assertion diagnostics in acceptance.json for both this checkout and the clean clone.
  // The reporter reduces structured events before writing stdout; raw TAP can contain forged framing in object keys.
  // A failure's message and operands are kept scrubbed and capped (tap-diagnostics.mjs); no raw TAP or stderr is
  // persisted. The final report's sentinel scanner still applies.
  const diagnostics = tapDiagnostics(node.stdout);
  const failed = diagnostics.failures.map(failure => failure.name);
  // Skips declared not applicable on this host (lib.mjs DECLARED_SKIPS), judged against the suite's own environment.
  const verdict = node.streamsIncomplete
    ? {status: 'FAIL', reason: `npm test's output did not complete (${ended(node)}): a process kept its pipes open after it exited, so its summary is not evidence`}
    : suiteVerdict({code: node.code, ...summary, skips: judgeSkips(skipReasons(node.stdout), {suites: skipReasons(node.stdout, {suites: true}), env: suiteEnv(), root: cwd})});
  return [{name: `${label}npm test`, status: verdict.status,
    detail: totals ? `${verdict.reason}; ${totals.fail} failed${failed.length ? ` (${failed.join('; ')})` : ''}, ${totals.skipped} skipped, ${totals.todo} TODO in ${seconds(node.ms)}${noisy(node.stdout + node.stderr) || /^# warnings [1-9]/m.test(node.stdout) ? '; output has warnings' : ''}` : `${ended(node)}; ${verdict.reason}${failed.length ? ` (failed before that: ${failed.join('; ')})` : ''}`,
    totals, diagnostics}];
}
