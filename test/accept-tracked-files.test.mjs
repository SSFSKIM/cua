// Acceptance 10's tracked-file check (scripts/accept/tracked-files.mjs; ruling 1310): a tracked log is allowed only
// under docs/evidence/ and docs/doperpowers/research/, and every such log passes the evidence privacy scan; archives,
// runtimes, credentials and tokens stay forbidden everywhere, those trees included. Fixtures only, never the real tree.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homedir} from 'node:os';
import {isExemptLog, namesOtherHome, privacyRules, trackedFileChecks} from '../scripts/accept/tracked-files.mjs';

// Assembled at run time, so this file holds no token-shaped string the tracked-file scan would flag.
const token = () => ['gh', 'p_', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('');
const jwt = () => ['ey', 'JhbGciOiJIUzI1NiJ9', '.', 'eyJzdWIiOiIxIn0'].join('');
const OTHER_HOME = '/Users/someone-else';
const HOME = '/Users/the-owner';

const run = (files, home = HOME) => {
  const result = trackedFileChecks({tracked: Object.keys(files), read: p => files[p], exists: p => p in files, home});
  return {...result, byName: Object.fromEntries(result.checks.map(c => [c.name, c]))};
};
const FORBIDDEN = 'nothing tracked is an archive, runtime, credential, log or machine-specific token';
const LOGS = 'every tracked evidence log passes the privacy scan';

test('a log is exempt only under docs/evidence/ and docs/doperpowers/research/', () => {
  assert.equal(isExemptLog('docs/evidence/2026-11-29-x/sitting/logs/a.log'), true);
  assert.equal(isExemptLog('docs/doperpowers/research/x/m2b/hold10/matrix-cua.log'), true);
  for (const path of ['docs/other/x.log', 'logs/server.log', 'docs/evidence-x.log', 'scripts/docs/evidence/x.log', 'docs/evidence/x.sock']) assert.equal(isExemptLog(path), false, path);
});

test('an exempt clean log passes both checks; the runner\'s own home is not a hit', () => {
  const {byName} = run({'docs/evidence/run/logs/step.log': 'ok: /Users/runner/work/_temp/x and /home/runner/work; done\n', 'src/a.mjs': 'export {};\n'});
  assert.equal(byName[FORBIDDEN].status, 'PASS');
  assert.equal(byName[LOGS].status, 'PASS');
  assert.match(byName[LOGS].detail, /1 exempt log/);
});

test('an exempt log with a token-shaped string fails, by file and rule, never the text', () => {
  for (const planted of [token(), jwt()]) {
    const {byName} = run({'docs/evidence/run/logs/step.log': `line: ${planted}\n`});
    assert.equal(byName[LOGS].status, 'FAIL');
    assert.match(byName[LOGS].detail, /docs\/evidence\/run\/logs\/step\.log \(token\)/);
    assert.ok(!byName[LOGS].detail.includes(planted));
  }
});

test('an exempt log naming another user\'s home fails; so does one naming the current user\'s', () => {
  for (const text of [`cwd ${OTHER_HOME}/x`, 'cwd /home/someone/x', `cwd ${HOME}/Developer`]) {
    const {byName} = run({'docs/doperpowers/research/r/a.log': text});
    assert.equal(byName[LOGS].status, 'FAIL', text);
    assert.match(byName[LOGS].detail, /a\.log \(home path\)/);
    assert.ok(!byName[LOGS].detail.includes('someone') && !byName[LOGS].detail.includes('the-owner'));
  }
  // This account's own home, read as it is, is a hit wherever it lies.
  assert.deepEqual(privacyRules(`at ${homedir()}/x`, homedir()).includes('home path'), homedir() !== '/Users/runner' && homedir() !== '/home/runner');
});

// Whole-branch review sweep#2: an exempt log is scanned with the evidence privacy scan's own rules (privacy.mjs, all
// eight, its allowances included), reported by its labels: a public or Tailscale-range address is a hit; the words
// MacBook and Mac mini, tailscale and tailnet, and the reserved example domains are not.
test('an exempt log is scanned with every evidence privacy rule: emails, machine and tailnet names, addresses, keys', () => {
  const at = ['someone', '@', 'corp-mail.com'].join('');
  assert.deepEqual(privacyRules(`mail ${at}`, HOME), ['email']);
  assert.deepEqual(privacyRules('host my-box.local up', HOME), ['machine name']);
  assert.deepEqual(privacyRules('box.tail1234.ts.net', HOME), ['tailnet']);
  assert.deepEqual(privacyRules('peer 100.101.102.103 answered', HOME), ['ipv4']);
  assert.deepEqual(privacyRules('peer 2606:4700::1111 answered', HOME), ['ipv6']);
  assert.deepEqual(privacyRules(['-----BEGIN', 'OPENSSH PRIVATE KEY-----'].join(' '), HOME), ['private key']);
  for (const clean of ['the MacBook answered', 'the Mac mini answered', 'via tailscale on the tailnet', `mail ${['a', '@', 'example.org'].join('')}`,
    'nothing private: 3 cells, 0 failed, 127.0.0.1 and 10.0.0.2 and host.local']) assert.deepEqual(privacyRules(clean, HOME), [], clean);
  const {byName} = run({'docs/evidence/run/logs/step.log': 'peer 100.101.102.103\n'});
  assert.equal(byName[LOGS].status, 'FAIL');
  assert.match(byName[LOGS].detail, /step\.log \(ipv4\)/);
  assert.ok(!byName[LOGS].detail.includes('100.101'));
});

test('a log outside the allowlist still fails, docs/ included; archives, credentials and tokens fail inside the trees too', () => {
  const {byName} = run({'docs/other/x.log': 'clean\n'});
  assert.equal(byName[FORBIDDEN].status, 'FAIL');
  assert.match(byName[FORBIDDEN].detail, /docs\/other\/x\.log \(a log or socket\)/);
  const inside = run({'docs/evidence/run/runtime.zip': '', 'docs/evidence/run/auth.json': '', 'docs/evidence/run/x.sock': ''});
  assert.equal(inside.byName[FORBIDDEN].status, 'FAIL');
  for (const p of ['runtime.zip', 'auth.json', 'x.sock']) assert.match(inside.byName[FORBIDDEN].detail, new RegExp(p.replace('.', '\\.')));
  // A token in tracked code fails as before.
  const code = run({'src/a.mjs': `const t = '${token()}';\n`});
  assert.equal(code.byName[FORBIDDEN].status, 'FAIL');
  assert.match(code.byName[FORBIDDEN].detail, /src\/a\.mjs \(token-like string\)/);
});

test('with no exempt log the privacy check passes, saying none was there', () => {
  const {byName} = run({'src/a.mjs': 'export {};\n'});
  assert.equal(byName[LOGS].status, 'PASS');
  assert.match(byName[LOGS].detail, /0 exempt logs/);
});

test('on a hosted runner, code naming the runner\'s own home is no leak; a token in it still is', () => {
  const files = {'test/x.test.mjs': "const home = '/Users/runner/work/x';\n"};
  assert.equal(run(files, '/Users/runner').byName[FORBIDDEN].status, 'PASS');
  assert.equal(run(files, '/Users/runner').byName[LOGS].status, 'PASS');
  // The same file on a person's Mac whose home it names fails, as before.
  assert.equal(run({'test/x.test.mjs': `const home = '${HOME}/x';\n`}).byName[FORBIDDEN].status, 'FAIL');
  assert.equal(run({'test/x.test.mjs': `const t = '${token()}';\n`}, '/Users/runner').byName[FORBIDDEN].status, 'FAIL');
});

// The runner's home is exempt only as a whole path component (main's scripts/accept/privacy.mjs semantics).
test('the runner\'s home is exempt only as a whole component: runner+x is a hit; runner/, runner at the end and runner" are not', () => {
  for (const text of ['/Users/runner+x/work', '/home/runner+x', '/Users/runnerx/a', '/Users/runner.old/a', '/Users/runner-2/a']) assert.equal(namesOtherHome(text), true, text);
  for (const text of ['/Users/runner/work', 'cd /Users/runner', '"/Users/runner"', 'HOME=/home/runner', '(/Users/runner) and /home/runner:/bin']) assert.equal(namesOtherHome(text), false, text);
  assert.equal(namesOtherHome('/Users/runner/x and /Users/someone/y'), true, 'one other home among runner paths');
  assert.deepEqual(privacyRules('cwd /Users/runner+x/work', '/Users/runner'), ['home path']);
});

test('an exempt tracked log that cannot be read fails the check, by its name', () => {
  const files = {'docs/evidence/run/logs/ok.log': 'clean\n'};
  const result = trackedFileChecks({tracked: ['docs/evidence/run/logs/ok.log', 'docs/evidence/run/logs/gone.log'],
    read: p => { if (!(p in files)) throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'}); return files[p]; }, exists: p => p in files, home: HOME});
  const logs = result.checks.find(c => c.name === LOGS);
  assert.equal(logs.status, 'FAIL');
  assert.match(logs.detail, /2 exempt logs scanned/);
  assert.match(logs.detail, /docs\/evidence\/run\/logs\/gone\.log \(unreadable\)/);
});
