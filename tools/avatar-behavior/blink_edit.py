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
BROW_L = [70, 63, 105, 66, 107]; BROW_R = [300, 293, 334, 296, 336]
CORNERS = {"L": (33, 133, LEFT_EYE, BROW_L), "R": (263, 362, RIGHT_EYE, BROW_R)}


REGION = LEFT_EYE + RIGHT_EYE + BROW_L + BROW_R + [168, 6, 197]


def pose_residual(q, Pi):
    """How well a library frame's eye region fits this frame after a 2D similarity alignment.
    Big when the head is turned/tilted differently (a 2D warp cannot fix that)."""
    M, _ = cv2.estimateAffinePartial2D(q[STABLE], Pi[STABLE])
    w = q[REGION] @ M[:, :2].T + M[:, 2]
    ew = float(np.linalg.norm(Pi[33] - Pi[133]))
    return float(np.sqrt(((w - Pi[REGION]) ** 2).sum(1).mean()) / ew), M


def eye_mask(shape, P, sides=("L", "R")):
    """Ellipse per eye: corner to corner (+ margin) and from just under the brow to under the lower lid.
    Covers the lid crease that moves in a blink, but never the brow, temple or hair."""
    m = np.zeros(shape[:2], np.float32)
    for sd in sides:
        a, b, eye, brow = CORNERS[sd]
        ew = float(np.linalg.norm(P[a] - P[b])); cx, cy = P[eye].mean(0)
        top = P[brow][:, 1].mean() + 0.3 * (cy - P[brow][:, 1].mean())
        bot = cy + 0.42 * ew
        ang = float(np.degrees(np.arctan2(P[b][1] - P[a][1], P[b][0] - P[a][0])))
        cv2.ellipse(m, (int(cx), int((top + bot) / 2)), (int(ew * 0.66), int((bot - top) / 2)), ang, 0, 360, 1.0, -1)
    ew = float(np.linalg.norm(P[33] - P[133]))
    return cv2.GaussianBlur(m, (0, 0), max(1.5, ew * 0.09))[..., None]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--remove", default="", help="frame ranges a-b separated by commas")
    ap.add_argument("--insert", default="", help="T:A-B,...  copy the good blink A-B of --donor so that it starts at frame T")
    ap.add_argument("--donor", help="video holding the good blink (usually the original, before removals)")
    ap.add_argument("--blink-at", default="", help="frames where to SYNTHESIZE a symmetric blink, eye by eye, from the donor's real eye images")
    ap.add_argument("--profile", default="0.7,0.35,0.1,0.03,0.03,0.12,0.3,0.52,0.72,0.9", help="openness per frame (1 = open): fast close, slow open")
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
    removed = set()
    for seg in [x for x in a.remove.split(",") if x]:
        u, v = [int(x) for x in seg.split("-")]; removed.update(range(u - a.pad - 1, v + a.pad + 2))
    lib0 = []
    for j in range(n):
        q = pts(frames[j]); P[j] = q
        if q is None: continue
        lib0.append((j, q, np.linalg.norm(q[159] - q[145]) / np.linalg.norm(q[33] - q[133]), np.linalg.norm(q[386] - q[374]) / np.linalg.norm(q[263] - q[362])))
    oL75 = np.percentile([x[2] for x in lib0], 75); oR75 = np.percentile([x[3] for x in lib0], 75)
    openlib = [x for x in lib0 if x[0] not in removed and x[2] > 0.8 * oL75 and x[3] > 0.8 * oR75]
    print(f"library: {len(lib0)} frames, {len(openlib)} with both eyes open", flush=True)
    for seg in [x for x in a.remove.split(",") if x]:
        s, e = [int(x) for x in seg.split("-")]
        s0, e0 = max(0, s - a.pad), min(n - 1, e + a.pad)
        for i in range(s0, e0 + 1):
            if P[i] is None: P[i] = pts(frames[i])
        prev = None
        for i in range(s0, e0 + 1):
            if P[i] is None: continue
            best = None
            for j, q, oL, oR in openlib:
                if s0 - 1 <= j <= e0 + 1: continue
                r, M = pose_residual(q, P[i])
                if prev is not None and j == prev[0]: r *= 0.8  # stickiness: avoid flicker between references
                if best is None or r < best[0]: best = (r, j, M)
            if best is None: continue
            prev = (best[1],)
            ref = cv2.warpAffine(frames[best[1]], best[2], (W, H), borderMode=cv2.BORDER_REFLECT).astype(np.float32)
            m = eye_mask(frames[i].shape, P[i])
            edge = 1.0  # full replacement also on the padded frames: half blends show a ghost lid while the eye starts to close
            out[i] = np.clip(frames[i] * (1 - m * edge) + ref * m * edge, 0, 255).astype(np.uint8)
        print(f"blink {s}-{e} removed (pose-matched open eyes)", flush=True)
    # --- insert real blinks: eyes of a good blink (donor frames) aligned to each target frame
    if a.insert:
        dc = cv2.VideoCapture(a.donor or a.video); donor = []
        while True:
            ok, f = dc.read()
            if not ok: break
            donor.append(f)
        DP = {}
        for job in a.insert.split(","):
            t, rng = job.split(":"); t = int(t); da, db = [int(x) for x in rng.split("-")]
            ref_open = da - 2  # donor frame with open eyes just before its blink: gives the full eye shape
            for k, d in enumerate(range(da, db + 1)):
                i = t + k
                if i >= n: break
                for j in (d, ref_open):
                    if j not in DP: DP[j] = pts(donor[j])
                Pi = pts(out[i])
                if Pi is None or DP[d] is None: continue
                M, _ = cv2.estimateAffinePartial2D(DP[d][STABLE], Pi[STABLE])
                src = cv2.warpAffine(donor[d], M, (W, H), borderMode=cv2.BORDER_REFLECT).astype(np.float32)
                ew = float(np.linalg.norm(Pi[33] - Pi[133])); m = np.zeros((H, W), np.float32)
                shapes = [Pi] + ([DP[ref_open] @ M[:, :2].T + M[:, 2]] if DP[ref_open] is not None else [])
                for q in shapes:
                    for eye in (LEFT_EYE, RIGHT_EYE): cv2.fillPoly(m, [q[eye].astype(np.int32)], 1.0)
                core = cv2.dilate(m, np.ones((max(3, int(ew * 0.5)),) * 2, np.uint8))
                feather = cv2.GaussianBlur(cv2.dilate(core, np.ones((max(3, int(ew * 0.2)),) * 2, np.uint8)), (0, 0), max(1.5, ew * 0.1))
                m = np.maximum(core, feather).clip(0, 1)[..., None]
                out[i] = np.clip(out[i] * (1 - m) + src * m, 0, 255).astype(np.uint8)
            print(f"blink inserted at {t} from donor {da}-{db}", flush=True)
    # --- synthesize symmetric blinks eye by eye from a library of the character's own eye images
    if a.blink_at:
        dc = cv2.VideoCapture(a.donor or a.video); donor = []
        while True:
            ok, f = dc.read()
            if not ok: break
            donor.append(f)
        lib = []  # (frame, landmarks, openness_left, openness_right)
        for j, f in enumerate(donor):
            q = pts(f)
            if q is None: continue
            oL = np.linalg.norm(q[159] - q[145]) / np.linalg.norm(q[33] - q[133])
            oR = np.linalg.norm(q[386] - q[374]) / np.linalg.norm(q[263] - q[362])
            lib.append((j, q, oL, oR))
        openL = np.percentile([x[2] for x in lib], 75); openR = np.percentile([x[3] for x in lib], 75)
        prof = [float(x) for x in a.profile.split(",")]
        for t in [int(x) for x in a.blink_at.split(",")]:
            for k, target in enumerate(prof):
                i = t + k
                if i >= n: break
                Pi = pts(out[i])
                if Pi is None: continue
                ew = float(np.linalg.norm(Pi[33] - Pi[133]))
                for side, eye, oi in (("L", LEFT_EYE, 2), ("R", RIGHT_EYE, 3)):
                    op = openL if side == "L" else openR
                    cands = sorted(lib, key=lambda x: abs(x[oi] / op - target))[:12]  # right openness...
                    sc = [(pose_residual(x[1], Pi), x) for x in cands]
                    (res, M), (j, q, *_) = min(sc, key=lambda z: z[0][0] + 0.5 * abs(z[1][oi] / op - target))  # ...and closest pose
                    src = cv2.warpAffine(donor[j], M, (W, H), borderMode=cv2.BORDER_REFLECT).astype(np.float32)
                    m = eye_mask(out[i].shape, Pi, (side,))
                    out[i] = np.clip(out[i] * (1 - m) + src * m, 0, 255).astype(np.uint8)
            print(f"symmetric blink synthesized at {t}", flush=True)
    tmp = tempfile.mkdtemp(); vw = cv2.VideoWriter(os.path.join(tmp, "v.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    for f in out: vw.write(f)
    vw.release()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(tmp, "v.mp4"), "-i", a.video, "-map", "0:v", "-map", "1:a?",
                    "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "copy", a.out], check=True)
    print("ok", a.out)


if __name__ == "__main__":
    main()
