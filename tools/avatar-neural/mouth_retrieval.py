#!/usr/bin/env python3
"""AxiomAI — sharp, real mouths by retrieval ("Video Rewrite" style) on top of a MuseTalk result.

    python3 tools/avatar-neural/mouth_retrieval.py --driven musetalk_out.mp4 --library fuente.mp4 [--library otro.mp4]
            --out salida.mp4 [--debug panel.mp4]

Why: MuseTalk draws the lower face at 256 px. On a 1080×1920 video that patch is visibly softer than the
real skin (audit: blur_ratio 1.1 while speaking vs 2.0 on a real face) — the "blurry circle" around the mouth.
And in pauses the closed reference switched between different real frames, so the lips twitched in silence.

How (public technique, Bregler et al. "Video Rewrite", SIGGRAPH 1997; Suwajanakorn et al. "Synthesizing
Obama", SIGGRAPH 2017 — candidate-frame retrieval of the mouth region):
  1. MuseTalk keeps doing what it is good at: deciding the SHAPE of the mouth for each instant of the audio.
  2. We measure that shape (MediaPipe landmarks, in a face-normalised frame) and look up, among the REAL
     frames of the person's own recordings (the library), the frame whose lips/jaw have the closest shape
     and a similar head pose.
  3. A Viterbi pass picks the sequence: it prefers consecutive library frames (real motion between them) and
     penalises jumps; in silences jumps cost much more, so the mouth holds ONE real resting frame.
  4. The chosen real lower face is aligned to the current head (similarity warp on stable points: eyes,
     nose) and blended in with an anatomical mask (jaw contour + line under the nose — the nose is never
     touched), with a low-frequency light correction.
Result: real lips, teeth, beard and skin at full resolution; no generated texture is left in the frame.
Limits: it can only show mouth shapes that exist in the library (record 1–2 min of varied speech), and
the library pose should be close to the body video's pose (same session is best).
"""
import argparse, json, os, subprocess, sys
import numpy as np
import cv2

HERE = os.path.dirname(os.path.abspath(__file__))
LM = os.environ.get("FACE_LANDMARKER", "/home/claude/models/mediapipe/face_landmarker.task")
FPS = 25
JAW = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454]
UNDER_NOSE = [454, 352, 425, 280, 2, 50, 205, 123, 234]
LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
CHIN = [152, 148, 377, 176, 400, 149, 378]
OPEN_W = 4.0
STAB = [33, 133, 362, 263, 168, 6, 197, 195, 5, 4, 1, 234, 454]


def probe(video):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,duration:stream_side_data=rotation:format=duration",
                        "-of", "json", video], capture_output=True, text=True)
    j = json.loads(p.stdout); v = next(s for s in j["streams"] if s["codec_type"] == "video")
    w, h = int(v["width"]), int(v["height"])
    if abs(int((v.get("side_data_list") or [{}])[0].get("rotation", 0) or 0)) in (90, 270): w, h = h, w
    a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    return w, h, (float(a["duration"]) if a and a.get("duration") else None), float(j["format"]["duration"])


def stream(video, w, h):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-r", str(FPS), "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(w * h * 3)
        if len(b) < w * h * 3: break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    p.wait()


def detector():
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    d = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=LM),
                                                                              running_mode=vision.RunningMode.VIDEO, num_faces=1))
    t = [0]
    def run(bgr):
        r = d.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)), t[0]); t[0] += 40
        if not r.face_landmarks: return None
        return np.array([[q.x * bgr.shape[1], q.y * bgr.shape[0]] for q in r.face_landmarks[0]], np.float32)
    return run


def to_canon(P, template):
    M, _ = cv2.estimateAffinePartial2D(P[STAB], template[STAB], method=cv2.LMEDS)
    return np.c_[P, np.ones(len(P))] @ M.T


def descriptor(P, template, fw0, cal=None):
    """cal = (gain, bias) learned by calibrate_articulation.py: maps the generated (MuseTalk) mouth opening to
    the person's real opening scale. Applied to the driven mouth only, never to the library."""
    C = to_canon(P, template) / fw0
    lc = C[[61, 291]].mean(0)
    gap = np.mean([np.linalg.norm(C[u] - C[l]) for u, l in [(13, 14), (82, 87), (312, 317)]])
    if cal is not None and cal != (1.0, 0.0):
        g, b = cal; new = max(0.0, g * gap + b); k = new / gap if gap > 1e-4 else 1.0
        C = C.copy()
        low = LIPS_IN[1:10] + LIPS_OUT[1:10]            # lower lip (inner + outer) follows the jaw opening
        C[low, 1] = lc[1] + (C[low, 1] - lc[1]) * k
        C[CHIN, 1] = lc[1] + (C[CHIN, 1] - lc[1]) * (1 + (k - 1) * 0.5)
        gap = new
    lips = np.r_[C[LIPS_OUT], C[LIPS_IN]]
    wid = np.linalg.norm(C[61] - C[291])
    # the opening (closed for p/b/m!) and the width matter most to the eye: weighted much higher than the outline
    return np.r_[(lips - lc).ravel(), 0.6 * (C[CHIN] - lc).ravel(), 0.6 * (lc - C[1]).ravel(), [gap * OPEN_W] * 8, [wid * 2.0] * 4]


def pose_of(P):
    fw = np.linalg.norm(P[234] - P[454]); em = P[[33, 263]].mean(0)
    return np.array([(P[1, 0] - P[[234, 454], 0].mean()) / fw, (P[1, 1] - em[1]) / fw, np.arctan2(P[263, 1] - P[33, 1], P[263, 0] - P[33, 0])])


def speech_mask(video, n):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32).copy(); sp = np.zeros(n, bool)
    try:
        import torch
        from silero_vad import load_silero_vad, get_speech_timestamps
        for s in get_speech_timestamps(torch.from_numpy(a), load_silero_vad(), return_seconds=True, min_silence_duration_ms=150):
            sp[int(s["start"] * FPS):int(np.ceil(s["end"] * FPS))] = True
    except Exception:
        hop = 16000 // FPS
        db = np.array([20 * np.log10(np.sqrt(np.mean(a[i * hop:(i + 1) * hop] ** 2) + 1e-12)) for i in range(n)])
        sp = db > np.percentile(db, 95) - 32
    return sp


def library_landmarks(path, det_factory=None):
    """MediaPipe landmarks of every frame of a library video, cached in ~/.cache/axiomai-neural."""
    import hashlib
    w, h, _, _ = probe(path)
    key = hashlib.sha1(f"{os.path.abspath(path)}|{os.path.getsize(path)}|{os.path.getmtime(path)}|lm1".encode()).hexdigest()[:16]
    cpath = os.path.expanduser(f"~/.cache/axiomai-neural/lib_{key}.npy")
    if os.path.exists(cpath): return list(np.load(cpath, allow_pickle=True)), w, h
    d = (det_factory or detector)(); got = [d(f) for f in stream(path, w, h)]
    os.makedirs(os.path.dirname(cpath), exist_ok=True); arr = np.empty(len(got), object); arr[:] = got; np.save(cpath, arr, allow_pickle=True)
    return got, w, h


def lower_mask(shape, P, fw, grow=0.0):
    poly = P[JAW + UNDER_NOSE].copy()
    if grow:
        c = P[[61, 291]].mean(0); low = np.array([i < len(JAW) and JAW[i] not in (234, 454) for i in range(len(poly))])
        poly[low] = c + (poly[low] - c) * (1 + grow)
    m = np.zeros(shape[:2], np.float32); cv2.fillPoly(m, [poly.astype(np.int32)], 1.0)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--driven", required=True, help="MuseTalk result (same body video, new mouth shapes)")
    ap.add_argument("--library", action="append", required=True, help="real recordings of the same person (repeatable)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--switch", type=float, default=0.03, help="cost of jumping to a non-consecutive library frame")
    ap.add_argument("--silence-switch", type=float, default=4.0, help="multiplier of --switch inside silences")
    ap.add_argument("--pose-w", type=float, default=1.5)
    ap.add_argument("--open-w", type=float, default=4.0, help="weight of the lip opening in the shape match")
    ap.add_argument("--open-gain", type=float, default=1.0, help="from calibrate_articulation.py")
    ap.add_argument("--open-bias", type=float, default=0.0)
    ap.add_argument("--topk", type=int, default=60)
    ap.add_argument("--text", help="script of the audio: p/b/m (and silences) then prefer real CLOSED library frames")
    ap.add_argument("--lang", default="es")
    ap.add_argument("--max-shape-err", type=float, default=0.06,
                    help="if the library cannot match the mouth shapes this well, keep the MuseTalk video (Axira's 5.6 s source: 0.13)")
    ap.add_argument("--debug", help="optional side-by-side panel (MuseTalk | retrieval)")
    a = ap.parse_args()
    global OPEN_W; OPEN_W = a.open_w
    det = detector()

    # 1) library: real frames, crops around the lower face + landmarks
    lib_crop, lib_off, lib_P, lib_vid = [], [], [], []
    template = None
    import hashlib
    for vi, path in enumerate(a.library):
        w, h, _, _ = probe(path)
        key = hashlib.sha1(f"{os.path.abspath(path)}|{os.path.getsize(path)}|{os.path.getmtime(path)}|lm1".encode()).hexdigest()[:16]
        cpath = os.path.expanduser(f"~/.cache/axiomai-neural/lib_{key}.npy")
        cached = list(np.load(cpath, allow_pickle=True)) if os.path.exists(cpath) else None
        got = []
        for fi, f in enumerate(stream(path, w, h)):
            P = (cached[fi] if fi < len(cached) else None) if cached is not None else det(f)
            got.append(P)
            if P is None: continue
            if template is None: template = P.copy(); fw0 = np.linalg.norm(P[234] - P[454])
            fw = np.linalg.norm(P[234] - P[454])
            x0, x1 = int(max(0, P[234, 0] - fw * 0.35)), int(min(w, P[454, 0] + fw * 0.35))
            y0, y1 = int(max(0, P[6, 1] - fw * 0.1)), int(min(h, P[152, 1] + fw * 0.45))
            lib_crop.append(f[y0:y1, x0:x1].copy()); lib_off.append((x0, y0)); lib_P.append(P); lib_vid.append(vi)
        if cached is None:
            os.makedirs(os.path.dirname(cpath), exist_ok=True); arr = np.empty(len(got), object); arr[:] = got; np.save(cpath, arr, allow_pickle=True)
        det = detector()  # new timestamps per video
    N = len(lib_P)
    D_lib = np.stack([descriptor(P, template, fw0) for P in lib_P]); Q_lib = np.stack([pose_of(P) for P in lib_P])
    lib_open = np.array([np.mean([np.linalg.norm(P[u] - P[l]) for u, l in [(13, 14), (82, 87), (312, 317)]]) / np.linalg.norm(P[234] - P[454]) for P in lib_P])
    print(f"biblioteca: {N} cuadros reales", flush=True)

    # 2) driven: landmarks of the MuseTalk mouth for every frame
    w, h, adur, vdur = probe(a.driven)
    DP_ = []; P_dr = []
    for f in stream(a.driven, w, h):
        P = det(f); P = P if P is not None else (P_dr[-1] if P_dr else None)
        P_dr.append(P)
    T = len(P_dr)
    first = next(p for p in P_dr if p is not None); P_dr = [p if p is not None else first for p in P_dr]
    cal = (a.open_gain, a.open_bias)
    D_dr = np.stack([descriptor(P, template, fw0, cal) for P in P_dr]); Q_dr = np.stack([pose_of(P) for P in P_dr])
    speech = speech_mask(a.driven, T)

    # 3) Viterbi over the top-k candidates of each frame
    U = np.sqrt(((D_dr[:, None, :] - D_lib[None]) ** 2).mean(2)) + a.pose_w * np.abs(Q_dr[:, None, :2] - Q_lib[None, :, :2]).sum(2)
    # anatomy priors: lips must really touch on p/b/m, and rest relaxed-closed in silences
    lib_closed_pen = np.maximum(0, lib_open - 0.012)
    core_sil = (~speech) & (np.convolve((~speech).astype(float), np.ones(5), "same") >= 5)
    lib_wid = np.array([np.linalg.norm(P[61] - P[291]) / np.linalg.norm(P[234] - P[454]) for P in lib_P])
    lib_round_pen = np.maximum(0, np.percentile(lib_wid, 60) - lib_wid)  # pushed-forward "u" lips are NOT a resting mouth
    U[core_sil] += 3.0 * lib_closed_pen[None, :] + 4.0 * lib_round_pen[None, :]
    if a.text:
        wav = a.out + ".tmp.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.driven, "-vn", "-ac", "1", "-ar", "16000", wav])
        al = json.loads(subprocess.run(["node", os.path.join(HERE, "align_phones.mjs"), wav, a.text, a.lang], capture_output=True, text=True).stdout or "{}")
        os.remove(wav)
        nl = 0
        for ph in al.get("phones", []):
            if ph.get("cls") == "L":
                c = int((ph["start"] + ph["end"]) / 2000 * FPS)
                for t in range(max(0, c - 1), min(T, c + 2)): U[t] += 6.0 * lib_closed_pen
                nl += 1
        print(f"p/b/m alineadas: {nl}", flush=True)
    K = min(a.topk, N); cand = np.argsort(U, 1)[:, :K]
    cost = U[0, cand[0]].copy(); back = np.zeros((T, K), int)
    for t in range(1, T):
        pi, ci = cand[t - 1], cand[t]
        same_v = np.array(lib_vid)[ci][None, :] == np.array(lib_vid)[pi][:, None]
        nxt = (ci[None, :] == pi[:, None] + 1) & same_v; hold = ci[None, :] == pi[:, None]
        if speech[t]:   # talking: real motion = play consecutive library frames; holding a frame looks frozen
            trans = np.where(nxt, 0.0, np.where(hold, a.switch * 0.3, a.switch))
        else:           # silence: HOLD one resting frame. Playing on would replay the recording's own speech.
            sw = a.switch * a.silence_switch
            trans = np.where(hold, 0.0, np.where(nxt, sw * 0.5, sw))
        tot = cost[:, None] + trans; back[t] = np.argmin(tot, 0); cost = tot[back[t], np.arange(K)] + U[t, ci]
    sel = np.zeros(T, int); j = int(np.argmin(cost))
    for t in range(T - 1, -1, -1): sel[t] = cand[t, j]; j = back[t, j]
    jumps = int(np.sum(np.diff(sel) > 1) + np.sum(np.diff(sel) < 0))
    print(f"secuencia elegida: {jumps} saltos en {T} cuadros; error de forma medio {U[np.arange(T), sel].mean():.4f}", flush=True)

    err = float(U[np.arange(T), sel].mean())
    if err > a.max_shape_err:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.driven, "-c", "copy", a.out])
        print(json.dumps({"out": a.out, "fallback": "musetalk", "shape_err": round(err, 4), "library_frames": N,
                          "reason": "la biblioteca no tiene bocas parecidas: grabar 1–2 min de habla variada de frente"}))
        return
    # 4) compose
    dbg = None
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
                            "-i", a.driven, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "17", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "192k", *(["-t", f"{adur:.3f}"] if adur else []), a.out], stdin=subprocess.PIPE)
    if a.debug:
        dbg = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w // 2 * 2}x{h // 2}", "-r", str(FPS), "-i", "-",
                                "-i", a.driven, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                                "-c:a", "aac", a.debug], stdin=subprocess.PIPE)
    for t, f in enumerate(stream(a.driven, w, h)):
        if t >= T: break
        P = P_dr[t]; k = sel[t]; fw = np.linalg.norm(P[234] - P[454])
        Pl = lib_P[k] - np.array(lib_off[k], np.float32)
        M, _ = cv2.estimateAffinePartial2D(Pl[STAB], P[STAB], method=cv2.LMEDS)
        out = f
        if M is not None:
            rx0, ry0 = int(max(0, P[234, 0] - fw * 0.4)), int(max(0, P[6, 1] - fw * 0.15))
            rx1, ry1 = int(min(w, P[454, 0] + fw * 0.4)), int(min(h, P[152, 1] + fw * 0.5))
            Mr = M.copy(); Mr[:, 2] -= [rx0, ry0]
            rw, rh = rx1 - rx0, ry1 - ry0
            src = cv2.warpAffine(lib_crop[k], Mr, (rw, rh), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
            valid = cv2.warpAffine(np.ones(lib_crop[k].shape[:2], np.float32), Mr, (rw, rh), flags=cv2.INTER_LINEAR)
            Pd = P - [rx0, ry0]; Pw = np.c_[Pl, np.ones(len(Pl))] @ Mr.T
            # mask: where either chin can be (driven ∪ library), slightly grown below the jaw, never above the nose base
            m = np.maximum(lower_mask((rh, rw), Pd, fw, 0.10), lower_mask((rh, rw), Pw, fw, 0.10))
            m = cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8), iterations=max(1, int(fw * 0.02))), (0, 0), fw * 0.035) * cv2.erode(valid, np.ones((5, 5), np.uint8))
            o = f[ry0:ry1, rx0:rx1].astype(np.float32)
            # light: very low frequencies from the current frame (lighting drift), never the mouth itself
            sL = fw * 0.18
            src = src + (cv2.GaussianBlur(o, (0, 0), sL) - cv2.GaussianBlur(src, (0, 0), sL)) * 0.8
            comp = o * (1 - m[..., None]) + src * m[..., None]
            out = f.copy(); out[ry0:ry1, rx0:rx1] = np.clip(comp, 0, 255).astype(np.uint8)
        enc.stdin.write(out.tobytes())
        if dbg:
            dbg.stdin.write(np.concatenate([cv2.resize(f, (w // 2, h // 2)), cv2.resize(out, (w // 2, h // 2))], 1).tobytes())
    enc.stdin.close(); enc.wait()
    if dbg: dbg.stdin.close(); dbg.wait()
    print(json.dumps({"out": a.out, "frames": T, "library_frames": N, "jumps": jumps, "shape_err": round(float(U[np.arange(T), sel].mean()), 4),
                      "silence_unique_frames": int(len(set(sel[~speech].tolist())))}))


if __name__ == "__main__":
    main()
