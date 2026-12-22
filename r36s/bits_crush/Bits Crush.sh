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

GAMEDIR="$(dirname "$0")/bitscrush"
cd "$GAMEDIR" || exit 1

export SDL_GAMECONTROLLERCONFIG_FILE="$controlfolder/gamecontrollerdb.txt"
export SDL_VIDEO_KMSDRM_CRTCID=0

chmod +x ./bits_crush.aarch64
./bits_crush.aarch64 > "$GAMEDIR/log.txt" 2>&1
