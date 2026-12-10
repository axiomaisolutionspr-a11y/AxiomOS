"""Biblioteca de bocas REALES de Axira para la cara en vivo de la web.

Toma un video de Axira hablando (mismo encuadre que su foto de reposo), su alineación por letra
(align.py) y los puntos de la cara (landmarks.py). Para cada cuadro:
  1. Alinea el cuadro a la foto de reposo con los puntos que no se mueven al hablar (ojos, nariz).
  2. Recorta la mitad baja de la cara (boca, mejillas bajas, barbilla) en una caja fija.
  3. Ajusta el color al de la piel de la foto de reposo (LAB, solo en el borde de la máscara).
  4. Guarda las medidas de la boca (apertura, ancho, redondeo) para escogerla después.
La boca cerrada de m/b/p y de los silencios sale de la FOTO de reposo (labios cerrados de verdad).
Salida: atlas.jpg (todas las bocas), mask.png (borde suave), blink*.jpg, lib.json.
Uso: build_library.py video_frames_dir lm.npy lm_bs.npy align.json reposo.jpg lm_rest.npy salida_dir
"""
import json, sys, os, glob, numpy as np, cv2

fdir, lmf, bsf, alf, restf, lmrf, out = sys.argv[1:8]
os.makedirs(out, exist_ok=True)
frames = sorted(glob.glob(os.path.join(fdir, "*.png")))
L = np.load(lmf); BS = np.load(bsf); R = np.load(lmrf)[0]
names = open(lmf.replace(".npy", "_bs.txt")).read().split("\n")
bi = {n: i for i, n in enumerate(names)}
rest = cv2.imread(restf); H, W = rest.shape[:2]
FPS = 25

STABLE = [33, 133, 362, 263, 168, 6, 197, 195, 5, 4, 1, 98, 327]
def sim_to_rest(P):
    M, _ = cv2.estimateAffinePartial2D(P[STABLE, :2].astype(np.float32), R[STABLE, :2].astype(np.float32), method=cv2.LMEDS)
    return M

# Caja de la boca en la foto de reposo: de debajo de la nariz hasta pasada la barbilla.
JAW = [58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288]
iod = np.linalg.norm(R[33, :2] - R[263, :2])
xs = R[JAW, 0]; ys = R[JAW, 1]
x0 = int(xs.min() - 0.06 * iod); x1 = int(xs.max() + 0.06 * iod)
y0 = int(R[2, 1] - 0.10 * iod); y1 = int(ys.max() + 0.30 * iod)     # barbilla baja al abrir: margen abajo
x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(W, x1), min(H, y1)
bw, bh = x1 - x0, y1 - y0

# Máscara: contorno de la parte baja de la cara (mandíbula + debajo de la nariz), bordes difuminados.
poly = np.concatenate([R[[205, 36, 142, 2, 371, 266, 425], :2], R[JAW[::-1], :2] + [0, 0]], 0)
def mask_for(P_rest):
    m = np.zeros((H, W), np.float32)
    jaw = P_rest[JAW, :2].copy(); jaw[:, 1] += 0.10 * iod                 # incluye la barbilla al bajar
    top = P_rest[[425, 266, 371, 2, 142, 36, 205], :2]
    cv2.fillPoly(m, [np.concatenate([jaw, top], 0).astype(np.int32)], 1.0)
    return m
# Cuánto baja la barbilla al abrir (solo cuadros de frente) → la máscara llega hasta ahí y no más.
drops = []
for P in L:
    M = sim_to_rest(P); Pw = np.c_[P[:, :2], np.ones(len(P))] @ M.T
    if abs(np.degrees(np.arctan2(M[1, 0], M[0, 0]))) <= 5 and 0.92 <= np.hypot(M[0, 0], M[1, 0]) <= 1.09: drops.append(Pw[152, 1] - R[152, 1])
drop = float(np.percentile(drops, 95)) if drops else 0.0
m_all = np.zeros((H, W), np.float32)
# Solo la boca y el centro de la barbilla (las orillas de la mandíbula y el pelo se quedan de la foto).
cxm = (R[61, 0] + R[291, 0]) / 2; half_w = (R[291, 0] - R[61, 0]) / 2 + 0.20 * iod
ytop = R[2, 1] + 0.02 * iod; ybot = R[152, 1] + drop * 0.9 + 0.02 * iod
cv2.ellipse(m_all, (int(cxm), int((ytop + ybot) / 2)), (int(half_w), int((ybot - ytop) / 2)), 0, 0, 360, 1.0, -1)
cv2.rectangle(m_all, (int(cxm - half_w * 0.92), int(ytop)), (int(cxm + half_w * 0.92), int(R[14, 1])), 1.0, -1)
k = int(0.16 * iod) | 1
mask = cv2.GaussianBlur(cv2.erode(m_all, np.ones((int(0.05 * iod), int(0.05 * iod)))), (k, k), 0)[y0:y1, x0:x1]
fy = np.minimum(np.arange(bh), bh - 1 - np.arange(bh)) / (0.06 * iod); fx = np.minimum(np.arange(bw), bw - 1 - np.arange(bw)) / (0.06 * iod)
mask = mask * np.clip(fy, 0, 1)[:, None] * np.clip(fx, 0, 1)[None, :]       # nunca toca el borde de la caja
def alpha_png(path, a):                      # el navegador usa el canal ALFA (destination-in), no el gris
    a8 = (a * 255).astype(np.uint8); cv2.imwrite(path, np.dstack([np.full_like(a8, 255)] * 3 + [a8]))
alpha_png(os.path.join(out, "mask.png"), mask)
print("barbilla baja hasta", round(drop, 1), "px")

def lowfreq_match(img, ref, wmask, sigma):
    """Ajusta la luz y el color de img a ref, suave (baja frecuencia), usando solo piel (wmask)."""
    img = img.astype(np.float32) + 1; ref = ref.astype(np.float32) + 1; w = wmask.astype(np.float32)
    bl = lambda a: cv2.GaussianBlur(a, (0, 0), sigma)
    ws = (bl(w) + 1e-4)[..., None]; w = w[..., None]
    ratio = (bl(ref * w) / ws) / (bl(img * w) / ws)
    return np.clip(img * np.clip(ratio, 0.75, 1.35) - 1, 0, 255)
ring = (mask > 0.08) & (mask < 0.6)

# Etiqueta de cada cuadro según la letra que suena (alineación forzada).
al = json.load(open(alf))
def vis(c):
    if c in "aeiou": return c
    if c in "mbpv": return "mbp"
    if c == "f": return "f"
    return "slight"
lab = ["rest"] * len(frames)
for c, s, e in al["chars"]:
    if c == "h": continue
    for f in range(int(s * FPS), int(np.ceil(e * FPS))):
        if 0 <= f < len(lab): lab[f] = vis(c)

def feats(P, bs):
    d = np.linalg.norm(P[33, :2] - P[263, :2])
    op = np.linalg.norm(P[13, :2] - P[14, :2]) / d
    wd = np.linalg.norm(P[78, :2] - P[308, :2]) / d
    lo = np.linalg.norm(P[17, :2] - P[0, :2]) / d                       # labios por fuera (incluye grosor)
    return [round(float(op), 4), round(float(wd), 4), round(float(lo), 4),
            round(float(bs[bi["mouthPucker"]]), 3), round(float(bs[bi["mouthFunnel"]]), 3), round(float(bs[bi["jawOpen"]]), 3)]

rest_lab = cv2.cvtColor(rest[y0:y1, x0:x1], cv2.COLOR_BGR2LAB).astype(np.float32)
cells, meta = [], []
ey = lambda P: (np.linalg.norm(P[159, :2] - P[145, :2]) + np.linalg.norm(P[386, :2] - P[374, :2])) / 2
eyes = np.array([ey(P) for P in L])
for i, (fp, P) in enumerate(zip(frames, L)):
    im = cv2.imread(fp); M = sim_to_rest(P)
    wim = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    Pw = np.c_[P[:, :2], np.ones(len(P))] @ M.T
    skin = np.zeros((H, W), np.uint8)
    cv2.fillPoly(skin, [cv2.convexHull(np.concatenate([Pw[JAW], R[[425, 266, 371, 2, 142, 36, 205], :2]], 0).astype(np.int32))], 1)
    lips = np.zeros((H, W), np.uint8)
    cv2.fillPoly(lips, [cv2.convexHull(Pw[[61, 291, 0, 17, 39, 269, 181, 405, 84, 314, 40, 270]].astype(np.int32))], 1)
    lips = cv2.dilate(lips, np.ones((int(0.12 * iod),) * 2))
    wsk = (skin & (1 - lips))[y0:y1, x0:x1]
    crop = lowfreq_match(wim[y0:y1, x0:x1], rest[y0:y1, x0:x1], wsk, 0.22 * iod).astype(np.uint8)
    s = abs(M[0, 0] * M[1, 1] - M[0, 1] * M[1, 0]) ** 0.5; rot = np.degrees(np.arctan2(M[1, 0], M[0, 0]))
    rg = (mask > 0.04) & (mask < 0.5)                                     # borde de la máscara: debe coincidir con la foto
    seam = float(np.abs(crop.astype(np.float32) - rest[y0:y1, x0:x1].astype(np.float32))[rg].mean())
    cells.append(crop)
    meta.append({"seam": round(seam, 1), "f": feats(P, BS[i]), "v": lab[i], "rot": round(float(rot), 2), "scale": round(float(s), 3), "eye": round(float(eyes[i]), 1)})

# La boca cerrada de la foto de reposo es la celda 0 (para m/b/p y silencios).
cells.insert(0, rest[y0:y1, x0:x1].copy())
meta.insert(0, {"f": feats(R, np.zeros(len(names))), "v": "rest", "rot": 0, "scale": 1, "eye": round(float(ey(R)), 1), "still": True})

seams = np.array([m["seam"] for m in meta[1:]])
SEAM_MAX = float(np.percentile(seams, 75))
print("costura: mediana", round(float(np.median(seams)), 1), "límite", round(SEAM_MAX, 1))
keep = [0] + [j for j, m in enumerate(meta) if j > 0 and not (abs(m["rot"]) > 5 or not 0.92 <= m["scale"] <= 1.09 or m["seam"] > SEAM_MAX)]
cells = [cells[j] for j in keep]; meta = [{**meta[j], "src": j - 1} for j in keep]   # src: cuadro del video (-1 = foto)
COLS = 16; rows = (len(cells) + COLS - 1) // COLS
atlas = np.zeros((rows * bh, COLS * bw, 3), np.uint8)
for j, c in enumerate(cells): atlas[(j // COLS) * bh:(j // COLS + 1) * bh, (j % COLS) * bw:(j % COLS + 1) * bw] = c
cv2.imwrite(os.path.join(out, "atlas.jpg"), atlas, [cv2.IMWRITE_JPEG_QUALITY, 84])

# Forma objetivo de cada sonido = promedio de los cuadros reales donde suena.
F = np.array([m["f"] for m in meta])
targets = {}
for v in ["a", "e", "i", "o", "slight", "mbp"]:
    idx = [j for j, m in enumerate(meta) if m["v"] == v and not m.get("still") and abs(m["rot"]) <= 5]
    if idx: targets[v] = [round(float(x), 4) for x in np.median(F[idx], 0)]
targets["rest"] = meta[0]["f"]; targets["mbp"] = meta[0]["f"]       # labios cerrados: los de la foto
targets["a2"] = targets["a"]
o = np.array(targets["o"]); targets["u"] = [round(float(x), 4) for x in (o * [0.55, 1.05, 0.85, 0.8, 1, 0.5])]  # pocas u reales en el saludo
sl = np.array(targets["slight"]); targets["f"] = [round(float(x), 4) for x in (sl * [0.35, 1, 0.9, 1, 1, 0.5])]

# Parpadeo: ojos de los cuadros más cerrados, alineados a la foto (zona de ojos y cejas).
EY = [70, 63, 105, 66, 107, 336, 296, 334, 293, 300, 33, 133, 362, 263, 145, 374, 159, 386]
ex0 = int(R[EY, 0].min() - 0.12 * iod); ex1 = int(R[EY, 0].max() + 0.12 * iod)
ey0 = int(R[EY, 1].min() - 0.05 * iod); ey1 = int(R[[145, 374], 1].max() + 0.22 * iod)
em = np.zeros((ey1 - ey0, ex1 - ex0), np.float32)
for side in ([33, 133, 159, 145, 70, 105, 107], [362, 263, 386, 374, 336, 334, 300]):
    c = R[side, :2].mean(0) - [ex0, ey0]; rx = 0.33 * iod; ry = 0.20 * iod
    cv2.ellipse(em, (int(c[0]), int(c[1] + 0.02 * iod)), (int(rx), int(ry)), 0, 0, 360, 1.0, -1)
em = cv2.GaussianBlur(em, (k, k), 0)
alpha_png(os.path.join(out, "blink_mask.png"), em)
eye_open = ey(R)
def eye_patch(i):
    M = sim_to_rest(L[i]); im = cv2.imread(frames[i])
    w = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)[ey0:ey1, ex0:ex1]
    sk = np.ones(em.shape, np.uint8)
    for side in ([33, 133, 159, 145], [362, 263, 386, 374]):                 # sin el ojo en sí
        c = R[side, :2].mean(0) - [ex0, ey0]
        cv2.ellipse(sk, (int(c[0]), int(c[1])), (int(0.24 * iod), int(0.09 * iod)), 0, 0, 360, 0, -1)
    return lowfreq_match(w, rest[ey0:ey1, ex0:ex1], sk, 0.12 * iod).astype(np.uint8)
front = np.array([abs(np.degrees(np.arctan2(sim_to_rest(P)[1, 0], sim_to_rest(P)[0, 0]))) <= 4 for P in L])
ev = np.where(front, eyes, 1e9); closed = int(np.argmin(ev))
half = int(np.argmin(np.where(front, np.abs(eyes - eye_open * 0.45), 1e9)))
cv2.imwrite(os.path.join(out, "blink.jpg"), eye_patch(closed), [cv2.IMWRITE_JPEG_QUALITY, 90])
cv2.imwrite(os.path.join(out, "blink_half.jpg"), eye_patch(half), [cv2.IMWRITE_JPEG_QUALITY, 90])

lib = {"base": "reposo.jpg", "w": W, "h": H, "fps": FPS, "cell": [bw, bh], "cols": COLS, "region": [x0, y0, bw, bh],
       "blink": [ex0, ey0, ex1 - ex0, ey1 - ey0], "features": ["open", "width", "outer", "pucker", "funnel", "jaw"],
       "frames": [{"f": m["f"], "v": m["v"], "src": m["src"], **({"still": True} if m.get("still") else {})} for m in meta], "targets": targets,
       "source": "v7 saludo (25 fps), alineado a reposo.jpg"}
json.dump(lib, open(os.path.join(out, "lib.json"), "w"), separators=(",", ":"))
print("celdas", len(cells), "caja", (x0, y0, bw, bh), "atlas", atlas.shape, "parpadeo", closed, half)
print({k: v for k, v in targets.items()})
print("rot max", max(abs(m["rot"]) for m in meta), "escala", min(m["scale"] for m in meta), max(m["scale"] for m in meta))
