#!/usr/bin/env bash
# End-to-end API check against a RUNNING app with a REAL database.
#   BASE=http://localhost:8000 bash tests/api_smoke.sh
# Registers a throwaway player, saves runs, and checks the HTTP outcomes.
# NOTE: written but not yet run against a real database (the build sandbox had no MySQL).
set -u
BASE="${BASE:-http://localhost:8000}"
jar="$(mktemp)"; trap 'rm -f "$jar"' EXIT
fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; else echo "FAIL  $1: expected $2, got $3"; fail=1; fi; }

user="smoke$RANDOM$RANDOM"
tok=$(curl -s -c "$jar" "$BASE/login.php" | sed -n 's/.*name="csrf_token" value="\([a-f0-9]*\)".*/\1/p' | head -1)
curl -s -b "$jar" -c "$jar" -o /dev/null -w "" --data-urlencode "csrf_token=$tok" \
     --data-urlencode "username=$user" --data-urlencode "password=smoke-pass-123" --data-urlencode "mode=register" "$BASE/login.php"
csrf=$(curl -s -b "$jar" -c "$jar" "$BASE/game.php" | sed -n 's/.*data-csrf="\([a-f0-9]*\)".*/\1/p' | head -1)
[ -n "$csrf" ] || { echo "FAIL  could not log in (is the database set up?)"; exit 1; }

post() { curl -s -b "$jar" -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -H "X-CSRF-Token: ${2:-$csrf}" -d "$1" "$BASE/api/save_run.php"; }
tokrun=$(printf '%032x' $((RANDOM * RANDOM * RANDOM)))
body() { echo "{\"run_token\":\"$1\",\"board_size\":3,\"difficulty\":1,\"image_mode\":\"workshop\",\"status\":\"${2:-completed}\",\"moves\":${3:-18},\"time_ms\":${4:-21000},\"assisted\":false,\"hints_used\":0,\"previews_used\":0,\"seed\":12345,\"start_board\":[0,1,6,4,3,5,7,8,2]}"; }

check "valid completed run saves"           201 "$(post "$(body "$tokrun")")"
check "same run again is a duplicate"       409 "$(post "$(body "$tokrun")")"
check "malformed JSON"                      400 "$(post '{"bad json')"
check "negative time"                       400 "$(post "$(body "$(printf '%032x' 1)" completed 18 -5)")"
check "completed run with 0 moves"          400 "$(post "$(body "$(printf '%032x' 2)" completed 0 21000)")"
check "missing CSRF token"                  403 "$(post "$(body "$(printf '%032x' 3)")" "")"
check "abandoned run saves"                 201 "$(post "$(body "$(printf '%032x' 4)" abandoned 3 5000)")"
check "GET on save endpoint"                405 "$(curl -s -b "$jar" -o /dev/null -w '%{http_code}' "$BASE/api/save_run.php")"
check "leaderboard lists the run"           200 "$(curl -s -b "$jar" -o /dev/null -w '%{http_code}' "$BASE/api/list_runs.php?board_size=3&difficulty=1&assisted=0")"
check "leaderboard rejects a bad filter"    400 "$(curl -s -b "$jar" -o /dev/null -w '%{http_code}' "$BASE/api/list_runs.php?board_size=5&difficulty=1&assisted=0")"
check "not logged in is refused"            401 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/list_runs.php?board_size=3&difficulty=1&assisted=0")"
lb=$(curl -s -b "$jar" "$BASE/api/list_runs.php?board_size=3&difficulty=1&assisted=0")
case "$lb" in *"$user"*) echo "PASS  leaderboard contains $user";; *) echo "FAIL  leaderboard missing $user"; fail=1;; esac

[ $fail -eq 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit $fail
