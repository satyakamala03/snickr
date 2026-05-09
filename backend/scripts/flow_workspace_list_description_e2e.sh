#!/usr/bin/env bash
# E2E: register → POST workspace with description → POST workspace without → GET /api/workspaces (jq).
#
# Requires: curl, jq, API up with DATABASE_URL.
# Usage:  bash backend/scripts/flow_workspace_list_description_e2e.sh
# Or:     cd backend && bash scripts/flow_workspace_list_description_e2e.sh

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%s)}"
COOKIE="/tmp/snickr_ws_desc_${RUN_ID}.cookies"

USER="wsdesc_${RUN_ID}"
EMAIL="${USER}@example.invalid"
PASS='SnickrWsDesc-pass-2026!'
WS_WITH_DESC="Team With Desc ${RUN_ID}"
WS_NO_DESC="Team No Desc ${RUN_ID}"
DESC_TEXT="Optional dashboard blurb (${RUN_ID})"

rm -f "$COOKIE"

echo "=== Workspace list + description (base=${BASE}) ==="

echo "--- Register ${USER} ---"
curl -sS -c "$COOKIE" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"username\":\"${USER}\",\"password\":\"${PASS}\"}" | jq .

echo "--- GET /api/auth/me (csrf_token) ---"
CSRF="$(curl -sS -b "$COOKIE" "${BASE}/api/auth/me" | jq -r .csrf_token)"
if [[ "$CSRF" == "null" || -z "$CSRF" ]]; then
  echo "ERROR: no csrf_token" >&2
  exit 1
fi

echo "--- POST /api/workspaces (with description) ---"
curl -sS -b "$COOKIE" -c "$COOKIE" -X POST "${BASE}/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${CSRF}" \
  -d "{\"wsname\":\"${WS_WITH_DESC}\",\"description\":\"${DESC_TEXT}\"}" | jq .

CSRF="$(curl -sS -b "$COOKIE" "${BASE}/api/auth/me" | jq -r .csrf_token)"

echo "--- POST /api/workspaces (no description) ---"
curl -sS -b "$COOKIE" -c "$COOKIE" -X POST "${BASE}/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${CSRF}" \
  -d "{\"wsname\":\"${WS_NO_DESC}\"}" | jq .

echo "--- GET /api/workspaces (expect description string + null) ---"
curl -sS -b "$COOKIE" "${BASE}/api/workspaces" | jq .

echo "=== Done (cookies: ${COOKIE}) ==="
