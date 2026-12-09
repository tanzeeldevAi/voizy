#!/bin/bash
# Makes ~/Applications/Voizy.app once. The app itself never changes after this:
# it only points at this folder, where the code lives. macOS remembers the
# microphone and Accessibility permissions by the app's identity, so they are
# asked for once and kept through every code update. It is only rebuilt when
# Electron itself is upgraded (or this folder moves).
set -e
cd "$(dirname "$0")/.."
ROOT="$PWD"
SRC="node_modules/electron/dist/Electron.app"
DEST="$HOME/Applications/Voizy.app"
ELECTRON_VERSION="$(node -p "require('./node_modules/electron/package.json').version")"
STAMP="$ELECTRON_VERSION|$ROOT"

if [ -f "$DEST/Contents/Resources/voizy-stamp" ] && [ "$(cat "$DEST/Contents/Resources/voizy-stamp")" = "$STAMP" ]; then
  exit 0                                   # already made for this Electron and folder
fi

echo "  Making Voizy.app (one time)..."
mkdir -p "$HOME/Applications"
rm -rf "$DEST"
ditto "$SRC" "$DEST"

PL="$DEST/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.tanzeeldevai.voizy" "$PL"
/usr/libexec/PlistBuddy -c "Set :CFBundleName Voizy" "$PL"
/usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string Voizy" "$PL" 2>/dev/null || /usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName Voizy" "$PL"
/usr/libexec/PlistBuddy -c "Set :NSMicrophoneUsageDescription 'Voizy listens only while the island is open, to type what you say.'" "$PL" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :NSMicrophoneUsageDescription string 'Voizy listens only while the island is open, to type what you say.'" "$PL"
/usr/libexec/PlistBuddy -c "Add :LSUIElement bool true" "$PL" 2>/dev/null || /usr/libexec/PlistBuddy -c "Set :LSUIElement true" "$PL"

# Icon
ICONSET="$(mktemp -d)/voizy.iconset"; mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s assets/icon.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) assets/icon.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$DEST/Contents/Resources/electron.icns"

# The app part: a tiny loader that runs the code in this folder.
rm -f "$DEST/Contents/Resources/default_app.asar"
mkdir -p "$DEST/Contents/Resources/app"
cat > "$DEST/Contents/Resources/app/package.json" <<JSON
{ "name": "voizy", "productName": "Voizy", "main": "index.js" }
JSON
cat > "$DEST/Contents/Resources/app/index.js" <<JS
const fs = require('fs');
const main = $(node -p "JSON.stringify(require('path').join(process.argv[1], 'src/main/main.js'))" "$ROOT");
if (fs.existsSync(main)) require(main);
else {
  const { app, dialog } = require('electron');
  app.whenReady().then(() => { dialog.showErrorBox('Voizy', 'The Voizy folder was moved. Double-click START.command in its new place.'); app.exit(1); });
}
JS
echo "$STAMP" > "$DEST/Contents/Resources/voizy-stamp"

# Sign it once (free, local). The signature never changes after this, so
# macOS keeps the permissions.
codesign --force --deep --sign - "$DEST" >/dev/null 2>&1
touch "$DEST"
echo "  Voizy.app is in your Applications folder."
