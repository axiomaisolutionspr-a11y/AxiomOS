#!/usr/bin/env bash
# Builds AxiomAI's self-hosted natural voice for the browser into public/voice/ (no third-party CDN):
#   - Kokoro-82M int8 model (Apache 2.0) split in parts ≤ 16 MB, voices ef_dora (es) / af_heart (en), vocab
#   - onnxruntime-web 1.x (MIT) WebGPU+WASM runtime, its .wasm split in parts ≤ 16 MB
#   - manifest.json with sizes and sha256 (the worker verifies and caches them)
# Usage: KOKORO_DIR=~/.cache/axiomai-kokoro tools/avatar-voice/build_web_assets.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
KDIR="${KOKORO_DIR:-$HOME/.cache/axiomai-kokoro}"
OUT="$ROOT/public/voice"
ORTV="${ORT_VERSION:-1.31.1}"
[ -s "$KDIR/kokoro-v1.0.int8.onnx" ] || KOKORO_DIR="$KDIR" "$ROOT/tools/avatar-voice/get_models.sh" >/dev/null
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
(cd "$TMP" && npm pack "onnxruntime-web@$ORTV" --silent >/dev/null && tar xzf onnxruntime-web-*.tgz)
DIST="$TMP/package/dist"
rm -rf "$OUT/ort" "$OUT/kokoro" "$OUT/manifest.json"; mkdir -p "$OUT/ort" "$OUT/kokoro"  # keeps kokoro-worker.mjs
cp "$DIST/ort.webgpu.min.mjs" "$DIST/ort-wasm-simd-threaded.asyncify.mjs" "$OUT/ort/"
split -b 16000000 -d -a 2 "$DIST/ort-wasm-simd-threaded.asyncify.wasm" "$OUT/ort/ort-asyncify.wasm.part"
split -b 16000000 -d -a 2 "$KDIR/kokoro-v1.0.int8.onnx" "$OUT/kokoro/model.onnx.part"
python3 - "$KDIR" "$OUT" "$ORTV" <<'PY'
import sys, json, hashlib, os, glob, numpy as np, kokoro_onnx
kdir, out, ortv = sys.argv[1:4]
v = np.load(os.path.join(kdir, "voices-v1.0.bin"))
for n in ["ef_dora", "af_heart"]:
    v[n].astype("<f4").tofile(os.path.join(out, "kokoro", n + ".bin"))
cfg = json.load(open(os.path.join(os.path.dirname(kokoro_onnx.__file__), "config.json")))
json.dump(cfg["vocab"], open(os.path.join(out, "kokoro", "vocab.json"), "w"), ensure_ascii=False)
def sha(p): return hashlib.sha256(open(p, "rb").read()).hexdigest()
def parts(pattern): return [{"url": "/voice/" + os.path.relpath(p, out), "bytes": os.path.getsize(p)} for p in sorted(glob.glob(os.path.join(out, pattern)))]
model = parts("kokoro/model.onnx.part*"); wasm = parts("ort/ort-asyncify.wasm.part*")
whole = lambda ps: hashlib.sha256(b"".join(open(os.path.join(out, p["url"][7:]), "rb").read() for p in ps)).hexdigest()
m = {"version": "kokoro-v1.0-int8+ort-" + ortv, "license": "Kokoro-82M Apache-2.0; onnxruntime-web MIT",
     "model": {"parts": model, "sha256": whole(model)}, "wasm": {"parts": wasm, "sha256": whole(wasm)},
     "ort": "/voice/ort/ort.webgpu.min.mjs", "ortDir": "/voice/ort/", "vocab": "/voice/kokoro/vocab.json",
     "voices": {"ef_dora": "/voice/kokoro/ef_dora.bin", "af_heart": "/voice/kokoro/af_heart.bin"}, "sampleRate": 24000}
json.dump(m, open(os.path.join(out, "manifest.json"), "w"), indent=1)
print("total MB:", round(sum(p["bytes"] for p in model + wasm) / 1e6, 1))
PY
ls -la "$OUT" "$OUT/ort" "$OUT/kokoro"
