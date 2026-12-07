import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.interpolate import splprep, splev
def smooth(pts,n=600):
    p=np.array(pts+[pts[0]],float); tck,_=splprep([p[:,0],p[:,1]],s=0,per=True); x,y=splev(np.linspace(0,1,n),tck); return list(zip(x,y))
BODY=[(120,175),(150,135),(210,120),(300,118),(370,95),(420,80),(470,95),(505,130),
 (540,165),(575,200),(592,232),(585,255),(560,262),(530,250),(505,240),(490,262),(482,300),
 (492,345),(500,382),(478,386),(462,350),(448,305),(430,292),(415,330),(420,380),(398,384),(388,335),
 (380,292),(300,290),(240,288),(215,320),(222,378),(200,382),(188,325),(185,290),
 (160,300),(150,345),(160,380),(138,382),(128,330),(122,270),(110,220)]
HORN1=[(540,170),(555,120),(585,85),(612,78),(590,98),(572,140),(560,180)]
HORN2=[(505,140),(500,95),(520,62),(545,52),(530,75),(522,110),(522,150)]
TAIL=[(125,180),(90,150),(65,100),(55,60),(40,40),(62,48),(80,95),(100,140),(130,165)]
def bull_mask(W=640,H=420):
    m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m); s=W/640
    for pts in (BODY,HORN1,HORN2,TAIL):
        d.polygon([(x*s,y*s) for x,y in smooth(pts)],fill=255)
    return m.filter(ImageFilter.GaussianBlur(1.0))
if __name__=='__main__':
    bull_mask().save('/home/claude/autos2/bull_test.png')
