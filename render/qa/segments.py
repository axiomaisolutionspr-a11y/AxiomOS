#!/usr/bin/env python3
"""Turn audit flags into re-render windows, and splice a re-rendered window back into the full video.

    python3 render/qa/segments.py plan  qa_out/report.json [--pad 0.4] [--min 1.0]       → prints windows JSON
    python3 render/qa/segments.py splice BASE.mp4 PATCH.mp4 --start 6.0 [--fade 3] --out OUT.mp4

plan: merges flagged intervals that are closer than 2×pad, pads them, and keeps each window at least --min seconds
      (lip-sync models need context on both sides). Only re-render what the audit flagged.
splice: PATCH must be the re-rendered piece of BASE starting at --start (same size and fps — e.g. LatentSync run
      on BASE cut to the window). Its frames replace BASE frame-for-frame with a short linear cross-fade at both
      edges; BASE's audio is kept untouched, so timing cannot drift.
"""
import argparse, json, subprocess, sys
import numpy as np

REGEN_TYPES = {"talking_in_silence", "mouth_left_open", "mouth_jump", "nose_jump"}


def plan(report, pad=0.4, min_len=1.0):
    dur = report["frames"] / report["fps"]
    iv = sorted((f["start_s"], f["end_s"]) for f in report["flags"] if f["type"] in REGEN_TYPES)
    merged = []
    for s, e in iv:
        s, e = max(0.0, s - pad), min(dur, e + pad)
        if merged and s <= merged[-1][1]: merged[-1][1] = max(merged[-1][1], e)
        else: merged.append([s, e])
    out = []
    for s, e in merged:
        if e - s < min_len:
            c = (s + e) / 2; s, e = max(0.0, c - min_len / 2), min(dur, c + min_len / 2)
        out.append({"start_s": round(s, 2), "end_s": round(e, 2),
                    "reasons": sorted({f["type"] for f in report["flags"] if f["type"] in REGEN_TYPES
                                       and f["end_s"] > s and f["start_s"] < e})})
    return {"duration_s": round(dur, 2), "windows": out, "share_to_rerender": round(sum(w["end_s"] - w["start_s"] for w in out) / dur, 3)}


def read_frames(path):
    import cv2
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS); fr = []
    while True:
        ok, f = cap.read()
        if not ok: break
        fr.append(f)
    return fr, fps


def splice(base, patch, start, out, fade=3):
    import cv2, tempfile, os
    B, fps = read_frames(base); P, fps_p = read_frames(patch)
    if abs(fps - fps_p) > 0.01 or B[0].shape != P[0].shape:
        raise ValueError(f"patch must match base: fps {fps} vs {fps_p}, size {B[0].shape} vs {P[0].shape}")
    i0 = int(round(start * fps)); n = min(len(P), len(B) - i0)
    for k in range(n):
        w = 1.0
        if k < fade: w = (k + 1) / (fade + 1)
        elif k >= n - fade: w = (n - k) / (fade + 1)
        B[i0 + k] = cv2.addWeighted(P[k], w, B[i0 + k], 1 - w, 0) if w < 1 else P[k]
    tmp = tempfile.mktemp(suffix=".mp4"); h, wd = B[0].shape[:2]
    vw = cv2.VideoWriter(tmp, cv2.VideoWriter_fourcc(*"mp4v"), fps, (wd, h))
    for f in B: vw.write(f)
    vw.release()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-i", base, "-map", "0:v", "-map", "1:a?", "-c:v", "libx264",
                    "-crf", "16", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "copy", out], check=True)
    os.remove(tmp)
    return {"frames_replaced": n, "start_frame": i0, "fade_frames": fade}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan"); p.add_argument("report"); p.add_argument("--pad", type=float, default=0.4); p.add_argument("--min", type=float, default=1.0)
    s = sub.add_parser("splice"); s.add_argument("base"); s.add_argument("patch"); s.add_argument("--start", type=float, required=True)
    s.add_argument("--fade", type=int, default=3); s.add_argument("--out", required=True)
    a = ap.parse_args()
    if a.cmd == "plan": print(json.dumps(plan(json.load(open(a.report)), a.pad, a.min), indent=1))
    else: print(json.dumps(splice(a.base, a.patch, a.start, a.out, a.fade)))
