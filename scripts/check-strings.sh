#!/bin/sh
# The one text table's check (vaken speaks English only). Fails when a row is not one row on one line, is out of order, holds anything but its English and
# a note, or is never used, and when code uses a name the table does not have. Lists the text literals that look visible but do not go through the table,
# counted per step 2a-2c (--strict, which CI runs, makes them a failure). scripts/check-strings.allow lists what stays outside the table (model names,
# glyphs, the English text twin of a command). Usage: scripts/check-strings.sh [--verbose] [--strict] | --selftest. Needs Node 18 or newer.
# Exit: 0 clean, 1 findings, 2 could not run.
cd "$(dirname "$0")/.." || exit 2
command -v node >/dev/null 2>&1 || { echo "check-strings: needs node (Node 18 or newer)" >&2; exit 2; }
exec node scripts/strings.mjs check "$@"
