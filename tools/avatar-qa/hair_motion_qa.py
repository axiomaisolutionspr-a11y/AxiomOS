#!/usr/bin/env python3
"""Does the hair move as strands or as one block? Compares a wind version with the no-wind version of the SAME clip.

usage: hair_motion_qa.py NOWIND.mp4 WIND.mp4 --models DIR [--step 2]
Optical flow from the no-wind frame to the wind frame isolates what the wind added. In the hair below the brows
(MediaPipe hair class), split into vertical bands 0.15 face-widths wide:
  amp_p95      how far the lengths/tips moved (px, 95th percentile)
  band_cv      how different the bands move from each other (std / mean of band displacement) — 0 = one block
  band_corr    mean correlation over time between neighbouring bands' horizontal displacement — 1 = all in step
  root_px      wind displacement at the roots (should stay ~0)
  tip_lag_s    time by which the tips trail the mid-lengths (cross-correlation peak)
"""
import argparse, json, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("a"); ap.add_argument("b"); ap.add_argument("--models", required=True); ap.add_argument("--step", type=int, default=2)
    a = ap.parse_args(); M = a.models.rstrip("/")
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M}/face_landmarker.task")))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=f"{M}/selfie_multiclass.tflite"), output_category_mask=True))
    A, B = cv2.VideoCapture(a.a), cv2.VideoCapture(a.b); fps = A.get(5)
    bands_t, roots, amps, mid_t, tip_t = [], [], [], [], []; i = 0
    while True:
        ok1, fa = A.read(); ok2, fb = B.read()
        if not (ok1 and ok2): break
        if i % a.step == 0:
            H, W = fa.shape[:2]; im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fa, cv2.COLOR_BGR2RGB))
            r = face.detect(im).face_landmarks
            if r:
                P = np.array([[q.x * W, q.y * H] for q in r[0]]); fw = np.ptp(P[:, 0]); cx = P[:, 0].mean()
                brow = P[[70, 105, 107, 336, 334, 300], 1].mean(); ear = P[[234, 454], 1].mean()
                hair = np.squeeze(seg.segment(im).category_mask.numpy_view()) == 1
                fl = cv2.calcOpticalFlowFarneback(cv2.cvtColor(fa, cv2.COLOR_BGR2GRAY), cv2.cvtColor(fb, cv2.COLOR_BGR2GRAY), None, 0.5, 3, 15, 3, 5, 1.1, 0)
                dx = fl[..., 0]; mag = np.linalg.norm(fl, axis=2)
                y0, y1 = int(brow), int(ear + 1.5 * fw)
                low = np.zeros_like(hair); low[y0:y1] = True; hl = hair & low
                rz = np.zeros_like(hair); rz[int(brow - 0.9 * fw):int(brow - 0.25 * fw)] = True
                roots.append(float(mag[hair & rz].mean()) if (hair & rz).any() else 0)
                if hl.any(): amps.append(float(np.percentile(mag[hl], 95)))
                edges = np.arange(cx - 1.6 * fw, cx + 1.6 * fw, 0.15 * fw); row = []
                for e0 in edges:
                    m = hl.copy(); m[:, :max(0, int(e0))] = False; m[:, int(e0 + 0.15 * fw):] = False
                    row.append(float(dx[m].mean()) if m.sum() > 30 else np.nan)
                bands_t.append(row)
                mm = hair.copy(); mm[:int(ear)] = False; mm[int(ear + 0.4 * fw):] = False
                tt = hair.copy(); tt[:int(ear + 0.8 * fw)] = False; tt[int(ear + 1.5 * fw):] = False
                mid_t.append(float(dx[mm].mean()) if mm.any() else 0); tip_t.append(float(dx[tt].mean()) if tt.any() else 0)
        i += 1
    Bt = np.array(bands_t)                                   # time x bands
    absd = np.abs(Bt); band_cv = np.nanmean(np.nanstd(absd, 1) / (np.nanmean(absd, 1) + 1e-6))
    cors = []
    for j in range(Bt.shape[1] - 1):
        x, y = Bt[:, j], Bt[:, j + 1]; ok = ~np.isnan(x) & ~np.isnan(y)
        if ok.sum() > 10 and np.std(x[ok]) > 1e-3 and np.std(y[ok]) > 1e-3: cors.append(np.corrcoef(x[ok], y[ok])[0, 1])
    m_, t_ = np.array(mid_t) - np.mean(mid_t), np.array(tip_t) - np.mean(tip_t)
    lags = range(0, 8); cc = [np.corrcoef(m_[:len(m_) - L], t_[L:])[0, 1] if np.std(t_) > 1e-6 else 0 for L in lags]
    print(json.dumps({"amp_p95_px": round(float(np.mean(amps)), 1), "band_cv": round(float(band_cv), 2),
                      "band_corr": round(float(np.mean(cors)) if cors else 1.0, 2), "root_px": round(float(np.mean(roots)), 2),
                      "tip_lag_s": round(float(np.argmax(cc)) * a.step / fps, 2)}))

if __name__ == "__main__":
    main()
