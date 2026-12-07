#!/usr/bin/env python3
"""Genera las formas de boca (visemas) de Axira a partir de UNA foto fija.

No usa IA ni GPU: deforma la zona de la boca de la foto (baja la mandíbula, separa los labios,
los estira o los redondea) y rellena el interior con boca y dientes. Cada forma se guarda como un
recorte de la zona `REGION`, igual que las de la Axira anterior, y AxiraFace las pinta encima de la foto.

    python3 scripts/axira-mouth-frames.py public/axira/face/axira-v2.jpg public/axira/face/v2/

Medidas para axira-v2.jpg (480x576): comisuras en x=195 y x=287, línea entre los labios en y≈360.
"""
import os
import sys

import numpy as np
from PIL import Image

REGION = (150, 330, 184, 144)          # x, y, ancho, alto (lo mismo va en AXIRA_FACE.region)
CX, SEAM_Y, HALF_W = 241.0, 360.5, 46.0  # centro de la boca, línea entre labios, media anchura
CHIN_Y = 437.0

# nombre: (apertura px, ancho relativo, dientes arriba 0-1, dientes abajo 0-1, apretar labios px)
SHAPES = {
    "rest":   (0.0, 1.00, 0.0, 0.0, 0.0),
    "mbp":    (0.0, 0.98, 0.0, 0.0, 1.6),
    "slight": (4.0, 1.00, 0.0, 0.0, 0.0),
    "e":      (9.0, 1.08, 0.50, 0.18, 0.0),
    "i":      (7.0, 1.12, 0.60, 0.25, 0.0),
    "a":      (19.0, 1.02, 0.32, 0.12, 0.0),
    "a2":     (15.0, 1.07, 0.38, 0.14, 0.0),
    "o":      (14.0, 0.84, 0.15, 0.0, 0.0),
    "u":      (8.0, 0.74, 0.0, 0.0, 0.0),
    "f":      (5.0, 1.00, 0.85, 0.0, 0.0),
}


def smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def sample(img, xs, ys):
    """Muestreo bilineal de img (H, W, 3) en coordenadas flotantes."""
    h, w = img.shape[:2]
    xs = np.clip(xs, 0, w - 1.001); ys = np.clip(ys, 0, h - 1.001)
    x0 = np.floor(xs).astype(int); y0 = np.floor(ys).astype(int)
    fx = (xs - x0)[..., None]; fy = (ys - y0)[..., None]
    a = img[y0, x0]; b = img[y0, x0 + 1]; c = img[y0 + 1, x0]; d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def seam(x):
    """Línea entre los labios (sube un poco hacia las comisuras, por la sonrisa)."""
    return SEAM_Y - 3.0 * np.clip((x - CX) / HALF_W, -1.2, 1.2) ** 2


def frame(src, open_px, width, teeth_top, teeth_bottom, press):
    rx, ry, rw, rh = REGION
    ss = 4  # supermuestreo: bordes suaves sin escalones
    ys, xs = np.mgrid[0:rh * ss, 0:rw * ss].astype(float)
    ys = ry + (ys + 0.5) / ss - 0.5; xs = rx + (xs + 0.5) / ss - 0.5
    # Cuánto se mueve cada columna: máximo en el centro, cero en las comisuras.
    u = (xs - CX) / (HALF_W * width)
    bell = smooth(1 - np.abs(u)) ** 0.55
    # Ancho: estira o junta la boca cerca de los labios; nada en los bordes del recorte.
    near = np.exp(-((ys - SEAM_Y) / 22.0) ** 2) * smooth(1 - np.abs((xs - CX) / (HALF_W * 1.7)))
    scale = 1 + (width - 1) * near
    sx = CX + (xs - CX) / scale
    s = seam(sx)
    down = open_px * bell                     # labio inferior y mandíbula
    up = open_px * 0.22 * bell                # el labio superior sube poco
    # Debajo de la boca: todo baja y se va frenando hasta el borde del recorte.
    below_fade = smooth((ry + rh - ys) / (ry + rh - s - down + 1e-6))
    below_side = smooth((rx + rw / 2 - np.abs(xs - (rx + rw / 2))) / 30.0)
    # Encima de la boca: sube un poco y se frena antes de la nariz.
    above_fade = smooth((ys - ry) / (s - up - ry + 1e-6))
    sy = ys.copy()
    lower = ys >= s + down
    upper = ys <= s - up
    sy[lower] = ys[lower] - (down * below_fade * below_side)[lower]
    sy[upper] = ys[upper] + (up * above_fade)[upper]
    if press:  # m/b/p: los labios se aprietan hacia la línea del medio
        pz = press * smooth(1 - np.abs(u)) * np.exp(-((ys - s) / 9.0) ** 2) * np.sign(ys - s)
        sy = sy + pz
    out = sample(src, sx, sy)

    inside = (~lower) & (~upper) & (down > 0.4)
    if inside.any():
        top = s - up; bot = s + down; span = np.maximum(bot - top, 1e-6)
        t = (ys - top) / span  # 0 arriba, 1 abajo dentro de la boca
        mouth = np.stack([58 - 30 * t, 22 - 10 * t, 26 - 12 * t], -1)  # rojo oscuro, más oscuro abajo
        mouth = mouth * (0.75 + 0.25 * bell[..., None])
        teeth = np.array([200.0, 190.0, 178.0])
        side = (0.72 + 0.28 * bell[..., None])  # más oscuros hacia las comisuras
        if teeth_top:
            band = (t < teeth_top) & (np.abs(u) < 0.8)
            shade = (1 - 0.30 * np.clip(t / max(teeth_top, 1e-6), 0, 1))[..., None]
            mouth = np.where(band[..., None], teeth * shade * side, mouth)
        if teeth_bottom:
            band = (t > 1 - teeth_bottom) & (np.abs(u) < 0.6)
            mouth = np.where(band[..., None], teeth * 0.72 * side, mouth)
        # Sombra del labio superior sobre el interior.
        mouth = mouth * (0.7 + 0.3 * smooth(t / 0.25))[..., None]
        out = np.where(inside[..., None], mouth, out)
    out = out.reshape(rh, ss, rw, ss, 3).mean(axis=(1, 3))
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def main(photo, out_dir):
    src = np.asarray(Image.open(photo).convert("RGB"), float)
    os.makedirs(out_dir, exist_ok=True)
    for name, params in SHAPES.items():
        frame(src, *params).save(os.path.join(out_dir, f"{name}.jpg"), quality=90)
    print("listas:", ", ".join(SHAPES))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
