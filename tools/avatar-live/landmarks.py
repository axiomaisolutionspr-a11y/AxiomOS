"""Puntos de la cara (MediaPipe FaceLandmarker, 478) de cada imagen. Uso: landmarks.py salida.npy img1 img2 ..."""
import os, sys, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
opt = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=os.environ.get("FACE_LANDMARKER", os.path.expanduser("~/axiomai-studio/models/face_landmarker.task"))),
                                   num_faces=1, output_face_blendshapes=True)
det = vision.FaceLandmarker.create_from_options(opt)
out, bs = [], []
for p in sys.argv[2:]:
    im = cv2.imread(p); h, w = im.shape[:2]
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks: out.append(np.full((478, 3), np.nan)); bs.append(np.full(52, np.nan)); continue
    out.append(np.array([[l.x * w, l.y * h, l.z * w] for l in r.face_landmarks[0]]))
    bs.append(np.array([c.score for c in r.face_blendshapes[0]]))
np.save(sys.argv[1], np.array(out)); np.save(sys.argv[1].replace(".npy", "_bs.npy"), np.array(bs))
names = [c.category_name for c in r.face_blendshapes[0]] if r.face_landmarks else []
open(sys.argv[1].replace(".npy", "_bs.txt"), "w").write("\n".join(names))
print(len(out), "cuadros")
