#!/usr/bin/env python3
"""AxiomAI — naturalness audit of a talking-avatar video, grounded in published findings (CPU, QA only).

    python3 tools/avatar-qa/naturalness.py VIDEO --frames frames.csv --phones phones.json [--json out.json]

Inputs: frames.csv from render/qa/audit.py (per-frame jawOpen, smile, head pose, voice dB) and phones.json from
render/qa/phonemes.py (forced alignment of the known script). One extra MediaPipe pass reads cheekSquint (FACS AU6).

Checks and where they come from:
  1. Jaw by vowel (JALI, Edwards et al. SIGGRAPH 2016: visual speech = separate jaw and lip actions). Natural speech
     opens the jaw most on /a/, less on /e o/, least on /i u/. A flat profile reads as "mouth opens the same on every
     syllable" (exaggerated or mechanical). Reported: mean jawOpen per vowel group and the /a/ ÷ /i u/ ratio.
  2. Smile while speaking (FACS: AU12 lip-corner pull; AU6 cheek raise is the Duchenne marker; posed smiles have
     faster onsets/offsets — Frank & Ekman 1993, Schmidt et al.). Reported: share of speech frames with smile > 0.5,
     AU6/AU12 ratio during those frames, and the speed of smile onsets.
  3. Visual prosody (Munhall et al. 2004; Yehia et al. 2002: head motion follows voice F0 and loudness). Reported: head
     speed range and its best correlation with the voice energy envelope within ±0.5 s.
  4. Lip transitions: p95 of the 2nd and 3rd frame differences of jawOpen (abrupt jumps = mechanical transitions).
No real recording of this speaker exists, so 1, 3 and 4 compare versions with each other, not with a human reference.
"""
import argparse, csv, json, os, subprocess, sys, tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.environ.get("FACE_LANDMARKER", os.path.join(HERE, "..", "..", "render", "worker", "face_landmarker.task"))
GROUPS = {"a": ("a",), "e_o": ("e", "o"), "i_u": ("i", "u", "j", "w")}


def read_frames(path):
    rows = list(csv.DictReader(open(path)))
    f = lambda k: np.array([float(r[k]) if r[k] not in ("", "nan") else np.nan for r in rows])
    return {k: f(k) for k in ("t", "jawOpen", "smile", "yaw", "pitch", "roll", "db", "speech")}


def au6_track(video, n):
    import cv2, mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=MODEL), output_face_blendshapes=True, running_mode=vision.RunningMode.VIDEO))
    cap = cv2.VideoCapture(video); fps = cap.get(cv2.CAP_PROP_FPS) or 25; out = []; i = 0
    while True:
        ok, fr = cap.read()
        if not ok: break
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
        res = det.detect_for_video(img, int(i * 1000 / fps)); i += 1
        if res.face_blendshapes:
            bs = {c.category_name: c.score for c in res.face_blendshapes[0]}
            out.append((bs.get("cheekSquintLeft", 0) + bs.get("cheekSquintRight", 0)) / 2)
        else:
            out.append(np.nan)
    a = np.array(out[:n] + [np.nan] * max(0, n - len(out)))
    return a


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--frames", required=True)
    ap.add_argument("--phones", required=True); ap.add_argument("--json"); a = ap.parse_args()
    F = read_frames(a.frames); n = len(F["t"]); fps = 25.0
    phones = json.load(open(a.phones))
    # 1. jaw by vowel group (value at the phone's centre frame)
    jaw = {}
    for g, ps in GROUPS.items():
        v = [F["jawOpen"][min(n - 1, int(round((p["start"] + p["end"]) / 2 * fps)))] for p in phones if p["phone"] in ps]
        jaw[g] = {"n": len(v), "mean": round(float(np.nanmean(v)), 3) if v else None}
    ratio = round(jaw["a"]["mean"] / max(1e-3, jaw["i_u"]["mean"]), 2) if jaw["a"]["mean"] and jaw["i_u"]["mean"] else None
    # 2. smile while speaking + AU6
    speech = F["speech"] > 0.5; smile = F["smile"]; au6 = au6_track(a.video, n)
    sm = speech & (smile > 0.5)
    ds = np.diff(smile) * fps
    onsets = [ds[i] for i in range(1, len(ds)) if smile[i] < 0.5 <= smile[i + 1]]
    smile_r = {"share_of_speech_with_smile": round(float(np.nanmean(smile[speech] > 0.5)), 3),
               "au6_over_au12_when_smiling": round(float(np.nanmean(au6[sm]) / max(1e-3, np.nanmean(smile[sm]))), 3) if sm.any() else None,
               "onset_speed_per_s_median": round(float(np.median(onsets)), 2) if onsets else None, "onsets": len(onsets)}
    # 3. visual prosody: head speed vs voice energy
    pose = np.c_[F["yaw"], F["pitch"], F["roll"]]
    hs = np.linalg.norm(np.diff(pose, axis=0), axis=1) * fps; hs = np.r_[hs[0], hs]
    k = np.ones(5) / 5; hs_s = np.convolve(np.nan_to_num(hs), k, "same")
    env = np.convolve(np.clip(np.nan_to_num(F["db"], nan=-80) + 60, 0, None), k, "same")
    best = (0.0, 0)
    for lag in range(-12, 13):
        x, y = (hs_s[lag:], env[:n - lag]) if lag >= 0 else (hs_s[:n + lag], env[-lag:])
        c = float(np.corrcoef(x, y)[0, 1])
        if abs(c) > abs(best[0]): best = (c, lag)
    head = {"speed_p50_deg_s": round(float(np.nanpercentile(hs, 50)), 2), "speed_p95_deg_s": round(float(np.nanpercentile(hs, 95)), 2),
            "yaw_sd": round(float(np.nanstd(F["yaw"])), 2), "pitch_sd": round(float(np.nanstd(F["pitch"])), 2),
            "corr_with_voice_energy": round(best[0], 3), "lag_ms": int(best[1] * 40)}
    # 4. transitions
    j = np.nan_to_num(F["jawOpen"])
    trans = {"jaw_accel_p95": round(float(np.percentile(np.abs(np.diff(j, 2)), 95)), 4),
             "jaw_jerk_p95": round(float(np.percentile(np.abs(np.diff(j, 3)), 95)), 4)}
    r = {"video": os.path.basename(a.video), "jaw_by_vowel": jaw, "jaw_a_over_iu": ratio, "smile": smile_r, "head": head,
         "transitions": trans}
    print(json.dumps(r, ensure_ascii=False))
    if a.json: json.dump(r, open(a.json, "w"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
