import sys; sys.path.insert(0,'__import__('os').path.dirname(__file__)')
from emblem import chrome_emblem, chrome_from_mask, place, FB
from lama import lama
from bull import bull_mask
import cv2, numpy as np, math
from PIL import Image, ImageDraw, ImageFont
U='/mnt/user-data/uploads/'
def erase(im,boxes=(),ells=(),polys=(),c=None):
    m=np.zeros(im.shape[:2],np.uint8)
    for b in boxes: m[int(b[1]):int(b[3]),int(b[0]):int(b[2])]=255
    for (x,y,w,h,a) in ells: cv2.ellipse(m,(int(x),int(y)),(int(w/2),int(h/2)),a,0,360,255,-1)
    for p in polys: cv2.fillPoly(m,[np.int32(p)],255)
    ys,xs=np.where(m>0)
    if c is None: c=(int(xs.mean()),int(ys.mean()))
    return lama(im,m,*c)
def ell(cx,cy,w,h,a=0):
    a=math.radians(a); r=(w/2*math.cos(a),w/2*math.sin(a)); u=(-h/2*math.sin(a),h/2*math.cos(a))
    c,r,u=map(np.array,((cx,cy),r,u)); return [tuple(c-r-u),tuple(c+r-u),tuple(c+r+u),tuple(c-r+u)]
def b_disc(S=320,bg=True,ring=True):
    yy,xx=np.mgrid[0:S,0:S]; r=np.hypot(xx-S/2,yy-S/2)/(S/2)
    d=np.zeros((S,S,4),np.float32)
    g=np.clip(25+40*(1-yy/S)+70*np.exp(-((xx-S*0.35)**2+(yy-S*0.3)**2)/(2*(S*0.12)**2)),0,255)
    d[...,0]=g*1.05; d[...,1]=g; d[...,2]=g*0.97; d[...,3]=np.clip((1-r)*S*0.5,0,1)*255
    mm=Image.new('L',(S,S),0); dr=ImageDraw.Draw(mm)
    ring and dr.ellipse((12,12,S-12,S-12),outline=255,width=20); dr.text((S/2,S/2+6),'B',font=ImageFont.truetype(FB,190),fill=255,anchor='mm')
    return d, chrome_from_mask(np.array(mm).astype(np.float32)/255,150)
def put_bdisc(im,Q,with_bg=True,ring=True):
    d,e=b_disc(ring=ring)
    if with_bg: im=place(im,d,Q,shadow=(1,2),shade_from_bg=0.05)
    return place(im,e,Q,shadow=(0,0))
def bull_badge(W=330,H=520):
    """Black enamel badge, chrome border, gold bull. Returns BGRA float."""
    b=np.zeros((H,W,4),np.float32)
    m=Image.new('L',(W,H),0); ImageDraw.Draw(m).rounded_rectangle((4,4,W-4,H-4),radius=40,fill=255)
    a=np.array(m).astype(np.float32)/255
    yy=np.linspace(0,1,H)[:,None]*np.ones((1,W))
    base=np.dstack([18+20*(1-yy)]*3)
    bm=bull_mask(W-36,int((W-36)*420/640)); bm=np.array(bm).astype(np.float32)/255
    y0=(H-bm.shape[0])//2; x0=18
    gold=np.dstack([30+40*(1-yy[y0:y0+bm.shape[0],x0:x0+bm.shape[1]]), 150+60*(1-yy[y0:y0+bm.shape[0],x0:x0+bm.shape[1]]), 200+50*(1-yy[y0:y0+bm.shape[0],x0:x0+bm.shape[1]])])
    reg=base[y0:y0+bm.shape[0],x0:x0+bm.shape[1]]
    base[y0:y0+bm.shape[0],x0:x0+bm.shape[1]]=reg*(1-bm[...,None])+gold*bm[...,None]
    b[...,:3]=base; b[...,3]=a*255
    # chrome border
    rim=Image.new('L',(W,H),0); ImageDraw.Draw(rim).rounded_rectangle((6,6,W-6,H-6),radius=38,outline=255,width=22)
    return b, chrome_from_mask(np.array(rim).astype(np.float32)/255,200)
def recolor(im,mask,gains,prot=None,smax=80,vmax=185):
    a=cv2.GaussianBlur(mask.astype(np.float32),(0,0),2)
    if prot is not None: a=a*(1-prot)
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(np.float32)
    sel=a*np.clip((smax-hsv[...,1])/30,0,1)*np.clip((vmax-hsv[...,2])/45,0,1)
    sel=cv2.GaussianBlur(sel,(0,0),1.5)[...,None]
    f=im.astype(np.float32); return np.clip(f*(1-sel)+f*np.array(gains,np.float32)*sel,0,255).astype(np.uint8)
def zoom(im,box,s=3,name='z.jpg'):
    x0,y0,x1,y1=box; cv2.imwrite(name,cv2.resize(im[y0:y1,x0:x1],None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC))
def chrome_bold(text,h=160,track=18,stroke=7,font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
    f=ImageFont.truetype(font,h); w=int(sum(f.getlength(c) for c in text)+track*len(text)+h)
    im=Image.new('L',(w,int(h*1.7)),0); d=ImageDraw.Draw(im); x=h*0.4
    for c in text: d.text((x,h*0.25),c,font=f,fill=255,stroke_width=stroke,stroke_fill=255); x+=f.getlength(c)+track
    m=np.array(im).astype(np.float32)/255
    e=chrome_from_mask(m,h*1.25)
    # dark outline for premium depth
    e=np.pad(e,((8,8),(8,8),(0,0)))
    a=e[...,3]/255; ring=np.clip(cv2.dilate(a,np.ones((5,5),np.uint8))-a,0,1)
    out=e.copy(); out[...,:3]=e[...,:3]*a[...,None]+np.array([25,25,28])*ring[...,None]
    out[...,3]=np.clip(a+ring*0.9,0,1)*255
    return out
from horse import horse_mask
def horse_badge(W=300,H=400):
    b=np.zeros((H,W,4),np.float32)
    m=Image.new('L',(W,H),0); ImageDraw.Draw(m).rounded_rectangle((4,4,W-4,H-4),radius=36,fill=255)
    yy=np.linspace(0,1,H)[:,None]*np.ones((1,W))
    base=np.dstack([14+18*(1-yy)]*3)
    hm=np.array(horse_mask(W-50,int((W-50)*520/400))).astype(np.float32)/255
    if hm.shape[0]>H-40:
        s=(H-40)/hm.shape[0]; hm=cv2.resize(hm,(int(hm.shape[1]*s),H-40))
    y0=(H-hm.shape[0])//2; x0=(W-hm.shape[1])//2
    sl=(slice(y0,y0+hm.shape[0]),slice(x0,x0+hm.shape[1]))
    silver=np.dstack([170+70*(1-yy[sl])]*3)
    base[sl]=base[sl]*(1-hm[...,None])+silver*hm[...,None]
    b[...,:3]=base; b[...,3]=np.array(m).astype(np.float32)
    rim=Image.new('L',(W,H),0); ImageDraw.Draw(rim).rounded_rectangle((6,6,W-6,H-6),radius=34,outline=255,width=18)
    return b, chrome_from_mask(np.array(rim).astype(np.float32)/255,180)
