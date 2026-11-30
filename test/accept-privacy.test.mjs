// The privacy scan's home-path rule (scripts/accept/privacy.mjs): macOS and Linux homes hit, the CI runners' homes
// don't, the scrub keeps what follows the prefix, and the CLI's exit code follows its findings. Names are made up.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homePathHits, LOCAL_HOST, PLACEHOLDER_HOMES, RULES, ruleHits, scrubHomePaths} from '../scripts/accept/privacy.mjs';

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
  assert.equal(homePathHits('**/Users/owner** and *"/home/user"*'), 0);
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

test('the placeholder homes are allowed as whole components, and a placeholder scrub yields them with the suffix kept', () => {
  assert.deepEqual(PLACEHOLDER_HOMES, {'/Users': '/Users/owner', '/home': '/home/user'});
  assert.equal(homePathHits('/Users/owner/a /home/user/b "/Users/owner" (/home/user)'), 0);
  assert.equal(homePathHits('/Users/owner+x/a /home/user-x /Users/ownerx /home/users/a'), 4);
  assert.equal(scrubHomePaths('/Users/alice/x/y', {placeholders: true}), '/Users/owner/x/y');
  assert.equal(scrubHomePaths('/home/bob/z /Users/\u{C8FC}\u{C5F0}', {placeholders: true}), '/home/user/z /Users/owner');
  const keep = '/Users/runner/w /Users/owner/w /home/user/w ~/w';
  assert.equal(scrubHomePaths(keep, {placeholders: true}), keep);
  assert.equal(scrubHomePaths(keep), keep);
  const out = scrubHomePaths('/Users/alice/a /home/bob/b /Users/Shared/c', {placeholders: true});
  assert.equal(out, '/Users/owner/a /home/user/b /Users/owner/c');
  assert.equal(homePathHits(out), 0);
  assert.equal(scrubHomePaths(out, {placeholders: true}), out);
});

test('an all-x home is allowed as a whole component, and a same-length scrub keeps the name length', () => {
  assert.equal(homePathHits('/Users/xxx/a /home/xxxxxx/b "/Users/x"'), 0);
  assert.equal(homePathHits('/Users/xxy/a /home/xx-x/b /Users/xxx+1/c /Users/Xxx/d'), 4);
  assert.equal(scrubHomePaths('/Users/alice/a /home/bob/b /Users/xxx/c /Users/runner/d', {sameLength: true}), '/Users/xxxxx/a /home/xxx/b /Users/xxx/c /Users/runner/d');
  assert.equal(scrubHomePaths('/Users/\u{C8FC}\u{C5F0}/a', {sameLength: true}), '/Users/xx/a');
  const out = scrubHomePaths('/Users/alice/a /home/bob/b', {sameLength: true});
  assert.equal(homePathHits(out), 0);
  assert.equal(scrubHomePaths(out, {sameLength: true}), out);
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

// Rules beyond the home path (ruling 1312 follow-up). Values are made up; credential shapes are built at run time.
const hit = (id, text) => ruleHits(text, [id])[id] ?? 0;
const scrubLocalHosts = (text) => text.replace(LOCAL_HOST, 'host.local');

test('email: an address hits; placeholders, noreply addresses, version strings, file and unit names, and package role lines do not', () => {
  assert.equal(hit('email', 'mail alice@corp.test-co.io now'), 1);
  assert.equal(hit('email', 'a@mail.alice-co.dev, b@alice-co.dev'), 2);
  assert.equal(hit('email', 'x@example.com y@sub.example.org noreply@github.com 12345+bob@users.noreply.github.com noreply@anthropic.com'), 0);
  assert.equal(hit('email', 'pkg@1.2.3 @types/node name@1.0.0-beta.1'), 0);
  assert.equal(hit('email', 'user@1000.service and schema@2025-06-18.json and cua@host.sock'), 1);
  assert.equal(hit('email', 'Package: x\nMaintainer: Some Team <team@vendor-co.org>\nUploaders: A <a@vendor-co.org>\nDepends: y\n'), 0);
  assert.equal(hit('email', 'Contact: Some Team <team@vendor-co.org>'), 1);
});

test('tailnet: a .ts.net host hits; the words tailscale and tailnet do not', () => {
  assert.equal(hit('tailnet', 'host.tail1234.ts.net'), 1);
  assert.equal(hit('tailnet', 'ssh a.b.TS.NET and c-d.ts.net:22'), 2);
  assert.equal(hit('tailnet', 'Tailscale up; my tailnet; a network tailored to taste; ts.net'), 0);
});

test('machine name: a .local hostname hits except host.local; the words MacBook and Mac mini, and ~/.local, do not', () => {
  assert.equal(hit('machine', 'ping alice-laptop.local and bob.lan.local'), 2);
  assert.equal(hit('machine', 'ping host.local'), 0);
  assert.equal(hit('machine', "Alice's MacBook Pro, a Mac mini, ~/.local/share, settings.local.json, a local file, localhost"), 1);
  assert.equal(scrubLocalHosts('x alice-laptop.local, a.b.local:80 host.local'), 'x host.local, host.local:80 host.local');
});

// Whole-branch review scalpel-1#5: a GitHub-hosted runner's hostname has no `.local` in a macOS diagnostic report's
// name: two short groups, then a UUID and a group of 12 hex digits. It is a machine name; the placeholder committed
// evidence carries (`runner-host`, its identifiers x's) is not. Made-up values.
test('machine name: a hosted runner\'s hostname without .local hits, in a report name too; the runner-host placeholder does not', () => {
  const host = ['zz00', 'qq111', '0123abcd', '4567', '89ab', 'cdef', '0123456789ab', 'ba9876543210'].join('-');
  assert.equal(hit('machine', `mds_stores_mds_stores_2026-11-29-004945_${host}.diag`), 1);
  assert.equal(hit('machine', `hostname ${host} up`), 1);
  assert.equal(hit('machine', `${host}.local`), 1, 'once, not once per rule');
  assert.equal(hit('machine', 'mds_stores_2026-11-29-004945_runner-host-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx-xxxxxxxxxxxx.diag'), 0);
  assert.equal(hit('machine', 'runner-host-0123abcd-4567-89ab-cdef-0123456789ab-ba9876543210'), 0, 'the placeholder, whatever follows');
  assert.equal(hit('machine', 'request 0123abcd-4567-89ab-cdef-0123456789ab and cell-run-1'), 0, 'a UUID alone names no machine');
});

test('ipv4: a public or Tailscale-range address hits; loopback, private, link-local, documentation, reserved, resolvers, versions and bad octets do not', () => {
  assert.equal(hit('ipv4', 'to 8.8.1.4 and 100.64.0.1 and 100.127.255.254 and 34.1.2.3'), 4);
  assert.equal(hit('ipv4', '127.0.0.1 0.0.0.0 255.255.255.255 192.0.2.5 198.51.100.9 203.0.113.1'), 0);
  assert.equal(hit('ipv4', '10.1.2.3 172.16.0.1 172.31.9.9 192.168.0.7 169.254.1.1 250.0.0.3 1.1.1.1 8.8.8.8 24.2.7.2'), 0);
  assert.equal(hit('ipv4', '172.32.0.1 172.15.0.1'), 2);
  assert.equal(hit('ipv4', 'chrome 130.0.6723.92, 1.2.3, 300.1.1.1, 1.2.3.4.5'), 0);
});

test('ipv6: a global or compressed address hits; ::1, link-local, unique-local, multicast, mapped, documentation, code and MAC shapes do not', () => {
  assert.equal(hit('ipv6', 'net 2a0f:1234:5678:9abc::/64 and 2606:4700:4700::1111 and 1:2:3:4:5:6:7:8'), 3);
  assert.equal(hit('ipv6', ':: ::1 fe80::1%en0 fd00::7 fc00::1 ff02::1 ::ffff:1.2.3.4 2001:db8::5 2001:0db8:85a3::8a2e'), 0);
  assert.equal(hit('ipv6', 'std::vector Cache::add cafe::bad 12:34:56 aa:bb:cc:dd:ee:ff a.b::c'), 0);
  assert.equal(hit('ipv6', 'host [2606:4700::6810] port'), 1);
});

test('token: credential prefixes hit, ordinary text does not', () => {
  const tokens = [
    ['gh', 'p_', 'a'.repeat(36)], ['github_pat_', 'b'.repeat(30)], ['s', 'k-', 'c'.repeat(24)], ['xo', 'xb-', '1234567890-abc'],
    ['AK', 'IA', 'ABCDEFGHIJKLMNOP'], ['ey', 'Jhbgcioijiuzi1ni.', 'eyJzdWIiOiJ4eHh4eHgifQ.', 'sig_part-x'],
  ].map((parts) => parts.join(''));
  for (const t of tokens) assert.equal(hit('token', `x ${t} y`), 1, t.slice(0, 4));
  assert.equal(hit('token', 'sk-short ghp_short xoxb-1 a task-list AKIAshort eyJ.x.y'), 0);
});

test('private key: a PEM private-key header hits, a public-key header does not', () => {
  assert.equal(hit('private-key', ['-----BEGIN RSA PRIV', 'ATE KEY-----'].join('')), 1);
  assert.equal(hit('private-key', ['-----BEGIN PRIV', 'ATE KEY-----'].join('')), 1);
  assert.equal(hit('private-key', '-----BEGIN PUBLIC KEY-----'), 0);
});

test('a home starts a path: a directory named home inside another path is not one, a shell default and a URL are', () => {
  assert.equal(homePathHits('/Users/owner/scratch-1/home/run/a /tmp/x1/home/runtimes/b ./home/run ../home/x'), 0);
  assert.equal(homePathHits('${ROOT:-/Users/alice/work} file:///home/bob/x "/home/carol" =/Users/dave/y'), 4);
  assert.equal(scrubHomePaths('/Users/owner/s-1/home/run/a /home/bob/b', {placeholders: true}), '/Users/owner/s-1/home/run/a /home/user/b');
});

test('the CLI skips images, whose bytes only match by chance', () => {
  const dir = mkdtempSync(join(tmpdir(), 'privacy-'));
  try {
    writeFileSync(join(dir, 'shot.png'), Buffer.from('/home/alice/x 2606:4700:4700::1111 34.1.2.3', 'latin1'));
    assert.equal(spawnSync(process.execPath, [CLI, dir], {encoding: 'utf8'}).status, 0);
    assert.equal(spawnSync(process.execPath, [CLI, join(dir, 'shot.png')], {encoding: 'utf8'}).status, 1);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('the CLI reads inside .gz files, where a compressed home path hides', () => {
  const dir = mkdtempSync(join(tmpdir(), 'privacy-'));
  try {
    writeFileSync(join(dir, 'run.jsonl.gz'), gzipSync('{"cwd":"/home/alice/proj"}\n'));
    writeFileSync(join(dir, 'ok.jsonl.gz'), gzipSync('{"cwd":"/home/user/proj"}\n'));
    writeFileSync(join(dir, 'not-gzip.gz'), 'plain text /Users/alice/x\n');
    const r = spawnSync(process.execPath, [CLI, dir], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.equal(r.stdout, `${join(dir, 'not-gzip.gz')} (home path)\n${join(dir, 'run.jsonl.gz')} (home path)\n`);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('the CLI names the rules in a file and keeps the matched text out of its output; --rules and --counts narrow it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'privacy-'));
  try {
    writeFileSync(join(dir, 'a.log'), 'mail alice@corp.test-co.io on /home/alice and 34.9.8.7\n');
    writeFileSync(join(dir, 'b.log'), 'clean\n');
    const all = spawnSync(process.execPath, [CLI, dir], {encoding: 'utf8'});
    assert.equal(all.status, 1);
    assert.equal(all.stdout, `${join(dir, 'a.log')} (home path, email, ipv4)\n`);
    const one = spawnSync(process.execPath, [CLI, '--rules', 'ipv4', dir], {encoding: 'utf8'});
    assert.equal(one.stdout, `${join(dir, 'a.log')} (ipv4)\n`);
    const none = spawnSync(process.execPath, [CLI, '--rules', 'tailnet,token', dir], {encoding: 'utf8'});
    assert.equal(none.status, 0);
    const counts = spawnSync(process.execPath, [CLI, '--counts', dir], {encoding: 'utf8'});
    assert.match(counts.stdout, /^home path: 1 files, 1 occurrences\nemail: 1 files, 1 occurrences\n/);
    assert.equal(spawnSync(process.execPath, [CLI, '--rules', 'nope', dir], {encoding: 'utf8'}).status, 2);
    assert.deepEqual(RULES.map((r) => r.id), ['home', 'email', 'tailnet', 'machine', 'ipv4', 'ipv6', 'token', 'private-key']);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
