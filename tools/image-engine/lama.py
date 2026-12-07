import numpy as np, onnxruntime as ort, cv2
_s=None
def lama(img, mask, cx, cy, size=512):
    """img BGR uint8, mask uint8 (255=fill). Crop a square around (cx,cy), inpaint, paste back."""
    global _s
    if _s is None: _s=ort.InferenceSession(__import__('os').path.expanduser('~/.cache/axiomai-image/lama_fp32.onnx'))
    H,W=img.shape[:2]; half=size//2
    x0=int(np.clip(cx-half,0,W-size)); y0=int(np.clip(cy-half,0,H-size))
    crop=img[y0:y0+size,x0:x0+size]; m=mask[y0:y0+size,x0:x0+size]
    m=cv2.dilate((m>127).astype(np.uint8)*255,np.ones((7,7),np.uint8))
    rgb=cv2.cvtColor(crop,cv2.COLOR_BGR2RGB).astype(np.float32)/255
    out=_s.run(None,{'image':rgb.transpose(2,0,1)[None],'mask':(m[None,None]/255).astype(np.float32)})[0][0]
    out=out.transpose(1,2,0)
    if out.max()<=1.5: out=out*255
    out=cv2.cvtColor(np.clip(out,0,255).astype(np.uint8),cv2.COLOR_RGB2BGR)
    a=cv2.GaussianBlur(m.astype(np.float32)/255,(9,9),0)[...,None]
    res=img.copy(); res[y0:y0+size,x0:x0+size]=(out*a+crop*(1-a)).astype(np.uint8)
    return res
