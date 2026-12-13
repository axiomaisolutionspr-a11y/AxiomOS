#!/usr/bin/env python3
"""Hair lock for generated clips: anchor the roots, parting and crown to one key frame, keep the tips free.

usage: hair_lock.py IN.mp4 OUT.mp4 --models DIR [--key 45] [--sigma 1.0] [--release 0.45]
Per frame (head crop upscaled x3): face landmarks give a similarity transform from the key frame's head to this
frame's head (smoothed over time with a centred Gaussian, so there is no lag). The key frame's hair (MediaPipe
multiclass segmentation, class hair) is warped with the head and pasted over this frame's hair from the top of the
head down to ear level; below that the weight fades to zero over `release` x face width, so the lengths and tips
keep the generated frame's own swing (secondary motion). Hair the generated frame grew outside the key silhouette in
the crown zone is removed by inpainting from the surrounding background before the paste. Colour of the pasted
hair is matched to this frame in Lab. Nothing below the ear-to-shoulder band or outside the head crop changes.
"""
import argparse, subprocess
import cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

STABLE = [33,133,362,263,70,105,107,336,334,300,1,4,6,168,61,291,13,14,0,17,199,152]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("inp"); ap.add_argument("out"); ap.add_argument("--models", required=True)
    ap.add_argument("--key", type=int, default=45); ap.add_argument("--sigma", type=float, default=1.0)
    ap.add_argument("--release", type=float, default=0.45); ap.add_argument("--up", type=int, default=3)
    ap.add_argument("--full", action="store_true", help="lock the whole hair (lengths too) and rebuild the tips' sway with a spring")
    ap.add_argument("--stiff", type=float, default=0.35, help="spring stiffness per frame (higher = tips follow the head faster)")
    ap.add_argument("--damp", type=float, default=0.55, help="spring damping (higher = less bounce)")
    ap.add_argument("--gain", type=float, default=1.0, help="how much of the lag shows at the very tips")
    a = ap.parse_args()
    M_ = a.models.rstrip("/")
    face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=f"{M_}/face_landmarker.task")))
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=f"{M_}/selfie_multiclass.tflite"), output_category_mask=True))
    cap = cv2.VideoCapture(a.inp); fps = cap.get(5); W = int(cap.get(3)); H = int(cap.get(4))
    k = a.up; x0, y0, x1, y1 = int(W * .2), 0, int(W * .8), int(H * .45)
    frames, subs, P, hair = [], [], [], []
    while True:
        ok, f = cap.read()
        if not ok: break
        sub = cv2.resize(f[y0:y1, x0:x1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        im = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(sub, cv2.COLOR_BGR2RGB))
        r = face.detect(im).face_landmarks
        frames.append(f); subs.append(sub)
        P.append(np.array([[q.x * sub.shape[1], q.y * sub.shape[0]] for q in r[0]], np.float32) if r else None)
        hair.append(np.squeeze(seg.segment(im).category_mask.numpy_view()) == 1)
    n = len(frames); idx = [i for i in range(n) if P[i] is not None]
    def smooth(arr):
        out = [None] * n
        for i in idx:
            w = np.array([np.exp(-0.5 * ((j - i) / a.sigma) ** 2) for j in idx]); w /= w.sum()
            out[i] = sum(wj * arr[j] for wj, j in zip(w, idx))
        return out
    Ps = smooth(P); K = a.key
    keysub, keyhair = subs[K], hair[K].astype(np.uint8) * 255
    Ms = smooth([cv2.estimateAffinePartial2D(Ps[K][STABLE], Ps[i][STABLE])[0] if Ps[i] is not None else None for i in range(n)])
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
                            "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", a.out], stdin=subprocess.PIPE)
    sh, sw = subs[0].shape[:2]
    # secondary motion: the tips follow the head through a damped spring, so they trail it by a frame or two
    kc = Ps[K].mean(0); lag = [np.zeros(2, np.float32)] * n
    if a.full:
        q = None; v = np.zeros(2, np.float32)
        for i in range(n):
            if Ms[i] is None: continue
            pos = Ms[i][:, :2] @ kc + Ms[i][:, 2]
            if q is None: q = pos.copy()
            v = v + a.stiff * (pos - q) - a.damp * v; q = q + v
            lag[i] = (q - pos).astype(np.float32) * a.gain
    for i, f in enumerate(frames):
        if Ms[i] is None: enc.stdin.write(f.tobytes()); continue
        sub = subs[i].copy(); p = Ps[i]; fw = float(np.ptp(p[:, 0]))
        wk = cv2.warpAffine(keysub, Ms[i], (sw, sh), flags=cv2.INTER_CUBIC)
        hk = cv2.warpAffine(keyhair, Ms[i], (sw, sh), flags=cv2.INTER_LINEAR) > 127
        y_ear = float(p[[234, 454], 1].mean())
        yy = np.arange(sh, dtype=np.float32)[:, None]
        if a.full:
            crown = np.ones((sh, sw), np.float32)
            # bend the locked lengths by the spring lag: 0 at the ears, full at the tips (about 1.3 face widths lower)
            wtip = np.clip((yy - y_ear) / (1.3 * fw), 0, 1) ** 1.5 * np.ones((1, sw), np.float32)
            gx, gy = np.meshgrid(np.arange(sw, dtype=np.float32), np.arange(sh, dtype=np.float32))
            mx = gx - wtip * lag[i][0]; my = gy - wtip * lag[i][1]
            wk = cv2.remap(cv2.warpAffine(keysub, Ms[i], (sw, sh), flags=cv2.INTER_CUBIC), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            hk = cv2.remap((cv2.warpAffine(keyhair, Ms[i], (sw, sh), flags=cv2.INTER_LINEAR) > 127).astype(np.uint8) * 255, mx, my, cv2.INTER_LINEAR) > 127
        else:
            crown = np.clip(1 - (yy - y_ear) / (a.release * fw), 0, 1) * np.ones((1, sw), np.float32)
        # hair the frame grew outside the key silhouette, in the crown zone -> background
        extra = (hair[i] & ~cv2.dilate(hk.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)) & (crown > 0.5)
        if extra.any():
            sub = cv2.inpaint(sub, cv2.dilate(extra.astype(np.uint8) * 255, np.ones((5, 5), np.uint8)), 7, cv2.INPAINT_TELEA)
        w = (cv2.GaussianBlur(hk.astype(np.float32), (0, 0), max(1.0, fw / 60)) * crown)[..., None]
        # colour match of the pasted hair
        m = hk & (crown > 0.5) & hair[i]
        if m.sum() > 50:
            L1 = cv2.cvtColor(wk, cv2.COLOR_BGR2LAB).astype(np.float32); L2 = cv2.cvtColor(subs[i], cv2.COLOR_BGR2LAB).astype(np.float32)
            for c in range(3): L1[..., c] += L2[..., c][m].mean() - L1[..., c][m].mean()
            wk = cv2.cvtColor(np.clip(L1, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
        out = (wk.astype(np.float32) * w + sub.astype(np.float32) * (1 - w)).astype(np.uint8)
        f = f.copy(); f[y0:y1, x0:x1] = cv2.resize(out, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
        enc.stdin.write(f.tobytes())
    enc.stdin.close(); enc.wait(); print("hair locked to frame", K, "on", len(idx), "of", n)

if __name__ == "__main__":
    main()
