#!/usr/bin/env python3
"""AxiomAI Video Studio — render ONE job on a GPU box that already has Wan2.2-S2V installed (see bootstrap.sh).

    python3 run_job.py /workspace/job        # reads job.json there, writes /workspace/out/<job_id>/

job.json
  {
    "job_id": "axira-demo-001",                  # letters, digits, - and _
    "image": "presentador.jpg",                  # front photo of the presenter (relative to the job folder)
    "audio": "voz.wav",                          # finished voice track (TTS or recorded), ≤ max_seconds
    "prompt": "A friendly ... steady camera.",   # what the presenter looks like / where / how they move
    "quality": "premium",                        # premium = 720p 20 steps (sync ≈ 8.4) | economico = 480p 20 steps (sync ≈ 7.1)
    "size": "1080x1920",                         # delivery size (vertical default; 1920x1080 for horizontal)
    "brand": true,                               # "Powered by AxiomAI" badge
    "lipsync": false,                            # true = extra mouth re-sync pass with LatentSync 1.6 (~+15-25 min)
    "seed": 1247
  }

Output folder: final.mp4 (delivered video), raw.mp4 (straight from Wan), result.json (timings, cost estimate,
settings), run.log. Exit code 0 only if final.mp4 exists. Measured speeds on an A100 80GB PCIe (4-dic-2026):
480p ≈ 117 s of GPU per second of video, 720p ≈ 340 s (20 steps, offload, SDPA attention).
"""
import json, os, re, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
WAN_DIR = os.environ.get("WAN_DIR", "/workspace/axiomai/Wan2.2")
CKPT = os.environ.get("WAN_CKPT", os.path.join(WAN_DIR, "Wan2.2-S2V-14B"))
OUT_ROOT = os.environ.get("RENDER_OUT", "/workspace/out")
PRICE_PER_HOUR = float(os.environ.get("GPU_PRICE_PER_HOUR", "1.10"))
QUALITY = {"premium": {"size": "720*1280", "steps": 20, "sec_per_sec": 340},
           "economico": {"size": "480*832", "steps": 20, "sec_per_sec": 117}}
DEFAULT_PROMPT = ("A friendly presenter talks to the camera in a bright modern office, natural head motion, "
                  "relaxed shoulders, small open-hand gestures, steady camera.")


def load_job(job_dir):
    with open(os.path.join(job_dir, "job.json"), encoding="utf-8") as f: job = json.load(f)
    errors = []
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", str(job.get("job_id", ""))): errors.append("job_id: letters, digits, - _ only")
    for k in ("image", "audio"):
        p = os.path.join(job_dir, str(job.get(k, "")))
        if not job.get(k) or not os.path.isfile(p): errors.append(f"{k}: file not found in job folder")
    q = job.setdefault("quality", "premium")
    if q not in QUALITY: errors.append(f"quality must be one of {sorted(QUALITY)}")
    if not re.fullmatch(r"\d{3,4}x\d{3,4}", job.setdefault("size", "1080x1920")): errors.append("size like 1080x1920")
    job.setdefault("brand", True); job.setdefault("seed", 1247); job.setdefault("prompt", DEFAULT_PROMPT)
    job.setdefault("max_seconds", 90); job.setdefault("lipsync", False)
    if errors: raise ValueError("; ".join(errors))
    return job


def audio_seconds(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def estimate(job, seconds):
    q = QUALITY[job["quality"]]; gpu_s = seconds * q["sec_per_sec"] + 90  # +model load
    return {"gpu_minutes": round(gpu_s / 60, 1), "usd": round(gpu_s / 3600 * PRICE_PER_HOUR, 2)}


def run(job_dir, log=print):
    job = load_job(job_dir)
    out = os.path.join(OUT_ROOT, job["job_id"]); os.makedirs(out, exist_ok=True)
    image, voice = os.path.join(job_dir, job["image"]), os.path.join(job_dir, job["audio"])
    secs = audio_seconds(voice)
    if secs > job["max_seconds"]: raise ValueError(f"audio is {secs:.1f}s, max_seconds is {job['max_seconds']}")
    q = QUALITY[job["quality"]]; est = estimate(job, secs)
    log(f"job {job['job_id']}: {secs:.1f}s audio, {job['quality']} ({q['size']}, {q['steps']} steps), est {est}")
    raw = os.path.join(out, "raw.mp4"); t0 = time.time()
    cmd = [sys.executable, "generate.py", "--task", "s2v-14B", "--size", q["size"], "--ckpt_dir", CKPT,
           "--offload_model", "True", "--convert_model_dtype", "--sample_steps", str(q["steps"]),
           "--prompt", job["prompt"], "--image", image, "--audio", voice, "--base_seed", str(job["seed"]),
           "--infer_frames", "80", "--save_file", raw]
    subprocess.run(cmd, cwd=WAN_DIR, check=True)
    gen_s = time.time() - t0
    final = os.path.join(out, "final.mp4"); src, offset, lipsync = raw, "auto", "off"
    if job["lipsync"]:
        t1 = time.time(); synced = os.path.join(out, "lipsync.mp4")
        try:
            subprocess.run(["bash", os.path.join(HERE, "lipsync.sh"), raw, voice, synced], check=True)
            src, offset, lipsync = synced, "0", f"ok ({round(time.time() - t1)} s)"  # mouth now follows the voice exactly
        except Exception as e:  # noqa: BLE001 — never lose the render because the extra pass failed
            lipsync = f"failed, used raw ({type(e).__name__})"
        log(f"lipsync: {lipsync}")
    post = [sys.executable, os.path.join(HERE, "post.py"), src, voice, final, "--size", job["size"], "--offset", offset]
    if not job["brand"]: post.append("--no-brand")
    subprocess.run(post, check=True)
    result = {"job_id": job["job_id"], "quality": job["quality"], "wan_size": q["size"], "steps": q["steps"],
              "audio_seconds": round(secs, 2), "generate_seconds": round(gen_s), "total_seconds": round(time.time() - t0),
              "gpu_price_per_hour": PRICE_PER_HOUR, "cost_usd": round((time.time() - t0) / 3600 * PRICE_PER_HOUR, 2),
              "cost_per_minute_usd": round((time.time() - t0) / 3600 * PRICE_PER_HOUR / secs * 60, 2),
              "estimate": est, "size": job["size"], "brand": job["brand"], "lipsync": lipsync, "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    with open(os.path.join(out, "result.json"), "w") as f: json.dump(result, f, indent=2)
    shutil.copy(os.path.join(job_dir, "job.json"), os.path.join(out, "job.json"))
    log(json.dumps(result)); return result


if __name__ == "__main__":
    try:
        run(sys.argv[1] if len(sys.argv) > 1 else "/workspace/job")
    except Exception as e:  # noqa: BLE001 — one clear line for the operator
        print(f"RENDER FAILED: {e}", file=sys.stderr); sys.exit(1)
