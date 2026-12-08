#!/usr/bin/env python3
"""Axira 2.0 en vivo, versión 4: cara deformable hecha con el video aprobado de Axira 2.0 (v7).

Por qué existe (7-dic-2026): la versión 3 pegaba 10 rectángulos de boca sacados de otros cuadros. Cada rectángulo
traía su propia barbilla, piel y luz, así que la quijada y el tono brincaban al cambiar de boca y la "o" salía
exagerada. Aquí la piel es SIEMPRE la de un solo cuadro (el reposo):

  1. Se toma un cuadro de reposo del video v7 (boca cerrada, ojos abiertos, de frente).
  2. Para cada forma de boca (visema) se elige un cuadro real de v7, se alinea con el reposo usando puntos que no
     se mueven al hablar (ojos, nariz, frente) y se guarda SOLO cuánto se movieron los puntos de labios, quijada y
     mejillas. En el navegador esos desplazamientos deforman la malla del reposo: la quijada baja de verdad y la piel,
     la luz y la barbilla siguen siendo las del reposo.
  3. Lo único que se copia de cada cuadro es el interior de la boca (dientes, lengua y sombra), recortado justo por
     el borde interior de los labios. Eso va en un atlas pequeño.
  4. El parpadeo es la zona de los ojos de un cuadro real con los ojos cerrados, igualada en color.

  python3 scripts/axira2-face-v4.py "Axira 2.0 - v7.mp4" face_landmarker.task public/axira/face/v4/ [--seconds 7.3]

Sin GPU ni servicios pagos. MediaPipe Face Landmarker (Apache-2.0), OpenCV, SciPy.
"""
import argparse, json, pathlib, subprocess, tempfile
import numpy as np, cv2, mediapipe as mp
from scipy.spatial import Delaunay
from mediapipe.tasks.python import vision, BaseOptions

ap = argparse.ArgumentParser()
ap.add_argument("video"); ap.add_argument("model"); ap.add_argument("out")
ap.add_argument("--seconds", type=float, default=7.3, help="parte del video con Axira (antes de la tarjeta final)")
ap.add_argument("--size", default="600x720"); ap.add_argument("--face-center", default="0.5,0.40")
ap.add_argument("--base", type=int, default=-1, help="cuadro de reposo (0 = el primero); -1 = elegir solo")
ap.add_argument("--pick", default="", help="forzar cuadros, p. ej. a=79,o=7")
a = ap.parse_args()
OUT = pathlib.Path(a.out); OUT.mkdir(parents=True, exist_ok=True)
OW, OH = (int(x) for x in a.size.split("x"))
FCX, FCY = (float(x) for x in a.face_center.split(","))

# Puntos de MediaPipe Face Mesh
STABLE = [1, 2, 4, 5, 6, 195, 197, 168, 33, 263, 133, 362, 234, 454, 123, 352, 10, 151, 9, 8]
INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
L_EYE = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7]
R_EYE = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382]
KEYS = ["mbp", "slight", "e", "i", "a", "a2", "o", "u", "f", "s"]  # s = sonrisa al hablar

tmp = pathlib.Path(tempfile.mkdtemp())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-t", str(a.seconds), "-i", a.video, str(tmp / "%04d.png")], check=True)
files = sorted(tmp.glob("*.png"))
lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=a.model), num_faces=1, output_face_blendshapes=True))

frames, pts, blend = [], [], []
for f in files:
    img = cv2.imread(str(f)); H, W = img.shape[:2]
    r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks:
        frames.append(None); pts.append(None); blend.append(None); continue
    frames.append(f); pts.append(np.array([[p.x * W, p.y * H] for p in r.face_landmarks[0]], np.float32))
    blend.append({c.category_name: c.score for c in r.face_blendshapes[0]})
ok = [i for i, p in enumerate(pts) if p is not None]
fw0 = float(np.median([np.ptp(pts[i][:, 0]) for i in ok]))

def feats(p):
    fw = np.ptp(p[:, 0])
    return dict(open=(p[14, 1] - p[13, 1]) / fw, wid=abs(p[291, 0] - p[61, 0]) / fw,
                eye=((p[145, 1] - p[159, 1]) + (p[374, 1] - p[386, 1])) / fw,
                yaw=abs(p[1, 0] - (p[33, 0] + p[263, 0]) / 2) / fw,
                smile=((p[13, 1] + p[14, 1]) / 2 - (p[61, 1] + p[291, 1]) / 2) / fw)
F = {i: feats(pts[i]) for i in ok}
omax = max(F[i]["open"] for i in ok)

# 1) Reposo: boca cerrada, ojos bien abiertos, de frente; mejor al final del habla (para empalmar con el saludo).
if a.base >= 0:
    BASE = a.base
else:
    cand = [i for i in ok if F[i]["open"] < 0.012 and F[i]["eye"] > np.percentile([F[j]["eye"] for j in ok], 40)]
    BASE = min(cand, key=lambda i: F[i]["yaw"] * 3 - i / len(files) * 0.02) if cand else ok[0]
base_img = cv2.imread(str(frames[BASE])); bp = pts[BASE]
H, W = base_img.shape[:2]
# Recorte: la cara centrada en (FCX, FCY) del lienzo, a la escala nativa del video (no se agranda).
cx, cy = bp[[33, 263, 1]].mean(0)
x0 = int(round(cx - FCX * OW)); y0 = int(round(cy - FCY * OH))
x0 = max(0, min(W - OW, x0)); y0 = max(0, min(H - OH, y0))
def crop(img): return img[y0:y0 + OH, x0:x0 + OW]
def cpts(p): return p - np.array([x0, y0], np.float32)

aligned = {}
def align(i):
    if i in aligned: return aligned[i]
    img = cv2.imread(str(frames[i])); p = pts[i]
    M, _ = cv2.estimateAffinePartial2D(p[STABLE], bp[STABLE], method=cv2.LMEDS)
    wimg = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    wp = cv2.transform(p[None], M)[0]
    aligned[i] = (wimg, wp); return aligned[i]

# 2) Visemas: cuadros reales elegidos por la forma de los labios (ya alineados), lejos del reposo en el tiempo.
speech = [i for i in ok if abs(i - BASE) > 3]
A = {i: feats(align(i)[1]) for i in speech}
def pick(cond, score, avoid=()):
    c = [i for i in speech if cond(A[i]) and all(abs(i - j) > 2 for j in avoid)]
    return max(c, key=lambda i: score(A[i])) if c else None
picked = {}
picked["a"] = pick(lambda f: True, lambda f: f["open"])
om = A[picked["a"]]["open"]
picked["a2"] = pick(lambda f: 0.62 * om < f["open"] < 0.88 * om, lambda f: f["wid"], [picked["a"]])
picked["o"] = pick(lambda f: 0.40 * om < f["open"] < 0.80 * om, lambda f: -f["wid"])
picked["u"] = pick(lambda f: 0.12 * om < f["open"] < 0.40 * om, lambda f: -f["wid"], [picked["o"]])
picked["e"] = pick(lambda f: 0.32 * om < f["open"] < 0.62 * om, lambda f: f["wid"], [picked["a2"]])
picked["i"] = pick(lambda f: 0.12 * om < f["open"] < 0.36 * om, lambda f: f["wid"], [picked["e"]])
picked["slight"] = pick(lambda f: 0.15 * om < f["open"] < 0.32 * om, lambda f: -abs(f["wid"] - np.median([A[j]["wid"] for j in speech])))
mid = [i for i in speech if 0.12 * len(files) < i < 0.88 * len(files)]
picked["mbp"] = min(mid, key=lambda i: A[i]["open"] + abs(A[i]["wid"] - feats(bp)["wid"]) * 0.3)
picked["s"] = pick(lambda f: 0.15 * om < f["open"] < 0.5 * om, lambda f: f["smile"] + f["wid"] * 0.5, [picked.get("e"), picked.get("i")])
picked["f"] = pick(lambda f: 0.06 * om < f["open"] < 0.2 * om, lambda f: -f["open"] - f["wid"] * 0.2, [picked["mbp"]])
for kv in filter(None, a.pick.split(",")):
    k, v = kv.split("="); picked[k] = int(v)
picked = {k: (v if v is not None else picked["slight"]) for k, v in picked.items()}

# 3) Malla: puntos de la cara (sin iris) + borde del lienzo y un anillo fijo alrededor de la cara.
bpc = cpts(bp)
face_idx = list(range(468))
ring = []
hull = cv2.convexHull(bpc[face_idx]).reshape(-1, 2)
c0 = bpc[face_idx].mean(0)
for t in np.linspace(0, 2 * np.pi, 28, endpoint=False):
    d = np.array([np.cos(t), np.sin(t)])
    proj = max(float(np.dot(h - c0, d)) for h in hull)
    ring.append(c0 + d * (proj + 0.12 * fw0))
border = []
for s in np.linspace(0, 1, 9):
    border += [(s * (OW - 1), 0), (s * (OW - 1), OH - 1), (0, s * (OH - 1)), (OW - 1, s * (OH - 1))]
V = np.vstack([bpc[face_idx], np.array(ring), np.array(border)]).astype(np.float32)
V = np.clip(V, 0, [OW - 1, OH - 1])
V, uniq = np.unique(np.round(V, 2), axis=0, return_index=True)
order = np.argsort(uniq); V = V[order]; src = np.array(face_idx + [-1] * (len(ring) + len(border)))[np.sort(uniq)]
lm_to_v = {int(s): k for k, s in enumerate(src) if s >= 0}

# Cuánto pesa el movimiento de cada punto: 0 arriba de la nariz, 1 en boca y quijada.
fwb = np.ptp(bpc[:, 0])
y_top, y_mouth = bpc[2, 1] - 0.02 * fwb, bpc[0, 1]
def wgt(y): return float(np.clip((y - y_top) / max(1, y_mouth - y_top), 0, 1)) ** 1.2

# Labios: se respeta el movimiento exacto. Resto de la cara: movimiento suavizado (el contorno de la cara de
# MediaPipe tiembla entre cuadros y hacía picos en la barbilla). El contorno se mueve casi solo en vertical, y el
# anillo de debajo de la barbilla acompaña a medias (el cuello se estira un poco cuando baja la quijada).
LIPS = sorted({61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409,
               78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 191, 80, 81, 82, 13, 312, 311, 310, 415})
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176,
        149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
lm_ids = np.array(sorted(lm_to_v)); lm_xy = bpc[lm_ids]
sig = 0.07 * fwb
Wk = np.exp(-((lm_xy[:, None, :] - lm_xy[None, :, :]) ** 2).sum(-1) / (2 * sig * sig))
Wk /= Wk.sum(1, keepdims=True)
oval_v = np.array([lm_to_v[i] for i in OVAL])
# pareja espejo de cada punto (respecto a la línea media de la cara en el cuadro base)
mx = float(np.median(bpc[[1, 4, 5, 6, 168, 197, 195, 0, 17, 152], 0]))
mirp = lm_xy * np.array([-1.0, 1.0]) + np.array([2 * mx, 0.0])
mir = np.array([int(np.argmin(((lm_xy - q) ** 2).sum(1))) for q in mirp])
# vecinos en la malla de reposo (solo para suavizar el movimiento de la piel entre labios y contorno)
_tri0 = Delaunay(V).simplices
nbr = [set() for _ in range(len(V))]
for t in _tri0:
    for a_ in t:
        nbr[a_].update(int(b_) for b_ in t if b_ != a_)
nbr = [np.array(sorted(n)) for n in nbr]
free = [lm_to_v[li] for li in lm_ids if li not in LIPS and li not in OVAL and wgt(bpc[li, 1]) > 0]
disp = {}
for k in KEYS:
    _, wp = align(picked[k]); wpc = cpts(wp)
    raw = np.array([wpc[i] - bpc[i] for i in lm_ids])
    # simetría (solo fuera de los labios): el giro leve de la cabeza en el video hacía que un lado de la quijada se moviera más que el otro
    sym = 0.5 * (raw + raw[mir] * np.array([-1.0, 1.0]))
    smooth = Wk @ sym
    d = np.zeros_like(V)
    for n, li in enumerate(lm_ids):
        vi = lm_to_v[li]
        dv = raw[n] if li in LIPS else smooth[n]
        if li in OVAL: dv = np.array([dv[0] * 0.15, dv[1]])
        d[vi] = dv * wgt(bpc[li, 1])
    # anillo y bordes: bajo la boca siguen a medias al contorno más cercano, solo en vertical
    for vi in range(len(V)):
        if src[vi] >= 0 or V[vi, 1] < y_mouth or V[vi, 0] in (0, OW - 1) or V[vi, 1] >= OH - 1: continue
        near = oval_v[np.argmin(((V[oval_v] - V[vi]) ** 2).sum(1))]
        d[vi] = np.array([0.0, 0.5 * d[near, 1]])
    # piel entre labios y contorno: movimiento armónico (promedio de vecinos), así la piel junto a los labios
    # acompaña a los labios sin pliegues y se va apagando hacia la quijada
    for _ in range(400):
        for vi in free:
            d[vi] = d[nbr[vi]].mean(0) * (0.35 + 0.65 * wgt(V[vi, 1]))
    disp[k] = d

# Malla: la cara usa la triangulación canónica de MediaPipe (labios con topología correcta y la boca como hueco);
# alrededor (pelo, cuello, ojos si quedan huecos) se rellena con Delaunay calculado con la boca ABIERTA (visema "a"),
# sin triángulos dentro de la boca ni encima de la cara. Primero el relleno, luego la cara (se dibuja en ese orden).
import mediapipe as _mp
_edges = {(c.start, c.end) for c in _mp.tasks.vision.FaceLandmarksConnections.FACE_LANDMARKS_TESSELATION}
_adj = {}
for a_, b_ in _edges:
    _adj.setdefault(a_, set()).add(b_); _adj.setdefault(b_, set()).add(a_)
canon = set()
for a_, b_ in _edges:
    for c_ in _adj[a_] & _adj[b_]:
        canon.add(tuple(sorted((a_, b_, c_))))
Va = V + disp["a"]
def _area(t, X): return (X[t[1], 0] - X[t[0], 0]) * (X[t[2], 1] - X[t[0], 1]) - (X[t[1], 1] - X[t[0], 1]) * (X[t[2], 0] - X[t[0], 0])
tri_c = []
for t in canon:
    if not all(i in lm_to_v for i in t): continue
    tv = [lm_to_v[i] for i in t]
    if abs(_area(tv, V)) < 0.5: continue
    if _area(tv, V) < 0: tv = [tv[0], tv[2], tv[1]]
    tri_c.append(tv)
# triángulos de 3 vértices conectados que no son caras reales: los que contienen otro punto de la cara
_pts = V[[lm_to_v[i] for i in lm_ids]]
def _contains(tv):
    a_, b_, c_ = V[tv]
    m = np.array([b_ - a_, c_ - a_]).T
    try: uvw = np.linalg.solve(m, (_pts - a_).T).T
    except np.linalg.LinAlgError: return True
    inside = (uvw[:, 0] > 0.02) & (uvw[:, 1] > 0.02) & (uvw.sum(1) < 0.98)
    return inside.any()
tri_c = [tv for tv in tri_c if not _contains(tv)]
cover = np.zeros((OH, OW), np.uint8)
for tv in tri_c: cv2.fillConvexPoly(cover, np.round(Va[tv]).astype(np.int32), 255)
poly = Va[[lm_to_v[i] for i in INNER]].astype(np.float32)
tri_f = []
for t in Delaunay(Va).simplices:
    c = Va[t].mean(0)
    if cv2.pointPolygonTest(poly, (float(c[0]), float(c[1])), False) > 0: continue
    if cover[int(np.clip(c[1], 0, OH - 1)), int(np.clip(c[0], 0, OW - 1))]: continue
    tri_f.append(list(t))
tri_face = np.array(tri_f + tri_c, np.int32)
hole = list(range(0))
print(json.dumps({"canon": len(tri_c), "relleno": len(tri_f)}))

# 4) Atlas del interior de la boca (un mosaico por visema) y su contorno en coordenadas del mosaico.
mcx, mcy = bpc[[13, 14]].mean(0)
TW, TH = 176, 120
atlas = np.zeros((TH * 3, TW * 4, 3), np.uint8)
uv = {}
for n, k in enumerate(KEYS):
    wimg, wp = align(picked[k]); wpc = cpts(wp); cimg = crop(wimg)
    tx, ty = (n % 4) * TW, (n // 4) * TH
    sx, sy = int(round(mcx - TW / 2)), int(round(mcy - TH / 2 + 0.06 * fwb))
    tile = cimg[sy:sy + TH, sx:sx + TW].astype(np.float32)
    # el fondo de la boca no debe verse como un hueco negro: lo oscuro se aclara hacia un rojo oscuro de cavidad
    lum = tile.mean(2, keepdims=True)
    dark = np.clip((60 - lum) / 60, 0, 1) * 0.8
    tile = np.clip(tile * (1 - dark) + np.array([38, 30, 72], np.float32) * dark, 0, 255).astype(np.uint8)
    atlas[ty:ty + tile.shape[0], tx:tx + tile.shape[1]] = tile
    uv[k] = [[float(wpc[i, 0] - sx + tx), float(wpc[i, 1] - sy + ty)] for i in INNER]
cv2.imwrite(str(OUT / "boca.jpg"), atlas, [cv2.IMWRITE_JPEG_QUALITY, 90])

# 5) Parpadeo: ojos de un cuadro real cerrado, alineado, igualado en color, con bordes suaves (PNG con alfa).
blink_i = min(ok, key=lambda i: F[i]["eye"])
bimg, bwp = align(blink_i); bc = crop(bimg); bwpc = cpts(bwp)
base_c = crop(base_img)
mask = np.zeros((OH, OW), np.uint8)
for eye in (L_EYE, R_EYE):
    poly = np.vstack([bpc[eye], bwpc[eye]])
    cv2.fillConvexPoly(mask, cv2.convexHull(poly.astype(np.int32)), 255)
mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(0.09 * fwb), int(0.07 * fwb))))
soft = cv2.GaussianBlur(mask, (0, 0), 0.025 * fwb).astype(np.float32) / 255
ringm = (soft > 0.05) & (soft < 0.6)
bc = np.clip(bc.astype(np.float32) + (base_c[ringm].astype(np.float32).mean(0) - bc[ringm].astype(np.float32).mean(0)), 0, 255)
ys, xs = np.nonzero(soft > 0.01); bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
rgba = np.dstack([bc[by0:by1, bx0:bx1], soft[by0:by1, bx0:bx1, None] * 255]).astype(np.uint8)
cv2.imwrite(str(OUT / "parpadeo.png"), rgba)

cv2.imwrite(str(OUT / "reposo.jpg"), base_c, [cv2.IMWRITE_JPEG_QUALITY, 92])
json.dump({
    "version": 4, "source": pathlib.Path(a.video).name, "w": OW, "h": OH, "baseFrame": BASE, "frames": picked, "blinkFrame": blink_i,
    "vertices": np.round(V, 2).tolist(), "triangles": tri_face.tolist(),
    "inner": [lm_to_v[i] for i in INNER], "innerUv": uv, "atlas": [TW * 4, TH * 3],
    "disp": {k: np.round(disp[k], 2).tolist() for k in KEYS},
    "blink": [int(bx0), int(by0), int(bx1 - bx0), int(by1 - by0)],
    "mouth": [float(mcx), float(mcy)], "faceWidth": float(fwb),
}, open(OUT / "cara.json", "w"))
def flips(D):
    P = V + D; Q = V
    def area(X):
        u = X[tri_face[:, 1]] - X[tri_face[:, 0]]; v = X[tri_face[:, 2]] - X[tri_face[:, 0]]
        return u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    return int(np.sum(np.sign(area(P)) != np.sign(area(Q))))
# 6) Pesos del saludo (cuadro por cuadro del video real): así el saludo con la voz aprobada sincroniza exacto.
from scipy.optimize import nnls
LV = [lm_to_v[i] for i in LIPS]
Bm = np.stack([disp[k][LV].ravel() for k in KEYS], 1)
seq = []
for i in range(len(files)):
    if pts[i] is None: seq.append(seq[-1] if seq else [0.0] * len(KEYS)); continue
    M, _ = cv2.estimateAffinePartial2D(pts[i][STABLE], bp[STABLE], method=cv2.LMEDS)
    wp = cv2.transform(pts[i][None], M)[0]
    tgt = np.array([(wp[l] - bp[l]) * wgt(bpc[l, 1]) for l in LIPS]).ravel()
    w, _ = nnls(Bm, tgt)
    seq.append([round(float(min(x, 1.2)), 3) for x in w])
fps_v = float(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate",
                              "-of", "csv=p=0", a.video], capture_output=True, text=True).stdout.strip().split("/")[0]) or 25
json.dump({"fps": fps_v, "keys": KEYS, "w": seq}, open(OUT / "saludo.json", "w"))
print(json.dumps({"flips": {k: flips(disp[k]) for k in KEYS}}))
print(json.dumps({"base": BASE, "blink": blink_i, "frames": picked, "verts": len(V), "tris": len(tri_face), "hole": len(hole),
                  "faceWidth": round(float(fwb)), "crop": [x0, y0]}))
