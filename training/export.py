# Turns the trained model into the small file the extension ships.
import torch,sys,json,shutil,os
from data import CATS; from net import Net
class Out(torch.nn.Module):
    def __init__(s,n): super().__init__(); s.n=n
    def forward(s,ids,mask): return torch.sigmoid(s.n(ids,mask))
def main(src,out):
    n=Net(len(CATS)); n.load_state_dict(torch.load(src)); n.eval()
    ids=torch.randint(5,900,(2,16)); m=torch.ones_like(ids)
    torch.onnx.export(Out(n),(ids,m),'full.onnx',input_names=['ids','mask'],output_names=['scores'],dynamic_axes={'ids':{0:'b',1:'t'},'mask':{0:'b',1:'t'},'scores':{0:'b'}},opset_version=17,dynamo=False)
    from shrink import shrink; shrink('full.onnx',out)
    print(os.path.getsize('full.onnx')>>20,'MB ->',os.path.getsize(out)>>20,'MB')
main(*sys.argv[1:3])
