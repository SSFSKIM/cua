# Commit F against H: the flip's diff and the resolutions (ruling 1368, refs #506)

- H: `1b63cbd5034a3fdc11cbfc28a347c554e127e89f`
- F: `47bb50e248a4926ee52e2ecb858a379a225cd4e7`
- base: `28fd8d1f35b7fb7b1e08a7c1bf489b01777ea54b`
- flip head: `740bc18a197bb5abbf1f79b831708f0006478ac8`
- the flip's files: 46

The hunks of `git diff H F` and of the flip's own diff are paired one for one by byte-identical body. Each hunk of
`git diff H F` is listed by its ranges and key (`<id>#<n>`: the first 12 hex digits of the SHA-256 of its body, and its
occurrence among the file's hunks of that body): `same` when
paired, `other` with its note otherwise. Each unpaired hunk of the flip's diff follows as `flip`, with the note that
says what replaced or absorbed it in F. `entry` is the file's tree entry in F (mode and type), which must be what the
flip made it.

## .claude-plugin/marketplace.json

- entry `100644 blob`
- other `6d5cae5d250d#1` `@@ -1,13 +1,13 @@`: Conflict (plugins[0] description and version). The version is H's, 0.31.4. The plugin's description is H's Linux wording (cua's own runtime and engine, the only one there since cua 0.30.0; the plugin copy's bin/cua.mjs install) with the flip's macOS clause (cua's own engine by default, OpenAI's runtime with CUA_NATIVE_ENGINE=vendor). The hunk also rewords the top-level description, auto-merged as H's ('on macOS through OpenAI's computer-use stack'), to the flip's intent: cua's own engine on both, OpenAI's stack macOS's fallback and way back.
- flip `f8b99250824b#1` `@@ -7,7 +7,7 @@`: Replaced in F by 6d5cae5d250d#1, whose note says how.

## .claude-plugin/plugin.json

- entry `100644 blob`
- other `528566e52039#1` `@@ -1,6 +1,6 @@`: Conflict (description and version). The version is H's, 0.31.4. The description is H's (on Linux cua's own engine, the only one there since cua 0.30.0; cua's own runtime under CUA_HOME on Linux, which needs no OpenAI package) with its macOS clause replaced by the flip's: cua's own engine by default, OpenAI's runtime with CUA_NATIVE_ENGINE=vendor and on a Mac with no approved engine of cua's.
- flip `fd2b143ff26b#1` `@@ -1,6 +1,6 @@`: Replaced in F by 528566e52039#1, whose note says how.

## README.md

- entry `100644 blob`
- same `fad956147d79#1` `@@ -2,9 +2,10 @@`
- other `da4c7cfc2ae4#1` `@@ -32,16 +33,20 @@`: Conflict (Requirements list). The flip's bullets as they are (cua's engine the macOS default at 0.2.0 or later; the vendor engine the fallback and rollback; the vendor CODEX_HOME until #117's M6). The hunk differs from the flip's only in context: H's Linux sentence on the runtime bullet (cua install places cua's own runtime there; cua 0.30.0 removed the vendor's engine), kept.
- same `d919166421a4#1` `@@ -196,15 +201,17 @@`
- same `f99af89498ee#1` `@@ -255,9 +262,18 @@`
- same `5c0558dc74a8#1` `@@ -306,13 +322,11 @@`
- other `18b66a23e832#1` `@@ -331,12 +345,14 @@`: The flip's App approvals paragraph with one clause dropped: 'on Linux cua's same policy asks for the vendor's engine too' no longer holds once H retired the vendor's engine from Linux (cua 0.30.0, #171 M6b). Everything else is the flip's text, rewrapped.
- other `36ed92539c57#1` `@@ -387,11 +403,54 @@`: Auto-merged, then the first half of a conflict: the flip's 'Native engine (macOS)' and 'The first-run state' paragraphs as they are. The hunk differs from the flip's only in context: H's Linux row of the selection table (runtime_not_installed) and H's opening of the Node paragraph (macOS's and Linux's Node lookups).
- other `dea1bd27dde2#1` `@@ -404,16 +463,17 @@`: Conflict (the own host's Node paragraph). H's paragraph (macOS's and Linux's Node lookups; a Linux session with no Node refused as runtime_not_installed, naming this cua's installer or CUA_NODE) with the flip's edits applied: a macOS computer session on the default engine with no Node 24 keeps the vendor host and engine (own_host_node_unavailable); an explicit selection of cua's engine is refused instead (repl_host_node); CUA_REPL_HOST=vendor is the rollback for the host; an explicit CUA_REPL_HOST=cua also refuses with no approved engine (engine_not_installed, engine_outdated). Rewrapped.
- same `2967ed196ac1#1` `@@ -451,7 +511,7 @@`
- same `87a322dbfa20#1` `@@ -482,8 +542,8 @@`
- same `4c27dc0dc8da#1` `@@ -648,8 +708,8 @@`
- other `412e8012f29c#1` `@@ -1900,9 +1960,9 @@`: Conflict (Configuration table). CUA_REPL_HOST: the flip's row with H's Linux refusal (runtime_not_installed, or repl_host_node for a CUA_NODE missing or older than 24). CUA_NODE: H's row (the flip left the base's). CUA_NATIVE_ENGINE: H's row (Linux takes only cua, vendor refused as engine_retired since cua 0.30.0; cua-engine 0.4.5 or later; every Linux selection refused without one) with the flip's macOS intent: default cua, the approved engine where one this cua drives is approved, else the vendor engine and host with a doctor warning; minimum 0.2.0 (builds before it report 0.1.0); CUA_NATIVE_ENGINE=vendor or "engine": "vendor" the way back until #117's M6.
- flip `93480582fea0#1` `@@ -29,16 +30,20 @@`: Replaced in F by da4c7cfc2ae4#1, whose note says how.
- flip `8dfec170098a#1` `@@ -275,12 +289,15 @@`: Replaced in F by 18b66a23e832#1, whose note says how.
- flip `afa82f67de0c#1` `@@ -331,11 +348,54 @@`: Replaced in F by 36ed92539c57#1, whose note says how.
- flip `c9d4c074b769#1` `@@ -346,15 +406,17 @@`: Replaced in F by dea1bd27dde2#1, whose note says how.
- flip `96bd339bae51#1` `@@ -1727,9 +1789,9 @@`: Replaced in F by 412e8012f29c#1, whose note says how.

## docs/evidence/2026-11-23-own-native-engine/hosted.md

- entry `100644 blob`
- same `2e7525474135#1` `@@ -86,6 +86,21 @@`

## docs/onboarding-new-mac.md

- entry `100644 blob`
- same `2f56b748fbca#1` `@@ -18,7 +18,7 @@`
- same `7451498b3e17#1` `@@ -34,7 +34,12 @@`
- same `9c0be99755ed#1` `@@ -91,22 +96,20 @@`
- same `e30fdf5ac5f5#1` `@@ -162,7 +165,7 @@`
- same `90c8e2f11869#1` `@@ -170,13 +173,34 @@`
- same `5e2ce20a3c00#1` `@@ -185,11 +209,17 @@`

## package.json

- entry `100644 blob`
- other `7fd62a01ee73#1` `@@ -2,7 +2,7 @@`: Conflict (description). H's wording (cua's own runtime and engine on Linux) with the flip's macOS default: cua's own engine on macOS, OpenAI's computer-use runtime the alternative there.
- flip `3f759fcaa18f#1` `@@ -2,7 +2,7 @@`: Replaced in F by 7fd62a01ee73#1, whose note says how.

## scripts/accept/secret-seed.mjs

- entry `100644 blob`
- same `ab8a6801a66e#1` `@@ -16,6 +16,8 @@`
- same `d1e332178c59#1` `@@ -36,10 +38,14 @@`

## scripts/probe/lib.mjs

- entry `100644 blob`
- same `5751a58d8319#1` `@@ -108,7 +108,8 @@`

## scripts/probe/pinned-engine.mjs

- entry `100644 blob`
- same `dda858029dcf#1` `@@ -18,7 +18,10 @@`

## scripts/repl-parity/selection.mjs

- entry `100644 blob`
- other `e215ecc86960#1` `@@ -12,9 +12,9 @@`: Auto-merged: the flip's ORACLE_DEFAULT_ENGINE='cua' and its comment as they are. The hunk differs from the flip's only in context: H's INVALID_LINUX_ENGINE lines (#171 M6b).
- same `0495132982ae#1` `@@ -104,6 +104,10 @@`
- same `8b3d147f4fad#1` `@@ -125,6 +129,10 @@`
- flip `0902efa76eaa#1` `@@ -10,9 +10,9 @@`: Replaced in F by e215ecc86960#1, whose note says how.

## scripts/sandbox-probe/hosted-gate.sh

- entry `100755 blob`
- same `de85660895f7#1` `@@ -24,7 +24,9 @@`
- same `0e42270764c8#1` `@@ -158,7 +160,7 @@`

## scripts/sandbox-probe/m2-mini.sh

- entry `100644 blob`
- same `4c7c22741b4f#1` `@@ -33,8 +33,10 @@`
- same `1e2e1bb064de#1` `@@ -143,7 +145,7 @@`

## src/cli.mjs

- entry `100755 blob`
- same `008486bca075#1` `@@ -16,6 +16,7 @@`
- same `527a83061e6b#1` `@@ -254,15 +255,17 @@`
- other `2df115398efd#1` `@@ -846,11 +849,49 @@`: The flip's install-failure remedy (failedBuildRemedy, servesText, failedBuildText) as it is, with the below-MIN refusal at the promotion primitive (ruling 1376)'s path (3) words: the retry removes a below-minimum build in the slot first (installMacosEngine's stalePending), and the final line after a build that leaves the bundle in place says to remove that slot before approving (staleText in afterBuildText). After ruling 1384, the final line and the failure's retry each names the version found ('unreadable' when it cannot be read), the minimum, and that cua engine approve refuses that build.
- flip `9b9ee7f0c5d9#1` `@@ -868,6 +871,36 @@`: Replaced in F by 2df115398efd#1, whose note says how.

## src/mcp/connection.mjs

- entry `100644 blob`
- same `2c749e891109#1` `@@ -19,6 +19,11 @@`
- other `6f3f921c95b0#1` `@@ -55,7 +60,9 @@`: Conflict (imports). Both sides' names from launch.mjs: H's assertRunOutsideVendorTree and the flip's nativeEngineFor; plus the flip's engine-notice.mjs and CuaError imports.
- other `1f3997a76115#1` `@@ -86,13 +93,37 @@`: Auto-merged: the flip's withEngineFallback and the runtime resolve wrapped in it, as they are. The hunk differs from the flip's only in context: H's comment on the Linux run/ guard (#589, #171 M6b).
- other `12edd94ebfda#1` `@@ -136,6 +167,9 @@`: Conflict (the open's selection). H's replHostFor call (with arch, and its Linux engine comment), then the flip's engineFallbackFor read for the first js result's notice. The flip's added lines are unchanged; only their context is H's.
- same `fededf69e7d8#1` `@@ -189,6 +223,7 @@`
- flip `ae7eead73713#1` `@@ -52,7 +57,9 @@`: Replaced in F by 6f3f921c95b0#1, whose note says how.
- flip `8c1b3d690643#1` `@@ -83,13 +90,37 @@`: Replaced in F by 1f3997a76115#1, whose note says how.
- flip `a12ee23c596a#1` `@@ -129,6 +160,9 @@`: Replaced in F by 12edd94ebfda#1, whose note says how.

## src/mcp/http.mjs

- entry `100644 blob`
- other `491e048432c0#1` `@@ -70,6 +70,16 @@`: The flip's RUNTIME_MISSING and its remote install step, with F's review P1-1: INSTALL_RUNTIME is per platform. macOS keeps the flip's words. Linux gets a path-free instruction to use the serving plugin copy's bin/cua.mjs install and the device's own diagnosis, because H requires that copy's installer (#171 M6a). Context: H's jsonl.mjs import.
- other `84e7aec72f75#1` `@@ -138,7 +148,7 @@`: F's review P1-1: createMcpHttp takes the device's `platform` (process.platform by default), which picks INSTALL_RUNTIME's words.
- other `9eb39a943d54#1` `@@ -373,7 +383,12 @@`: The flip's open-refusal words (the code, a missing runtime's fixed prerequisite, the engine notice), with F's review P1-1: the prerequisite is the one for the device's platform.
- flip `9d856ae39a8a#1` `@@ -70,6 +70,10 @@`: Replaced in F by 491e048432c0#1, whose note says how.
- flip `6b2a91b78132#1` `@@ -373,7 +377,12 @@`: Replaced in F by 9eb39a943d54#1, whose note says how.

## src/mcp/server.mjs

- entry `100644 blob`
- same `ae0c2cf8c3b6#1` `@@ -44,6 +44,10 @@`
- same `ae79923d3c72#1` `@@ -64,7 +68,7 @@`
- same `96b5363261b9#1` `@@ -81,6 +85,8 @@`
- same `508902fac726#1` `@@ -110,7 +116,7 @@`
- same `402f93a4b3f9#1` `@@ -206,6 +212,7 @@`
- same `f3f9c2d240b4#1` `@@ -271,7 +278,15 @@`
- same `7917aaefa111#1` `@@ -505,11 +520,10 @@`

## src/mcp/surface.mjs

- entry `100644 blob`
- same `722604e820f9#1` `@@ -32,6 +32,12 @@`

## src/remote/client.mjs

- entry `100644 blob`
- same `beb8630e97db#1` `@@ -48,12 +48,12 @@`

## src/runtime/doctor-engine.mjs

- entry `100644 blob`
- other `5f0044d12724#1` `@@ -57,8 +57,9 @@`: The flip's imports: engine-notice.mjs, which also takes pendingOf and removesStaleSlot, now defined there so that the session notice and this row share them (F's review, the stale slot in place). After F's closing check (ruling 1374), the pending build is read by engine.mjs approveCandidate, what `cua engine approve` would take (imported from engine.mjs), in place of engine-minimum.mjs pendingEngine.
- other `aed810316eee#1` `@@ -80,8 +81,9 @@`: F's closing check (ruling 1374): defaultPendingEngine reads engine.mjs approveCandidate, what `cua engine approve` would take (a bundle in the pending slot first, else pendingEngine's answer), so the row's remedy names the build approve takes. Not in the flip's diff: H's line, which the flip leaves as it is, changed in F.
- other `e63db3e2a961#1` `@@ -156,8 +158,11 @@`: The flip's fallback read for the engine row, which also passes staleSlot (removesStaleSlot on this row's facts and builds), so the fallback's remedy agrees with the bundle's state (F's review, the stale slot in place).
- same `3353c12e2ea1#1` `@@ -370,8 +375,10 @@`
- other `44debdce5172#1` `@@ -383,28 +390,44 @@`: Conflict (notInUseRow's parts and installState); H and the flip changed the same code. notInUseRow is the flip's: installState gets the builds, and the outdated remedy is pushed only when no fallback line says it first. installState keeps both intents. From H, the scalpel-3#5 advice: for a pending build below the minimum, install and then approve; where the bundle at the approved path already is this plugin's source signed by the configured identity, remove the pending slot and then approve. From the flip (ruling 1148), the pending build that is named and judged is builds.pending (engine-minimum.mjs pendingEngine), the one the session's notice reads. Where pendingEngine names no bundle, the slot's own read (facts.pending) stands in and is still the build to approve, as H's test holds. The advice to remove the slot is given only when the pending build is in the slot (facts.pending), never for a pending build at the approved path. F's review P1-2: removesStaleSlot (now exported from engine-notice.mjs, with pendingOf), the predicate behind the remove-then-approve advice, also makes the default's fallback open the row with its reason alone, so that advice is the row's one instruction. After F's closing check (ruling 1374), builds.pending is engine.mjs approveCandidate, what `cua engine approve` would take (installState's comment says so).
- other `e253d07557b2#1` `@@ -438,7 +461,7 @@`: F's closing check (ruling 1374): buildWords' comment names engine.mjs approveCandidate, what `cua engine approve` would take, as builds.pending's source. Comment only; not in the flip's diff.
- flip `631d3ce5788b#1` `@@ -55,6 +55,7 @@`: Replaced in F by 5f0044d12724#1, whose note says how.
- flip `5c5c0fd991f5#1` `@@ -145,8 +146,10 @@`: Replaced in F by e63db3e2a961#1, whose note says how.
- flip `c7e1d07536c2#1` `@@ -336,20 +341,30 @@`: Replaced in F by 44debdce5172#1, whose note says how.

## src/runtime/doctor.mjs

- entry `100644 blob`
- other `b1841864cb92#1` `@@ -80,8 +80,8 @@`: The flip's import swap (engine-notice.mjs in place of outdatedRemedy) as it is, its context H's launch.mjs import list. After F's closing check (ruling 1374), engine.mjs's import also takes approveCandidate and engine-minimum.mjs's pendingEngine import is gone.
- other `6ed1b130756b#1` `@@ -239,7 +239,7 @@`: F's closing check (ruling 1374): sharedEngineInputs' default pending read is engine.mjs approveCandidate, what `cua engine approve` would take, so the selection, repl.host and the engine row read the build approve takes. Not in the flip's diff: H's line changed in F.
- same `f363ce0c282c#1` `@@ -249,12 +249,13 @@`
- other `9bacdb375b0a#1` `@@ -304,8 +305,12 @@`: Conflict (repl.host's words). Both intents: H's refusal hint after the message (the context line), and the flip's notice passed to REPL_HOST_REASONS, so engine_not_installed and engine_outdated give the session's own line (ruling 1148). The flip's lines are unchanged; their context also holds H's replHostSelection(host) calls.
- flip `aec6fe511457#1` `@@ -74,7 +74,8 @@`: Replaced in F by b1841864cb92#1, whose note says how.
- flip `c8080355e656#1` `@@ -278,8 +280,12 @@`: Replaced in F by 9bacdb375b0a#1, whose note says how.

## src/runtime/engine-build-failure.mjs

- entry `100644 blob`
- same `c8dac7d9c2ee#1` `@@ -0,0 +1,93 @@`

## src/runtime/engine-notice.mjs

- entry `100644 blob`
- other `0b5789ef43f4#1` `@@ -0,0 +1,115 @@`: The flip's new engine-notice.mjs, with F's review P1-3: a notice quotes a version only when versionParts reads it and a build only when it is a hex build id, and says anything else in fixed words, because a bundle's Info.plist text crosses to remote clients. After the review, the stale slot in place (removesStaleSlot, now in engine-notice.mjs) also sets the remedy wherever the fallback's line appears: remove the slot, then approve, never install then approve. The default read (staleSlotIn) takes the approved location (doctor's shared read, else one codesign) and this plugin's engine build, and only when a stale pending build is the reason. After F's closing check (ruling 1374): every default pending read is engine.mjs approveCandidate, what `cua engine approve` would take; missingEngine asks staleSlot whenever a below-minimum build is pending, whatever a failure's age or a missing builtAt; and a version is quoted as its parsed major.minor.patch alone (versionWords, remedyFor), never build metadata or prerelease text.
- flip `59f30514ed7b#1` `@@ -0,0 +1,66 @@`: Replaced in F by 0b5789ef43f4#1, whose note says how.

## src/runtime/engine.mjs

- entry `100644 blob`
- other `abeb77af08a5#1` `@@ -27,8 +27,10 @@`: The flip's engine-build-failure.mjs import as it is, and, for F's closing check (ruling 1374), engine-minimum.mjs pendingEngine's import, which approveCandidate falls back to when the pending slot is empty. For the below-MIN refusal at the promotion primitive (ruling 1376), the client.mjs import also takes MIN_ENGINE_VERSION, belowMinimum and versionParts.
- other `8464667b6c67#1` `@@ -206,6 +208,23 @@`: F's closing check (ruling 1374): approveCandidate, what `cua engine approve` would put in use, from the files alone: a bundle in the pending slot (its build and version read when its Info.plist can be), else pendingEngine's answer. Every remedy for no usable approved engine reads it, so what they tell the owner to approve is what approve takes. Not in the flip's diff.
- same `b12517b1a2bc#1` `@@ -367,9 +386,23 @@`
- other `45f09fe40290#1` `@@ -388,7 +421,7 @@`: the below-MIN refusal at the promotion primitive (ruling 1376), path (3)'s words: install's line for a build still pending beside the bundle it leaves in place asks approveCandidate (stalePendingWords), and for one below the minimum says to remove the slot, then approve the bundle in place. Not in the flip's diff.
- same `6cf2376e620f#1` `@@ -406,7 +439,10 @@`
- other `56ccba24c83f#1` `@@ -581,7 +617,8 @@`: F's closing check (ruling 1374): approveExclusively claims the pending slot only when approveCandidate names the slot's bundle, so approve's choice and every remedy are one function's answer. Not in the flip's diff.
- other `e077143fdbd4#1` `@@ -597,12 +634,39 @@`: the below-MIN refusal at the promotion primitive (ruling 1376): refuseBelowMinimum, asked by promote and approveAtPath, and stalePendingWords, install's line for a below-minimum slot. Not in the flip's diff. After ruling 1384, stalePendingWords's line names the version found ('unreadable' when it cannot be read), the minimum, and that cua engine approve refuses that build. After ruling 1385, refuseBelowMinimum is exported, and the spike's device side (scripts/spike/engine/measure/engine-device.mjs) asks it before it launches a bundle or writes approved.json.
- other `16aadc86e94b#1` `@@ -618,7 +682,7 @@`: the below-MIN refusal at the promotion primitive (ruling 1376): claimPending's claim carries the claimed bundle's version, which promote judges. Not in the flip's diff.
- other `041f2040fd90#1` `@@ -658,11 +722,13 @@`: the below-MIN refusal at the promotion primitive (ruling 1376): promote refuses a claim below the minimum before it stops the running engine or moves anything, giving the claim back to the slot. Not in the flip's diff.
- other `a8d34c811bc6#1` `@@ -799,6 +865,7 @@`: the below-MIN refusal at the promotion primitive (ruling 1376): approveAtPath refuses a bundle at the approved path below the minimum before anything is launched or approved.json written. Not in the flip's diff.
- same `9904d609fa95#1` `@@ -863,6 +930,7 @@`
- flip `f2c6101a50af#1` `@@ -27,6 +27,7 @@`: Replaced in F by abeb77af08a5#1, whose note says how.

## src/runtime/install.mjs

- entry `100644 blob`
- other `ae54eb50a4fd#1` `@@ -60,9 +60,13 @@`: Conflict (imports). The flip's imports (engine-build-failure, engine-minimum, the macOS minimum, replHostFor, hostSettingsFrom) beside H's vendor-tree.mjs import; H's removal of the deb constants (DEB_TOOLS, DEB_PAYLOAD) is kept. After F's closing check (ruling 1374), engine.mjs's import also takes approveCandidate and engine-minimum.mjs's import takes pendingMeetsMinimum alone. For the below-MIN refusal at the promotion primitive (ruling 1376), engine.mjs's import also takes enginePaths, and client.mjs's import also takes versionParts.
- other `13f9ca5024dd#1` `@@ -392,11 +396,51 @@`: The flip's installMacosEngine warning (cause, serves, pending), as it is but for F's closing check (ruling 1374): the default pending read is engine.mjs approveCandidate, what `cua engine approve` would take, in place of engine-minimum.mjs pendingEngine, so the warning's approvable build is the one approve takes. For the below-MIN refusal at the promotion primitive (ruling 1376): the warning's stalePending (a below-minimum build in the slot, which approve would take first and refuses) and its comment. After ruling 1384, stalePending carries the version as major.minor.patch or 'unreadable', and the minimum.
- other `4dd45022da55#1` `@@ -410,9 +454,9 @@`: The flip's reported(failed, dir) as it is, and, for the below-MIN refusal at the promotion primitive (ruling 1376), a pass that leaves the bundle in place carries stalePending when a below-minimum build is in the slot.
- flip `2c04fcce3caa#1` `@@ -59,7 +59,11 @@`: Replaced in F by ae54eb50a4fd#1, whose note says how.
- flip `5e55c76b6629#1` `@@ -376,11 +380,39 @@`: Replaced in F by 13f9ca5024dd#1, whose note says how.
- flip `1abdab471d9b#1` `@@ -394,7 +426,7 @@`: Replaced in F by 4dd45022da55#1, whose note says how.

## src/runtime/launch.mjs

- entry `100644 blob`
- other `87e1af73d7ec#1` `@@ -209,8 +209,9 @@`: The flip's engine-build-failure and engine-notice imports, the latter also taking staleSlotIn (F's review, the stale slot in place). After F's closing check (ruling 1374): engine.mjs's import takes approveCandidate, engine-notice.mjs's also versionWords and remedyFor, and engine-minimum.mjs's import (outdatedRemedy, pendingEngine) is gone.
- other `c1da6e846c5b#1` `@@ -490,10 +491,13 @@`: Conflict (DEFAULT_NATIVE_ENGINES). The flip's darwin: 'cua' and its macOS comment, with H's Linux sentence (since M6a a home without an engine this cua can drive is refused, naming the installer) in place of the flip's stale 'keeps the vendor's, with a warning', and H's export VENDOR_ENGINE_RETIRED_IN = '0.30.0'.
- other `a1ce76711a8f#1` `@@ -546,35 +550,41 @@`: Conflict (nativeEngineFor's parameters and setting). Both: H's probeTimeoutMs passed to linuxEngineFor and engineSetting(..., platform); the flip's buildFailure parameter and its default read (engine-build-failure.mjs readBuildFailure). The flip's +/- lines are those of its own hunk on H's lines. After the review, nativeEngineFor also takes a staleSlot seam (default engine-notice.mjs staleSlotIn), so an explicit selection's engine_not_installed refusal names removing a stale slot rather than install then approve. After F's closing check (ruling 1374): the default pending read is engine.mjs approveCandidate, what `cua engine approve` would take, and the engine_outdated refusal quotes versions by versionWords and remedyFor (major.minor.patch alone).
- flip `cb0dc23770b1#1` `@@ -197,6 +197,8 @@`: Replaced in F by 87e1af73d7ec#1, whose note says how.
- flip `5d69635ddf04#1` `@@ -457,10 +459,13 @@`: Replaced in F by c1da6e846c5b#1, whose note says how.
- flip `a0e6e61bce18#1` `@@ -501,29 +506,33 @@`: Replaced in F by a1ce76711a8f#1, whose note says how.

## src/services/engine/client.mjs

- entry `100644 blob`
- same `84d2e2051204#1` `@@ -85,13 +85,13 @@`

## test/accept-macos-selection.test.mjs

- entry `100644 blob`
- same `4396c16ea8a4#1` `@@ -118,17 +118,16 @@`

## test/accept-serve-engine.test.mjs

- entry `100644 blob`
- same `ffe43db83071#1` `@@ -68,10 +68,18 @@`

## test/doctor-engine.test.mjs

- entry `100644 blob`
- same `6cee6dfefaa1#1` `@@ -39,14 +39,15 @@`
- same `727d778ecb7f#1` `@@ -284,7 +285,10 @@`
- other `5f6c00ed9c3d#1` `@@ -294,14 +298,32 @@`: Auto-merged flip test, with one expectation changed to follow doctor-engine.mjs's resolution: the stale-pending fallback row's bundle detail now ends with H's advice ('cua install --engine builds this plugin's engine pending in its place, then approve it with cua engine approve (the owner at the console)'), where the flip's ended with outdatedRemedy's words. The row's opening line, the session notice, is the flip's and unchanged.
- other `ef448034e148#1` `@@ -324,6 +346,19 @@`: F's review P1-2's test: the default's fallback with a stale slot to remove opens with the reason alone and gives one instruction; where install would rebuild, the remedy stays.
- same `0c20b179cb32#1` `@@ -344,8 +379,8 @@`
- same `8e5889a3f235#1` `@@ -357,23 +392,27 @@`
- same `b96fd4e9c6b8#1` `@@ -570,3 +609,28 @@`
- flip `246b99a5e824#1` `@@ -276,14 +280,32 @@`: Replaced in F by 5f6c00ed9c3d#1, whose note says how.

## test/engine-fallback-connection.test.mjs

- entry `100644 blob`
- other `10a8459565de#1` `@@ -0,0 +1,265 @@`: The flip's new test file, with F's review P1-3's case: a path-bearing version or build never reaches the refusal's engine notice. Then the stale slot in place: the session notice, the no-runtime refusal, an explicit selection's refusal and repl.host name removing the slot, never install then approve. After F's closing check (ruling 1374): every surface (the notice, the refusals, repl.host) quotes a version as major.minor.patch alone.
- flip `50ce978174d4#1` `@@ -0,0 +1,180 @@`: Replaced in F by 10a8459565de#1, whose note says how.

## test/engine-notice.test.mjs

- entry `100644 blob`
- other `6fd27db5feff#1` `@@ -0,0 +1,238 @@`: The flip's new test file, with F's review P1-3's case: malformed versions and builds are said in fixed words. And the stale slot in place: the remedy removes the slot, then approves, asked only for a stale pending build; removesStaleSlot's cases. After F's closing check (ruling 1374): the stale slot is asked on a failure newer than the pending build and on no builtAt, and a version is printed as major.minor.patch alone.
- flip `4cbd651cf5ec#1` `@@ -0,0 +1,172 @@`: Replaced in F by 6fd27db5feff#1, whose note says how.

## test/fixtures/mcp-harness.mjs

- entry `100644 blob`
- same `46016a39cb91#1` `@@ -150,14 +150,15 @@`

## test/mcp-http.test.mjs

- entry `100644 blob`
- same `9bd9e566c729#1` `@@ -5,7 +5,9 @@`
- other `534a3c56b508#1` `@@ -59,7 +61,7 @@`: F's review P1-1: the fake device of these tests is macOS's (platform 'darwin'), whatever runs them.
- other `02671a431be9#1` `@@ -239,11 +241,52 @@`: The flip's refused-open test, preceded by F's review P1-1's test: a Linux device's missing runtime names the serving copy's installer and the device's diagnosis, with no path.
- other `96a1207ba95e#1` `@@ -1024,15 +1067,36 @@`: The flip's real-connection test, with F's review P1-1: on Linux the missing runtime's words are Linux's.
- flip `8d678de65d56#1` `@@ -239,11 +241,38 @@`: Replaced in F by 02671a431be9#1, whose note says how.
- flip `43a66f73bb91#1` `@@ -1024,15 +1053,36 @@`: Replaced in F by 96a1207ba95e#1, whose note says how.

## test/mcp-server.test.mjs

- entry `100644 blob`
- same `fbef5679cfd0#1` `@@ -477,6 +477,66 @@`

## test/probe-pinned-engine.test.mjs

- entry `100644 blob`
- same `7e5155c7e84d#1` `@@ -17,7 +17,10 @@`

## test/remote-client.test.mjs

- entry `100644 blob`
- other `097ada0f8081#1` `@@ -35,7 +35,7 @@`: F's review P1-1: the fake device is macOS's (platform 'darwin'), so its missing-runtime words are the flip's on any runner.
- same `a82e2b70578f#1` `@@ -435,6 +435,11 @@`

## test/repl-parity/selection-lane.test.mjs

- entry `100644 blob`
- same `549fbf8b6a20#1` `@@ -73,9 +73,11 @@`

## test/repl-parity/selection-oracle.test.mjs

- entry `100644 blob`
- other `f1566c193115#1` `@@ -32,11 +32,14 @@`: Auto-merged: the flip's oracle default assertions as they are. The hunk differs from the flip's only in context: H's Linux row inputs (installed, managedNode).
- same `09fa18873970#1` `@@ -122,10 +125,14 @@`
- same `8a167c548426#1` `@@ -144,7 +151,12 @@`
- same `261624a52a45#1` `@@ -158,7 +170,7 @@`
- same `538cc403ba30#1` `@@ -240,8 +252,21 @@`
- flip `6a4252998723#1` `@@ -29,11 +29,14 @@`: Replaced in F by f1566c193115#1, whose note says how.

## test/runtime-engine-install.test.mjs

- entry `100644 blob`
- same `785b60935846#1` `@@ -22,7 +22,7 @@`
- same `6fe7a961f427#1` `@@ -31,7 +31,7 @@`
- same `a63cbabba434#1` `@@ -48,12 +48,12 @@`
- same `4c12b215a721#1` `@@ -61,6 +61,7 @@`
- same `822c35cbf07f#1` `@@ -97,15 +98,86 @@`
- same `6e700e3c06ec#1` `@@ -137,7 +209,7 @@`
- same `1ccd54a91484#1` `@@ -172,7 +244,7 @@`
- other `5138917510d7#1` `@@ -224,3 +296,33 @@`: the below-MIN refusal at the promotion primitive (ruling 1376)'s test of path (3)'s install words (the final line and the failure's remedy). Not in the flip's diff. With ruling 1384's version, minimum and refusal clause, an unreadable version included.

## test/runtime-engine.test.mjs

- entry `100644 blob`
- other `06939fb65b43#1` `@@ -16,7 +16,9 @@`: F's closing check (ruling 1374): the imports of its test (engine-notice.mjs missingEngine and staleSlotIn, engine-build-failure.mjs readBuildFailure, engine.mjs approveCandidate). Not in the flip's diff.
- same `1e5ccde582bb#1` `@@ -312,6 +314,32 @@`
- same `f17690f4e036#1` `@@ -818,10 +846,12 @@`
- other `ac0b906b68fb#1` `@@ -1444,3 +1474,204 @@`: F's closing check (ruling 1374)'s test: the remedy for no approved engine follows what approve would take, for a failure newer than the pending build, a pending build with no builtAt, one below the minimum and a valid one, each checked against approve's own choice. Not in the flip's diff. Then the below-MIN refusal at the promotion primitive (ruling 1376)'s tests: one per reviewed path (1) to (4), one per caller of the primitives (promote, approveAtPath with no slot candidate and with promote: false, cua engine approve), a version that cannot be read, and install's words for a below-minimum slot. Ruling 1384's test: install's line for a below-minimum slot names its version ('unreadable' too), the minimum, and that approve refuses it.

## test/runtime-launch.test.mjs

- entry `100644 blob`
- same `e670f7b47040#1` `@@ -7,7 +7,7 @@`
- other `472fc143d13a#1` `@@ -339,16 +339,19 @@`: Conflict (the selection fixtures). H's hostFor with ENGINE_INPUTS (on Linux cua's engine installed at 0.4.7) and H's DEFAULT_LINUX_ENGINE (cua's, installed); the flip's EXPLICIT_VENDOR_ENGINE and DEFAULT_MACOS_ENGINE. DEFAULT_MACOS_ENGINE is now its own value (vendor, engine_not_installed, warn) instead of an alias of the Linux constant, which H changed.
- same `ac5f48d64802#1` `@@ -358,8 +361,9 @@`
- same `e42dc4c33f7d#1` `@@ -368,7 +372,11 @@`
- same `ad058d2356a6#1` `@@ -385,13 +393,16 @@`
- same `da4b2856c0cf#1` `@@ -402,7 +413,8 @@`
- same `bde129363e30#1` `@@ -424,18 +436,21 @@`
- same `e54987a75339#1` `@@ -483,11 +498,15 @@`
- other `e36dfbe53165#1` `@@ -506,7 +525,8 @@`: Auto-merged: the flip's buildLaunch assertions as they are. The hunk differs from the flip's only in context: H's ownHostNode({platform: 'darwin', ...}).
- same `3cb50e6b8094#1` `@@ -754,7 +774,9 @@`
- same `5dda10753d02#1` `@@ -787,8 +809,9 @@`
- same `9089c42e2ff4#1` `@@ -990,7 +1013,7 @@`
- same `2e9c52be416c#1` `@@ -1010,8 +1033,10 @@`
- same `c7fb15824f10#1` `@@ -1046,6 +1071,26 @@`
- same `08f2c37eec6a#1` `@@ -1053,7 +1098,8 @@`
- same `ded584fc4582#1` `@@ -1086,17 +1132,19 @@`
- same `31a376555989#1` `@@ -1202,8 +1250,8 @@`
- same `0b667ab8de94#1` `@@ -1330,9 +1378,10 @@`
- flip `ab1764295afa#1` `@@ -320,17 +320,18 @@`: Replaced in F by 472fc143d13a#1, whose note says how.
- flip `5b22481070e5#1` `@@ -488,7 +505,8 @@`: Replaced in F by e36dfbe53165#1, whose note says how.

## test/runtime-linux-engine-selection.test.mjs

- entry `100644 blob`
- other `5954c6d3861d#1` `@@ -263,14 +263,14 @@`: The flip's per-platform default test as it is, except its title: 'each kept on the vendor's where no engine this cua drives is installed' is now 'macOS's kept on the vendor's where no engine this cua drives is approved', because H refuses Linux without an engine (#171 M6a). Its context is H's engine_outdated assertion.
- flip `d41823e921df#1` `@@ -118,14 +118,14 @@`: Replaced in F by 5954c6d3861d#1, whose note says how.

## test/sandbox-probe/m2-mini.test.mjs

- entry `100644 blob`
- same `848c6b8b784c#1` `@@ -109,6 +109,7 @@`

## test/serve-lazy.test.mjs

- entry `100644 blob`
- same `36774d5ac0d8#1` `@@ -99,12 +99,15 @@`

## test/services-engine-client.test.mjs

- entry `100644 blob`
- same `e93cca672e30#1` `@@ -17,7 +17,9 @@`
- same `d141594cec4f#1` `@@ -51,8 +53,8 @@`
- same `b362f980921e#1` `@@ -60,14 +62,14 @@`
- same `84ce2e79797b#1` `@@ -76,20 +78,23 @@`
- same `c1a0d453343c#1` `@@ -102,7 +107,7 @@`
- same `c01e5a69d288#1` `@@ -114,7 +119,7 @@`
- same `07624d6af5da#1` `@@ -122,7 +127,7 @@`
- same `756da6b6671b#1` `@@ -137,7 +142,7 @@`
- same `f508b5d12ebd#1` `@@ -149,14 +154,14 @@`
- same `75e33d4b6b74#1` `@@ -164,7 +169,7 @@`
- same `05261ed7691c#1` `@@ -172,7 +177,7 @@`
- same `3fec19fd719e#1` `@@ -187,7 +192,7 @@`
- same `67936f186037#1` `@@ -223,7 +228,7 @@`
- same `15b7b4655626#1` `@@ -243,7 +248,7 @@`
- same `f9ff0210df59#1` `@@ -254,7 +259,7 @@`
- same `b3ec308814d9#1` `@@ -270,7 +275,7 @@`
- same `4b75b2a96a7e#1` `@@ -289,7 +294,7 @@`
- same `7c232826e6db#1` `@@ -305,7 +310,7 @@`
- same `a2e8318dc3f3#1` `@@ -329,7 +334,7 @@`
- same `9413270b5c25#1` `@@ -350,7 +355,7 @@`
- same `9cc76d0999dc#1` `@@ -367,7 +372,7 @@`
- same `9c73572cccbd#1` `@@ -381,7 +386,7 @@`
- same `e8254f08e533#1` `@@ -398,7 +403,7 @@`
- same `59c7713b00cb#1` `@@ -424,7 +429,7 @@`
- same `185696d68a54#1` `@@ -444,7 +449,7 @@`
- same `f18beb169286#1` `@@ -456,7 +461,7 @@`
- same `fed262cbf47f#1` `@@ -471,7 +476,7 @@`
- same `2973e7b566a8#1` `@@ -488,7 +493,7 @@`
- same `c0b93e7eef69#1` `@@ -510,7 +515,7 @@`
- same `56e176e71b16#1` `@@ -672,7 +677,7 @@`
- same `f1fad53998ed#1` `@@ -708,7 +713,7 @@`
- same `7440fbb9e65d#1` `@@ -758,7 +763,7 @@`
- same `56a8426fbe3e#1` `@@ -880,7 +885,7 @@`
- same `477c0841bb1e#1` `@@ -899,7 +904,7 @@`

## test/services-engine-service.test.mjs

- entry `100644 blob`
- same `2e30606a1d41#1` `@@ -51,11 +51,13 @@`
- same `56337ab2609e#1` `@@ -101,7 +103,7 @@`
- same `c84cf2ad19d3#1` `@@ -148,7 +150,7 @@`
- same `057a59c6b5f4#1` `@@ -206,7 +208,7 @@`
- same `73fb5625bdfd#1` `@@ -302,7 +304,7 @@`
- same `fcd4b5eef035#1` `@@ -832,10 +834,10 @@`
- same `6da654af7b48#1` `@@ -961,7 +963,7 @@`
- same `4afef5dd0763#1` `@@ -1020,7 +1022,7 @@`
- same `cf8523270961#1` `@@ -1064,8 +1066,8 @@`

## Outside the flip (declared)

Files outside the flip's that F changes on purpose, each with its note; every hunk of
`git diff H F` in them is listed by its key and ranges.

### scripts/spike/engine/measure/engine-device.mjs

- note: the below-minimum guard on the measurement harness's own launch and approval write (ruling 1385), tooling outside the flip; it imports F's refuseBelowMinimum
- hunk `98c20ec97625#1` `@@ -15,6 +15,7 @@`
- hunk `0eff684c468b#1` `@@ -33,6 +34,8 @@`
- hunk `ffb991642ad5#1` `@@ -93,12 +96,30 @@`
- hunk `d83a2229034a#1` `@@ -187,9 +208,7 @@`
- hunk `76e511b3fcf3#1` `@@ -213,5 +232,5 @@`

### test/spike-engine-measure-engine.test.mjs

- note: the below-minimum guard on the measurement harness's own launch and approval write (ruling 1385), tooling outside the flip; it imports F's refuseBelowMinimum
- hunk `016b0bfee895#1` `@@ -8,7 +8,8 @@`
- hunk `4759bf20f4d0#1` `@@ -176,6 +177,9 @@`
- hunk `62c1a8df618a#1` `@@ -269,3 +273,51 @@`

## Summary

| file | same | other | flip unpaired |
|---|---|---|---|
| `.claude-plugin/marketplace.json` | 0 | 1 | 1 |
| `.claude-plugin/plugin.json` | 0 | 1 | 1 |
| `README.md` | 7 | 5 | 5 |
| `docs/evidence/2026-11-23-own-native-engine/hosted.md` | 1 | 0 | 0 |
| `docs/onboarding-new-mac.md` | 6 | 0 | 0 |
| `package.json` | 0 | 1 | 1 |
| `scripts/accept/secret-seed.mjs` | 2 | 0 | 0 |
| `scripts/probe/lib.mjs` | 1 | 0 | 0 |
| `scripts/probe/pinned-engine.mjs` | 1 | 0 | 0 |
| `scripts/repl-parity/selection.mjs` | 2 | 1 | 1 |
| `scripts/sandbox-probe/hosted-gate.sh` | 2 | 0 | 0 |
| `scripts/sandbox-probe/m2-mini.sh` | 2 | 0 | 0 |
| `src/cli.mjs` | 2 | 1 | 1 |
| `src/mcp/connection.mjs` | 2 | 3 | 3 |
| `src/mcp/http.mjs` | 0 | 3 | 2 |
| `src/mcp/server.mjs` | 7 | 0 | 0 |
| `src/mcp/surface.mjs` | 1 | 0 | 0 |
| `src/remote/client.mjs` | 1 | 0 | 0 |
| `src/runtime/doctor-engine.mjs` | 1 | 5 | 3 |
| `src/runtime/doctor.mjs` | 1 | 3 | 2 |
| `src/runtime/engine-build-failure.mjs` | 1 | 0 | 0 |
| `src/runtime/engine-notice.mjs` | 0 | 1 | 1 |
| `src/runtime/engine.mjs` | 3 | 8 | 1 |
| `src/runtime/install.mjs` | 0 | 3 | 3 |
| `src/runtime/launch.mjs` | 0 | 3 | 3 |
| `src/services/engine/client.mjs` | 1 | 0 | 0 |
| `test/accept-macos-selection.test.mjs` | 1 | 0 | 0 |
| `test/accept-serve-engine.test.mjs` | 1 | 0 | 0 |
| `test/doctor-engine.test.mjs` | 5 | 2 | 1 |
| `test/engine-fallback-connection.test.mjs` | 0 | 1 | 1 |
| `test/engine-notice.test.mjs` | 0 | 1 | 1 |
| `test/fixtures/mcp-harness.mjs` | 1 | 0 | 0 |
| `test/mcp-http.test.mjs` | 1 | 3 | 2 |
| `test/mcp-server.test.mjs` | 1 | 0 | 0 |
| `test/probe-pinned-engine.test.mjs` | 1 | 0 | 0 |
| `test/remote-client.test.mjs` | 1 | 1 | 0 |
| `test/repl-parity/selection-lane.test.mjs` | 1 | 0 | 0 |
| `test/repl-parity/selection-oracle.test.mjs` | 4 | 1 | 1 |
| `test/runtime-engine-install.test.mjs` | 7 | 1 | 0 |
| `test/runtime-engine.test.mjs` | 2 | 2 | 0 |
| `test/runtime-launch.test.mjs` | 16 | 2 | 2 |
| `test/runtime-linux-engine-selection.test.mjs` | 0 | 1 | 1 |
| `test/sandbox-probe/m2-mini.test.mjs` | 1 | 0 | 0 |
| `test/serve-lazy.test.mjs` | 1 | 0 | 0 |
| `test/services-engine-client.test.mjs` | 34 | 0 | 0 |
| `test/services-engine-service.test.mjs` | 9 | 0 | 0 |

Assertion passed: every file of git diff --name-only H F (46 + 2 declared) is one of the flip's 46 or declared.
Declared outside the flip: 2 file(s): scripts/spike/engine/measure/engine-device.mjs, test/spike-engine-measure-engine.test.mjs (each noted).
This check's own evidence directory, `docs/evidence/2026-11-30-m5-flip-F/`, is set apart from the comparison: docs/evidence/2026-11-30-m5-flip-F/flip-merge-check.mjs, docs/evidence/2026-11-30-m5-flip-F/flip-merge-check.test.mjs, docs/evidence/2026-11-30-m5-flip-F/report.md, docs/evidence/2026-11-30-m5-flip-F/resolution-notes.json.
Check passed: every unpaired hunk on either side has its note, every note names one, and every entry and binary file is what the flip made it.
