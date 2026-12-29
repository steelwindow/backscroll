import onnx,torch,json,numpy as np
from onnx import numpy_helper
from transformers import BertConfig,BertModel
class Net(torch.nn.Module):
    def __init__(s,n):
        super().__init__(); c=json.load(open('base/onnx/config.json'))
        s.bert=BertModel(BertConfig(**{k:v for k,v in c.items() if k in('vocab_size','hidden_size','num_hidden_layers','num_attention_heads','intermediate_size','max_position_embeddings','type_vocab_size','layer_norm_eps')}),add_pooling_layer=False,)
        s.bert.config._attn_implementation='eager'; s.head=torch.nn.Linear(c['hidden_size'],n); s.drop=torch.nn.Dropout(.1)
    def forward(s,ids,mask):
        h=s.bert(input_ids=ids,attention_mask=mask,token_type_ids=torch.zeros_like(ids)).last_hidden_state
        m=mask.unsqueeze(-1).float(); return s.head(s.drop((h*m).sum(1)/m.sum(1).clamp(min=1)))
def load_base(net):
    g=onnx.load('base/onnx/model.onnx').graph; init={i.name:numpy_helper.to_array(i) for i in g.initializer}
    sd=net.bert.state_dict(); used=0; mats=iter([init[i] for n in g.node if n.op_type=='MatMul' for i in n.input if i in init and init[i].ndim==2])
    named={k.split('bert.')[-1].replace('model.',''):v for k,v in init.items()}
    for k in sd:
        if k in named and named[k].shape==tuple(sd[k].shape): sd[k]=torch.tensor(np.array(named[k])); used+=1
        elif k.endswith('.weight') and sd[k].ndim==2: 
            m=next(mats).T; assert m.shape==tuple(sd[k].shape),k; sd[k]=torch.tensor(m.copy()); used+=1
        else: print('missing',k,sd[k].shape)
    net.bert.load_state_dict(sd); print('loaded',used,'of',len(sd))
