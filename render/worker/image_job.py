#!/usr/bin/env python3
"""AxiomAI Video Studio — character images with Qwen-Image-Edit-2511 (Apache 2.0) on the GPU box.

    python image_job.py /workspace/job          (bootstrap_images.sh runs it)

job.json → {"job_id": "...", "reference": "axira_actual.jpg",
            "shots": [{"name": "d1_s1", "prompt": "...", "image": "axira_actual.jpg" | ["a.jpg", "b.jpg"],
                       "seed": 1, "steps": 40, "cfg": 4.0}]}
Each shot edits the given image(s) with the prompt and saves /workspace/out/<job_id>/images/<name>.png, then a
contact sheet (hoja.jpg) with the names under each image so the user can pick by name. One failed shot never stops
the others. IMAGES_DRY=1 only checks the job (tests, no GPU).
"""
import json, os, sys, time, traceback

OUT_ROOT = os.environ.get("RENDER_OUT", "/workspace/out")
MODEL = os.environ.get("QWEN_EDIT_MODEL", "Qwen/Qwen-Image-Edit-2511")


def shots(job):
    return [s for s in job.get("shots") or [] if s.get("prompt") and s.get("name")]


def contact_sheet(paths, dst, cols=4, w=320):
    from PIL import Image, ImageDraw
    ims = [(os.path.basename(p)[:-4], Image.open(p).convert("RGB")) for p in paths]
    if not ims: return
    h = int(w * ims[0][1].height / ims[0][1].width)
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w, rows * (h + 28)), "white"); d = ImageDraw.Draw(sheet)
    for k, (name, im) in enumerate(ims):
        x, y = (k % cols) * w, (k // cols) * (h + 28)
        sheet.paste(im.resize((w, h)), (x, y)); d.text((x + 6, y + h + 6), name, fill="black")
    sheet.save(dst, quality=92)


def main(job_dir):
    job = json.load(open(os.path.join(job_dir, "job.json"), encoding="utf-8"))
    todo = shots(job)
    out = os.path.join(OUT_ROOT, job["job_id"], "images"); os.makedirs(out, exist_ok=True)
    missing = [i for s in todo for i in ([s["image"]] if isinstance(s.get("image"), str) else s.get("image") or [])
               if not os.path.exists(os.path.join(job_dir, i))]
    if os.environ.get("IMAGES_DRY") == "1":
        print(json.dumps({"shots": len(todo), "missing_images": missing})); return
    if missing: sys.exit(f"faltan imágenes: {missing}")
    import torch
    from PIL import Image
    from diffusers import QwenImageEditPlusPipeline
    pipe = QwenImageEditPlusPipeline.from_pretrained(MODEL, torch_dtype=torch.bfloat16).to("cuda")
    pipe.set_progress_bar_config(disable=True)
    report, done = [], []
    for s in todo:
        t0 = time.time(); dst = os.path.join(out, f"{s['name']}.png")
        imgs = [s["image"]] if isinstance(s["image"], str) else s["image"]
        try:
            with torch.inference_mode():
                im = pipe(image=[Image.open(os.path.join(job_dir, i)).convert("RGB") for i in imgs], prompt=s["prompt"],
                          negative_prompt=s.get("negative", "text, watermark, logo, signature, sparkle icon, blurry, deformed hands, extra fingers"),
                          true_cfg_scale=float(s.get("cfg", 4.0)), guidance_scale=1.0, num_inference_steps=int(s.get("steps", 40)),
                          generator=torch.manual_seed(int(s.get("seed", 0))), num_images_per_prompt=1).images[0]
            im.save(dst); done.append(dst)
            report.append({"name": s["name"], "ok": True, "s": round(time.time() - t0), "size": im.size})
        except Exception as e:
            traceback.print_exc(); report.append({"name": s["name"], "ok": False, "error": str(e)[-300:]})
        json.dump(report, open(os.path.join(out, "images.json"), "w"), indent=1)
    contact_sheet(done, os.path.join(out, "hoja.jpg"))
    print(json.dumps(report))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/workspace/job")
