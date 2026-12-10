# #656: a cua extension worker older than its manifest (hosted macOS)

**Seen (2026-12-05, the owner's MacBook):** `createBrowserTab()` and `browser.tabs.new()` failed with "the extension
opened window <id> without answering its first tab", and each call left a Chrome window on the New Tab page that no
agent could claim or close. The host's hello said `version=0.4.0`.

## Cause

The worker that answered was not 0.4.0's final script. `a138e6408` (#626's first commit, 2026-11-29) raised the manifest
to 0.4.0 while `windows.create` still ignored `url` and answered `{id}` alone. Fix wave `1b06e0585` gave the handler
`url` and the answered `tabId` without raising the version. Chrome runs the script it registered for an extension and
registers again only when the manifest's version changes (Chromium `ServiceWorkerTaskQueue::ActivateExtension`: a
stored registration whose version equals the extension's is kept; `ExtensionRegistrar` says it outright: "The service
worker runs the script persisted by the //content layer at registration time, not the extension's files on disk").
`chrome.runtime.getManifest()` reads the manifest, not the script, so a stale worker's hello still says 0.4.0. A New
Tab window answered with `{id}` alone is exactly what that handler gives. Chrome answering `windows.create` without
its tab, the ticket's other candidate, did not happen: 5 of 5 `{focused: false, url}` creates answered their tab.

Which commit the owner's checkout was at when Chrome registered its worker is not known; any checkout between
`a138e6408` and `1b06e0585` gives this worker.

## The probe

`hosted-macos.sh` and `probe.mjs` (their headers say what each does), on Chrome for Testing 158.0.8127.36 with cua's
real host registered by `cua chrome register`, and a scratch copy of `extension/` whose worker is
`stale-background.js` (`extension/background.js` at `a138e6408`). The gate is `ci-kit-gates.yml`, run on branch
`656-probe` only, which is never merged.

| run | result |
|---|---|
| [48558221650](https://github.com/SSFSKIM/cua/actions/runs/48558221650) | the stale and restart cells held (11 checks); the reload cell found no host (the probe reloaded by `chrome.runtime.reload()` in the worker) |
| 48559046291, 48559731270, 48560468697 | diagnosing that: in the harness's fresh profile (extension loaded by `--load-extension`, developer mode off) the reloaded extension was not loaded again (no worker; its popup page had no `chrome.runtime`), and `developerPrivate.reload` with `populateErrorForUnpacked` never answered. Turning developer mode on first is what changed before the next run, beside dropping that option; that developer mode is the cause is likely, not isolated |
| [48562836663](https://github.com/SSFSKIM/cua/actions/runs/48562836663) | **16 of 16** with developer mode on (as a person who loaded the extension unpacked has it) and the reload made as chrome://extensions' button makes it (`developerPrivate.reload`) |

| [48593910860](https://github.com/SSFSKIM/cua/actions/runs/48593910860) | **16 of 16** on the review's fixes (the refusal set before the cleanup; the window closed through `closeTab` while it holds its one tab; the reload check compares the window's tab with the one answered) |

`runs/run-<id>.txt` is each run's public output.

What 48562836663 shows:
1. **Stale, updated in place:** the running worker's handler is `async ({focused = false}) => ({id: (await
   chrome.windows.create({focused, type: 'normal'})).id})`, and stays so after `background.js` is replaced on disk.
   `createTab` is refused with "the cua extension's service worker is older than its manifest (0.4.0): … Reload the
   cua extension at chrome://extensions (its reload button), then try again". Chrome opened one window and the host
   closed it: the window set 1.5 s later is the one before. A second session's `createTab` is refused the same way and
   Chrome opens no window.
2. **Restart:** Chrome closed and started again on the same profile, with the fresh `background.js` on disk and the
   manifest still 0.4.0: **the worker still runs the stale script.** The create is refused and its window closed again.
3. **Reload:** the worker runs this checkout's script; `createTab` opens cua's window on the session's tab alone, and
   the turn's end closes it.
