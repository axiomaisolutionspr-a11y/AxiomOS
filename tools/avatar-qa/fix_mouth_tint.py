#!/usr/bin/env python3
"""Remove cyan/teal colour casts inside the mouth of a talking-avatar video.

Generators sometimes paint teeth or tongue turquoise for a few frames. This finds the inner-mouth
polygon with MediaPipe Face Landmarker on every frame and, only inside it, pulls pixels whose hue
is cyan/teal back to a neutral warm tone with the same brightness (teeth stay white, the dark
mouth cavity stays dark). Nothing outside the lips is touched.

usage: python3 fix_mouth_tint.py in.mp4 out.mp4 face_landmarker.task [--report report.json]
The output has no audio; mux the voice afterwards (post.py does).
"""
import argparse, json, subprocess
import cv2, numpy as np, mediapipe as mp

# inner-lip ring (MediaPipe face mesh indices)
INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]


def teal_mask(bgr):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    h, s, v = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255  # hue in degrees
    b, g, r = [bgr[..., i].astype(np.float32) for i in range(3)]
    cyanish = ((h > 140) & (h < 210) & (s > 0.10) & (v > 0.12)).astype(np.float32)
    # healthy teeth/tongue are warm (red >= green); teal shows as green/blue catching up with red.
    # soft weight: 0 at g-r = -12, 1 at g-r >= 0 (bright pixels only)
    greenish = np.clip((g - r + 12) / 12.0, 0, 1) * ((b - r) > -18) * (v > 0.30)
    return np.maximum(cyanish, greenish).astype(np.float32)


def fix_frame(bgr, poly):
    H, W = bgr.shape[:2]
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [poly], 255)
    m = cv2.dilate(m, np.ones((9, 9), np.uint8))
    region = (m > 0).astype(np.float32)
    t = teal_mask(bgr) * region
    t = cv2.GaussianBlur(t, (5, 5), 0)
    n = int((t > 0.3).sum())
    if n == 0:
        return chroma_floor(bgr, region), 0
    lum = (0.299 * bgr[..., 2] + 0.587 * bgr[..., 1] + 0.114 * bgr[..., 0]).astype(np.float32)
    # neutral warm tone at the same brightness: teeth -> ivory, dark cavity -> dark warm
    tgt = np.stack([lum * 0.93, lum * 0.98, np.minimum(lum * 1.04, 255)], -1)
    out = bgr.astype(np.float32) * (1 - t[..., None]) + tgt * t[..., None]
    out = np.clip(out, 0, 255).astype(np.uint8)
    return chroma_floor(out, region), n


def chroma_floor(bgr, region, a_min=2.0, b_min=8.0):
    """Second pass: residual grey-green cast on teeth. In CIELAB, bright mouth pixels (L* > 28) with
    a* below a_min (green side) or b* below b_min (cool) are pulled up to that floor, luminance untouched.
    Healthy teeth measured on clean frames of this avatar: a* ~ +3, b* ~ +10."""
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[..., 0] * 100 / 255
    a = lab[..., 1] - 128; b = lab[..., 2] - 128
    w = cv2.GaussianBlur((region * np.clip((L - 28) / 10, 0, 1)).astype(np.float32), (5, 5), 0)
    a2 = np.where(a < a_min, a + (a_min - a) * w, a)
    b2 = np.where(b < b_min, b + (b_min - b) * w * 0.8, b)
    lab[..., 1] = a2 + 128; lab[..., 2] = b2 + 128
    return cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("inp"); ap.add_argument("out"); ap.add_argument("model")
    ap.add_argument("--report")
    a = ap.parse_args()
    cap = cv2.VideoCapture(a.inp)
    fps = cap.get(cv2.CAP_PROP_FPS); W = int(cap.get(3)); H = int(cap.get(4))
    opts = mp.tasks.vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=a.model),
        running_mode=mp.tasks.vision.RunningMode.VIDEO, num_faces=1)
    lm = mp.tasks.vision.FaceLandmarker.create_from_options(opts)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
                            "-s", f"{W}x{H}", "-r", str(fps), "-i", "-", "-c:v", "libx264",
                            "-crf", "12", "-preset", "slow", "-pix_fmt", "yuv420p", a.out],
                           stdin=subprocess.PIPE)
    per_frame, last_poly, i = [], None, 0
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        res = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,
                                           data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)),
                                  int(i * 1000 / fps))
        if res.face_landmarks:
            pts = res.face_landmarks[0]
            last_poly = np.array([[pts[k].x * W, pts[k].y * H] for k in INNER], np.int32)
        n = 0
        if last_poly is not None:
            fr, n = fix_frame(fr, last_poly)
        per_frame.append({"frame": i, "t": round(i / fps, 3), "teal_px": n})
        enc.stdin.write(fr.tobytes()); i += 1
    enc.stdin.close(); enc.wait()
    touched = [p for p in per_frame if p["teal_px"] > 0]
    rep = {"frames": i, "frames_touched": len(touched),
           "worst": sorted(touched, key=lambda p: -p["teal_px"])[:10]}
    if a.report:
        json.dump(rep, open(a.report, "w"), indent=1)
    print(json.dumps(rep))


if __name__ == "__main__":
    main()
