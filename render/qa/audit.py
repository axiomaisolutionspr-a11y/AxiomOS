#!/usr/bin/env python3
"""AxiomAI Video Studio — audiovisual audit of a talking-avatar video (CPU only, no GPU needed).

    python3 render/qa/audit.py VIDEO [--audio VOICE.wav] [--out DIR] [--transcript-json words.json]

Writes DIR/report.json, DIR/frames.csv, DIR/av_plot.png and DIR/mouth_strip.mp4 (mouth close-ups).

What it measures, per video frame (MediaPipe Face Landmarker v2 with ARKit-style blendshapes):
  * speech activity: Silero VAD (neural) AND frame RMS in dB — a frame is "silence" only when both agree;
  * mouth: inner-lip gap / mouth width (scale-free), jawOpen, mouthClose, smile, pucker, funnel blendshapes;
  * silence articulation: inside every pause >= MIN_PAUSE, after a release window and before an anticipation
    window (so natural closing and pre-speech opening are allowed), how far the mouth opens and how many
    open/close cycles it makes. Cycles in silence = "talking with no sound";
  * timing: lag between voice energy and mouth opening that maximises their correlation (one frame = 40 ms at 25 fps);
  * nose: frame-to-frame change of nose shape (alar width / nose length) and its correlation with mouth opening;
  * teeth: share of bright, low-saturation pixels inside the inner-lip polygon vs mouth opening (sudden jumps
    while the gap is steady = teeth flicker);
  * blinks per minute, head yaw/pitch/roll motion, smile share, motion jitter (2nd difference of lip gap).
Every flagged interval comes out in report["flags"] with start/end seconds so that segment can be re-rendered.
Thresholds are first guesses calibrated on one video; they are listed in THRESH and in the report.
"""
import argparse, csv, json, os, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.environ.get("FACE_LANDMARKER", os.path.join(HERE, "..", "worker", "face_landmarker.task"))

THRESH = {
    "silence_db": -40.0,          # frame RMS below this counts as quiet
    "min_pause_s": 0.20,          # shorter gaps are part of speech rhythm, not pauses
    "release_s": 0.12,            # after speech the mouth may still be closing
    "anticipation_s": 0.12,       # before speech the mouth may already be opening
    "rest_gap": 0.08,             # lip gap / mouth width above this in a pause = mouth open
    "cycle_amp": 0.05,            # an open/close cycle must move the gap at least this much
    "nose_jump": 0.06,            # nose-shape change per frame left after removing smile/pose (~p99 of landmark noise)
    "teeth_jump": 0.25,           # change in teeth-pixel share per frame with a steady gap
}

# MediaPipe face mesh indices
LIP_IN_TOP, LIP_IN_BOT = 13, 14
MOUTH_L, MOUTH_R = 61, 291
NOSE_TIP, NOSE_BRIDGE, ALAR_L, ALAR_R, SUBNASALE = 1, 168, 98, 327, 2
EYE_L_OUT, EYE_R_OUT = 33, 263
INNER_LIPS = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]


def run(cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def probe_fps(video):
    r = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate,nb_frames",
             "-of", "json", video])
    s = json.loads(r)["streams"][0]
    num, den = s["r_frame_rate"].split("/")
    return float(num) / float(den), int(s.get("nb_frames", 0) or 0)


def load_audio(src, sr=16000):
    tmp = tempfile.mktemp(suffix=".wav")
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", str(sr), tmp])
    import soundfile as sf
    a, _ = sf.read(tmp, dtype="float32"); os.remove(tmp)
    return a, sr


def audio_features(a, sr, fps, n):
    hop = sr / fps
    db = np.full(n, -120.0)
    for i in range(n):
        seg = a[int(i * hop):int((i + 1) * hop)]
        if len(seg): db[i] = 20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-9)
    speech = np.zeros(n, bool)
    try:
        from silero_vad import load_silero_vad, get_speech_timestamps
        import torch
        ts = get_speech_timestamps(torch.from_numpy(a), load_silero_vad(), sampling_rate=sr,
                                   min_silence_duration_ms=120, speech_pad_ms=0)
        for t in ts:
            speech[int(t["start"] / hop):int(np.ceil(t["end"] / hop))] = True
        vad = "silero"
    except Exception as e:  # fall back to energy only
        print("silero VAD unavailable:", e, file=sys.stderr); vad = "energy"
    speech_energy = db > THRESH["silence_db"]
    voiced = speech | speech_energy if vad == "energy" else speech
    # a frame is silent only when the neural VAD says no speech AND energy is low
    silent = (~speech) & (~speech_energy) if vad == "silero" else ~speech_energy
    return db, voiced, silent, vad


def face_track(video, n_hint):
    import cv2, mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    opts = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL),
                                        running_mode=vision.RunningMode.VIDEO, num_faces=1,
                                        output_face_blendshapes=True, output_facial_transformation_matrixes=True)
    det = vision.FaceLandmarker.create_from_options(opts)
    cap = cv2.VideoCapture(video); fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    rows, crops, i = [], [], 0
    while True:
        ok, frame = cap.read()
        if not ok: break
        h, w = frame.shape[:2]
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        res = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(i * 1000 / fps))
        r = {"frame": i, "face": 0}
        if res.face_landmarks:
            L = np.array([[p.x * w, p.y * h] for p in res.face_landmarks[0]])
            bs = {c.category_name: c.score for c in res.face_blendshapes[0]}
            mw = np.linalg.norm(L[MOUTH_L] - L[MOUTH_R]); iod = np.linalg.norm(L[EYE_L_OUT] - L[EYE_R_OUT])
            gap = np.linalg.norm(L[LIP_IN_TOP] - L[LIP_IN_BOT])
            nose_len = np.linalg.norm(L[NOSE_BRIDGE] - L[SUBNASALE]); alar = np.linalg.norm(L[ALAR_L] - L[ALAR_R])
            M = np.array(res.facial_transformation_matrixes[0])
            yaw = np.degrees(np.arctan2(-M[2, 0], np.hypot(M[2, 1], M[2, 2])))
            pitch = np.degrees(np.arctan2(M[2, 1], M[2, 2])); roll = np.degrees(np.arctan2(M[1, 0], M[0, 0]))
            # teeth: bright, low-saturation pixels inside the inner-lip polygon
            poly = L[INNER_LIPS].astype(np.int32)
            mask = np.zeros((h, w), np.uint8); cv2.fillPoly(mask, [poly], 255)
            area = int(mask.sum() / 255)
            teeth = 0.0
            if area > 30:
                hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
                sel = hsv[mask > 0]
                teeth = float(np.mean((sel[:, 2] > 150) & (sel[:, 1] < 70)))
            r.update(face=1, gap=gap / mw, gap_iod=gap / iod, mouth_w=mw / iod, nose_shape=alar / nose_len,
                     nose_len=nose_len / iod, yaw=yaw, pitch=pitch, roll=roll, teeth=teeth, mouth_area=area / iod ** 2,
                     jawOpen=bs.get("jawOpen", 0), mouthClose=bs.get("mouthClose", 0),
                     smile=(bs.get("mouthSmileLeft", 0) + bs.get("mouthSmileRight", 0)) / 2,
                     pucker=bs.get("mouthPucker", 0), funnel=bs.get("mouthFunnel", 0),
                     press=(bs.get("mouthPressLeft", 0) + bs.get("mouthPressRight", 0)) / 2,
                     blink=(bs.get("eyeBlinkLeft", 0) + bs.get("eyeBlinkRight", 0)) / 2,
                     browUp=bs.get("browInnerUp", 0))
            cx, cy = L[[MOUTH_L, MOUTH_R, LIP_IN_TOP, LIP_IN_BOT]].mean(0); s = int(mw * 1.1)
            x0, y0 = max(0, int(cx - s)), max(0, int(cy - s * 0.75))
            crops.append(cv2.resize(frame[y0:y0 + int(s * 1.5), x0:x0 + 2 * s], (320, 240)))
        else:
            crops.append(np.zeros((240, 320, 3), np.uint8))
        rows.append(r); i += 1
    cap.release()
    return rows, crops, fps


def segments(mask):
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None: start = i
        if not v and start is not None: out.append((start, i)); start = None
    return out


def count_cycles(x, amp):
    """open/close cycles: alternating local extrema separated by at least amp"""
    if len(x) < 3: return 0
    ext, direction, last = [x[0]], 0, x[0]
    for v in x[1:]:
        if direction >= 0 and v < ext[-1] - amp: ext.append(v); direction = -1
        elif direction <= 0 and v > ext[-1] + amp: ext.append(v); direction = 1
        elif (direction >= 0 and v > ext[-1]) or (direction < 0 and v < ext[-1]): ext[-1] = v
    return max(0, (len(ext) - 1) // 2)


def best_lag(db, gap, fps, max_lag_s=0.5):
    x = np.diff(np.clip(db, -60, None)); y = np.diff(gap)
    x = (x - x.mean()) / (x.std() + 1e-9); y = (y - y.mean()) / (y.std() + 1e-9)
    lags = range(-int(max_lag_s * fps), int(max_lag_s * fps) + 1); best = (0, -1, 0)
    c0 = 0.0
    for k in lags:  # k > 0: mouth moves k frames AFTER the sound
        a, b = (x[:len(x) - k], y[k:]) if k >= 0 else (x[-k:], y[:len(y) + k])
        c = float(np.mean(a * b)) if len(a) > 10 else -1
        if k == 0: c0 = c
        if c > best[1]: best = (k, c, 0)
    return {"lag_frames": best[0], "lag_ms": round(best[0] * 1000 / fps), "corr": round(best[1], 3),
            "corr_at_zero": round(c0, 3)}


def audit(video, audio=None, out="qa_out"):
    os.makedirs(out, exist_ok=True)
    fps, _ = probe_fps(video)
    rows, crops, _ = face_track(video, 0)
    n = len(rows)
    a, sr = load_audio(audio or video)
    db, voiced, silent, vad = audio_features(a, sr, fps, n)
    face = np.array([r["face"] for r in rows], bool)
    col = lambda k: np.array([r.get(k, np.nan) for r in rows], float)
    gap, jaw, smile, blink, nose, teeth = col("gap"), col("jawOpen"), col("smile"), col("blink"), col("nose_shape"), col("teeth")
    yaw, pitch, roll = col("yaw"), col("pitch"), col("roll")
    flags, pauses = [], []

    rel, ant, minp = (int(round(THRESH[k] * fps)) for k in ("release_s", "anticipation_s", "min_pause_s"))
    for s, e in segments(silent):
        if e - s < minp: continue
        core = slice(s + (rel if s > 0 else 0), e - (ant if e < n else 0))
        g = gap[core]
        if len(g) < 2: continue
        cyc = count_cycles(g, THRESH["cycle_amp"]); open_share = float(np.mean(g > THRESH["rest_gap"]))
        p = {"start_s": round(s / fps, 2), "end_s": round(e / fps, 2), "core_frames": len(g),
             "mean_gap": round(float(np.nanmean(g)), 3), "max_gap": round(float(np.nanmax(g)), 3),
             "gap_range": round(float(np.nanmax(g) - np.nanmin(g)), 3), "cycles": cyc,
             "open_share": round(open_share, 2), "mean_jawOpen": round(float(np.nanmean(jaw[core])), 3),
             "mean_smile": round(float(np.nanmean(smile[core])), 3)}
        p["verdict"] = ("talking_in_silence" if cyc >= 1 else
                        "mouth_left_open" if open_share > 0.5 else "ok")
        pauses.append(p)
        if p["verdict"] != "ok":
            flags.append({"type": p["verdict"], "start_s": p["start_s"], "end_s": p["end_s"],
                          "detail": f"{cyc} cycles, open {open_share:.0%} of pause"})

    # Nose: smiling and head turns change the measured nose shape for real (levator labii / zygomaticus widen
    # the alae; yaw foreshortens it). Remove those first; what is left and follows the lip gap is deformation.
    ok = ~np.isnan(nose) & ~np.isnan(smile) & ~np.isnan(yaw) & ~np.isnan(gap)
    X = np.c_[np.ones(ok.sum()), smile[ok], yaw[ok], pitch[ok]]
    resid = np.full(n, np.nan); resid[ok] = nose[ok] - X @ np.linalg.lstsq(X, nose[ok], rcond=None)[0]
    nose_resid_cv = float(np.nanstd(resid) / np.nanmean(nose))
    nose_resid_corr_gap = float(np.corrcoef(resid[ok], gap[ok])[0, 1])
    d_nose = np.abs(np.diff(resid) / np.nanmean(nose))
    if nose_resid_corr_gap > 0.3:
        flags.append({"type": "nose_follows_lips", "start_s": 0.0, "end_s": round(n / fps, 2),
                      "detail": f"nose shape (smile/pose removed) correlates {nose_resid_corr_gap:.2f} with lip gap"})
    for s, e in segments(np.r_[d_nose > THRESH["nose_jump"], False]):
        flags.append({"type": "nose_jump", "start_s": round(s / fps, 2), "end_s": round((e + 1) / fps, 2),
                      "detail": f"max {np.nanmax(d_nose[s:e]):.3f}/frame after removing smile/pose"})
    d_teeth = np.abs(np.diff(teeth)); d_gap = np.abs(np.diff(gap))
    teeth_flicker = (d_teeth > THRESH["teeth_jump"]) & (d_gap < 0.03)
    for s, e in segments(np.r_[teeth_flicker, False]):
        flags.append({"type": "mouth_jump", "start_s": round(s / fps, 2), "end_s": round((e + 1) / fps, 2),
                      "detail": f"visible-teeth share jumps {np.nanmax(d_teeth[s:e]):.2f} in one frame (sudden expression change)"})

    blinks = segments(blink > 0.5)
    speech_gap = gap[voiced & face]; sil_gap = gap[silent & face]
    jitter = np.abs(np.diff(gap, 2))
    report = {
        "video": os.path.abspath(video), "audio": os.path.abspath(audio) if audio else "from video",
        "fps": fps, "frames": n, "face_found_share": round(float(face.mean()), 3), "vad": vad,
        "speech_share": round(float(voiced.mean()), 3), "silence_share": round(float(silent.mean()), 3),
        "sync": best_lag(db, np.nan_to_num(gap, nan=np.nanmean(gap)), fps),
        "mouth": {"gap_speech_mean": round(float(np.nanmean(speech_gap)), 3),
                  "gap_silence_mean": round(float(np.nanmean(sil_gap)), 3),
                  "speech_to_silence_ratio": round(float(np.nanmean(speech_gap) / (np.nanmean(sil_gap) + 1e-6)), 2),
                  "jitter_p95": round(float(np.nanpercentile(jitter, 95)), 4),
                  "max_open_close_speed_per_s": round(float(np.nanmax(np.abs(np.diff(gap))) * fps), 2)},
        "pauses": pauses,
        "nose": {"shape_cv": round(float(np.nanstd(nose) / np.nanmean(nose)), 4),
                 "corr_with_smile": round(float(np.corrcoef(nose[ok], smile[ok])[0, 1]), 3),
                 "resid_cv": round(nose_resid_cv, 4), "resid_corr_with_gap": round(nose_resid_corr_gap, 3),
                 "max_resid_jump_per_frame": round(float(np.nanmax(d_nose)), 4)},
        "teeth": {"flicker_frames": int(teeth_flicker.sum())},
        "blinks": {"count": len(blinks), "per_minute": round(len(blinks) / (n / fps) * 60, 1)},
        "head": {"yaw_range": round(float(np.nanmax(yaw) - np.nanmin(yaw)), 1),
                 "pitch_range": round(float(np.nanmax(pitch) - np.nanmin(pitch)), 1),
                 "roll_range": round(float(np.nanmax(roll) - np.nanmin(roll)), 1),
                 "speed_p95_deg_s": round(float(np.nanpercentile(np.abs(np.diff(yaw)) * fps, 95)), 1)},
        "smile": {"mean": round(float(np.nanmean(smile)), 3), "share_above_0_5": round(float(np.nanmean(smile > 0.5)), 3)},
        "flags": flags, "thresholds": THRESH,
    }
    with open(os.path.join(out, "report.json"), "w") as f: json.dump(report, f, indent=2, ensure_ascii=False)
    keys = ["frame", "face", "gap", "jawOpen", "mouthClose", "smile", "pucker", "funnel", "press", "blink", "browUp",
            "nose_shape", "teeth", "yaw", "pitch", "roll"]
    with open(os.path.join(out, "frames.csv"), "w", newline="") as f:
        w = csv.writer(f); w.writerow(keys + ["t", "db", "speech", "silent"])
        for i, r in enumerate(rows):
            w.writerow([r.get(k, "") for k in keys] + [round(i / fps, 3), round(db[i], 1), int(voiced[i]), int(silent[i])])
    plot(out, fps, db, voiced, silent, gap, jaw, smile, nose, teeth, blink, flags)
    write_strip(out, crops, fps, audio or video, gap, silent)
    return report


def plot(out, fps, db, voiced, silent, gap, jaw, smile, nose, teeth, blink, flags):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    t = np.arange(len(db)) / fps
    fig, ax = plt.subplots(4, 1, figsize=(14, 9), sharex=True, gridspec_kw={"height_ratios": [1.2, 1.4, 1, 1]})
    for a_ in ax:
        for s, e in segments(silent): a_.axvspan(s / fps, e / fps, color="#d9d9d9", lw=0)
        for fl in flags:
            if fl["type"] in ("talking_in_silence", "mouth_left_open"): a_.axvspan(fl["start_s"], fl["end_s"], color="#f4a6a6", lw=0, alpha=.6)
    ax[0].plot(t, db, color="#1f4e79", lw=1); ax[0].axhline(THRESH["silence_db"], color="#888", ls="--", lw=.8)
    ax[0].set_ylabel("voz (dB)"); ax[0].set_ylim(-90, 0)
    ax[1].plot(t, gap, color="#c0392b", lw=1.3, label="apertura labios (gap/ancho)")
    ax[1].plot(t, jaw, color="#2e86c1", lw=1, label="jawOpen")
    ax[1].axhline(THRESH["rest_gap"], color="#888", ls="--", lw=.8); ax[1].legend(loc="upper right", fontsize=8)
    ax[1].set_ylabel("boca")
    ax[2].plot(t, smile, color="#7d3c98", lw=1, label="sonrisa"); ax[2].plot(t, blink, color="#117a65", lw=1, label="parpadeo")
    ax[2].legend(loc="upper right", fontsize=8); ax[2].set_ylabel("expresión")
    ax[3].plot(t, nose / np.nanmean(nose), color="#a04000", lw=1, label="forma nariz (rel.)")
    ax[3].plot(t, 1 + teeth, color="#5d6d7e", lw=1, label="1 + dientes visibles")
    ax[3].legend(loc="upper right", fontsize=8); ax[3].set_xlabel("segundos")
    ax[0].set_title("Gris = silencio (VAD + < -40 dB).  Rojo = boca articulando o abierta durante una pausa.", fontsize=10)
    fig.tight_layout(); fig.savefig(os.path.join(out, "av_plot.png"), dpi=110); plt.close(fig)


def write_strip(out, crops, fps, audio_src, gap, silent):
    import cv2
    tmp = os.path.join(out, "_strip.mp4"); h, w = crops[0].shape[:2]
    vw = cv2.VideoWriter(tmp, cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    for i, c in enumerate(crops):
        c = c.copy()
        if silent[i]: cv2.rectangle(c, (0, 0), (w - 1, h - 1), (60, 60, 230), 4)
        cv2.putText(c, f"{i / fps:5.2f}s", (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        vw.write(c)
    vw.release()
    run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-i", audio_src, "-map", "0:v", "-map", "1:a", "-c:v", "libx264",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", os.path.join(out, "mouth_strip.mp4")])
    os.remove(tmp)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--audio"); ap.add_argument("--out", default="qa_out")
    a = ap.parse_args()
    r = audit(a.video, a.audio, a.out)
    print(json.dumps({k: r[k] for k in ("frames", "vad", "sync", "mouth", "nose", "teeth", "blinks", "head", "smile")}, indent=1))
    print(f"{len(r['flags'])} flags:"); [print(" ", f) for f in r["flags"]]
