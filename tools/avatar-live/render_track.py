"""Hace un video de prueba de la cara en vivo: foto de reposo + boca real escogida en cada cuadro + parpadeo.
Uso: render_track.py lib_dir track.json audio.wav salida.mp4 [--seed 3]
Es lo mismo que dibuja la web (AxiraLiveFace), para medirlo fuera del navegador."""
import json, sys, os, subprocess, tempfile, numpy as np, cv2
lib_dir, trf, wav, out = sys.argv[1:5]
seed = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else 3
lib = json.load(open(os.path.join(lib_dir, "lib.json"))); tr = json.load(open(trf))
base = cv2.imread(os.path.join(lib_dir, lib["base"])).astype(np.float32)
atlas = cv2.imread(os.path.join(lib_dir, "atlas.jpg")).astype(np.float32)
alpha = lambda f: cv2.imread(os.path.join(lib_dir, f), cv2.IMREAD_UNCHANGED)[..., 3:4].astype(np.float32) / 255
mask = alpha("mask.png"); bm = alpha("blink_mask.png")
blink = cv2.imread(os.path.join(lib_dir, "blink.jpg")).astype(np.float32)
half = cv2.imread(os.path.join(lib_dir, "blink_half.jpg")).astype(np.float32)
x0, y0, bw, bh = lib["region"]; cols = lib["cols"]; ex, ey, ew, eh = lib["blink"]
rng = np.random.default_rng(seed); nxt = 1.2
tmp = tempfile.mkdtemp()
for t, j in enumerate(tr["frames"]):
    im = base.copy()
    cell = atlas[(j // cols) * bh:(j // cols + 1) * bh, (j % cols) * bw:(j % cols + 1) * bw]
    reg = im[y0:y0 + bh, x0:x0 + bw]; im[y0:y0 + bh, x0:x0 + bw] = reg * (1 - mask) + cell * mask
    s = t / 25
    if s >= nxt:                                   # parpadeo ~160 ms: medio, cerrado, cerrado, medio
        k = int(round((s - nxt) * 25))
        p = [half, blink, blink, half][k] if k < 4 else None
        if p is not None:
            r = im[ey:ey + eh, ex:ex + ew]; im[ey:ey + eh, ex:ex + ew] = r * (1 - bm) + p * bm
        else: nxt = s + rng.uniform(2.5, 5.5)
    cv2.imwrite(f"{tmp}/{t:05d}.png", np.clip(im, 0, 255).astype(np.uint8))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "25", "-i", f"{tmp}/%05d.png", "-i", wav, "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-crf", "18", "-c:a", "aac", "-shortest", out], check=True)
print(out)
