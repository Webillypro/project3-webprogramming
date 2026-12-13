#!/usr/bin/env bash
# Runs every test that needs no database. Usage: bash tests/run_tests.sh
# (HTTP/database checks are in tests/MANUAL_TESTS.md and tests/api_smoke.sh.)
set -u
cd "$(dirname "$0")/.."
status=0
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

echo "### PHP syntax"
for f in *.php includes/*.php api/*.php tests/*.php; do
  php -l "$f" >/dev/null || { echo "FAIL  $f"; status=1; }
done
[ $status -eq 0 ] && echo "PASS  all PHP files parse"

echo; echo "### Game logic (node)"
node tests/game_logic.test.js || status=1

echo; echo "### Adaptive rule and architecture anchor (php)"
php tests/adaptive_test.php || status=1

echo; echo "### Request validation (php)"
node tests/gen_boards.js > "$tmp"
php tests/validate_test.php "$tmp" || status=1

echo; [ $status -eq 0 ] && echo "ALL TEST GROUPS PASSED" || echo "SOME TESTS FAILED"
exit $status
