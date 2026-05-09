#!/usr/bin/env bash
# Promote admin E2E: owner workspace + invite member → accept → POST …/admins → GET …/members shows is_admin.
#
# Requires: curl, jq, Flask API up with PostgreSQL (procedures including sp_promote_admin).
# Run: bash backend/scripts/flow_promote_admin_e2e.sh
#
# Env: BASE (default http://127.0.0.1:5000), RUN_ID (default timestamp).

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%Y%m%d%H%M%S)}"

FLOW_BASE="$BASE"
FLOW_OWNER_EMAIL="flow.promote.owner.${RUN_ID}@example.invalid"
FLOW_MEMBER_EMAIL="flow.promote.member.${RUN_ID}@example.invalid"
FLOW_OWNER_USER="flow_promote_owner_${RUN_ID}"
FLOW_MEMBER_USER="flow_promote_member_${RUN_ID}"
FLOW_PASS='Flow-promote-sn3rk!'
FLOW_WS_NAME="Flow Promote Admin ${RUN_ID}"

FLOW_OWNER_COOKIE="/tmp/snickr_flow_promote_owner_${RUN_ID}.cookies"
FLOW_MEMBER_COOKIE="/tmp/snickr_flow_promote_member_${RUN_ID}.cookies"

rm -f "$FLOW_OWNER_COOKIE" "$FLOW_MEMBER_COOKIE"

echo "=== Promote admin E2E run id: ${RUN_ID} ==="
echo "BASE=${FLOW_BASE}"
echo ""

echo "--- Register owner ---"
curl -sS -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_OWNER_EMAIL}\",\"username\":\"${FLOW_OWNER_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

echo "--- Create workspace ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"wsname\":\"${FLOW_WS_NAME}\"}" | jq .

FLOW_WSID="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces" | jq -r --arg name "$FLOW_WS_NAME" '.[] | select(.wsname == $name) | .wsid')"
echo "FLOW_WSID=${FLOW_WSID}"

echo "--- Register member ---"
curl -sS -c "$FLOW_MEMBER_COOKIE" -X POST "${FLOW_BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_MEMBER_EMAIL}\",\"username\":\"${FLOW_MEMBER_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

FLOW_UID_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .uid)"
echo "FLOW_UID_MEMBER=${FLOW_UID_MEMBER}"

echo "--- Owner invites member ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/invitations" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"invitee_email\":\"${FLOW_MEMBER_EMAIL}\"}" | jq .

INV_JSON="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/invitations?include=pending")"
FLOW_WS_SENT="$(echo "$INV_JSON" | jq -r --argjson ws "$FLOW_WSID" '.workspace[] | select(.wsid == $ws) | .sent_time' | head -1)"
if [[ -z "${FLOW_WS_SENT}" || "${FLOW_WS_SENT}" == "null" ]]; then
  echo "ERROR: could not read workspace invite sent_time from inbox." >&2
  exit 1
fi

echo "--- Member accepts workspace invite ---"
TOKEN_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_MEMBER_COOKIE" -c "$FLOW_MEMBER_COOKIE" -X POST "${FLOW_BASE}/api/invitations/workspace" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_MEMBER}" \
  -d "{\"wsid\":${FLOW_WSID},\"sent_time\":\"${FLOW_WS_SENT}\",\"action\":\"accept\"}" | jq .

echo "--- Owner promotes member to admin ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/admins" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"target_uid\":${FLOW_UID_MEMBER}}" | jq .

echo "--- GET members (member must be admin) ---"
MEMBERS="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/members")"
echo "$MEMBERS" | jq .

IS_ADMIN="$(echo "$MEMBERS" | jq -r --argjson uid "$FLOW_UID_MEMBER" '.[] | select(.uid == $uid) | .is_admin')"
if [[ "${IS_ADMIN}" != "true" ]]; then
  echo "ERROR: expected member uid=${FLOW_UID_MEMBER} is_admin=true, got ${IS_ADMIN}" >&2
  exit 1
fi

echo "--- Idempotent second promote ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/admins" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"target_uid\":${FLOW_UID_MEMBER}}" | jq .

echo ""
echo "=== Promote admin E2E OK ==="
