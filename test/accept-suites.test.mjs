// accept-native's two npm tests (scripts/accept/suites.mjs): item 1's in the checkout and item 10's in the clean clone
// both run under the hard SUITE_TIMEOUT_MS bound. The runner is stubbed: no npm test runs here.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SUITE_TIMEOUT_MS} from '../scripts/accept/lib.mjs';
import {suiteChecks} from '../scripts/accept/suites.mjs';

const SUMMARY = '# tests 2\n# suites 0\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n';

test('both npm invocations, the checkout\'s and the clean clone\'s, pass the hard suite bound', async () => {
  const asked = [];
  const run = async (command, args, options) => { asked.push({command, args, cwd: options.cwd, timeoutMs: options.timeoutMs}); return {code: 0, stdout: SUMMARY, stderr: '', ms: 1000}; };
  const [checkout] = await suiteChecks('/repo', {label: '', run});
  const [clone] = await suiteChecks('/tmp/clone/cua', {label: 'clean clone: ', run});
  assert.deepEqual(asked, [
    {command: 'npm', args: ['test'], cwd: '/repo', timeoutMs: SUITE_TIMEOUT_MS},
    {command: 'npm', args: ['test'], cwd: '/tmp/clone/cua', timeoutMs: SUITE_TIMEOUT_MS},
  ]);
  assert.deepEqual([checkout.name, clone.name], ['npm test', 'clean clone: npm test']);
  // A run the bound stopped is a FAIL that says so.
  const [stopped] = await suiteChecks('/repo', {label: '', run: async () => ({code: null, timedOut: true, stdout: '', stderr: '', ms: SUITE_TIMEOUT_MS})});
  assert.equal(stopped.status, 'FAIL');
  assert.match(stopped.detail, /^timed out after 1800\.0 s/);
});

test('accept-native runs npm test only through suiteChecks, at item 1 and at item 10\'s clean clone', () => {
  const source = readFileSync(new URL('../scripts/accept-native.mjs', import.meta.url), 'utf8');
  assert.equal(/run\('npm', \['test'\]/.test(source), false, 'no npm test run of its own');
  assert.match(source, /const suites = \(cwd, \{label\}\) => suiteChecks\(cwd, \{label, run\}\);/);
  assert.deepEqual([...source.matchAll(/await suites\((\w+), \{label: '([^']*)'\}\)/g)].map(m => [m[1], m[2]]), [['REPO', ''], ['dir', 'clean clone: ']]);
});
