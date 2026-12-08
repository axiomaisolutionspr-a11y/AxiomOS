#!/usr/bin/env python3
"""AxiomAI end card: a separate closing card (no presenter behind it) with the official logo.

usage: end_card.py OUT.png [--size 1080x1920]
Background: dark navy gradient in the logo's own palette. Logo: the official transparent master
(axiomos/public/axiomai-logo-transparent.webp), only resized - never redrawn.
"""
import argparse, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

LOGO = "/home/claude/axiomos/public/axiomai-logo-transparent.webp"
FONT = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--size", default="1080x1920")
    a = ap.parse_args(); W, H = map(int, a.size.split("x"))
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.sqrt(((x - W / 2) / W) ** 2 + ((y - H * 0.46) / H) ** 2)
    t = np.clip(r / 0.75, 0, 1)[..., None]
    c0, c1 = np.array([14, 28, 66]), np.array([3, 7, 20])           # navy centre -> near black
    bg = Image.fromarray((c0 * (1 - t) + c1 * t).astype(np.uint8), "RGB").convert("RGBA")
    logo = Image.open(LOGO).convert("RGBA"); logo = logo.crop(logo.getbbox())
    lw = int(W * 0.66); logo = logo.resize((lw, int(logo.height * lw / logo.width)), Image.LANCZOS)
    ly = int(H * 0.46 - logo.height / 2)
    try: font = ImageFont.truetype(FONT, int(W * 0.05))
    except OSError: font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", int(W * 0.05))
    d = ImageDraw.Draw(bg); txt = "Powered by"
    tw = d.textbbox((0, 0), txt, font=font)[2]
    d.text(((W - tw) // 2, ly - int(W * 0.10)), txt, font=font, fill=(226, 236, 255, 255))
    bg.alpha_composite(logo, ((W - lw) // 2, ly))
    bg.convert("RGB").save(a.out)

if __name__ == "__main__":
    main()
