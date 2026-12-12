"""Remove unwanted blinks from a finished avatar video (AxiomAI Behaviour, v1).

Why: video generators (Wan2.2-S2V for Axira v7) can blink 2-3x more often than people do in conversation
(literature: ~26/min average while conversing, Bentivoglio et al. 1997), and mid-word. Blinks read best at
phrase boundaries (Hömke et al. 2018). This tool keeps the blinks you choose and fills the others with the
character's OWN open eyes from the nearest open frames before and after, aligned to the current head pose,
using a single reference (two blended references double the lid lines), with a feathered mask on the eyes only (brows, nose and mouth untouched).

Usage:
  python3 blink_edit.py --video in.mp4 --remove 13-18,72-77 --out out.mp4   (frame ranges, inclusive)
"""
import argparse, os, subprocess, tempfile
import cv2, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

# eye contours (upper+lower lid) for the mask; stable points for alignment
LEFT_EYE = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7]
RIGHT_EYE = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]
STABLE = [33, 133, 263, 362, 168, 6, 197, 1, 234, 454, 10]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--remove", required=True, help="frame ranges a-b separated by commas")
    ap.add_argument("--pad", type=int, default=3, help="extra frames blended at each side")
    a = ap.parse_args()
    lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(
        model_asset_path=os.environ.get("FACE_LANDMARKER", "/root/models/mediapipe/face_landmarker.task"))))
    cap = cv2.VideoCapture(a.video); fps = cap.get(cv2.CAP_PROP_FPS) or 25
    frames = []
    while True:
        ok, f = cap.read()
        if not ok: break
        frames.append(f)
    n = len(frames); H, W = frames[0].shape[:2]

    def pts(f):
        r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB))).face_landmarks
        return None if not r else np.array([[q.x * W, q.y * H] for q in r[0]], np.float32)

    P = [None] * n
    out = [f.copy() for f in frames]
    for seg in a.remove.split(","):
        s, e = [int(x) for x in seg.split("-")]
        s0, e0 = max(0, s - a.pad), min(n - 1, e + a.pad)
        def ear(i):  # eye openness (lid gap / eye width), both eyes
            if P[i] is None: P[i] = pts(frames[i])
            if P[i] is None: return -1
            q = P[i]; return (np.linalg.norm(q[159] - q[145]) / np.linalg.norm(q[33] - q[133]) + np.linalg.norm(q[386] - q[374]) / np.linalg.norm(q[263] - q[362])) / 2
        # references: the MOST open frame within 8 frames on each side (a neighbour can be half-closed)
        r0 = max(range(max(0, s0 - 8), max(1, s0 - 1)), key=ear)
        r1 = max(range(min(n - 1, e0 + 2), min(n, e0 + 10)), key=ear)
        for i in range(s0, e0 + 1):
            if P[i] is None: P[i] = pts(frames[i])
        for i in range(s0, e0 + 1):
            if P[i] is None: continue
            w1 = 1.0 if ear(r1) > ear(r0) else 0.0  # ONE reference (the most open): blending two poses doubles the lids
            acc = np.zeros((H, W, 3), np.float32); wsum = 0.0
            ew = float(np.linalg.norm(P[i][33] - P[i][133]))
            m = np.zeros((H, W), np.float32)
            for r, wr in ((r0, 1 - w1), (r1, w1)):
                if P[r] is None or wr <= 0: continue
                M, _ = cv2.estimateAffinePartial2D(P[r][STABLE], P[i][STABLE])
                acc += wr * cv2.warpAffine(frames[r], M, (W, H), borderMode=cv2.BORDER_REFLECT).astype(np.float32); wsum += wr
                PRw = P[r] @ M[:, :2].T + M[:, 2]  # the OPEN eye shape, moved to this frame: covers the whole closed lid
                for eye in (LEFT_EYE, RIGHT_EYE):
                    cv2.fillPoly(m, [PRw[eye].astype(np.int32)], 1.0)
            if wsum == 0: continue
            ref = acc / wsum
            for eye in (LEFT_EYE, RIGHT_EYE):
                cv2.fillPoly(m, [P[i][eye].astype(np.int32)], 1.0)
            core = cv2.dilate(m, np.ones((max(3, int(ew * 0.5)),) * 2, np.uint8))  # solid inside: no ghost lid
            feather = cv2.GaussianBlur(cv2.dilate(core, np.ones((max(3, int(ew * 0.2)),) * 2, np.uint8)), (0, 0), max(1.5, ew * 0.1))
            m = np.maximum(core, feather).clip(0, 1)[..., None]
            edge = 1.0  # full replacement also on the padded frames: half blends show a ghost lid while the eye starts to close
            out[i] = np.clip(frames[i] * (1 - m * edge) + ref * m * edge, 0, 255).astype(np.uint8)
        print(f"blink {s}-{e} removed (refs {r0},{r1})", flush=True)
    tmp = tempfile.mkdtemp(); vw = cv2.VideoWriter(os.path.join(tmp, "v.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    for f in out: vw.write(f)
    vw.release()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(tmp, "v.mp4"), "-i", a.video, "-map", "0:v", "-map", "1:a?",
                    "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "copy", a.out], check=True)
    print("ok", a.out)


if __name__ == "__main__":
    main()
