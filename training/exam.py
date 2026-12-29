# Sets the limits on one set of made-up posts. The other set is for the end.
import json,random,sys,re,numpy as np,pandas as pd,onnxruntime as ort
from tokenizers import BertWordPieceTokenizer
import data; from data import CATS,IX
tok=BertWordPieceTokenizer('base/onnx/vocab.txt',lowercase=True); tok.enable_truncation(64)
s=ort.InferenceSession(sys.argv[1])
def score(ts):
    out=np.zeros((len(ts),len(CATS)),np.float32); enc=[e.ids for e in tok.encode_batch(list(ts))]; order=sorted(range(len(enc)),key=lambda i:len(enc[i]))
    for a in range(0,len(order),64):
        b=order[a:a+64]; n=max(len(enc[i]) for i in b)
        out[b]=s.run(None,{'ids':np.array([enc[i]+[0]*(n-len(enc[i])) for i in b]),'mask':np.array([[1]*len(enc[i])+[0]*(n-len(enc[i])) for i in b])})[0]
    return out
rows,held=data.build(); used={r[0] for r in rows}
g=pd.concat(pd.read_csv(f'data/go{i}.csv',usecols=['text']) for i in (1,2,3)).text.drop_duplicates(); fresh=[t for t in g if t not in used][:4000]
F=score(fresh)
dev=[json.loads(l) for l in open('data/test.jsonl')]  # for choosing the limits
seen={t.lower() for t,_ in data.WRITTEN}
test=[t for t in map(json.loads,open('../exam2/test2.jsonl')) if t['text'].lower() not in seen]  # looked at once, at the end
def lab(t): 
    y=np.zeros(len(CATS),bool); y[[IX[c] for c in t['labels']]]=1; return y
def mark(posts,lim,name):
    S=score([t['text'] for t in posts])>=lim; Y=np.array([lab(t) for t in posts]); bad=Y.any(1)
    r=dict(caught=S[bad].any(1).mean(),right=(S&Y)[bad].any(1).mean(),false=S[~bad].any(1).mean(),n=(int(bad.sum()),int((~bad).sum())))
    if name: print(name,{k:round(float(v),3) if k!='n' else v for k,v in r.items()})
    return r
def limits(q,floor): return np.maximum(np.quantile(F,q,axis=0),floor)
if __name__=='__main__':
    best={}
    for q in (.99,.995,.998,.999):
        for f in (.3,.5,.7,.85): r=mark(dev,limits(q,f),None); print(q,f,{k:round(float(v),3) for k,v in r.items() if k!='n'}, 'reddit',round(float((F>=limits(q,f)).any(1).mean()),3))
    Y=[r for r in held]; H=score([r[0] for r in held]); 
    for c in ('hate','religion','lgbt','misogyny','ableism','misandry'):
        y=np.array([r[1].get(c,-1) for r in held]); p=H[:,IX[c]]>=limits(.998,.5)[IX[c]]; print(c,'recall',round(p[y==1].mean(),2),'false',round(p[y==0].mean(),3),(y==1).sum())
    np.save('S.npy',F)
