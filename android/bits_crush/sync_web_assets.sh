#!/bin/sh
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
WEB_DIR="$(CDPATH= cd -- "$SCRIPT_DIR/../../web" && pwd)"
ASSETS_DIR="$SCRIPT_DIR/app/src/main/assets"

mkdir -p "$ASSETS_DIR/assets"

cp "$WEB_DIR/bits_crush.html" "$ASSETS_DIR/"
cp "$WEB_DIR/bits_crush.js" "$ASSETS_DIR/"
cp "$WEB_DIR/bits_crush_gl.js" "$ASSETS_DIR/"
cp "$WEB_DIR/bits_crush.css" "$ASSETS_DIR/"
cp "$WEB_DIR/bits_crush.wasm" "$ASSETS_DIR/"
cp "$WEB_DIR/hub_economy.js" "$ASSETS_DIR/"
cp "$WEB_DIR/assets/bits_crush_logo.svg" "$ASSETS_DIR/assets/"

echo "Synced master Bits Crush web assets into $ASSETS_DIR"
