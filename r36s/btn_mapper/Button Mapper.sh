#!/bin/bash
# PortMaster / ArkOS / AmberELEC / Rocknix launch script for R36S Button Mapper

BASEDIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$BASEDIR/btn_mapper/btn_mapper.aarch64" ]; then
  GAMEDIR="$BASEDIR/btn_mapper"
else
  GAMEDIR="$BASEDIR"
fi

LOGFILE="$GAMEDIR/log.txt"
cd "$GAMEDIR" || exit 1
chmod +x ./btn_mapper.aarch64 2>/dev/null

{
  echo "=== R36S Button Mapper launch $(date) ==="
  echo "GAMEDIR=$GAMEDIR"
  uname -a
  ls -la /dev/input/event* 2>/dev/null || true
  ./btn_mapper.aarch64
  echo "=== Exit code: $? ==="
} > "$LOGFILE" 2>&1
