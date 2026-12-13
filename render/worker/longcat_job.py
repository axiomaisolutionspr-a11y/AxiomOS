#!/usr/bin/env python3
"""AxiomAI Video Studio — A/B render with LongCat-Video-Avatar 1.6 (MIT, github.com/meituan-longcat/LongCat-Video).

    python3 longcat_job.py /workspace/job

Why this engine: Wan2.2-S2V animates mostly the face and keeps a fixed grin in pauses; LatentSync then only edits the
mouth, so expression, head and body stay as Wan left them (review of 5-dic-2026: "too static", "forced smile",
"pr002 gestures less than v0"). LongCat-Video-Avatar 1.6 (15-nov-2026) is audio-driven for the whole body —
lips, face, head, shoulders, hands — with a Whisper-large-v3 audio encoder, native 25 fps and 8-step distilled
sampling, so there is no frame interpolation and no separate lip pass.

job.json keys used here:
  "engine": "longcat", "image", "audio_hq" (48 kHz delivery voice), "brand",
  "variants": [{"name": "a", "prompt": "...", "resolution": "720p", "ref_img_index": 10, "mask_frame_range": 0,
                "mix_steps": 4, "mix_alpha": 1.0, "audio": "voz_hq.wav"}, ...]
Each variant → /workspace/out/<job_id>/<name>/{raw.mp4, final.mp4, qa/, run.log}; result.json sums it up.
Variants run in order and each is independent: one failing never stops the others.
"""
import json, math, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
LC = os.environ.get("LONGCAT_DIR", "/workspace/axiomai/LongCat-Video")
CKPT = os.path.join(LC, "weights", "LongCat-Video-Avatar-1.6")
FPS, FIRST, CONT = 25, 93, 80   # v1.5/1.6: 25 fps, first segment 93 frames, each continuation adds 93-13 = 80


def log(*a):
    print(time.strftime("[%H:%M:%S]"), *a, flush=True)


def seconds(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def segments_for(sec):
    """smallest num_segments whose output covers the whole voice"""
    frames = math.ceil(sec * FPS)
    return 1 if frames <= FIRST else 1 + math.ceil((frames - FIRST) / CONT)


def run_variant(job_dir, out_root, job, v):
    name = v["name"]; d = os.path.join(out_root, name); os.makedirs(d, exist_ok=True)
    audio = os.path.join(job_dir, v.get("audio") or job.get("audio_hq") or job["audio"])
    sec = seconds(audio); nseg = int(v.get("num_segments") or segments_for(sec))
    cond = os.path.join(job_dir, v.get("image") or job["image"])
    if v.get("image_from_broll"):
        # the reference is the LAST frame of a b-roll shot rendered earlier in this job (broll_job.py), e.g. a slow
        # pull-back that turns a half-body photo into a full-body plate before the walking shot
        src = os.path.join(out_root, "broll", f"{v['image_from_broll']}.mp4")
        if not os.path.exists(src): raise RuntimeError(f"falta el plano {v['image_from_broll']} para la referencia")
        cond = os.path.join(d, "ref_desde_broll.png")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-sseof", "-0.1", "-i", src, "-frames:v", "1", cond], check=True)
    spec = {"prompt": v["prompt"], "cond_image": cond, "cond_audio": {"person1": audio}}
    with open(os.path.join(d, "input.json"), "w", encoding="utf-8") as f: json.dump(spec, f, ensure_ascii=False, indent=1)
    gen_dir = os.path.join(d, "gen"); shutil.rmtree(gen_dir, ignore_errors=True)
    cmd = ["torchrun", "--nproc_per_node=1", "run_demo_avatar_single_audio_to_video.py", "--context_parallel_size=1",
           f"--checkpoint_dir={CKPT}", "--stage_1=ai2v", f"--input_json={d}/input.json", f"--output_dir={gen_dir}",
           f"--resolution={v.get('resolution', '720p')}", f"--num_segments={nseg}",
           f"--ref_img_index={v.get('ref_img_index', 10)}", f"--mask_frame_range={v.get('mask_frame_range', 0)}",
           "--use_distill", f"--lora_path={v.get('lora_path', 'loraB/lora.safetensors')}", "--model_type=avatar-v1.6",
           f"--mix_steps={v.get('mix_steps', 4)}", f"--mix_alpha={v.get('mix_alpha', 1.0)}"]
    if v.get("int8"): cmd.append("--use_int8")
    log(f"[{name}] {sec:.1f} s de voz → {nseg} segmentos:", " ".join(cmd[2:]))
    t0 = time.time()
    with open(os.path.join(d, "run.log"), "w") as lf:
        p = subprocess.run(cmd, cwd=LC, stdout=lf, stderr=subprocess.STDOUT, timeout=int(v.get("timeout_s", 3600)))
    gen_s = round(time.time() - t0)
    vids = sorted((os.path.join(gen_dir, f) for f in os.listdir(gen_dir) if f.endswith(".mp4")) if os.path.isdir(gen_dir) else [],
                  key=os.path.getmtime)
    if (p.returncode != 0 or not vids) and not v.get("int8") and "out of memory" in open(os.path.join(d, "run.log"), errors="replace").read().lower():
        log(f"[{name}] sin memoria en bf16 → reintento con el DiT INT8 (--use_int8)")
        return run_variant(job_dir, out_root, job, {**v, "int8": True})
    # 5-dic-2026 (pr-004): a 720p run ended with "BrokenPipeError" in save_video_ffmpeg AFTER the last segment's video
    # was fully written (17.08 s of 17.1 s). The render is good: accept the last video when it covers the voice.
    whole = bool(vids) and seconds(vids[-1]) >= sec - 0.3
    if p.returncode != 0 and whole:
        log(f"[{name}] LongCat terminó con código {p.returncode}, pero el último video cubre la voz ({seconds(vids[-1]):.2f} s): se usa")
    elif p.returncode != 0 or not vids:
        tail = open(os.path.join(d, "run.log"), errors="replace").read()[-1500:]
        raise RuntimeError(f"LongCat falló (código {p.returncode}) después de {gen_s} s: …{tail}")
    raw = os.path.join(d, "raw.mp4"); shutil.copy(vids[-1], raw)
    final = os.path.join(d, "final.mp4")
    # LongCat's picture runs 2 frames (≈ 80 ms) ahead of its own voice: SyncNet −2 frames in every 2 s window of all
    # three pr-004 renders (480p and 720p). Delaying the picture 80 ms gave offset 0 everywhere (conf 8.3–8.8).
    post = [sys.executable, os.path.join(HERE, "post.py"), raw, audio, final, "--offset", str(v.get("offset", -0.08)), "--size", job.get("size", "1080x1920")]
    if not job.get("brand", True): post.append("--no-brand")
    subprocess.run(post, check=True)
    r = {"name": name, "ok": True, "voice_seconds": round(sec, 2), "segments": nseg, "generate_seconds": gen_s,
         "raw_seconds": round(seconds(raw), 2), "final_seconds": round(seconds(final), 2), "params": {k: v[k] for k in v if k != "prompt"}}
    try:
        import run_job
        r["qa"] = run_job.run_qa(final, audio, os.path.join(d, "qa"), log=lambda m: log(f"[{name}] {m}"))
    except Exception as e:  # noqa: BLE001 — QA informs, never blocks
        r["qa"] = {"error": str(e)[:200]}
    log(f"[{name}] listo en {gen_s} s")
    return r


def main(job_dir):
    job = json.load(open(os.path.join(job_dir, "job.json"), encoding="utf-8"))
    out_root = os.path.join(os.environ.get("RENDER_OUT", "/workspace/out"), job["job_id"]); os.makedirs(out_root, exist_ok=True)
    shutil.copy(os.path.join(job_dir, "job.json"), out_root)
    results = []
    for v in job["variants"]:
        try:
            results.append(run_variant(job_dir, out_root, job, v))
        except Exception as e:  # noqa: BLE001
            log(f"[{v['name']}] ERROR: {e}"); results.append({"name": v["name"], "ok": False, "error": str(e)[-800:]})
            if not any(r.get("ok") for r in results) and "out of memory" not in str(e).lower():
                log("la primera variante falló por el entorno, no por la variante: no gasto GPU en las demás")
                break
        with open(os.path.join(out_root, "result.json"), "w", encoding="utf-8") as f:
            json.dump({"job_id": job["job_id"], "engine": "longcat-video-avatar-1.6", "variants": results}, f, indent=1, ensure_ascii=False)
    print(json.dumps(results, ensure_ascii=False))
    return 0 if any(r.get("ok") for r in results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "/workspace/job"))
