#!/bin/sh
# Run from the Cue checkout. No app install or change to the Live server.
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ]; then
  echo 'The capture probe requires macOS 14 or later.' >&2
  exit 1
fi
if [ "$(sw_vers -productVersion | cut -d. -f1)" -lt 14 ]; then
  echo 'The capture probe requires macOS 14 or later.' >&2
  exit 1
fi
status=0
  if [ "${CUE_CAPTURE_ONLY:-0}" != 1 ]; then
  echo 'Checking Codex with a synthetic image (two subscription turns).'
if ! node scripts/check-ask.mjs; then status=1; fi
fi
echo 'Starting independent local capture test.'
app="$PWD/.local/Cue Test.app"
bin="$app/Contents/MacOS"
mkdir -p "$bin"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.holive.cue.captureprobe</string>
<key>CFBundleName</key><string>Cue Test</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>CueTest</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
if [ ! -x "$bin/CueTest" ] || [ scripts/AskCaptureProbe.swift -nt "$bin/CueTest" ] ||
   ! codesign --verify "$app" 2>/dev/null; then
  xcrun swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-macos14.0" \
    scripts/AskCaptureProbe.swift -o "$bin/CueTest"
  codesign --force --sign - "$app"
fi
echo 'Click Cue Test → Capture Screen. Inspect all four edges and check that the dropdown is absent.'
echo 'Use Quit Test to finish. If asked to restart, rerun with CUE_CAPTURE_ONLY=1 sh scripts/check-ask.sh.'
open -W "$app"
exit "$status"
