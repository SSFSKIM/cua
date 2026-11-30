// The privacy scan's home-path rule (scripts/accept/privacy.mjs): macOS and Linux homes hit, the CI runners' homes
// don't, the scrub keeps what follows the prefix, and the CLI's exit code follows its findings. Names are made up.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homePathHits, scrubHomePaths} from '../scripts/accept/privacy.mjs';

const CLI = fileURLToPath(new URL('../scripts/accept/privacy.mjs', import.meta.url));

test('a macOS or Linux user home is a hit, each occurrence counted', () => {
  assert.equal(homePathHits('cd /Users/alice/work'), 1);
  assert.equal(homePathHits('cd /home/bob.smith/work'), 1);
  assert.equal(homePathHits('/Users/alice/a and /home/bob/b'), 2);
  assert.equal(homePathHits('no home here: /usr/local/bin ~/x'), 0);
});

test('the CI runners homes are not hits, and /Users/Shared is', () => {
  assert.equal(homePathHits('/Users/runner/work and /home/runner/work'), 0);
  assert.equal(homePathHits('/Users/Shared/x'), 1);
  assert.equal(homePathHits('/Users/runner/x /Users/alice/y'), 1);
});

test('the runner exemption holds only for the whole path component', () => {
  assert.equal(homePathHits('/Users/runner/a'), 0);
  assert.equal(homePathHits('/Users/runner'), 0);
  assert.equal(homePathHits('say "/Users/runner" or (/home/runner), /home/runner: x'), 0);
  assert.equal(homePathHits('/Users/runner+x/a'), 1);
  assert.equal(homePathHits('/Users/runner@x/a'), 1);
  assert.equal(homePathHits('/Users/runner-x/a /home/runner.x/a /home/runner_x'), 3);
  assert.equal(scrubHomePaths('/Users/runner+x/a'), '~+x/a');
  assert.equal(scrubHomePaths('"/Users/runner" /Users/runner'), '"/Users/runner" /Users/runner');
});

test('a home name with a non-ASCII character hits and scrubs, in whole, on both systems', () => {
  const mac = '/Users/\u{C8FC}\u{C5F0}/doc', linux = '/home/jos\u{E9}/doc', both = '/Users/ren\u{E9}e-x/a';
  for (const t of [mac, linux, both]) assert.equal(homePathHits(t), 1, t);
  assert.equal(scrubHomePaths(mac), '~/doc');
  assert.equal(scrubHomePaths(linux), '~/doc');
  assert.equal(scrubHomePaths(both), '~/a');
  assert.equal(homePathHits('/Users/runner\u{E9}/a'), 1);
  // as the CLI reads it: UTF-8 bytes seen as latin1
  const seen = Buffer.from(mac, 'utf8').toString('latin1');
  assert.equal(homePathHits(seen), 1);
  assert.equal(Buffer.from(scrubHomePaths(seen), 'latin1').toString('utf8'), '~/doc');
});

test('the scrub replaces each non-runner prefix with ~, keeps the suffix, and leaves runner homes alone', () => {
  assert.equal(scrubHomePaths('/Users/alice/x/y'), '~/x/y');
  assert.equal(scrubHomePaths('a=/home/bob/z b=/Users/alice'), 'a=~/z b=~');
  const keep = 'at /Users/runner/w and /home/runner/w';
  assert.equal(scrubHomePaths(keep), keep);
  assert.equal(homePathHits(scrubHomePaths('/Users/alice/x /home/bob/y /Users/Shared/z')), 0);
});

test('the CLI exits 1 and names a planted file without its text, and 0 on clean ones', () => {
  const dir = mkdtempSync(join(tmpdir(), 'privacy-'));
  try {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'clean.log'), 'ran in /Users/runner/work\n');
    writeFileSync(join(dir, 'sub', 'planted.log'), 'cwd /home/alice/proj\n');
    const dirty = spawnSync(process.execPath, [CLI, dir], {encoding: 'utf8'});
    assert.equal(dirty.status, 1);
    assert.equal(dirty.stdout, `${join(dir, 'sub', 'planted.log')} (home path)\n`);
    assert.ok(!dirty.stdout.includes('alice'));
    writeFileSync(join(dir, 'sub', 'planted.log'), scrubHomePaths(readFileSync(join(dir, 'sub', 'planted.log'), 'utf8')));
    const clean = spawnSync(process.execPath, [CLI, dir, join(dir, 'clean.log')], {encoding: 'utf8'});
    assert.equal(clean.status, 0);
    assert.equal(clean.stdout, '');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
