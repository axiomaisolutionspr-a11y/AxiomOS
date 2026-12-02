"""AxiomAI Avatar Builder — gentle retouch ("un poco más joven"), OpenCV only.

Softens expression lines (dark mid-frequency detail: folds beside the mouth, marionette lines, under the
eyes, forehead) and evens the skin slightly. Eyes, brows, lips, teeth, nose tip and hair are protected by
masks in face coordinates (FX, FY, FS = face box from auto_avatar). Deterministic, so every mouth shape
and every live frame gets exactly the same look. Use only with the person's approval.
"""
import cv2
import numpy as np
def ell(shape, cx, cy, ax, ay, feather):
    m=np.zeros(shape[:2],np.float32); cv2.ellipse(m,(int(cx),int(cy)),(int(ax),int(ay)),0,0,360,1.0,-1)
    return cv2.GaussianBlur(m,(0,0),feather)
def retouch(img, FX, FY, FS, lines=1.0, smooth=0.5):
    """Softens expression lines (dark mid-frequency detail) around the mouth and under the eyes, and evens
    skin a little. Eyes, brows, lips, teeth and hair are protected by masks in face coordinates."""
    f=img.astype(np.float32)
    lab=cv2.cvtColor(img,cv2.COLOR_BGR2LAB).astype(np.float32); L=lab[...,0]
    face=ell(img.shape,FX+0.5*FS,FY+0.58*FS,0.45*FS,0.62*FS,FS*0.05)
    eyes=np.maximum(ell(img.shape,FX+0.31*FS,FY+0.38*FS,0.15*FS,0.08*FS,FS*0.03),ell(img.shape,FX+0.69*FS,FY+0.38*FS,0.15*FS,0.08*FS,FS*0.03))
    brows=np.zeros(img.shape[:2],np.float32); brows[int(FY+0.22*FS):int(FY+0.33*FS)]=1; brows[:int(FY+0.02*FS)]=1; brows=cv2.GaussianBlur(brows,(0,0),FS*0.03)
    lips=ell(img.shape,FX+0.5*FS,FY+0.80*FS,0.19*FS,0.11*FS,FS*0.025)
    nose=ell(img.shape,FX+0.5*FS,FY+0.55*FS,0.11*FS,0.09*FS,FS*0.02)
    keep=np.clip(eyes+brows+lips+0.6*nose,0,1)
    zone=face*(1-keep)
    # stronger where lines live: around the mouth (nasolabial / marionette) and under the eyes
    around=np.clip(ell(img.shape,FX+0.5*FS,FY+0.78*FS,0.40*FS,0.30*FS,FS*0.05)-lips,0,1)
    under=np.maximum(ell(img.shape,FX+0.31*FS,FY+0.50*FS,0.14*FS,0.06*FS,FS*0.03),ell(img.shape,FX+0.69*FS,FY+0.50*FS,0.14*FS,0.06*FS,FS*0.03))
    k_lines=np.clip(zone*(0.45+0.75*np.clip(around+under,0,1)),0,1)*lines
    s=max(1.0,FS*0.006); S=max(5.0,FS*0.045)
    mid=cv2.GaussianBlur(L,(0,0),s)-cv2.GaussianBlur(L,(0,0),S)   # band-pass: wrinkles and folds
    dark=np.minimum(mid,0)                                           # only the dark lines
    L2=L-dark*k_lines
    lab[...,0]=L2
    out=cv2.cvtColor(np.clip(lab,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR).astype(np.float32)
    sm=cv2.bilateralFilter(out.astype(np.uint8),0,22,max(3,FS*0.012)).astype(np.float32)
    out=out+(sm-out)*(zone*smooth)[...,None]
    return np.clip(out,0,255).astype(np.uint8)
