#!/bin/bash
# #610: the Linux runs this evidence holds, in the order they ran, each under the host lock on its own.
#   bash linux-batch.sh <root holding dl-<version>/tree from fetch-cft.sh> <runs directory>
# LOCK names the wrapper that serialises heavy work on a shared machine, with its holder (unset: none; the runs kept
# here ran under the VM's host lock); every run is cut by timeout.
set -u
ROOT=${1:?the directory fetch-cft.sh filled} RUNS=${2:?where the runs go}
HERE=$(cd "$(dirname "$0")" && pwd -P)
LOCK=${LOCK-}
V157=$ROOT/dl-157.0.8103.78/tree V158=$ROOT/dl-158.0.8127.36/tree V158N=$ROOT/dl-158.0.8127.88/tree
ANTI='--disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling'
mkdir -p "$RUNS"
# one <minutes> <tree> <label> [NAME=value ...] -- [measure.mjs options]
one() {
  minutes=$1 tree=$2 label=$3; shift 3
  vars=()
  while [ "$1" != -- ]; do vars+=("$1"); shift; done
  shift
  $LOCK timeout -s TERM -k 60 "${minutes}m" env "${vars[@]}" bash "$HERE/run.sh" "$tree" "$RUNS/$label" "$label" "$@"
  echo "batch: $label exited $?"
}
FULL='--rounds 60 --quiet 30 --hunt 1 --fixes 1'
# the product's setup, idle machine: the main table, with a five-minute dwell
one 30 "$V157" 157-product -- --setup product $FULL --dwell 300 --frame-rounds 50
one 30 "$V158" 158-product -- --setup product $FULL --dwell 300 --frame-rounds 50
# nothing sent after attach: what Chrome does to the same tabs without the service's focus emulation
one 25 "$V157" 157-bare -- --setup bare --rounds 60 --quiet 10 --dwell 60 --frame-rounds 5
one 25 "$V158" 158-bare -- --setup bare --rounds 60 --quiet 10 --dwell 60 --frame-rounds 5
# two CPU burners per core
one 20 "$V157" 157-product-cpu2 LOAD=cpu2 -- --setup product --rounds 60 --quiet 10 --frame-rounds 20
one 20 "$V158" 158-product-cpu2 LOAD=cpu2 -- --setup product --rounds 60 --quiet 10 --frame-rounds 20
# the control #606 ran: the anti-throttling launch flags
one 20 "$V158" 158-product-flags "CHROME_FLAGS=$ANTI" -- --setup product --rounds 60 --quiet 10 --hunt 1 --frame-rounds 20
# the newest 158
one 25 "$V158N" 158new-product -- --setup product $FULL --dwell 60 --frame-rounds 50
# Chrome allowed to lower a renderer's priority (RLIMIT_NICE raised), under load
one 20 "$V157" 157-product-nice-cpu2 NICE_LIMIT=1 LOAD=cpu2 -- --setup product --rounds 60 --quiet 10 --frame-rounds 20
one 20 "$V158" 158-product-nice-cpu2 NICE_LIMIT=1 LOAD=cpu2 -- --setup product --rounds 60 --quiet 10 --frame-rounds 20
echo "batch: done"
