#!/usr/bin/env bash
# Rerun the web performance baseline. Does not modify the repository.
# Requires: local fake API on :8000, production Next on :3000, Playwright
# Chromium + WebKit, and a completed `pnpm build` in web/.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"
mkdir -p results

if ! curl -sf http://127.0.0.1:8000/healthz >/dev/null; then
  echo "API is not running on :8000" >&2
  exit 1
fi
if ! curl -sf http://127.0.0.1:3000/ >/dev/null; then
  echo "Production web server is not running on :3000" >&2
  exit 1
fi

node measure-bundles.mjs
node measure-live.mjs
node measure-runtime.mjs
node measure-glass.mjs
echo "Wrote results under $DIR/results"
