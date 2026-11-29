#!/bin/bash
# #610: the Linux runs made after the batch, with measure.mjs as the hosted macOS runs used it: a mouse wheel in the
# frame rounds, the churn (a tab's first seconds), and a plain Runtime.evaluate among the fixes' samples.
#   bash linux-followup.sh <root holding dl-<version>/tree from fetch-cft.sh> <runs directory>
set -u
ROOT=${1:?the directory fetch-cft.sh filled} RUNS=${2:?where the runs go}
HERE=$(cd "$(dirname "$0")" && pwd -P)
LOCK=${LOCK-/Users/new/.local/share/cua-171/locked.sh t187}
V157=$ROOT/dl-157.0.8103.78/tree V158=$ROOT/dl-158.0.8127.36/tree
mkdir -p "$RUNS"
# one <minutes> <tree> <label> [NAME=value ...] -- [measure.mjs options]
one() {
  minutes=$1 tree=$2 label=$3; shift 3
  vars=()
  while [ "$1" != -- ]; do vars+=("$1"); shift; done
  shift
  $LOCK timeout -s TERM -k 60 "${minutes}m" env "${vars[@]}" bash "$HERE/run.sh" "$tree" "$RUNS/$label" "$label" "$@"
  echo "followup: $label exited $?"
}
MORE='--setup product --rounds 10 --quiet 0 --frame-rounds 50 --churn 30 --fixes 1'
one 20 "$V157" 157-more -- $MORE
one 20 "$V158" 158-more -- $MORE
one 20 "$V157" 157-more-cpu2 LOAD=cpu2 -- $MORE
one 20 "$V158" 158-more-cpu2 LOAD=cpu2 -- $MORE
echo "followup: done"
