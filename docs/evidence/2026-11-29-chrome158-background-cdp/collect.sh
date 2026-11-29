#!/bin/bash
# #610: brings finished runs into this directory as evidence: each run's rows gzipped, its tables, and its log.
#   bash collect.sh linux <runs directory> <label>...        from run.sh's output directories
#   bash collect.sh macos <unpacked directory> <run id>      from pack-log.py unpack's <label>.jsonl files
set -eu
HERE=$(cd "$(dirname "$0")" && pwd -P)
kind=$1 from=$2; shift 2
case "$kind" in
  linux)
    mkdir -p "$HERE/linux"
    for label in "$@"; do
      gzip -9 -n -c "$from/$label/samples.jsonl" > "$HERE/linux/$label.jsonl.gz"
      python3 -I "$HERE/summarize.py" "$from/$label/samples.jsonl" --states --slow 250 > "$HERE/linux/$label.summary.md"
      cp "$from/$label/run.log" "$HERE/linux/$label.run.txt"
    done ;;
  macos)
    out=$HERE/macos/run-$1
    mkdir -p "$out"
    for file in "$from"/*.jsonl; do
      label=$(basename "$file" .jsonl)
      gzip -9 -n -c "$file" > "$out/$label.jsonl.gz"
      python3 -I "$HERE/summarize.py" "$file" --states --slow 250 > "$out/$label.summary.md"
    done ;;
  *) echo "usage: collect.sh linux <runs dir> <label>... | macos <unpacked dir> <run id>" >&2; exit 2 ;;
esac
