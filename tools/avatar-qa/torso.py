#!/usr/bin/env python3
"""AxiomAI — torso / arms measurement with MediaPipe Pose Landmarker (Apache 2.0), camera motion removed.

    python3 tools/avatar-qa/torso.py video.mp4 --json torso.json --csv torso.csv

Why (QA V6 review, 3-dic-2026): the old "shoulder_motion" was optical flow in a box under the chin; it cannot tell
the torso from the head, the camera or compression noise. Here:
  * pose landmarks per frame: shoulders (11/12), elbows (13/14), wrists (15/16), hips (23/24) with visibility;
  * camera motion: the torso region's optical flow is taken RELATIVE to the background beside the person
    (left/right strips at torso height). A first try with phase correlation of the top strip added ~0.04 px of
    noise per frame and made a frozen torso look like it moved; the landmark coordinates keep that rough shift
    (camera_shift_px) only for reference;
  * head contribution: shoulders are measured in a frame where the nose is NOT used, and we also report the
    share of shoulder motion that just follows the head (corr. with nose motion);
  * units: shoulder widths (sw), so 1080p and 720p are comparable.
Output metrics (only from frames where both shoulders are visible ≥ 0.5):
  torso_flow_sw_s      mean speed of the torso REGION (median optical-flow vector between the shoulders and below,
                       camera removed), sw/s — the main number: landmark jitter (~0.02 sw/s) hides small motion
  torso_flow_still_pct frames whose torso region moved < 0.05 px (frozen)
  torso_speed_sw_s     mean speed of the shoulder landmarks' midpoint (sw/s; noisy: ~0.02 even on a frozen torso)
  torso_range_sw       p95–p5 of the shoulder midpoint height (sw) — breathing / posture shifts
  shoulder_roll_std_deg  std of the shoulder-line angle
  head_follow_corr     corr(shoulder midpoint, nose) vertical velocity — 1 = torso only moves with the head
  arms_visible_pct, wrists_visible_pct, missing_pct
Nothing here judges naturalness; it says whether the torso moves at all and how much, against a human reference.
"""
import argparse, csv, json, os, subprocess
import numpy as np
import cv2

MODEL = os.environ.get("POSE_LANDMARKER", "/home/claude/models/mediapipe/pose_landmarker_lite.task")
IDX = {"nose": 0, "l_sh": 11, "r_sh": 12, "l_el": 13, "r_el": 14, "l_wr": 15, "r_wr": 16, "l_hip": 23, "r_hip": 24}


def measure(video, fps_out=25, max_frames=0):
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    det = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.VIDEO, num_poses=1))
    cap = cv2.VideoCapture(video); fps = cap.get(cv2.CAP_PROP_FPS) or fps_out
    rows, prev_bg, cam, prev_g = [], None, np.zeros(2), None
    i = 0
    while True:
        ok, f = cap.read()
        if not ok or (max_frames and i >= max_frames): break
        h, w = f.shape[:2]
        # camera: background strip (top 12 % of the frame) — on these shots it is wall/ceiling, never the person
        bg = cv2.cvtColor(f[: int(h * 0.12)], cv2.COLOR_BGR2GRAY).astype(np.float32)
        if prev_bg is not None:
            (dx, dy), resp = cv2.phaseCorrelate(prev_bg, bg)
            if resp > 0.2: cam += (dx, dy)
        prev_bg = bg
        r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(f[..., ::-1])), int(i * 1000 / fps))
        row = {"frame": i, "t": round(i / fps, 3), "cam_x": float(cam[0]), "cam_y": float(cam[1])}
        g = cv2.cvtColor(cv2.resize(f, (w // 2, h // 2)), cv2.COLOR_BGR2GRAY)
        if r.pose_landmarks:
            P = r.pose_landmarks[0]
            for k, j in IDX.items():
                row[k + "_x"] = P[j].x * w - cam[0]; row[k + "_y"] = P[j].y * h - cam[1]; row[k + "_v"] = float(P[j].visibility)
            # coherent motion of the torso region (between the shoulders, from shoulder line down), sub-pixel optical
            # flow; the MEDIAN vector of the region = the torso moving, not texture/compression noise
            if prev_g is not None and P[11].visibility >= 0.5 and P[12].visibility >= 0.5:
                xa, xb = sorted([P[11].x * w / 2, P[12].x * w / 2]); ys = max(P[11].y, P[12].y) * h / 2
                sw2 = xb - xa; y0 = int(ys + 0.05 * sw2); y1 = int(min(h / 2, ys + 0.9 * sw2))
                x0, x1 = int(xa + 0.1 * sw2), int(xb - 0.1 * sw2)
                if y1 - y0 > 8 and x1 - x0 > 8:
                    fl = cv2.calcOpticalFlowFarneback(prev_g[y0:y1, x0:x1], g[y0:y1, x0:x1], None, 0.5, 2, 15, 3, 5, 1.2, 0)
                    row["torso_flow_x"] = float(np.median(fl[..., 0])) * 2; row["torso_flow_y"] = float(np.median(fl[..., 1])) * 2
                    # camera = background beside the person (left/right 7 % strips at torso height), same flow method
                    H2, W2 = g.shape; by0, by1 = int(H2 * 0.35), int(H2 * 0.75); bw = max(8, int(W2 * 0.07))
                    bgv = []
                    for xs in (slice(0, bw), slice(W2 - bw, W2)):
                        fb = cv2.calcOpticalFlowFarneback(prev_g[by0:by1, xs], g[by0:by1, xs], None, 0.5, 2, 15, 3, 5, 1.2, 0)
                        bgv.append((np.median(fb[..., 0]), np.median(fb[..., 1])))
                    row["bg_flow_x"] = float(np.median([b[0] for b in bgv])) * 2; row["bg_flow_y"] = float(np.median([b[1] for b in bgv])) * 2
        prev_g = g
        rows.append(row); i += 1
    cap.release()
    return rows, fps


def summarize(rows, fps):
    n = len(rows)
    ok = np.array([("l_sh_v" in r and r["l_sh_v"] >= 0.5 and r["r_sh_v"] >= 0.5) for r in rows])
    res = {"frames": n, "fps": round(fps, 2), "missing_pct": round(100 * (1 - ok.mean()), 1) if n else 100.0}
    if ok.sum() < max(10, 0.5 * n):
        res["error"] = f"hombros visibles solo en {int(ok.sum())}/{n} cuadros"; return res
    g = lambda k: np.array([r.get(k, np.nan) for r in rows], float)
    lx, ly, rx, ry = g("l_sh_x"), g("l_sh_y"), g("r_sh_x"), g("r_sh_y")
    sw = np.nanmedian(np.hypot(lx - rx, ly - ry)[ok])
    mx, my = ((lx + rx) / 2)[ok], ((ly + ry) / 2)[ok]
    # light smoothing (3 frames) so landmark jitter is not counted as motion
    k = np.ones(3) / 3
    mxs, mys = np.convolve(mx, k, "same")[1:-1], np.convolve(my, k, "same")[1:-1]
    v = np.hypot(np.diff(mxs), np.diff(mys)) * fps / sw
    roll = np.degrees(np.arctan2((ly - ry)[ok], (lx - rx)[ok]))   # image-left = person's right: no ±180° wrap
    ny = g("nose_y")[ok]
    vy_sh, vy_n = np.diff(mys), np.diff(np.convolve(ny, k, "same")[1:-1])
    hf = float(np.corrcoef(vy_sh, vy_n)[0, 1]) if vy_sh.std() > 1e-6 and vy_n.std() > 1e-6 else None
    vis = lambda a, b: float(np.mean([(r.get(a, 0) >= 0.5 or r.get(b, 0) >= 0.5) for r in rows]))
    # camera shift per frame (background strip) removed from the region flow
    # torso motion RELATIVE to the background beside the person (removes camera shake / phone motion)
    bx, by = np.nan_to_num(g("bg_flow_x")), np.nan_to_num(g("bg_flow_y"))
    bgm = np.hypot(bx, by); bgm_f = bgm[np.isfinite(bgm)]
    small = bgm < 0.1; bx[small] = 0; by[small] = 0      # < 0.1 px = still camera (warp/encoder noise)
    fx, fy = g("torso_flow_x") - bx, g("torso_flow_y") - by
    fm = np.hypot(fx, fy); fm = fm[np.isfinite(fm)]
    res.update({
        "torso_flow_sw_s": round(float(np.mean(fm)) * fps / sw, 4) if len(fm) else None,
        "torso_flow_still_pct": round(100 * float(np.mean(fm < 0.05)), 1) if len(fm) else None,
        "background_motion_px": round(float(np.mean(bgm_f)), 4) if len(bgm_f) else None,   # fixed background ≈ 0
        "shoulder_width_px": round(float(sw), 1),
        "torso_speed_sw_s": round(float(np.mean(v)), 4),
        "torso_range_sw": round(float((np.percentile(my, 95) - np.percentile(my, 5)) / sw), 4),
        "shoulder_roll_std_deg": round(float(np.std(roll)), 3),
        "head_follow_corr": None if hf is None else round(hf, 3),
        "arms_visible_pct": round(100 * vis("l_el_v", "r_el_v"), 1),
        "wrists_visible_pct": round(100 * vis("l_wr_v", "r_wr_v"), 1),
        "camera_shift_px": round(float(np.hypot(rows[-1]["cam_x"], rows[-1]["cam_y"])), 1),
    })
    return res


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--json"); ap.add_argument("--csv")
    ap.add_argument("--max-frames", type=int, default=0)
    a = ap.parse_args()
    rows, fps = measure(a.video, max_frames=a.max_frames)
    res = summarize(rows, fps); res["video"] = os.path.basename(a.video)
    if a.csv and rows:
        keys = sorted({k for r in rows for k in r}, key=lambda k: (k != "frame", k != "t", k))
        with open(a.csv, "w", newline="") as fh:
            wri = csv.DictWriter(fh, fieldnames=keys); wri.writeheader(); wri.writerows(rows)
    if a.json: json.dump(res, open(a.json, "w"), indent=1, ensure_ascii=False)
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
