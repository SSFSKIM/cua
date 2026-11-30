// The host's tools, as the tests that skip without them probe them and as accept-native's skip judge reads them
// (./lib.mjs judgeSkips): one predicate for both, so a skip a test takes for a missing tool is judged by the same lookup.
import {spawnSync} from 'node:child_process';

// -> the tools of `tools` that `command -v` does not find on `env`'s PATH, in their order.
export function missingTools(tools, env = process.env) {
  return tools.filter(tool => spawnSync('/bin/sh', ['-c', 'command -v "$1" >/dev/null', 'sh', tool], {env, stdio: 'ignore', timeout: 10_000}).status !== 0);
}

// Whether the Linux gate's local proof (scripts/linux-engine-gate/local-proof.sh) can run here: the `bash` on PATH is 4.4
// or later (the proof expands an empty array under set -u; macOS's /bin/bash is 3.2), and a timeout is on PATH (GNU's,
// or macOS's own /usr/bin/timeout).
export function proofShellUsable(env = process.env) {
  return spawnSync('bash', ['-c', 'set -u; a=(); : "${a[@]}"; command -v timeout >/dev/null'], {env, stdio: 'ignore', timeout: 10_000}).status === 0;
}

// The host checks a declared skip can name (DECLARED_SKIPS `hostLacks`): each -> (env) -> whether the host has it.
export const HOST_CHECKS = Object.freeze({proofShell: proofShellUsable});
