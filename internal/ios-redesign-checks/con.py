import sys,glob,json,re,numpy as np,collections
from PIL import Image
D=[d for f in (sys.argv[1:] or glob.glob('/tmp/ref/con/data-*.json')) for d in json.load(open(f))]
lin=np.where(np.arange(256)/255<=.04045,np.arange(256)/255/12.92,((np.arange(256)/255+.055)/1.055)**2.4)
def L(a):return .2126*np.interp(a[...,0],range(256),lin)+.7152*np.interp(a[...,1],range(256),lin)+.0722*np.interp(a[...,2],range(256),lin)
best={};n=0
for d in D:
    im=np.asarray(Image.open(d['f']).convert('RGB')).astype(float)
    for f in d['fg']:
        if f['dis']:continue
        x0,y0=max(0,int(f['x'])),max(0,int(f['y']));x1,y1=min(im.shape[1],int(f['x']+f['w'])+1),min(im.shape[0],int(f['y']+f['h'])+1)
        if x1-x0<2 or y1-y0<2:continue
        c=f['c'];m=[float(v) for v in re.findall(r'[\d.]+',c)]
        if c.startswith('color('):m=[v*255 for v in m[:3]]+m[3:]
        a=(m[3] if len(m)>3 else 1)*f['o'];px=im[y0:y1,x0:x1]
        t=np.array(m[:3])*a+px*(1-a);A,B=L(t),L(px);r=(np.maximum(A,B)+.05)/(np.minimum(A,B)+.05)
        v=float(np.percentile(r,1));need=3 if f['big'] else 4.5;n+=1
        k=(d['m']+' '+d['kind'],f['p'],f['k'],need)
        if k not in best or v<best[k][0]:best[k]=(v,d['s'],d['b'],f['n'],c)
print(n,'samples',collections.Counter(d['kind'] for d in D),'screenshots')
bad=0
for k,v in sorted(best.items()):
    fail=v[0]<k[3];bad+=fail
    if fail:print('FAIL',k,round(v[0],2),v[1:])
print('failing groups',bad,'of',len(best))
mm=collections.defaultdict(lambda:{})
for k,v in best.items():
    q=mm[k[0]];n='text' if k[3]==4.5 else 'icon/large'
    if n not in q or v[0]<q[n][0]:q[n]=(round(v[0],2),k[1],v[1],v[2],v[3])
for m,q in mm.items():print(m,q)
