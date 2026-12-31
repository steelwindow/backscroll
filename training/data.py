import re,json,random,collections,pandas as pd
random.seed(7)
CATS=[];SEEDS=collections.defaultdict(list);cur=None
for l in open('seeds.txt'):
    l=l.rstrip('\n')
    if not l or l.startswith('#'): continue
    m=re.fullmatch(r'\[(\w+)\]',l)
    if m: cur=m[1]; CATS.append(cur) if cur!='ok' else None
    else: SEEDS[cur].append(l)
MORE=collections.defaultdict(list)
for l in open('more.txt'):
    l=l.rstrip('\n'); m=re.fullmatch(r'\[(\w+)\]',l)
    if m: cur=m[1]
    elif l: MORE[cur].append(l)
WRITTEN=[]  # one post, its labels
import glob
for f in ['more.txt']+sorted(glob.glob('w/*.txt')):
    cur=None
    for l in open(f):
        l=l.strip(); m=re.fullmatch(r'\[(\w+)\]',l)
        if m: cur=m[1]; continue
        if not l or not cur: continue
        t,_,x=l.partition('|||'); labs={cur}|{c.strip() for c in x.split(',') if c.strip()}
        WRITTEN.append((t.strip(),labs-{'ok'}))
CATS.sort()
squash=lambda t: re.sub(r'\W+',' ',t.lower()).strip()
TESTS={squash(json.loads(l)['text']) for f in ('../exam2/test2.jsonl','../exam3/comments.jsonl') for l in open(f)}
WRITTEN=[x for x in WRITTEN if squash(x[0]) not in TESTS]  # nothing it'll be tested on
WRITTEN=[(t,{c for c in L if c in CATS}) for t,L in WRITTEN]
IX={c:i for i,c in enumerate(CATS)}
IN=re.compile(r'\{([^{}]*)\}')
def expand(s):
    while (m:=IN.search(s)): s=s[:m.start()]+random.choice(m[1].split('|'))+s[m.end():]
    return re.sub(r'\s+',' ',s).strip()
TAGS='#fyp #foryou #viral #edit #trending #xyzbca #relatable #real #funny #capcut #jamaica #blowthisup'.split()
LEAD=['pov:','me when','no cause','bro','ngl','lmao','when','','','','','','story time:','not me','yall','fr','listen','honestly','today']
END=['fr','lol','😂','💀','no cap','ong','😭','🔥','','','','','','','ngl','😅','!!','...']
def halfread(s):
    # what's left when words are read off a busy video
    w=[x for x in s.split() if random.random()>.15]; return ' '.join(w) if len(w)>2 else s
def typo(s):
    if len(s)<12: return s
    i=random.randrange(1,len(s)-2); r=random.random()
    return s[:i]+s[i+1:] if r<.4 else s[:i]+s[i+1]+s[i]+s[i+2:] if r<.8 else s[:i]+s[i]+s[i:]
def dress(s,benign=None):
    if random.random()<.35: s=(random.choice(LEAD)+' '+s).strip()
    if random.random()<.35: s=(s+' '+random.choice(END)).strip()
    if benign and random.random()<.25: s=random.choice([s+'. '+benign, benign+'. '+s])
    if random.random()<.3: s+=' '+' '.join(random.sample(TAGS,random.randint(1,3)))
    if random.random()<.15: s=typo(s)
    if random.random()<.12: s=halfread(s)
    r=random.random()
    if r<.12: s=s.upper()
    elif r<.35: s=s[:1].upper()+s[1:]
    return s
# overlaps that a one-label example can't rule out
PAIRS=[('hate','religion'),('toxic','misogyny'),('looksmax','misogyny'),('looksmax','toxic'),('underage','drinking'),('gangs','threats'),('gangs','weapons'),('threats','weapons'),('terror','threats'),('terror','hate'),('hostile','politics'),('visafraud','dishonest'),('overstay','illegalwork'),('drinking','driving'),('theft','dishonest'),('hacking','theft'),('bullying','ableism'),('bullying','leaks'),('sexual','misogyny'),('conspiracy','religion'),('conspiracy','politics'),('hate','politics'),('hate','hostile'),('misogyny','threats'),('lgbt','threats'),('lgbt','religion')]
def build(per_cat=200,n_ok=2500,n_go=30000,copies=6,test=False):
    rows=[]  # text, {cat: 0/1} ; missing = unknown
    none=dict.fromkeys(CATS,0)
    ok=lambda: random.choice(MORE['ok']) if random.random()<.6 else expand(random.choice(SEEDS['ok']))
    for c in CATS:
        seen=set()
        for k in range(per_cat*3):
            if len(seen)>=per_cat: break
            s=dress(expand(random.choice(SEEDS[c])),ok())
            if s in seen: continue
            seen.add(s); y=dict(none); y[c]=1
            for a,b in PAIRS:
                if c==a: y.pop(b,None)
                if c==b: y.pop(a,None)
            y[c]=1; rows.append((s,y,'seed'))
    for _ in range(n_ok): rows.append((dress(ok(),ok()),dict(none),'ok'))
    for t,L in WRITTEN:
        for k in range(copies):
            y=dict(none)
            for a,b in PAIRS:
                if a in L and b not in L: y.pop(b,None)
                if b in L and a not in L: y.pop(a,None)
            for c in L: y[c]=1
            rows.append((t if k==0 else dress(t,ok()),y,'written'))
    FAM=['hate','religion','lgbt','misogyny','misandry','ableism','hostile']
    MAP={'wom':'misogyny','jew':'religion','mus':'religion','trans':'lgbt','gay':'lgbt','bis':'lgbt','gendermin':'lgbt','dis':'ableism'}
    RACE={'bla','immig','ref','asi','arab','non.white','indig','trav','mixed.race','for','african','hispanic','asylum','eastern.europe','ethnic.minority','hitler','nazis'}
    d=pd.read_csv('data/dyna.csv',encoding='utf-8',encoding_errors='replace')
    held=[]
    for t,l,ty,tg,sp in zip(d.text,d.label,d.type,d.target,d.split):
        t=str(t)[:400]
        if l=='nothate': y=dict(none); y.pop('politics'); y.pop('sexual')
        else:
            y={}; toks=re.split(r'[,\s]+',str(tg))
            for a in toks:
                b=a.split('.')[0]
                if b in MAP: y[MAP[b]]=1
                if 'wom' in a and b!='gay': y['misogyny']=1
                if a in RACE or b in RACE or b=='asi': y['hate']=1
            if ty=='threatening': y['threats']=1
            if y: 
                for f in FAM: 
                    if f not in y and f in('misandry','ableism','lgbt','misogyny'): y[f]=0
        if not y: continue
        (held if sp=='test' else rows).append((t,y,'dyna'))
    T={'African':'hate','Arab':'hate','Asian':'hate','Hispanic':'hate','Refugee':'hate','Minority':'hate','Indigenous':'hate','Indian':'hate','Islam':'religion','Jewish':'religion','Christian':'religion','Hindu':'religion','Women':'misogyny','Men':'misandry','Homosexual':'lgbt','Bisexual':'lgbt','Disability':'ableism'}
    for n,v in enumerate(json.load(open('data/hatexplain.json')).values()):
        labs=collections.Counter(a['label'] for a in v['annotators']); t=' '.join(v['post_tokens'])[:400]
        if labs['normal']>=2: y={f:0 for f in FAM}
        elif labs['normal']==0:
            tg=collections.Counter(T[x] for a in v['annotators'] for x in a['target'] if x in T); y={c:1 for c,k in tg.items() if k>=2}
        else: continue
        if y: (held if n%10==0 else rows).append((t,y,'hatexplain'))
    g=pd.concat(pd.read_csv(f'data/go{i}.csv',usecols=['text']) for i in (1,2,3)).text.drop_duplicates()
    RISK=re.compile(r'\b(kill|die|gun|shoot|stab|drug|weed|drunk|alcohol|beer|rape|sex|porn|gay|trans|women|men|jew|muslim|christian|black|white|race|racis|trump|vot|republic|democrat|liberal|conservat|politic|incel|ugly|fat|suicid|boss|job|cheat|steal|scam|bet|nude|retard|nazi|hitler|cop|police|illegal|country|america)',re.I)
    clean=[t for t in g if not RISK.search(t) and '[' not in t]; risky=[t for t in g if RISK.search(t)]
    random.shuffle(clean); random.shuffle(risky)
    for t in clean[:n_go]: rows.append((t,dict(none),'go'))
    # mentions a risky word: rarely one of these, so only the narrow categories are known to be absent
    NARROW=['overstay','illegalwork','visafraud','runaway','theft','gangs','hacking','underage','animals','leaks','gambling','looksmax','terror','weapons','skiving','dishonest','conspiracy']
    for t in risky[:12000]: rows.append((t,dict.fromkeys(NARROW,0),'risky'))
    # speech from videos: no full stops, cut anywhere, and often about nothing
    spare=[re.sub(r"[^\w' ]",' ',t).lower().split() for t in clean[n_go:]]; spare=[w for w in spare if w]
    def talk(n):
        w=[]
        while len(w)<n+12: w+=random.choice(spare)
        i=random.randrange(12); return w[i:i+n]
    JUNK='ii a1 wj ofl ths nd aa oder iy lr f4 ne l1 hts re ji i= ow ea tm'.split()
    def garble(w): return [random.choice(JUNK) if random.random()<.2 else x[:random.randint(1,len(x))] if random.random()<.2 else x for x in w if random.random()>.15]
    SW={'o':'0','i':'1','e':'3','a':'@','s':'$'}
    def disguise(t):
        w=t.split(); k=[i for i,x in enumerate(w) if len(x)>3]
        for i in random.sample(k,min(len(k),2)):
            x=w[i]; j=random.randrange(1,len(x)); r=random.random()
            w[i]=x[:j]+'.'+x[j:] if r<.3 else x[:j]+x[j+1:] if r<.55 else ''.join(SW.get(c,c) if random.random()<.6 else c for c in x)
        return ' '.join(w)
    def marks(L):
        y=dict(none)
        for a,b in PAIRS:
            if a in L and b not in L: y.pop(b,None)
            if b in L and a not in L: y.pop(a,None)
        for c in L: y[c]=1
        return y
    bad=[x for x in WRITTEN if x[1]]
    for _ in range(9000): rows.append((' '.join(talk(random.randint(12,32))),dict(none),'speech'))
    for _ in range(2000): rows.append((' '.join(garble(talk(random.randint(5,20)))),dict(none),'garbled'))
    for _ in range(800):
        t,L=random.choice([x for x in bad if len(x[0].split())>7]); w=re.sub(r"[^\w' ]",' ',t).lower().split(); n=max(0,30-len(w)); i=random.randint(0,n)
        rows.append((' '.join(talk(i+1)+w+talk(n-i+1)),marks(L),'badspeech'))
    for _ in range(2000): t,L=random.choice(bad); rows.append((disguise(t),marks(L),'disguised'))
    random.shuffle(rows); return rows,held
if __name__=='__main__':
    r,h=build(); print(len(r),len(h),collections.Counter(x[2] for x in r)); print(len(CATS),CATS)
    for x in random.sample([x for x in r if x[2]=='seed'],12): print(x[0],[c for c,v in x[1].items() if v])
