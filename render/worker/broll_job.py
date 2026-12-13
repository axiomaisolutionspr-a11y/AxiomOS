#!/usr/bin/env python3
"""AxiomAI Video Studio — environment / action shots (b-roll) with LongCat-Video (MIT), no lip sync.

    torchrun --nproc_per_node=1 broll_job.py /workspace/job      (bootstrap runs it when job.json has "broll")

job.json → "broll": [{"name": "s2", "prompt": "...", "image": "plates/oficina.jpg" | null, "seconds": 5,
                      "width": 832, "height": 480, "seed": 7}]
  image  → image-to-video (generate_i2v: the image is the first frame — use it to keep a location or a person)
  image_from: "<earlier shot>" → image-to-video from that shot's first frame (same people and set across shots)
  neither → text-to-video (generate_t2v)
Distilled path of the official demos (cfg_step_lora, 16 steps, guidance 1.0) at 15 fps; one 93-frame segment = 6.2 s,
so a shot longer than ~6 s is played at a slower rate by the montage or split into two shots in the plan.
Output: /workspace/out/<job_id>/broll/<name>.mp4 + broll.json (timings). A failing shot never stops the others.
Weights: weights/LongCat-Video with dit/ and lora/ (the avatar run only downloads tokenizer, text_encoder, vae, scheduler).
"""
import datetime, json, os, subprocess, sys, time, traceback

LC = os.environ.get("LONGCAT_DIR", "/workspace/axiomai/LongCat-Video")
CKPT = os.environ.get("LONGCAT_BASE", os.path.join(LC, "weights", "LongCat-Video"))
OUT_ROOT = os.environ.get("RENDER_OUT", "/workspace/out")
NEG = ("overexposed, static, blurred details, subtitles, text, watermark, logo, worst quality, low quality, JPEG artifacts, "
       "ugly, extra fingers, poorly drawn hands, poorly drawn faces, deformed, disfigured, fused fingers, still picture, "
       "messy background, three legs, many people in the background, walking backwards")
FPS, MAXF = 15, 93


def frames_for(sec):
    """4n+1 frames, at most one segment"""
    f = int(round(float(sec) * FPS))
    return max(17, min(MAXF, (f - 1) // 4 * 4 + 1))


def shots(job):
    return [s for s in job.get("broll") or [] if s.get("prompt")]


def main(job_dir):
    job = json.load(open(os.path.join(job_dir, "job.json"), encoding="utf-8"))
    todo = shots(job)
    out = os.path.join(OUT_ROOT, job["job_id"], "broll"); os.makedirs(out, exist_ok=True)
    if os.environ.get("BROLL_DRY") == "1":   # plan only (tests, no GPU)
        print(json.dumps([{"name": s["name"], "mode": "i2v" if s.get("image") or s.get("image_from") else "t2v", "from": s.get("image_from"), "frames": frames_for(s.get("seconds", 5))} for s in todo]))
        return
    sys.path.insert(0, LC)
    import numpy as np, PIL.Image, torch, torch.distributed as dist
    from transformers import AutoTokenizer, UMT5EncoderModel
    from torchvision.io import write_video
    from diffusers.utils import load_image
    from longcat_video.pipeline_longcat_video import LongCatVideoPipeline
    from longcat_video.modules.scheduling_flow_match_euler_discrete import FlowMatchEulerDiscreteScheduler
    from longcat_video.modules.autoencoder_kl_wan import AutoencoderKLWan
    from longcat_video.modules.longcat_video_dit import LongCatVideoTransformer3DModel
    from longcat_video.context_parallel import context_parallel_util
    from longcat_video.context_parallel.context_parallel_util import init_context_parallel

    rank = int(os.environ.get("RANK", 0)); torch.cuda.set_device(rank % torch.cuda.device_count())
    dist.init_process_group(backend="nccl", timeout=datetime.timedelta(hours=6))
    init_context_parallel(context_parallel_size=1, global_rank=dist.get_rank(), world_size=dist.get_world_size())
    split = context_parallel_util.get_optimal_split(context_parallel_util.get_cp_size())
    bf = torch.bfloat16
    pipe = LongCatVideoPipeline(
        tokenizer=AutoTokenizer.from_pretrained(CKPT, subfolder="tokenizer", torch_dtype=bf),
        text_encoder=UMT5EncoderModel.from_pretrained(CKPT, subfolder="text_encoder", torch_dtype=bf),
        vae=AutoencoderKLWan.from_pretrained(CKPT, subfolder="vae", torch_dtype=bf),
        scheduler=FlowMatchEulerDiscreteScheduler.from_pretrained(CKPT, subfolder="scheduler", torch_dtype=bf),
        dit=LongCatVideoTransformer3DModel.from_pretrained(CKPT, subfolder="dit", cp_split_hw=split, torch_dtype=bf))
    pipe.to(rank)
    pipe.dit.load_lora(os.path.join(CKPT, "lora/cfg_step_lora.safetensors"), "cfg_step_lora")
    pipe.dit.enable_loras(["cfg_step_lora"])
    report = []
    for s in todo:
        t0 = time.time(); dst = os.path.join(out, f"{s['name']}.mp4"); nf = frames_for(s.get("seconds", 5))
        g = torch.Generator(device=rank); g.manual_seed(int(s.get("seed", 7)))
        try:
            src_img = os.path.join(job_dir, s["image"]) if s.get("image") else None
            if not src_img and s.get("image_from") and os.path.exists(os.path.join(out, f"{s['image_from']}.mp4")):
                # continuity: start from the first frame of an earlier shot with the same people and set
                src_img = os.path.join(out, f"{s['name']}_inicio.png")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(out, f"{s['image_from']}.mp4"), "-frames:v", "1", src_img], check=True)
            if src_img:
                img = load_image(src_img)
                frames = pipe.generate_i2v(image=img, prompt=s["prompt"], resolution=s.get("resolution", "480p"), num_frames=nf,
                                           num_inference_steps=16, use_distill=True, guidance_scale=1.0, generator=g)[0]
            else:
                frames = pipe.generate_t2v(prompt=s["prompt"], height=int(s.get("height", 480)), width=int(s.get("width", 832)),
                                           num_frames=nf, num_inference_steps=16, use_distill=True, guidance_scale=1.0, generator=g)[0]
            if rank == 0:
                arr = (np.array(frames) * 255).clip(0, 255).astype(np.uint8)
                write_video(dst, torch.from_numpy(arr), fps=FPS, video_codec="libx264", options={"crf": "16"})
            report.append({"name": s["name"], "ok": True, "frames": nf, "seconds": round(nf / FPS, 2), "gen_s": round(time.time() - t0)})
        except Exception as e:  # one bad shot never stops the rest
            traceback.print_exc(); report.append({"name": s["name"], "ok": False, "error": str(e)[-400:]})
        torch.cuda.empty_cache()
        json.dump(report, open(os.path.join(out, "broll.json"), "w"), indent=1)
    print(json.dumps(report))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/workspace/job")
