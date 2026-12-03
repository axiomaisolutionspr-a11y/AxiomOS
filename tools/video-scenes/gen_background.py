#!/usr/bin/env python3
"""AxiomAI — generate a background set (office, hotel, outdoors…) on CPU with open models.

    python3 tools/video-scenes/gen_background.py "oficina moderna" salida.png [--w 576 --h 1024 --seed 7 --steps 6]

Stable Diffusion 1.5 (CreativeML OpenRAIL-M: commercial use allowed with use restrictions) + LCM-LoRA
(OpenRAIL++) → 4–8 steps, ~1 min per image on 2 CPU cores. Prompts are written for "empty set behind a
presenter": no people, eye-level camera, soft depth of field. For finished productions use the client's own
photos or a GPU model (Z-Image / Qwen-Image, Apache 2.0) — see docs/video-engine/ESCENAS.md.
"""
import argparse, os, time
import torch

M = os.environ.get("SD15_DIR", "/home/claude/models/sd15")
SETS = {
    "oficina": "interior of a modern bright office in San Juan Puerto Rico, glass walls, plants, wooden desk, large windows with tropical daylight, empty, no people, eye level, shallow depth of field, photorealistic, 35mm photo",
    "hotel": "luxury hotel lobby in Puerto Rico, marble floor, warm lights, tropical plants, reception in the background, empty, no people, eye level, shallow depth of field, photorealistic, 35mm photo",
    "exterior": "colorful colonial street in Old San Juan Puerto Rico, blue cobblestones, pastel houses, sunny afternoon, empty street, no people, eye level, shallow depth of field, photorealistic, 35mm photo",
    "taller": "clean modern auto repair shop interior, car on lift, tools on wall, bright lights, no people, eye level, shallow depth of field, photorealistic, 35mm photo",
    "estudio": "modern tv studio set with soft blue lights, bokeh, screens in background, no people, eye level, photorealistic",
}
NEG = "people, person, man, woman, face, text, watermark, logo, blurry, lowres, distorted, cartoon, painting"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("prompt"); ap.add_argument("out")
    ap.add_argument("--w", type=int, default=512); ap.add_argument("--h", type=int, default=896)
    ap.add_argument("--seed", type=int, default=7); ap.add_argument("--steps", type=int, default=6)
    a = ap.parse_args()
    from diffusers import StableDiffusionPipeline, LCMScheduler
    torch.set_num_threads(os.cpu_count() or 2)
    t0 = time.time()
    pipe = StableDiffusionPipeline.from_pretrained(M, variant="fp16", torch_dtype=torch.float32, safety_checker=None, feature_extractor=None, requires_safety_checker=False)
    pipe.scheduler = LCMScheduler.from_config(pipe.scheduler.config)
    pipe.vae.enable_tiling()  # decode in tiles: fits in 8 GB RAM
    pipe.load_lora_weights(os.path.join(M, "lcm"), weight_name="pytorch_lora_weights.safetensors")  # not fused: fusing doubles RAM briefly
    prompt = SETS.get(a.prompt, a.prompt)
    with torch.no_grad():
        lat = pipe(prompt, negative_prompt=NEG, width=a.w, height=a.h, num_inference_steps=a.steps, guidance_scale=1.2,
                   generator=torch.Generator().manual_seed(a.seed), output_type="latent").images
        # free the 3.4 GB UNet and the text encoder before decoding (8 GB machine)
        vae = pipe.vae; del pipe; import gc; gc.collect()
        x = vae.decode(lat / vae.config.scaling_factor).sample[0]
    from PIL import Image
    Image.fromarray(((x.clamp(-1, 1) + 1) * 127.5).permute(1, 2, 0).byte().numpy()).save(a.out)
    print(f"{a.out} en {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
