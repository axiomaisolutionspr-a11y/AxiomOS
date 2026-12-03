#!/usr/bin/env python3
"""AxiomAI — make a LivePortrait motion template (.pkl) as long as the audio, without the clip going back and forth,
with planned blinks and brow raises.

    python3 tools/avatar-portrait/extend_motion.py base.pkl salida.pkl --seconds 18 [--audio voz.wav] [--text "…"]
            [--blink-depth 16] [--brow 0.009] [--plan-out plan.json] [--seed 7]

Why (3-dic-2026): Axira's only usable body motion is ~5 s. Cycling a 5 s body makes the head visibly rewind
(known issue 3b). Rendering a longer body needs a longer *driving* motion — but we have no longer recording of her.

How:
  1. Motion graph (own design, the idea of Kovar, Gleicher & Pighin, "Motion Graphs", SIGGRAPH 2002): every frame
     of the base motion is a node; frame i can jump to frame j when the head pose, position and expression around
     i and j are close. A random walk over the graph that always plays FORWARD gives a motion of any length that
     never rewinds. Each jump is blended over ~0.4 s in motion space (rotation as axis-angle, the rest linear),
     so there is no pop.
  2. The base eye channel is flattened (a copied blink would repeat at every loop) and blinks are re-drawn with
     LivePortrait's own eye direction (keypoints 11/13/15/16), using a human time profile: ~3 frames closing,
     1 closed, 4–5 opening (opening is slower than closing). Depth calibrated on Axira: relative value 16 closes
     her eyes; 24+ becomes a squint/grimace (calibration frames in docs/avatar-engine/evidence/).
  3. Blinks are placed where people blink: at the end of a speech stretch / start of a pause, and otherwise
     every 3.2–5.6 s, never closer than ~2.5 s (target ~12–18/min; Rolando's real recordings: 6–14/min).
  4. Brow raises (keypoints 1/2, as LivePortrait's eyebrow control): rise 0.15 s, hold, fall 0.35 s. The script is
     split into sentences with sentences.py (abbreviations, decimals, ¿…?) and the engine's aligner says when each
     word is heard (word_times.mjs): questions lift the brows over their last ~3 words; exclamations get a
     smaller, shorter lift at their start. Without word times, questions are matched to speech stretches only
     when the counts agree; otherwise nothing is guessed.
"""
import argparse, copy, json, os, pickle, re, subprocess, sys
import numpy as np
import cv2
from scipy.ndimage import median_filter, gaussian_filter1d

LIPS = [6, 12, 14, 17, 19, 20]
EYES = [11, 13, 15, 16, 18]
BROW = [1, 2]
# blink time profile at 25 fps (fraction of full closure)
BLINK = np.array([0.35, 0.8, 1.0, 1.0, 0.8, 0.55, 0.3, 0.12])


def rotvec(R):
    v, _ = cv2.Rodrigues(np.asarray(R, np.float64).reshape(3, 3)); return v[:, 0]


def rotmat(v):
    M, _ = cv2.Rodrigues(np.asarray(v, np.float64).reshape(3, 1)); return M


def features(M):
    R0 = np.asarray(M[0]["R"])[0]
    rv = np.stack([rotvec(np.asarray(m["R"])[0] @ R0.T) for m in M]) * 57.3 / 3.0      # degrees / 3
    t = np.stack([np.asarray(m["t"])[0, :2] for m in M]) * 20.0
    keep = [j for j in range(21) if j not in LIPS + EYES]
    e = np.stack([np.asarray(m["exp"])[0, keep].ravel() for m in M]) * 60.0
    return np.hstack([rv, t, e])


def speech_segments(wav):
    try:
        import soundfile as sf, torch
        from silero_vad import load_silero_vad, get_speech_timestamps
        x, sr = sf.read(wav, dtype="float32")
        if x.ndim > 1: x = x.mean(1)
        if sr != 16000:
            import librosa; x = librosa.resample(x, orig_sr=sr, target_sr=16000)
        ts = get_speech_timestamps(torch.from_numpy(x), load_silero_vad(), sampling_rate=16000, min_silence_duration_ms=250)
        return [(s["start"] / 16000, s["end"] / 16000) for s in ts]
    except Exception as ex:  # no audio / no VAD: plan without it
        print("sin VAD:", ex); return []


def word_times(wav, text, lang):
    """When each word is heard, from the engine's own aligner (app/lib/avatar-engine/audio-align.mjs)."""
    try:
        r = subprocess.run(["node", os.path.join(os.path.dirname(__file__), "word_times.mjs"), wav, text, lang],
                           capture_output=True, text=True, timeout=120)
        return [(w["char"], w["t"] / 1000) for w in json.loads(r.stdout)["words"]]
    except Exception as ex:
        print("sin tiempos de palabras:", ex); return []


def brows_from_words(text, words, segs):
    """CS50 AI week 6 (tokenization): real sentence split + word times → brows on the words of each question."""
    sys.path.insert(0, os.path.dirname(__file__))
    from sentences import split_sentences
    out = []
    for (c0, c1, kind) in split_sentences(text):
        ws = [t for (c, t) in words if c0 <= c < c1]
        if not ws or kind == "statement": continue
        nxt = [t for (c, t) in words if c >= c1]
        end = min([e for (s, e) in segs if e >= ws[-1]] or [ws[-1] + 0.4])
        if nxt: end = min(end, nxt[0] - 0.05)
        if kind == "question":       # brows up over the last words of the question (where the intonation rises)
            t0 = ws[max(0, len(ws) - 3)]
            out.append({"t": round(max(ws[0], min(t0, end - 0.5)), 2), "dur": round(max(0.5, end - t0), 2), "why": "pregunta", "amp": 1.0})
        else:                        # exclamation: a shorter, smaller lift at its start
            out.append({"t": round(ws[0], 2), "dur": 0.5, "why": "exclamación", "amp": 0.6})
    return out


def plan(seconds, segs, text, brow_at, rng, words=None):
    blinks, brows = [], []
    for (s, e) in segs:                     # end of a speech stretch → start of the pause
        if e + 0.1 < seconds - 0.4 and all(abs(e - b) > 2.5 for b in blinks): blinks.append(e + 0.08)
    t = 1.2 + rng.uniform(0, 1.0)           # fill long gaps (also covers silent videos)
    while t < seconds - 0.4:
        if all(abs(t - b) > 2.6 for b in blinks): blinks.append(t)
        t += rng.uniform(3.2, 5.6)
    blinks = sorted(blinks)
    if text and words:
        brows = brows_from_words(text, words, segs)
    elif text and segs:
        sents = [x.strip() for x in re.split(r"(?<=[.!?¿¡])\s+", text.strip()) if x.strip()]
        if len(sents) == len(segs):
            for (s, e), x in zip(segs, sents):
                if "?" in x: brows.append({"t": max(s, e - 0.9), "dur": 0.9, "why": "pregunta", "amp": 1.0})
        else:
            print(f"cejas: {len(sents)} oraciones y {len(segs)} tramos de voz no coinciden; no se adivinan")
    for b in brow_at or []:
        brows.append({"t": b, "dur": 0.8, "why": "énfasis", "amp": 1.0})
    return blinks, brows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("base"); ap.add_argument("out")
    ap.add_argument("--seconds", type=float); ap.add_argument("--audio"); ap.add_argument("--text", default=""); ap.add_argument("--lang", default="es")
    ap.add_argument("--blink-depth", type=float, default=16.0, help="LivePortrait eye units relative to the base (calibrated on Axira: 16 closes, 24+ grimace)")
    ap.add_argument("--brow", type=float, default=0.009, help="brow lift (0.01 ≈ browInnerUp 0.5 on Axira)")
    ap.add_argument("--brow-at", type=float, nargs="*", help="extra brow raises (seconds)")
    ap.add_argument("--min-seg", type=float, default=1.6); ap.add_argument("--blend", type=int, default=10)
    ap.add_argument("--seed", type=int, default=7); ap.add_argument("--plan-out")
    a = ap.parse_args()
    rng = np.random.default_rng(a.seed)
    d = pickle.load(open(a.base, "rb")); M = d["motion"]; fps = d.get("output_fps", 25); n0 = len(M)
    segs = speech_segments(a.audio) if a.audio else []
    seconds = a.seconds or (max(e for _, e in segs) + 0.6 if segs else n0 / fps)
    N = int(round(seconds * fps))

    # --- 1. motion graph walk ------------------------------------------------------------------------------
    F = features(M); W = 3
    Fw = np.stack([F[np.clip(np.arange(i - W, i + W + 1), 0, n0 - 1)].ravel() for i in range(n0)])
    Dm = np.linalg.norm(Fw[:, None] - Fw[None], axis=2)
    minseg = int(a.min_seg * fps)
    order, cur, run, jumps = [], 0, 0, []
    while len(order) < N:
        order.append(cur); run += 1
        nxt = cur + 1
        if run >= minseg and (nxt >= n0 - a.blend or rng.random() < 0.08):
            cand = [j for j in range(0, n0 - minseg) if abs(j - cur) > fps]       # really elsewhere in the clip
            if cand:
                dist = Dm[cur, cand]; good = np.argsort(dist)[:5]
                j = cand[int(rng.choice(good))]; jumps.append((len(order), cur, j, float(Dm[cur, j]))); nxt = j; run = 0
        cur = min(nxt, n0 - 1)
    order = np.array(order[:N])
    R0 = np.asarray(M[0]["R"])[0]
    rv = np.stack([rotvec(np.asarray(M[i]["R"])[0] @ R0.T) for i in order])
    tt = np.stack([np.asarray(M[i]["t"])[0] for i in order]).astype(np.float64)
    ex = np.stack([np.asarray(M[i]["exp"])[0] for i in order]).astype(np.float64)
    sc = np.array([float(np.asarray(M[i]["scale"]).ravel()[0]) for i in order])
    # blend each jump: spread the step between the two frames over `blend` frames (smoothstep)
    for (k, _, _, _) in jumps:
        if k >= N: continue
        L = min(a.blend, N - k)
        for arr in (rv, tt, ex, sc):
            step = arr[k] - (2 * arr[k - 1] - arr[k - 2] if k >= 2 else arr[k - 1])
            ramp = 1 - (lambda x: x * x * (3 - 2 * x))(np.linspace(0, 1, L + 1)[1:])
            arr[k:k + L] -= step * ramp.reshape((-1,) + (1,) * (arr.ndim - 1))
    # --- 2. eyes: flatten the base eye channel to its slow component ----------------------------------------
    k = max(3, int(1.2 * fps) | 1)
    for j in EYES:
        ex[:, j] = median_filter(ex[:, j], size=(k, 1), mode="nearest")
    # --- 3/4. plan blinks and brows -------------------------------------------------------------------------
    words = word_times(a.audio, a.text, a.lang) if (a.audio and a.text) else []
    blinks, brows = plan(seconds, segs, a.text, a.brow_at, rng, words)
    b = -a.blink_depth
    for t in blinks:
        s0 = int(round(t * fps))
        for q, w in enumerate(BLINK):
            i = s0 + q
            if 0 < i < N:
                ex[i, 11, 1] += w * b * -0.001; ex[i, 13, 1] += w * b * 0.0003
                ex[i, 15, 1] += w * b * -0.001; ex[i, 16, 1] += w * b * 0.0003
    env = np.zeros(N)
    for br in brows:
        s0, s1 = int(br["t"] * fps), int((br["t"] + br["dur"]) * fps)
        up, down = int(0.15 * fps), int(0.35 * fps)
        for i in range(max(1, s0), min(N, s1 + down)):
            if i < s0 + up: v = (i - s0) / up
            elif i <= s1: v = 1.0
            else: v = 1 - (i - s1) / down
            env[i] = max(env[i], np.clip(v, 0, 1) * br.get("amp", 1.0))
    env = gaussian_filter1d(env, 1.0)
    ex[:, 1, 1] += env * a.brow; ex[:, 2, 1] -= env * a.brow

    out = []
    for i in range(N):
        m = copy.deepcopy(M[order[i]])
        m["R"] = (rotmat(rv[i]) @ R0)[None].astype(np.float32)
        m["t"] = tt[i][None].astype(np.float32); m["exp"] = ex[i][None].astype(np.float32)
        m["scale"] = np.full_like(np.asarray(M[order[i]]["scale"]), sc[i], dtype=np.float32)
        out.append(m)
    out[0] = copy.deepcopy(M[0])          # LivePortrait's relative motion uses the first frame as reference
    d2 = dict(d); d2.update(motion=out, n_frames=N,
                            c_eyes_lst=[d["c_eyes_lst"][0]] * N, c_lip_lst=[d["c_lip_lst"][0]] * N)
    pickle.dump(d2, open(a.out, "wb"))
    rewinds = int(np.sum(np.diff(order) < 0))   # cuts to an earlier part (blended), never reverse playback
    vel = np.linalg.norm(np.diff(rv, axis=0), axis=1) * 57.3 * fps
    info = {"seconds": round(N / fps, 2), "frames": N, "base_frames": n0, "jumps": len(jumps), "jump_frames": [int(j[0]) for j in jumps],
            "jump_cost_mean": round(float(np.mean([j[3] for j in jumps])), 3) if jumps else 0,
            "played_backward_frames": 0, "jumps_to_earlier_part": rewinds,
            "head_speed_deg_s_p99": round(float(np.percentile(vel, 99)), 1), "blinks_s": [round(x, 2) for x in blinks], "blinks_per_min": round(len(blinks) / seconds * 60, 1),
            "brows": brows, "speech_segments_s": [[round(s, 2), round(e, 2)] for s, e in segs]}
    if a.plan_out: json.dump(info, open(a.plan_out, "w"), ensure_ascii=False, indent=1)
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
