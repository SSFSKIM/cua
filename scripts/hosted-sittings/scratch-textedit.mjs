// The scratch TextEdit document's command (`node scripts/hosted-sittings.mjs textedit up|down`; sitting D's textedit-up
// and textedit-down steps, ./plan.mjs). `up` opens the scratch document, its windows then placed clear of replayd's
// alerts from a fresh reading (rulings 1160, 1164; ./textedit-guard.mjs), the placement printed and kept at --record. A
// placement that could not be read or made is recorded, and nothing here refuses it. What guards each later step that
// binds this document: verify --bind, only its own checks (the app running with a window on screen, the approvals asked;
// no alert reading); #216's approval cycles, TextEdit activated and front and key before each bind and a system prompt
// in front or key around it NO VERDICT (rulings 1136, 1141; scripts/approval-cycles.mjs); T3b's onboarding, the same
// around each cell and its capture cell under the shared capture rule (./onboarding.mjs captureRefusal). accept-native's
// own fixture document is placed and guarded by accept-native (scripts/accept/textedit.mjs).
//
// Both run only on a GitHub-hosted runner (checked first, at the point of use), and change anything only on the machine
// and in the boot its runner record names (#560, ./runner.mjs deviceRecord): a record from another VM or boot, none, or
// a machine whose identity cannot be read, ends no TextEdit (up's or down's), opens and writes no document and places no
// window; up's refusal is recorded. Only sitting D runs it, a setup sitting, so its record is always there on a sound run.
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {assertGithubHosted, deviceRecord} from './runner.mjs';
import {clearForUp, endTextEdits, textEditGuard} from './textedit-guard.mjs';

const json = value => `${JSON.stringify(value, null, 2)}\n`;
const writeJson = (path, value) => { mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, json(value)); };

// The command's world, the machine's own: its environment, the runner record's binding, TextEdit's guard, `open`, pgrep.
export const scratchTextEditIo = () => ({
  env: process.env, platform: process.platform, binding: () => deviceRecord(), clearForUp, endTextEdits,
  open: file => spawnSync('open', ['-a', 'TextEdit', file]).status, running: () => spawnSync('pgrep', ['-x', 'TextEdit']).status === 0,
  sleep: seconds => spawnSync('sleep', [String(seconds)]), place: () => textEditGuard().place(),
  stdout: text => process.stdout.write(text), stderr: text => process.stderr.write(text),
});

// `action`: 'up' or 'down'; `values`: {file, record} (up's --file and --record). -> the exit code; null for a usage error.
export async function scratchTextEdit(action, values, io = scratchTextEditIo()) {
  assertGithubHosted(io.env, io.platform, 'the scratch TextEdit document');
  if (action !== 'up' && action !== 'down') return null;
  if (action === 'up' && !values.file) return null;
  const {record, why} = io.binding();
  if (!record && action === 'down') {
    io.stderr(`hosted-sittings: the runner record is not this machine's and this boot's (#560): ${why}: no TextEdit ended\n`);
    return 1;
  }
  if (action === 'down') {
    // The same identity-checked end as up's (./textedit-guard.mjs endTextEdits): only pids that are TextEdit by bundle
    // id, rechecked before each signal; never by name alone.
    const ended = await io.endTextEdits();
    io.stdout(json({ended}));
    return ended.gone ? 0 : 1;
  }
  if (!record) {
    const refused = `the runner record is not this machine's and this boot's (#560): ${why}: nothing opened, nothing placed`;
    if (values.record) writeJson(values.record, {ended: null, placement: null, venue: null, refused});
    io.stderr(`hosted-sittings: ${refused}\n`);
    return 1;
  }
  mkdirSync(dirname(values.file), {recursive: true});
  if (!existsSync(values.file)) writeFileSync(values.file, 'cua hosted sitting: scratch document\n');
  // A TextEdit an earlier step left running (the fixture's refused quit) ended first: the document is then the only
  // TextEdit window verify, the cycles and the onboarding read (./textedit-guard.mjs clearForUp); one that did not exit
  // would stand beside it, so nothing is opened.
  const {ok, ended, why: notClear} = await io.clearForUp();
  if (!ok) {
    if (values.record) writeJson(values.record, {ended, placement: null, refused: notClear});
    io.stderr(`hosted-sittings: ${notClear}\n`);
    return 1;
  }
  if (io.open(values.file) !== 0) return 1;
  for (let i = 0; i < 30; i++) {
    if (io.running()) {
      io.sleep(2);
      let placement;
      try { placement = await io.place(); } catch (error) { placement = {error: error.message}; }
      // The venue its frames were read against (ruling 1169): TextEdit sized by its own preferences, setup's.
      io.stdout(json({ended, placement}));
      if (values.record) writeJson(values.record, {ended, placement, venue: record.venue ?? null});
      return 0;
    }
    io.sleep(1);
  }
  return 1;
}
