#!/bin/bash
# Voizy installer for macOS 11 or newer. In Terminal:
#   curl -fsSL https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.sh | bash
# Running it again updates Voizy to the newest version.
set -euo pipefail

REPO="tanzeeldevAi/voizy"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "This installer is for Mac. On Windows, open PowerShell and run:"
  echo "  irm https://raw.githubusercontent.com/$REPO/main/install.ps1 | iex"
  exit 1
fi

major=$(sw_vers -productVersion | cut -d. -f1)
if [ "$major" -lt 11 ]; then
  echo "Voizy needs macOS 11 (Big Sur) or newer. This Mac has $(sw_vers -productVersion)."
  exit 1
fi

# Apple chip or Intel (a Terminal running under Rosetta still gets the Apple chip build).
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = "1" ]; then arch=arm64; else arch=x64; fi

dest="/Applications"
[ -w "$dest" ] || dest="$HOME/Applications"
mkdir -p "$dest"
updating=0
for d in /Applications "$HOME/Applications"; do [ -d "$d/Voizy.app" ] && updating=1; done

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "Downloading Voizy for Mac ($arch)..."
curl -fL --progress-bar "https://github.com/$REPO/releases/latest/download/Voizy-mac-$arch.zip" -o "$tmp/voizy.zip"
ditto -x -k "$tmp/voizy.zip" "$tmp/app"
[ -d "$tmp/app/Voizy.app" ] || { echo "The download was not complete. Please run the command again."; exit 1; }

# Close a running Voizy before replacing it.
osascript -e 'quit app "Voizy"' >/dev/null 2>&1 || true
pkill -x Voizy >/dev/null 2>&1 || true
sleep 1

rm -rf "$dest/Voizy.app"
ditto "$tmp/app/Voizy.app" "$dest/Voizy.app"
xattr -dr com.apple.quarantine "$dest/Voizy.app" >/dev/null 2>&1 || true
# Only one Voizy on the Mac.
for d in /Applications "$HOME/Applications"; do
  if [ "$d" != "$dest" ] && [ -d "$d/Voizy.app" ]; then rm -rf "$d/Voizy.app"; fi
done
# An updated app is a new app to macOS: clear the old Accessibility entry so
# the new one can be switched on cleanly (it would look on but not work).
if [ "$updating" = "1" ]; then tccutil reset Accessibility com.tanzeeldevai.voizy >/dev/null 2>&1 || true; fi

echo ""
echo "Voizy is installed in $dest."
echo "It starts now: look for the wave icon in the menu bar."
echo "macOS asks once for the microphone and Accessibility (to type): allow both."
echo "Then press Control + Option + Space anywhere to talk."
open "$dest/Voizy.app"
