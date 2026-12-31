# Gathers the codeword files into extension/src/codes.js. python codes.py out.js a.jsonl b.jsonl ...
import sys, json, re, collections
out, files = sys.argv[1], sys.argv[2:]
seen, codes = {}, collections.defaultdict(list)
for f in files:
    for line in open(f):
        if not line.strip(): continue
        c = json.loads(line); term = c['term'].strip()
        letters = re.sub(r'[^A-Za-z]', '', term)
        # Short ones are too common to stand alone.
        weight = 2 if c['strength'] == 'strong' and not (0 < len(letters) < 3 and not re.search(r'\d', term)) else 1
        key = (c['id'], term if term.isupper() else term.lower())
        if key in seen: continue
        seen[key] = 1; codes[c['id']].append([term, weight, c['means'].strip().rstrip('.')])
with open(out, 'w') as o:
    o.write("// Codewords and what they mean: [word, 2 if enough alone or 1 if it's only a hint, meaning].\n// Written with a language model's help. Made by training/codes.py.\nexport const CODES = {\n")
    for k in sorted(codes):
        o.write(f"  {k}: [\n" + ''.join('    ' + json.dumps(x, ensure_ascii=False) + ',\n' for x in codes[k]) + "  ],\n")
    o.write("};\n")
print({k: len(v) for k, v in codes.items()}, sum(map(len, codes.values())))
