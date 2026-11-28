// A stopped lane's capture is redacted before it is written (ruling 1282 (2); scripts/native-matrix/stop-capture-redact
// .mjs): the evidence privacy patterns and the matrix's own strings, each counted by pattern; a log line that names a
// title, a value or selected text is dropped whole. A stack keeps its symbols and the runner's own paths.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MATRIX_STRINGS, redactText} from '../../scripts/native-matrix/stop-capture-redact.mjs';
import {PASTED, TYPED} from '../../scripts/native-matrix/plan.mjs';

test('the privacy patterns: a private key, a token, an e-mail, a tailnet host, an IPv4, another account\'s home, an opaque string; each counted', () => {
  const counts = {};
  const text = ['-----BEGIN OPENSSH PRIVATE KEY-----', 'b3BlbnNzaC1rZXktdjEAAAAA', '-----END OPENSSH PRIVATE KEY-----',
    `token ghp_${'a1B2'.repeat(9)} and sk-proj-${'x'.repeat(24)}`, 'mail someone.else@example.com', 'host mini-1.tail1234.ts.net at 100.101.102.103 and 127.0.0.1',
    'path /Users/owner/Library/x and /Users/runner/work/cua', `secret ${'Zx9Qm2Lp'.repeat(6)}`, `hash ${'0123456789abcdef'.repeat(4)}`].join('\n');
  const out = redactText(text, counts);
  for (const leaked of ['b3BlbnNzaC1rZXktdjEAAAAA', 'ghp_', 'sk-proj-', 'someone.else@example.com', 'mini-1.tail1234.ts.net', '100.101.102.103', '/Users/owner', 'Zx9Qm2Lp', '0123456789abcdef0123']) assert.ok(!out.includes(leaked), leaked);
  assert.ok(out.includes('127.0.0.1') && out.includes('/Users/runner/work/cua'), 'loopback and the runner\'s own paths kept');
  assert.deepEqual(counts, {'private-key': 1, token: 2, email: 1, tailnet: 1, ipv4: 1, home: 1, opaque: 2});
});

test('a stack keeps its frames: mangled symbols, addresses, the runner\'s binary paths', () => {
  const counts = {};
  const frame = '    +   2611 $s6Engine11ObservationC6settle8deadlineAA6ResultOSg_tYaKFTY0_  (in cua-engine) + 52  [0x1000a3f40]  /Users/runner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine';
  assert.equal(redactText(frame, counts), frame);
  // A mangled name with no word in it is a symbol still: it follows the mangling's dollar sign.
  const terse = '    +   7 $s4Core3AXEC5Ab12CdE3FgH4IjK5LmN6OpQ7RsT8UvW9XyZ0aB1cD2eF  (in cua-engine) + 8';
  assert.equal(redactText(terse, counts), terse);
  assert.deepEqual(counts, {});
});

test('the matrix\'s strings and any Hangul, Han or emoji run are redacted wherever they appear, counted', () => {
  const counts = {};
  assert.ok(MATRIX_STRINGS.includes(TYPED) && MATRIX_STRINGS.includes(PASTED));
  const out = redactText(`pasteboard wrote ${PASTED}; typed ${TYPED}; composed 가 then ㄱ; 日本語 😀`, counts);
  for (const leaked of [PASTED, TYPED, '가', 'ㄱ', '日本語', '😀']) assert.ok(!out.includes(leaked), leaked);
  assert.equal(counts['matrix-text'], 6);
});

test('in the log a line naming a title, a value or selected text is dropped whole; a quoted run with a space is replaced', () => {
  const counts = {};
  const log = ['2026-11-28 21:15:04.1 Df WindowServer[1:2] window title "My private document" changed',
    '2026-11-28 21:15:05.2 Df TextEdit[3:4] AXValue changed for element', '2026-11-28 21:15:06.3 Df TextEdit[3:4] opened "Some Name Here" quickly',
    '2026-11-28 21:15:07.4 Df cua-engine[5:6] request timeoutReached after 120000 ms'].join('\n');
  const out = redactText(log, counts, {log: true});
  assert.deepEqual(out.split('\n').length, 2);
  assert.ok(!out.includes('My private document') && !out.includes('Some Name Here'));
  assert.match(out, /timeoutReached after 120000 ms/);
  assert.deepEqual([counts['title-line'], counts.quoted], [2, 1]);
});
