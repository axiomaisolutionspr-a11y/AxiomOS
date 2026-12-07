import sys; sys.path.insert(0,__import__('os').path.dirname(__file__))
from emblem import chrome_emblem, chrome_from_mask, place, FB
from lama import lama
import cv2, numpy as np, math
from PIL import Image, ImageDraw, ImageFont
def bdisc(S=320):
    yy,xx=np.mgrid[0:S,0:S]; r=np.hypot(xx-S/2,yy-S/2)/(S/2)
    d=np.zeros((S,S,4),np.float32)
    g=np.clip(25+40*(1-yy/S)+70*np.exp(-((xx-S*0.35)**2+(yy-S*0.3)**2)/(2*(S*0.12)**2)),0,255)
    d[...,0]=g*1.05; d[...,1]=g; d[...,2]=g*0.97; d[...,3]=np.clip((1-r)*S*0.5,0,1)*255
    mm=Image.new('L',(S+20,S+20),0); dr=ImageDraw.Draw(mm)
    dr.ellipse((22,22,S-2,S-2),outline=255,width=20); dr.text((S/2+10,S/2+16),'B',font=ImageFont.truetype(FB,190),fill=255,anchor='mm')
    d=np.pad(d,((10,10),(10,10),(0,0)))
    return d, chrome_from_mask(np.array(mm).astype(np.float32)/255,150)
def quad_from(c,r,u):
    c,r,u=map(np.array,(c,r,u)); return [tuple(c-r-u),tuple(c+r-u),tuple(c+r+u),tuple(c-r+u)]
def ell(cx,cy,w,h,a):
    a=math.radians(a); r=(w/2*math.cos(a),w/2*math.sin(a)); u=(-h/2*math.sin(a),h/2*math.cos(a)); return quad_from((cx,cy),r,u)
def put_disc(im,Q,disc_shadow=True):
    d,e=bdisc(); im=place(im,d,Q,shadow=(1,2) if disc_shadow else (0,0),shade_from_bg=0.05); return place(im,e,Q,shadow=(0,0))
def lama_boxes(im,boxes,ells,c):
    m=np.zeros(im.shape[:2],np.uint8)
    for b in boxes: m[b[1]:b[3],b[0]:b[2]]=255
    for (x,y,w,h,a) in ells: cv2.ellipse(m,(int(x),int(y)),(int(w/2)+4,int(h/2)+4),a,0,360,255,-1)
    return lama(im,m,*c)
# ---------- REAR ----------
r=cv2.imread('/mnt/user-data/uploads/f88dcd26-image.jpg')
r=lama_boxes(r,[(1290,724,1386,756),(1536,686,1578,744),(1640,696,1684,718)],[],(1480,760))
r=lama_boxes(r,[(1488,790,1582,866)],[],(1535,820))
r=lama_boxes(r,[],[(784,998,24,36,-5)],(784,998))
# plane homography from the plate (frame 310 x 158 mm)
img_q=np.float32([(1482,784),(1576,771),(1584,855),(1492,870)])
pl_q=np.float32([(0,0),(310,0),(310,158),(0,158)])
H=cv2.getPerspectiveTransform(pl_q,img_q); Hi=np.linalg.inv(H)
def to_plane(x,y): p=Hi@[x,y,1]; return p[:2]/p[2]
def to_img(pts): p=cv2.perspectiveTransform(np.float32(pts)[None],H)[0]; return [tuple(v) for v in p]
# crisp plate rendered in plane coords
pw,ph=620,316
pl=Image.new('RGBA',(pw,ph),(236,236,230,255)); d=ImageDraw.Draw(pl)
d.rectangle((0,0,pw,24),fill=(40,120,70,255))
d.text((pw/2,62),'PUERTO RICO',font=ImageFont.truetype(FB,36),fill=(30,60,120,255),anchor='mm')
d.text((pw/2,172),'BRB 512',font=ImageFont.truetype(FB,128),fill=(20,20,25,255),anchor='mm')
d.rectangle((0,252,pw,ph),fill=(25,25,28,255)); d.text((pw/2,284),'BRUBUS',font=ImageFont.truetype(FB,30),fill=(225,225,225,255),anchor='mm')
pl=np.array(pl).astype(np.float32); pl=np.dstack([pl[...,2],pl[...,1],pl[...,0],pl[...,3]])
M=cv2.getPerspectiveTransform(np.float32([[0,0],[pw,0],[pw,ph],[0,ph]]),img_q)
w=cv2.warpPerspective(pl,M,(r.shape[1],r.shape[0]),flags=cv2.INTER_AREA); a=w[...,3:4]/255
r=np.clip(r*(1-a)+w[...,:3]*np.linspace(0.92,0.8,r.shape[0])[:,None,None]*a,0,255).astype(np.uint8)
# BRUBUS script centred where E63S sat, laid on the same plane
e=chrome_emblem('BRUBUS',140,track=10); eh,ew=e.shape[:2]
cx,cy=to_plane(1338,740); W=250; Hh=W*eh/ew
r=place(r,e,to_img([(cx-W/2,cy-Hh/2),(cx+W/2,cy-Hh/2),(cx+W/2,cy+Hh/2),(cx-W/2,cy+Hh/2)]))
bx,by=to_plane(1557,716); D=80
r=put_disc(r,to_img([(bx-D/2,by-D/2),(bx+D/2,by-D/2),(bx+D/2,by+D/2),(bx-D/2,by+D/2)]))
r=put_disc(r,ell(784,998,22,33,-5))
cv2.imwrite('rear_v4.png',r)
prot_r=[to_img([(cx-W/2-10,cy-Hh/2-10),(cx+W/2+10,cy-Hh/2-10),(cx+W/2+10,cy+Hh/2+10),(cx-W/2-10,cy+Hh/2+10)]),
        to_img([(bx-D/2-8,by-D/2-8),(bx+D/2+8,by-D/2-8),(bx+D/2+8,by+D/2+8),(bx-D/2-8,by+D/2+8)]),
        [tuple(p) for p in img_q], ell(784,998,30,42,-5)]
# ---------- FRONT ----------
f=cv2.imread('/mnt/user-data/uploads/4f0781b1-image.jpg')
f=lama_boxes(f,[(500,855,528,885),(590,786,625,808),(560,836,604,874)],[(556,880,60,92,-14)],(600,840))
f=lama_boxes(f,[(1228,768,1268,808),(1220,840,1305,875)],[],(1260,820))
f=lama_boxes(f,[],[(1091,1027,25,33,11)],(1091,1027))
Qg=quad_from((556,880),(24,-1),(-10,40))
f=put_disc(f,Qg)
f=put_disc(f,ell(1091,1027,21,29,11))
W2,H2=720,380
mm=Image.new('L',(W2,H2),0); dr=ImageDraw.Draw(mm)
dr.text((W2/2,125),'7.3',font=ImageFont.truetype(FB,230),fill=255,anchor='mm')
fs=ImageFont.truetype(FB,104); x=W2/2-(sum(fs.getlength(ch) for ch in 'BRUBUS')+14*5)/2
for ch in 'BRUBUS': dr.text((x,310),ch,font=fs,fill=255,anchor='lm'); x+=fs.getlength(ch)+14
e=chrome_from_mask(np.array(mm).astype(np.float32)/255,160)
Qs=[(1219,848),(1266,835.3),(1266,860.5),(1219,873.2)]
f=place(f,e,Qs,shadow=(1,2))
cv2.imwrite('front_v4.png',f)
prot_f=[Qg,ell(1091,1027,30,38,11),[(1210,838),(1275,824),(1275,868),(1210,882)]]
import pickle; pickle.dump({'r':prot_r,'f':prot_f},open('prot_v4.pkl','wb'))
