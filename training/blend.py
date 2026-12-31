# Averages two trained models. python blend.py old.pt new.pt out.pt
import sys, torch
a, b = (torch.load(p) for p in sys.argv[1:3])
torch.save({k: (a[k] + b[k]) / 2 if a[k].is_floating_point() else a[k] for k in a}, sys.argv[3])
