// The REPL host harness's own process-table read (supervisor-harness.mjs descendants), which every supervisor test's
// teardown runs: a failure names only the operation and its code, never the table it read.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {descendants} from './supervisor-harness.mjs';

test('a process listing that fails names only the operation and its code, never the table it read', () => {
  const table = '4242 1 /usr/bin/some-tool --password hunter2-private-argument\n';
  let thrown;
  try { descendants(1, {run: () => { throw Object.assign(new Error('spawnSync ps ENOBUFS'), {code: 'ENOBUFS', stdout: table, output: [null, table, '']}); }}); } catch (error) { thrown = error; }
  assert.equal(thrown?.message, 'listing processes (ps) failed: ENOBUFS');
  for (const key of ['stdout', 'stderr', 'output', 'cause']) assert.equal(key in thrown, false, key);
  assert.ok(!String(thrown.stack).includes('hunter2'));
  assert.deepEqual(descendants(1, {run: () => '10 1 /bin/a\n11 10 /bin/b\n12 2 /bin/c\n'}).map(p => p.pid), [10, 11]);
});
