#!/bin/bash
# #610: one Chrome for Testing build into a new, empty directory, checked before it is unzipped.
#   bash fetch-cft.sh <version> <dest-dir> [platform]        platform: linux64 (default) or mac-arm64
# Chrome for Testing's endpoint publishes no hashes (scripts/native-matrix/fixtures/chrome-for-testing.mjs). What is
# published is the storage bucket's own object record: its size, MD5 and CRC32C. The archive is checked against the
# record's size and MD5, read from the bucket's JSON API in a request of its own, and its SHA-256 is recorded for a
# pin. <dest-dir> must not exist; it gets the archive, the record and verify.json, and for linux64 the unzipped tree.
# A mac-arm64 archive is only hashed here (for the hosted run's pin), never unzipped. Nothing is run from a tree.
set -eu
V=$1 DEST=$2 P=${3:-linux64}
[ ! -e "$DEST" ] || { echo "fetch-cft: $DEST exists; a download goes into a new directory" >&2; exit 2; }
case "$V" in *[!0-9.]*) echo "fetch-cft: version must be digits and dots" >&2; exit 2 ;; esac
case "$P" in linux64|mac-arm64) ;; *) echo "fetch-cft: platform must be linux64 or mac-arm64" >&2; exit 2 ;; esac
HERE=$(cd "$(dirname "$0")" && pwd -P)
mkdir -p "$DEST"
OBJ="$V/$P/chrome-$P.zip"
URL="https://storage.googleapis.com/chrome-for-testing-public/$OBJ"
REC="https://storage.googleapis.com/storage/v1/b/chrome-for-testing-public/o/$(printf %s "$OBJ" | sed 's|/|%2F|g')"
curl -fsS -A curl -o "$DEST/object.json" "$REC"
curl -fsS -A curl -o "$DEST/chrome-$P.zip" "$URL"
python3 -I "$HERE/verify-archive.py" "$DEST" "$V" "$URL" "chrome-$P.zip"
[ "$P" = linux64 ] || { echo "fetch-cft: $V $P hashed in $DEST, not unzipped"; exit 0; }
unzip -q "$DEST/chrome-$P.zip" -d "$DEST/tree"
echo "fetch-cft: $V placed in $DEST/tree"
