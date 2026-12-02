#!/usr/bin/env python3
"""AxiomAI — re-voice a Kokoro recording with a person's timbre (OpenVoice V2 tone-color converter, MIT, ONNX on CPU).

    python3 tools/avatar-voice/clone_voice.py base.wav referencia_persona.wav salida.wav

Words, timing and pauses stay those of the base recording (so the lip-sync alignment still holds); only the
voice color changes. Measured on Rolando: similarity to his real voice 0.85 (two halves of his own recording:
0.93; Kokoro voice before converting: 0.50). Models: tools/avatar-neural/get_models.sh. Use only with the
person's written authorization.
"""
import os, sys
import numpy as np
import soundfile as sf

DIR = os.environ.get("OPENVOICE_DIR", "/home/claude/models/openvoice/fp16")
sys.path.insert(0, DIR)
from pipeline import OpenVoiceV2  # noqa: E402

if __name__ == "__main__":
    src, ref, out = sys.argv[1:4]
    s, ssr = sf.read(src, dtype="float32", always_2d=True)
    r, rsr = sf.read(ref, dtype="float32", always_2d=True)
    vc = OpenVoiceV2(DIR, "cpu", threads=os.cpu_count() or 2)
    y, sr = vc(s.mean(1), ssr, r.mean(1), rsr, 0)
    peak = float(np.max(np.abs(y)) or 1)
    sf.write(out, (y / peak * 0.89).astype(np.float32), sr)
