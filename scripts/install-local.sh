#!/usr/bin/env bash
# Build Reco and install it into /Applications for local testing.
#
# The app is signed ad hoc but with a stable designated requirement (its bundle id), so macOS
# remembers microphone, speech-recognition and location permission across builds instead of
# asking again after every update (an ad hoc signature otherwise pins the grant to one build).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/apps/desktop"
ID="app.reco.desktop"
source "$HOME/.cargo/env" 2>/dev/null || true

( cd "$APP" && pnpm tauri build --bundles app --config '{"bundle":{"createUpdaterArtifacts":false}}' )

BUNDLE="$APP/src-tauri/target/release/bundle/macos/Reco.app"
codesign --force --deep --sign - --identifier "$ID" \
  --entitlements "$APP/src-tauri/Entitlements.plist" \
  -r="designated => identifier \"$ID\"" "$BUNDLE"
codesign --verify --deep --strict "$BUNDLE"

osascript -e 'tell application "Reco" to quit' 2>/dev/null || true
sleep 2
pkill -f "Reco.app/Contents" 2>/dev/null || true
rm -rf /Applications/Reco.app
ditto "$BUNDLE" /Applications/Reco.app
open /Applications/Reco.app
echo "Installed Reco (signed as $ID)"
