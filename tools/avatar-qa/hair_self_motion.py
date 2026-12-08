#!/usr/bin/env python3
"""How much does the hair move ON ITS OWN, and in separate locks or as one block? One clip at a time.

usage: hair_self_motion.py VIDEO.mp4 --models DIR [--seconds 7.35] [--json out.json]

For clips that were generated separately (different acting), comparing two clips frame by frame mixes head pose
into the result. This measures each clip by itself: dense optical flow between consecutive frames, minus the head's
own motion (an affine model fitted to the flow on the face skin, MediaPipe multiclass class 3). What is left in the
hair lengths below the brows (class 1) is the hair's own motion: wind, inertia, bounce.
  resid_p95     95th percentile of that residual motion, in % of face width per second
  resid_mean    its mean (same unit)
  band_corr     mean correlation over time between neighbouring vertical bands (0.15 face widths) of the residual
                horizontal motion — 1 = the whole side moves in step (one block); lower = separate locks
  band_cv       spread between bands of the residual magnitude (std/mean) — 0 = all bands move the same amount
  root_resid    residual at the roots (hair above the brows) in the same unit — should stay low
  bg_resid      residual on the background (class 0) above the shoulders, to see the leaves move with the wind
"""
import argparse, json
import numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions


def affine_fit(pts, flow):
    A = np.c_[pts, np.ones(len(pts))]
    cx, *_ = np.linalg.lstsq(A, flow[:, 0], rcond=None); cy, *_ = np.linalg.lstsq(A, flow[:, 1], rcond=None)
    return cx, cy


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--models", required=True)
    ap.add_argument("--seconds", type=float, default=0); ap.add_argument("--json"); ap.add_argument("--scale", type=float, default=0.5)
    a = ap.parse_args(); M = a.models.rstrip("/")
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M}/face_landmarker.task")))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=f"{M}/selfie_multiclass.tflite"), output_category_mask=True))
    cap = cv2.VideoCapture(a.video); fps = cap.get(5) or 25
    nmax = int(a.seconds * fps) if a.seconds else 10 ** 9
    prev = None; i = 0
    bands_t, mags, roots, bgs = [], [], [], []
    while i < nmax:
        ok, f = cap.read()
        if not ok: break
        g = cv2.cvtColor(cv2.resize(f, None, fx=a.scale, fy=a.scale, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        if prev is not None:
            H, W = f.shape[:2]; im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
            r = face.detect(im).face_landmarks
            if r:
                P = np.array([[q.x * W, q.y * H] for q in r[0]]) * a.scale
                fw = np.ptp(P[:, 0]); cx = P[:, 0].mean(); brow = P[[105, 334], 1].mean()
                cls = cv2.resize(seg.segment(im).category_mask.numpy_view(), (g.shape[1], g.shape[0]), interpolation=cv2.INTER_NEAREST)
                fl = cv2.calcOpticalFlowFarneback(prev, g, None, 0.5, 4, 21, 3, 7, 1.5, 0)
                ys, xs = np.nonzero(cls == 3)
                if len(xs) > 200:
                    k = np.random.default_rng(i).choice(len(xs), min(4000, len(xs)), replace=False)
                    cxa, cya = affine_fit(np.c_[xs[k], ys[k]], fl[ys[k], xs[k]])
                    yy, xx = np.mgrid[0:g.shape[0], 0:g.shape[1]]
                    pred = np.dstack([cxa[0] * xx + cxa[1] * yy + cxa[2], cya[0] * xx + cya[1] * yy + cya[2]])
                    res = (fl - pred) * fps / fw * 100      # % face width per second
                    mag = np.hypot(res[..., 0], res[..., 1])
                    hair = cls == 1
                    lengths = hair & (yy > brow); top = hair & (yy <= brow)
                    bg = (cls == 0) & (yy < P[152, 1] + 0.3 * fw)
                    if lengths.sum() > 100: mags.append(mag[lengths])
                    if top.sum() > 50: roots.append(float(np.median(mag[top])))
                    if bg.sum() > 100: bgs.append(float(np.median(mag[bg])))
                    row = []
                    for side in (-1, 1):
                        for b in range(8):
                            x0 = cx + side * (0.35 + 0.15 * b) * fw; x1 = x0 + side * 0.15 * fw
                            sel = lengths & (xx >= min(x0, x1)) & (xx < max(x0, x1))
                            row.append(float(res[..., 0][sel].mean()) if sel.sum() > 30 else np.nan)
                    bands_t.append(row)
        prev = g; i += 1
    B = np.array(bands_t)
    corrs, cvs = [], []
    for s in (0, 8):
        for b in range(7):
            x, y = B[:, s + b], B[:, s + b + 1]; ok = ~np.isnan(x) & ~np.isnan(y)
            if ok.sum() > 20 and x[ok].std() > 1e-6 and y[ok].std() > 1e-6: corrs.append(np.corrcoef(x[ok], y[ok])[0, 1])
    absB = np.abs(B)
    for t in range(len(B)):
        v = absB[t][~np.isnan(absB[t])]
        if len(v) > 3 and v.mean() > 1e-6: cvs.append(v.std() / v.mean())
    allm = np.concatenate(mags) if mags else np.zeros(1)
    out = {"video": a.video.split("/")[-1], "frames": len(B), "resid_p95": round(float(np.percentile(allm, 95)), 1),
           "resid_mean": round(float(allm.mean()), 1), "band_corr": round(float(np.mean(corrs)), 2) if corrs else None,
           "band_cv": round(float(np.mean(cvs)), 2) if cvs else None, "root_resid": round(float(np.mean(roots)), 1) if roots else None,
           "bg_resid": round(float(np.mean(bgs)), 1) if bgs else None}
    print(json.dumps(out))
    if a.json: json.dump(out, open(a.json, "w"), indent=1)


if __name__ == "__main__":
    main()
