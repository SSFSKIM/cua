// accept-native's subprocess reads (scripts/accept/lib.mjs commandOutput) and its suite bound: a read is the whole
// output or a loud failure, never a stdout cut at execFileSync's default 1 MiB (sitting D's first run read 11,227 of
// this repository's ~20k tracked paths that way); and the npm test bound fits a whole suite on a hosted runner.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commandOutput, COMMAND_MAX_BUFFER, SUITE_TIMEOUT_MS} from '../scripts/accept/lib.mjs';

const print = bytes => ['-e', `process.stdout.write('x'.repeat(${bytes}))`];

test('a read above execFileSync\'s default 1 MiB comes back whole', () => {
  const bytes = 3 * 1024 * 1024;
  assert.equal(commandOutput(process.execPath, print(bytes)).length, bytes);
  assert.ok(COMMAND_MAX_BUFFER >= 64 * 1024 * 1024);
});

test('an output past the buffer throws, naming the command, rather than returning what was read', () => {
  assert.throws(() => commandOutput(process.execPath, print(4096), {maxBuffer: 1024}), /output exceeded 1024 bytes.*truncated/);
});

test('a nonzero exit still returns its stdout (pgrep finding nothing, git grep -l with no match)', () => {
  assert.equal(commandOutput(process.execPath, ['-e', 'process.stdout.write("partial"); process.exit(1)']), 'partial');
  assert.equal(commandOutput('/nonexistent/command-for-the-test', []), '');
});

test('the npm test bound is a hard bound that fits a whole suite on a hosted runner (CI\'s shards take 7 to 9 min each)', () => {
  assert.equal(SUITE_TIMEOUT_MS, 1_800_000);
});
