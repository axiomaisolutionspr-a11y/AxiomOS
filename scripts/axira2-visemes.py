#!/usr/bin/env python3
"""Axira 2 en vivo: bocas y parpadeo REALES sacados del video de Axira 2 (LongCat, Drive «axira2_hablando_logo/final.mp4»).

Para cada sonido (visema) se toma el cuadro del video donde Axira hace esa boca, se alinea con la cara en
reposo (transformación de semejanza sobre puntos que no se mueven al hablar: nariz, pómulos, ojos), y se funde
con bordes suaves. Cada imagen de visema ya trae el reposo alrededor, así que el CRM solo cambia un rectángulo
sin que se note la costura.

  python3 scripts/axira2-visemes.py final.mp4 face_landmarker.task public/axira/face/v3/

Sin GPU ni servicios pagos. Modelos: MediaPipe Face Landmarker (Apache-2.0).
"""
import json, subprocess, sys, tempfile, pathlib
import numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

VIDEO, MODEL, OUT = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3])
OUT.mkdir(parents=True, exist_ok=True)
# Cuadros elegidos a mano mirando la hoja de bocas (numeración desde 1). Ver docs/axira/AVATAR_EN_VIVO.md.
BASE = 1
VISEMES = {"rest": BASE, "mbp": 96, "slight": 137, "i": 15, "e": 44, "a2": 153, "a": 79, "o": 7, "u": 112, "f": 16}
BLINK = 29
# Encuadre del CRM (igual que la foto de reposo de Axira 2): ancho completo, desde y=240, salida 600x720.
CROP_Y0, CROP_H, OUT_W, OUT_H = 240, 1296, 600, 720
STABLE = [1, 2, 4, 5, 6, 195, 197, 98, 327, 168, 33, 263, 133, 362, 234, 454, 123, 352, 50, 280]
LIPS_CHIN = [61, 291, 0, 17, 13, 14, 37, 267, 84, 314, 152, 148, 377, 176, 400, 202, 422, 210, 430, 57, 287, 164, 2, 98, 327]
EYES = [33, 133, 159, 145, 158, 153, 160, 144, 263, 362, 386, 374, 385, 380, 387, 373, 70, 300, 105, 334, 46, 276, 6]

tmp = pathlib.Path(tempfile.mkdtemp())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", VIDEO, str(tmp / "%03d.png")], check=True)
lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), num_faces=1))
def load(n):
    img = cv2.imread(str(tmp / f"{n:03d}.png"))
    r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)))
    pts = np.array([[p.x * img.shape[1], p.y * img.shape[0]] for p in r.face_landmarks[0]], np.float32)
    return img, pts

base, bp = load(BASE)
H, W = base.shape[:2]

def patch(n, idx, grow, feather):
    """Pega la zona `idx` del cuadro n sobre el reposo. Devuelve imagen completa y la máscara usada."""
    img, pts = load(n)
    M, _ = cv2.estimateAffinePartial2D(pts[STABLE], bp[STABLE], method=cv2.LMEDS)
    warped = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    wp = cv2.transform(pts[None], M)[0]
    # La zona cubre la boca del cuadro y la del reposo (si la mandíbula baja, también el mentón nuevo).
    hull = cv2.convexHull(np.vstack([wp[idx], bp[idx]]).astype(np.int32))
    mask = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(mask, hull, 255)
    mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow)))
    m = cv2.GaussianBlur(mask, (0, 0), feather).astype(np.float32)[..., None] / 255
    # Igualar el color medio en el borde (el video cambia un poco de luz entre cuadros).
    ring = (cv2.dilate(mask, np.ones((25, 25), np.uint8)) > 0) & (mask == 0) if False else (m[..., 0] > 0.05) & (m[..., 0] < 0.5)
    if ring.sum() > 100:
        warped = np.clip(warped.astype(np.float32) + (base[ring].mean(0) - warped[ring].mean(0)), 0, 255)
    out = (warped.astype(np.float32) * m + base.astype(np.float32) * (1 - m)).astype(np.uint8)
    return out, (m[..., 0] > 0.01)

def to_canvas(img):
    return cv2.resize(img[CROP_Y0:CROP_Y0 + CROP_H], (OUT_W, OUT_H), interpolation=cv2.INTER_AREA)
def rect_of(masks):
    ys, xs = np.where(np.any(masks, axis=0))
    s = OUT_W / W
    x0, y0 = int(xs.min() * s) - 2, int((ys.min() - CROP_Y0) * s) - 2
    x1, y1 = int(xs.max() * s) + 3, int((ys.max() - CROP_Y0) * s) + 3
    return [max(0, x0), max(0, y0), min(OUT_W, x1) - max(0, x0), min(OUT_H, y1) - max(0, y0)]

def save(region, imgs, ext=".jpg"):
    x, y, w, h = region
    for name, full in imgs.items():
        cv2.imwrite(str(OUT / f"{name}{ext}"), to_canvas(full)[y:y + h, x:x + w], [cv2.IMWRITE_JPEG_QUALITY, 90])

mouth = {k: patch(n, LIPS_CHIN, 41, 14) if n != BASE else (base, np.zeros((H, W), bool)) for k, n in VISEMES.items()}
mregion = rect_of([m for _, m in mouth.values()])
save(mregion, {k: v[0] for k, v in mouth.items()})
blink_img, blink_mask = patch(BLINK, EYES, 31, 10)
bregion = rect_of([blink_mask])
save(bregion, {"blink": blink_img})
cv2.imwrite(str(OUT / "base.jpg"), to_canvas(base), [cv2.IMWRITE_JPEG_QUALITY, 90])
json.dump({"w": OUT_W, "h": OUT_H, "region": mregion, "blink": bregion, "frames": VISEMES, "blinkFrame": BLINK}, open(OUT / "face.json", "w"))
# Hoja de revisión: cada visema completo, para mirarlo antes de publicar.
sheet = [cv2.putText(to_canvas(v[0])[150:500, 150:450].copy(), k, (8, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2) for k, v in mouth.items()]
sheet.append(cv2.putText(to_canvas(blink_img)[150:500, 150:450].copy(), "blink", (8, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2))
cv2.imwrite(str(tmp / "sheet.jpg"), np.vstack([np.hstack(sheet[:6]), np.hstack(sheet[6:] + [np.zeros_like(sheet[0])])]))
print(json.dumps({"region": mregion, "blink": bregion, "sheet": str(tmp / "sheet.jpg")}))
