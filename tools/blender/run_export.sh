#!/usr/bin/env bash
# One-shot Rebel 500 export: trial, full export, check, report. No agent needed.
# Usage: bash ~/Downloads/rebel-export-scripts/run_export.sh [path/to/file.blend]
set -uo pipefail
DL="$HOME/Downloads"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$DL/rebel500-export"
TRIAL="$DL/rebel500-export-trial"
REPORT="$DL/rebel500-export-report.txt"

say() { printf '\n== %s\n' "$*" | tee -a "$REPORT"; }
fail() { printf '\nFAILED: %s\nSee %s\n' "$*" "$REPORT" | tee -a "$REPORT"; exit 1; }
: > "$REPORT"

# 1. Blend file
BLEND="${1:-$DL/CMX500A_R21.blend}"
if [ ! -f "$BLEND" ]; then
  BLEND="$(ls -t "$DL"/CMX500A_R21*.blend 2>/dev/null | head -1)"
  [ -n "$BLEND" ] || fail "No CMX500A_R21*.blend in $DL"
fi
say "Blend: $BLEND ($(du -h "$BLEND" | cut -f1))"

# 2. Tools
BL="/Applications/Blender.app/Contents/MacOS/Blender"
if [ ! -x "$BL" ]; then
  APP="$(mdfind 'kMDItemCFBundleIdentifier == org.blenderfoundation.blender' | head -1)"
  BL="$APP/Contents/MacOS/Blender"
fi
[ -x "$BL" ] || fail "Blender not found"
VER="$("$BL" --version 2>/dev/null | head -1)"
say "Blender: $VER"
case "$VER" in *"5.3.1"*) ;; *) fail "Blender 5.3.1 required, found: $VER";; esac
PY="$(command -v python3 || true)"
if [ -z "$PY" ]; then PY="$(ls "$(dirname "$BL")"/../Resources/5.3/python/bin/python3.* 2>/dev/null | head -1)"; fi
[ -n "$PY" ] || fail "No python3"
say "Python: $("$PY" --version 2>&1)"
for f in export_rebel.py model_common.py check_export.py; do
  [ -f "$HERE/$f" ] || fail "Missing $HERE/$f"
done
cd "$HERE"

AUTOEXEC=""
run_blender() { # $1 log, rest args; retries once
  local log="$1"; shift
  for attempt in 1 2; do
    "$BL" -b "$BLEND" $AUTOEXEC --python-exit-code 1 -P export_rebel.py -- "$@" > "$log" 2>&1
    if [ $? -eq 0 ] && tail -5 "$log" | grep -q "EXPORT OK"; then return 0; fi
    echo "Attempt $attempt failed. Last 40 lines:" | tee -a "$REPORT"
    tail -40 "$log" | tee -a "$REPORT"
  done
  return 1
}

# 3. Trial
say "Trial export (200 features, 1-3 min)"
rm -rf "$TRIAL"
run_blender "$DL/rebel500-export-trial.log" --out "$TRIAL" --limit 200 --stages groups,parts,manifest || fail "Trial export"
"$PY" check_export.py "$TRIAL" | tee -a "$REPORT"
NFAIL="$("$PY" check_export.py "$TRIAL" | grep -c '^FAIL' || true)"
[ "$NFAIL" -le 1 ] || fail "Trial check had $NFAIL FAIL lines (expected 1, the part count)"

# 4. Full export
say "Full export (10-40 min)"
rm -rf "$OUT"
START=$(date +%s)
run_blender "$DL/rebel500-export.log" --out "$OUT" || fail "Full export"
say "Full export took $(( $(date +%s) - START )) s"
if grep -q "RIG_NO_MOTION" "$DL/rebel500-export.log"; then
  say "Steering/fork drivers did not move; re-running with --enable-autoexec"
  AUTOEXEC="--enable-autoexec"
  rm -rf "$OUT"
  run_blender "$DL/rebel500-export.log" --out "$OUT" || fail "Full export (autoexec)"
  grep -q "RIG_NO_MOTION" "$DL/rebel500-export.log" && fail "Rig still does not move with --enable-autoexec"
fi
grep "^rig:" "$DL/rebel500-export.log" | tee -a "$REPORT"

# 5. Check; re-run with a smaller split if a file is over 50 MB
CHECK="$("$PY" check_export.py "$OUT")"
if echo "$CHECK" | grep -qi "50 MB"; then
  say "A file is over 50 MB; re-running with --budget-mb 30"
  rm -rf "$OUT"
  run_blender "$DL/rebel500-export.log" --out "$OUT" --budget-mb 30 || fail "Full export (budget 30)"
  CHECK="$("$PY" check_export.py "$OUT")"
fi
say "Check"
echo "$CHECK" | tee -a "$REPORT"

# 6. Report
say "Files"
ls -la "$OUT" "$OUT/groups" | tee -a "$REPORT"
du -sh "$OUT" | tee -a "$REPORT"
say "Warnings"
grep -i "WARNING" "$DL/rebel500-export.log" | grep -v "janus_bridge" | tee -a "$REPORT" || echo "none" | tee -a "$REPORT"
say "Manifest summary"
"$PY" - "$OUT/manifest.json" <<'PYEOF' | tee -a "$REPORT"
import json, sys
m = json.load(open(sys.argv[1]))
for k in ("parts", "assemblies", "triangles", "rig", "timings_s"):
    if k in m: print(k, json.dumps(m[k]))
PYEOF

if echo "$CHECK" | tail -3 | grep -q "CHECK OK"; then
  rm -rf "$TRIAL"
  say "DONE. Outputs in $OUT. Report in $REPORT"
else
  fail "Check did not end with CHECK OK"
fi
