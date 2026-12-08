#!/usr/bin/env python3
"""How much the hair SHAPE changes, with the head motion removed.

usage: hair_shape_qa.py VIDEO --models DIR [--key 45]
Every frame's hair mask is mapped back into the key frame's head pose (inverse of the face similarity transform)
and compared with the key frame's hair mask: IoU over the whole hair, over the roots/crown (above ear level) and
over the lengths/tips (below ear level). Also the frame-to-frame IoU (flicker: strands that pop in and out).
1.0 = identical shape. Prints mean, minimum and where the minimum is.
"""
import argparse, json, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
STABLE = [33,133,362,263,70,105,107,336,334,300,1,4,6,168,61,291,13,14,0,17,199,152]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--models", required=True); ap.add_argument("--key", type=int, default=45)
    a = ap.parse_args(); M = a.models.rstrip("/")
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M}/face_landmarker.task")))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=f"{M}/selfie_multiclass.tflite"), output_category_mask=True))
    cap = cv2.VideoCapture(a.video); fps = cap.get(5); W = int(cap.get(3)); H = int(cap.get(4)); P, HM = [], []
    while True:
        ok, f = cap.read()
        if not ok: break
        sub = cv2.resize(f[0:int(H * .45), int(W * .2):int(W * .8)], None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(sub, cv2.COLOR_BGR2RGB))
        r = face.detect(im).face_landmarks
        P.append(np.array([[q.x * sub.shape[1], q.y * sub.shape[0]] for q in r[0]], np.float32) if r else None)
        HM.append((np.squeeze(seg.segment(im).category_mask.numpy_view()) == 1).astype(np.uint8))
    K = a.key; sh, sw = HM[K].shape; key = HM[K].astype(bool); y_ear = P[K][[234, 454], 1].mean()
    top = np.zeros_like(key); top[:int(y_ear)] = True
    def iou(x, y, m): x, y = x & m, y & m; u = (x | y).sum(); return float((x & y).sum() / u) if u else 1.0
    res = {"all": [], "roots": [], "tips": [], "flicker": []}; back = []
    for i in range(len(HM)):
        if P[i] is None: back.append(None); continue
        Mi, _ = cv2.estimateAffinePartial2D(P[i][STABLE], P[K][STABLE])
        b = cv2.warpAffine(HM[i] * 255, Mi, (sw, sh)) > 127; back.append(b)
        res["all"].append(iou(b, key, np.ones_like(key))); res["roots"].append(iou(b, key, top)); res["tips"].append(iou(b, key, ~top))
        if i and back[i - 1] is not None: res["flicker"].append(iou(b, back[i - 1], np.ones_like(key)))
    out = {k: {"mean": round(float(np.mean(v)), 3), "min": round(float(np.min(v)), 3), "min_t": round(float(np.argmin(v)) / fps, 2)} for k, v in res.items()}
    print(json.dumps(out))

if __name__ == "__main__":
    main()
