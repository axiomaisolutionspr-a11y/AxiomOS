#!/usr/bin/env python3
"""Controlled breeze on a talking-avatar clip: anchored hair + wind on the lengths + moving leaves (CPU).

usage: hair_wind.py IN.mp4 OUT.mp4 --models DIR --wind none|light|moderate [--key N] [--dir 1] [--seed 3]

The same input clip gives comparable tests: only the wind changes (framing, pose, light and acting are identical).
1. Hair anchored as in hair_lock.py --full: the key frame's whole hair is warped with the head every frame.
2. Wind: a displacement field on that hair layer. Weight 0 at the roots (scalp, above the brows), rising with
   distance down the hair to 1 at the tips. Gust = smooth variable signal (several slow sines, 0.15-0.9 Hz) passed
   through a damped spring (inertia: the hair lags the gust and settles back). On top, a slow travelling noise
   field separates strands gently. Direction mostly sideways (`--dir` 1 = toward image right) with a small lift.
3. The face (oval from landmarks, plus eyes and mouth) is always drawn from the frame on top of the hair, so the
   hair can never cover the eyes or the mouth.
4. Leaves: background pixels that look like foliage (green/leafy hues, away from the person) are warped with a
   small travelling noise driven by the same gust, so the breeze is visible in the scene.
Amplitudes (fraction of face width at the tips): light 0.10, moderate 0.20; leaves 3 px / 6 px at 720 wide
(branches sway as a whole on a large scale, leaves flutter on a small scale).
"""
import argparse, subprocess, json
import cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

STABLE = [33,133,362,263,70,105,107,336,334,300,1,4,6,168,61,291,13,14,0,17,199,152]
OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
LEVEL = {"none": (0.0, 0.0), "light": (0.12, 3.0), "moderate": (0.30, 8.0)}   # tips (x face width), leaves (px at 720 wide)

def noise_field(h, w, t, rng_phase, scale, speed):
    """smooth 2-D travelling noise in [-1,1] (sum of a few oriented waves)"""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    f = np.zeros((h, w), np.float32)
    for k, (ax, ay, ph) in enumerate(rng_phase):
        f += np.sin((ax * x + ay * y) / scale + speed * (k + 1) * 0.37 * t + ph)
    return f / len(rng_phase)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("out"); ap.add_argument("--models", required=True)
    ap.add_argument("--wind", choices=list(LEVEL), default="light"); ap.add_argument("--key", type=int, default=-1)
    ap.add_argument("--lock", action="store_true", help="use the key frame's hair (walking shots); default: each frame's own hair")
    ap.add_argument("--dir", type=float, default=1.0); ap.add_argument("--seed", type=int, default=3); ap.add_argument("--report")
    a = ap.parse_args(); M_ = a.models.rstrip("/"); rng = np.random.default_rng(a.seed)
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M_}/face_landmarker.task")))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=f"{M_}/selfie_multiclass.tflite"), output_category_mask=True))
    cap = cv2.VideoCapture(a.inp); fps = cap.get(5); W = int(cap.get(3)); H = int(cap.get(4))
    frames, P, CAT = [], [], []
    while True:
        ok, f = cap.read()
        if not ok: break
        im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
        r = face.detect(im).face_landmarks
        frames.append(f); P.append(np.array([[q.x * W, q.y * H] for q in r[0]], np.float32) if r else None)
        CAT.append(np.squeeze(seg.segment(im).category_mask.numpy_view()).copy())
    n = len(frames); idx = [i for i in range(n) if P[i] is not None]
    def smooth(arr, s=1.0):
        out = [None] * n
        for i in idx:
            w = np.array([np.exp(-0.5 * ((j - i) / s) ** 2) for j in idx]); w /= w.sum(); out[i] = sum(wj * arr[j] for wj, j in zip(w, idx))
        return out
    Ps = smooth(P)
    K = a.key if a.key >= 0 else idx[len(idx) // 2]
    keyimg = frames[K]; keyhair = (CAT[K] == 1).astype(np.uint8) * 255
    Ms = smooth([cv2.estimateAffinePartial2D(Ps[K][STABLE], Ps[i][STABLE])[0] if Ps[i] is not None else None for i in range(n)])
    amp_tip, amp_leaf = LEVEL[a.wind]
    # gust: slow variable signal through a damped spring (inertia)
    t = np.arange(n) / fps
    raw = sum(rng.uniform(.4, 1) * np.sin(2 * np.pi * rng.uniform(.15, .9) * t + rng.uniform(0, 6.3)) for _ in range(4))
    raw = 0.55 + 0.45 * raw / np.abs(raw).max()            # 0.1 .. 1.0, never fully calm, never a hard gust
    g = np.zeros(n); v = 0.0; q = raw[0]
    for i in range(n):
        v = v + 0.25 * (raw[i] - q) - 0.45 * v; q = q + v; g[i] = q
    waves_h = [(rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0, 6.3)) for _ in range(3)]
    # STRAND CLUMPS (v2, 6 dic 2026): the hair is split across its width into clumps; each clump is its own damped
    # spring with its own start delay, amplitude, stiffness, angle and a small flutter of its own, so neighbouring
    # locks start, peak and settle at different moments instead of the whole hair moving as one block.
    NC = 16; centres = np.linspace(-1.5, 1.5, NC)
    c_amp = rng.uniform(0.55, 1.45, NC); c_lag = rng.integers(0, 9, NC); c_k = rng.uniform(0.12, 0.32, NC)
    c_d = rng.uniform(0.28, 0.5, NC); c_ang = rng.uniform(-0.35, 0.35, NC); c_fq = rng.uniform(0.7, 1.8, NC); c_ph = rng.uniform(0, 6.3, NC)
    Q = np.zeros((NC, n), np.float32)
    for c in range(NC):
        qv, vv = 0.0, 0.0
        for i in range(n):
            drive = g[max(0, i - c_lag[c])] * (0.75 + 0.5 * np.sin(2 * np.pi * c_fq[c] * t[i] + c_ph[c]))
            vv = vv + c_k[c] * (drive - qv) - c_d[c] * vv; qv = qv + vv; Q[c, i] = qv
    DELAY = 0.16 * fps            # a movement takes ~0.16 s to travel from the mid-lengths to the tips
    waves_l = [(rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0, 6.3)) for _ in range(4)]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
                           "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", a.out], stdin=subprocess.PIPE)
    rep = []
    for i, f in enumerate(frames):
        if Ms[i] is None: enc.stdin.write(f.tobytes()); continue
        p = Ps[i]; fw = float(np.ptp(p[:, 0])); cat = CAT[i]
        person = cv2.dilate(((cat > 0)).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
        out = f.copy()
        # 4. leaves
        if amp_leaf > 0:
            hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV); h_, s_, v_ = hsv[..., 0].astype(int) * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
            leafy = ((h_ > 50) & (h_ < 170) & (s_ > 0.15) & (v_ > 0.12)) & ~person
            lm_ = cv2.GaussianBlur(leafy.astype(np.float32), (0, 0), 3)
            al = amp_leaf * W / 720.0
            sway = noise_field(H, W, t[i], waves_l[:2], 90.0, 1.2); flut = noise_field(H, W, t[i], waves_l[2:], 14.0, 4.0)
            dx = a.dir * al * (0.55 * g[i] + 0.3 * sway + 0.15 * flut) * lm_; dy = al * (0.25 * sway + 0.15 * flut) * lm_
            out = cv2.remap(out, (xx - dx).astype(np.float32), (yy - dy).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        # 1. anchored hair layer
        if a.lock:
            wk = cv2.warpAffine(keyimg, Ms[i], (W, H), flags=cv2.INTER_CUBIC)
            hk = cv2.warpAffine(keyhair, Ms[i], (W, H)) > 127
        else:
            wk = f.copy(); hk = cat == 1
        # 2. wind on the lengths
        brow = float(p[[70, 105, 107, 336, 334, 300], 1].mean()); tip = brow + 2.2 * fw
        sl = np.clip((yy - brow) / (tip - brow), 0, 1)                         # 0 at the roots, 1 at the tips
        wy = sl ** 1.6
        side = np.clip(np.abs(xx - p[:, 0].mean()) / (0.6 * fw), 0, 1)          # strands at the sides move more than the fringe
        wgt = wy * (0.35 + 0.65 * side)
        A = amp_tip * fw
        if A > 0:
            u = (xx - p[:, 0].mean()) / fw
            wc = np.exp(-0.5 * ((u[None] - centres[:, None, None]) / 0.09) ** 2); wc /= wc.sum(0, keepdims=True) + 1e-6
            dq = np.clip(np.round(sl * DELAY).astype(int), 0, int(DELAY))         # tips read the clump spring a little later
            hist = np.stack([Q[:, max(0, i - d)] for d in range(int(DELAY) + 1)], 1)   # NC x delays
            val = np.zeros((H, W), np.float32); vx = np.zeros((H, W), np.float32); vy = np.zeros((H, W), np.float32)
            for c in range(NC):
                qc = hist[c][dq] * c_amp[c]
                vx += wc[c] * qc * np.cos(c_ang[c]); vy += wc[c] * qc * np.sin(c_ang[c])
            flut = noise_field(H, W, t[i], waves_h, 0.12 * fw, 5.0) * (sl ** 2) * 0.18 * g[i]   # fine tip flutter
            dx = wgt * A * (a.dir * vx + flut); dy = wgt * A * (0.35 * vy - 0.10 * vx + 0.5 * flut)
        else:
            dx = np.zeros((H, W), np.float32); dy = np.zeros((H, W), np.float32)
        mx, my = (xx - dx).astype(np.float32), (yy - dy).astype(np.float32)
        wk = cv2.remap(wk, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        hk2 = cv2.remap(hk.astype(np.uint8) * 255, mx, my, cv2.INTER_LINEAR) > 127
        # remove this frame's own hair where the wind-blown layer will not cover it
        cur_hair = cat == 1
        hole = cur_hair & ~cv2.dilate(hk2.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        if hole.any():
            out = cv2.inpaint(out, cv2.dilate(hole.astype(np.uint8) * 255, np.ones((5, 5), np.uint8)), 6, cv2.INPAINT_TELEA)
        # colour match of the hair layer
        m = hk2 & cur_hair
        if m.sum() > 50:
            L1 = cv2.cvtColor(wk, cv2.COLOR_BGR2LAB).astype(np.float32); L2 = cv2.cvtColor(f, cv2.COLOR_BGR2LAB).astype(np.float32)
            for c in range(3): L1[..., c] += L2[..., c][m].mean() - L1[..., c][m].mean()
            wk = cv2.cvtColor(np.clip(L1, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
        alpha = cv2.GaussianBlur(hk2.astype(np.float32), (0, 0), max(0.8, fw / 120))
        skin = cv2.GaussianBlur(((cat == 3) | (cat == 2)).astype(np.float32), (0, 0), max(1.0, fw / 80))   # face and body skin of this frame
        alpha = (alpha * (1 - skin))[..., None]   # hair never drawn over skin: no strands across the face
        out = (wk.astype(np.float32) * alpha + out.astype(np.float32) * (1 - alpha)).astype(np.uint8)
        # 3. the face always on top
        fm = np.zeros((H, W), np.uint8); cv2.fillPoly(fm, [p[OVAL].astype(np.int32)], 255)
        cut = int(brow - 0.18 * fw); fm[:max(0, cut)] = 0
        fa = cv2.GaussianBlur(cv2.erode(fm, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), max(1.0, fw / 60))[..., None] / 255
        out = (f.astype(np.float32) * fa + out.astype(np.float32) * (1 - fa)).astype(np.uint8)
        rep.append({"t": round(t[i], 3), "gust": round(float(g[i]), 3), "tip_px": round(float(A * g[i]), 1)})
        enc.stdin.write(out.tobytes())
    enc.stdin.close(); enc.wait()
    if a.report: json.dump({"wind": a.wind, "key": K, "frames": rep}, open(a.report, "w"), indent=1)
    print(json.dumps({"wind": a.wind, "key_frame": K, "tip_px_max": max([r["tip_px"] for r in rep] or [0])}))

if __name__ == "__main__":
    main()
