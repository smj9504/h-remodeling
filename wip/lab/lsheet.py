# lsheet.py <folder> <out> <cols> <cell width> idx…
import sys,os,glob
from PIL import Image, ImageDraw
d,o,c,w=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); I=sys.argv[5:]; h=w*9//16; s=Image.new('RGB',(c*w,((len(I)-1)//c+1)*h))
for k,i in enumerate(I):
    f=[q for q in glob.glob(d+'/*') if os.path.splitext(os.path.basename(q))[0].split('-')[-1].lstrip('0')==i.lstrip('0')]
    if f: s.paste(Image.open(f[0]).convert('RGB').resize((w,h),1),((k%c)*w,(k//c)*h))
    ImageDraw.Draw(s).text(((k%c)*w+6,(k//c)*h+4),i,fill=(255,255,0))
s.save(o,quality=88)
