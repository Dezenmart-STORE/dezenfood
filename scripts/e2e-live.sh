#!/usr/bin/env bash
# Runs the live e2e suite: this frontend's API layer -> the backend you already
# have running on :3000 -> the real Pandascrow sandbox.
#   BACKEND_DIR=/path/to/dezenmart-backend npm run test:e2e:live
set -euo pipefail
BACKEND_DIR="${BACKEND_DIR:-$(cd "$(dirname "$0")/../../dezenmart-backend" 2>/dev/null && pwd || true)}"
[ -d "${BACKEND_DIR:-}" ] || { echo "Set BACKEND_DIR to the dezenmart-backend checkout"; exit 1; }

OUT="$(mktemp /tmp/dezenfoods-e2e-live-XXXXXX.json)"
LOG="$(mktemp /tmp/dezenfoods-e2e-live-log-XXXXXX)"
rm -f "$OUT"

# Test users + control server; on SIGTERM it deletes everything it created.
(cd "$BACKEND_DIR" && E2E_OUT="$OUT" exec ./node_modules/.bin/ts-node --transpile-only scripts/e2e/live.ts) >"$LOG" 2>&1 &
LIVE=$!
cleanup() { kill -TERM "$LIVE" 2>/dev/null && wait "$LIVE" 2>/dev/null || true; rm -f "$OUT"; }
trap cleanup EXIT

for _ in $(seq 1 90); do
  grep -q E2E_READY "$LOG" 2>/dev/null && break
  kill -0 "$LIVE" 2>/dev/null || { echo "Live helper exited:"; cat "$LOG"; exit 1; }
  sleep 1
done
grep -q E2E_READY "$LOG" || { echo "Live helper did not become ready:"; cat "$LOG"; exit 1; }

E2E_SUITE=live E2E_FILE="$OUT" npm run test:e2e
