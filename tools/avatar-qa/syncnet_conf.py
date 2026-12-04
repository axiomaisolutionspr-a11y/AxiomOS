#!/usr/bin/env python3
"""AxiomAI — SyncNet confidence and AV offset of a talking video, on CPU (QA only, never shipped in the product).

    python3 tools/avatar-qa/syncnet_conf.py video.mp4 [--json out.json]

Uses LatentSync's evaluation code (Apache 2.0, github.com/bytedance/LatentSync, eval/) with the SyncNet weights
(syncnet_v2.model) and the S3FD face detector (sfd_face.pth) published in the ByteDance/LatentSync-1.6 Hugging Face
repo (openrail++). Only these two files are needed (≈145 MB):
    HF_HUB_DISABLE_XET=1 python3 -c "from huggingface_hub import hf_hub_download as d; \
      [d('ByteDance/LatentSync-1.6', f, local_dir='$LATENTSYNC_SRC/checkpoints') for f in ('auxiliary/syncnet_v2.model','auxiliary/sfd_face.pth')]"
LatentSync's util module imports decord/diffusers for training; only `check_model_and_download` is used by the
evaluator, so a tiny stand-in is injected instead (no other code is changed).
Reading: "AV offset" in frames (SyncNet convention, 0 = in sync) and "confidence" (higher = mouth matches the
voice better; real talking videos typically score well above 5; LatentSync's data filter drops clips below 3).
"""
import argparse, json, os, shutil, sys, tempfile, types

SRC = os.environ.get("LATENTSYNC_SRC", "/home/claude/vendor/LatentSync")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("video"); ap.add_argument("--json"); a = ap.parse_args()
    video = os.path.abspath(a.video)
    stub = types.ModuleType("latentsync.utils.util")
    stub.check_model_and_download = lambda p: None
    stub.red_text = lambda s: s
    for name in ("latentsync", "latentsync.utils"):
        sys.modules.setdefault(name, types.ModuleType(name))
    sys.modules["latentsync.utils.util"] = stub
    sys.path.insert(0, SRC); os.chdir(SRC)
    import torch
    from eval.syncnet import SyncNetEval
    from eval.syncnet_detect import SyncNetDetector
    tmp = tempfile.mkdtemp(); det_dir = os.path.join(tmp, "detect")
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    sn = SyncNetEval(device=dev); sn.loadParameters(os.path.join(SRC, "checkpoints/auxiliary/syncnet_v2.model"))
    detector = SyncNetDetector(device=dev, detect_results_dir=det_dir)
    detector(video_path=video, min_track=50)
    crops = sorted(os.listdir(os.path.join(det_dir, "crop"))) if os.path.isdir(os.path.join(det_dir, "crop")) else []
    if not crops:
        r = {"video": os.path.basename(video), "error": "no se detectó cara para SyncNet"}
    else:
        offs, confs = [], []
        for c in crops:
            off, _, conf = sn.evaluate(video_path=os.path.join(det_dir, "crop", c), temp_dir=os.path.join(tmp, "t"))
            offs.append(off); confs.append(conf)
        r = {"video": os.path.basename(video), "syncnet_av_offset_frames": int(round(sum(offs) / len(offs))),
             "syncnet_confidence": round(float(sum(confs) / len(confs)), 3), "tracks": len(crops), "device": dev}
    shutil.rmtree(tmp, ignore_errors=True)
    print(json.dumps(r, ensure_ascii=False))
    if a.json: json.dump(r, open(a.json, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
