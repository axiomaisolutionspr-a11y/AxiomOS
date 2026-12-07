#!/usr/bin/env python3
"""AxiomAI voice — text → WAV with Kokoro-82M (Apache 2.0, runs on CPU, no cost per minute).

    pip install kokoro-onnx soundfile
    tools/avatar-voice/get_models.sh
    python3 tools/avatar-voice/kokoro_tts.py "Hola, soy Axira." salida.wav --voice ef_dora --lang es

Voices: Spanish ef_dora (female), em_alex / em_santa (male); English af_heart, af_bella, bf_emma…
Long texts are split by sentence and joined with short natural pauses.
"""
import argparse, os, re, sys, time
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

LANG = {"es": "es", "en": "en-us"}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("text"); ap.add_argument("out")
    ap.add_argument("--voice", default="ef_dora"); ap.add_argument("--lang", default="es")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--models", default=os.environ.get("KOKORO_DIR", os.path.expanduser("~/.cache/axiomai-kokoro")))
    a = ap.parse_args()
    text = open(a.text).read() if os.path.isfile(a.text) else a.text
    k = Kokoro(os.path.join(a.models, "kokoro-v1.0.int8.onnx"), os.path.join(a.models, "voices-v1.0.bin"))
    parts = [p.strip() for p in re.split(r"(?<=[.!?…])\s+", text.strip()) if p.strip()]
    out, sr, t0 = [], 24000, time.time()
    for i, p in enumerate(parts):
        audio, sr = k.create(p, voice=a.voice, speed=a.speed, lang=LANG.get(a.lang, a.lang))
        out.append(audio)
        if i < len(parts) - 1:
            out.append(np.zeros(int(sr * (0.32 if p.endswith(("?", "!")) else 0.26)), dtype=np.float32))
    audio = np.concatenate([np.zeros(int(sr * 0.15), np.float32), *out, np.zeros(int(sr * 0.3), np.float32)])
    sf.write(a.out, audio, sr)
    print(f"{a.out}: {len(audio)/sr:.1f}s de voz ({a.voice}) en {time.time()-t0:.1f}s", file=sys.stderr)

if __name__ == "__main__":
    main()
