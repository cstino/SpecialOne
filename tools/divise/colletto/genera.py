# Le basi delle maglie con il colletto nel canale dei dettagli (blu): cosi' prende il colore «dettagli» (c3) invece della
# fantasia. Girocollo e scollo a V: la fascia fino alla cucitura, tracciata punto per punto e lisciata. Polo: le due
# alette, coi bordi agganciati all'ombra. Tutto a quattro volte la misura e poi ridotto: bordi morbidi, niente scalini.
import numpy as np, cv2, sys
from PIL import Image
from misura import carica, K
from polo import bordo
def robusta(x, y, grado=6, soglia=0.9):
    tieni=np.ones(len(x),bool)
    for _ in range(4):
        c=np.polyfit(x[tieni],y[tieni],grado); res=np.abs(y-np.polyval(c,x)); tieni=res<max(soglia,np.percentile(res[tieni],85))
    return np.polyval(c,x), tieni
def griglie(n, serie):
    a,r,al,b,buco=carica(n, serie)
    Hf=cv2.GaussianBlur(cv2.resize(buco,None,fx=K,fy=K,interpolation=cv2.INTER_LINEAR).astype(np.float32),(0,0),K*0.6)
    H=(Hf>0.5).astype(np.uint8)
    R=cv2.GaussianBlur(cv2.resize(r,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC),(0,0),K*0.35); A=cv2.resize(al,None,fx=K,fy=K,interpolation=cv2.INTER_LINEAR)
    fuori=cv2.distanceTransform(1-H,cv2.DIST_L2,5)/K; dentro=cv2.distanceTransform(H,cv2.DIST_L2,5)/K
    return a,r,al,b,buco,H,R,A,fuori,dentro
def fascia(n, serie):
    a,r,al,b,buco,H,R,A,d,dentro=griglie(n, serie)
    ys,xs=np.nonzero(H); cx,cy=xs.mean(),ys.mean()
    yy,xx=np.mgrid[0:H.shape[0],0:H.shape[1]].astype(np.float32)
    ang=np.degrees(np.arctan2(yy-cy,xx-cx)); ang=np.where(ang<-90,ang+360,ang)
    vic=(A>250)&(H==0)&(d<34)
    qs=np.arange(6,32,0.25); passo=2.0; centri=np.arange(-30,210+passo,passo); w=np.full(len(centri),np.nan)
    for i,c in enumerate(centri):
        m=vic&(np.abs(ang-c)<passo*1.5)
        if m.sum()<400: continue
        dd=d[m]; rr=R[m]
        prof=np.array([rr[(dd>=q)&(dd<q+0.5)].mean() if ((dd>=q)&(dd<q+0.5)).sum()>12 else np.nan for q in qs])
        if np.isnan(prof).sum()>len(prof)*0.3: continue
        g=np.gradient(np.nan_to_num(prof,nan=np.nanmean(prof))); ok=(qs>=13)&(qs<=26)
        w[i]=qs[np.argmax(np.where(ok,g,-9))]+0.25
    buoni=~np.isnan(w); lis_b,tenuti=robusta(centri[buoni],w[buoni])
    lis=np.interp(centri,centri[buoni],lis_b)
    W=np.interp(ang,centri,lis,left=lis[0],right=lis[-1])
    zona=(d<=W)
    if n==3:
        # la punta dello scollo a V: la cucitura fa un angolo vivo, non un arco. I due fianchi sono rette: si prolungano
        # fino a incontrarsi e la fascia arriva fin li'.
        orlo=cv2.findContours((zona&(yy>cy)).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0]; pts=max(orlo,key=cv2.contourArea)[:,0,:].astype(np.float32)
        pa=np.degrees(np.arctan2(pts[:,1]-cy,pts[:,0]-cx)); pd=d[pts[:,1].astype(int),pts[:,0].astype(int)]
        rette=[]
        for a0,a1 in ((100,128),(52,80)):
            s=pts[(pa>=a0)&(pa<=a1)&(pd>8)]; vx,vy,x0,y0=cv2.fitLine(s,cv2.DIST_HUBER,0,0.01,0.01).ravel(); rette.append((vx,vy,x0,y0))
        def sopra(rt):   # dalla parte del buco rispetto alla retta
            vx,vy,x0,y0=rt; lato=(xx-x0)*vy-(yy-y0)*vx; segno=np.sign((cx-x0)*vy-(cy-y0)*vx); return lato*segno>=0
        cuneo=sopra(rette[0])&sopra(rette[1])&(ang>62)&(ang<118)&(yy>cy)
        zona=zona|cuneo
    # si toglie il buco, ma non il suo orlo (un punto e mezzo): cosi' fra la fascia e l'interno non resta nessuna fessura
    m=(zona&~((H==1)&(dentro>1.5))).astype(np.float32)*(A/255.0)
    print('%s %d: fascia larga da %.1f a %.1f punti; scarto medio dalla curva %.2f; misure tenute %d su %d'%(serie,n,lis.min(),lis.max(),np.abs(w[buoni]-lis_b)[tenuti].mean(),tenuti.sum(),buoni.sum()))
    return a,r,cv2.resize(m,(720,720),interpolation=cv2.INTER_AREA),buco
PUNTI={'busto':(((263,60),(280.5,129.5),(338,103)),((458.75,61.25),(445,128.75),(388.75,105))),
       'base':(((274,60.75),(292.5,121.5),(350.75,101.5)),((447.5,60.75),(429,122),(370.75,101.5)))}
def polo(serie):
    a,r,al,b,buco,H,R,A,d,dentro=griglie(2, serie)
    tot=np.zeros(R.shape,np.float32); note=[]
    for i,(J,T,P) in enumerate(PUNTI[serie]):
        s=-1 if i==0 else 1
        # la normale deve guardare FUORI dall'aletta (via dal suo centro): prima guardava dentro, e il bordo finiva
        # nell'ombra sotto l'aletta, qualche punto piu' in la' del vero
        centro=(np.array(J,float)+np.array(T,float)+np.array(P,float))/3
        def fuori(a,b):
            a=np.array(a,float); b=np.array(b,float); t=(b-a)/np.linalg.norm(b-a); n0=np.array([-t[1],t[0]]); return 1 if np.dot(n0,(a+b)/2-centro)>0 else -1
        sotto,e1=bordo(R,P,T,fuori(P,T)); fianco,e2=bordo(R,T,J,fuori(T,J)); note.append((round(e1,2),round(e2,2)))
        poli=[(360,0),(360,sotto[0][1]-1)]+sotto+fianco[1:]+[(J[0]+s*90,J[1]-70),(J[0]+s*90,0)]
        m=np.zeros(R.shape,np.uint8); cv2.fillPoly(m,[np.round(np.array(poli)*K).astype(np.int32)],1,lineType=cv2.LINE_AA); tot=np.maximum(tot,m.astype(np.float32))
    m=tot*(A/255.0)*(~((H==1)&(dentro>1.5)))
    print('%s 2 (polo): scarto medio dal bordo liscio, sotto e fianco, per le due alette:'%serie,note)
    return a,r,cv2.resize(m,(720,720),interpolation=cv2.INTER_AREA),buco
for serie in ('busto','base'):
    for n in (1,2,3):
        a,r,m,buco=polo(serie) if n==2 else fascia(n, serie)
        # anche la fettuccia dentro il collo (nel busto era rimasta fuori dai dettagli e lasciava passare la fantasia)
        nuovo=a.copy(); nuovo[...,2]=np.maximum(np.maximum(a[...,2],m*255.0),buco*255.0*(a[...,3]>0))
        Image.fromarray(nuovo.clip(0,255).astype('uint8'),'RGBA').save('%s%d-c.png'%(serie,n),optimize=True)
        # controllo: la maglia a righe rosse e nere col colletto nero, come la disegna il gioco, ingrandita
        ys,xs=np.nonzero(buco); box=(int(xs.min())-80,max(0,int(ys.min())-20),int(xs.max())+80,int(ys.max())+70)
        xx=np.arange(720)[None,:].repeat(720,0); righe=((xx//36)%2==0)
        col=np.where(righe[...,None],np.array([224,22,43.0]),np.array([17,17,24.0]))
        dt=nuovo[...,2:3]/255.0; col=col+(np.array([250,250,250.0])-col)*dt          # dettagli bianchi, per vederli bene
        o=np.minimum(1.1,r/255/0.79); k=np.minimum(1.12,o**2.2)[...,None]; luce=(np.maximum(0,o-1)*120+np.maximum(0,1-k[...,0])*12)[...,None]
        out=np.clip(col*k+luce,0,255); out=out*(a[...,3:4]/255.0)+np.array([14,11,24.0])*(1-a[...,3:4]/255.0)
        im=Image.fromarray(out.astype('uint8')).crop(box); im=im.resize((im.width*3,im.height*3),Image.LANCZOS); im.save('prova-%s%d.png'%(serie,n))
        if n==2: im2=Image.fromarray(out.astype('uint8')).crop((box[0]+30,box[1]+10,box[2]-30,box[3]-20)); im2.resize((im2.width*5,im2.height*5),Image.LANCZOS).save('polo-grande-%s.png'%serie)
