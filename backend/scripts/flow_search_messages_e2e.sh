#!/usr/bin/env bash
# Search messages: register → workspace → post distinctive text → GET /api/search/messages.
#
# Requires: curl, jq, Flask API up.
# Run: bash backend/scripts/flow_search_messages_e2e.sh

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%Y%m%d%H%M%S)}"

FLOW_EMAIL="flow.search.${RUN_ID}@example.invalid"
FLOW_USER="flow_search_${RUN_ID}"
FLOW_PASS='Flow-E2E-sn3rk!'
FLOW_WS_NAME="Flow Search WS ${RUN_ID}"
FLOW_TOKEN="SNICKR_SEARCH_TOKEN_${RUN_ID}"
COOKIE_JAR="/tmp/snickr_flow_search_${RUN_ID}.cookies"

rm -f "$COOKIE_JAR"

echo "=== Search flow run id: ${RUN_ID} ==="

curl -sS -c "$COOKIE_JAR" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_EMAIL}\",\"username\":\"${FLOW_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

TOKEN="$(curl -sS -b "$COOKIE_JAR" "${BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$COOKIE_JAR" -c "$COOKIE_JAR" -X POST "${BASE}/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN}" \
  -d "{\"wsname\":\"${FLOW_WS_NAME}\"}" | jq .

WSID="$(curl -sS -b "$COOKIE_JAR" "${BASE}/api/workspaces" | jq -r --arg name "$FLOW_WS_NAME" '.[] | select(.wsname == $name) | .wsid')"
echo "WSID=${WSID}"

TOKEN="$(curl -sS -b "$COOKIE_JAR" "${BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$COOKIE_JAR" -c "$COOKIE_JAR" -X POST \
  "${BASE}/api/workspaces/${WSID}/channels/general/messages" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN}" \
  -d "{\"content\":\"hello ${FLOW_TOKEN} world\"}" | jq .

echo "--- Search all my workspaces (no wsid) ---"
curl -sS -b "$COOKIE_JAR" "${BASE}/api/search/messages?q=${FLOW_TOKEN}" | jq .

echo "--- Search scoped to wsid ---"
curl -sS -b "$COOKIE_JAR" "${BASE}/api/search/messages?q=${FLOW_TOKEN}&wsid=${WSID}" | jq .

echo "=== Done ==="
