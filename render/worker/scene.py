#!/usr/bin/env python3
"""Exploratory full-body scene: the presenter photo → a short silent clip of her walking, with Wan2.2-TI2V-5B.

    python3 scene.py /workspace/job        # reads job.json → "scene": {"prompt": ..., "seconds": 5, "seed": 7}

Wan2.2-TI2V-5B (Apache-2.0) is image+text → video at 24 fps, 704×1280 or 1280×704, ~121 frames (5 s). The photo
is the first frame, so a half-body photo must "grow" into a full body as the camera pulls back: identity and body
proportions can drift — this run is a test, not a deliverable. Writes /workspace/out/<job_id>/scene_walk.mp4.
"""
import json, os, subprocess, sys, time

WAN_DIR = os.environ.get("WAN_DIR", "/workspace/axiomai/Wan2.2")
CKPT = os.environ.get("TI2V_CKPT", os.path.join(WAN_DIR, "Wan2.2-TI2V-5B"))
OUT_ROOT = os.environ.get("RENDER_OUT", "/workspace/out")
DEFAULT = ("The same woman from the photo, same face, hair and navy blouse, walks naturally toward the camera "
           "through the bright modern salon. The camera slowly pulls back to show her full body: navy blouse, dark "
           "trousers, flat shoes, arms swinging gently. Calm closed-mouth smile, realistic walking gait, natural "
           "lighting, steady camera.")


def main(job_dir):
    job = json.load(open(os.path.join(job_dir, "job.json"), encoding="utf-8"))
    sc = job.get("scene") or {}
    out = os.path.join(OUT_ROOT, job["job_id"]); os.makedirs(out, exist_ok=True)
    frames = int(round(float(sc.get("seconds", 5)) * 24 / 4)) * 4 + 1          # TI2V wants 4n+1 frames
    dst = os.path.join(out, "scene_walk.mp4"); t0 = time.time()
    cmd = [sys.executable, "generate.py", "--task", "ti2v-5B", "--size", sc.get("size", "704*1280"), "--ckpt_dir", CKPT,
           "--offload_model", "True", "--convert_model_dtype", "--t5_cpu", "--frame_num", str(frames),
           "--image", os.path.join(job_dir, job["image"]), "--prompt", sc.get("prompt", DEFAULT),
           "--base_seed", str(sc.get("seed", 7)), "--save_file", dst]
    subprocess.run(cmd, cwd=WAN_DIR, check=True)
    info = {"scene": "ok", "seconds": round((frames - 1) / 24, 2), "frames": frames, "gen_seconds": round(time.time() - t0)}
    json.dump(info, open(os.path.join(out, "scene.json"), "w"), indent=2); print(json.dumps(info))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/workspace/job")
