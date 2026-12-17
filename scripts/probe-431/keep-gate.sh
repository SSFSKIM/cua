#!/bin/sh
# #521's keep check on #431's kit (./README.md, "#521's keep gates"): on a GitHub-hosted runner, main's engine at BASE and
# this checkout's, each built from source as the probe's workflow built them, run #431's genuine re-creation cells
# interleaved in one lane (`qualify` mode, the kit's own pairing), then ./keep-report.mjs judges them with the kit's
# `keptAsMain`: every row of this checkout's head is the verdict of its paired main row, kept and landed.
#   sh scripts/probe-431/keep-gate.sh cft|safari|electron
set -eu
LANE="$1"
BASE=1dbcf4eeeec7d93a54bca6a31ee581490949c148  # #521's base (main with #707)
CELLS=remount,retext,plain,like,btnremount,tableremount,tablecellremount
REPS="${PROBE431_KEEP_REPS:-12}"
OUT="$PWD/qual-431-keep-$LANE-out"
mkdir -p "$OUT"
test "$RUNNER_ENVIRONMENT" = github-hosted
test "$(git rev-parse "$BASE^{commit}")" = "$BASE"
HEAD_SHA=$(git rev-parse HEAD)
git log -1 --format='kit %H %s'
sw_vers
node --test scripts/probe-431/kit.test.mjs

# The two engines, release builds of the raw binary (the kit drives it on its own socket, CUA_ENGINE_SOCKET).
MAIN_SRC="$RUNNER_TEMP/q431-main-src"
git worktree add --detach "$MAIN_SRC" "$BASE"
swift build -c release --package-path "$MAIN_SRC/native/engine" --scratch-path "$RUNNER_TEMP/q431-main-build"
swift build -c release --package-path "$PWD/native/engine" --scratch-path "$RUNNER_TEMP/q431-fix-build"

# The lane's browser: Chrome for Testing at the harness pin, or the kit's own Electron; Safari is the image's.
case "$LANE" in
  cft)
    node scripts/native-matrix/fixtures/chrome-for-testing.mjs --pin scripts/repl-parity/hosted/chrome-for-testing.json --cache "$RUNNER_TEMP/cft" > "$RUNNER_TEMP/cft.json"
    PROBE431_CFT_APP=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).appPath' "$RUNNER_TEMP/cft.json")
    export PROBE431_CFT_APP
    ;;
  electron) npm ci --prefix scripts/probe-431/electron --no-audit --no-fund ;;
  safari) ;;
  *) echo "keep-gate: unknown lane $LANE" >&2; exit 2 ;;
esac

# The owned helper and the cover app (#395's activation witness), as the probe's workflow compiled them.
swiftc -O scripts/probe-431/host.swift -o "$RUNNER_TEMP/q431-host"
COVER="$RUNNER_TEMP/Probe431 Cover.app"
mkdir -p "$COVER/Contents/MacOS"
cat > "$COVER/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>q431</string>
<key>CFBundleIdentifier</key><string>org.cua.probe395.cover</string>
<key>CFBundleName</key><string>Probe431</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>
PLIST
cp "$RUNNER_TEMP/q431-host" "$COVER/Contents/MacOS/q431"
codesign --force --sign - "$COVER"

# The run publishes status.json, summary.json and rows.json whatever it finds; the report decides the gate.
MAIN_SHA="$BASE" FIX_SHA="$HEAD_SHA" PROBE_CELLS="$CELLS" PROBE_REPS="$REPS" \
  node scripts/probe-431/run.mjs "$LANE" qualify "$RUNNER_TEMP" "$OUT" "$RUNNER_TEMP/q431-host" "$COVER/Contents/MacOS/q431" \
  "main::$RUNNER_TEMP/q431-main-build/release/cua-engine" "fix::$RUNNER_TEMP/q431-fix-build/release/cua-engine" || true
node scripts/probe-431/keep-report.mjs "$OUT"
