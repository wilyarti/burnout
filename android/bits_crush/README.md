# Bits Crush — Android WebView Port

Standalone Android wrapper for the master **Bits Crush** web app (`web/bits_crush.html`, WebGL2, C99 WASM core, Web Audio).

## Features
- **Zero-CORS offline loading** via `androidx.webkit.WebViewAssetLoader` (`https://appassets.androidplatform.net/assets/bits_crush.html?standalone=1`) with explicit `application/wasm` MIME type for `WebAssembly.instantiateStreaming`.
- **Switch Users**: Multi-operator profile switcher with isolated `localStorage` saves.
- **2-Player Split Screen**: Available automatically on wide screens (landscape tablets, foldables, desktops `>= 980px`) running two concurrent games side-by-side.
- **USB & Bluetooth NES Controllers**: Full HTML5 Gamepad API (`buttons[]` + D-pad `axes[]`) + keyboard binding prompt for Player 1 and Player 2.

## Building
1. Open `android/bits_crush` in Android Studio (or run `./gradlew assembleDebug` with a Gradle wrapper).
2. The `syncWebAssets` Gradle task automatically copies the latest master web app files from `../../web/` into `app/src/main/assets/` on every build. You can also sync manually via `./sync_web_assets.sh`.
