import sys, torch, numpy as np, cv2
from PIL import Image
from diffusers import StableDiffusionInpaintPipeline, LCMScheduler
torch.set_num_threads(4)
_p=None
def pipe():
    global _p
    if _p is None:
        _p=StableDiffusionInpaintPipeline.from_pretrained('__import__('os').path.expanduser('~/.cache/axiomai-image/sd/')+'inpaint',variant='fp16',torch_dtype=torch.float32,safety_checker=None)
        _p.scheduler=LCMScheduler.from_config(_p.scheduler.config)
        _p.load_lora_weights('__import__('os').path.expanduser('~/.cache/axiomai-image/sd/')+'lcm'); _p.fuse_lora(); _p.enable_attention_slicing(); _p.vae.enable_slicing(); _p.vae.enable_tiling()
    return _p
def outpaint(img_bgr, pad, prompt, neg='blurry, deformed, cartoon, text, logo, watermark', W=768, H=512, steps=8, seed=7, guidance=1.5):
    """pad=(left,top,right,bottom) in output pixels after scaling img to fit."""
    h,w=img_bgr.shape[:2]; L,T,R,B=pad
    s=min((W-L-R)/w,(H-T-B)/h); nw,nh=int(w*s),int(h*s)
    canvas=np.zeros((H,W,3),np.uint8); mask=np.full((H,W),255,np.uint8)
    x0=L if R>0 or L>0 else (W-nw)//2; y0=T if B>0 or T>0 else (H-nh)//2
    small=cv2.resize(img_bgr,(nw,nh),interpolation=cv2.INTER_AREA)
    canvas[y0:y0+nh,x0:x0+nw]=small; mask[y0+4:y0+nh-4,x0+4:x0+nw-4]=0
    # prefill unknown with edge stretch to help
    fill=cv2.inpaint(canvas,(mask>0).astype(np.uint8),5,cv2.INPAINT_TELEA)
    g=torch.Generator().manual_seed(seed)
    out=pipe()(prompt=prompt,negative_prompt=neg,image=Image.fromarray(cv2.cvtColor(fill,cv2.COLOR_BGR2RGB)),
               mask_image=Image.fromarray(mask),width=W,height=H,num_inference_steps=steps,guidance_scale=guidance,generator=g,strength=1.0).images[0]
    out=cv2.cvtColor(np.array(out),cv2.COLOR_RGB2BGR)
    a=cv2.GaussianBlur((mask>0).astype(np.float32),(0,0),3)[...,None]
    res=(out*a+fill*(1-a)).astype(np.uint8)
    res[y0+6:y0+nh-6,x0+6:x0+nw-6]=canvas[y0+6:y0+nh-6,x0+6:x0+nw-6]
    return res
