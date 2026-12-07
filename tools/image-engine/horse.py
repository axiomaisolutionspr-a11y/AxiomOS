import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.interpolate import splprep, splev
def smooth(pts,n=800):
    p=np.array(pts+[pts[0]],float); tck,_=splprep([p[:,0],p[:,1]],s=0,per=True); x,y=splev(np.linspace(0,1,n),tck); return list(zip(x,y))
# Original rearing-horse silhouette (AxiomAI design), 400x520 canvas
BODY=[(120,500),(130,440),(140,390),(125,360),(130,300),(150,250),(190,215),(240,170),(250,135),(256,105),
 (262,82),(262,58),(274,72),(290,74),(312,88),(334,106),(352,124),(358,140),(348,152),(330,150),(312,142),(296,152),
 (298,180),(318,206),(348,196),(372,182),(388,192),(384,222),(370,236),(360,226),(370,210),(350,215),(332,232),
 (338,250),(352,268),(350,284),(332,278),(316,258),(292,266),(242,290),(216,322),(206,360),(202,410),(198,452),
 (208,500),(186,506),(176,455),(176,410),(168,440),(150,500),(146,508),(118,508)]
TAIL=[(132,285),(95,252),(70,205),(72,160),(90,200),(112,240),(140,262)]
MANE=[(246,165),(236,140),(245,110),(256,90),(262,120),(256,150)]
def horse_mask(W=400,H=520):
    m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m); s=W/400
    for pts in (BODY,TAIL,MANE): d.polygon([(x*s,y*s) for x,y in smooth(pts)],fill=255)
    return m.filter(ImageFilter.GaussianBlur(1.0))
if __name__=='__main__': horse_mask().save('/home/claude/autos2/horse_test.png')
