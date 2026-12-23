#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p models
name=ggml-medium-q5_0.bin
sha=19fea4b380c3a618ec4723c3eef2eb785ffba0d0538cf43f8f235e7b3b34220f
verify() {
  printf '%s  %s\n' "$sha" "$1" | shasum -a 256 -c -
}
if [ -f "models/$name" ] && verify "models/$name"; then
  exit 0
fi
tmp=$(mktemp "models/$name.XXXXXX")
trap 'rm -f "$tmp"' EXIT
curl -fL "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$name" -o "$tmp"
verify "$tmp"
mv "$tmp" "models/$name"
echo "Installed models/$name"
