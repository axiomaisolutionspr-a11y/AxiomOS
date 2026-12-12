"""Verificación fonética de la boca (lección del chat de los Reyes Magos: SyncNet solo no basta).
Mide en el video: (1) en cada m, b y p, si los labios CIERRAN (alineación forzada por letra = verdad de terreno);
(2) si la boca queda cerrada en los silencios; (3) desfase voz–boca (correlación de apertura con la energía).
Uso: check_phonetic.py video.mp4 align.json audio16k.wav [--json salida.json]
"""
import json, sys, subprocess, tempfile, glob, os, numpy as np, cv2, soundfile as sf
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
video, alf, wav = sys.argv[1:4]
FPS = 25
tmp = tempfile.mkdtemp()
subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-r", str(FPS), f"{tmp}/%05d.png"], check=True)
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=os.environ.get("FACE_LANDMARKER", os.path.expanduser("~/axiomai-studio/models/face_landmarker.task"))), num_faces=1))
op = []
for p in sorted(glob.glob(f"{tmp}/*.png")):
    im = cv2.imread(p); h, w = im.shape[:2]
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks: op.append(np.nan); continue
    P = np.array([[l.x * w, l.y * h] for l in r.face_landmarks[0]])
    op.append(np.linalg.norm(P[13] - P[14]) / np.linalg.norm(P[33] - P[263]))
op = np.array(op)
al = json.load(open(alf))
CLOSED = 0.02          # labios juntos (apertura interior / distancia entre ojos)
res = []
for c, s, e in al["chars"]:
    if c not in "mbpv": continue                   # en español la v suena como b (labios cerrados)
    f0, f1 = int((s - 0.04) * FPS), int(np.ceil(e * FPS)) + 1
    win = op[max(0, f0):f1]
    res.append({"letra": c, "t": s, "min_apertura": round(float(np.nanmin(win)), 3), "cierra": bool(np.nanmin(win) <= CLOSED)})
# silencios: entre palabras con hueco > 250 ms, y antes/después de hablar
ch = [c for c in al["chars"] if c[0] != "h"]; sil = []
for a, b in zip(ch, ch[1:]):                     # pausas reales: > 200 ms entre letras (alineación forzada)
    if b[1] - a[2] > 0.2: sil.append((a[2] + 0.06, b[1] - 0.06))
sil_open = [float(np.nanmean(op[int(s * FPS):int(e * FPS) + 1] > CLOSED * 1.5)) for s, e in sil if e > s]
# desfase: energía del audio a 25 fps contra apertura
y, sr = sf.read(wav); y = y if y.ndim == 1 else y.mean(1)
hop = sr // FPS; en = np.array([np.sqrt(np.mean(y[i * hop:(i + 1) * hop] ** 2)) for i in range(len(y) // hop)])
n = min(len(en), len(op)); a = np.nan_to_num(op[:n]); b = en[:n]
best = max(range(-6, 7), key=lambda k: np.corrcoef(a[max(0, k):n + min(0, k)], b[max(0, -k):n - max(0, k)])[0, 1])
corr = np.corrcoef(a[max(0, best):n + min(0, best)], b[max(0, -best):n - max(0, best)])[0, 1]
out = {"mbpv_total": len(res), "mbpv_cierran": sum(r["cierra"] for r in res), "detalle_mbpv": res,
       "silencios": len(sil), "silencio_boca_abierta_pct": round(100 * float(np.mean(sil_open)) if sil_open else 0, 1),
       "desfase_ms": best * 40, "correlacion_apertura_voz": round(float(corr), 3)}
print(json.dumps({k: v for k, v in out.items() if k != "detalle_mbpv"}, ensure_ascii=False))
for r in res: print(f"  {r['letra']} {r['t']:.2f}s  apertura mín {r['min_apertura']:.3f}  {'cierra' if r['cierra'] else 'NO CIERRA'}")
if "--json" in sys.argv: json.dump(out, open(sys.argv[sys.argv.index("--json") + 1], "w"), ensure_ascii=False, indent=1)
