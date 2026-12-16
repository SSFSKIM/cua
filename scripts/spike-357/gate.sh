#!/bin/sh
# Spike #357's hosted run (ci-kit gates spike357-*, dispatch only): this checkout's engine (main plus the spike's
# `spike357Reuse` switch and timestamps) built in release, the tools compiled, the app installed when the image lacks it,
# then ./measure.mjs. It always exits nonzero: ci-kit uploads a gate's artifacts only when the gate fails.
#   sh scripts/spike-357/gate.sh <safari|cft|firefox|textedit> <behind,front> [reps] [budget-minutes] [cells] [arms]
set -u
app=$1 placements=$2 reps=${3:-20} budget=${4:-75} cells=${5:-} arms=${6:-main,off,reread}
test "${RUNNER_ENVIRONMENT:-}" = github-hosted || { echo "spike 357 runs only on a GitHub-hosted runner" >&2; exit 2; }
sw_vers
echo "image ${ImageOS:-?} ${ImageVersion:-?}"
system_profiler SPDisplaysDataType 2>/dev/null | grep -E "Resolution|Retina" || true
set -e
swift build -c release --package-path native/engine --scratch-path "$RUNNER_TEMP/eng" 2>&1 | tail -3
for tool in side pix axwatch; do xcrun swiftc -O -o "$RUNNER_TEMP/$tool" "scripts/spike-357/$tool.swift"; done
if [ "$app" = firefox ]; then
  if [ ! -d /Applications/Firefox.app ]; then brew install --cask firefox > "$RUNNER_TEMP/brew-firefox.log" 2>&1; fi
  sudo mkdir -p /Applications/Firefox.app/Contents/Resources/distribution
  printf '%s\n' '{"policies":{"DisableAppUpdate":true}}' | sudo tee /Applications/Firefox.app/Contents/Resources/distribution/policies.json > /dev/null
fi
# The system's typing aids off on this throwaway VM, so typed words are never rewritten (#354: "Add period with
# double-space" rewrote text); TextEdit's own too, and its caret held on (no blink) for the pixel comparison.
for key in NSAutomaticSpellingCorrectionEnabled NSAutomaticTextReplacementEnabled NSAutomaticQuoteSubstitutionEnabled NSAutomaticDashSubstitutionEnabled \
  NSAutomaticCapitalizationEnabled NSAutomaticPeriodSubstitutionEnabled NSAutomaticInlinePredictionEnabled NSAutomaticTextCompletionEnabled; do
  defaults write -g "$key" -bool false
  defaults write com.apple.TextEdit "$key" -bool false
done
defaults write kCFPreferencesAnyApplication TSMLanguageIndicatorEnabled -bool false
defaults write -g NSTextInsertionPointBlinkPeriodOn -float 100000000
defaults write -g NSTextInsertionPointBlinkPeriodOff -float 0
defaults write com.apple.TextEdit RichText -int 0
defaults write com.apple.TextEdit ApplePersistenceIgnoreState -bool YES
defaults write com.apple.TextEdit NSQuitAlwaysKeepsWindows -bool NO
set +e
node scripts/spike-357/measure.mjs --app "$app" --placements "$placements" --reps "$reps" --budget "$budget" --arms "$arms" ${cells:+--cells "$cells"} \
  --out spike357-out --engine "$RUNNER_TEMP/eng/release/cua-engine" --side "$RUNNER_TEMP/side" --pix "$RUNNER_TEMP/pix" --axwatch "$RUNNER_TEMP/axwatch"
echo "measure exited $?; rows: $(wc -l < spike357-out/rows.jsonl 2>/dev/null || echo 0)"
exit 1
