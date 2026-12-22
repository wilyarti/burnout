#!/bin/bash
# PortMaster / ArkOS / AmberELEC / Rocknix launch script for BURNOUT: BITS CRUSH (R36S)

XDG_DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}

if [ -d "/opt/system/Tools/PortMaster/" ]; then
  controlfolder="/opt/system/Tools/PortMaster"
elif [ -d "/opt/tools/PortMaster/" ]; then
  controlfolder="/opt/tools/PortMaster"
elif [ -d "$XDG_DATA_HOME/PortMaster/" ]; then
  controlfolder="$XDG_DATA_HOME/PortMaster"
else
  controlfolder="/roms/ports/PortMaster"
fi

[ -f "$controlfolder/control.txt" ] && source "$controlfolder/control.txt"

BASEDIR="$(cd "$(dirname "$0")" && pwd)"
if [ -x "$BASEDIR/bitscrush/bits_crush.aarch64" ] || [ -f "$BASEDIR/bitscrush/bits_crush.aarch64" ]; then
  GAMEDIR="$BASEDIR/bitscrush"
elif [ -x "$BASEDIR/bits_crush/bits_crush.aarch64" ] || [ -f "$BASEDIR/bits_crush/bits_crush.aarch64" ]; then
  GAMEDIR="$BASEDIR/bits_crush"
else
  GAMEDIR="$BASEDIR"
fi

LOGFILE="$GAMEDIR/log.txt"
cd "$GAMEDIR" || exit 1

if [ -f "$controlfolder/gamecontrollerdb.txt" ]; then
  export SDL_GAMECONTROLLERCONFIG_FILE="$controlfolder/gamecontrollerdb.txt"
fi

chmod +x ./bits_crush.aarch64 2>/dev/null

{
  echo "=== Bits Crush R36S launch $(date) ==="
  echo "GAMEDIR=$GAMEDIR"
  uname -a
  ldd ./bits_crush.aarch64 2>&1
  ./bits_crush.aarch64
  echo "=== Exit code: $? ==="
} > "$LOGFILE" 2>&1
