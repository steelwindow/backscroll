import csv,collections,random,json; random.seed(4)
c={r['LabelName']:r['DisplayName'] for r in csv.DictReader(open('cls.csv',newline=''))}
G={'height':["Cliff","Bird's-eye view","Aerial photography","Skyscraper","Rope bridge","Suspension bridge","Arch bridge","Free solo climbing","Bungee jumping","Abseiling"],
'gun':["Gun","Rifle","Handgun","Shotgun","Assault rifle","Machine gun","Sniper rifle","Firearm","Ammunition"],
'alcohol':["Beer","Distilled beverage","Vodka","Beer bottle","Beer cocktail","Liquor store"],
'drugs':["Cannabis","Hemp","Tobacco products","Pharmaceutical drug","Smoking","Cigarette"],
'gambling':["Gambling","Casino","Poker","Slot machine"],
'skin':["Lingerie","Lingerie top","Undergarment","Bikini"],
'muscle':["Bodybuilding","Bodybuilder"],'cash':["Cash","Money","Money handling"],'protest':["Protest"]}
LOOK=["Video game software","Pc game","Cartoon","Anime","Screenshot","Font","Poster","Selfie","Dance","Football player","Sneakers","Food","Dog","Cat","Concert","Water gun","Toy","Kitchen knife","Camera","Swimming pool","Coffee","Juice","Tripod","Microphone"]
name={v:k for k,v in c.items()}; out=[]
for s in ('validation','test'):
    lab=collections.defaultdict(lambda:[set(),set()])
    for r in csv.DictReader(open(s+'.csv')): lab[r['ImageID']][r['Confidence']!='1'].add(c.get(r['LabelName'],''))
    ids=sorted(lab); random.shuffle(ids); chosen=set()
    for g,L in G.items():
        have=[i for i in ids if lab[i][0]&set(L)]; chosen|=set(have[:260])
    look=[i for i in ids if lab[i][0]&set(LOOK)]; hard=[i for i in ids if any(lab[i][1]&set(L) for L in G.values()) and not any(lab[i][0]&set(L) for L in G.values())]
    chosen|=set(look[:900])|set(hard[:500])|set(ids[:900])
    for i in chosen: out.append({'id':i,'split':s,'y':{g:1 if lab[i][0]&set(L) else 0 for g,L in G.items()},'labels':sorted(lab[i][0])})
    print(s,len(chosen),{g:sum(o['y'][g] for o in out if o['split']==s) for g in G})
json.dump(out,open('pics.json','w'))
