#!/usr/bin/env bash
# Full messages flow: two fresh users, new workspace, pagination, SQL workspace row for B,
# channel invite + accept, then member can POST.
#
# Requires: curl, jq, Flask API up, DATABASE_URL in env for the psql step.
# Run from anywhere:  bash backend/scripts/flow_messages_e2e.sh
# Or:                  cd backend && bash scripts/flow_messages_e2e.sh

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%Y%m%d%H%M%S)}"

export FLOW_BASE="$BASE"
export FLOW_RUN_ID="$RUN_ID"

FLOW_OWNER_EMAIL="flow.owner.${RUN_ID}@example.invalid"
FLOW_MEMBER_EMAIL="flow.member.${RUN_ID}@example.invalid"
FLOW_OWNER_USER="flow_owner_${RUN_ID}"
FLOW_MEMBER_USER="flow_member_${RUN_ID}"
FLOW_PASS='Flow-E2E-sn3rk!'
FLOW_WS_NAME="Flow Messages WS ${RUN_ID}"

FLOW_OWNER_COOKIE="/tmp/snickr_flow_owner_${RUN_ID}.cookies"
FLOW_MEMBER_COOKIE="/tmp/snickr_flow_member_${RUN_ID}.cookies"

rm -f "$FLOW_OWNER_COOKIE" "$FLOW_MEMBER_COOKIE"

echo "=== Flow run id: ${RUN_ID} ==="
echo "export FLOW_BASE='${FLOW_BASE}'"
echo "export FLOW_RUN_ID='${FLOW_RUN_ID}'"
echo "Owner cookie jar: ${FLOW_OWNER_COOKIE}"
echo "Member cookie jar: ${FLOW_MEMBER_COOKIE}"
echo ""

echo "--- Register owner (${FLOW_OWNER_USER}) ---"
curl -sS -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_OWNER_EMAIL}\",\"username\":\"${FLOW_OWNER_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

export FLOW_UID_OWNER
FLOW_UID_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .uid)"
echo "export FLOW_UID_OWNER=${FLOW_UID_OWNER}"

echo "--- Create workspace ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST "${FLOW_BASE}/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"wsname\":\"${FLOW_WS_NAME}\"}" | jq .

export FLOW_WSID
FLOW_WSID="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces" | jq -r --arg name "$FLOW_WS_NAME" '.[] | select(.wsname == $name) | .wsid')"
echo "export FLOW_WSID=${FLOW_WSID}"

echo "--- Owner posts 3 messages to #general ---"
for i in 1 2 3; do
  TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
  curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST \
    "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages" \
    -H "Content-Type: application/json" \
    -H "X-CSRF-Token: ${TOKEN_OWNER}" \
    -d "{\"content\":\"[run ${RUN_ID}] owner message ${i}\"}" | jq .
done

echo "--- GET messages (limit=2, newest first) ---"
curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages?limit=2" | jq .

echo "--- GET older page (before_mid = min mid from previous page) ---"
FLOW_BEFORE_MID="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages?limit=2" | jq '[.[].mid] | min')"
curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages?limit=2&before_mid=${FLOW_BEFORE_MID}" | jq .

echo "--- Register member (${FLOW_MEMBER_USER}) ---"
curl -sS -c "$FLOW_MEMBER_COOKIE" -X POST "${FLOW_BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${FLOW_MEMBER_EMAIL}\",\"username\":\"${FLOW_MEMBER_USER}\",\"password\":\"${FLOW_PASS}\"}" | jq .

export FLOW_UID_MEMBER
FLOW_UID_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .uid)"
echo "export FLOW_UID_MEMBER=${FLOW_UID_MEMBER}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is not set; need it for WorkspaceAccess SQL step." >&2
  exit 1
fi

echo "--- SQL: add member as accepted workspace member ---"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 <<EOF
INSERT INTO WorkspaceAccess (
  inviter_uid, invitee_email, wsid, sent_time, status, update_time
) VALUES (
  ${FLOW_UID_OWNER},
  (SELECT lower(trim(email)) FROM "User" WHERE uid = ${FLOW_UID_MEMBER}),
  ${FLOW_WSID},
  CURRENT_TIMESTAMP,
  'accepted',
  CURRENT_TIMESTAMP
);
EOF

echo "--- Member GET messages (public channel; should 200) ---"
curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages?limit=5" | jq .

echo "--- Member POST without ChannelAccess (expect 403 FORBIDDEN) ---"
TOKEN_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_MEMBER_COOKIE" -c "$FLOW_MEMBER_COOKIE" -X POST \
  "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_MEMBER}" \
  -d '{"content":"should fail until channel invite accepted"}' | jq .

echo "--- Owner invites member to #general ---"
TOKEN_OWNER="$(curl -sS -b "$FLOW_OWNER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_OWNER_COOKIE" -c "$FLOW_OWNER_COOKIE" -X POST \
  "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/invitations" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_OWNER}" \
  -d "{\"invitee_uid\": ${FLOW_UID_MEMBER}}" | jq .

echo "--- Member inbox + accept channel invite ---"
INV_JSON="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/invitations")"
echo "$INV_JSON" | jq .

FLOW_INVITE_SENT="$(echo "$INV_JSON" | jq -r --argjson ws "$FLOW_WSID" '.channel[] | select(.wsid == $ws and .cname == "general") | .sent_time' | head -1)"
if [[ -z "$FLOW_INVITE_SENT" || "$FLOW_INVITE_SENT" == "null" ]]; then
  echo "ERROR: could not find pending #general invite sent_time in inbox." >&2
  exit 1
fi
TOKEN_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_MEMBER_COOKIE" -c "$FLOW_MEMBER_COOKIE" -X POST "${FLOW_BASE}/api/invitations/channel" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_MEMBER}" \
  -d "{\"wsid\":${FLOW_WSID},\"cname\":\"general\",\"sent_time\":\"${FLOW_INVITE_SENT}\",\"action\":\"accept\"}" | jq .

echo "--- Member POST after accept (expect 201) ---"
TOKEN_MEMBER="$(curl -sS -b "$FLOW_MEMBER_COOKIE" "${FLOW_BASE}/api/auth/me" | jq -r .csrf_token)"
curl -sS -b "$FLOW_MEMBER_COOKIE" -c "$FLOW_MEMBER_COOKIE" -X POST \
  "${FLOW_BASE}/api/workspaces/${FLOW_WSID}/channels/general/messages" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: ${TOKEN_MEMBER}" \
  -d "{\"content\":\"[run ${RUN_ID}] member posted after accept\"}" | jq .

echo ""
echo "=== Done. Useful exports for manual follow-up ==="
echo "export FLOW_BASE='${FLOW_BASE}'"
echo "export FLOW_RUN_ID='${FLOW_RUN_ID}'"
echo "export FLOW_WSID=${FLOW_WSID}"
echo "export FLOW_UID_OWNER=${FLOW_UID_OWNER}"
echo "export FLOW_UID_MEMBER=${FLOW_UID_MEMBER}"
echo "export FLOW_OWNER_COOKIE='${FLOW_OWNER_COOKIE}'"
echo "export FLOW_MEMBER_COOKIE='${FLOW_MEMBER_COOKIE}'"
