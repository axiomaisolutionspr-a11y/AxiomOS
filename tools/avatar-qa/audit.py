#!/usr/bin/env python3
"""AxiomAI — automatic quality audit for a talking-avatar video (with its audio).

    python3 tools/avatar-qa/audit.py video.mp4 [--json out.json] [--series out.csv] [--max-frames N]

Everything is measured, nothing is assumed. Tools: Silero VAD (MIT) for speech/silence,
MediaPipe Face Landmarker (Apache 2.0) with blendshapes + head transform, OpenCV.

Per frame it measures: mouth opening, lip-shape speed (articulation), head yaw/pitch/roll,
eye blink, gaze, brow/smile/cheek activity (blendshapes), mouth-region sharpness against the
cheeks (the "blurry circle"), and shoulder movement (optical flow below the chin).

Summary metrics (see docs/avatar-engine/TEST_RESULTS.md for the human reference values):
  silence_artic     mean lip-shape speed inside VAD silences (edges of 120 ms excluded, so
                    natural anticipation/release is allowed). Lower = calmer. Ratio to speech too.
  silence_open_std  how much the opening still varies inside silences.
  blur_ratio        sharpness (Laplacian energy) of the lip ring / cheeks. A real face ≈ the
                    human reference; much lower = smooth patch around the mouth.
  seam_score        brightness/texture step across the edge of the generated mouth zone.
  head_std_deg      std of yaw/pitch/roll; head_speed deg/s.  ~0 = frozen head.
  blinks_per_min    from eyeBlink blendshapes (humans: ~8–21/min while talking).
  gaze_std          variation of gaze blendshapes.  expr_std: brows+smile+cheeks variation.
  shoulder_motion   mean optical-flow magnitude below the chin (px/frame, normalised to face width).
  av_duration_diff_ms  audio stream length minus video stream length.
"""
import argparse, json, os, subprocess, sys
import numpy as np
import cv2

LM = os.environ.get("FACE_LANDMARKER", "/home/claude/models/mediapipe/face_landmarker.task")
UPPER_IN, LOWER_IN = [13, 82, 312], [14, 87, 317]
LIP_SHAPE = [61, 291, 0, 17, 13, 14, 39, 269, 181, 405, 78, 308]
FPS = 25


def probe(video):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration,width,height:stream_side_data=rotation", "-of", "json", video], capture_output=True, text=True)
    st = json.loads(p.stdout)["streams"]
    v = next(s for s in st if s["codec_type"] == "video"); a = next((s for s in st if s["codec_type"] == "audio"), None)
    return v, a


class read_frames:
    """Streams frames (constant memory, so long 1080p videos fit in 8 GB)."""
    def __init__(self, video, w, h, limit=0):
        self.a = (video, w, h, limit); self.n = None
    def __iter__(self):
        video, w, h, limit = self.a
        p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-r", str(FPS), *(["-frames:v", str(limit)] if limit else []),
                              "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
        k = 0
        while True:
            b = p.stdout.read(w * h * 3)
            if len(b) < w * h * 3: break
            k += 1; yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
        p.wait(); self.n = k


def vad_mask(video, n):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32).copy()
    speech = np.zeros(n, bool); segs = []
    try:
        import torch
        from silero_vad import load_silero_vad, get_speech_timestamps
        segs = get_speech_timestamps(torch.from_numpy(a), load_silero_vad(), return_seconds=True, min_silence_duration_ms=150)
        src = "silero-vad"
    except Exception as e:  # energy fallback
        hop = 16000 // FPS
        db = np.array([20 * np.log10(np.sqrt(np.mean(a[i * hop:(i + 1) * hop] ** 2) + 1e-12)) for i in range(n)])
        on = db > np.percentile(db, 95) - 32
        i = 0
        while i < n:
            if on[i]:
                j = i
                while j < n and on[j]: j += 1
                segs.append({"start": i / FPS, "end": j / FPS}); i = j
            else: i += 1
        src = f"energy ({e.__class__.__name__})"
    for s in segs: speech[int(s["start"] * FPS):int(np.ceil(s["end"] * FPS))] = True
    return speech, segs, src, len(a) / 16000


BLINK_DETECTOR = "rel"


def blink_events(blink, fps=None):
    """Blinks as SHORT closures relative to the person's own resting eyes (CS50 AI week 5: convolution).

    The absolute rule (score > 0.35) assumes resting eyes near 0.1. A smiling face with narrow eyes (Axira:
    resting 0.13, a full closure only reaches ~0.39 on MediaPipe's eyeBlink) never crosses it. Here:
      1. subtract the slow baseline (median over 1.5 s): squinting or looking down for seconds is not a blink;
      2. convolve with a blink-shaped kernel (~0.3 s triangle, normalised) = matched filter: one-frame noise
         averages out, a 3–10 frame closure adds up;
      3. peaks above max(0.08, 5 × robust noise) and ≥ 0.25 s apart.
    Validated in docs/avatar-engine/TEST_RESULTS.md (planned blinks found, 0 on videos without blinks)."""
    from scipy.ndimage import median_filter
    fps = fps or FPS
    b = np.asarray(blink, np.float64)
    if len(b) < 9: return 0
    r = b - median_filter(b, size=max(3, int(1.5 * fps) | 1), mode="nearest")
    k = np.bartlett(max(5, int(0.32 * fps) | 1)); k /= k.sum()
    c = np.convolve(r, k, mode="same")
    noise = 1.4826 * np.median(np.abs(c - np.median(c)))
    thr = max(0.08, 5 * noise)
    ev, last = 0, -10 ** 9
    for i in range(1, len(c) - 1):
        if c[i] > thr and c[i] >= c[i - 1] and c[i] >= c[i + 1] and i - last >= 0.25 * fps:
            ev += 1; last = i
    return ev


def run(video, limit=0):
    v, a = probe(video)
    w, h = int(v["width"]), int(v["height"])
    if abs(int((v.get("side_data_list") or [{}])[0].get("rotation", 0) or 0)) in (90, 270): w, h = h, w
    F = read_frames(video, w, h, limit)

    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=LM), running_mode=vision.RunningMode.VIDEO, num_faces=1,
        output_face_blendshapes=True, output_facial_transformation_matrixes=True))
    P, B, R = [], [], []
    for i, f in enumerate(F):
        r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(f)), i * 40)
        if not r.face_landmarks:
            P.append(None); B.append(None); R.append(None); continue
        P.append(np.array([[p.x * w, p.y * h] for p in r.face_landmarks[0]], np.float32))
        B.append({c.category_name: c.score for c in r.face_blendshapes[0]})
        R.append(np.array(r.facial_transformation_matrixes[0])[:3, :3])
    n = len(P)
    if a is None: speech, segs, vsrc, alen = np.zeros(n, bool), [], "sin audio", 0.0
    else: speech, segs, vsrc, alen = vad_mask(video, n)
    ok = [p is not None for p in P]
    if sum(ok) < 0.8 * n: return {"error": f"cara en {sum(ok)}/{n} cuadros"}, None
    first = next(i for i in range(n) if ok[i])
    for i in range(n):
        if not ok[i]: P[i], B[i], R[i] = P[i - 1] if i else P[first], B[i - 1] if i else B[first], R[i - 1] if i else R[first]

    fw = np.array([np.linalg.norm(p[234] - p[454]) for p in P])
    opening = np.array([np.mean([np.linalg.norm(p[u] - p[l]) for u, l in zip(UPPER_IN, LOWER_IN)]) for p in P]) / fw
    # lip shape relative to the face (removes head motion): centred on the nose, scaled by face width
    shape = np.array([(p[LIP_SHAPE] - p[1]) / f for p, f in zip(P, fw)])
    artic = np.r_[0, np.linalg.norm(np.diff(shape, axis=0), axis=2).mean(1)] * FPS  # face-widths per second

    def euler(Rm):
        yaw = np.degrees(np.arcsin(-np.clip(Rm[2, 0], -1, 1)))
        pitch = np.degrees(np.arctan2(Rm[2, 1], Rm[2, 2])); roll = np.degrees(np.arctan2(Rm[1, 0], Rm[0, 0]))
        return yaw, pitch, roll
    ang = np.array([euler(r) for r in R])
    ang_s = cv2.GaussianBlur(ang.astype(np.float32), (1, 5), 0) if n >= 5 else ang
    head_speed = np.r_[0, np.linalg.norm(np.diff(ang_s, axis=0), axis=1)] * FPS

    bs = lambda k: np.array([b.get(k, 0) for b in B])
    blink = (bs("eyeBlinkLeft") + bs("eyeBlinkRight")) / 2
    gaze = np.stack([bs("eyeLookInLeft") - bs("eyeLookOutLeft"), bs("eyeLookUpLeft") - bs("eyeLookDownLeft")], 1)
    expr = np.stack([bs("browInnerUp"), bs("browOuterUpLeft"), bs("browDownLeft"), bs("mouthSmileLeft"), bs("mouthSmileRight"), bs("cheekSquintLeft")], 1)

    # blinks: peaks of the blink score crossing an adaptive threshold
    thr = max(0.35, np.percentile(blink, 50) + 0.25)
    above = blink > thr; blinks_abs = int(np.sum(above[1:] & ~above[:-1]) + (1 if above[0] else 0))
    blinks_rel = blink_events(blink)
    blinks = blinks_rel if BLINK_DETECTOR == "rel" else blinks_abs

    # mouth-ring sharpness vs cheeks, and seam across the edge
    blur_r, seam = [], []
    for f, p, fwi in zip(F, P, fw):
        g = cv2.cvtColor(f, cv2.COLOR_RGB2GRAY).astype(np.float32)
        lap = np.abs(cv2.Laplacian(g, cv2.CV_32F, ksize=3))
        lips = np.zeros(g.shape, np.uint8); cv2.fillPoly(lips, [cv2.convexHull(p[[61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]].astype(np.int32))], 1)
        ring = cv2.dilate(lips, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(fwi * 0.18) | 1,) * 2)) - lips
        cheeks = np.zeros_like(lips)
        for c in (p[205], p[425]): cv2.circle(cheeks, tuple(int(x) for x in c), int(fwi * 0.06), 1, -1)
        blur_r.append(lap[ring > 0].mean() / (lap[cheeks > 0].mean() + 1e-6))
        outer = cv2.dilate(lips, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(fwi * 0.42) | 1,) * 2))
        edge_in = cv2.dilate(lips, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(fwi * 0.34) | 1,) * 2))
        band_out = outer - edge_in; band_in = edge_in - cv2.dilate(lips, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(fwi * 0.26) | 1,) * 2))
        seam.append(abs(lap[band_in > 0].mean() - lap[band_out > 0].mean()) / (lap[band_out > 0].mean() + 1e-6))

    # shoulders: flow magnitude in a box under the chin, normalised by face width
    sh = []
    prev = None
    for f, p, fwi in zip(F, P, fw):
        y0 = int(min(h - 2, p[152, 1] + fwi * 0.35)); y1 = int(min(h, y0 + fwi * 0.6))
        x0 = int(max(0, p[234, 0] - fwi * 0.6)); x1 = int(min(w, p[454, 0] + fwi * 0.6))
        g = cv2.resize(cv2.cvtColor(f[y0:y1, x0:x1], cv2.COLOR_RGB2GRAY), (160, 80)) if y1 - y0 > 8 and x1 - x0 > 8 else None
        if g is not None and prev is not None and prev.shape == g.shape:
            fl = cv2.calcOpticalFlowFarneback(prev, g, None, 0.5, 2, 9, 2, 5, 1.1, 0)
            sh.append(np.linalg.norm(fl, axis=2).mean() * (x1 - x0) / 160 / fwi * FPS)
        else: sh.append(0.0)
        prev = g

    # silences: VAD-silent frames, minus 120 ms at each edge (anticipation/release are natural)
    sil = ~speech; core = sil.copy(); e = 3
    for i in range(n):
        if sil[i] and (not sil[max(0, i - e):i + e + 1].all()): core[i] = False
    sp = speech
    def m(x, mask): return float(np.mean(x[mask])) if mask.any() else None
    def s(x, mask): return float(np.std(x[mask])) if mask.any() else None
    pauses = []
    for sg_s, sg_e in zip([0] + [x["end"] for x in segs], [x["start"] for x in segs] + [n / FPS]):
        a_, b_ = int(round(sg_s * FPS)), int(round(sg_e * FPS))
        if b_ - a_ >= 8:
            c = slice(a_ + e, b_ - e)
            pauses.append({"desde_s": round(sg_s, 2), "hasta_s": round(sg_e, 2), "artic": round(float(artic[c].mean()), 3),
                           "open_std": round(float(opening[c].std()), 4), "open_mean": round(float(opening[c].mean()), 4)})
    longp = [q for q in pauses if q["hasta_s"] - q["desde_s"] >= 1.0]
    vdur = float(v.get("duration", n / FPS)); adur = float(a.get("duration", alen)) if a else vdur
    res = {
        "video": os.path.basename(video), "frames": n, "vad": vsrc,
        "speech_segments_s": [[round(x["start"], 2), round(x["end"], 2)] for x in segs],
        "av_duration_diff_ms": round((adur - vdur) * 1000),
        "silence_artic": round(m(artic, core) or 0, 3), "speech_artic": round(m(artic, sp) or 0, 3),
        "silence_vs_speech": round((m(artic, core) or 0) / ((m(artic, sp) or 1e-6)), 3),
        "silence_open_std": round(s(opening, core) or 0, 4), "silence_open_mean": round(m(opening, core) or 0, 4),
        "speech_open_mean": round(m(opening, sp) or 0, 4), "opening_range": round(float(np.percentile(opening, 95) - np.percentile(opening, 5)), 4),
        "pauses": pauses,
        "long_pause_artic": round(float(np.mean([q["artic"] for q in longp])), 3) if longp else None,
        "long_pause_open_std": round(float(np.mean([q["open_std"] for q in longp])), 4) if longp else None,
        "blur_ratio": round(float(np.median(blur_r)), 3), "seam_score": round(float(np.median(seam)), 3),
        "head_std_deg": [round(float(x), 2) for x in ang.std(0)], "head_mean_deg": [round(float(x), 1) for x in ang.mean(0)],
        "head_speed_deg_s": round(float(head_speed.mean()), 2),
        "blinks_per_min": round(blinks / (n / FPS) * 60, 1), "blink_detector": BLINK_DETECTOR,
        "blinks_per_min_abs": round(blinks_abs / (n / FPS) * 60, 1), "blinks_per_min_rel": round(blinks_rel / (n / FPS) * 60, 1), "gaze_std": round(float(gaze.std(0).mean()), 4),
        "expr_std": round(float(expr.std(0).mean()), 4), "shoulder_motion": round(float(np.mean(sh)), 4),
    }
    series = np.column_stack([np.arange(n) / FPS, speech, opening, artic, ang, blink, blur_r, sh])
    return res, series


# Delivery gate. Thresholds come from Rolando's real recordings (82691.mp4, VID_…_2.mp4), measured with this
# same script — see docs/avatar-engine/TEST_RESULTS.md. Each check ends PASS, FAIL or NO_EVALUADO (never "OK because it
# did not apply"). Two modes:
#   preview   — FAIL blocks; NO_EVALUADO is reported but allowed (drafts, internal review).
#   comercial — every REQUIRED check must be PASS; FAIL or NO_EVALUADO blocks the approved export, unless a person
#               approved that check by name (--allow-unevaluated, recorded in the JSON).
# (key, op, threshold, why, required_in_comercial)
GATE = [
    ("long_pause_artic", "<=", 0.09, "boca quieta en pausas de 1 s o más (humano 0.077)", True),
    ("long_pause_open_std", "<=", 0.04, "no simula palabras en pausas largas (humano 0.040)", True),
    ("blur_ratio", ">=", 1.8, "sin mancha borrosa alrededor de la boca (humano 2.0)", True),
    ("seam_score", "<=", 0.09, "sin borde visible de la zona de la boca (humano 0.05)", True),
    ("av_abs_ms", "<=", 40, "audio y video duran lo mismo (±1 cuadro) — NO es la sincronía de la boca", True),
    ("mouth_lag_abs_ms", "<=", 80, "boca a tiempo con la voz (desfase medido por correlación boca/voz; provisional)", True),
    ("blinks_per_min", ">=", 5, "parpadea (humano 6–14/min en estas grabaciones)", True),
    ("blinks_per_min", "<=", 30, "no parpadea de más", True),
    ("head_motion_deg", ">=", 1.5, "la cabeza no está congelada (suma de desviaciones yaw+pitch+roll)", True),
    ("yaw_abs_deg", "<=", 20, "de frente o tres cuartos suaves, no de lado", True),
    # torso (tools/avatar-qa/torso.py): provisional, calibrated on ONE real recording (Rolando fuente.mp4: 0.010 sw/s,
    # 30 % still frames). A frozen torso measured 0.0022 / 84 %. Re-calibrate with more human recordings.
    ("torso_flow_sw_s", ">=", 0.005, "el torso se mueve (respiración/postura), relativo al fondo; provisional", True),
    ("torso_flow_still_pct", "<=", 60, "el torso no está congelado la mayor parte del tiempo; provisional", True),
]
STATUSES = ("PASS", "FAIL", "NO_EVALUADO")
LAG_MIN_CORR = 0.25   # below this the mouth-lag reading is not trusted (offset test)


def gate(r, ref=None, mode="preview", allow=()):
    """ref = audit of the character's own source video. Sharpness/seam are then judged against THAT video:
    a smooth-skinned generated presenter (Axira: blur 1.45, seam 0.145 with no edit at all) cannot be held to
    the numbers of a phone recording of a bearded man (2.0 / 0.05). Returns (checks, verdict)."""
    rules = list(GATE)
    if ref:
        rules = [(k, op, (min(thr, round(0.85 * ref["blur_ratio"], 3)) if k == "blur_ratio" else
                          max(thr, round(1.25 * ref["seam_score"], 3)) if k == "seam_score" else thr),
                  why + (" (relativo a la fuente)" if k in ("blur_ratio", "seam_score") else ""), req) for k, op, thr, why, req in rules]
    v = dict(r)
    v["av_abs_ms"] = abs(r["av_duration_diff_ms"]) if r.get("av_duration_diff_ms") is not None else None
    v["head_motion_deg"] = sum(r["head_std_deg"]) if r.get("head_std_deg") else None
    v["yaw_abs_deg"] = abs(r["head_mean_deg"][0]) if r.get("head_mean_deg") else None
    v["mouth_lag_abs_ms"] = abs(r["mouth_lag_ms"]) if r.get("mouth_lag_ms") is not None else None
    t = r.get("torso") or {}
    v["torso_flow_sw_s"] = t.get("torso_flow_sw_s"); v["torso_flow_still_pct"] = t.get("torso_flow_still_pct")
    reasons = {"long_pause_artic": "el audio no tiene pausas de 1 s o más", "long_pause_open_std": "el audio no tiene pausas de 1 s o más",
               "mouth_lag_abs_ms": r.get("mouth_lag_error", "desfase de boca no medido"),
               "torso_flow_sw_s": t.get("error", "torso no medido"), "torso_flow_still_pct": t.get("error", "torso no medido")}
    out = []
    for k, op, thr, why, req in rules:
        x = v.get(k)
        if x is None or (isinstance(x, float) and not np.isfinite(x)):
            out.append({"check": k, "status": "NO_EVALUADO", "value": None, "rule": f"{op} {thr}", "required": req,
                        "why": why, "reason": reasons.get(k, "sin medición")}); continue
        ok = x <= thr if op == "<=" else x >= thr
        out.append({"check": k, "status": "PASS" if ok else "FAIL", "value": round(float(x), 4), "rule": f"{op} {thr}", "required": req, "why": why})
    fails = [c["check"] for c in out if c["status"] == "FAIL"]
    unevaluated = [c["check"] for c in out if c["status"] == "NO_EVALUADO" and c["required"]]
    approved_by_person = [c for c in unevaluated if c in allow]
    if mode == "comercial":
        blocking = fails + [c for c in unevaluated if c not in allow]
    else:
        blocking = fails
    verdict = {"mode": mode, "gate_pass": not blocking, "fails": fails, "no_evaluado": unevaluated,
               "approved_by_person": approved_by_person, "blocking": blocking,
               "status": "APROBADO" if not blocking else ("FALLA" if fails else "NO_EVALUADO")}
    return out, verdict


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--json"); ap.add_argument("--series"); ap.add_argument("--max-frames", type=int, default=0)
    ap.add_argument("--ref-json", help="audit JSON of the character's source video (relative sharpness/seam)")
    ap.add_argument("--gate", action="store_true", help="apply the delivery gate; exit 2 = FAIL, 3 = required checks not evaluated (comercial)")
    ap.add_argument("--mode", choices=["preview", "comercial"], default="preview")
    ap.add_argument("--allow-unevaluated", nargs="*", default=[], help="checks a PERSON approved without measurement (recorded)")
    ap.add_argument("--no-torso", action="store_true"); ap.add_argument("--text", help="script, improves the mouth-lag measurement")
    a = ap.parse_args()
    r, ser = run(a.video, a.max_frames)
    if "error" not in r:
        try:
            sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "avatar-neural"))
            from lipsync_metrics import analyze as lip_analyze
            lm = lip_analyze(a.video, fps=FPS, text=a.text)
            if "error" in lm: r["mouth_lag_error"] = lm["error"]
            elif float(lm.get("corr", 0)) < LAG_MIN_CORR:
                # offset test (tools/avatar-qa/offset_test.py, 3-dic-2026): with corr 0.07 (Axira V5) a known +5-frame
                # shift was read as −7 frames (wrong sign); with corr 0.48 (Rolando) all 6 shifts within ±1 frame
                r["mouth_lag_corr"] = round(float(lm.get("corr", 0)), 3)
                r["mouth_lag_error"] = f"medición poco confiable: correlación boca/voz {lm.get('corr')} < {LAG_MIN_CORR}"
            else: r["mouth_lag_ms"] = int(lm.get("lag_ms", 0)); r["mouth_lag_corr"] = round(float(lm.get("corr", 0)), 3)
        except Exception as ex: r["mouth_lag_error"] = f"medición falló: {ex}"
        if not a.no_torso:
            try:
                import torso as _torso
                rows, tfps = _torso.measure(a.video, max_frames=a.max_frames); r["torso"] = _torso.summarize(rows, tfps)
            except Exception as ex: r["torso"] = {"error": f"medición falló: {ex}"}
    print(json.dumps(r, ensure_ascii=False, indent=1))
    code = 0
    if a.gate:
        if "error" in r:
            r["gate"], r["gate_verdict"] = [], {"mode": a.mode, "gate_pass": False, "status": "ERROR", "blocking": ["auditoría"], "error": r["error"]}
        else:
            g, verdict = gate(r, json.load(open(a.ref_json)) if a.ref_json else None, a.mode, set(a.allow_unevaluated))
            r["gate"], r["gate_verdict"] = g, verdict
            for x in g: print(f'{x["status"]:<11}', x["check"], x["value"], x["rule"], "-", x["why"], ("· " + x["reason"]) if "reason" in x else "", file=sys.stderr)
        r["gate_pass"] = r["gate_verdict"]["gate_pass"]
        code = 0 if r["gate_pass"] else (2 if r["gate_verdict"].get("fails") or r["gate_verdict"]["status"] == "ERROR" else 3)
    if a.json: json.dump(r, open(a.json, "w"), ensure_ascii=False, indent=1)
    if a.series and ser is not None:
        np.savetxt(a.series, ser, delimiter=",", fmt="%.4f", header="t,speech,opening,artic,yaw,pitch,roll,blink,blur_ratio,shoulder", comments="")
    sys.exit(code)
