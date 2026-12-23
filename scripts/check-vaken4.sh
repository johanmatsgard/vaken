#!/bin/sh
# The gates of the side pane (mods/vaken4) in one go: validate, type check, its tests, a thousand made-up days, the call and cost checks, the token equality test,
# the Directory check, and the shared guards for tokens, comments, text and the public tree. Stops on the first failure.
# Usage: scripts/check-vaken4.sh
cd "$(dirname "$0")/.." || exit 1
CLAUDE_BIN=${CLAUDE_BIN:-${CLAUDE_CODE_EXECPATH:-claude}}
step() {
  echo "check-vaken4: $1"
  shift
  "$@" || { echo "check-vaken4: FAILED at: $*"; exit 1; }
}
step "validate" "$CLAUDE_BIN" plugin validate mods/vaken4
step "type check" sh scripts/typecheck.sh --mod vaken4
step "tests" sh scripts/test-cockpit.sh --mod vaken4
# A short run of the made-up days; the long one, and the old bugs put back, are run by hand: node tests/days/run.mjs --days 100000, node tests/days/bugs.mjs
step "made-up days" node tests/days/run.mjs --days 1000
step "calls and cost" env MOD_DIR=mods/vaken4 node --test tests/mod-checks/calls.test.mjs tests/mod-checks/pane-perf.test.mjs
step "token equality" node --test tests/mod-checks/tokens-equal.test.mjs
step "directory" bash scripts/check-directory.sh mods/vaken4
step "tokens" sh scripts/check-tokens.sh
step "comments" sh scripts/check-comments.sh
step "text" sh scripts/check-strings.sh --strict --mod vaken4
step "public" bash scripts/check-public.sh
echo "check-vaken4: all clean"
