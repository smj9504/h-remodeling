import sys
from PIL import Image, ImageDraw
d,strip,out,cols,w=sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]),int(sys.argv[5]); I=sys.argv[6:]
h=w*9//16; W=Image.new('RGB',(cols*w,((len(I)+cols-1)//cols)*h))
for k,i in enumerate(I):
    try: im=Image.open(f'{d}/{strip}-{int(i):03d}.png').convert('RGB').resize((w,h),Image.LANCZOS)
    except Exception as e: print('missing',i); continue
    ImageDraw.Draw(im).text((5,3),i,fill=(255,255,0)); W.paste(im,((k%cols)*w,(k//cols)*h))
W.save(out,quality=90)
