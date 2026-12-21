#!/bin/sh
# #709's keep check on #433's kit (./README.md, "#709's keep gates"): on a GitHub-hosted runner, main's engine at BASE and
# this checkout's, each built from source as the probe's workflows built them, run #433's and #442's overlay cells
# interleaved in one lane (`qualify` mode, the kit's own pairing, cold hits), then ./keep-report.mjs judges them pair by
# pair: every row of this checkout's head answers as its paired main row, verdict and guard reason, and no head click
# reaches a control main's did not.
#   sh scripts/probe-433/keep-gate.sh cft|safari|electron
set -eu
LANE="$1"
BASE=c20867ba56c2f6251c29b04310f692fdfadf8e41  # #709's base (main with #736 and #737)
# #433's overlay cells (the veil over a live, rebuilt, re-rendered or twinned link; the scrim; the veil over nothing) and
# #442's shapes under the record's inert layer.
CELLS=overcontrol,bgbutton,rebuildunder,scrim,nounder,tipremount,twinunder,siblingstack,widen,shrinkfront,textoutside,parentpad,contentsfront,relabelfront,relabelfirst,rescrim,scrimhidden,overflowlink,deepfront
REPS="${PROBE433_KEEP_REPS:-6}"
OUT="$PWD/qual-433-keep-$LANE-out"
mkdir -p "$OUT"
test "$RUNNER_ENVIRONMENT" = github-hosted
test "$(git rev-parse "$BASE^{commit}")" = "$BASE"
HEAD_SHA=$(git rev-parse HEAD)
git log -1 --format='kit %H %s'
sw_vers
node --test scripts/probe-433/kit.test.mjs

# The two engines, release builds of the raw binary (the kit drives it on its own socket, CUA_ENGINE_SOCKET).
MAIN_SRC="$RUNNER_TEMP/q433-main-src"
git worktree add --detach "$MAIN_SRC" "$BASE"
swift build -c release --package-path "$MAIN_SRC/native/engine" --scratch-path "$RUNNER_TEMP/q433-main-build"
swift build -c release --package-path "$PWD/native/engine" --scratch-path "$RUNNER_TEMP/q433-fix-build"

# The lane's browser: Chrome for Testing at the harness pin, or the kit's own Electron; Safari is the image's.
case "$LANE" in
  cft)
    node scripts/native-matrix/fixtures/chrome-for-testing.mjs --pin scripts/repl-parity/hosted/chrome-for-testing.json --cache "$RUNNER_TEMP/cft" > "$RUNNER_TEMP/cft.json"
    PROBE433_CFT_APP=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).appPath' "$RUNNER_TEMP/cft.json")
    export PROBE433_CFT_APP
    ;;
  electron) npm ci --prefix scripts/probe-433/electron --no-audit --no-fund ;;
  safari) ;;
  *) echo "keep-gate: unknown lane $LANE" >&2; exit 2 ;;
esac

# The owned helper and the cover app (#395's activation witness), as the probe's workflow compiled them.
swiftc -O scripts/probe-433/host.swift -o "$RUNNER_TEMP/q433-host"
COVER="$RUNNER_TEMP/Probe433 Cover.app"
mkdir -p "$COVER/Contents/MacOS"
cat > "$COVER/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>q433</string>
<key>CFBundleIdentifier</key><string>org.cua.probe395.cover</string>
<key>CFBundleName</key><string>Probe433</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>
PLIST
cp "$RUNNER_TEMP/q433-host" "$COVER/Contents/MacOS/q433"
codesign --force --sign - "$COVER"

# The run publishes status.json, config.json and rows.json whatever it finds; the report decides the gate.
MAIN_SHA="$BASE" FIX_SHA="$HEAD_SHA" PROBE_CELLS="$CELLS" PROBE_REPS="$REPS" \
  node scripts/probe-433/run.mjs "$LANE" qualify "$RUNNER_TEMP" "$OUT" "$RUNNER_TEMP/q433-host" "$COVER/Contents/MacOS/q433" \
  "main::$RUNNER_TEMP/q433-main-build/release/cua-engine" "fix::$RUNNER_TEMP/q433-fix-build/release/cua-engine" || true
node scripts/probe-433/keep-report.mjs "$OUT"
