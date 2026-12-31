#!/bin/sh
# Run from the Cue checkout. No app install or change to the Live server.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  "") ;;
  --codex-only|--local|--scratch|--network) ;;
  *) echo 'Usage: sh scripts/check-ask.sh [--codex-only|--local|--scratch|--network]' >&2; exit 2 ;;
esac

find_node() {
  for candidate in "$(command -v node || true)" \
    /opt/homebrew/bin/node /usr/local/bin/node \
    /opt/homebrew/opt/node@*/bin/node /usr/local/opt/node@*/bin/node \
    "${NVM_DIR:-$HOME/.nvm}"/versions/node/*/bin/node; do
    [ -x "$candidate" ] || continue
    if "$candidate" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' 2>/dev/null; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

if [ "${1:-}" = --local ] || [ "${1:-}" = --scratch ] || [ "${1:-}" = --network ]; then
  runtime=$(find_node) || { echo 'Cue requires Node 20+.' >&2; exit 1; }
  echo "Checking local commands with $runtime ($("$runtime" -v))"
  PATH="$(dirname "$runtime"):$PATH" exec "$runtime" scripts/check-ask-local.mjs "$1"
fi

status=0
if [ "${1:-}" = --codex-only ] || [ "${CUE_CAPTURE_ONLY:-0}" != 1 ]; then
  if runtime=$(find_node); then
    echo "Checking Codex using $runtime ($("$runtime" -v)), two synthetic-image test turns."
    PATH="$(dirname "$runtime"):$PATH" "$runtime" scripts/check-ask.mjs || status=1
  else
    echo "Cue requires Node 20+. Active Node: $(node -v 2>/dev/null || echo missing)." >&2
    echo 'Activate Node 20+ and retry with sh scripts/check-ask.sh --codex-only' >&2
    status=1
  fi
fi
if [ "${1:-}" = --codex-only ]; then exit "$status"; fi

if [ "$(uname -s)" != Darwin ]; then
  echo 'The capture probe requires macOS 14 or later.' >&2
  exit 1
fi
if [ "$(sw_vers -productVersion | cut -d. -f1)" -lt 14 ]; then
  echo 'The capture probe requires macOS 14 or later.' >&2
  exit 1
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
