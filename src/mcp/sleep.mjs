// The sleep of an unused `cua serve`. Claude Code starts one server per session and most sessions never call a cua
// tool, yet each held a Node process (about 25 MB of phys_footprint, 12 of them bare Node) for the session's life. So a
// stdio server whose client has sent it nothing for CUA_SERVE_SLEEP_MS (30 s by default; 0 never sleeps) and has never
// called a tool replaces its own process image, by execve, with a small waiter (about 1.7 MB): same pid, same stdio.
// The waiter does one thing: when stdin has a byte it execs the server back, and at EOF, SIGTERM, SIGINT or SIGHUP it
// exits 0, as an unused server does.
//
// What crosses the sleep is what the woken server cannot ask for again, in CUA_SERVE_RESUME (JSON, taken out of the
// environment as it is read, and bound to this pid, so a copy inherited elsewhere is ignored): the client's initialize
// params (the client never repeats them), the project, and what the connection resolved once at its open and keeps for
// its life (the release, its REPL host selection, the cursor's context; src/mcp/connection.mjs). Carrying the selection
// also spares the first call codesign's and Node's checks, most of an open's time. Nothing else exists to
// lose: a server that ran a tool never sleeps (createServer's `suspendAfterMs`, src/mcp/server.mjs).
//
// The waiter is perl because it is on every macOS and Linux cua supports, needs no build or signature, and can wait
// with select(2) on the non-blocking stdin Node leaves (a shell's `read` fails there with EAGAIN). It reads exactly one
// byte, which tells input from EOF, and hands it over in CUA_SERVE_WAKE; the rest stays in the kernel for the server.
// -C0 keeps a PERL_UNICODE in the session's environment from making that read fatal.
import {accessSync, constants} from 'node:fs';
import {Socket} from 'node:net';
import {fail} from '../runtime/errors.mjs';

const DEFAULT_SLEEP_MS = 30_000;
const PERL = '/usr/bin/perl';
const RESUME = 'CUA_SERVE_RESUME';
const WAKE = 'CUA_SERVE_WAKE';
// The Node that ran the server may be gone by the wake (an upgrade removes it): then `node` from PATH, as the plugin's
// own command would find it. The session's directory (the first argument) may be gone too (a removed worktree), which a
// server that never slept would not have noticed: then from /, since getcwd in a removed directory fails, and on macOS
// first searches the whole parent.
const WAITER = `$SIG{$_} = sub { exit 0 } for qw(TERM INT HUP);
for (;;) { my $r = ""; vec($r, 0, 1) = 1; last if select($r, undef, undef, undef) > 0 }
my $n = sysread(STDIN, my $byte, 1);
exit 0 if defined $n && !$n;
chdir(shift @ARGV) or chdir "/";
$ENV{${WAKE}} = defined $byte ? $byte : "";
$ARGV[0] = "node" unless -x $ARGV[0];
exec { $ARGV[0] } @ARGV;
exit 127;`;

// CUA_SERVE_SLEEP_MS: how long an unused server hears nothing before it sleeps; 0 never sleeps.
export function sleepAfterFrom(env) {
  const value = env.CUA_SERVE_SLEEP_MS;
  if (value === undefined) return DEFAULT_SLEEP_MS;
  if (!/^\d{1,10}$/.test(value) || Number(value) > 2_147_483_647) fail('invalid_setting', 'CUA_SERVE_SLEEP_MS must be a whole number of milliseconds from 0 to 2147483647 (0 never puts an unused server to sleep)');
  return Number(value);
}

// Whether this process can sleep on `input`: only on its own stdin, a pipe or socket (a file is read ahead, a terminal
// is a person), with an execve and a perl that no PERL5OPT bends.
export function canSleep({input, env}) {
  if (input !== process.stdin || !(input instanceof Socket) || input.isTTY || typeof process.execve !== 'function' || env.PERL5OPT) return false;
  try { accessSync(PERL, constants.X_OK); return true; } catch { return false; }
}

// Replaces this process with the waiter, which resumes with `state`. Never returns.
export function sleep(state, {env}) {
  let cwd = '/';
  try { cwd = process.cwd(); } catch { /* gone already */ }
  process.execve(PERL, ['cua-serve-asleep', '-C0', '-e', WAITER, '--', cwd, process.execPath, ...process.execArgv, ...process.argv.slice(1)],
    {...env, [RESUME]: JSON.stringify({...state, pid: process.pid})});
}

// The state a waiter woke this process with, or null. The byte it read goes back in front of `input`.
export function takeResume({input, env}) {
  const {[RESUME]: saved, [WAKE]: byte} = env;
  delete env[RESUME];
  delete env[WAKE];
  if (input !== process.stdin || !saved || byte === undefined) return null;
  let state;
  try { state = JSON.parse(saved); } catch { return null; }
  if (state?.pid !== process.pid || !state.initialize) return null;
  if (byte) input.unshift(Buffer.from(byte));
  return state;
}
