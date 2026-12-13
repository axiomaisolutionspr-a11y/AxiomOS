#!/usr/bin/env python3
"""Keep a character's face in a generated clip where nobody talks (walking, gestures): put the reference face
on every frame, aligned by landmarks, with the alignment smoothed over time so it does not shimmer.

usage: face_transfer_video.py REFERENCE.png IN.mp4 OUT.mp4 face_landmarker.task [--sigma 1.0] [--brow-margin 0.10]
Same method as face_transfer.py (similarity fit on stable landmarks, Lab colour match, feathered face oval), with
two rules learned from QA (6 dic 2026): (1) the patch stops just above the eyebrows, so the forehead, the hairline,
the parting and all the hair stay the generated frame's own and move with the head; (2) the alignment is smoothed
with a centred (zero-phase) Gaussian over time, never a running average, so the patch never lags behind the head.
Frames where no face is found keep their own face. Output has no audio.
"""
import argparse, subprocess, cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
from face_transfer import OVAL, STABLE, landmarks

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("ref"); ap.add_argument("inp"); ap.add_argument("out"); ap.add_argument("model")
    ap.add_argument("--sigma", type=float, default=1.0); ap.add_argument("--brow-margin", type=float, default=0.10)
    ap.add_argument("--up", type=int, default=4); a = ap.parse_args()
    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=a.model)))
    ref = cv2.imread(a.ref); pr = landmarks(lm, ref)
    cap = cv2.VideoCapture(a.inp); fps = cap.get(5); W = int(cap.get(3)); H = int(cap.get(4))
    k = a.up; x0, y0, x1, y1 = int(W * .2), 0, int(W * .8), int(H * .45)
    frames, Ms, pts = [], [], []
    while True:
        ok, f = cap.read()
        if not ok: break
        frames.append(f)
        sub = cv2.resize(f[y0:y1, x0:x1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        pt = landmarks(lm, sub)
        if pt is None: Ms.append(None); pts.append(None); continue
        M, _ = cv2.estimateAffinePartial2D(pr[STABLE], pt[STABLE], method=cv2.LMEDS)
        Ms.append(M); pts.append(pt)
    n = len(frames); idx = [i for i in range(n) if Ms[i] is not None]
    # centred Gaussian smoothing of the 2x3 transforms and of the landmarks (no lag)
    def smooth(arrs):
        out = [None] * n
        for i in idx:
            w = np.array([np.exp(-0.5 * ((j - i) / a.sigma) ** 2) for j in idx]); w /= w.sum()
            out[i] = sum(wj * arrs[j] for wj, j in zip(w, idx))
        return out
    Ms_s, pts_s = smooth(Ms), smooth(pts)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
                            "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", a.out], stdin=subprocess.PIPE)
    done = 0
    for i, f in enumerate(frames):
        if Ms_s[i] is not None:
            sub = cv2.resize(f[y0:y1, x0:x1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
            P = pts_s[i]; fw = float(np.ptp(P[:, 0]))
            warped = cv2.warpAffine(ref, Ms_s[i], (sub.shape[1], sub.shape[0]), flags=cv2.INTER_CUBIC)
            mask = np.zeros(sub.shape[:2], np.uint8); cv2.fillPoly(mask, [P[OVAL].astype(np.int32)], 255)
            cut = int(P[[70, 105, 107, 336, 334, 300], 1].min() - a.brow_margin * fw)   # nothing above the brows
            mask[:max(0, cut)] = 0
            mask = cv2.erode(mask, np.ones((max(3, int(fw) // 25),) * 2, np.uint8))
            soft = cv2.GaussianBlur(mask, (0, 0), max(1.5, fw / 30)).astype(np.float32)[..., None] / 255
            L1 = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32); L2 = cv2.cvtColor(sub, cv2.COLOR_BGR2LAB).astype(np.float32); m = mask > 0
            for c in range(3):
                a1, s1 = L1[..., c][m].mean(), L1[..., c][m].std() + 1e-3; a2, s2 = L2[..., c][m].mean(), L2[..., c][m].std() + 1e-3
                L1[..., c] = (L1[..., c] - a1) * (s2 / s1 if c == 0 else 1.0) + a2
            warped = cv2.cvtColor(np.clip(L1, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
            blended = (warped.astype(np.float32) * soft + sub.astype(np.float32) * (1 - soft)).astype(np.uint8)
            f = f.copy(); f[y0:y1, x0:x1] = cv2.resize(blended, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA); done += 1
        enc.stdin.write(f.tobytes())
    enc.stdin.close(); enc.wait(); print("frames with face fixed:", done, "of", n)


if __name__ == "__main__":
    main()
