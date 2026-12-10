# cua

A standalone MCP server (`cua serve`) that lets Claude Code drive computer use (`cua_repl`) without the Codex/ChatGPT
desktop app: on macOS OpenAI's computer-use runtime, the pinned vendor release relocated under `CUA_HOME`; on Linux cua's
own runtime and engine (cua 0.30.0 retired the vendor's Linux engine and downloads no ChatGPT package,
`docs/doperpowers/specs/2026-10-28-own-linux-engine-design.md`), `{{secret:<KEY>}}` substitution by
trusted code from the plain-file store `~/.config/claude-secrets` (written by the plugin's `/secret` mod, `hooks/mods`), and the
user's existing Chrome profiles through cua's own extension (`extension/`) and native host (`src/chrome/host.mjs`), with
no ChatGPT account or Codex login (`docs/doperpowers/specs/2026-10-07-own-chrome-extension-design.md`; the ChatGPT
extension route and `cua login` were removed by #79, 2026-10-17). The living spec is
`docs/doperpowers/specs/2026-10-02-standalone-cua-design.md` (Decision Log newest-first;
Surprises & Discoveries for observations). Phase reports and residue live beside it; live-run evidence under
`docs/evidence/`; narrow debts in `tech-debt-tracker.md`. The plugin bundles the server with the `cua-remote` skill
(`skills/cua-remote/SKILL.md`: onboard a device, connect a client to it) the `/secret` mod and devcloud's secrets guard
(`hooks/mods/`, tests `npm run test:mods`) and an `Elicitation` hook that accepts cua_repl's approvals
(`hooks/cua-approve.sh`). The guard redacts and never refuses (stored values, credential-file values and token-shaped
strings become handles that restore to their exact bytes on write); it is vendored from doperpowers'
`devcloud/` (`hooks/mods/guard/VENDORED.md`: change it there and resync), and stands down when devcloud's own plugin
is loaded, so one guard decides every handle.

Working rules:
- A change to `extension/background.js`'s behaviour raises `extension/manifest.json`'s version in the same commit, on a
  branch too: Chrome keeps running the worker script it registered until the version changes, restarts included (#656).
- On macOS the vendor runtime is unmodified and version-pinned; cua wraps it and never patches it. Verify runtime
  claims against a live probe or the readable vendor source (`--readable-source`), not against the spec alone.
- Never read or print `auth.json`, `PLAYWRIGHT_MCP_EXTENSION_TOKEN`, the extension's private key
  (`~/.config/cua/extension-key.pem`, the owner's; only `CUA_EXTENSION_KEY=… npm run extension:pack` reads it to sign)
  or any secret value; nothing in cua runs `codex login`. Never kill Chrome, the ChatGPT app or their hosts; never
  click or edit TCC consent; stop on any password prompt.
- Permission dialogs need the GUI login session: run live GUI steps from the console, not over SSH. Tests and probes
  that touch secrets use a temporary `$HOME`, never the owner's real `~/.config/claude-secrets`. A terminal without Full Disk Access cannot read Chrome's
  user-data directory on macOS 27.
- Sandbox, runtime and secrets changes are proven headless on GitHub's hosted macOS runner (ci-kit gate `sandbox-live`,
  `scripts/sandbox-probe/hosted-gate.sh`), and so are the cfprefs denial check and parity's browser lanes on a harness
  Chrome for Testing (gates `sandbox-denials` and `parity-browser`, the latter by hand until two racy parity cells are
  fixed; `scripts/repl-parity/hosted/hosted.sh`). The Mac mini is MAWS's shared CI runner: take to it only what needs
  the owner, a TCC grant, branded Chrome or the owner's real profile, or its own state (`scripts/mini-rules.mjs`'s
  header). A change that moves a sandbox fingerprint on purpose re-records
  `docs/evidence/2026-10-18-hosted-macos-gate/baseline/` in the same pull request.
- Users install from the `dist` branch, which only CI writes from `main` (`scripts/plugin-dist.mjs`, #661): a file the
  plugin runs ships only if package.json `files` lists it. Never push to `dist` by hand.
- The board is this repository's GitHub issues, worked through the `task` CLI as the `task:tickets` skill describes.
