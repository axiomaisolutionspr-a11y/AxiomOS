#!/usr/bin/env python3
"""AxiomAI — SyncNet offset and confidence per time window (CPU, QA only, never shipped in the product).

    python3 tools/avatar-qa/syncnet_windows.py video.mp4 [--win 2.0] [--step 1.0] [--json out.json]

Same models and LatentSync evaluation code as syncnet_conf.py (Apache-2.0 code, openrail++ weights), but instead of
one global number it reports, for every window, the audio/video offset in frames (25 fps; positive = video lags the
voice, SyncNet convention: 0 = in sync) and the confidence. A global offset of 0 can hide a drift or one bad stretch;
this shows where. It also gives the best global offset at 10 ms resolution by interpolating the distance curve.
"""
import argparse, glob, json, math, os, shutil, subprocess, sys, tempfile, types

import numpy as np

SRC = os.environ.get("LATENTSYNC_SRC", "/home/claude/vendor/LatentSync")


def feats(sn, crop_video, tmp):
    import cv2, torch, python_speech_features
    from scipy.io import wavfile
    d = os.path.join(tmp, "f"); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    subprocess.call(f"ffmpeg -loglevel error -nostdin -y -i {crop_video} -f image2 {d}/%06d.jpg", shell=True)
    subprocess.call(f"ffmpeg -loglevel error -nostdin -y -i {crop_video} -ac 1 -vn -acodec pcm_s16le -ar 16000 {d}/a.wav",
                    shell=True)
    imgs = [cv2.resize(cv2.imread(f), (224, 224)) for f in sorted(glob.glob(f"{d}/*.jpg"))]
    im = np.transpose(np.expand_dims(np.stack(imgs, 3), 0), (0, 3, 4, 1, 2))
    imtv = torch.from_numpy(im.astype(float)).float()
    sr, audio = wavfile.read(f"{d}/a.wav")
    mfcc = np.stack([np.array(i) for i in zip(*python_speech_features.mfcc(audio, sr))])
    cct = torch.from_numpy(np.expand_dims(np.expand_dims(mfcc, 0), 0).astype(float)).float()
    n = min(len(imgs), math.floor(len(audio) / 640)) - 5
    vf, af = [], []
    with torch.no_grad():
        for i in range(0, n, 20):
            r = range(i, min(n, i + 20))
            vf.append(sn.__S__.forward_lip(torch.cat([imtv[:, :, k:k + 5] for k in r], 0)))
            af.append(sn.__S__.forward_aud(torch.cat([cct[:, :, :, k * 4:k * 4 + 20] for k in r], 0)))
    return torch.cat(vf).numpy(), torch.cat(af).numpy()


def dist_curve(v, a, lo, hi, vshift):
    """Mean distance between video frames [lo,hi) and audio shifted by -vshift..+vshift."""
    out = []
    for s in range(-vshift, vshift + 1):
        idx = np.arange(lo, hi); j = idx + s; ok = (j >= 0) & (j < len(a))
        out.append(float(np.linalg.norm(v[idx[ok]] - a[j[ok]], axis=1).mean()) if ok.any() else np.nan)
    return np.array(out)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--win", type=float, default=2.0)
    ap.add_argument("--step", type=float, default=1.0); ap.add_argument("--json"); a = ap.parse_args()
    video = os.path.abspath(a.video)
    stub = types.ModuleType("latentsync.utils.util"); stub.check_model_and_download = lambda p: None
    stub.red_text = lambda s: s
    for name in ("latentsync", "latentsync.utils"):
        sys.modules.setdefault(name, types.ModuleType(name))
    sys.modules["latentsync.utils.util"] = stub
    sys.path.insert(0, SRC); os.chdir(SRC)
    from eval.syncnet import SyncNetEval
    from eval.syncnet_detect import SyncNetDetector
    tmp = tempfile.mkdtemp(); det = os.path.join(tmp, "detect")
    sn = SyncNetEval(device="cpu"); sn.loadParameters(os.path.join(SRC, "checkpoints/auxiliary/syncnet_v2.model"))
    SyncNetDetector(device="cpu", detect_results_dir=det)(video_path=video, min_track=50)
    crops = sorted(os.listdir(os.path.join(det, "crop")))
    v, au = feats(sn, os.path.join(det, "crop", crops[0]), tmp)
    V = 15
    g = dist_curve(v, au, 0, len(v), V)
    k = int(np.nanargmin(g)); sub = 0.0
    if 0 < k < len(g) - 1:  # parabolic refinement → sub-frame offset
        d = g[k - 1] - 2 * g[k] + g[k + 1]
        sub = 0.5 * (g[k - 1] - g[k + 1]) / d if d else 0.0
    shifts = np.arange(-V, V + 1)
    glob_off = -(shifts[k] + sub)  # SyncNet sign: positive = video lags audio
    res = {"video": os.path.basename(video), "frames": int(len(v)),
           "global_offset_frames": round(float(glob_off), 2), "global_offset_ms": round(float(glob_off) * 40, 1),
           "global_conf": round(float(np.nanmedian(g) - g[k]), 3), "windows": []}
    W, S = int(a.win * 25), int(a.step * 25)
    for lo in range(0, max(1, len(v) - W + 1), S):
        c = dist_curve(v, au, lo, lo + W, V); kk = int(np.nanargmin(c))
        res["windows"].append({"t0": round(lo / 25, 2), "t1": round((lo + W) / 25, 2),
                               "offset_frames": int(-shifts[kk]), "conf": round(float(np.nanmedian(c) - c[kk]), 2),
                               "conf_at_0": round(float(np.nanmedian(c) - c[V]), 2)})
    shutil.rmtree(tmp, ignore_errors=True)
    print(json.dumps({k2: v2 for k2, v2 in res.items() if k2 != "windows"}, ensure_ascii=False))
    for w in res["windows"]:
        print(f"  {w['t0']:5.1f}-{w['t1']:5.1f}s  offset {w['offset_frames']:+d}  conf {w['conf']:.2f}  (en 0: {w['conf_at_0']:.2f})")
    if a.json: json.dump(res, open(a.json, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
