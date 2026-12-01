#!/usr/bin/env bash
set -eu

echo "StreamX / Tizen development environment"
echo "Node: $(node --version 2>/dev/null || echo missing)"
echo "Java: $(java -version 2>&1 | head -n 1 || echo missing)"

if command -v tizen >/dev/null 2>&1; then
  echo "Tizen CLI: $(command -v tizen)"
  tizen version || true
else
  echo
  echo "Tizen CLI is not installed yet."
  echo "Install the official Tizen SDK CLI and Samsung TV Extension first:"
  echo "https://docs.tizen.org/docs/sdk-tools/baseline-sdk/setup/install-sdk/"
  echo "https://developer.samsung.com/smarttv/develop/tools/tv-extension/download.html"
fi

if [ -n "${TIZEN_CERT_PROFILE:-}" ]; then
  echo "TIZEN_CERT_PROFILE is configured."
else
  echo "TIZEN_CERT_PROFILE is not set; a signed WGT cannot be produced yet."
fi
