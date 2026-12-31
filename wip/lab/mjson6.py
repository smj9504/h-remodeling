"""mjson6.py <copy,copy…> : models.json of rt = rt's own + every scene id that a work copy switched on against bbase (and rows it added or changed); copies the glb files that are now used and missing in rt"""
import json,sys,os,shutil
S='/tmp/claude-0/s/929223130551/scratchpad'; L=lambda c:{d['name']:d for d in json.load(open(f'{S}/{c}/src/content/models.json'))}
B=L('bbase'); out=L('rt')
for c in sys.argv[1].split(','):
    for n,d in L(c).items():
        b=B.get(n)
        if b is None: out[n]=dict(d); print('new',c,n); continue
        on=[x for x in d['in'] if x not in b['in']]; gone=[x for x in b['in'] if x not in d['in']]; ch={k:v for k,v in d.items() if k!='in' and b.get(k)!=v}
        if not(on or gone or ch): continue
        o=out.setdefault(n,dict(b,**{'in':list(b['in'])})); o['in']=[x for x in o['in'] if x not in gone]+[x for x in on if x not in o['in']]; o.update(ch); print(c,n,'+',on,'-',gone,ch)
D=sorted(out.values(),key=lambda d:d['name']); open(f'{S}/rt/src/content/models.json','w').write('[\n'+',\n'.join('  '+json.dumps(d,ensure_ascii=False) for d in D)+'\n]\n')
for d in D:
    f=f"tools/models/{d['name']}.glb"
    if d['in'] and not os.path.exists(f'{S}/rt/{f}'):
        s=f'{S}/bbase/{f}'; print('glb',d['name'],os.path.exists(s)); os.path.exists(s) and shutil.copy(s,f'{S}/rt/{f}')
print(len(D),'rows')
