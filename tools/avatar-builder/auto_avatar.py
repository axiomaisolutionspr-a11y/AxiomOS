#!/usr/bin/env python3
"""AxiomAI Avatar Builder — automatic avatar from an authorized phone video (no GPU, no paid models).

    python3 tools/avatar-builder/auto_avatar.py video.mp4 out_dir [--id juan --name "Juan"] [--size 600x720]

The person records ~20 s facing the camera, talking naturally (good light, no hands near the face).
Written authorization for commercial use of their image is required before using the avatar.

Steps (OpenCV only: Apache 2.0 code + Intel/OpenCV BSD Haar cascade):
  1. Face detection on sampled frames → head-and-shoulders crop (5:6), all frames decoded at that crop.
  2. Every frame aligned to a reference with ORB features found ONLY on brows/eyes/nose bridge
     (similarity transform + RANSAC), so the upper face is the stable anchor (nose never deformed).
  3. Mouth measured on each aligned frame: opening (rows with teeth or mouth cavity), teeth area,
     width. Viseme frames chosen automatically: mbp/rest (closed), a (widest open), e/s (teeth),
     o/u (round, narrow), half.
  4. Base photo = the best-aligned closed-mouth frame. Each viseme = lips+jaw patch of its frame,
     color-matched and blended with a feathered mask onto the base (same format as public/avatars/axira).
  5. Blink overlay from the frame with the most closed eyes, idle clip of the real head motion
     (aligned transforms), preview sheet and quality report.
"""
import argparse, json, os, subprocess, sys
import cv2
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from retouch import retouch as _retouch

HERE = os.path.dirname(os.path.abspath(__file__))
CASCADE_DIRS = [os.path.join(HERE, "cascades"), getattr(cv2, "data", None) and cv2.data.haarcascades or ""]


def cascade(name):
    for d in CASCADE_DIRS:
        p = os.path.join(d, name)
        if d and os.path.exists(p):
            c = cv2.CascadeClassifier(p)
            if not c.empty():
                return c
    sys.exit(f"falta {name} (copiar de cv2/data de opencv-python a tools/avatar-builder/cascades/)")


def probe(video):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "format=duration", "-of", "csv=p=0", video],
                         capture_output=True, text=True).stdout.strip()
    return float(out or 0)


def frame_at(video, t):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", video, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"],
                         capture_output=True).stdout
    return cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)


def feather_poly(shape, poly, feather):
    m = np.zeros(shape[:2], np.float32)
    cv2.fillPoly(m, [np.array(poly, np.int32)], 1.0)
    return cv2.GaussianBlur(m, (0, 0), feather)[..., None]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("out")
    ap.add_argument("--id", default="avatar"); ap.add_argument("--name", default="Presentador")
    ap.add_argument("--size", default="600x720"); ap.add_argument("--no-live", action="store_true"); ap.add_argument("--retouch", type=float, default=0.0); ap.add_argument("--fps", type=int, default=30)
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    os.makedirs(a.out, exist_ok=True)
    face_cas = cascade("haarcascade_frontalface_default.xml")

    # 1) face box on the full frame → crop
    dur = probe(a.video)
    boxes, size = [], None
    for t in np.arange(0.3, max(0.4, dur - 0.2), max(0.25, dur / 30)):
        im = frame_at(a.video, t)
        if im is None:
            continue
        size = im.shape[:2]
        f = face_cas.detectMultiScale(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), 1.1, 6, minSize=(min(size) // 8,) * 2)
        if len(f):
            boxes.append(max(f, key=lambda b: b[2] * b[3]))
    if len(boxes) < 5:
        sys.exit("No se encontró la cara de frente en el video (luz, distancia o ángulo).")
    b = np.array(boxes); fx, fy, fw, _ = np.median(b, 0); move = np.ptp(b[:, :2], 0)
    fh_img, fw_img = size
    cw = min(fw_img, int(fw * 2.0 + move[0])); ch = int(cw * H / W)
    cx = int(fx + fw / 2); cy0 = int(fy - fw * 0.7 - move[1] / 2)
    x0 = int(np.clip(cx - cw // 2, 0, fw_img - cw)); y0 = int(np.clip(cy0, 0, max(0, fh_img - ch)))
    ch = min(ch, fh_img - y0); cw = int(ch * W / H); x0 = int(np.clip(cx - cw // 2, 0, fw_img - cw))
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-vf", f"crop={cw}:{ch}:{x0}:{y0},scale={W}:{H}:flags=lanczos", "-r", str(a.fps),
                          "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    F = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    s = W / cw
    fbox = np.array([(fx - x0) * s, (fy - y0) * s, fw * s])  # face box in avatar coords (x, y, size)
    FX, FY, FS = fbox

    # 2) alignment on the upper face
    A = (int(FX + 0.08 * FS), int(FY + 0.08 * FS), int(FX + 0.92 * FS), int(FY + 0.58 * FS))
    orb = cv2.ORB_create(2500, scaleFactor=1.15, nlevels=8, edgeThreshold=15, patchSize=21)
    bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)

    def feats(img, pad=0):
        m = np.zeros((H, W), np.uint8)
        m[max(0, A[1] - pad):A[3] + pad, max(0, A[0] - pad):A[2] + pad] = 255
        return orb.detectAndCompute(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), m)

    ref = len(F) // 2
    kr, dr = feats(F[ref])
    Ms, inl = [], []
    for img in F:
        k, d = feats(img, int(0.25 * FS))
        M, n = np.float32([[1, 0, 0], [0, 1, 0]]), 0
        if d is not None and len(k) > 10:
            ms = sorted(bf.match(d, dr), key=lambda m: m.distance)[:400]
            if len(ms) >= 10:
                src = np.float32([k[m.queryIdx].pt for m in ms]); dst = np.float32([kr[m.trainIdx].pt for m in ms])
                M2, ii = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=4000, confidence=0.999)
                if M2 is not None:
                    M, n = M2.astype(np.float32), int(ii.sum())
        Ms.append(M); inl.append(n)
    warp = lambda i: cv2.warpAffine(F[i], Ms[i], (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    # 3) mouth metrics
    mx0, my0, mx1, my1 = int(FX + 0.24 * FS), int(FY + 0.66 * FS), int(FX + 0.76 * FS), int(FY + 1.0 * FS)
    met = []
    for i in range(len(F)):
        c = warp(i)[my0:my1, mx0:mx1]
        hsv = cv2.cvtColor(c, cv2.COLOR_BGR2HSV); v = hsv[..., 2].astype(float); sat = hsv[..., 1].astype(float)
        hh, ww = v.shape; band = slice(int(ww * 0.25), int(ww * 0.75)); skin = np.median(v)
        teeth = (v > min(250, skin * 1.18)) & (sat < 60)
        inner = teeth | (v < skin * 0.55)
        open_h = int((inner[:, band].mean(1) > 0.12).sum())
        cols = inner[int(hh * 0.2):int(hh * 0.8)].mean(0); xs = np.nonzero(cols > 0.06)[0]
        met.append(dict(i=i, inl=inl[i], open=open_h, teeth=float(teeth[:, band].mean()), wid=int(xs.max() - xs.min()) if len(xs) > 2 else 0))
    good = [m for m in met if m["inl"] >= 40 and m["wid"] > 40] or [m for m in met if m["inl"] >= 25]
    o = np.array([m["open"] for m in good], float); t = np.array([m["teeth"] for m in good], float)
    on = lambda m: (m["open"] - o.min()) / (np.ptp(o) + 1e-9)
    tn = lambda m: (m["teeth"] - t.min()) / (np.ptp(t) + 1e-9)

    def best(key, exclude=()):
        c = [m for m in good if all(abs(m["i"] - e) > 3 for e in exclude)]
        return max(c, key=key)["i"]

    pick = {}
    pick["mbp"] = best(lambda m: -on(m) - tn(m) + m["inl"] / 2000)
    pick["rest"] = best(lambda m: -on(m) - 0.5 * tn(m) + m["inl"] / 1000, [pick["mbp"]])
    pick["a"] = best(lambda m: on(m) * 1.5 + tn(m))
    pick["e"] = best(lambda m: tn(m) * 1.5 - abs(on(m) - 0.55) + m["wid"] / 300, [pick["a"]])
    pick["s"] = best(lambda m: tn(m) - abs(on(m) - 0.3) * 1.5 + m["wid"] / 300, [pick["a"], pick["e"]])
    pick["o"] = best(lambda m: -abs(on(m) - 0.65) - tn(m) * 1.2 - m["wid"] / 150, list(pick.values()))
    pick["u"] = best(lambda m: -abs(on(m) - 0.3) - tn(m) * 1.5 - m["wid"] / 120, list(pick.values()))
    pick["half"] = best(lambda m: -abs(on(m) - 0.4) - abs(tn(m) - 0.4), list(pick.values()))
    pick["i"] = pick["s"]

    # 4) base + viseme patches
    base_i = pick["mbp"] if met[pick["mbp"]]["inl"] >= met[pick["rest"]]["inl"] else pick["rest"]
    pick["rest"] = base_i  # resting mouth = the base itself (a second "closed" frame can look tucked or tense)
    base = warp(base_i)
    R = (lambda im: _retouch(im, FX, FY, FS, lines=a.retouch, smooth=0.5 * a.retouch)) if a.retouch > 0 else (lambda im: im)
    base_raw = base
    poly = [(FX + 0.17 * FS, FY + 0.64 * FS), (FX + 0.83 * FS, FY + 0.64 * FS), (FX + 0.88 * FS, FY + 0.86 * FS),
            (FX + 0.70 * FS, FY + 1.10 * FS), (FX + 0.30 * FS, FY + 1.10 * FS), (FX + 0.12 * FS, FY + 0.86 * FS)]
    mask = feather_poly(base.shape, poly, max(4, FS * 0.035))
    ys, xs = np.where(mask[..., 0] > 0.01)
    region = [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]
    rx, ry, rw, rh = region
    rbase = R(base_raw).astype(np.float32)
    cv2.imwrite(os.path.join(a.out, "base.jpg"), rbase.astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])
    ring = (mask[..., 0] > 0.05) & (mask[..., 0] < 0.6)
    report = {}
    for name, fi in pick.items():
        img = warp(fi).astype(np.float32)
        for c in range(3):  # color match on the mask edge so skin tone does not jump
            sm, dm = img[..., c][ring].mean(), base[..., c][ring].astype(np.float32).mean()
            img[..., c] += (dm - sm)
        comp = base.astype(np.float32) * (1 - mask) + img * mask
        comp = R(np.clip(comp, 0, 255).astype(np.uint8)).astype(np.float32)
        comp = rbase * (1 - mask) + comp * mask  # outside the mouth it is exactly the (retouched) base: no seams
        cv2.imwrite(os.path.join(a.out, f"{name}.jpg"), np.clip(comp, 0, 255).astype(np.uint8)[ry:ry + rh, rx:rx + rw], [cv2.IMWRITE_JPEG_QUALITY, 93])
        report[name] = {"frame": fi, "inliers": met[fi]["inl"], "open": met[fi]["open"], "teeth": round(met[fi]["teeth"], 3)}

    # 5) blink: eyes region with the least dark (iris/pupil) pixels among well aligned frames
    ex0, ey0, ex1, ey1 = int(FX + 0.15 * FS), int(FY + 0.28 * FS), int(FX + 0.85 * FS), int(FY + 0.46 * FS)
    darkness = []
    for m in met:
        if m["inl"] < 40:
            continue
        g = cv2.cvtColor(warp(m["i"])[ey0:ey1, ex0:ex1], cv2.COLOR_BGR2GRAY).astype(float)
        darkness.append(((g < np.median(g) * 0.55).mean(), m["i"]))
    blink = None
    if darkness:
        dk = np.array([d for d, _ in darkness])
        d_min, bi = min(darkness)
        if d_min < np.median(dk) * 0.45:  # clearly closed eyes
            epoly = [(ex0, ey0), (ex1, ey0), (ex1, ey1), (ex0, ey1)]
            em = feather_poly(base.shape, epoly, max(3, FS * 0.025))
            comp = base.astype(np.float32) * (1 - em) + warp(bi).astype(np.float32) * em
            comp = rbase * (1 - em) + R(np.clip(comp, 0, 255).astype(np.uint8)).astype(np.float32) * em
            ys2, xs2 = np.where(em[..., 0] > 0.01)
            bx = [int(xs2.min()), int(ys2.min()), int(xs2.max() - xs2.min() + 1), int(ys2.max() - ys2.min() + 1)]
            cv2.imwrite(os.path.join(a.out, "blink.jpg"), np.clip(comp, 0, 255).astype(np.uint8)[bx[1]:bx[1] + bx[3], bx[0]:bx[0] + bx[2]], [cv2.IMWRITE_JPEG_QUALITY, 92])
            blink = {"src": "blink.jpg", "region": bx}
            report["blink"] = {"frame": bi}

    # 6) "live" layer from the real video: eyes and brows (blinks, expressions) + real head motion.
    # The mouth stays ours (visemes driven by the voice); everything above it moves like the person did.
    live = None
    if not a.no_live:
        LFPS = 15
        step = max(1, round(a.fps / LFPS))
        idx = list(range(0, len(F), step))
        ex0, ey0 = int(max(0, FX + 0.02 * FS)), int(max(0, FY + 0.10 * FS))
        ex1, ey1 = int(min(W, FX + 0.98 * FS)), int(min(H, FY + 0.56 * FS))
        epoly = [(ex0 + 0.04 * FS, ey0 + 0.03 * FS), (ex1 - 0.04 * FS, ey0 + 0.03 * FS), (ex1 - 0.04 * FS, ey1 - 0.05 * FS), (ex0 + 0.04 * FS, ey1 - 0.05 * FS)]
        em = feather_poly(base.shape, epoly, max(4, FS * 0.04))
        ering = (em[..., 0] > 0.05) & (em[..., 0] < 0.6)
        ew, eh = ex1 - ex0, ey1 - ey0
        cols = max(1, 8000 // ew); rows = (len(idx) + cols - 1) // cols
        sheet = np.zeros((rows * eh, cols * ew, 3), np.uint8)
        last_good = None
        poses = []
        for k, fi in enumerate(idx):
            gi = fi if met[fi]["inl"] >= 40 else last_good
            if gi is None:  # before the first good frame: nearest good one ahead
                gi = next((m["i"] for m in met[fi:] if m["inl"] >= 40), base_i)
            last_good = gi if met[gi]["inl"] >= 40 else last_good
            img = warp(gi).astype(np.float32)
            for c in range(3):
                img[..., c] += base[..., c][ering].astype(np.float32).mean() - img[..., c][ering].mean()
            comp = base.astype(np.float32) * (1 - em) + img * em
            comp = rbase * (1 - em) + R(np.clip(comp, 0, 255).astype(np.uint8)).astype(np.float32) * em
            r, cc = divmod(k, cols)
            sheet[r * eh:(r + 1) * eh, cc * ew:(cc + 1) * ew] = np.clip(comp, 0, 255).astype(np.uint8)[ey0:ey1, ex0:ex1]
            poses.append(Ms[gi])
        # head motion: M maps a video frame to the reference; output pixel p samples the composed face at M·p.
        # Halved (calmer than a handheld selfie), smoothed in time, centered on the average pose, zoom 4%.
        P = np.array([[m[0, 0], m[0, 1], m[0, 2], m[1, 0], m[1, 1], m[1, 2]] for m in poses], np.float64)
        I = np.array([1, 0, 0, 0, 1, 0], np.float64)
        P = I + 0.5 * (P - I)
        P = P - (P.mean(0) - I)
        ker = np.exp(-0.5 * (np.arange(-6, 7) / 2.0) ** 2); ker /= ker.sum()
        P = np.stack([np.convolve(np.pad(P[:, j], 6, mode="edge"), ker, "valid") for j in range(6)], 1)
        z = 1 / 1.04; cx, cy = W / 2, H / 2
        out_p = []
        for a0, a1, a2, b0, b1, b2 in P:  # compose with zoom about the center: src = M·(c + z(p − c))
            out_p.append([round(v, 5) for v in (a0 * z, a1 * z, a0 * (cx - z * cx) + a1 * (cy - z * cy) + a2,
                                                 b0 * z, b1 * z, b0 * (cx - z * cx) + b1 * (cy - z * cy) + b2)])
        cv2.imwrite(os.path.join(a.out, "live_eyes.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 90])
        live = {"eyes": "live_eyes.jpg", "region": [ex0, ey0, ew, eh], "cols": cols, "n": len(idx), "fps": LFPS, "poses": out_p}

    manifest = {"id": a.id, "name": a.name, "w": W, "h": H, "base": "base.jpg", "mouthRegion": region,
                "visemes": {k: f"{k}.jpg" for k in pick}, "blink": blink, "live": live,
                "params": {"headMotion": 0.6}, "build": report,
                "source": {"video": os.path.basename(a.video), "crop": [x0, y0, cw, ch], "face": [round(float(v), 1) for v in fbox],
                           "aligned_ok": int(sum(1 for n in inl if n >= 40)), "frames": len(F)},
                "license": "Imagen de la persona: requiere autorización escrita para uso comercial."}
    json.dump(manifest, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
    np.save(os.path.join(a.out, "_transforms.npy"), np.array(Ms)); json.dump(met, open(os.path.join(a.out, "_metrics.json"), "w"))

    # preview sheet: base + each viseme composited
    tiles = []
    for name in ["rest", "mbp", "half", "s", "e", "a", "o", "u"]:
        im = rbase.astype(np.uint8).copy(); p = cv2.imread(os.path.join(a.out, f"{name}.jpg")); im[ry:ry + rh, rx:rx + rw] = p
        im = cv2.resize(im[int(FY):int(FY + 1.25 * FS), int(FX - 0.1 * FS):int(FX + 1.1 * FS)], (240, 250))
        tiles.append(cv2.putText(im, name, (6, 22), 0, 0.7, (0, 255, 0), 2))
    cv2.imwrite(os.path.join(a.out, "preview.png"), np.vstack([np.hstack(tiles[:4]), np.hstack(tiles[4:])]))
    print(json.dumps({"out": a.out, "frames": len(F), "aligned_ok": manifest["source"]["aligned_ok"], "visemes": report, "blink": bool(blink)}, indent=1))


if __name__ == "__main__":
    main()
