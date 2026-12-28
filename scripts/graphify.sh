#!/usr/bin/env bash
# Builds the code map of Prism (graphify-out/, git-ignored). Free: it reads code only, without AI.
# Usage: npm run graph
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v graphify &>/dev/null; then
  echo "graphify is missing. Install it with: uv tool install graphifyy" >&2
  exit 1
fi

graphify update .

echo "Done. Open graphify-out/graph.html, or ask who uses a function: graphify explain enqueueJob"
