#!/usr/bin/env python3
"""Measure the audio↔lips offset of a talking-head clip, without SyncNet (CPU, ~1 s per 10 s of video).

    python3 av_offset.py video.mp4 voice.wav [--model face_landmarker.task]

Method: per video frame, mouth opening = inner-lip gap / face height (MediaPipe Face Landmarker);
per frame, voice energy envelope (RMS in dB) of the ORIGINAL voice. Both are z-scored and band-passed
(remove slow drift), then cross-correlated over lags −0.5…+0.15 s (Wan2.2's known range). The lag with the highest correlation is the
offset to apply to the voice in post.py (negative = voice must start earlier, which is Wan2.2's usual case).

Returns JSON {"offset_s", "corr", "corr_at_zero", "frames", "fps"}. If confidence is low (corr < 0.15)
the caller should keep its default offset. Short clips (<8 s) are unreliable: post.py skips them.
"""
import argparse, json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_MODEL = os.environ.get("FACE_LANDMARKER", os.path.join(HERE, "face_landmarker.task"))
UPPER, LOWER, TOP, CHIN = 13, 14, 10, 152  # MediaPipe face-mesh indices


def mouth_series(video, model):
    import cv2, mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    opts = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model),
                                        running_mode=vision.RunningMode.VIDEO, num_faces=1)
    cap = cv2.VideoCapture(video); fps = cap.get(cv2.CAP_PROP_FPS) or 16.0
    vals, i = [], 0
    with vision.FaceLandmarker.create_from_options(opts) as lm:
        while True:
            ok, fr = cap.read()
            if not ok: break
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
            r = lm.detect_for_video(img, int(i * 1000 / fps)); i += 1
            if not r.face_landmarks: vals.append(np.nan); continue
            p = r.face_landmarks[0]
            face = abs(p[CHIN].y - p[TOP].y) or 1e-6
            vals.append(abs(p[LOWER].y - p[UPPER].y) / face)
    v = np.array(vals, float)
    if np.isnan(v).all(): raise RuntimeError("no face found")
    v[np.isnan(v)] = np.nanmedian(v)
    return v, fps


def audio_series(voice, fps, n):
    sr = 16000
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", voice, "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32)
    hop = sr / fps; out = []
    for k in range(n):
        s = a[int(k * hop):int((k + 1) * hop)]
        out.append(20 * np.log10(np.sqrt(np.mean(s ** 2)) + 1e-4) if len(s) else -80.0)
    return np.array(out, float)


def _prep(x):
    # frame-to-frame CHANGE (mouth opening/closing vs. energy onsets), minus ~1 s drift.
    # Chosen by sweep on 5 clips with known offsets (4-dic-2026): best total error 0.20 s.
    x = np.r_[0.0, np.diff(x)]
    x = x - np.convolve(x, np.ones(17) / 17, mode="same")
    return (x - x.mean()) / (x.std() + 1e-9)


def measure(video, voice, model=DEFAULT_MODEL, lo_s=-0.5, hi_s=0.15):
    m, fps = mouth_series(video, model)
    a = audio_series(voice, fps, len(m))
    m, a = _prep(m), _prep(a)
    best = (-9, 0); c0 = None
    for lag in range(int(round(lo_s * fps)), int(round(hi_s * fps)) + 1):
        # lag > 0: the mouth moves `lag` frames AFTER the voice → voice must be delayed by lag (offset +)
        if lag >= 0: x, y = m[lag:], a[:len(a) - lag]
        else: x, y = m[:lag], a[-lag:]
        c = float(np.corrcoef(x, y)[0, 1])
        if lag == 0: c0 = c
        if c > best[0]: best = (c, lag)
    return {"offset_s": round(best[1] / fps, 3), "corr": round(best[0], 3), "corr_at_zero": round(c0, 3),
            "frames": len(m), "fps": fps}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("voice")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    a = ap.parse_args(); print(json.dumps(measure(a.video, a.voice, a.model)))
