#!/usr/bin/env python3
"""Spanish (incl. Puerto Rican) letter→phone→viseme alignment and lip-closure checks. CPU only.

    python3 render/qa/phonemes.py VOICE.wav --text "Hola, soy Axira..." [--frames qa_out/frames.csv] [--out DIR]

1. Forced alignment: wav2vec2 CTC model fine-tuned on Spanish (jonatasgrosman/wav2vec2-large-xlsr-53-spanish,
   Apache-2.0) gives per-20 ms character posteriors; a CTC Viterbi pass aligns the known transcript to them.
   We align the transcript we already know (the script she read), so this is alignment, not recognition.
2. Letters → phones with Spanish rules (silent h, qu/gu, c/z before e/i, ll/y, ch, rr, x) and → visemes.
   Allophony that matters for lips: /b/ (b and v) is a stop [b] after a pause or after m/n — lips close — and an
   approximant [β] elsewhere — lips approach but need not close. /p/ and /m/ always close. In Puerto Rican
   Spanish syllable-final s is often aspirated or dropped and final r/l may alternate, so those carry no lip target.
3. With frames.csv from audit.py, every phone that needs a full lip closure is checked against the measured
   inner-lip gap; [β] is checked for a narrowing relative to its neighbours.
"""
import argparse, csv, json, os, re, unicodedata
import numpy as np

MODEL_ID = "jonatasgrosman/wav2vec2-large-xlsr-53-spanish"
CLOSE_GAP = 0.05          # gap / mouth width at or below which lips count as closed (calibrated on audit data)
TOL_S = 0.04              # one 25-fps frame of tolerance on each side

VISEME = {  # phone → (viseme class, lip target)
    "p": ("PBM", "close"), "b": ("PBM", "close"), "m": ("PBM", "close"), "β": ("PBM_soft", "narrow"),
    "f": ("FV", "labiodental"), "a": ("A", "open"), "e": ("E", "mid"), "i": ("I", "spread"), "j": ("I", "spread"),
    "o": ("O", "round"), "u": ("U", "round_narrow"), "w": ("U", "round_narrow"),
    "s": ("S", "teeth"), "θ": ("S", "teeth"), "h": ("REST", None), "tʃ": ("CH", "protrude"), "ʝ": ("CH", "protrude"),
    "t": ("TDN", None), "d": ("TDN", None), "n": ("TDN", None), "l": ("L", None), "r": ("R", None), "ɾ": ("R", None),
    "k": ("KG", None), "g": ("KG", None), "x": ("KG", None), "ɲ": ("TDN", None),
}


def norm_text(t):
    t = t.lower().replace("axiomai", "axiom ei ai")  # brand is said "Axiom A I"
    t = re.sub(r"[^a-záéíóúüñ ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def letters_to_phones(word):
    """returns list of (phone, letter_index_start, letter_index_end) — a small rule-based G2P for Spanish"""
    out, i, w = [], 0, word
    strip = lambda c: unicodedata.normalize("NFD", c)[0]
    while i < len(w):
        c, n2 = strip(w[i]), w[i:i + 2]
        if n2 in ("ch",): out.append(("tʃ", i, i + 2)); i += 2; continue
        if n2 in ("ll",): out.append(("ʝ", i, i + 2)); i += 2; continue
        if n2 in ("rr",): out.append(("r", i, i + 2)); i += 2; continue
        if n2 in ("qu",): out.append(("k", i, i + 2)); i += 2; continue
        if n2 in ("gu",) and i + 2 < len(w) and strip(w[i + 2]) in "ei": out.append(("g", i, i + 2)); i += 2; continue
        if c == "h": i += 1; continue                       # silent
        if c == "c": out.append(("s" if i + 1 < len(w) and strip(w[i + 1]) in "ei" else "k", i, i + 1)); i += 1; continue
        if c == "z": out.append(("s", i, i + 1)); i += 1; continue   # seseo (Caribbean)
        if c == "g": out.append(("x" if i + 1 < len(w) and strip(w[i + 1]) in "ei" else "g", i, i + 1)); i += 1; continue
        if c == "j": out.append(("x", i, i + 1)); i += 1; continue
        if c == "x": out.append(("k", i, i + 1)); out.append(("s", i, i + 1)); i += 1; continue
        if c == "y": out.append(("i" if i == len(w) - 1 else "ʝ", i, i + 1)); i += 1; continue
        if c in "bv": out.append(("b", i, i + 1)); i += 1; continue
        if c == "ñ": out.append(("ɲ", i, i + 1)); i += 1; continue
        if c == "r": out.append(("r" if i == 0 else "ɾ", i, i + 1)); i += 1; continue
        if c in "aeiouptdkmnlfs": out.append((c, i, i + 1)); i += 1; continue
        i += 1
    return out


def ctc_align(emission, tokens, blank=0):
    """Viterbi CTC forced alignment. emission: (T, C) log-probs. returns list of (token_index, t_start, t_end)."""
    T, S = emission.shape[0], 2 * len(tokens) + 1
    ext = [blank if s % 2 == 0 else tokens[s // 2] for s in range(S)]
    dp = np.full((T, S), -np.inf); bp = np.zeros((T, S), int)
    dp[0, 0] = emission[0, blank]; dp[0, 1] = emission[0, ext[1]]
    for t in range(1, T):
        for s in range(S):
            cands = [(dp[t - 1, s], s)]
            if s >= 1: cands.append((dp[t - 1, s - 1], s - 1))
            if s >= 2 and ext[s] != blank and ext[s] != ext[s - 2]: cands.append((dp[t - 1, s - 2], s - 2))
            v, b = max(cands)
            dp[t, s] = v + emission[t, ext[s]]; bp[t, s] = b
    s = S - 1 if dp[T - 1, S - 1] > dp[T - 1, S - 2] else S - 2
    path = [s]
    for t in range(T - 1, 0, -1): s = bp[t, s]; path.append(s)
    path = path[::-1]
    spans = {}
    for t, s in enumerate(path):
        if s % 2 == 1: spans.setdefault(s // 2, [t, t])[1] = t
    return [(k, v[0], v[1] + 1) for k, v in sorted(spans.items())]


def align(voice, text):
    import torch, librosa
    from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
    proc = Wav2Vec2Processor.from_pretrained(MODEL_ID); model = Wav2Vec2ForCTC.from_pretrained(MODEL_ID).eval()
    a, sr = librosa.load(voice, sr=16000, mono=True)
    with torch.no_grad():
        logits = model(proc(a, sampling_rate=16000, return_tensors="pt").input_values).logits[0]
    em = torch.log_softmax(logits, -1).numpy()
    sec_per_step = len(a) / 16000 / em.shape[0]
    vocab = proc.tokenizer.get_vocab(); blank = vocab.get("<pad>", 0)
    words = norm_text(text).split()
    chars, owner = [], []
    for wi, w in enumerate(words):
        for li, ch in enumerate(w):
            if ch in vocab: chars.append(vocab[ch]); owner.append((wi, li))
        if wi < len(words) - 1: chars.append(vocab["|"]); owner.append((wi, -1))
    spans = ctc_align(em, chars, blank)
    letter_t = {}
    for k, t0, t1 in spans:
        wi, li = owner[k]
        if li >= 0: letter_t[(wi, li)] = (t0 * sec_per_step, t1 * sec_per_step)
    phones = []
    for wi, w in enumerate(words):
        for ph, l0, l1 in letters_to_phones(w):
            ts = [letter_t[(wi, l)] for l in range(l0, l1) if (wi, l) in letter_t]
            if not ts: continue
            phones.append({"word": w, "phone": ph, "start": round(min(x[0] for x in ts), 3), "end": round(max(x[1] for x in ts), 3)})
    # /b/ allophony: stop after pause (>150 ms gap or word start after silence) or after m/n, else approximant
    for i, p in enumerate(phones):
        if p["phone"] != "b": continue
        prev = phones[i - 1] if i else None
        after_pause = prev is None or p["start"] - prev["end"] > 0.15
        if not (after_pause or prev["phone"] in ("m", "n")): p["phone"] = "β"
    for p in phones:
        p["viseme"], p["lip_target"] = VISEME.get(p["phone"], ("OTHER", None))
    return phones


def check_lips(phones, frames_csv):
    rows = list(csv.DictReader(open(frames_csv)))
    t = np.array([float(r["t"]) for r in rows]); gap = np.array([float(r["gap"] or "nan") for r in rows])
    fps = 1 / np.median(np.diff(t)); results = []
    for i, p in enumerate(phones):
        if p["lip_target"] not in ("close", "narrow"): continue
        sel = (t >= p["start"] - TOL_S) & (t <= p["end"] + TOL_S)
        if not sel.any(): sel = np.abs(t - (p["start"] + p["end"]) / 2) < 1 / fps
        g = float(np.nanmin(gap[sel]))
        r = {k: p[k] for k in ("word", "phone", "start", "end")}; r["min_gap"] = round(g, 3)
        if p["lip_target"] == "close":
            r["ok"] = g <= CLOSE_GAP
        else:  # approximant: lips should narrow relative to the vowels around it
            ctx = (t >= p["start"] - 0.15) & (t <= p["end"] + 0.15)
            r["context_max"] = round(float(np.nanmax(gap[ctx])), 3); r["ok"] = g <= 0.75 * float(np.nanmax(gap[ctx]))
        results.append(r)
    closes = [r for r in results if r["phone"] in ("p", "b", "m")]
    summary = {"bilabial_total": len(closes), "bilabial_closed": sum(r["ok"] for r in closes),
               "approximant_total": len(results) - len(closes),
               "approximant_narrowed": sum(r["ok"] for r in results if r["phone"] == "β"),
               "close_gap_threshold": CLOSE_GAP}
    return results, summary


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("voice"); ap.add_argument("--text", required=True)
    ap.add_argument("--frames"); ap.add_argument("--out", default="qa_out"); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    ph = align(a.voice, a.text)
    json.dump(ph, open(os.path.join(a.out, "phones.json"), "w"), ensure_ascii=False, indent=1)
    print(len(ph), "phones aligned")
    if a.frames:
        res, summ = check_lips(ph, a.frames)
        json.dump({"summary": summ, "checks": res}, open(os.path.join(a.out, "lip_checks.json"), "w"), ensure_ascii=False, indent=1)
        print(json.dumps(summ)); [print(" ", r) for r in res]
