#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

VARIANT="${1:-}"
case "$VARIANT" in
  baseline)
    DB_NAME="tizen4-idb-probe-baseline-v1"
    PREFIX="probe_baseline"
    META_STORE="probeMeta_baseline"
    RECORDS_STORE="probeRecords_baseline"
    BATCH_INDEX="byBatch_baseline"
    KIND_INDEX="byKind_baseline"
    UPGRADE_STORE="probeUpgrade_baseline"
    UPGRADE_INDEX="byUpgradeKind_baseline"
    ;;
  unlimitedstorage)
    DB_NAME="tizen4-idb-probe-unlimitedstorage-v1"
    PREFIX="probe_unlimitedstorage"
    META_STORE="probeMeta_unlimitedstorage"
    RECORDS_STORE="probeRecords_unlimitedstorage"
    BATCH_INDEX="byBatch_unlimitedstorage"
    KIND_INDEX="byKind_unlimitedstorage"
    UPGRADE_STORE="probeUpgrade_unlimitedstorage"
    UPGRADE_INDEX="byUpgradeKind_unlimitedstorage"
    ;;
  *)
    echo "Usage: $0 {baseline|unlimitedstorage} [output-directory]" >&2
    exit 2
    ;;
esac

if ! command -v tizen >/dev/null 2>&1; then
  echo "ERROR: Tizen CLI not found. Install the official Tizen SDK CLI and Samsung TV Extension." >&2
  exit 1
fi

PROFILE="${TIZEN_CERT_PROFILE:-}"
if [ -z "$PROFILE" ]; then
  echo "ERROR: Set TIZEN_CERT_PROFILE to a local Samsung signing profile." >&2
  exit 1
fi

TMP_BASE="$(cd "${TMPDIR:-/tmp}" && pwd)"
BUILD_ROOT="$(mktemp -d "$TMP_BASE/tizen4-idb-probe.XXXXXX")"
cleanup() {
  case "$BUILD_ROOT" in
    "$TMP_BASE"/tizen4-idb-probe.*) rm -rf -- "$BUILD_ROOT" ;;
    *) echo "ERROR: Refusing to remove unexpected temporary path: $BUILD_ROOT" >&2 ;;
  esac
}
trap cleanup EXIT

# Only isolated probe sources enter the temporary build tree.
cp "$PROJECT_ROOT/$VARIANT/config.xml" "$BUILD_ROOT/config.xml"
cp "$PROJECT_ROOT/shared/probe.js" "$BUILD_ROOT/probe.js"
cp "$PROJECT_ROOT/shared/capacity.js" "$BUILD_ROOT/capacity.js"
cp "$PROJECT_ROOT/shared/capacity-ui.js" "$BUILD_ROOT/capacity-ui.js"
sed -e "s/__PROBE_VARIANT__/$VARIANT/g" "$PROJECT_ROOT/shared/capacity.html" > "$BUILD_ROOT/capacity.html"
sed \
  -e "s/__PROBE_VARIANT__/$VARIANT/g" \
  -e "s/__PROBE_DB_NAME__/$DB_NAME/g" \
  -e "s/__PROBE_PREFIX__/$PREFIX/g" \
  -e "s/__PROBE_META_STORE__/$META_STORE/g" \
  -e "s/__PROBE_RECORDS_STORE__/$RECORDS_STORE/g" \
  -e "s/__PROBE_BATCH_INDEX__/$BATCH_INDEX/g" \
  -e "s/__PROBE_KIND_INDEX__/$KIND_INDEX/g" \
  -e "s/__PROBE_UPGRADE_STORE__/$UPGRADE_STORE/g" \
  -e "s/__PROBE_UPGRADE_INDEX__/$UPGRADE_INDEX/g" \
  "$PROJECT_ROOT/shared/index.html" > "$BUILD_ROOT/index.html"

(
  cd "$BUILD_ROOT"
  echo "Building isolated Tizen 4.0 IndexedDB probe variant: $VARIANT"
  tizen build-web -- .
  tizen package -t wgt -s "$PROFILE" -- .buildResult
)

WGT_PATH="$(find "$BUILD_ROOT/.buildResult" -maxdepth 1 -type f -name '*.wgt' -print -quit)"
if [ -z "$WGT_PATH" ]; then
  echo "ERROR: Tizen CLI completed without producing a WGT." >&2
  exit 1
fi

OUTPUT_DIR="${2:-${TMPDIR:-/tmp}/tizen4-idb-probe-artifacts}"
mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
OUTPUT_WGT="$OUTPUT_DIR/tizen4-idb-probe-$VARIANT.wgt"
if [ -e "$OUTPUT_WGT" ]; then
  echo "ERROR: Refusing to overwrite existing probe artifact: $OUTPUT_WGT" >&2
  exit 1
fi
cp "$WGT_PATH" "$OUTPUT_WGT"
echo "WGT created: $OUTPUT_WGT"
echo "No installation was attempted."
