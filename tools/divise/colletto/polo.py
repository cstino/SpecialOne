import numpy as np, cv2
from PIL import Image
from misura import carica, K
def bordo(R, a, b, verso, cerca=7.0, passo=0.5):
    """Da a a b (punti dell'immagine): per ogni passo cerca lungo la normale (verso = +1/-1 sceglie il lato esterno)
    il punto in cui la luce cala di piu' andando verso l'esterno: e' il bordo dell'aletta. Poi liscia la linea."""
    a=np.array(a,float); b=np.array(b,float); L=np.linalg.norm(b-a); t=(b-a)/L; nrm=np.array([-t[1],t[0]])*verso
    ss=np.arange(0,L+passo,passo); off=[]
    us=np.arange(-cerca,cerca+0.01,0.25)
    for s in ss:
        p=a+t*s; pts=p[None,:]+us[:,None]*nrm[None,:]
        v=cv2.remap(R,(pts[:,0]*K).astype(np.float32).reshape(-1,1),(pts[:,1]*K).astype(np.float32).reshape(-1,1),cv2.INTER_LINEAR).ravel()
        g=np.gradient(v); k=int(np.argmin(g))
        # Il bordo vero dell'aletta e' dove la luce COMINCIA a calare, non a meta' del calo: quello che viene dopo e'
        # l'ombra che l'aletta fa sulla maglia, e deve restare della maglia. Si torna indietro, verso l'aletta, finche'
        # la luce non e' di nuovo quella piena dell'aletta (meno un decimo del salto).
        piena=np.max(v[max(0,k-28):max(1,k)]); fondo=v[k:min(len(v),k+10)].min(); soglia=piena-0.04*(piena-fondo)
        while k>0 and v[k]<soglia: k-=1
        off.append(us[k])
    off=np.array(off)
    med=np.array([np.median(off[max(0,i-6):i+7]) for i in range(len(off))])
    # una retta o una curva dolce: polinomio di secondo grado sugli scostamenti (robusto: due giri togliendo gli scarti)
    x=ss; keep=np.ones(len(x),bool)
    for _ in range(2):
        c=np.polyfit(x[keep],med[keep],2); res=np.abs(med-np.polyval(c,x)); keep=res<max(0.6,np.percentile(res,80))
    fit=np.polyval(c,x)
    return [tuple(a+t*s+nrm*o) for s,o in zip(ss,fit)], float(np.abs(off-fit).mean())
def polo(vedi=True):
    a,r,al,b,buco=carica(2)
    R=cv2.GaussianBlur(cv2.resize(r,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC),(0,0),K*0.4)
    A=cv2.resize(al,None,fx=K,fy=K,interpolation=cv2.INTER_LINEAR)
    H=cv2.resize(buco,None,fx=K,fy=K,interpolation=cv2.INTER_LINEAR); H=(cv2.GaussianBlur(H.astype(np.float32),(0,0),K*0.6)>0.5)
    tot=np.zeros(R.shape,np.float32); note=[]
    for lato,J,T,P in (('sx',(263,60),(280.5,129.5),(338,103)),('dx',(458.75,61.25),(445,128.75),(388.75,105))):
        s=-1 if lato=='sx' else 1
        # sotto: da P (verso il centro) alla punta T; fianco: dalla punta T su fino a J. L'esterno e' sotto / verso la spalla
        sotto,e1=bordo(R,P,T, +1 if lato=='sx' else -1)
        fianco,e2=bordo(R,T,J, +1 if lato=='sx' else -1)
        punta=np.array(sotto[-1]); note.append((lato,round(e1,2),round(e2,2)))
        cx=360
        poli=[(cx-s*0,0),(cx,sotto[0][1]-1)]+sotto+fianco[1:]+[(J[0]+s*90,J[1]-70),(J[0]+s*90,0)]
        m=np.zeros(R.shape,np.uint8); cv2.fillPoly(m,[np.round(np.array(poli)*K).astype(np.int32)],1,lineType=cv2.LINE_AA)
        tot=np.maximum(tot,m.astype(np.float32))
    tot=tot*(A/255.0)*(~H)
    maschera=cv2.resize(tot,(720,720),interpolation=cv2.INTER_AREA)
    print('polo: scarto medio dei punti dal bordo liscio (sotto, fianco):',note)
    if vedi:
        box=(215,15,505,225); base=np.clip((r-150)*2.6,0,255); rgb=np.dstack([base,base,base])
        rgb[...,0]=np.clip(rgb[...,0]*(1-maschera*0.55)+255*maschera*0.55,0,255); rgb[...,1]*=(1-maschera*0.45); rgb[...,2]*=(1-maschera*0.45)
        im=Image.fromarray(rgb.astype('uint8')).crop(box); im=im.resize((im.width*4,im.height*4),Image.LANCZOS); im.save('polo.png')
    return maschera
if __name__=='__main__': np.save('fascia2.npy', polo())
