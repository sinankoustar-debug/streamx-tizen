#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v tizen >/dev/null 2>&1; then
  echo "ERROR: Tizen CLI not found. Install the official Tizen SDK CLI and Samsung TV Extension."
  exit 1
fi

if [ ! -f config.xml ] || [ ! -f index.html ]; then
  echo "ERROR: Run this script from the StreamX project root."
  exit 1
fi

echo "Building StreamX web application..."
tizen build-web -- .

PROFILE="${TIZEN_CERT_PROFILE:-}"
if [ -z "$PROFILE" ]; then
  echo "Build completed, but signing was skipped."
  echo "Set TIZEN_CERT_PROFILE to the name of a Samsung signing profile and run again."
  echo "The unsigned build output is in .buildResult."
  exit 2
fi

echo "Packaging signed Samsung TV WGT using profile: $PROFILE"
tizen package -t wgt -s "$PROFILE" -- .buildResult

echo
echo "WGT package output:"
find .buildResult -maxdepth 1 -type f -name '*.wgt' -print
