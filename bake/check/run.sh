#!/bin/sh
# 확인 장치 한 번에 돌리기: sh run.sh <출력 폴더>
set -e
D=$(cd "$(dirname "$0")" && pwd)
OUT=${1:-/tmp/bake-check}
PY=${PY:-python3}
mkdir -p "$OUT"
[ -d "$D/node_modules" ] || (cd "$D" && npm install --no-audit --no-fund >/dev/null)
"$PY" -I "$D/prep.py" "$D/.."
xvfb-run -a -s "-screen 0 1280x1024x24" node "$D/check.mjs" "$D/.." "$OUT" 540 960
"$PY" -I "$D/sheet.py" "$OUT" "$OUT/sheet.png"
