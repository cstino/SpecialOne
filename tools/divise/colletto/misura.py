import numpy as np, cv2
from PIL import Image
K=4
SERIE={'busto':'originali/busto%d.png','base':'originali/base%d.png'}
def carica(n, serie='busto'):
    a=np.asarray(Image.open(SERIE[serie]%n).convert('RGBA')).astype(np.float32)
    r=a[...,0]; al=a[...,3]; b=(a[...,2]>127).astype(np.uint8)
    cnt,_=cv2.findContours(b,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    alto=[c for c in cnt if c[:,0,1].mean()<220]; c=max(alto,key=cv2.contourArea)
    buco=np.zeros_like(b); cv2.drawContours(buco,[c],-1,1,-1)
    return a,r,al,b,buco
if __name__=='__main__':
  for n in (1,3):
    a,r,al,b,buco=carica(n)
    print('busto',n,'altri pezzi del canale blu:',[ (int(c[:,0,0].mean()),int(c[:,0,1].mean()),int(cv2.contourArea(c))) for c in cv2.findContours(b,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0]][:6])
    H=cv2.resize(buco,None,fx=K,fy=K,interpolation=cv2.INTER_LINEAR); H=(cv2.GaussianBlur(H.astype(np.float32),(0,0),K*0.6)>0.5).astype(np.uint8)
    d=cv2.distanceTransform(1-H,cv2.DIST_L2,5)/K
    R=cv2.resize(r,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC); A=cv2.resize(al,None,fx=K,fy=K,interpolation=cv2.INTER_LINEAR)
    ys,xs=np.nonzero(H); cx,cy=xs.mean(),ys.mean()
    yy,xx=np.mgrid[0:H.shape[0],0:H.shape[1]]
    ang=np.degrees(np.arctan2(yy-cy,xx-cx))
    print('  centro buco',round(cx/K,1),round(cy/K,1))
    for nome,(a0,a1) in (('sotto-centro',(75,105)),('sotto-sx',(110,150)),('sotto-dx',(30,70)),('lato-sx',(150,180)),('lato-dx',(0,30))):
        m=(ang>=a0)&(ang<a1)&(A>250)&(H==0)&(d<32)
        qs=np.arange(1,30,0.5); prof=np.array([R[m&(d>=q)&(d<q+0.5)].mean() if (m&(d>=q)&(d<q+0.5)).sum()>30 else np.nan for q in qs])
        g=np.gradient(prof); ok=~np.isnan(g)&(qs>=9)&(qs<=26)
        if not ok.any(): print('  ',nome,'vuoto'); continue
        k=np.nanargmax(np.where(ok,np.abs(g),-1))
        print(f'  {nome:13} salto piu netto a {qs[k]:.1f} punti ({g[k]:+.1f}); profilo da 10 a 24:', ' '.join(f'{v:.0f}' for v in prof[18:48:2]))
