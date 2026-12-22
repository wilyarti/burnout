# Bits Crush — Native 16-Bit SNES Port (`bits_crush.sfc`)

Native **256 KB LoROM SNES cartridge ROM** built with **PVSnesLib** — zero enhancement chips, ready to drop onto a SuperSNES / EverDrive flash cartridge and play on a **Retroad 5+ Ultra** or real SNES/Super Famicom.

## Features
- **1P Solo & 2P Split Screen:** Side-by-side `128×224` boards using both Retroad 5+ Ultra 2.4G wireless controllers (shared RNG seed for fair 2P play).
- **3 Modes:** Binary, Morse TX, and Quick Fox pangram (`THE QUICK BROWN FOX...`).
- **SPC700 Chiptune Soundtrack:** Procedural Impulse Tracker module (`assets/soundtrack.it`) converted via `smconv` (toggle anytime with **SELECT**).
- **600 Hz CW Tones & Arcade SFX:** `sfx_dit.wav` (75 ms 600 Hz), `sfx_dah.wav` (210 ms 600 Hz), `sfx_crush.wav`, and `sfx_hit.wav` encoded to SPC700 BRR.

## Controls (P1 & P2)
| SNES Button | Action |
| :--- | :--- |
| **B** or **D-Pad Left** | **DIT** (600 Hz tone) / Binary `0` |
| **A** or **D-Pad Right** | **DAH** (600 Hz tone) / Binary `1` |
| **X** or **R** | Submit / Commit (Morse also auto-commits on pause) |
| **Y** or **L** | Clear input |
| **START** | Start / Retry |
| **SELECT** | Toggle Soundtrack ON / OFF |

## Building `bits_crush.sfc`
1. Install **PVSnesLib** (https://github.com/alekmaul/pvsneslib/releases) and set `PVSNESLIB_HOME`:
   ```bash
   export PVSNESLIB_HOME=/path/to/pvsneslib
   ```
2. Build the ROM:
   ```bash
   cd snes/bits_crush
   make
   ```
3. Copy `bits_crush.sfc` onto your SuperSNES flash cartridge's FAT32 microSD card and boot it on your **Retroad 5+ Ultra**!
