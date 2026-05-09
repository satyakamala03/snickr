#!/usr/bin/env bash
# PATCH /api/me smoke: register → refresh CSRF from GET /api/auth/me → nickname PATCH → password PATCH.
#
# Why manual curl often fails: GET /api/auth/me only returns csrf_token when you are logged in (200).
# An empty or stale cookie jar yields 401 JSON {"error","code"} — no csrf_token — then PATCH → CSRF_FAILED.
#
# Requires: curl, jq, API up with DATABASE_URL.
# Usage:  bash backend/scripts/flow_patch_me_e2e.sh
# Or:     cd backend && bash scripts/flow_patch_me_e2e.sh

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%s)}"
COOKIE="/tmp/snickr_patch_me_${RUN_ID}.cookies"
USER="patch_me_${RUN_ID}"
EMAIL="${USER}@example.invalid"
PASS_OLD='OriginalPass-for-e2e!'
PASS_NEW='NewSecurePass-for-e2e!'

rm -f "$COOKIE"

echo "=== PATCH /api/me flow (base=${BASE}) ==="

echo "--- Register ${USER} ---"
curl -sS -c "$COOKIE" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"username\":\"${USER}\",\"password\":\"${PASS_OLD}\"}" | jq .

echo "--- GET /api/auth/me (expect csrf_token) ---"
ME_JSON="$(curl -sS -b "$COOKIE" "${BASE}/api/auth/me")"
echo "$ME_JSON" | jq .
CSRF="$(echo "$ME_JSON" | jq -r .csrf_token)"
if [[ "$CSRF" == "null" || -z "$CSRF" ]]; then
  echo "ERROR: no csrf_token — are you logged in? Response above." >&2
  exit 1
fi

echo "--- PATCH nickname ---"
curl -sS -b "$COOKIE" -c "$COOKIE" -X PATCH "${BASE}/api/me" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${CSRF}" \
  -d '{"nickname":"E2E Nick"}' | jq .

echo "--- Refresh CSRF (recommended before each mutating call) ---"
CSRF="$(curl -sS -b "$COOKIE" "${BASE}/api/auth/me" | jq -r .csrf_token)"

echo "--- PATCH password ---"
curl -sS -b "$COOKIE" -c "$COOKIE" -X PATCH "${BASE}/api/me" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${CSRF}" \
  -d "{\"password\":\"${PASS_NEW}\",\"current_password\":\"${PASS_OLD}\"}" | jq .

echo "=== Done (cookie jar was ${COOKIE}) ==="
