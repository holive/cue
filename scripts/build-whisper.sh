#!/bin/sh
set -eu
prefix=$(brew --prefix)
lib="$prefix/opt/whisper.cpp/lib"
mkdir -p .local
c++ -std=c++17 -O2 whisper-worker.cpp -I"$prefix/include" -L"$lib" -Wl,-rpath,"$lib" -DGGML_DIR=\""$prefix/opt/ggml/libexec"\" -L"$prefix/lib" -lggml -lwhisper -o .local/cue-whisper
