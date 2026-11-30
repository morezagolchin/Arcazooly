#!/usr/bin/env bash
# The standard screenshots of one page: light and dark, desktop and phone.
#   .claude/scripts/shots.sh <page> <outdir> [extra shot.py arguments, e.g. --eval run.js]
# Exits 1 if any shot failed or the page threw an error.
set -u
if [ $# -lt 2 ]; then
  echo "usage: shots.sh <page> <outdir> [shot.py args]" >&2
  exit 2
fi
shot="$(dirname "$0")/shot.py"
page=$1 out=$2
shift 2
mkdir -p "$out" || exit 2
status=0
"$shot" "$page" "$out/light.png" "$@" || status=1
"$shot" "$page" "$out/dark.png" --dark "$@" || status=1
"$shot" "$page" "$out/phone.png" --size 390x844 "$@" || status=1
"$shot" "$page" "$out/phone-dark.png" --size 390x844 --dark "$@" || status=1
exit $status
