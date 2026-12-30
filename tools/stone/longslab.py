"""Makes CalacattaLong, one 4.9 x 1.8 m slab for the island and its waterfall ends, out of the Calacatta picture: a piece and its turned copy joined along the quietest line, veins bent and varied in width. Needs numpy, scipy, opencv"""
import os, numpy as np, cv2
from scipy.ndimage import gaussian_filter as G, map_coordinates as M
R=os.path.dirname(os.path.abspath(__file__))+'/'
src=cv2.imread(R+'Calacatta/Calacatta_Color.jpg').astype(np.float32)/255
k=1536/2.7; H,W=1024,int(4.9*k); rs=np.random.default_rng(11)
def noise(s,h,w): n=G(rs.standard_normal((h//4+2,w//4+2)),s*k/4,mode='wrap'); n/=np.abs(n).max(); return cv2.resize(n.astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC)
def warp(im,amps):
    h,w=im.shape[:2]; dx=sum(a*k*noise(s,h,w) for a,s in amps); dy=sum(a*k*noise(s,h,w) for a,s in amps); y,x=np.mgrid[0:h,0:w].astype(np.float32)
    return cv2.remap(im,x+dx,y+dy,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
A=warp(src,[(.10,.22),(.028,.07),(.005,.018)])
b=cv2.resize(src[::-1,::-1],None,fx=1.12,fy=1.12,interpolation=cv2.INTER_CUBIC); b=b[60:60+H,:]
B=warp(b,[(.13,.25),(.03,.075),(.005,.018)])
ov=A.shape[1]+B.shape[1]-W
a_,b_=A[:,-ov:],B[:,:ov]; cost=np.abs(a_-b_).sum(2)+1.2*(2-a_.min(2)-b_.min(2)); cost=G(cost,3)
c=cost.copy()
for y in range(1,H):
    p=np.pad(c[y-1],1,constant_values=9e9); c[y]+=np.minimum(np.minimum(p[:-2],p[1:-1]),p[2:])
s=np.zeros(H,int); s[-1]=20+np.argmin(c[-1][20:-20])
for y in range(H-2,-1,-1): l=max(8,s[y+1]-1); s[y]=l+np.argmin(c[y][l:min(ov-8,s[y+1]+2)])
m=(np.arange(ov)[None]>s[:,None]).astype(np.float32); m=G(m,(26,26))[...,None]
im=np.concatenate([A[:,:-ov],a_*(1-m)+b_*m,B[:,ov:]],1)[:, :W]
base=np.array([.975,.982,.985],np.float32) # bgr
d=np.clip(base-im,0,1); lum=d.mean(2,keepdims=True)
# rust spots calmer
d=lum+(d-lum)*.62
# width: thick in places, thread thin in others
e=np.maximum(G(d,(4.5,4.5,0))*1.75,G(d,(1.5,1.5,0))); mk=np.clip(noise(.16,H,W)*2.2-.15,0,1)[...,None]; thin=np.clip(-noise(.2,H,W)*2-.2,0,1)[...,None]
d=d*(1-mk*.75)+e*mk*.75; d=d*(1-.55*thin)
# soft grey gold cloud on one side of the vein
v=np.clip((d.mean(2)-.12)*3,0,1); hal=sum(q*G(v,z*k) for q,z in ((.55,.012),(.7,.035),(.55,.09))); hal=np.roll(hal,(int(.016*k),int(.014*k)),(0,1)); hal*=.35+.65*np.clip(noise(.3,H,W)*1.8+.4,0,1)
d=d*1.12+hal[...,None]*np.array([.36,.27,.225],np.float32)*1.25
cl=np.clip(noise(.4,H,W)*.5+noise(.12,H,W)*.25+.25,0,1)[...,None]; d=d+cl*np.array([.034,.028,.026],np.float32)
o=np.clip(base-d,0,1); cv2.imwrite(R+'CalacattaLong/CalacattaLong_Color.jpg',(o*255).astype(np.uint8),[1,93])
