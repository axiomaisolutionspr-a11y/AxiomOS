#!/usr/bin/env python3
"""AxiomAI Video Studio — render ONE job on a GPU box that already has Wan2.2-S2V installed (see bootstrap.sh).

    python3 run_job.py /workspace/job        # reads job.json there, writes /workspace/out/<job_id>/

job.json
  {
    "job_id": "axira-demo-001",                  # letters, digits, - and _
    "image": "presentador.jpg",                  # front photo of the presenter (relative to the job folder)
    "audio": "voz.wav",                          # finished voice track (TTS or recorded), ≤ max_seconds — 16 kHz for the models
    "audio_hq": "voz_hq.wav",                    # optional same voice at full quality (48 kHz) — this one is delivered
    "prompt": "A friendly ... steady camera.",   # what the presenter looks like / where / how they move
    "quality": "premium",                        # premium = 720p 20 steps (sync ≈ 8.4) | economico = 480p 20 steps (sync ≈ 7.1)
    "size": "1080x1920",                         # delivery size (vertical default; 1920x1080 for horizontal)
    "brand": true,                               # "Powered by AxiomAI" badge
    "lipsync": false,                            # true = extra mouth re-sync pass with LatentSync 1.6 (~+15-25 min)
    "negative_prompt": "...",                    # optional; appended to Wan's own negative prompt (default REST_NEGATIVE)
    "interpolate": true,                         # 16 → 25 fps by motion interpolation instead of repeating frames
    "seed": 1247
  }

Output folder: final.mp4 (delivered video), raw.mp4 (straight from Wan, 16 fps), raw25.mp4 (interpolated),
result.json (timings, cost estimate, settings, QA summary), qa/ (audit report + plots), run.log. Exit code 0 only if final.mp4 exists. Measured speeds on an A100 80GB PCIe (4-dic-2026):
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
DEFAULT_PROMPT = ("A friendly presenter talks to the camera in a bright modern office. Calm, natural expression; "
                  "the mouth moves only while speaking and the lips rest gently closed in the pauses between phrases; "
                  "a soft closed-mouth smile at the greeting and the goodbye only. Natural head motion, occasional "
                  "blinks, relaxed shoulders, small open-hand gestures, steady camera.")
# Cycle-1 finding (5-dic-2026): Wan2.2-S2V held a wide open grin with teeth in every pause (smile > 0.5 in 78 % of
# frames, lips as open in silence as in speech). These go to Wan's negative prompt.
REST_NEGATIVE = ("grinning in the pauses, mouth hanging open while silent, teeth showing while not speaking, "
                 "constant wide smile, exaggerated smile, mouth moving without speech")
INTERP_FILTER = "minterpolate=fps=25:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1"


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
    job.setdefault("negative_prompt", REST_NEGATIVE); job.setdefault("interpolate", True)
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
    hq = os.path.join(job_dir, job["audio_hq"]) if job.get("audio_hq") else voice
    if not os.path.isfile(hq): hq = voice
    secs = audio_seconds(voice)
    if secs > job["max_seconds"]: raise ValueError(f"audio is {secs:.1f}s, max_seconds is {job['max_seconds']}")
    q = QUALITY[job["quality"]]; est = estimate(job, secs)
    log(f"job {job['job_id']}: {secs:.1f}s audio, {job['quality']} ({q['size']}, {q['steps']} steps), est {est}")
    raw = os.path.join(out, "raw.mp4"); t0 = time.time()
    cmd = [sys.executable, os.path.join(HERE, "wan_generate.py"), "--task", "s2v-14B", "--size", q["size"], "--ckpt_dir", CKPT,
           "--offload_model", "True", "--convert_model_dtype", "--sample_steps", str(q["steps"]),
           "--prompt", job["prompt"], "--image", image, "--audio", voice, "--base_seed", str(job["seed"]),
           "--infer_frames", "80", "--save_file", raw]
    subprocess.run(cmd, cwd=WAN_DIR, check=True, env={**os.environ, "WAN_EXTRA_NEG": job["negative_prompt"]})
    gen_s = time.time() - t0
    base = raw
    if job["interpolate"]:  # Wan renders 16 fps; repeating frames to 25 fps made 9 of every 25 frames duplicates
        raw25 = os.path.join(out, "raw25.mp4")
        try:
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-an", "-vf", INTERP_FILTER, "-c:v", "libx264",
                            "-crf", "14", "-preset", "veryfast", "-pix_fmt", "yuv420p", raw25], check=True)
            base = raw25
        except Exception as e:  # noqa: BLE001
            log(f"interpolation failed, using raw ({type(e).__name__})")
    final = os.path.join(out, "final.mp4"); src, offset, lipsync = base, "auto", "off"
    if job["lipsync"]:
        t1 = time.time(); synced = os.path.join(out, "lipsync.mp4")
        try:
            # first put the WHOLE picture in time with the voice (Wan runs ~240 ms early), then re-time the mouth;
            # otherwise lips match but head/jaw/body lead the voice (review of 5-dic-2026)
            import post as _post
            shift, shift_from = _post.resolve_offset(base, hq, "auto")
            aligned = os.path.join(out, "aligned.mp4"); _post.align_video(base, aligned, shift)
            log(f"alineación previa al lipsync: {shift:+.2f} s ({shift_from})")
            subprocess.run(["bash", os.path.join(HERE, "lipsync.sh"), aligned, voice, synced], check=True)
            src, offset, lipsync = synced, "0", f"ok ({round(time.time() - t1)} s)"  # mouth now follows the voice exactly
        except Exception as e:  # noqa: BLE001 — never lose the render because the extra pass failed
            lipsync = f"failed, used raw ({type(e).__name__})"
        log(f"lipsync: {lipsync}")
    post = [sys.executable, os.path.join(HERE, "post.py"), src, hq, final, "--size", job["size"], "--offset", offset]
    if not job["brand"]: post.append("--no-brand")
    subprocess.run(post, check=True)
    qa = run_qa(final, hq, os.path.join(out, "qa"), log)
    result = {"job_id": job["job_id"], "quality": job["quality"], "wan_size": q["size"], "steps": q["steps"],
              "audio_seconds": round(secs, 2), "generate_seconds": round(gen_s), "total_seconds": round(time.time() - t0),
              "gpu_price_per_hour": PRICE_PER_HOUR, "cost_usd": round((time.time() - t0) / 3600 * PRICE_PER_HOUR, 2),
              "cost_per_minute_usd": round((time.time() - t0) / 3600 * PRICE_PER_HOUR / secs * 60, 2),
              "estimate": est, "size": job["size"], "brand": job["brand"], "lipsync": lipsync,
              "interpolated": base != raw, "qa": qa, "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    with open(os.path.join(out, "result.json"), "w") as f: json.dump(result, f, indent=2)
    shutil.copy(os.path.join(job_dir, "job.json"), os.path.join(out, "job.json"))
    log(json.dumps(result)); return result


def run_qa(video, voice, qa_dir, log=print):
    """audiovisual audit (qa/audit.py) — informs, never blocks delivery"""
    py = os.environ.get("AV_PYTHON") or sys.executable
    env = {**os.environ, "FACE_LANDMARKER": os.path.join(HERE, "face_landmarker.task")}
    try:
        subprocess.run([py, os.path.join(HERE, "audit.py"), video, "--audio", voice, "--out", qa_dir],
                       check=True, capture_output=True, text=True, timeout=1200, env=env)
        with open(os.path.join(qa_dir, "report.json")) as f: r = json.load(f)
        summary = {"sync_lag_ms": r["sync"]["lag_ms"], "smile_share": r["smile"]["share_above_0_5"],
                   "gap_speech_to_silence": r["mouth"]["speech_to_silence_ratio"],
                   "flags": sorted({fl["type"] for fl in r["flags"]}), "flag_count": len(r["flags"])}
    except Exception as e:  # noqa: BLE001
        summary = {"error": f"{type(e).__name__}: {str(e)[:200]}"}
    log(f"qa: {summary}"); return summary


if __name__ == "__main__":
    try:
        run(sys.argv[1] if len(sys.argv) > 1 else "/workspace/job")
    except Exception as e:  # noqa: BLE001 — one clear line for the operator
        print(f"RENDER FAILED: {e}", file=sys.stderr); sys.exit(1)
