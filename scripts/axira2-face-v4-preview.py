#!/usr/bin/env python3
"""Dibuja la cara v4 de Axira fuera del navegador (lo mismo que hace AxiraFace en WebGL) para revisarla.

  python3 scripts/axira2-face-v4-preview.py public/axira/face/v4/ salida.jpg            # hoja con cada visema
  python3 scripts/axira2-face-v4-preview.py public/axira/face/v4/ salida.mp4 --weights pesos.json --fps 30
"""
import argparse, json, pathlib
import numpy as np, cv2

ap = argparse.ArgumentParser(); ap.add_argument("dir"); ap.add_argument("out")
ap.add_argument("--weights"); ap.add_argument("--fps", type=float, default=30); ap.add_argument("--audio")
a = ap.parse_args()
D = pathlib.Path(a.dir); J = json.load(open(D / "cara.json"))
base = cv2.imread(str(D / "reposo.jpg")).astype(np.float32); atlas = cv2.imread(str(D / "boca.jpg")).astype(np.float32)
V = np.array(J["vertices"], np.float32); T = np.array(J["triangles"]); INNER = J["inner"]
DISP = {k: np.array(v, np.float32) for k, v in J["disp"].items()}
H, W = base.shape[:2]

def warp_tri(src, dst_img, s, d, alpha=1.0):
    r = cv2.boundingRect(d.astype(np.float32))
    x, y, w, h = r
    if w <= 0 or h <= 0: return
    M = cv2.getAffineTransform(s.astype(np.float32), (d - [x, y]).astype(np.float32))
    patch = cv2.warpAffine(src, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    mask = np.zeros((h, w), np.float32); cv2.fillConvexPoly(mask, np.round(d - [x, y]).astype(np.int32), 1.0, cv2.LINE_AA)
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, W), min(y + h, H)
    if x1 <= x0 or y1 <= y0: return
    pm = patch[y0 - y:y1 - y, x0 - x:x1 - x]; mm = mask[y0 - y:y1 - y, x0 - x:x1 - x, None] * alpha
    dst_img[y0:y1, x0:x1] = dst_img[y0:y1, x0:x1] * (1 - mm) + pm * mm

def render(weights):
    pos = V.copy()
    for k, w in weights.items():
        if w and k in DISP: pos += DISP[k] * w
    out = np.zeros_like(base)
    # interior de la boca (abanico desde el centro), mezclando los visemas con más peso
    c = pos[INNER].mean(0)
    ks = sorted([(w, k) for k, w in weights.items() if k in DISP and w > 0.02], reverse=True)[:3]
    tot = sum(w for w, _ in ks) or 1
    inner_img = np.zeros_like(base); acc = 0
    for w, k in ks:
        uv = np.array(J["innerUv"][k], np.float32); uc = uv.mean(0)
        layer = base.copy()
        for n in range(len(INNER)):
            m = (n + 1) % len(INNER)
            warp_tri(atlas, layer, np.array([uc, uv[n], uv[m]]), np.array([c, pos[INNER[n]], pos[INNER[m]]]))
        inner_img = inner_img + layer * (w / tot)
    out[:] = inner_img if ks else base
    for t in T:
        warp_tri(base, out, V[t], pos[t])
    return np.clip(out, 0, 255).astype(np.uint8)

if a.weights:
    seq = json.load(open(a.weights))
    tmp = str(pathlib.Path(a.out).with_suffix(".silent.mp4"))
    vw = cv2.VideoWriter(tmp, cv2.VideoWriter_fourcc(*"mp4v"), a.fps, (W, H))
    for w in seq: vw.write(render(w))
    vw.release()
    import subprocess
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", tmp] + (["-i", a.audio, "-shortest"] if a.audio else []) + ["-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", a.out]
    subprocess.run(cmd, check=True); pathlib.Path(tmp).unlink()
else:
    keys = ["rest"] + list(DISP)
    tiles = [render({} if k == "rest" else {k: 1.0}) for k in keys]
    mx, my = map(int, J["mouth"])
    tiles = [cv2.putText(t[my - 290:my + 120, mx - 200:mx + 200].copy(), k, (8, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 255, 255), 2) for t, k in zip(tiles, keys)]
    tiles += [np.zeros_like(tiles[0])] * (-len(tiles) % 6)
    rows = [np.hstack(tiles[i:i + 6]) for i in range(0, len(tiles), 6)]
    cv2.imwrite(a.out, np.vstack(rows))
