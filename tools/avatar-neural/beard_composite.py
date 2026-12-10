"""Beard-aware mouth composite (AxiomAI Lip Sync + Hair & Beard Dynamics, v1).

Problem (measured 8 Dec 2026 on Melchor/Gaspar/Baltasar v1): MuseTalk paints the
whole lower-face zone at 256 px, so moustache and beard turn into smooth skin and
lips lose texture; on dark skin the lips come out lighter.

Fix: keep every pixel from the sharp body render (LivePortrait) except the lips,
take only the lips/inner mouth from MuseTalk, then
  1. match lip colour (Lab mean/std) to the character's own lips,
  2. put back fine texture/grain from the body render,
  3. warp the beard below the lower lip so it follows the jaw, with a damped
     spring per band (lower beard lags: secondary motion).

Usage:
  python3 beard_composite.py --body cuerpo.mp4 --mouth m.mp4 --out comp.mp4 [--audio voz.wav]
"""
import argparse, os, subprocess, tempfile
import cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]


def landmarker():
    p = os.environ.get("FACE_LANDMARKER", "/root/models/mediapipe/face_landmarker.task")
    return vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=p)))


def pts(lm, f):
    H, W = f.shape[:2]
    r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB))).face_landmarks
    return None if not r else np.array([[q.x * W, q.y * H] for q in r[0]], np.float32)


def poly_mask(shape, P, idx):
    m = np.zeros(shape[:2], np.float32)
    cv2.fillPoly(m, [P[idx].astype(np.int32)], 1.0)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--body", required=True); ap.add_argument("--mouth", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--audio"); ap.add_argument("--color", type=float, default=1.0); ap.add_argument("--detail", type=float, default=0.8)
    ap.add_argument("--beard-follow", type=float, default=1.0, help="0 = beard static, 1 = follows jaw fully")
    ap.add_argument("--stiffness", type=float, default=0.35, help="spring gain per frame for the beard bands (lower = more lag)")
    ap.add_argument("--closures", help="JSON list of seconds where a bilabial (p/b/m/v) must close the lips; the body's own closed lips are shown there")
    ap.add_argument("--closed-ref", help="still image of the character with relaxed closed lips (e.g. fuente.png); used for p/b/m closures, because the body render may keep the lips parted")
    ap.add_argument("--closure-sigma", type=float, default=0.05)
    a = ap.parse_args()
    closures = np.array(__import__("json").load(open(a.closures)) if a.closures else [], np.float32)
    lm = landmarker()
    ref = cv2.imread(a.closed_ref) if a.closed_ref else None
    PR = pts(lm, ref) if ref is not None else None
    STABLE = [1, 4, 6, 168, 33, 133, 263, 362, 234, 454, 152]
    cb, cm = cv2.VideoCapture(a.body), cv2.VideoCapture(a.mouth)
    fps = cm.get(cv2.CAP_PROP_FPS) or 25
    tmp = tempfile.mkdtemp(); vw = None
    NB = 6; band_y = np.zeros(NB, np.float32); band_v = np.zeros(NB, np.float32)
    lastPB = lastPG = None
    while True:
        okb, B = cb.read(); okm, G = cm.read()
        if not (okb and okm): break
        H, W = B.shape[:2]
        if vw is None: vw = cv2.VideoWriter(os.path.join(tmp, "v.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
        PB, PG = pts(lm, B), pts(lm, G)
        PB = PB if PB is not None else lastPB; PG = PG if PG is not None else lastPG
        if PB is None or PG is None: vw.write(G); continue
        lastPB, lastPG = PB, PG
        mw = float(np.linalg.norm(PB[61] - PB[291]))
        # --- 1. beard follows jaw: vertical displacement of B below the lower lip, damped spring per band
        gap = float(np.linalg.norm(PG[14] - PG[13]))  # inner-lip gap: robust even when the beard confuses the outer contour
        drop = float(np.clip(0.5 * gap, 0, mw * 0.3)) * a.beard_follow  # jaw drop ≈ half the lip gap  # how far MuseTalk's lower lip is below the body's
        for k in range(NB):
            stiff = a.stiffness * (1.0 - 0.12 * k)  # lower bands lag more
            target = drop * (1.0 - k / (NB + 1.5))  # and move less (root anchored to skin, tip hangs)
            band_v[k] = 0.55 * band_v[k] + stiff * (target - band_y[k])
            band_y[k] += band_v[k]
        y0 = PB[17][1]; y1 = min(H - 1, y0 + mw * 2.2)
        ys = np.arange(H, dtype=np.float32)
        t = np.clip((ys - y0) / max(1.0, y1 - y0), 0, 1)
        ramp = np.clip((ys - y0) / (mw * 0.35), 0, 1); ramp = ramp * ramp * (3 - 2 * ramp)  # smooth start, no tear line
        dy_col = np.interp(t * (NB - 1), np.arange(NB), band_y) * ramp
        dy_col *= np.clip((y1 + mw * 0.6 - ys) / (mw * 0.6), 0, 1)  # fade out at the bottom
        cx = PB[[61, 291]].mean(0)[0]; xs = np.arange(W, dtype=np.float32)
        wx = np.exp(-((xs - cx) / (mw * 1.25)) ** 2)  # strongest under the mouth, fading to the cheeks
        mapx, mapy = np.meshgrid(xs, ys)
        mapy = (mapy - dy_col[:, None] * wx[None, :]).astype(np.float32)
        Bw = cv2.remap(B, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        # --- 2. lips only from MuseTalk
        L = poly_mask(B.shape, PG, OUTER)
        L = cv2.dilate(L, np.ones((max(3, int(mw * 0.07)),) * 2, np.uint8))
        L = cv2.GaussianBlur(L, (0, 0), max(1.5, mw * 0.035))[..., None]
        if closures.size:
            tnow = cm.get(cv2.CAP_PROP_POS_FRAMES) / fps - 0.5 / fps
            c = float(np.exp(-((closures - tnow) / a.closure_sigma) ** 2).max())
            if c > 0.02 and PR is not None:
                M, _ = cv2.estimateAffinePartial2D(PR[STABLE], PB[STABLE])
                R = cv2.warpAffine(ref, M, (W, H), borderMode=cv2.BORDER_REFLECT)
                PRw = PR @ M[:, :2].T + M[:, 2]
                zone = np.maximum(poly_mask(B.shape, PB, OUTER), poly_mask(B.shape, PRw, OUTER))
                zone = cv2.GaussianBlur(cv2.dilate(zone, np.ones((max(3, int(mw * 0.12)),) * 2, np.uint8)), (0, 0), mw * 0.05)[..., None]
                B = (B.astype(np.float32) * (1 - zone * c) + R.astype(np.float32) * zone * c).astype(np.uint8)
                Bw = cv2.remap(B, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            L = L * (1.0 - c)  # p/b/m: real closed lips (character's own still, aligned to this frame)
        Gi = G.astype(np.float32)
        # --- 3. lip colour matched to the character's own lips (body render, same frame)
        lipG = (poly_mask(G.shape, PG, OUTER) - poly_mask(G.shape, PG, INNER)) > 0.5
        lipB = (poly_mask(B.shape, PB, OUTER) - poly_mask(B.shape, PB, INNER)) > 0.5
        if a.color > 0 and lipG.sum() > 30 and lipB.sum() > 30:
            labG = cv2.cvtColor(G, cv2.COLOR_BGR2LAB).astype(np.float32); labB = cv2.cvtColor(B, cv2.COLOR_BGR2LAB).astype(np.float32)
            mg, sg = labG[lipG].mean(0), labG[lipG].std(0) + 1e-3; mb, sb = labB[lipB].mean(0), labB[lipB].std(0) + 1e-3
            ratio = np.clip(sb / sg, 0.75, 1.25); ratio[0] = 1.0  # keep MuseTalk's lightness contrast (teeth/shadows)
            fixed = (labG - mg) * ratio + mb
            zone = cv2.GaussianBlur(poly_mask(G.shape, PG, OUTER) - poly_mask(G.shape, PG, INNER), (0, 0), mw * 0.03).clip(0, 1)[..., None] * a.color  # vermilion only, never teeth
            labG = labG * (1 - zone) + fixed * zone
            Gi = cv2.cvtColor(np.clip(labG, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
        # --- 4. texture/grain from the body render (what MuseTalk smooths away)
        Bf = Bw.astype(np.float32)
        hi = Bf - cv2.GaussianBlur(Bf, (0, 0), 1.6)
        inner = cv2.GaussianBlur(poly_mask(G.shape, PG, INNER), (0, 0), 2)[..., None]  # no texture on teeth/cavity
        Gi = Gi + a.detail * hi * (1 - inner)
        out = Bf * (1 - L) + Gi * L
        vw.write(np.clip(out, 0, 255).astype(np.uint8))
    vw.release()
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", os.path.join(tmp, "v.mp4")]
    cmd += (["-i", a.audio, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-shortest"] if a.audio else ["-i", a.mouth, "-map", "0:v", "-map", "1:a?", "-c:a", "copy"])
    cmd += ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", a.out]
    subprocess.run(cmd, check=True); print("ok", a.out)


if __name__ == "__main__":
    main()
