#!/usr/bin/env bash
# Downloads the Kokoro-82M voice model (Apache 2.0) used by kokoro_tts.py. ~120 MB, not committed.
set -euo pipefail
DIR="${KOKORO_DIR:-$HOME/.cache/axiomai-kokoro}"
mkdir -p "$DIR"
BASE=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
for f in kokoro-v1.0.int8.onnx voices-v1.0.bin; do
  [ -s "$DIR/$f" ] || curl -sSfL -o "$DIR/$f" "$BASE/$f"
done
echo "$DIR"
