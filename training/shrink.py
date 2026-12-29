# Stores each weight in one byte instead of four, and turns it back when the model
# loads, so the sums are done in full and a text always gets the same score.
import onnx,numpy as np,sys
from onnx import numpy_helper as nh,helper as h
def shrink(src,out):
    m=onnx.load(src); g=m.graph; new=[]; keep=[]
    for t in g.initializer:
        a=nh.to_array(t)
        if a.dtype!=np.float32 or a.ndim!=2 or a.size<4096: keep.append(t); continue
        ax=0 if a.shape[0]>5000 else 1
        s=np.maximum(np.abs(a).max(1-ax,keepdims=True)/127,1e-9).astype(np.float32); q=np.clip(np.round(a/s),-127,127).astype(np.int8)
        keep+=[nh.from_array(q,t.name+'_q'),nh.from_array(s.reshape(-1),t.name+'_s')]
        new.append(h.make_node('DequantizeLinear',[t.name+'_q',t.name+'_s'],[t.name],axis=ax))
    del g.initializer[:]; g.initializer.extend(keep); nodes=new+list(g.node); del g.node[:]; g.node.extend(nodes); onnx.checker.check_model(m); onnx.save(m,out)
if __name__=='__main__': shrink(*sys.argv[1:3])
