#!/usr/bin/env node
// The page-press gate's test bundle (#654 phase 2(b); the high review of 1ae97833e..b1e1a5612, finding 3): native/engine
// copied whole into a scratch directory, the copy's Package.swift given `swiftSettings: [.define("CUA_PAGE_PRESS_PROBE")]`
// on its Engine target and nowhere else, built and installed pending approval by the CLI's own `engine build --sign
// adhoc` with the copy as its sourceRoot, as #187's control build is (../cursor-sitting/control-build.mjs). Under the
// define the engine carries `--probe page-press`, which presses in any pid with the bundle's Accessibility grant, and its
// ping names `variant: page-press-probe`; nothing else differs, and the shipping Package.swift never defines it.
//
//   HOME=<home> node scripts/native-matrix/page-press-build.mjs --scratch <new dir>
// Prints the build's JSON (the CLI's), exit 0 when built.
import {cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {ENGINE_SOURCE} from '../../src/runtime/engine-bundle.mjs';
import {engineDirOf} from '../cursor-sitting/engine-copy.mjs';

export const PROBE_DEFINE = 'CUA_PAGE_PRESS_PROBE';
const NOT_COPIED = new Set(['.build', '.swiftpm', '.DS_Store']);
const ENGINE_TARGET = /(\.executableTarget\(\n\s*name: "Engine",\n(\s*)path: "Sources\/Engine",\n)/g;

// The shipping Package.swift with the define on its Engine target only; refuses one that already names it, declares
// swiftSettings anywhere, or does not hold the Engine target's head exactly once.
export function probePackage(text) {
  if (text.includes(PROBE_DEFINE)) throw new Error(`Package.swift already names ${PROBE_DEFINE}: the shipping one never does`);
  if (/\bswiftSettings\b/.test(text)) throw new Error('Package.swift declares swiftSettings: the probe edit adds the Engine target\'s only one');
  const heads = [...text.matchAll(ENGINE_TARGET)];
  if (heads.length !== 1) throw new Error(`Package.swift holds the Engine target's head ${heads.length} times, not once`);
  return text.replace(ENGINE_TARGET, (head, _, indent) => `${head}${indent}swiftSettings: [.define("${PROBE_DEFINE}")],\n`);
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {scratch: {type: 'string'}}});
  if (!values.scratch) { console.error('usage: page-press-build.mjs --scratch <new dir>'); return 2; }
  if (existsSync(values.scratch)) throw new Error(`${values.scratch} already exists; the copy goes to a new directory`);
  const copy = join(values.scratch, 'engine');
  mkdirSync(values.scratch, {recursive: true, mode: 0o700});
  cpSync(ENGINE_SOURCE, copy, {recursive: true, filter: from => !NOT_COPIED.has(basename(from))});
  writeFileSync(join(copy, 'Package.swift'), probePackage(readFileSync(join(ENGINE_SOURCE, 'Package.swift'), 'utf8')));
  const {main: cliMain} = await import('../../src/cli.mjs');
  return cliMain(['engine', 'build', '--sign', 'adhoc', '--json'], {dir: engineDirOf(homedir()), sourceRoot: copy, scratchPath: join(values.scratch, 'swift-build'),
    env: process.env});
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
