import sys, json, os, numpy as np; from PIL import Image
D,b,out=sys.argv[1:4]; sys.path.insert(0,D+'/tools'); from film import grade, settings, expose, crisp
L=json.load(open(D+'/tools/look.json')); r=json.load(open(b+'.json')); P=settings(L,r.get('places')); x=np.load(b+'.png.npy').astype(np.float32); m=min(P['mean'],max(P['low'],r.get('live',1)*.92)); ex=expose(x,r.get('exposure',1.88),m,m,P); o=crisp(grade(x,ex,P),P)*255
if os.path.exists(b+'-over.png'): v=np.asarray(Image.open(b+'-over.png').convert('RGBA').resize((o.shape[1],o.shape[0]))).astype(np.float32); al=v[...,3:]/255; o=o*(1-al)+v[...,:3]*al
Image.fromarray((np.clip(o,0,255)+.5).astype(np.uint8)).save(out,quality=92)
