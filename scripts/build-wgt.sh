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

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js is required for allow-listed release preparation."
  exit 1
fi

# Never package the repository: tests, probes, docs and developer files stay out.
# No automatic deletion; this private staging directory is retained for review.
RELEASE_BASE="$(mktemp -d "${TMPDIR:-/tmp}/streamx-release.XXXXXX")"
RELEASE_PROJECT="$RELEASE_BASE/project"
node scripts/prepare-release.js --stage "$RELEASE_PROJECT" --include-local-config
echo "Building isolated StreamX release sources..."
tizen build-web -- "$RELEASE_PROJECT"
node scripts/prepare-release.js --verify "$RELEASE_PROJECT/.buildResult"

PROFILE="${TIZEN_CERT_PROFILE:-}"
if [ -z "$PROFILE" ]; then
  echo "Build completed, but signing was skipped."
  echo "Set TIZEN_CERT_PROFILE to the name of a Samsung signing profile and run again."
  echo "The unsigned build output remains in the isolated release project."
  exit 2
fi

echo "Packaging signed Samsung TV WGT using profile: $PROFILE"
tizen package -t wgt -s "$PROFILE" -- "$RELEASE_PROJECT/.buildResult"

echo
echo "WGT package output:"
find "$RELEASE_PROJECT/.buildResult" -maxdepth 1 -type f -name '*.wgt' -print
