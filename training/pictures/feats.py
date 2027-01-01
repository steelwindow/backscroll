from clip import *; import json,sys,os,io,time,numpy as np
from concurrent.futures import ThreadPoolExecutor
m,c=load('ViT-40M-32-Text-19M-LAION400M','TinyCLIP-ViT-40M-32-Text-19M')
class V(torch.nn.Module):
    def __init__(s): super().__init__(); s.v=m.visual
    def forward(s,x): e=s.v(x); return e/e.norm(dim=-1,keepdim=True)
if not os.path.exists('v.onnx'):
    torch.onnx.export(V().eval(),torch.randn(2,3,224,224),'full.onnx',input_names=['x'],output_names=['e'],dynamic_axes={'x':{0:'b'},'e':{0:'b'}},opset_version=17,dynamo=False)
    from onnxruntime.quantization import quantize_dynamic,QuantType
    quantize_dynamic('full.onnx','v.onnx',weight_type=QuantType.QUInt8,op_types_to_quantize=['MatMul','Gemm'],per_channel=True)
    print(os.path.getsize('full.onnx')>>20,os.path.getsize('v.onnx')>>20,'MB')
import onnxruntime as ort; S=ort.InferenceSession('v.onnx')
P=json.load(open('pics.json')); 
def one(i):
    try: return prep(Image.open(f'im/{i}.jpg').convert('RGB')).numpy()
    except Exception as e: return None
out={}; t=time.time()
with ThreadPoolExecutor(4) as ex:
    for a in range(0,len(P),64):
        b=P[a:a+64]; xs=list(ex.map(one,[p['id'] for p in b])); k=[(p,x) for p,x in zip(b,xs) if x is not None]
        e=S.run(None,{'x':np.stack([x for _,x in k])})[0]
        if a==0:
            with torch.no_grad(): r=V()(torch.tensor(np.stack([x for _,x in k]))).numpy(); print('small vs full',(r*e).sum(-1).mean(),(r*e).sum(-1).min())
        for (p,_),v in zip(k,e): out[p['id']]=v
print(len(out),time.time()-t); np.savez('feats.npz',ids=list(out),f=np.stack(list(out.values())))
