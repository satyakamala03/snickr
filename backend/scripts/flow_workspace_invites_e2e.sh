#!/usr/bin/env bash
# Workspace invites E2E: fresh owner + member, POST invite by email, inbox GET,
# POST respond accept (exact sent_time), verify member sees workspace list.
#
# Optional second invite demonstrates duplicate pending + picking newest sent_time.
#
# Requires: curl, jq, Flask API up with PostgreSQL (procedures loaded including sp_invite_to_workspace).
# Run: bash backend/scripts/flow_workspace_invites_e2e.sh
# Or:  cd backend && bash scripts/flow_workspace_invites_e2e.sh
#
# Env: BASE (default http://127.0.0.1:5000), RUN_ID (default timestamp).

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%Y%m%d%H%M%S)}"

FLOW_BASE="$BASE"
FLOW_OWNER_EMAIL="flow.ws.owner.${RUN_ID}@example.invalid"
FLOW_MEMBER_EMAIL="flow.ws.member.${RUN_ID}@example.invalid"
FLOW_OWNER_USER="flow_ws_owner_${RUN_ID}"
FLOW_MEMBER_USER="flow_ws_member_${RUN_ID}"
FLOW_PASS='Flow-WS-inv-sn3rk!'
FLOW_WS_NAME="Flow Workspace Invites ${RUN_ID}"

FLOW_OWNER_COOKIE="/tmp/snickr_flow_ws_owner_${RUN_ID}.cookies"
FLOW_MEMBER_COOKIE="/tmp/snickr_flow_ws_member_${RUN_ID}.cookies"

rm -f "$FLOW_OWNER_COOKIE" "$FLOW_MEMBER_COOKIE"

echo "=== Workspace invite E2E run id: ${RUN_ID} ==="
echo "BASE=${FLOW_BASE}"
echo ""

echo "--- Register owner (${FLOW_OWNER_USER}) ---"
curl -sS -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_OWNER_EMAIL}\",\"username\":\"${FLOW_OWNER_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

FLOW_UID_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .uid)"
echo "FLOW_UID_OWNER=${FLOW_UID_OWNER}"

echo "--- Create workspace (${FLOW_WS_NAME}) ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"wsname\":\"${FLOW_WS_NAME}\"}" | jq .

FLOW_WSID="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces" | jq -r --arg name "$FLOW_WS_NAME" '.[] | select(.wsname == $name) | .wsid')"
echo "FLOW_WSID=${FLOW_WSID}"

echo "--- Register member (${FLOW_MEMBER_USER}) ---"
curl -sS -c "$FLOW_MEMBER_COOKIE" -X POST "${FLOW_BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_MEMBER_EMAIL}\",\"username\":\"${FLOW_MEMBER_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

FLOW_UID_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .uid)"
echo "FLOW_UID_MEMBER=${FLOW_UID_MEMBER}"

echo "--- Owner invites member email (workspace) ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/invitations" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"invitee_email\":\"${FLOW_MEMBER_EMAIL}\"}" | jq .

echo "--- Owner re-sends invite (second pending row allowed) ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/invitations" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"invitee_email\":\"${FLOW_MEMBER_EMAIL}\"}" | jq .

echo "--- Member inbox ---"
INV_JSON="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/invitations?include=pending")"
echo "$INV_JSON" | jq .

PENDING_COUNT="$(echo "$INV_JSON" | jq --argjson ws "$FLOW_WSID" '[.workspace[] | select(.wsid == $ws)] | length')"
if [[ "${PENDING_COUNT}" != "2" ]]; then
  echo "ERROR: expected 2 pending workspace invites for wsid=${FLOW_WSID}, got ${PENDING_COUNT}" >&2
  exit 1
fi

# API orders workspace invites by sent_time DESC — accept newest (head -1).
FLOW_WS_SENT="$(echo "$INV_JSON" | jq -r --argjson ws "$FLOW_WSID" '.workspace[] | select(.wsid == $ws) | .sent_time' | head -1)"
if [[ -z "${FLOW_WS_SENT}" || "${FLOW_WS_SENT}" == "null" ]]; then
  echo "ERROR: could not read workspace invite sent_time from inbox." >&2
  exit 1
fi
echo "Accepting invite with sent_time=${FLOW_WS_SENT}"

echo "--- Member accept workspace invite ---"
TOKEN_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_MEMBER_COOKIE" -c "$FLOW_MEMBER_COOKIE" -X POST "${FLOW_BASE}/api/invitations/workspace" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_MEMBER}" \
  -d "{\"wsid\":${FLOW_WSID},\"sent_time\":\"${FLOW_WS_SENT}\",\"action\":\"accept\"}" | jq .

echo "--- Member workspace list (must include new ws) ---"
WS_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/workspaces")"
echo "$WS_MEMBER" | jq .

HAS_WS="$(echo "$WS_MEMBER" | jq --argjson ws "$FLOW_WSID" '[.[] | select(.wsid == $ws)] | length')"
if [[ "${HAS_WS}" != "1" ]]; then
  echo "ERROR: member workspace list should include wsid=${FLOW_WSID} exactly once" >&2
  exit 1
fi

echo "--- Member inbox after accept (one pending row should remain) ---"
INV_AFTER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/invitations?include=pending")"
echo "$INV_AFTER" | jq .

LEFT="$(echo "$INV_AFTER" | jq --argjson ws "$FLOW_WSID" '[.workspace[] | select(.wsid == $ws)] | length')"
if [[ "${LEFT}" != "1" ]]; then
  echo "ERROR: expected 1 remaining pending workspace invite for wsid=${FLOW_WSID}, got ${LEFT}" >&2
  exit 1
fi

echo ""
echo "=== Done ==="
echo "export FLOW_BASE='${FLOW_BASE}' FLOW_RUN_ID='${RUN_ID}' FLOW_WSID=${FLOW_WSID}"
echo "export FLOW_OWNER_COOKIE='${FLOW_OWNER_COOKIE}' FLOW_MEMBER_COOKIE='${FLOW_MEMBER_COOKIE}'"
