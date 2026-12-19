# BITS CRUSH — Native Android NDK + OpenGL ES 3.0 + Play Games v2

Zero WebView. Compiles the exact same freestanding C99 core (`core/bits_crush.c` — single `g_machine` mega-struct, zero `malloc`) directly into `libbits_crush.so` via Android NDK + CMake, paired with native OpenGL ES 3.0 multi-pass HDR bloom / shockwave / chromatic aberration shaders, procedural PCM audio + `VibrationEffect` haptics, and **Google Play Games Services v2**.

## Architecture
- **Shared C99 Core (`core/bits_crush.c`, `core/bits_crush.h`)**: Single `static bc_machine_t g_machine` (~75.5 KB), zero heap allocations, identical rules/physics/GPU quad emitter across Web WASM and Android ARM64.
- **Native GPU Juice (`app/src/main/cpp/gles3_renderer.c`)**: Identical GLSL ES 3.00 3-pass pipeline (Beat-synced Synthwave Grid + Instanced SDF Quads → Half-res Separable Gaussian Bloom → Shockwave Screen-Warp + RGB Chromatic Aberration + ACES Tone-Map).
- **Play Games Services v2 (`PlayGamesManager.kt`)**:
  - Silent sign-in & Gamer Tag (`PlayersClient.currentPlayer`)
  - High Score Leaderboard (`LeaderboardsClient.submitScore`)
  - 8 Achievements / Badges triggered from `g_machine.pgs_queue`
  - Cloud Save (`SnapshotsClient`) syncing the 44-byte `bc_save_t` struct (coins, spins, crates, permanent passives) across devices.

## Setup & Build
1. Open **Google Play Console → Play Games Services → Setup and management → Configuration** and create/link your game project.
2. Copy your **Project ID**, **Leaderboard ID**, and **8 Achievement IDs** into `app/src/main/res/values/ids.xml`.
3. Open `android/bits_crush/` in Android Studio (or run from CLI with Android SDK + NDK 27 installed):
   ```bash
   ./gradlew assembleDebug    # Debug APK for phone testing
   ./gradlew bundleRelease    # Signed AAB for Google Play Store
   ```
