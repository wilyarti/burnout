# Bits Crush — R36S Linux / PortMaster Edition (640×480 60 FPS)

Native 64-bit ARM (`aarch64` / RK3326) Linux port of **BURNOUT: BITS CRUSH** with maximum 640×480 neon arcade graphics, 44.1 kHz stereo synthwave soundtrack, and phase-accurate 600 Hz CW tones.

## Install on R36S (ArkOS / AmberELEC / Rocknix / PortMaster)
1. Unzip `bits_crush_r36s.zip` into your microSD card's **ports** folder:
   - `/roms/ports/` (1-card setup) or `/roms2/ports/` (2-card setup)
   - You should end up with:
     - `ports/Bits Crush.sh`
     - `ports/bitscrush/bits_crush.aarch64`
2. Boot your R36S, open **Ports**, and launch **Bits Crush**!

## Controls
| R36S Button | Action |
| :--- | :--- |
| **B** / **D-Pad Left** / **L1** | **DIT** (600 Hz CW) / Binary `0` |
| **A** / **D-Pad Right** / **R1** | **DAH** (600 Hz CW) / Binary `1` |
| **X** | Submit / Commit (Morse also auto-commits on pause) |
| **Y** | Clear input |
| **START** | Start / Retry |
| **SELECT** | Toggle Synthwave Soundtrack ON / OFF |
| **SELECT + START** | Exit cleanly back to EmulationStation |

## Building from Source
```bash
cd r36s/bits_crush
make arm64   # Requires gcc-aarch64-linux-gnu (uses runtime dlopen for libSDL2-2.0.so.0)
make host    # Builds x86_64 Linux binary for desktop testing
```
