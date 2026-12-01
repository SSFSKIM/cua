// The keystroke probe's arguments against their one table (./probe-args.json, ruling 1370): the device's `probe
// keystroke` command and the engine's `--probe keystroke`. The device's parser (./matrix-device.mjs) and the dry run's
// stand-in for it (./lane.mjs) refuse by probeArgsProblem, so a drive path that leaves out an argument fails alike on
// both; the engine's own parser (KeystrokeProbe.swift) is held to the same table by a Swift test reading the file.
import {readFileSync} from 'node:fs';

export const PROBE_ARGS = Object.freeze(JSON.parse(readFileSync(new URL('./probe-args.json', import.meta.url), 'utf8')));

// What is wrong with `argv` as `side`'s ('device' or 'engine') keystroke command: its command words, then every flag
// known, given once and with a value of its shape, every required flag given, and (the engine's) exactly one text after
// the flags. The device's text is its `--text`. -> null, or the first problem as the parser would say it.
export function probeArgsProblem(side, argv) {
  const {command, flags} = PROBE_ARGS[side], shapes = PROBE_ARGS.shapes;
  if (command.some((word, i) => argv[i] !== word)) return `not a ${command.join(' ')} command`;
  const seen = new Set(), rest = [];
  for (let i = command.length; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--') || arg === '--') { rest.push(arg); continue; }
    const spec = flags[arg];
    if (!spec) return `${command.join(' ')} takes no ${arg}`;
    if (seen.has(arg)) return `${command.join(' ')} takes ${arg} once`;
    seen.add(arg);
    if (spec.shape === null) continue;
    const value = argv[++i];
    if (value === undefined || !new RegExp(shapes[spec.shape].pattern).test(value)) return spec.needs;
  }
  for (const [flag, spec] of Object.entries(flags)) if (spec.required && !seen.has(flag)) return spec.needs;
  if (side === 'engine' && rest.length !== 1) return 'keystroke takes one text argument';
  if (side === 'device' && rest.length) return `${command.join(' ')} takes no argument ${rest[0]}`;
  return null;
}
