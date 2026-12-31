import glob,os,shutil,sys
from multiprocessing import Pool
from PIL import Image
S='/tmp/claude-0/s/929223130551/scratchpad'; W=S+'/wiprepo/wip/frames'
def one(q):
    f,o=q; Image.open(f).convert('RGB').save(o,'WEBP',lossless=True,method=4); return os.path.getsize(o)
if __name__=='__main__':
    J=[]
    for src,raw,to in ((S+'/plain/b',S+'/film3/wide/basement/raw','basement-wide'),(S+'/plain/k',S+'/strips/kitchen-wide-a/wide/kitchen/raw','kitchen-wide')):
        os.makedirs(f'{W}/{to}',exist_ok=True)
        for f in sorted(glob.glob(src+'/*.png')):
            n=os.path.basename(f)[:-4]; o=f'{W}/{to}/{n}.webp'
            if not os.path.exists(o): J.append((f,o))
            for e in ('.json','-over.png'):
                if os.path.exists(f'{raw}/{n}{e}'): shutil.copyfile(f'{raw}/{n}{e}',f'{W}/{to}/{n}{e}')
    with Pool(4) as p: t=sum(p.map(one,J))
    print(len(J),t/1e6,'MB')
