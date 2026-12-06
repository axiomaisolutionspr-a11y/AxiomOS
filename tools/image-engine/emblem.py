import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
FB='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def chrome_emblem(text, h=120, font=FB, track=8):
    """Render embossed chrome lettering. Returns BGRA float image."""
    f=ImageFont.truetype(font,h)
    w=int(sum(f.getlength(c) for c in text)+track*len(text)+h*0.4)
    im=Image.new('L',(w,int(h*1.5)),0); d=ImageDraw.Draw(im); x=h*0.2
    for c in text: d.text((x,h*0.15),c,font=f,fill=255); x+=f.getlength(c)+track
    return chrome_from_mask(np.array(im).astype(np.float32)/255, h)

def chrome_from_mask(m, h):
    ys,xs=np.where(m>0.5); m=m[ys.min()-6:ys.max()+7, xs.min()-6:xs.max()+7]
    # height map: rounded bevel
    dist=cv2.distanceTransform((m>0.5).astype(np.uint8),cv2.DIST_L2,5)
    hmap=np.clip(dist/ (h*0.06),0,1); hmap=np.sqrt(hmap); hmap=cv2.GaussianBlur(hmap,(0,0),h*0.015)
    gy,gx=np.gradient(hmap*h*0.08)
    n=np.dstack([-gx,-gy,np.ones_like(gx)]); n/=np.linalg.norm(n,axis=2,keepdims=True)
    # environment reflection: bright sky above, dark ground below, horizon band
    t=np.clip(0.5-0.5*n[...,1]*1.4,0,1)            # 0 = facing up, 1 = facing down
    yy=np.linspace(0,1,m.shape[0])[:,None]*np.ones_like(m)
    v=0.15+0.25*(1-yy)                               # flat face: grayish gradient (reflects car)
    env=np.interp(t,[0,0.35,0.5,0.62,1],[0.98,0.85,0.35,0.6,0.12])
    flat=(n[...,2]>0.995)
    lum=np.where(flat, 0.72-0.35*yy, env)
    lum+=0.25*np.clip(n[...,0],0,1)                   # side light
    lum=np.clip(lum,0,1)
    col=np.dstack([lum*0.97,lum*0.98,lum])*255
    return np.dstack([col,m*255]).astype(np.float32)

def place(img, rgba, quad, shadow=(3,4), shade_from_bg=0.35):
    """Warp rgba onto quad (TL,TR,BR,BL) of img (BGR uint8) with contact shadow & local lighting."""
    h,w=rgba.shape[:2]
    src=np.float32([[0,0],[w,0],[w,h],[0,h]]); dst=np.float32(quad)
    M=cv2.getPerspectiveTransform(src,dst); H,W=img.shape[:2]
    warp=cv2.warpPerspective(rgba,M,(W,H),flags=cv2.INTER_AREA)
    a=warp[...,3:4]/255; col=warp[...,:3]
    out=img.astype(np.float32)
    # contact shadow
    sh=cv2.GaussianBlur(np.roll(np.roll(a[...,0],shadow[1],0),shadow[0],1),(0,0),2.0)[...,None]
    out=out*(1-0.55*sh)
    # tint chrome with local reflections of the surface
    bg=cv2.GaussianBlur(img,(0,0),6).astype(np.float32)
    col=col*(1-shade_from_bg)+ (col*0.5+bg*1.2)*shade_from_bg
    out=out*(1-a)+col*a
    return np.clip(out,0,255).astype(np.uint8)
