#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ] || [ "$(sw_vers -productVersion | cut -d. -f1)" -lt 14 ]; then
  echo 'Cue desktop needs macOS 14 or later.' >&2
  exit 1
fi
if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo 'Install the Xcode Command Line Tools with xcode-select --install.' >&2
  exit 1
fi

# Reuse the same signed bundle across launches for Screen Recording permission.
app="$PWD/.local/Cue.app"
bin="$app/Contents/MacOS/Cue"
if [ -x "$bin" ] && [ "$bin" -nt desktop/AskWindow.swift ] && [ "$bin" -nt desktop/Cue.swift ] &&
   [ "$bin" -nt "$0" ] && codesign --verify "$app" 2>/dev/null; then
  exit 0
fi
mkdir -p "$app/Contents/MacOS"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.holive.cue.desktop</string>
<key>CFBundleName</key><string>Cue</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>Cue</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
xcrun swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-macos14.0" \
  desktop/AskWindow.swift desktop/Cue.swift -o "$bin"
codesign --force --sign - "$app"
