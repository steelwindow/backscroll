import torch,random,time,sys,numpy as np
from tokenizers import BertWordPieceTokenizer
from data import build,CATS,IX; from net import Net,load_base
torch.manual_seed(7); torch.set_num_threads(4)
EPOCHS=float(sys.argv[1]); OUT=sys.argv[2]
tok=BertWordPieceTokenizer('base/onnx/vocab.txt',lowercase=True); tok.enable_truncation(64)
rows,held=__import__('big').big()[:2] if 'big' in sys.argv else build()
def enc(ts): return [e.ids for e in tok.encode_batch([t for t in ts])]
X=enc([r[0] for r in rows]); Y=np.full((len(rows),len(CATS)),-1,np.float32)
for i,(_,y,_) in enumerate(rows):
    for c,v in y.items(): Y[i,IX[c]]=v
net=Net(len(CATS)); load_base(net); torch.nn.init.constant_(net.head.bias,-3)
if len(sys.argv)>3: net.load_state_dict(torch.load(sys.argv[3]))  # carry on from an earlier one
LR=8e-5 if len(sys.argv)<4 else 4e-5; BS=64; steps=int(len(X)/BS*EPOCHS)
opt=torch.optim.AdamW([{'params':net.bert.parameters(),'lr':8e-5},{'params':net.head.parameters(),'lr':3e-3}],weight_decay=.01)
sch=torch.optim.lr_scheduler.OneCycleLR(opt,[LR,3e-3 if LR==8e-5 else 5e-4],total_steps=steps+1,pct_start=.1)
def batches():
    while 1:
        ix=list(range(len(X))); random.shuffle(ix)
        for a in range(0,len(ix),BS*40):   # similar lengths together, so less padding
            ch=sorted(ix[a:a+BS*40],key=lambda i:len(X[i])); bs=[ch[j:j+BS] for j in range(0,len(ch),BS)]; random.shuffle(bs); yield from bs
def pad(b):
    n=max(map(len,b)); return torch.tensor([x+[0]*(n-len(x)) for x in b]),torch.tensor([[1]*len(x)+[0]*(n-len(x)) for x in b])
t=time.time(); run=0
for s,b in zip(range(steps),batches()):
    ids,m=pad([X[i] for i in b]); y=torch.tensor(Y[b]); net.train()
    l=torch.nn.functional.binary_cross_entropy_with_logits(net(ids,m),y.clamp(min=0),reduction='none',pos_weight=torch.tensor(3.))
    k=(y>=0).float(); loss=(l*k).sum()/k.sum()*10
    opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(),1.); opt.step(); sch.step(); run=.98*run+.02*loss.item() if s else loss.item()
    if 'big' in sys.argv and s and s%4000==0: torch.save(net.state_dict(),OUT.replace('.pt',f'-{s}.pt'))
    if s%50==0: print(s,steps,round(run,4),round(time.time()-t),flush=True)
torch.save(net.state_dict(),OUT); print('saved')
