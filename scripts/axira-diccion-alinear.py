"""Mide la dicción real de Axira sonido por sonido.

Alinea cada letra de su grabación de dicción con el audio (alineación forzada CTC con
wav2vec2-large-xlsr-53-spanish, licencia Apache 2.0, todo local) y saca cuánto dura cada tipo de sonido.
Esas duraciones alimentan TIMING_ES en app/lib/axira-visemes.mjs.

Uso:
  python3 scripts/axira-diccion-alinear.py audio16k.wav transcripcion.json salida.json [--desde 125 --hasta 320]

transcripcion.json: lista de segmentos {start, end, text, words:[[ini, fin, palabra, prob], ...]}
(faster-whisper con word_timestamps). Solo se usan los segmentos con todas las palabras bien reconocidas.
"""
import argparse, json, re, unicodedata
import numpy as np, soundfile as sf, torch
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

ap = argparse.ArgumentParser()
ap.add_argument("audio"); ap.add_argument("trans"); ap.add_argument("out")
ap.add_argument("--desde", type=float, default=125); ap.add_argument("--hasta", type=float, default=320)
ap.add_argument("--prob", type=float, default=0.75)
a = ap.parse_args()

MODEL = "jonatasgrosman/wav2vec2-large-xlsr-53-spanish"
proc = Wav2Vec2Processor.from_pretrained(MODEL)
model = Wav2Vec2ForCTC.from_pretrained(MODEL).eval()
vocab = proc.tokenizer.get_vocab()
BLANK = vocab["<pad>"]; SEP = vocab["|"]

x, sr = sf.read(a.audio, dtype="float32")
assert sr == 16000
segs = json.load(open(a.trans))

def norm(t):
    t = t.lower().replace("’", "'")
    t = "".join(c for c in t if c in vocab or c == " ")
    return re.sub(r"\s+", " ", t).strip()

def viterbi(logp, toks):
    """CTC forzado: mejor camino por la secuencia blank,t1,blank,t2,...; devuelve el primer cuadro de cada token."""
    T = logp.shape[0]; S = 2 * len(toks) + 1
    ext = [BLANK if s % 2 == 0 else toks[s // 2] for s in range(S)]
    D = np.full((T, S), -np.inf); B = np.zeros((T, S), np.int8)
    D[0, 0] = logp[0, ext[0]]; D[0, 1] = logp[0, ext[1]]
    for t in range(1, T):
        for s in range(S):
            best, arg = D[t - 1, s], 0
            if s >= 1 and D[t - 1, s - 1] > best: best, arg = D[t - 1, s - 1], 1
            if s >= 2 and ext[s] != BLANK and ext[s] != ext[s - 2] and D[t - 1, s - 2] > best: best, arg = D[t - 1, s - 2], 2
            D[t, s] = best + logp[t, ext[s]]; B[t, s] = arg
    s = S - 1 if D[-1, S - 1] >= D[-1, S - 2] else S - 2
    path = [0] * T
    for t in range(T - 1, -1, -1):
        path[t] = s; s -= B[t, s]
    first = {}
    for t, s in enumerate(path):
        if s % 2 == 1 and s // 2 not in first: first[s // 2] = t
    return first, float(D[-1].max())

out = []
for g in segs:
    if not (a.desde <= g["start"] < a.hasta): continue
    if any(w[3] < a.prob for w in g["words"]): continue
    text = norm(g["text"])
    if len(text) < 8: continue
    i0, i1 = int(max(0, g["start"] - 0.15) * sr), int((g["end"] + 0.15) * sr)
    chunk = x[i0:i1]
    with torch.no_grad():
        inp = proc(chunk, sampling_rate=sr, return_tensors="pt")
        logp = torch.log_softmax(model(inp.input_values).logits[0], -1).numpy()
    toks = [SEP if c == " " else vocab[c] for c in text]
    first, score = viterbi(logp, toks)
    if len(first) < len(toks): continue
    fr = chunk.shape[0] / sr / logp.shape[0]  # segundos por cuadro (~0.02)
    starts = [first[k] * fr for k in range(len(toks))]
    end_t = max(starts[-1] + 0.12, (np.nonzero(logp.argmax(1) != BLANK)[0].max() + 1) * fr)
    chars = [{"c": text[k], "t": round(starts[k], 3), "d": round((starts[k + 1] if k + 1 < len(toks) else end_t) - starts[k], 3)}
             for k in range(len(toks))]
    out.append({"text": text, "offset": round(i0 / sr, 3), "score": round(score / logp.shape[0], 3), "chars": chars})
    print(f"{g['start']:6.1f}  {text[:70]}")
json.dump(out, open(a.out, "w"), ensure_ascii=False)
print("frases alineadas:", len(out))
