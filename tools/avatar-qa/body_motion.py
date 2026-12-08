#!/usr/bin/env python3
"""Measure head vs shoulder/torso motion in a talking-avatar clip (optical flow, CPU).

usage: body_motion.py VIDEO [--until SECONDS]
Reports, for a head box and a shoulder band, the range (px, at 1080 wide) of the accumulated mean
displacement and the mean speed, plus how much the shoulder motion follows voice energy.
"""
import argparse, json, subprocess
import cv2, numpy as np

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--until", type=float, default=99)
    a = ap.parse_args()
    cap = cv2.VideoCapture(a.video); fps = cap.get(5); prev = None; S = []; Hd = []
    while True:
        ok, f = cap.read()
        if not ok or len(S) / fps > a.until: break
        g = cv2.cvtColor(cv2.resize(f, (540, 960)), cv2.COLOR_BGR2GRAY)
        if prev is not None:
            fl = cv2.calcOpticalFlowFarneback(prev, g, None, 0.5, 3, 21, 3, 5, 1.1, 0)
            S.append(fl[600:700, 60:480].reshape(-1, 2).mean(0) * 2)   # shoulder band
            Hd.append(fl[180:420, 170:370].reshape(-1, 2).mean(0) * 2)  # head box
        prev = g
    S, Hd = np.array(S), np.array(Hd)
    def stats(m):
        p = np.cumsum(m, 0); sp = np.linalg.norm(m, axis=1) * fps
        return {"range_x_px": round(float(np.ptp(p[:, 0])), 1), "range_y_px": round(float(np.ptp(p[:, 1])), 1),
                "mean_speed_px_s": round(float(sp.mean()), 1)}
    print(json.dumps({"video": a.video, "seconds": round(len(S) / fps, 2), "shoulders": stats(S), "head": stats(Hd)}))

if __name__ == "__main__":
    main()
