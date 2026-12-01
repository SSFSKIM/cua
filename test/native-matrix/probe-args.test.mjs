// Ruling 1370: the keystroke probe's arguments have one table (scripts/native-matrix/probe-args.json). The device's
// parser (matrix-device.mjs checkProbeArgs, what its CLI runs first) and the engine's command line the device builds are
// held to it here; the engine's own parser is held to it by ProbeArgsTableTests.swift, reading the same file. The dry
// run's device double refuses by the same check, so a drive path that leaves an argument out fails its test.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PROBE_ARGS, probeArgsProblem} from '../../scripts/native-matrix/probe-args.mjs';
import {checkProbeArgs, main, probeStart} from '../../scripts/native-matrix/matrix-device.mjs';

const {shapes} = PROBE_ARGS;
// A command line of `side` with every flag the table requires, each its first good value, and (the engine's) a text.
const valid = side => {
  const {command, flags} = PROBE_ARGS[side];
  return [...command, ...Object.entries(flags).filter(([, s]) => s.required).flatMap(([f, s]) => [f, shapes[s.shape].good[0]]), ...(side === 'engine' ? ['qz'] : [])];
};
const without = (argv, flag) => { const i = argv.indexOf(flag); return [...argv.slice(0, i), ...argv.slice(i + 2)]; };
// A flag not in the line goes before the engine's text, at the end of the device's (whose text is a flag's value).
const withValue = (argv, flag, value) => (argv.includes(flag) ? argv.map((a, i) => (argv[i - 1] === flag ? value : a))
  : argv[0] === 'keystroke' ? [...argv.slice(0, -1), flag, value, argv.at(-1)] : [...argv, flag, value]);
// Every case the table makes for `side`: the valid line, each required flag left out, each flag given a bad value, an
// unknown flag. -> [{name, argv, refused: the message or null}].
function cases(side) {
  const {flags} = PROBE_ARGS[side], base = valid(side), out = [{name: 'valid', argv: base, refused: null}];
  for (const [flag, spec] of Object.entries(flags)) {
    if (spec.required) out.push({name: `${flag} left out`, argv: without(base, flag), refused: spec.needs});
    if (spec.shape) for (const bad of shapes[spec.shape].bad) out.push({name: `${flag} ${JSON.stringify(bad)}`, argv: withValue(base, flag, bad), refused: spec.needs});
    if (spec.shape) for (const good of shapes[spec.shape].good) out.push({name: `${flag} ${JSON.stringify(good)}`, argv: withValue(base, flag, good), refused: null});
  }
  out.push({name: 'an unknown flag', argv: [...base.slice(0, PROBE_ARGS[side].command.length), '--bogus', 'x', ...base.slice(PROBE_ARGS[side].command.length)], refused: /takes no --bogus/});
  return out;
}

test('the device\'s parser refuses exactly what the table refuses, with the table\'s words', () => {
  for (const c of cases('device')) {
    if (c.refused === null) assert.doesNotThrow(() => checkProbeArgs(c.argv), c.name);
    else assert.throws(() => checkProbeArgs(c.argv), typeof c.refused === 'string' ? {message: c.refused} : c.refused, c.name);
    assert.equal(probeArgsProblem('device', c.argv) === null, c.refused === null, c.name);
  }
});

test('the device\'s CLI checks the probe\'s arguments before it reads or launches anything', async () => {
  const run = fs.mkdtempSync(join(tmpdir(), 'probe-args-'));
  try {
    const argv = without(withValue(valid('device'), '--run', run), '--title-hash');
    await assert.rejects(main(argv), {message: PROBE_ARGS.device.flags['--title-hash'].needs});
    assert.deepEqual(fs.readdirSync(run), [], 'nothing written in the run directory');
  } finally { fs.rmSync(run, {recursive: true, force: true}); }
});

test('the engine\'s command line the device launches is one the table accepts, and the table\'s engine cases read as the engine\'s parser must', () => {
  const launched = [];
  const io = {dir: fs.mkdtempSync(join(tmpdir(), 'probe-args-')), state: () => ({scenes: {chrome: {pid: 11}}}), launched: () => [{pid: 11}], now: () => 1_000,
    probeLaunch: args => { launched.push(args); return {pid: 1, scratch: '/nonexistent', launchedAt: 1_000}; }};
  try {
    for (const mode of [undefined, 'ansiKeys']) {
      fs.rmSync(join(io.dir, 'matrix-probe.json'), {force: true});
      probeStart({kind: 'keystroke', window: '11,0,25,900,700', titleHash: shapes.sha256.good[0], text: 'qz', mode, lead: 3000}, io);
    }
  } finally { fs.rmSync(io.dir, {recursive: true, force: true}); }
  assert.equal(launched.length, 2);
  for (const args of launched) assert.equal(probeArgsProblem('engine', args), null, JSON.stringify(args));
  for (const c of cases('engine')) assert.equal(probeArgsProblem('engine', c.argv) === null, c.refused === null, c.name);
});
