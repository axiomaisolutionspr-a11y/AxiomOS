#!/usr/bin/env python3
"""Axira Avatar Engine — asset builder (offline).

Builds a "photo viseme" face set from an authorized video of the avatar talking:
  1. Takes a base frame (mouth relaxed/closed, natural expression).
  2. Aligns every chosen frame to the base using ORB features found ONLY on the
     upper face (eyes, brows, nose bridge), so the nose/eyes are the stable anchors.
  3. Copies ONLY the lips + jaw region of each aligned frame onto the base with a
     feathered mask whose top edge stays below the nose (nose is never touched).
  4. Optionally builds a blink overlay from a frame with narrower eyes.
  5. Writes base.jpg + one small crop per viseme + manifest.json.

Only OpenCV (Apache 2.0) is used: no landmark models with non-commercial terms.
Usage: python3 build_face.py config.json
"""
import json, os, sys
import cv2
import numpy as np


def read_frame(video, n):
    """Exact frame number n (0-based) through ffmpeg's select filter (seeking can land on the wrong frame)."""
    import subprocess
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-vf", f"select=eq(n\\,{int(n)})", "-vsync", "0", "-frames:v", "1",
                          "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
    frame = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        raise SystemExit(f"cannot read frame {n}")
    return np.ascontiguousarray(frame)


def poly_mask(shape, poly, feather):
    m = np.zeros(shape[:2], np.float32)
    cv2.fillPoly(m, [np.array(poly, np.int32)], 1.0)
    if feather > 0:
        m = cv2.GaussianBlur(m, (0, 0), feather)
    return m[..., None]


def make_aligner(base, anchor_box):
    orb = cv2.ORB_create(3000, scaleFactor=1.15, nlevels=10, edgeThreshold=15, patchSize=21)
    x0, y0, x1, y1 = anchor_box
    mask = np.zeros(base.shape[:2], np.uint8); mask[y0:y1, x0:x1] = 255
    g = cv2.cvtColor(base, cv2.COLOR_BGR2GRAY)
    kb, db = orb.detectAndCompute(g, mask)
    bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)

    def align(img):
        gi = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        # search a slightly larger box in the moving frame (the head moves)
        m2 = np.zeros(gi.shape[:2], np.uint8)
        pad = 80
        m2[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad] = 255
        ki, di = orb.detectAndCompute(gi, m2)
        matches = sorted(bf.match(di, db), key=lambda m: m.distance)[:400]
        src = np.float32([ki[m.queryIdx].pt for m in matches])
        dst = np.float32([kb[m.trainIdx].pt for m in matches])
        M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=5000, confidence=0.999)
        if M is None:
            raise RuntimeError("alignment failed")
        warped = cv2.warpAffine(img, M, (base.shape[1], base.shape[0]), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        err = float(np.mean(np.abs(cv2.GaussianBlur(warped, (0, 0), 2).astype(np.float32)[y0:y1, x0:x1] - cv2.GaussianBlur(base, (0, 0), 2).astype(np.float32)[y0:y1, x0:x1])))
        return warped, int(inl.sum()), err

    return align


def color_match(src, dst, mask):
    """Match mean/std of the patch to the base inside the mask ring, so skin tone does not jump."""
    w = mask[..., 0] > 0.2
    out = src.astype(np.float32).copy()
    for c in range(3):
        s, d = src[..., c][w].astype(np.float32), dst[..., c][w].astype(np.float32)
        if s.std() > 1:
            out[..., c] = (out[..., c] - s.mean()) * (d.std() / s.std()) * 0.5 + out[..., c] * 0.5 + (d.mean() - s.mean()) * 0.5
    return np.clip(out, 0, 255)


def main(cfg_path):
    cfg = json.load(open(cfg_path))
    out_dir = cfg["out"]; os.makedirs(out_dir, exist_ok=True)
    video = cfg["video"]
    cx0, cy0, cx1, cy1 = cfg["crop"]  # region of the video frame used for the avatar
    base = np.ascontiguousarray(read_frame(video, cfg["base_frame"])[cy0:cy1, cx0:cx1])
    align = make_aligner(base, cfg["anchor_box"])
    mouth_mask = poly_mask(base.shape, cfg["mouth_poly"], cfg.get("mouth_feather", 9))
    W, H = cfg["output_size"]
    sx, sy = W / base.shape[1], H / base.shape[0]

    def finish(img):
        return cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA)

    ys, xs = np.where(mouth_mask[..., 0] > 0.01)
    rx0, ry0, rx1, ry1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    region = [int(rx0 * sx), int(ry0 * sy), int(np.ceil((rx1 - rx0) * sx)), int(np.ceil((ry1 - ry0) * sy))]
    base_out = finish(base)
    cv2.imwrite(os.path.join(out_dir, "base.jpg"), base_out, [cv2.IMWRITE_JPEG_QUALITY, 90])
    report = {}
    for name, t in cfg["visemes"].items():
        frame = np.ascontiguousarray(read_frame(video, t)[cy0:cy1, cx0:cx1])  # t = frame number
        warped, inliers, err = align(frame)
        if cfg.get("color_match"): warped = color_match(warped, base, mouth_mask)
        comp = base.astype(np.float32) * (1 - mouth_mask) + warped * mouth_mask
        o = finish(np.clip(comp, 0, 255).astype(np.uint8))
        x, y, w, h = region
        cv2.imwrite(os.path.join(out_dir, f"{name}.jpg"), o[y:y + h, x:x + w], [cv2.IMWRITE_JPEG_QUALITY, 92])
        report[name] = {"frame": t, "inliers": inliers, "anchor_error": round(err, 2)}
    blink = None
    if cfg.get("blink"):
        b = cfg["blink"]
        eye_mask = poly_mask(base.shape, b["poly"], b.get("feather", 7))
        frame = np.ascontiguousarray(read_frame(video, b["frame"])[cy0:cy1, cx0:cx1])
        warped, inliers, err = align(frame)
        comp = base.astype(np.float32) * (1 - eye_mask) + warped.astype(np.float32) * eye_mask
        o = finish(np.clip(comp, 0, 255).astype(np.uint8))
        ys2, xs2 = np.where(eye_mask[..., 0] > 0.01)
        bx = [int(xs2.min() * sx), int(ys2.min() * sy), int(np.ceil((xs2.max() + 1 - xs2.min()) * sx)), int(np.ceil((ys2.max() + 1 - ys2.min()) * sy))]
        cv2.imwrite(os.path.join(out_dir, "blink.jpg"), o[bx[1]:bx[1] + bx[3], bx[0]:bx[0] + bx[2]], [cv2.IMWRITE_JPEG_QUALITY, 92])
        blink = {"src": "blink.jpg", "region": bx}
        report["blink"] = {"frame": b["frame"], "inliers": inliers, "anchor_error": round(err, 2)}
    manifest = {"id": cfg["id"], "name": cfg["name"], "w": W, "h": H, "base": "base.jpg", "mouthRegion": region,
                "visemes": {k: f"{k}.jpg" for k in cfg["visemes"]}, "blink": blink, "build": report}
    json.dump(manifest, open(os.path.join(out_dir, "manifest.json"), "w"), indent=2)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main(sys.argv[1])
