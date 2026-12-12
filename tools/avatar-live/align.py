"""Alineación forzada por letra (CTC, wav2vec2 español) + palabras de faster-whisper.

Uso: python3 align.py audio.wav salida.json [--text "texto"]
Si no se da --text, se transcribe con faster-whisper (small). Devuelve:
  {"text":..., "words":[[palabra, ini, fin],...], "chars":[[letra, ini, fin],...]}
Las letras se alinean con Viterbi sobre las probabilidades CTC (sin torchaudio).
"""
import argparse, json, re, unicodedata
import numpy as np, soundfile as sf, torch, librosa
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

ap = argparse.ArgumentParser()
ap.add_argument("audio"); ap.add_argument("out"); ap.add_argument("--text", default=None)
a = ap.parse_args()

wav, sr = sf.read(a.audio, dtype="float32")
if wav.ndim > 1: wav = wav.mean(1)
if sr != 16000: wav = librosa.resample(wav, orig_sr=sr, target_sr=16000); sr = 16000

words = []
text = a.text
from faster_whisper import WhisperModel
wm = WhisperModel("small", device="cpu", compute_type="int8")
segs, _ = wm.transcribe(wav, language="es", word_timestamps=True, initial_prompt=text or None)
for s in segs:
    for w in s.words: words.append([w.word.strip(), round(w.start, 3), round(w.end, 3)])
if not text: text = " ".join(w[0] for w in words)

name = "jonatasgrosman/wav2vec2-large-xlsr-53-spanish"
proc = Wav2Vec2Processor.from_pretrained(name); model = Wav2Vec2ForCTC.from_pretrained(name).eval()
with torch.no_grad():
    logits = model(proc(wav, sampling_rate=sr, return_tensors="pt").input_values).logits[0]
lp = torch.log_softmax(logits, -1).numpy()            # T x V, 20 ms por paso
step = len(wav) / sr / lp.shape[0]
vocab = proc.tokenizer.get_vocab(); blank = proc.tokenizer.pad_token_id

def norm(t):
    t = t.lower().replace("ñ", "\0")
    t = "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn").replace("\0", "ñ")
    return re.sub(r"[^a-zñ' ]", " ", t)
clean = re.sub(r" +", " ", norm(text)).strip()
toks, chars = [], []
for c in clean:
    if c == " ": continue
    if c in vocab: toks.append(vocab[c]); chars.append(c)
# Viterbi CTC: estados blanco/letra intercalados
S = 2 * len(toks) + 1; T = lp.shape[0]
lab = [blank if i % 2 == 0 else toks[i // 2] for i in range(S)]
NEG = -1e9
dp = np.full((T, S), NEG); bp = np.zeros((T, S), dtype=np.int32)
dp[0, 0] = lp[0, lab[0]]; dp[0, 1] = lp[0, lab[1]]
for t in range(1, T):
    prev = dp[t - 1]
    for s in range(S):
        best, arg = prev[s], s
        if s >= 1 and prev[s - 1] > best: best, arg = prev[s - 1], s - 1
        if s >= 2 and lab[s] != blank and lab[s] != lab[s - 2] and prev[s - 2] > best: best, arg = prev[s - 2], s - 2
        dp[t, s] = best + lp[t, lab[s]]; bp[t, s] = arg
s = S - 1 if dp[-1, S - 1] > dp[-1, S - 2] else S - 2
path = [0] * T
for t in range(T - 1, -1, -1): path[t] = s; s = bp[t, s]
spans = {}
for t, s in enumerate(path):
    if s % 2 == 1: spans.setdefault(s // 2, [t, t])[1] = t
out_chars = []
for i, c in enumerate(chars):
    if i in spans: out_chars.append([c, round(spans[i][0] * step, 3), round((spans[i][1] + 1) * step, 3)])
json.dump({"text": text, "words": words, "chars": out_chars}, open(a.out, "w"), ensure_ascii=False, indent=0)
print(text); print(len(out_chars), "letras alineadas de", len(chars))
