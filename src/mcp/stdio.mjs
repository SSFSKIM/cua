// `cua serve` on stdin/stdout, as a process: what the CLI's command (src/cli.mjs) and the plugin's entry (cua-shim.mjs)
// share. The entry comes here directly, not through the CLI, because every session starts it, and a server that slept
// (./sleep.mjs) starts it again with a tool call waiting: the CLI's own modules would add a third to its load.
import {serve} from './server.mjs';
import {defaultHome} from '../runtime/layout.mjs';
import {failureText} from '../runtime/errors.mjs';

// stdout carries only the MCP stream from here on; every diagnostic goes to stderr. A client that ends without closing
// in order (killed, its pipes closed) takes stderr with it, and a diagnostic written during the teardown that follows
// must not crash the server before it has removed what it owns, so stderr write errors are dropped. Once the server has
// closed and cleaned up, nothing may keep the process alive: an unreferenced timer exits if anything still does.
export async function serveStdio() {
  process.stderr.on('error', () => {});
  const code = await serve({home: defaultHome()});
  setTimeout(() => process.exit(code), 1000).unref();
  return code;
}

// serveStdio as a whole program -> its exit code, a failure said on stderr.
export async function runStdio() {
  try { return await serveStdio(); } catch (error) {
    process.stderr.write(failureText(error));
    return 1;
  }
}
