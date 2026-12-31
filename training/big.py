# 30,000 examples that match each category, and about as many harmless ones as it takes to balance them.
import sys,random,re,json,glob,collections
import data; from data import *
PER=30000
def disguise(t):
    SW={'o':'0','i':'1','e':'3','a':'@','s':'$'}
    w=t.split(); k=[i for i,x in enumerate(w) if len(x)>3]
    for i in random.sample(k,min(len(k),2)):
        x=w[i]; j=random.randrange(1,len(x)); r=random.random()
        w[i]=x[:j]+'.'+x[j:] if r<.3 else x[:j]+x[j+1:] if r<.55 else ''.join(SW.get(c,c) if random.random()<.6 else c for c in x)
    return ' '.join(w)
def marks(L):
    y=dict.fromkeys(CATS,0)
    for a,b in PAIRS:
        if a in L and b not in L: y.pop(b,None)
        if b in L and a not in L: y.pop(a,None)
    for c in L: y[c]=1
    return y
def big():
    rows,held=build(copies=3)
    OK=[t for t,L in WRITTEN if not L]
    CODES=collections.defaultdict(list)
    for f in glob.glob('../codes/*.jsonl'):
        for l in open(f):
            c=json.loads(l)
            if c['strength']=='strong' and len(re.sub(r'\W','',c['term']))>4: CODES[c['id']].append(c['term'])
    short=[t for t in OK if len(t.split())<14]
    have=collections.Counter(c for _,y,_ in rows for c,v in y.items() if v==1)
    for c in CATS:
        mine=[x for x in WRITTEN if c in x[1]]; seeds=SEEDS[c]; seen=set(); tries=0
        while have[c]<PER and tries<PER*3:
            tries+=1; r=random.random(); L={c}
            if r<.62: t,L=random.choice(mine); t=dress(t,random.choice(OK))
            elif r<.74: t,L=random.choice(mine); t=disguise(t)
            elif r<.84:   # two people saying it, as in comments
                (a,L1),(b,L2)=random.sample(mine,2); L=L1|L2; t=' '.join([a,b]) if len((a+b).split())<34 else a
            elif r<.92 or not CODES[c]: t=dress(expand(random.choice(seeds)),random.choice(OK))
            else: t=random.choice([f'{random.choice(CODES[c])} {random.choice(END)}',f'{random.choice(LEAD)} {random.choice(CODES[c])}',f'{random.choice(short)} {random.choice(CODES[c])}',f'#{random.choice(CODES[c]).replace(" ","").strip("#")} {random.choice(short)}']).strip()
            if t in seen: continue
            seen.add(t); rows.append((t,marks(L),'match'))
            for x in L: have[x]+=1
    # harmless: the same dressing up, so that dressing up means nothing
    spare=[r[0] for r in rows if r[2]=='go']
    seen=set()
    while len(seen)<330000:
        r=random.random()
        t=dress(random.choice(OK),random.choice(OK)) if r<.6 else disguise(random.choice(OK)) if r<.7 else ' '.join(random.sample(short,2)) if r<.8 else dress(random.choice(spare))
        if t not in seen: seen.add(t); rows.append((t,dict.fromkeys(CATS,0),'harmless'))
    random.shuffle(rows); return rows,held,have
if __name__=='__main__':
    r,h,have=big(); print(len(r),collections.Counter(x[2] for x in r)); print(dict(have)); print('unique lines per category',{c:sum(c in L for _,L in WRITTEN) for c in CATS})
