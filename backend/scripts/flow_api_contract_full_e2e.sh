#!/usr/bin/env bash
#
# End-to-end curl coverage for every documented REST surface in feature_doc.md §5.2
# and backend/openapi.yaml v1.0.1 (meta, auth, profile, workspaces, channels,
# messages, invitations inbox, search).
#
# Prerequisites:
#   - curl, jq
#   - Flask API running (default BASE=http://127.0.0.1:5000)
#   - Server configured with DATABASE_URL so GET /api/health returns "db": true
#   - PostgreSQL schema + procedures loaded (db/init_db.sql + db/procedures.sql)
#
# Environment:
#   BASE   API origin (default http://127.0.0.1:5000)
#   RUN_ID Unique suffix for emails/usernames (default: timestamp)
#
# Usage (from repo root or backend/):
#   bash backend/scripts/flow_api_contract_full_e2e.sh
#   cd backend && bash scripts/flow_api_contract_full_e2e.sh
#
# Exits non-zero on the first assertion failure.

set -euo pipefail

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="${RUN_ID:-$(date +%Y%m%d%H%M%S)}"

PASS_A='Contract-A-pw!'
PASS_B='Contract-B-pw!'
PASS_C='Contract-C-pw!'
PASS_D='Contract-D-pw!'
PASS_E='Contract-E-pw!'

COOKIE_A="/tmp/snickr_contract_a_${RUN_ID}.cookies"
COOKIE_B="/tmp/snickr_contract_b_${RUN_ID}.cookies"
COOKIE_C="/tmp/snickr_contract_c_${RUN_ID}.cookies"
COOKIE_D="/tmp/snickr_contract_d_${RUN_ID}.cookies"
COOKIE_E="/tmp/snickr_contract_e_${RUN_ID}.cookies"

TMP_JSON="$(mktemp "${TMPDIR:-/tmp}/snickr_contract_${RUN_ID}.XXXXXX.json")"

cleanup() {
  rm -f "$TMP_JSON"
}
trap cleanup EXIT

for cmd in curl jq; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "ERROR: missing required command: $cmd" >&2
    exit 1
  }
done

rm -f "$COOKIE_A" "$COOKIE_B" "$COOKIE_C" "$COOKIE_D" "$COOKIE_E"

echo "=== Snickr API contract E2E (BASE=${BASE}, RUN_ID=${RUN_ID}) ==="
echo ""

# --- helpers -----------------------------------------------------------------

die() {
  echo "ERROR: $*" >&2
  exit 1
}

expect_http() {
  local got="$1"
  local want="$2"
  local ctx="$3"
  [[ "$got" == "$want" ]] || die "$ctx: expected HTTP $want, got $got (body: $(cat "$TMP_JSON"))"
}

expect_json_code() {
  local want="$1"
  local ctx="$2"
  local got
  got="$(jq -r ".code // empty" "$TMP_JSON")"
  [[ "$got" == "$want" ]] || die "$ctx: expected JSON code \"$want\", got \"$got\": $(cat "$TMP_JSON")"
}

csrf_from_jar() {
  local jar="$1"
  curl -sS -b "$jar" "${BASE}/api/auth/me" | jq -r .csrf_token
}

# GET (no body). Writes response to TMP_JSON, prints HTTP status on stdout.
http_get() {
  local url="$1"
  curl -sS -o "$TMP_JSON" -w "%{http_code}" "$url"
}

# GET with cookie jar.
http_get_jar() {
  local jar="$1"
  local url="$2"
  curl -sS -b "$jar" -o "$TMP_JSON" -w "%{http_code}" "$url"
}

# POST JSON without cookie (register/login style).
http_post_json() {
  local url="$1"
  local json="$2"
  curl -sS -o "$TMP_JSON" -w "%{http_code}" -X POST "$url" \
    -H "Content-Type: application/json" \
    -d "$json"
}

# POST JSON with cookie + optional CSRF header value (empty string => omit header).
http_post_json_jar() {
  local jar="$1"
  local url="$2"
  local json="$3"
  local csrf="${4-}"
  local hdrs=(-H "Content-Type: application/json")
  if [[ -n "${csrf}" ]]; then
    hdrs+=(-H "X-CSRF-Token: ${csrf}")
  fi
  curl -sS -b "$jar" -c "$jar" -o "$TMP_JSON" -w "%{http_code}" -X POST "$url" "${hdrs[@]}" -d "$json"
}

# PATCH JSON with cookie + CSRF.
http_patch_json_jar() {
  local jar="$1"
  local url="$2"
  local json="$3"
  local csrf="$4"
  curl -sS -b "$jar" -c "$jar" -o "$TMP_JSON" -w "%{http_code}" -X PATCH "$url" \
    -H "Content-Type: application/json" \
    -H "X-CSRF-Token: ${csrf}" \
    -d "$json"
}

# --- Meta --------------------------------------------------------------------

echo "--- GET /api/health ---"
code="$(http_get "${BASE}/api/health")"
expect_http "$code" 200 "GET /api/health"
jq -e '.ok == true and .db == true' "$TMP_JSON" >/dev/null || die "GET /api/health: expected ok=true and db=true (server needs DATABASE_URL)"

echo "--- GET /api/openapi.yaml ---"
code="$(curl -sS -o "$TMP_JSON" -w "%{http_code}" "${BASE}/api/openapi.yaml")"
expect_http "$code" 200 "GET /api/openapi.yaml"
grep -q "openapi:" "$TMP_JSON" || die "GET /api/openapi.yaml: expected YAML containing openapi:"

echo "--- GET /api/docs ---"
code="$(curl -sS -o "$TMP_JSON" -w "%{http_code}" "${BASE}/api/docs")"
expect_http "$code" 200 "GET /api/docs"
grep -qi "swagger-ui" "$TMP_JSON" || die "GET /api/docs: expected HTML referencing swagger-ui"

# --- Auth negatives -----------------------------------------------------------

echo "--- GET /api/auth/me (no session → 401) ---"
code="$(http_get "${BASE}/api/auth/me")"
expect_http "$code" 401 "anonymous GET /api/auth/me"
expect_json_code "UNAUTHORIZED" "anonymous GET /api/auth/me"

echo "--- POST /api/auth/login (bad password → 401) ---"
code="$(http_post_json "${BASE}/api/auth/login" "{\"username_or_email\":\"no_such_user_${RUN_ID}\",\"password\":\"x\"}")"
expect_http "$code" 401 "bad login"
expect_json_code "INVALID_CREDENTIALS" "bad login"

echo "--- POST /api/auth/logout (no session → 403 CSRF_FAILED) ---"
code="$(http_post_json "${BASE}/api/auth/logout" "{}")"
expect_http "$code" 403 "anonymous logout CSRF gate"
expect_json_code "CSRF_FAILED" "anonymous logout"

# --- Register owner (A) -------------------------------------------------------

EMAIL_A="contract.a.${RUN_ID}@example.invalid"
USER_A="contract_a_${RUN_ID}"
WS_NAME="Contract WS ${RUN_ID}"
SEARCH_TOKEN="snickr_contract_token_${RUN_ID}"
PUB_CHAN="pub-${RUN_ID}"
PRIV_CHAN="priv-${RUN_ID}"
PRIV_REJ_CHAN="privrej-${RUN_ID}"

echo "--- POST /api/auth/register (A) ---"
code="$(curl -sS -c "$COOKIE_A" -o "$TMP_JSON" -w "%{http_code}" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL_A}\",\"username\":\"${USER_A}\",\"nickname\":\"NickA\",\"password\":\"${PASS_A}\"}")"
expect_http "$code" 201 "register A"
UID_A="$(jq -r .uid "$TMP_JSON")"
[[ "$UID_A" =~ ^[0-9]+$ ]] || die "register A: missing uid"

echo "--- POST /api/auth/register (duplicate email → 409) ---"
code="$(http_post_json "${BASE}/api/auth/register" "{\"email\":\"${EMAIL_A}\",\"username\":\"other_${RUN_ID}\",\"password\":\"${PASS_A}\"}")"
expect_http "$code" 409 "duplicate register"
expect_json_code "DUPLICATE_USER" "duplicate register"

echo "--- GET /api/auth/me (A) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/auth/me")"
expect_http "$code" 200 "GET /api/auth/me A"
jq -e --arg u "$USER_A" '.username == $u' "$TMP_JSON" >/dev/null || die "GET me A username mismatch"

# --- PATCH /api/me (validation + CSRF) --------------------------------------

echo "--- PATCH /api/me (empty body keys → 400) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_patch_json_jar "$COOKIE_A" "${BASE}/api/me" "{}" "$CSRF_A")"
expect_http "$code" 400 "PATCH me empty"
expect_json_code "VALIDATION_ERROR" "PATCH me empty"

echo "--- PATCH /api/me (password without current_password → 400) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_patch_json_jar "$COOKIE_A" "${BASE}/api/me" "{\"password\":\"x\"}" "$CSRF_A")"
expect_http "$code" 400 "PATCH me missing current_password"
expect_json_code "VALIDATION_ERROR" "PATCH me missing current_password"

echo "--- PATCH /api/me (wrong current_password → 401) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_patch_json_jar "$COOKIE_A" "${BASE}/api/me" "{\"password\":\"NewPw!\",\"current_password\":\"not-the-password\"}" "$CSRF_A")"
expect_http "$code" 401 "PATCH me bad current password"
expect_json_code "INVALID_CREDENTIALS" "PATCH me bad current password"

echo "--- PATCH /api/me (wrong CSRF → 403) ---"
code="$(http_patch_json_jar "$COOKIE_A" "${BASE}/api/me" "{\"nickname\":\"x\"}" "not-the-csrf-token")"
expect_http "$code" 403 "PATCH me bad csrf"
expect_json_code "CSRF_FAILED" "PATCH me bad csrf"

echo "--- PATCH /api/me (nickname OK) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_patch_json_jar "$COOKIE_A" "${BASE}/api/me" "{\"nickname\":\"Contract Nick ${RUN_ID}\"}" "$CSRF_A")"
expect_http "$code" 200 "PATCH me nickname"
jq -e '.ok == true' "$TMP_JSON" >/dev/null || die "PATCH me nickname: expected ok true"

# --- Workspaces (A) -----------------------------------------------------------

echo "--- POST /api/workspaces (create with description) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces" "{\"wsname\":\"${WS_NAME}\",\"description\":\"Contract desc ${RUN_ID}\"}" "$CSRF_A")"
expect_http "$code" 201 "create workspace"
WSID="$(jq -r .wsid "$TMP_JSON")"
[[ "$WSID" =~ ^[0-9]+$ ]] || die "create workspace: missing wsid"

echo "--- GET /api/workspaces (list includes description key) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces")"
expect_http "$code" 200 "list workspaces"
jq -e --argjson ws "$WSID" --arg n "$WS_NAME" \
  '[.[] | select(.wsid == $ws and .wsname == $n and (.description | type == "string" or .description == null))] | length == 1' "$TMP_JSON" >/dev/null \
  || die "workspace list row missing expected wsname/description key shape"

echo "--- GET /api/workspaces/:wsid ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}")"
expect_http "$code" 200 "workspace detail"
jq -e --argjson ws "$WSID" '.wsid == $ws and .role == "admin"' "$TMP_JSON" >/dev/null || die "workspace detail mismatch"

echo "--- GET /api/workspaces/:wsid/members ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/members")"
expect_http "$code" 200 "workspace members"
jq -e --argjson u "$UID_A" '[.[] | select(.uid == $u)] | length == 1' "$TMP_JSON" >/dev/null || die "members list missing owner"

# --- Outsider D -------------------------------------------------------------

EMAIL_D="contract.d.${RUN_ID}@example.invalid"
USER_D="contract_d_${RUN_ID}"

echo "--- POST /api/auth/register (D outsider) ---"
code="$(curl -sS -c "$COOKIE_D" -o "$TMP_JSON" -w "%{http_code}" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL_D}\",\"username\":\"${USER_D}\",\"password\":\"${PASS_D}\"}")"
expect_http "$code" 201 "register D"

echo "--- GET /api/workspaces/:wsid as outsider → 404 ---"
code="$(http_get_jar "$COOKIE_D" "${BASE}/api/workspaces/${WSID}")"
expect_http "$code" 404 "outsider workspace detail"
expect_json_code "NOT_FOUND" "outsider workspace detail"

echo "--- GET /api/workspaces/:wsid/channels as outsider → 404 ---"
code="$(http_get_jar "$COOKIE_D" "${BASE}/api/workspaces/${WSID}/channels")"
expect_http "$code" 404 "outsider channels"

# --- Members B + C -----------------------------------------------------------

EMAIL_B="contract.b.${RUN_ID}@example.invalid"
USER_B="contract_b_${RUN_ID}"
EMAIL_C="contract.c.${RUN_ID}@example.invalid"
USER_C="contract_c_${RUN_ID}"

echo "--- POST /api/auth/register (B) ---"
code="$(curl -sS -c "$COOKIE_B" -o "$TMP_JSON" -w "%{http_code}" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL_B}\",\"username\":\"${USER_B}\",\"password\":\"${PASS_B}\"}")"
expect_http "$code" 201 "register B"
UID_B="$(jq -r .uid "$TMP_JSON")"

echo "--- POST /api/auth/register (C) ---"
code="$(curl -sS -c "$COOKIE_C" -o "$TMP_JSON" -w "%{http_code}" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL_C}\",\"username\":\"${USER_C}\",\"password\":\"${PASS_C}\"}")"
expect_http "$code" 201 "register C"
UID_C="$(jq -r .uid "$TMP_JSON")"

# --- Workspace invites + inbox ------------------------------------------------

echo "--- POST /api/workspaces/:wsid/invitations (A invites B,C) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/invitations" "{\"invitee_email\":\"${EMAIL_B}\"}" "$CSRF_A")"
expect_http "$code" 200 "invite B workspace"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/invitations" "{\"invitee_email\":\"${EMAIL_C}\"}" "$CSRF_A")"
expect_http "$code" 200 "invite C workspace"

echo "--- GET /api/invitations?include=pending (B) ---"
code="$(http_get_jar "$COOKIE_B" "${BASE}/api/invitations?include=pending")"
expect_http "$code" 200 "B invitations"
WS_SENT_B="$(jq -r --argjson ws "$WSID" '.workspace[] | select(.wsid == $ws) | .sent_time' "$TMP_JSON" | head -1)"
[[ -n "$WS_SENT_B" && "$WS_SENT_B" != "null" ]] || die "B: missing workspace invite sent_time"

echo "--- POST /api/invitations/workspace (B accept) ---"
CSRF_B="$(csrf_from_jar "$COOKIE_B")"
code="$(http_post_json_jar "$COOKIE_B" "${BASE}/api/invitations/workspace" \
  "$(jq -n --argjson ws "$WSID" --arg st "$WS_SENT_B" '{wsid:$ws, sent_time:$st, action:"accept"}')" "$CSRF_B")"
expect_http "$code" 200 "B accept workspace"
jq -e '.ok == true' "$TMP_JSON" >/dev/null || die "B accept workspace"

echo "--- GET /api/invitations (C, default pending) ---"
code="$(http_get_jar "$COOKIE_C" "${BASE}/api/invitations")"
expect_http "$code" 200 "C invitations default"
WS_SENT_C="$(jq -r --argjson ws "$WSID" '.workspace[] | select(.wsid == $ws) | .sent_time' "$TMP_JSON" | head -1)"
[[ -n "$WS_SENT_C" && "$WS_SENT_C" != "null" ]] || die "C: missing workspace invite sent_time"

echo "--- POST /api/invitations/workspace (C accept) ---"
CSRF_C="$(csrf_from_jar "$COOKIE_C")"
code="$(http_post_json_jar "$COOKIE_C" "${BASE}/api/invitations/workspace" \
  "$(jq -n --argjson ws "$WSID" --arg st "$WS_SENT_C" '{wsid:$ws, sent_time:$st, action:"accept"}')" "$CSRF_C")"
expect_http "$code" 200 "C accept workspace"

echo "--- GET /api/invitations?include=bad (→ 400) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/invitations?include=not-pending")"
expect_http "$code" 400 "invitations bad include"
expect_json_code "VALIDATION_ERROR" "invitations bad include"

# Second workspace for reject flow
echo "--- POST /api/workspaces (WS2 for reject test) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces" "{\"wsname\":\"Contract WS2 ${RUN_ID}\"}" "$CSRF_A")"
expect_http "$code" 201 "create workspace 2"
WSID2="$(jq -r .wsid "$TMP_JSON")"

echo "--- POST /api/workspaces/:wsid/invitations (WS2 → B) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID2}/invitations" "{\"invitee_email\":\"${EMAIL_B}\"}" "$CSRF_A")"
expect_http "$code" 200 "invite B to WS2"

INV_B_JSON="$(curl -sS -b "$COOKIE_B" "${BASE}/api/invitations")"
WS2_SENT_B="$(echo "$INV_B_JSON" | jq -r --argjson ws "$WSID2" '.workspace[] | select(.wsid == $ws) | .sent_time' | head -1)"
[[ -n "$WS2_SENT_B" && "$WS2_SENT_B" != "null" ]] || die "B: missing WS2 invite sent_time"

echo "--- POST /api/invitations/workspace (B reject WS2) ---"
CSRF_B="$(csrf_from_jar "$COOKIE_B")"
code="$(http_post_json_jar "$COOKIE_B" "${BASE}/api/invitations/workspace" \
  "$(jq -n --argjson ws "$WSID2" --arg st "$WS2_SENT_B" '{wsid:$ws, sent_time:$st, action:"reject"}')" "$CSRF_B")"
expect_http "$code" 200 "B reject WS2"

# --- Member cannot workspace-invite; promote; then can -----------------------

EMAIL_E="contract.e.${RUN_ID}@example.invalid"
USER_E="contract_e_${RUN_ID}"

echo "--- POST /api/auth/register (E) ---"
code="$(curl -sS -c "$COOKIE_E" -o "$TMP_JSON" -w "%{http_code}" -X POST "${BASE}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL_E}\",\"username\":\"${USER_E}\",\"password\":\"${PASS_E}\"}")"
expect_http "$code" 201 "register E"

echo "--- POST /api/workspaces/:wsid/invitations as member B before promote (expect 400) ---"
CSRF_B="$(csrf_from_jar "$COOKIE_B")"
code="$(http_post_json_jar "$COOKIE_B" "${BASE}/api/workspaces/${WSID}/invitations" "{\"invitee_email\":\"${EMAIL_E}\"}" "$CSRF_B")"
expect_http "$code" 400 "member workspace invite forbidden"
expect_json_code "WORKSPACE_INVITE_FAILED" "member workspace invite"

echo "--- POST /api/workspaces/:wsid/admins (A promotes B) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/admins" "{\"target_uid\":${UID_B}}" "$CSRF_A")"
expect_http "$code" 200 "promote B"

echo "--- POST /api/workspaces/:wsid/invitations (B invites E after promote) ---"
CSRF_B="$(csrf_from_jar "$COOKIE_B")"
code="$(http_post_json_jar "$COOKIE_B" "${BASE}/api/workspaces/${WSID}/invitations" "{\"invitee_email\":\"${EMAIL_E}\"}" "$CSRF_B")"
expect_http "$code" 200 "admin B invites E"

INV_E_JSON="$(curl -sS -b "$COOKIE_E" "${BASE}/api/invitations")"
WS_SENT_E="$(echo "$INV_E_JSON" | jq -r --argjson ws "$WSID" '.workspace[] | select(.wsid == $ws) | .sent_time' | head -1)"
[[ -n "$WS_SENT_E" && "$WS_SENT_E" != "null" ]] || die "E: missing workspace invite sent_time"

echo "--- POST /api/invitations/workspace (E accept) ---"
CSRF_E="$(csrf_from_jar "$COOKIE_E")"
code="$(http_post_json_jar "$COOKIE_E" "${BASE}/api/invitations/workspace" \
  "$(jq -n --argjson ws "$WSID" --arg st "$WS_SENT_E" '{wsid:$ws, sent_time:$st, action:"accept"}')" "$CSRF_E")"
expect_http "$code" 200 "E accept workspace"

# --- Channels ---------------------------------------------------------------

echo "--- GET /api/workspaces/:wsid/channels (A) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels")"
expect_http "$code" 200 "list channels"
jq -e --arg n "general" '[.[] | select(.cname == $n and .type == "public")] | length == 1' "$TMP_JSON" >/dev/null || die "missing default #general"

echo "--- POST /api/workspaces/:wsid/channels duplicate general (→ 400) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels" \
  "{\"cname\":\"general\",\"type\":\"public\"}" "$CSRF_A")"
expect_http "$code" 400 "duplicate general"
expect_json_code "CHANNEL_CREATE_FAILED" "duplicate general"

echo "--- POST /api/workspaces/:wsid/channels (public) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels" \
  "{\"cname\":\"${PUB_CHAN}\",\"type\":\"public\"}" "$CSRF_A")"
expect_http "$code" 201 "create public channel"
jq -e --arg c "$PUB_CHAN" '.cname == $c and .type == "public"' "$TMP_JSON" >/dev/null || die "public channel response mismatch"

echo "--- POST /api/workspaces/:wsid/channels (private with B) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels" \
  "$(jq -n --arg c "$PRIV_CHAN" --argjson b "$UID_B" '{cname:$c, type:"private", members:[$b]}')" "$CSRF_A")"
expect_http "$code" 201 "create private channel"

echo "--- POST /api/workspaces/:wsid/channels (private for reject flow; invite C) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels" \
  "$(jq -n --arg c "$PRIV_REJ_CHAN" --argjson cuid "$UID_C" '{cname:$c, type:"private", members:[$cuid]}')" "$CSRF_A")"
expect_http "$code" 201 "create private reject channel"

echo "--- POST /api/workspaces/:wsid/channels (direct A↔C) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels" \
  "{\"type\":\"direct\",\"other_uid\":${UID_C}}" "$CSRF_A")"
expect_http "$code" 201 "create DM"
DM_CNAME="$(jq -r .cname "$TMP_JSON")"
[[ -n "$DM_CNAME" && "$DM_CNAME" != "null" ]] || die "DM cname missing"

echo "--- POST /api/workspaces/.../channels/:cname/invitations on direct (expect 400) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/${DM_CNAME}/invitations" "{\"invitee_uid\":${UID_B}}" "$CSRF_A")"
expect_http "$code" 400 "DM channel invite blocked"
expect_json_code "CHANNEL_INVITE_FAILED" "DM channel invite"

echo "--- GET /api/workspaces/.../channels/:cname/members (public / private / DM) ---"
for cname in "general" "$PUB_CHAN" "$PRIV_CHAN" "$DM_CNAME"; do
  code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/${cname}/members")"
  expect_http "$code" 200 "channel members ${cname}"
done

# --- Channel invitations (public + private respond) -------------------------

echo "--- POST /api/workspaces/.../channels/${PUB_CHAN}/invitations (A invites C) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/${PUB_CHAN}/invitations" "{\"invitee_uid\":${UID_C}}" "$CSRF_A")"
expect_http "$code" 200 "invite C to public channel"

INV_C_JSON="$(curl -sS -b "$COOKIE_C" "${BASE}/api/invitations")"
CH_SENT_C="$(echo "$INV_C_JSON" | jq -r --argjson ws "$WSID" --arg c "$PUB_CHAN" '.channel[] | select(.wsid == $ws and .cname == $c) | .sent_time' | head -1)"
[[ -n "$CH_SENT_C" && "$CH_SENT_C" != "null" ]] || die "C: missing public channel invite"

echo "--- POST /api/invitations/channel (C accept public channel) ---"
CSRF_C="$(csrf_from_jar "$COOKIE_C")"
code="$(http_post_json_jar "$COOKIE_C" "${BASE}/api/invitations/channel" \
  "$(jq -n --argjson ws "$WSID" --arg c "$PUB_CHAN" --arg st "$CH_SENT_C" '{wsid:$ws, cname:$c, sent_time:$st, action:"accept"}')" "$CSRF_C")"
expect_http "$code" 200 "C accept channel invite"

INV_B_PRIV="$(curl -sS -b "$COOKIE_B" "${BASE}/api/invitations")"
CH_SENT_B_PRIV="$(echo "$INV_B_PRIV" | jq -r --argjson ws "$WSID" --arg c "$PRIV_CHAN" '.channel[] | select(.wsid == $ws and .cname == $c) | .sent_time' | head -1)"
[[ -n "$CH_SENT_B_PRIV" && "$CH_SENT_B_PRIV" != "null" ]] || die "B: missing private channel invite"

echo "--- POST /api/invitations/channel (B accept private) ---"
CSRF_B="$(csrf_from_jar "$COOKIE_B")"
code="$(http_post_json_jar "$COOKIE_B" "${BASE}/api/invitations/channel" \
  "$(jq -n --argjson ws "$WSID" --arg c "$PRIV_CHAN" --arg st "$CH_SENT_B_PRIV" '{wsid:$ws, cname:$c, sent_time:$st, action:"accept"}')" "$CSRF_B")"
expect_http "$code" 200 "B accept private channel"

INV_C_REJ="$(curl -sS -b "$COOKIE_C" "${BASE}/api/invitations")"
CH_SENT_C_REJ="$(echo "$INV_C_REJ" | jq -r --argjson ws "$WSID" --arg c "$PRIV_REJ_CHAN" '.channel[] | select(.wsid == $ws and .cname == $c) | .sent_time' | head -1)"
[[ -n "$CH_SENT_C_REJ" && "$CH_SENT_C_REJ" != "null" ]] || die "C: missing private reject invite"

echo "--- POST /api/invitations/channel (C reject private) ---"
CSRF_C="$(csrf_from_jar "$COOKIE_C")"
code="$(http_post_json_jar "$COOKIE_C" "${BASE}/api/invitations/channel" \
  "$(jq -n --argjson ws "$WSID" --arg c "$PRIV_REJ_CHAN" --arg st "$CH_SENT_C_REJ" '{wsid:$ws, cname:$c, sent_time:$st, action:"reject"}')" "$CSRF_C")"
expect_http "$code" 200 "C reject private channel"

# --- Messages + validation ----------------------------------------------------

echo "--- GET /api/workspaces/.../channels/general/messages (bad limit → 400) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/general/messages?limit=200")"
expect_http "$code" 400 "messages bad limit"
expect_json_code "VALIDATION_ERROR" "messages bad limit"

echo "--- GET /api/workspaces/.../channels/general/messages (bad before_mid → 400) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/general/messages?before_mid=0")"
expect_http "$code" 400 "messages bad before_mid"

echo "--- POST /api/workspaces/.../channels/general/messages (empty content → 400) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/general/messages" "{\"content\":\"   \"}" "$CSRF_A")"
expect_http "$code" 400 "empty message"
expect_json_code "VALIDATION_ERROR" "empty message"

echo "--- POST /api/workspaces/.../channels/general/messages (searchable + pagination) ---"
for i in 1 2 3; do
  CSRF_A="$(csrf_from_jar "$COOKIE_A")"
  code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/general/messages" \
    "{\"content\":\"${SEARCH_TOKEN} msg ${i} (${RUN_ID})\"}" "$CSRF_A")"
  expect_http "$code" 201 "post message $i"
done

echo "--- GET messages page (limit=2) + before_mid cursor ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/general/messages?limit=2")"
expect_http "$code" 200 "messages page1"
MIN_MID="$(jq '[.[].mid] | min' "$TMP_JSON")"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/workspaces/${WSID}/channels/general/messages?limit=2&before_mid=${MIN_MID}")"
expect_http "$code" 200 "messages page2"

echo "--- POST messages on DM (C posts) ---"
CSRF_C="$(csrf_from_jar "$COOKIE_C")"
code="$(http_post_json_jar "$COOKIE_C" "${BASE}/api/workspaces/${WSID}/channels/${DM_CNAME}/messages" \
  "{\"content\":\"DM hello ${RUN_ID}\"}" "$CSRF_C")"
expect_http "$code" 201 "DM post"

# --- Search ------------------------------------------------------------------

echo "--- GET /api/search/messages (missing q → 400) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/search/messages")"
expect_http "$code" 400 "search missing q"
expect_json_code "VALIDATION_ERROR" "search missing q"

echo "--- GET /api/search/messages (blank q → 400) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/search/messages?q=")"
expect_http "$code" 400 "search blank q"

echo "--- GET /api/search/messages (unknown wsid → 404) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/search/messages?q=x&wsid=999999999")"
expect_http "$code" 404 "search foreign wsid"
expect_json_code "NOT_FOUND" "search foreign wsid"

echo "--- GET /api/search/messages (scoped + global) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/search/messages?q=${SEARCH_TOKEN}&wsid=${WSID}&limit=10")"
expect_http "$code" 200 "search scoped"
jq -e --arg t "$SEARCH_TOKEN" '[.[] | (.content | contains($t))] | all' "$TMP_JSON" >/dev/null || die "search scoped content mismatch"

code="$(http_get_jar "$COOKIE_A" "${BASE}/api/search/messages?q=${SEARCH_TOKEN}&limit=10")"
expect_http "$code" 200 "search global"
jq -e "length >= 3" "$TMP_JSON" >/dev/null || die "search global expected multiple hits"

# --- Logout / login -----------------------------------------------------------

echo "--- POST /api/auth/logout (A, valid CSRF → 200) ---"
CSRF_A="$(csrf_from_jar "$COOKIE_A")"
code="$(http_post_json_jar "$COOKIE_A" "${BASE}/api/auth/logout" "{}" "$CSRF_A")"
expect_http "$code" 200 "logout A"
jq -e '.ok == true' "$TMP_JSON" >/dev/null || die "logout response"

echo "--- GET /api/auth/me after logout (→ 401) ---"
code="$(http_get_jar "$COOKIE_A" "${BASE}/api/auth/me")"
expect_http "$code" 401 "me after logout"

echo "--- POST /api/auth/login (A again) ---"
code="$(curl -sS -b "$COOKIE_A" -c "$COOKIE_A" -o "$TMP_JSON" -w "%{http_code}" -X POST "${BASE}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"username_or_email\":\"${USER_A}\",\"password\":\"${PASS_A}\"}")"
expect_http "$code" 200 "login A"
jq -e '.csrf_token != null' "$TMP_JSON" >/dev/null || die "login missing csrf_token"

echo ""
echo "=== All contract checks passed ==="
echo "Tip: re-use cookie jars for manual probing:"
echo "  export SNICKR_CONTRACT_COOKIE_A=${COOKIE_A}"
echo "  wsid=${WSID} uid_a=${UID_A} uid_b=${UID_B} uid_c=${UID_C}"
