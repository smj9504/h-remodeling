"""addmodels.py <scene id> <copy,copy…> name[:px] … : slim a packed model and enter it in tools/models + models.json of the given work copies"""
import json, os, subprocess, sys, shutil
S='/tmp/claude-0/s/929223130551/scratchpad'; scene, copies, names = sys.argv[1], sys.argv[2].split(','), sys.argv[3:]
L=[]
for n in names:
    n,_,px=n.partition(':'); q=json.load(open(f'{S}/models/pick/{n}.json')); big=max(q['size']); r=dict(name=n); r['in']=[scene]; r['px']=int(px) if px else (2048 if big>1.2 else 1024 if big>0.28 else 512)
    own=q['lic']=='own'; r['title']=q.get('title') or q['name']; r['by']='made for this site' if own else q['user']; r['url']='' if own else q['url']; r['licence']='CC BY 4.0' if q['lic']=='by' else 'CC0'
    c=q.get('changed') or ('simplified' if q.get('tris',0)<0.9*(q.get('faces') or 0) else '');
    if c: r['changed']=c
    assert q['lic'] in ('by','cc0','own'), n; L.append(r)
f=f'{S}/lab/add.json'; json.dump(L,open(f,'w')); out=f'{S}/models/slim'
print(subprocess.run(['node','slim.mjs',f'{S}/models/pick',out,f],cwd=f'{S}/models/slim-tool',capture_output=True,text=True).stdout[-1500:])
for c in copies:
    p=f'{S}/{c}/src/content/models.json'; D=json.load(open(p)); have={d['name']:d for d in D}
    for r in L:
        if r['name'] in have:
            if scene not in have[r['name']]['in']: have[r['name']]['in'].append(scene)
        else: D.append(r); shutil.copy(f"{out}/{r['name']}.glb",f'{S}/{c}/tools/models/')
    D.sort(key=lambda d:d['name']); open(p,'w').write('[\n'+',\n'.join('  '+json.dumps(d,ensure_ascii=False) for d in D)+'\n]\n'); print(c,len(D))
