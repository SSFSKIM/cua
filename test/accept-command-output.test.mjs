// accept-native's subprocess reads (scripts/accept/lib.mjs commandOutput) and its suite bound: a read is the whole
// output or a loud failure, never a stdout cut at execFileSync's default 1 MiB (sitting D's first run read 11,227 of
// this repository's ~20k tracked paths that way); and the npm test bound fits a whole suite on a hosted runner.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commandOutput, COMMAND_MAX_BUFFER, OutputOverflow, runItem, SUITE_TIMEOUT_MS} from '../scripts/accept/lib.mjs';

const print = bytes => ['-e', `process.stdout.write('x'.repeat(${bytes}))`];

test('a read above execFileSync\'s default 1 MiB comes back whole', () => {
  const bytes = 3 * 1024 * 1024;
  assert.equal(commandOutput(process.execPath, print(bytes)).length, bytes);
  assert.ok(COMMAND_MAX_BUFFER >= 64 * 1024 * 1024);
});

test('an output past the buffer throws, naming the command and the bound in MiB, rather than returning what was read', () => {
  assert.throws(() => commandOutput(process.execPath, print(3 * 1024 * 1024), {maxBuffer: 2 * 1024 * 1024}),
    error => error instanceof OutputOverflow && /^output of .*node -e .* exceeded 2 MiB/.test(error.message) && !error.message.includes('xxxx'));
});

test('an overflow inside an item becomes that item\'s named FAIL, its partial checks dropped, and the run goes on to its report', async () => {
  const items = [];
  const addItem = (id, title, checks) => items.push({id, title, checks});
  await runItem(10, async () => {
    const partial = [{name: 'README', status: 'PASS'}];
    commandOutput(process.execPath, print(3 * 1024 * 1024), {maxBuffer: 2 * 1024 * 1024});
    addItem(10, 'Packaging', partial);
  }, {addItem});
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].checks.map(c => [c.name, c.status]), [['subprocess output read whole', 'FAIL']]);
  assert.match(items[0].checks[0].detail, /exceeded 2 MiB/);
  // Any other throw is still the run's.
  await assert.rejects(runItem(1, async () => { throw new Error('boom'); }, {addItem}), /boom/);
  // An item that ends normally adds its own result alone.
  await runItem(4, async () => addItem(4, 'verify', []), {addItem});
  assert.deepEqual(items.map(i => i.id), [10, 4]);
});

test('a nonzero exit still returns its stdout (pgrep finding nothing, git grep -l with no match)', () => {
  assert.equal(commandOutput(process.execPath, ['-e', 'process.stdout.write("partial"); process.exit(1)']), 'partial');
  assert.equal(commandOutput('/nonexistent/command-for-the-test', []), '');
});

test('the npm test bound is a hard bound that fits a whole suite on a hosted runner (CI\'s shards take 7 to 9 min each)', () => {
  assert.equal(SUITE_TIMEOUT_MS, 1_800_000);
});
