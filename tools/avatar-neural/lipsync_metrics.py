#!/usr/bin/env python3
"""AxiomAI — objective lip-sync and face-stability metrics for a talking video (with its audio track).

    python3 tools/avatar-neural/lipsync_metrics.py video.mp4 [--ref fuente.mp4] [--json out.json]

All from MediaPipe Face Landmarker (Apache 2.0) + the audio, no extra models:
  - mouth opening per frame = inner-lip gap / face width; audio envelope = speech-band RMS at the video fps
  - lag_ms: offset of the best cross-correlation between mouth opening and audio (0 = in sync;
    positive = mouth late). corr: correlation at that lag (higher = mouth follows the voice).
  - cycles_per_s: open/close cycles of the mouth; syllables_per_s: peaks of the audio envelope.
    ratio > 1.3 means the mouth moves faster than the speech ("too fast").
  - pause_closed: share of silent frames (≥200 ms pauses) where the mouth is closed or nearly (higher = better).
  - jitter: mean frame-to-frame change of the opening that is not explained by the audio (lower = smoother).
  - labial_closed: with --text, share of p/b/m/v sounds (from our forced aligner) where the lips really close.
  - leak_corr: with --ref, correlation between the output mouth and the source video's own mouth (≈0 = the
    source's original speech does not leak into the new lip sync; high = the mouth follows the old recording).
  - nose_drift_px: with --ref (the source video), mean movement of the nose relative to the eyes between
    the output and the source frame (0 = nose identical to the original); eye_drift_px likewise for the eyes.
"""
import argparse, json, os, subprocess, sys
import numpy as np
import cv2

LM = os.environ.get("FACE_LANDMARKER", "/home/claude/models/mediapipe/face_landmarker.task")
UPPER_IN, LOWER_IN = [13, 82, 312], [14, 87, 317]
NOSE = [1, 4, 5, 98, 327, 195]
EYES = [33, 133, 362, 263, 159, 145, 386, 374]


def frames(video, fps, limit=0):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation", "-of", "json", video], capture_output=True, text=True)
    s = json.loads(p.stdout)["streams"][0]; w, h = s["width"], s["height"]
    if abs(int((s.get("side_data_list") or [{}])[0].get("rotation", 0) or 0)) in (90, 270): w, h = h, w
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-r", str(fps), *(["-frames:v", str(limit)] if limit else []), "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)


def landmarks(F):
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=LM), running_mode=vision.RunningMode.VIDEO, num_faces=1))
    out = []
    for i, f in enumerate(F):
        r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(f)), i * 40)
        out.append(np.array([[p.x * f.shape[1], p.y * f.shape[0]] for p in r.face_landmarks[0]], np.float32) if r.face_landmarks else None)
    return out


def audio_env(video, fps, n):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-vn", "-ac", "1", "-ar", "16000", "-af", "highpass=f=200,lowpass=f=3500", "-f", "f32le", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32)
    hop = 16000 / fps
    env = np.array([np.sqrt(np.mean(a[int(i * hop):int((i + 1) * hop)] ** 2) + 1e-12) if int(i * hop) < len(a) else 0 for i in range(n)])
    db = 20 * np.log10(env + 1e-6)
    return env, db


def peaks(x, min_gap):
    p = [i for i in range(1, len(x) - 1) if x[i] >= x[i - 1] and x[i] > x[i + 1]]
    keep, last = [], -10 ** 9
    for i in p:
        if i - last >= min_gap: keep.append(i); last = i
    return keep


def analyze(video, ref=None, fps=25, max_frames=0, text=None, lang="es"):
    F = frames(video, fps, max_frames); L = landmarks(F); n = len(F)
    ok = [x is not None for x in L]
    if sum(ok) < n * 0.8: return {"error": f"cara detectada solo en {sum(ok)}/{n} cuadros"}
    L = [x if x is not None else next(y for y in L if y is not None) for x in L]
    fw = np.array([np.linalg.norm(p[234] - p[454]) for p in L])
    opening = np.array([np.mean([np.linalg.norm(p[u] - p[l]) for u, l in zip(UPPER_IN, LOWER_IN)]) for p in L]) / fw
    env, db = audio_env(video, fps, n)
    speech = db > (np.percentile(db, 95) - 30)
    o = (opening - opening.mean()) / (opening.std() + 1e-9); e = (env - env.mean()) / (env.std() + 1e-9)
    lags = range(-8, 9)  # ±320 ms
    cc = [np.corrcoef(o[max(0, k):n + min(0, k)], e[max(0, -k):n - max(0, k)])[0, 1] for k in lags]
    cc = np.nan_to_num(np.array(cc, float), nan=-1.0)
    if env.max() <= 0: return {"error": "el video no tiene audio"}
    best = int(np.argmax(cc)); lag = list(lags)[best]
    # pauses: runs of ≥5 silent frames (200 ms)
    closed_thr = np.percentile(opening, 20) + 0.15 * (np.percentile(opening, 90) - np.percentile(opening, 20))
    sil, pause_frames = ~speech, []
    i = 0
    while i < n:
        if sil[i]:
            j = i
            while j < n and sil[j]: j += 1
            if j - i >= 5: pause_frames += list(range(i + 2, j - 1))  # skip edges (coarticulation)
            i = j
        else: i += 1
    pause_closed = float(np.mean(opening[pause_frames] <= closed_thr)) if pause_frames else None
    sm = cv2.GaussianBlur(opening.reshape(-1, 1).astype(np.float32), (1, 0), 1.0).ravel()
    dur_speech = speech.sum() / fps
    mouth_cycles = len(peaks(sm, 3)) / max(0.5, dur_speech)
    syl = len(peaks(cv2.GaussianBlur(env.reshape(-1, 1).astype(np.float32), (1, 0), 1.0).ravel() * speech, 3)) / max(0.5, dur_speech)
    jitter = float(np.mean(np.abs(np.diff(opening - sm)))) / (np.percentile(opening, 90) - np.percentile(opening, 10) + 1e-9)
    res = {"frames": n, "lag_ms": lag * 1000 // fps, "corr": round(float(cc[best]), 3), "corr_at_0": round(float(cc[8]), 3),
           "cycles_per_s": round(mouth_cycles, 2), "syllables_per_s": round(syl, 2), "speed_ratio": round(mouth_cycles / max(0.1, syl), 2),
           "pause_closed": None if pause_closed is None else round(pause_closed, 2), "jitter": round(jitter, 3),
           "opening_range": round(float(np.percentile(opening, 90) - np.percentile(opening, 10)), 4)}
    if text:  # p/b/m/v: do the lips actually close? (min opening within the sound ±1 frame at or below "closed")
        wav = video + ".tmp.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000", wav])
        al = json.loads(subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "align_phones.mjs"), wav, text, lang], capture_output=True, text=True).stdout)
        os.remove(wav)
        lab = [ph for ph in al["phones"] if ph["cls"] == "L"]
        hits = []
        for ph in lab:
            a0, a1 = max(0, int(ph["start"] / 1000 * fps) - 1), min(n - 1, int(ph["end"] / 1000 * fps) + 1)
            hits.append(bool(opening[a0:a1 + 1].min() <= closed_thr * 1.15))
        res["labials"] = len(lab); res["labial_closed"] = round(float(np.mean(hits)), 2) if hits else None
    if ref:
        R = landmarks(frames(ref, fps, 300)); m = len(R)
        order = list(range(m)) + list(range(m - 2, 0, -1))  # same forward/back cycling as the renderer
        nd, ed = [], []
        for i, p in enumerate(L):
            q = R[order[i % len(order)]]
            if q is None: continue
            # align by the eyes (similarity), then measure nose and eye drift in source pixels
            A, _ = cv2.estimateAffinePartial2D(p[EYES], q[EYES])
            if A is None: continue
            pp = (np.c_[p, np.ones(len(p))] @ A.T)
            nd.append(np.mean(np.linalg.norm(pp[NOSE] - q[NOSE], axis=1)))
            ed.append(np.mean(np.linalg.norm(pp[EYES] - q[EYES], axis=1)))
        # leak: does the mouth still follow the SOURCE video's own speech? (≈0 = no; Axira v2 measured 0.68)
        so = np.array([np.mean([np.linalg.norm(q[u] - q[l]) for u, l in zip(UPPER_IN, LOWER_IN)]) / np.linalg.norm(q[234] - q[454]) if q is not None else np.nan for q in R])
        s2 = np.array([so[order[i % len(order)]] for i in range(n)])
        okm = ~np.isnan(s2)
        res["leak_corr"] = round(float(np.corrcoef(opening[okm], s2[okm])[0, 1]), 3)
        res["nose_drift_px"] = round(float(np.mean(nd)), 2) if nd else None
        res["eye_drift_px"] = round(float(np.mean(ed)), 2) if ed else None
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--ref"); ap.add_argument("--json"); ap.add_argument("--max-frames", type=int, default=0); ap.add_argument("--text"); ap.add_argument("--lang", default="es")
    a = ap.parse_args()
    r = analyze(a.video, a.ref, max_frames=a.max_frames, text=a.text, lang=a.lang)
    r = {k: (v.item() if hasattr(v, "item") else v) for k, v in r.items()}
    print(json.dumps(r))
    if a.json: json.dump(r, open(a.json, "w"), indent=1)
