#!/bin/sh
# Runs every test in a Safari engine and a Chrome engine. Takes about 13 minutes.
# Needs: pip install playwright && playwright install webkit chromium
cd "$(dirname "$0")" || exit 1
bad=0
check() { printf '%s... ' "$*"; if python3 "$@" > "out/$1-$2.log" 2>&1; then echo passed; else echo "FAILED, see tests/out/$1-$2.log"; bad=1; fi; }
mkdir -p out
check combining.py
for e in webkit chromium; do check writing.py $e; check syncing.py $e; check status.py $e; done
check conflicts.py webkit
for e in webkit chromium; do check landscape.py $e; done
check upgrading.py
exit $bad
