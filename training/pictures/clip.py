import torch,json,open_clip,sys
from PIL import Image
from torchvision import transforms as T
torch.set_num_threads(4)
def load(name,cfg):
    c=json.load(open(f'tc/src/open_clip/model_configs/{cfg}.json'))
    c['vision_cfg'].pop('mask_image',None); c['text_cfg'].pop('mask_text',None)
    sd=torch.load(name+'.pt',map_location='cpu',weights_only=False); sd=sd.get('state_dict',sd); sd={k.removeprefix('module.'):v.float() for k,v in sd.items()}
    fix={}
    for k,v in sd.items():
        k=k.replace('_image_encoder.module.','').replace('_text_encoder.module.','').replace('_image_encoder.','').replace('_text_encoder.','').replace('_logit_scale.module.','').replace('_logit_scale.','')
        fix[k]=v
    from open_clip.model import CLIP,CLIPVisionCfg,CLIPTextCfg
    m=CLIP(embed_dim=c['embed_dim'],vision_cfg=c['vision_cfg'],text_cfg=c['text_cfg'],quick_gelu=c.get('quick_gelu',False))
    r=m.load_state_dict(fix,strict=False); print(name,'missing',r.missing_keys[:5],'extra',r.unexpected_keys[:5]); return m.eval(),c
MEAN,STD=(0.48145466,0.4578275,0.40821073),(0.26862954,0.26130258,0.27577711)
# the whole picture squashed into a square, so nothing at the edges is lost
prep=T.Compose([T.Resize((224,224),T.InterpolationMode.BICUBIC,antialias=True),T.ToTensor(),T.Normalize(MEAN,STD)])
tok=open_clip.tokenize if hasattr(open_clip,'tokenize') else open_clip.get_tokenizer('ViT-B-32')
def img(m,ims):
    with torch.no_grad(): e=m.encode_image(torch.stack([prep(i.convert('RGB')) for i in ims])); return e/e.norm(dim=-1,keepdim=True)
def txt(m,ts):
    with torch.no_grad(): e=m.encode_text(tok(ts)); return e/e.norm(dim=-1,keepdim=True)
