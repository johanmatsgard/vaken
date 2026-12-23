#!/bin/sh
# Runs the plugin's tests. The tests live in tests/NAME (outside the plugin folder, so the plugin directory does not scan them); the plugin test kit
# wants them inside the plugin, so this copies the plugin files and the tests into a throwaway folder (tests go to its tests/) and runs `claude plugin test` there.
# Usage: scripts/test-cockpit.sh [--mod NAME] [test-file-name...]   (NAME is a folder under mods/ with its tests in tests/NAME; the default is vaken4)   (for example: words.test.ts; no names runs every test). Prints the test kit's output; exit code is the kit's.
# It runs the claude of the app when started from a session there, else the one on the PATH (2.1.335 or newer). Set CLAUDE_BIN to use another.
# Set TEST_COCKPIT_OUT to a file to also keep the output there. It works in sh/bash on macOS, Linux and Windows Git Bash (cp -R only).
cd "$(dirname "$0")/.." || exit 1
MOD=vaken4
if [ "$1" = "--mod" ]; then MOD=$2; shift 2; fi
[ -d "mods/$MOD" ] && [ -d "tests/$MOD" ] || { echo "test-cockpit: no mods/$MOD with tests/$MOD"; exit 2; }
WORK=$(mktemp -d "${TMPDIR:-/tmp}/test-cockpit.XXXXXX") || exit 1
trap 'rm -rf "$WORK"' EXIT HUP INT TERM
mkdir -p "$WORK/tests" || exit 1
for d in "mods/$MOD"/* "mods/$MOD/.claude-plugin"; do
  [ -e "$d" ] || continue
  cp -R "$d" "$WORK/" || exit 1
done
if [ $# -eq 0 ]; then
  cp -R "tests/$MOD/." "$WORK/tests/" || exit 1
else
  # The named tests, and every file that is not a test itself (helpers the tests import).
  for f in "tests/$MOD"/*; do
    case "$f" in *.test.ts|*.test.tsx) ;; *) cp "$f" "$WORK/tests/" ;; esac
  done
  for n in "$@"; do
    n=$(basename "$n")
    [ -f "tests/$MOD/$n" ] || n="$n.ts"
    [ -f "tests/$MOD/$n" ] || { echo "test-cockpit: no test file $n in tests/$MOD"; exit 2; }
    cp "tests/$MOD/$n" "$WORK/tests/"
  done
fi
"${CLAUDE_BIN:-${CLAUDE_CODE_EXECPATH:-claude}}" plugin test "$WORK" >"$WORK/log.txt" 2>&1
RC=$?
[ -n "$TEST_COCKPIT_OUT" ] && cp "$WORK/log.txt" "$TEST_COCKPIT_OUT"
cat "$WORK/log.txt"
exit $RC
