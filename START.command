#!/bin/bash
# Voizy for Mac: double-click to start. The first run installs what it needs (about 1 minute).
cd "$(dirname "$0")" || exit 1

if ! command -v npm >/dev/null 2>&1; then
  echo ""
  echo "  Voizy needs Node.js (free). Opening the download page..."
  echo "  Install the LTS version, then double-click START.command again."
  open "https://nodejs.org/en/download"
  read -r -p "  Press Enter to close. " _ || true
  exit 0
fi

if [ ! -d node_modules/electron/dist/Electron.app ] || [ ! -d node_modules/koffi ]; then
  echo ""
  echo "  Setting up Voizy for the first time..."
  npm install --no-audit --no-fund || { echo "  Setup failed. Check your internet and try again."; read -r -p "  Press Enter to close. " _ || true; exit 1; }
fi

# Voizy.app is made once and never changes, so macOS asks for the microphone
# and Accessibility one time only and remembers them through every update.
bash tools/make-mac-app.sh || { echo "  Could not make Voizy.app."; read -r -p "  Press Enter to close. " _ || true; exit 1; }
open -a "$HOME/Applications/Voizy.app" --args --dashboard
echo ""
echo "  Voizy is running. Look for the wave icon in the menu bar."
echo "  Press Ctrl + Option + Space anywhere to talk. You can close this window."
echo "  Next time you can start Voizy from Applications or Spotlight, like any app."
exit 0
