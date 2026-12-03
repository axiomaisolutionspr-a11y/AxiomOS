#!/usr/bin/env python3
"""AxiomAI — behaviour layer: real blinks, head motion with intent, breathing. CPU, no generative model.

    python3 tools/avatar-behavior/behavior.py --video habla.mp4 --library grabacion_real.mp4 [--library ...]
            --out salida.mp4 [--seed 7] [--head 1.0] [--blinks 14] [--breath 1.0] [--plan plan.json]

States (one per frame, from Silero VAD on the audio): SPEAKING, PAUSE (silence < 1 s inside the speech),
LISTENING/IDLE (longer silence), with 200 ms TRANSITION ramps between them. What each state does:
  SPEAKING   nod on the first stressed beat of each phrase and on the strongest beat (emphasis), slight
             roll/sway that follows the speech energy, breath in ~350 ms before each phrase.
  PAUSE      the head settles (motion decays), blink likely at the start of the pause.
  LISTENING  slow idle sway, a small "I'm listening" nod every few seconds, slow breathing, blinks.
Blinks are REAL: copied from blink events found in the person's own recordings (eye region aligned to the
current head; nose, brows and mouth untouched). Rate and timing follow the literature: ~10–20/min while
speaking, clustered at phrase ends / pauses (Ponder & Kennedy 1927; Bentivoglio et al. 1997; Nakano et al. 2009).
Head and body motion is a smooth 2-D displacement field: full transform on the head, ~35 % on the shoulders,
zero at the bottom edge — the body follows the head the way a seated person's does. Amplitudes are
calibrated to Rolando's real recordings (yaw/pitch/roll std ≈ 0.9 / 3.4 / 0.3°; see TEST_RESULTS.md).
Everything is deterministic with --seed; --plan writes the chosen events for review.
"""
import argparse, json, os, subprocess, sys
import numpy as np
import cv2

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "avatar-neural"))
from mouth_retrieval import probe, stream, detector, speech_mask, library_landmarks, FPS  # noqa: E402

L_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
R_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398]
L_BROWLOW, R_BROWLOW = [46, 53, 52, 65, 55], [276, 283, 282, 295, 285]
L_CHEEK, R_CHEEK = [111, 117, 118, 119, 120, 121, 128], [340, 346, 347, 348, 349, 350, 357]


def ear(P):
    l = (np.linalg.norm(P[159] - P[145]) + np.linalg.norm(P[158] - P[153])) / (2 * np.linalg.norm(P[33] - P[133]))
    r = (np.linalg.norm(P[386] - P[374]) + np.linalg.norm(P[385] - P[380])) / (2 * np.linalg.norm(P[362] - P[263]))
    return (l + r) / 2


def find_blinks(E, vid):
    """Blink events in a library: EAR drops ≥ 40 % below its local open level for ≤ 400 ms."""
    ev = []; n = len(E)
    for i in range(3, n - 5):
        lo = max(0, i - 12); base = np.percentile(E[lo:min(n, i + 12)], 80)
        if E[i] == E[max(0, i - 3):i + 4].min() and E[i] < 0.6 * base and vid[max(0, i - 3)] == vid[min(n - 1, i + 4)]:
            if not ev or i - ev[-1] > 6: ev.append(i)
    return ev


def eye_mask(shape, P, ids, brow, cheek):
    pts = np.r_[P[ids], P[brow] * 0.6 + P[ids].mean(0) * 0.4, P[cheek] * 0.5 + P[ids].mean(0) * 0.5]
    m = np.zeros(shape[:2], np.float32); cv2.fillPoly(m, [cv2.convexHull(pts.astype(np.int32))], 1.0)
    w = np.linalg.norm(P[ids[0]] - P[ids[8]])
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(w * 0.18) | 1,) * 2))
    return cv2.GaussianBlur(m, (0, 0), w * 0.12)


def smooth_noise(n, rng, cutoff_s, amp):
    x = rng.standard_normal(n + 200); k = int(cutoff_s * FPS) | 1
    g = cv2.GaussianBlur(x.reshape(-1, 1).astype(np.float32), (1, k * 3 | 1), k / 2).ravel()[100:100 + n]
    return g / (g.std() + 1e-9) * amp


def pulse(n, at, dur, amp):
    t = np.arange(n); out = np.zeros(n)
    for c in at:
        x = (t - c) / max(1, dur)
        out += amp * np.where((x >= 0) & (x <= 1), np.sin(np.pi * x) ** 2, 0)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--library", action="append", default=[], help="real recordings of the same person (for real blinks)")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--head", type=float, default=1.0, help="head motion scale (0 = off)")
    ap.add_argument("--blinks", type=float, default=14.0, help="target blinks per minute (0 = off)")
    ap.add_argument("--breath", type=float, default=1.0)
    ap.add_argument("--plan")
    a = ap.parse_args(); rng = np.random.default_rng(a.seed)

    w, h, adur, _ = probe(a.video)
    det = detector(); P_ = []
    for f in stream(a.video, w, h):
        P = det(f); P_.append(P if P is not None else (P_[-1] if P_ else None))
    n = len(P_); first = next(p for p in P_ if p is not None); P_ = [p if p is not None else first for p in P_]
    speech = speech_mask(a.video, n)
    fw = np.median([np.linalg.norm(p[234] - p[454]) for p in P_])

    # --- states
    state = np.array(["SPEAKING" if s else "SILENCE" for s in speech], object)
    segs = []; i = 0
    while i < n:
        j = i
        while j < n and speech[j] == speech[i]: j += 1
        segs.append((i, j, bool(speech[i]))); i = j
    for s0, s1, sp in segs:
        if not sp: state[s0:s1] = "PAUSE" if (s1 - s0) < FPS and s0 > 0 and s1 < n else "LISTENING"

    # --- speech energy (for emphasis)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    au = np.frombuffer(raw, np.float32); hop = 16000 // FPS
    env = np.array([np.sqrt(np.mean(au[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(n)])
    env = cv2.GaussianBlur(env.reshape(-1, 1).astype(np.float32), (1, 7), 1.5).ravel()

    # --- head plan (degrees / fractions of face width), deterministic
    nods, emph = [], []
    for s0, s1, sp in segs:
        if sp and s1 - s0 >= 8:
            nods.append(s0 + 2)                                            # phrase onset beat
            if s1 - s0 > 30: emph.append(s0 + 6 + int(np.argmax(env[s0 + 6:s1 - 4])))  # strongest beat = emphasis
        if not sp and s1 - s0 > 2.5 * FPS:                                 # listening acknowledgement
            for c in range(s0 + int(1.2 * FPS), s1 - 10, int(2.8 * FPS)): nods.append(c)
    speaking_w = cv2.GaussianBlur(speech.astype(np.float32).reshape(-1, 1), (1, 11), 3).ravel()
    pitch = (pulse(n, nods, 10, 1.6) + pulse(n, emph, 9, 2.2)) * a.head          # nod = chin down (+)
    pitch += smooth_noise(n, rng, 2.5, 0.9 * a.head)
    yaw = smooth_noise(n, rng, 3.5, 1.2 * a.head) * (0.6 + 0.4 * speaking_w)
    roll = smooth_noise(n, rng, 3.0, 0.7 * a.head) + pulse(n, emph, 12, 0.8 * a.head) * rng.choice([-1, 1])
    sway = smooth_noise(n, rng, 4.0, 0.004 * a.head)                           # lateral body sway, × face width
    # breathing: ~15/min at rest; an inhale ~350 ms before each phrase
    br = 0.5 + 0.5 * np.sin(2 * np.pi * np.arange(n) / (4.0 * FPS))
    br = br * (1 - speaking_w) * 0.6
    for s0, s1, sp in segs:
        if sp and s0 > 8: br += pulse(n, [s0 - 9], 14, 1.0)
    br = np.clip(br, 0, 1.2) * a.breath

    # --- blinks: schedule, then pick real events from the library
    blinks = []
    if a.blinks > 0:
        t = int(rng.uniform(0.8, 2.0) * FPS)
        pauses = [s0 for s0, s1, sp in segs if not sp and s0 > 0]
        while t < n - 6:
            near = [p for p in pauses if 0 <= p - t < int(1.2 * FPS)]
            c = near[0] + 2 if near else t                                   # prefer the start of a pause
            if not blinks or c - blinks[-1] > int(1.5 * FPS): blinks.append(min(c, n - 6))
            t = c + int(rng.gamma(4.0, 60.0 / a.blinks / 4.0) * FPS)
    lib = []
    for path in a.library:
        Ps, lw, lh = library_landmarks(path)
        lib.append((path, lw, lh, Ps))
    events = []
    for li, (path, lw, lh, Ps) in enumerate(lib):
        ok = [p is not None for p in Ps]
        E = np.array([ear(p) if p is not None else 1.0 for p in Ps])
        for e in find_blinks(E, np.zeros(len(E), int)):
            if all(ok[max(0, e - 4):e + 5]): events.append((li, e))
    use_blinks = bool(events) and bool(blinks)
    print(f"estados: {dict(zip(*np.unique(state, return_counts=True)))}; parpadeos plan {len(blinks)}, eventos reales en biblioteca {len(events)}", flush=True)

    # which library frames are needed (blink windows of -4..+4 around the minimum)
    pick = {}
    if use_blinks:
        for b in blinks:
            ev = events[int(rng.integers(len(events)))]
            for d in range(-4, 5):
                if 0 <= b + d < n: pick[b + d] = (ev[0], ev[1] + d, d)
    need = {}
    for li, fi, _ in pick.values(): need.setdefault(li, set()).add(fi)
    crops = {}
    for li, fis in need.items():
        path, lw, lh, Ps = lib[li]
        for fi, f in enumerate(stream(path, lw, lh)):
            if fi in fis: crops[(li, fi)] = f.copy()

    # --- render
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
                            "-i", a.video, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "17", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "192k", *(["-t", f"{adur:.3f}"] if adur else []), a.out], stdin=subprocess.PIPE)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for t, f in enumerate(stream(a.video, w, h)):
        if t >= n: break
        P = P_[t]; out = f
        # 1) real blink, eyes only
        if t in pick:
            li, fi, d = pick[t]; Pl = lib[li][3][fi]; src = crops[(li, fi)]
            out = f.astype(np.float32)
            for ids, brow, cheek in ((L_EYE, L_BROWLOW, L_CHEEK), (R_EYE, R_BROWLOW, R_CHEEK)):
                anchor = ids + [168, 6]
                M, _ = cv2.estimateAffinePartial2D(Pl[anchor], P[anchor], method=cv2.LMEDS)
                if M is None: continue
                c = P[ids].mean(0); r = int(np.linalg.norm(P[ids[0]] - P[ids[8]]) * 1.6)
                x0, y0, x1, y1 = int(max(0, c[0] - r)), int(max(0, c[1] - r)), int(min(w, c[0] + r)), int(min(h, c[1] + r))
                Mr = M.copy(); Mr[:, 2] -= [x0, y0]
                wv = cv2.warpAffine(src, Mr, (x1 - x0, y1 - y0), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
                o = out[y0:y1, x0:x1]
                sL = r * 0.35
                wv = wv + (cv2.GaussianBlur(o, (0, 0), sL) - cv2.GaussianBlur(wv, (0, 0), sL))
                m = eye_mask((y1 - y0, x1 - x0), P - [x0, y0], ids, brow, cheek)[..., None]
                ramp = min(1.0, (5 - abs(d)) / 2.0)  # ease in/out over the first/last frames
                out[y0:y1, x0:x1] = o * (1 - m * ramp) + wv * (m * ramp)
            out = np.clip(out, 0, 255).astype(np.uint8)
        # 2) head + body motion: displacement field, full on the head, partial on shoulders
        if a.head > 0 or a.breath > 0:
            piv = np.array([P[152, 0], P[152, 1] + fw * 0.35])
            th = np.radians(roll[t]); dyaw = np.radians(yaw[t]); dp = pitch[t]
            hx = sway[t] * fw + np.sin(dyaw) * fw * 0.5
            hy = dp / 10.0 * fw * 0.18
            wgt = 0.35 + 0.65 * np.clip((piv[1] - yy) / (fw * 0.6) + 0.5, 0, 1)  # head 1.0 → shoulders 0.35
            wgt = wgt * np.clip((h - yy) / (h * 0.25), 0, 1)               # nothing moves at the bottom edge
            cx, cy = xx - piv[0], yy - piv[1]
            rx = cx * np.cos(th) - cy * np.sin(th) - cx; ry = cx * np.sin(th) + cy * np.cos(th) - cy
            dx = (rx + hx) * wgt; dy = (ry + hy) * wgt
            # breathing: chest/shoulders rise, head follows a little
            below = np.clip((yy - piv[1]) / (fw * 0.8), 0, 1) * np.clip((h - yy) / (h * 0.25), 0, 1)
            dy += -br[t] * fw * 0.012 * (0.4 + 0.6 * below)
            out = cv2.remap(out, (xx - dx).astype(np.float32), (yy - dy).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        enc.stdin.write(np.ascontiguousarray(out).tobytes())
    enc.stdin.close(); enc.wait()
    plan = {"frames": n, "states": {k: int(v) for k, v in zip(*np.unique(state, return_counts=True))}, "nods_s": [round(x / FPS, 2) for x in nods],
            "emphasis_s": [round(x / FPS, 2) for x in emph], "blinks_s": [round(x / FPS, 2) for x in blinks] if use_blinks else [],
            "library_blink_events": len(events)}
    if a.plan: json.dump(plan, open(a.plan, "w"), indent=1)
    print(json.dumps({"out": a.out, **plan}))


if __name__ == "__main__":
    main()
