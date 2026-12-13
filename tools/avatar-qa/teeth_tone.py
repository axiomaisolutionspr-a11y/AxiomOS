#!/usr/bin/env python3
"""Make yellow/brown generated teeth a natural ivory, only inside the inner lip contour.

usage: teeth_tone.py IN.mp4 OUT.mp4 --model face_landmarker.task [--keep 0.45] [--lift 1.05] [--report r.json]

Per frame: MediaPipe inner-lip polygon → inside it, pixels bright enough to be teeth (Lab L* > 52 % and not the dark
mouth cavity) get their yellow (b*) and red (a*) pulled toward neutral by `keep` and their lightness lifted a little.
The mask is feathered so the edge of the lips never changes. Audio is copied untouched.
"""
import argparse, json, subprocess
import numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("out"); ap.add_argument("--model", required=True)
    ap.add_argument("--keep", type=float, default=0.45); ap.add_argument("--lift", type=float, default=1.05); ap.add_argument("--report"); ap.add_argument("--lmin", type=float, default=0.52)
    a = ap.parse_args()
    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=a.model),
                                                                                running_mode=vision.RunningMode.VIDEO))
    cap = cv2.VideoCapture(a.inp); fps = cap.get(5); W = int(cap.get(3)); H = int(cap.get(4))
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
                            "-i", a.inp, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "16", "-preset", "medium",
                            "-pix_fmt", "yuv420p", "-c:a", "copy", a.out], stdin=subprocess.PIPE)
    i = 0; touched = 0; before, after = [], []
    while True:
        ok, f = cap.read()
        if not ok: break
        r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), int(i * 1000 / fps))
        if r.face_landmarks:
            P = np.array([[q.x * W, q.y * H] for q in r.face_landmarks[0]])[INNER].astype(np.int32)
            m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [P], 255)
            if m.sum() > 255 * 30:
                lab = cv2.cvtColor(f, cv2.COLOR_BGR2LAB).astype(np.float32)
                teeth = (m > 0) & (lab[..., 0] > a.lmin * 255) & (lab[..., 2] > 128)
                if teeth.sum() > 20:
                    w = cv2.GaussianBlur(teeth.astype(np.float32), (0, 0), 1.5) * (cv2.erode(m, np.ones((3, 3), np.uint8)) > 0)
                    before.append(float(lab[..., 2][teeth].mean()))
                    for ch in (1, 2): lab[..., ch] = lab[..., ch] * (1 - w) + (128 + (lab[..., ch] - 128) * a.keep) * w
                    lab[..., 0] = np.clip(lab[..., 0] * (1 - w) + lab[..., 0] * a.lift * w, 0, 255)
                    after.append(float(lab[..., 2][teeth].mean()))
                    f = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR); touched += 1
        enc.stdin.write(f.tobytes()); i += 1
    enc.stdin.close(); enc.wait()
    rep = {"frames": i, "frames_touched": touched, "teeth_b_mean_before": round(float(np.mean(before)), 1) if before else None,
           "teeth_b_mean_after": round(float(np.mean(after)), 1) if after else None}
    print(json.dumps(rep))
    if a.report: json.dump(rep, open(a.report, "w"), indent=1)


if __name__ == "__main__":
    main()
