#!/usr/bin/env python3
"""Genera la voz de prueba del demo de Axira 2 (docs/axira-voz/audio/) con Piper, frase por frase.

Voz: es_MX «claude» (calidad high) de rhasspy/piper-voices en Hugging Face. Corre local, sin clave ni costo.
  pip install piper-tts
  descargar es_MX-claude-high.onnx y .onnx.json de huggingface.co/rhasspy/piper-voices (es/es_MX/claude/high)
  python3 generar_voz_demo.py /ruta/es_MX-claude-high.onnx salida/

Salida: frase_N.wav, voz_demo_axira2.wav (todas con 0.35 s entre frases, 48 kHz) y frases.json con el inicio
y la duración de la voz de cada frase (sin el silencio de los bordes), que usa grabar_cara_hablando.py.
"""
import json, subprocess, sys, wave, pathlib
import numpy as np
from piper import PiperVoice

MODEL, OUT = sys.argv[1], pathlib.Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
FRASES = ["Hola, soy Axira, tu asistente de AxiomAI.", "Hoy te escribieron dos clientes nuevos por WhatsApp.",
          "¿Quieres que te los lea, o prefieres que los llame?"]
voice = PiperVoice.load(MODEL)
plan, t = [], 0.0
for i, s in enumerate(FRASES):
    fn = OUT / f"frase_{i + 1}.wav"
    with wave.open(str(fn), "wb") as w:
        voice.synthesize_wav(s, w)
    with wave.open(str(fn)) as w:
        sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)
    dur = len(a) / sr
    e = np.convolve(np.abs(a), np.ones(int(sr * 0.02)) / int(sr * 0.02), "same"); th = e.max() * 0.06
    on, off = np.argmax(e > th) / sr, (len(e) - np.argmax(e[::-1] > th)) / sr
    plan.append({"text": s, "file": fn.name, "start": round(t, 3), "at": round(t + on, 3), "ms": round((off - on) * 1000)})
    t += dur + 0.35
json.dump(plan, open(OUT / "frases.json", "w"), ensure_ascii=False, indent=1)
ins = sum((["-i", str(OUT / p["file"])] for p in plan), [])
flt = "".join(f"[{i}]adelay={int(p['start'] * 1000)}|{int(p['start'] * 1000)}[a{i}];" for i, p in enumerate(plan))
flt += "".join(f"[a{i}]" for i in range(len(plan))) + f"amix=inputs={len(plan)}:normalize=0[out]"
subprocess.run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", flt, "-map", "[out]", "-ar", "48000", str(OUT / "voz_demo_axira2.wav")], check=True)
print(json.dumps(plan, ensure_ascii=False))
