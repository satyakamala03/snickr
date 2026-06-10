#!/usr/bin/env bash
# Snickr API — manual smoke / demo curls (SQLi probes, duplicates, session/CSRF, concurrent POSTs).
# Requires: curl, jq. Backend running (default http://127.0.0.1:5000).
# Does not exit on expected 4xx/409 responses.

set -uo pipefail

command -v jq >/dev/null 2>&1 || {
  echo 'This script requires jq (brew install jq).' >&2
  exit 1
}

BASE="${BASE:-http://127.0.0.1:5000}"
RUN_ID="$(date +%s)$RANDOM"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/snickr_curl_XXXXXX")"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

say() { printf '\n=== %s ===\n' "$*"; }

http() {
  # Usage: http LABEL curl-args...
  local label="$1"
  shift
  local code body
  body="$(mktemp "$TMP/body.XXXXXX")"
  code="$(curl -sS -o "$body" -w '%{http_code}' "$@")"
  printf '%s → HTTP %s\n' "$label" "$code"
  cat "$body"
  printf '\n'
}

say "Config"
echo "BASE=$BASE  RUN_ID=$RUN_ID  TMP=$TMP"

# --- 1) SQL injection style payloads (should not cause SQL errors / leaks) ---
say "1) SQL injection probes (register / login / search)"
http sqli_register_email \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"sqli1_${RUN_ID}@x.example' OR 1=1--\",\"username\":\"sqliu1_${RUN_ID}\",\"password\":\"Secret123!\"}"

http sqli_register_username \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"sqli2_${RUN_ID}@x.example\",\"username\":\"admin'; DROP TABLE \\\"User\\\";--\",\"password\":\"Secret123!\"}"

http sqli_register_password \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"sqli3_${RUN_ID}@x.example\",\"username\":\"sqliu3_${RUN_ID}\",\"password\":\"x' OR '1'='1\"}"

http sqli_login \
  -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"username_or_email":"'\'' OR 1=1--","password":"anything"}'

# --- 2) Same email, different username (second → 409) ---
say "2) Duplicate email, different username"
DUP_EMAIL="dupmail_${RUN_ID}@example.com"
http dup_email_first \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$DUP_EMAIL\",\"username\":\"dupuser_a_${RUN_ID}\",\"password\":\"Secret123!\"}"

http dup_email_second \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$DUP_EMAIL\",\"username\":\"dupuser_b_${RUN_ID}\",\"password\":\"OtherPass456!\"}"

http dup_email_case \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"DUPMAIL_${RUN_ID}@EXAMPLE.COM\",\"username\":\"dupcase_${RUN_ID}\",\"password\":\"Secret123!\"}"

# --- 3) Same username, different emails (second → 409) ---
say "3) Duplicate username, different emails"
DUP_USER="sharedname_${RUN_ID}"
http dup_user_first \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"first_${RUN_ID}@example.com\",\"username\":\"$DUP_USER\",\"password\":\"Secret123!\"}"

http dup_user_second \
  -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"second_${RUN_ID}@example.com\",\"username\":\"$DUP_USER\",\"password\":\"OtherPass456!\"}"

# --- 4) Session jar + /me without cookie vs with cookie ---
say "4) Session cookie: /api/auth/me without vs with cookie"
JAR="$TMP/session.jar"
REG_JSON="$TMP/register.json"
REG_CODE="$(curl -sS -c "$JAR" -o "$REG_JSON" -w '%{http_code}' -X POST "$BASE/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"sess_${RUN_ID}@example.com\",\"username\":\"sess_${RUN_ID}\",\"password\":\"Secret123!\"}")"
printf 'register (session user) → HTTP %s\n' "$REG_CODE"
cat "$REG_JSON"
printf '\n'

CSRF="$(jq -r .csrf_token "$REG_JSON")"
UID="$(jq -r .uid "$REG_JSON")"

http me_no_cookie "$BASE/api/auth/me"
http me_with_cookie -b "$JAR" "$BASE/api/auth/me"

# --- 5) Create workspace (CSRF) + message CSRF checks + search SQLi ---
say "5) Workspace + messages CSRF + search SQLi"
WS_CODE="$(curl -sS -b "$JAR" -o "$TMP/ws.json" -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  -H "X-CSRF-Token: $CSRF" \
  -X POST "$BASE/api/workspaces" \
  -d "{\"wsname\":\"curl_ws_${RUN_ID}\"}")"
printf 'create workspace → HTTP %s\n' "$WS_CODE"
cat "$TMP/ws.json"
printf '\n'

WSID="$(jq -r .wsid "$TMP/ws.json")"
CNAME="general"

http msg_no_csrf \
  -b "$JAR" -H 'Content-Type: application/json' \
  -X POST "$BASE/api/workspaces/$WSID/channels/$CNAME/messages" \
  -d '{"content":"no csrf header"}'

http msg_bad_csrf \
  -b "$JAR" -H 'Content-Type: application/json' -H 'X-CSRF-Token: wrong' \
  -X POST "$BASE/api/workspaces/$WSID/channels/$CNAME/messages" \
  -d '{"content":"bad csrf"}'

http msg_ok \
  -b "$JAR" -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" \
  -X POST "$BASE/api/workspaces/$WSID/channels/$CNAME/messages" \
  -d "{\"content\":\"hello with csrf uid=$UID\"}"

http search_sqli \
  -b "$JAR" \
  -G "$BASE/api/search/messages" \
  --data-urlencode "q=' UNION SELECT NULL--" \
  --data-urlencode "limit=5"

# --- 6) Concurrent message POSTs (same user, same channel) ---
say "6) Concurrent POST /messages (two parallel curls)"
OUT1="$TMP/m1.json"
OUT2="$TMP/m2.json"
H1="$TMP/h1.txt"
H2="$TMP/h2.txt"
curl -sS -b "$JAR" -o "$OUT1" -w '%{http_code}' \
  -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" \
  -X POST "$BASE/api/workspaces/$WSID/channels/$CNAME/messages" \
  -d "{\"content\":\"parallel-1-${RUN_ID}-$(date +%N)\"}" >"$H1" &
P1=$!
curl -sS -b "$JAR" -o "$OUT2" -w '%{http_code}' \
  -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" \
  -X POST "$BASE/api/workspaces/$WSID/channels/$CNAME/messages" \
  -d "{\"content\":\"parallel-2-${RUN_ID}-$(date +%N)\"}" >"$H2" &
P2=$!
wait $P1 $P2 || true
printf 'parallel POST #1 → HTTP %s\n' "$(cat "$H1")"
cat "$OUT1"
printf '\nparallel POST #2 → HTTP %s\n' "$(cat "$H2")"
cat "$OUT2"
printf '\n'

# --- 7) Logout then /me should 401 ---
say "7) Logout + /me after (expect 401)"
http logout \
  -b "$JAR" -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" \
  -X POST "$BASE/api/auth/logout" -d '{}'

http me_after_logout -b "$JAR" "$BASE/api/auth/me"

# --- 8) Login issues new session (new jar) ---
say "8) Login (new session cookie)"
JAR2="$TMP/session2.jar"
LOGIN_CODE="$(curl -sS -c "$JAR2" -o "$TMP/login.json" -w '%{http_code}' -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"username_or_email\":\"sess_${RUN_ID}\",\"password\":\"Secret123!\"}")"
printf 'login → HTTP %s\n' "$LOGIN_CODE"
cat "$TMP/login.json"
printf '\n'

say "Done. Review HTTP codes and JSON bodies above."
echo "Tip: re-run with BASE=https://your-host if not local."
