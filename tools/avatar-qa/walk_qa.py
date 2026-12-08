#!/usr/bin/env python3
"""Walking-shot QA (CPU): hair stability, body height and foot sliding, per frame.

usage: walk_qa.py VIDEO --models DIR [--csv out.csv]
Hair: MediaPipe multiclass selfie segmentation on an upscaled head crop. For each frame, relative to the face
(width of the face landmarks = 1): hair area, hair width, hair height above the brows, and hairline gap
(distance from the brow line to where hair begins over the forehead). Sudden changes = hair changing shape.
Body: MediaPipe Pose. Head-top-to-heel height in px (stable when the camera keeps the same distance) and each
foot's horizontal/vertical motion while it is the lower (supporting) foot, compared with the floor's own motion
(optical flow beside the feet) -> foot slip in px per frame.
"""
import argparse, csv, json
import cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--models", required=True); ap.add_argument("--csv")
    a = ap.parse_args(); M = a.models.rstrip("/")
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M}/face_landmarker.task")))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=f"{M}/selfie_multiclass.tflite"), output_category_mask=True))
    pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M}/pose_landmarker_lite.task")))
    cap = cv2.VideoCapture(a.video); fps = cap.get(5); rows = []; prev = None; i = 0
    while True:
        ok, f = cap.read()
        if not ok: break
        H, W = f.shape[:2]; r = {"frame": i, "t": round(i / fps, 3)}
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        pr = pose.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB))).pose_landmarks
        if pr:
            p = pr[0]
            for nm, k in (("lheel", 29), ("rheel", 30), ("ltoe", 31), ("rtoe", 32), ("nose", 0)):
                r[nm + "_x"], r[nm + "_y"] = p[k].x * W, p[k].y * H
            if prev is not None:   # floor motion beside the feet
                fy = int(max(r["lheel_y"], r["rheel_y"])); y0, y1 = max(0, fy - 30), min(H, fy + 10)
                fl = cv2.calcOpticalFlowFarneback(prev[y0:y1], g[y0:y1], None, 0.5, 3, 15, 3, 5, 1.1, 0)
                xs = int(min(r["lheel_x"], r["rheel_x"]) - 80); xe = int(max(r["lheel_x"], r["rheel_x"]) + 80)
                side = np.concatenate([fl[:, :max(1, xs)], fl[:, min(W - 1, xe):]], 1).reshape(-1, 2)
                r["floor_dx"], r["floor_dy"] = [float(v) for v in np.median(side, 0)]
        # head crop, upscaled
        x0, x1, y0, y1 = int(W * .2), int(W * .8), 0, int(H * .45)
        k = 3; sub = cv2.resize(f[y0:y1, x0:x1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(sub, cv2.COLOR_BGR2RGB))
        fr = face.detect(im).face_landmarks
        if fr:
            P = np.array([[q.x * sub.shape[1], q.y * sub.shape[0]] for q in fr[0]]); fw = np.ptp(P[:, 0])
            hair = np.squeeze(seg.segment(im).category_mask.numpy_view()) == 1
            ys, xs_ = np.nonzero(hair)
            brow = P[[70, 105, 107, 336, 334, 300], 1].mean()
            cx = P[:, 0].mean()
            if len(ys):
                r["hair_area"] = len(ys) / fw ** 2
                r["hair_w"] = float(np.ptp(xs_)) / fw
                r["hair_top"] = (brow - ys.min()) / fw
                col = hair[:int(brow), int(cx) - 3:int(cx) + 3].any(1)   # hairline straight above face centre
                r["hairline_gap"] = (brow - (np.nonzero(col)[0].max() if col.any() else brow)) / fw
                r["face_px"] = fw / k
        rows.append(r); prev = g; i += 1
    keys = sorted({kk for r in rows for kk in r}, key=lambda s: (s not in ("frame", "t"), s))
    if a.csv:
        with open(a.csv, "w", newline="") as fh:
            w = csv.DictWriter(fh, keys); w.writeheader(); w.writerows(rows)
    # summary
    def series(n): return np.array([r.get(n, np.nan) for r in rows], float)
    out = {"frames": len(rows), "fps": fps}
    for n in ("hair_area", "hair_w", "hair_top", "hairline_gap"):
        s = series(n); d = np.abs(np.diff(s))
        out[n] = {"mean": round(float(np.nanmean(s)), 3), "cv": round(float(np.nanstd(s) / np.nanmean(s)), 3),
                  "max_jump": round(float(np.nanmax(d)), 3), "jump_at": round(float(np.nanargmax(d) / fps), 2)}
    # foot slip: supporting foot = the lower heel; its motion minus floor motion
    slips = []
    for j in range(1, len(rows)):
        a0, a1 = rows[j - 1], rows[j]
        if "floor_dx" not in a1 or "lheel_y" not in a0: continue
        side = "l" if a1["lheel_y"] > a1["rheel_y"] else "r"
        if ("l" if a0["lheel_y"] > a0["rheel_y"] else "r") != side: continue
        dx = a1[side + "heel_x"] - a0[side + "heel_x"]; dy = a1[side + "heel_y"] - a0[side + "heel_y"]
        slips.append((abs(dx - a1["floor_dx"]), abs(dy - a1["floor_dy"]), a1["t"]))
    if slips:
        sx = np.array([s[0] for s in slips]); out["foot_slip_px"] = {"median": round(float(np.median(sx)), 2), "p95": round(float(np.percentile(sx, 95)), 2),
                                                                     "worst_t": slips[int(np.argmax(sx))][2]}
    hgt = series("lheel_y") * 0 + np.maximum(series("lheel_y"), series("rheel_y")) - series("nose_y")
    out["nose_to_heel_px"] = {"mean": round(float(np.nanmean(hgt)), 1), "cv": round(float(np.nanstd(hgt) / np.nanmean(hgt)), 3)}
    print(json.dumps(out, indent=1))

if __name__ == "__main__":
    main()
