#!/usr/bin/env python3
"""Put a character's reference face onto another image of the same character (identity fix, CPU).

usage: face_transfer.py REFERENCE.png TARGET.png OUT.png face_landmarker.task [--upscale 4]
Finds the face in both with MediaPipe (the target's small face is found on an upscaled crop), aligns the
reference face to the target face by a least-squares similarity fit on stable landmarks (eyes, brows, nose,
mouth), matches its colour to the target skin in Lab, and blends it in with a feathered face-oval mask.
Only pixels inside the face oval change; hair, ears, neck, clothes and body stay as they are.
"""
import argparse, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
STABLE = [33,133,362,263,70,105,107,336,334,300,1,4,6,168,61,291,13,14,0,17,199,152]

def landmarks(lm, img):
    r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))).face_landmarks
    if not r: return None
    h, w = img.shape[:2]
    return np.array([[p.x * w, p.y * h] for p in r[0]], np.float32)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("ref"); ap.add_argument("target"); ap.add_argument("out"); ap.add_argument("model")
    ap.add_argument("--upscale", type=int, default=4); a = ap.parse_args()
    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=a.model)))
    ref = cv2.imread(a.ref); tgt = cv2.imread(a.target); H, W = tgt.shape[:2]
    pr = landmarks(lm, ref)
    pt = landmarks(lm, tgt); box = (0, 0, W, H); k = 1
    if pt is None:  # small face: search the upper middle of the frame, upscaled
        x0, y0, x1, y1 = int(W * .25), 0, int(W * .75), int(H * .35); k = a.upscale
        sub = cv2.resize(tgt[y0:y1, x0:x1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        pt = landmarks(lm, sub); box = (x0, y0, x1, y1)
        if pt is None: raise SystemExit("no face found in target")
    else:
        sub = tgt.copy()
    M, _ = cv2.estimateAffinePartial2D(pr[STABLE], pt[STABLE], method=cv2.LMEDS)
    warped = cv2.warpAffine(ref, M, (sub.shape[1], sub.shape[0]), flags=cv2.INTER_AREA if k == 1 else cv2.INTER_CUBIC)
    oval_t = pt[OVAL].astype(np.int32)
    mask = np.zeros(sub.shape[:2], np.uint8); cv2.fillPoly(mask, [oval_t], 255)
    fw = int(np.ptp(pt[:, 0]))
    mask = cv2.erode(mask, np.ones((max(3, fw // 25),) * 2, np.uint8))
    soft = cv2.GaussianBlur(mask, (0, 0), max(1.5, fw / 30)).astype(np.float32)[..., None] / 255
    # colour match in Lab inside the face
    L1 = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32); L2 = cv2.cvtColor(sub, cv2.COLOR_BGR2LAB).astype(np.float32)
    m = mask > 0
    for c in range(3):
        a1, s1 = L1[..., c][m].mean(), L1[..., c][m].std() + 1e-3; a2, s2 = L2[..., c][m].mean(), L2[..., c][m].std() + 1e-3
        L1[..., c] = (L1[..., c] - a1) * (s2 / s1 if c == 0 else 1.0) + a2
    warped = cv2.cvtColor(np.clip(L1, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    blended = (warped.astype(np.float32) * soft + sub.astype(np.float32) * (1 - soft)).astype(np.uint8)
    out = tgt.copy()
    if k == 1:
        out = blended
    else:
        x0, y0, x1, y1 = box
        out[y0:y1, x0:x1] = cv2.resize(blended, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    cv2.imwrite(a.out, out); print("ok", a.out, "face px", fw // k)

if __name__ == "__main__":
    main()
