# BURNOUT: Bits Crush (Linux Native)

Bare-metal C11 desktop port of **BURNOUT: Bits Crush** using **raylib 5.5 + miniaudio** (real-time 48 kHz / 256-sample audio callback = ~5.3 ms latency, zero browser sandbox) compiling directly against `../../core/bits_crush.c`.

## Build

Ubuntu / Debian:

```sh
sudo apt install build-essential cmake pkg-config libx11-dev libxrandr-dev libxinerama-dev libxcursor-dev libxi-dev libgl-dev
# Optional if your distro packages raylib: sudo apt install libraylib-dev
cd native/bits_crush
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
./bitscrush
```

Fedora:

```sh
sudo dnf install gcc cmake make pkgconf-pkg-config libX11-devel libXrandr-devel libXinerama-devel libXcursor-devel libXi-devel mesa-libGL-devel
cd native/bits_crush
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
./bitscrush
```

If system `raylib` is not found via `pkg-config` (or with `-DRAYLIB_LOCAL=ON`), CMake automatically downloads and statically compiles **raylib 5.5** into `third_party/`.

### Install to `~/.local`

```sh
cmake --install build --prefix ~/.local
```

## Controls (Standard CW: DIT Left / DAH Right)

- **DIT (`●`, Left)**: `Z`, `.`, `Left Arrow`, or `J` (or click left pad)
- **DAH (`▬`, Right)**: `X`, `-`, `Right Arrow`, or `K` (or click right pad)
- **Straight Key**: Hold `Space` (short tap = DIT, long hold = DAH)
- **Clear Buffer**: `Backspace`
- **Skip Drill (Quick Fox 1–12)**: `Tab` or `N`
- **Cycle Mode** (Binary / Morse TX / Bit Shift / Morse RX / Quick Fox): `M`
- **Cycle Speed** (SLOW 8 WPM / MED 13 WPM / FAST 22 WPM): `S`
- **Toggle Spec** (ARCADE / ITU-R M.1677-1): `I`
- **Cycle Keyer** (PAD / KEY / CARD PRO): `C`
- **Fullscreen**: `F11`
