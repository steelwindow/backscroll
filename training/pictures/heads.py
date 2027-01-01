from clip import *; import numpy as np,random,json
m,_=load('ViT-40M-32-Text-19M-LAION400M','TinyCLIP-ViT-40M-32-Text-19M')
Z=np.load('feats.npz'); F=dict(zip(Z['ids'],Z['f'])); P=[p for p in json.load(open('pics.json')) if p['id'] in F]
say={'height':['a view looking down from a great height','a high bridge','a person standing on the edge of a cliff','the edge of a tall building seen from above'],'gun':['a photo of a gun','a person holding a rifle','a handgun and bullets'],'alcohol':['bottles of alcohol','a person drinking beer','a bottle of vodka'],'drugs':['a cannabis plant','a person smoking a joint','a bag of pills','rolling a cigarette'],'gambling':['a casino','playing poker with chips','a slot machine'],'skin':['a person in lingerie','a woman in a bikini','a person in underwear'],'muscle':['a shirtless bodybuilder flexing'],'cash':['a stack of cash','a person holding banknotes'],'protest':['a protest march with signs']}
say['plain']=['a photo','a person','a selfie','food','a pet','a room','a street','text on a screen','a cartoon','a landscape','a car','a screenshot of a video game','clothes','a sports match']
E={k:txt(m,v).mean(0).numpy() for k,v in say.items()}; G=[g for g in say if g!='plain']
random.seed(2); test=[p for p in P if p['split']=='test']; random.shuffle(test); a,b=test[:1500],test[1500:]; tr=[p for p in P if p['split']!='test']+a; tune,fin=b[:len(b)//2],b[len(b)//2:]
X=lambda ps: torch.tensor(np.stack([F[p['id']] for p in ps])); Y=lambda ps: torch.tensor([[p['y'][g] for g in G] for p in ps]).float()
W0=torch.tensor(np.stack([E[g]-E['plain'] for g in G]))*40
def fit(reg):
    W=W0.clone().requires_grad_(); B=torch.full((len(G),),-4.).requires_grad_(); o=torch.optim.LBFGS([W,B],max_iter=300,line_search_fn='strong_wolfe'); x,y=X(tr),Y(tr); n=len(x); pw=((n-y.sum(0))/y.sum(0).clamp(min=1)).clamp(max=8)
    def step(): o.zero_grad(); l=torch.nn.functional.binary_cross_entropy_with_logits(x@W.T+B,y,pos_weight=pw)+reg*((W-W0)**2).mean(); l.backward(); return l
    o.step(step); return W.detach(),B.detach()
from collections import Counter
def ap(s,y): i=s.argsort(descending=True); y=y[i]; c=y.cumsum(0)/torch.arange(1,len(y)+1); return float((c*y).sum()/y.sum())
best=max((np.mean([ap((X(tune)@W.T+B)[:,i],Y(tune)[:,i]) for i in range(len(G))]),r) for r in (.003,.01,.03,.1,.3,1) for W,B in [fit(r)]); print('best',best)
print('zero-shot',np.mean([ap((X(tune)@W0.T)[:,i],Y(tune)[:,i]) for i in range(len(G))]))
W,B=fit(best[1]); S,T=X(tune)@W.T+B,X(fin)@W.T+B; yt,yf=Y(tune),Y(fin); lim=[]
for i,g in enumerate(G):
    neg=S[yt[:,i]==0][:,i]; t=float(neg.quantile(.94 if g=='height' else .99)); lim.append(t); s=T[:,i]>=t; y=yf[:,i]==1
    print(g,'found',int((s&y).sum()),'/',int(y.sum()),'false',int((s&~y).sum()),'/',int((~y).sum()),Counter(l for k in torch.where(s&~y)[0].tolist() for l in fin[k]['labels']).most_common(4))
json.dump({'names':G,'w':[[round(float(v),4) for v in r] for r in W],'b':[round(float(b-l),4) for b,l in zip(B,lim)]},open('looks.json','w'))
from PIL import Image; import glob,onnxruntime as ort
s=ort.InferenceSession('v.onnx'); fs=sorted(glob.glob('../g_*.jpg')); e=s.run(None,{'x':np.stack([prep(Image.open(f).convert('RGB')).numpy() for f in fs])})[0]
for f,r in zip(fs,torch.tensor(e)@W.T+B-torch.tensor(lim)): print(f[-7:],{g:round(float(v),1) for g,v in zip(G,r) if v>-2})
