# Packs Blender's frames into the sheets the page loads. Each layer is trimmed to
# the area it uses in any pose.
#   python3 art/pack.py <winter render folder> <everyday render folder>
import json,subprocess,sys,math,re
winter,plain=sys.argv[1:3]
marks=json.load(open(plain+'/marks.json'));n=len(marks);columns=5;rows=math.ceil(n/columns)
run=lambda *a:subprocess.run(a,check=True,capture_output=True,text=True)
def area(pattern):
 log=run('ffmpeg','-hide_banner','-i',pattern,'-vf','format=rgba,alphaextract,cropdetect=limit=6:round=2:skip=0:reset=0','-f','null','-').stderr
 return [int(v) for v in re.findall(r'crop=(\d+):(\d+):(\d+):(\d+)',log)[-1]]
def union(a,b):
 x,y=min(a[2],b[2]),min(a[3],b[3]);return [max(a[2]+a[0],b[2]+b[0])-x,max(a[3]+a[1],b[3]+b[1])-y,x,y]
cell=int(run('ffprobe','-v','error','-show_entries','stream=width','-of','csv=p=0',plain+'/body-00.png').stdout)
boxes={'body':union(area(winter+'/body-%02d.png'),area(plain+'/body-%02d.png')),'scythe':area(plain+'/scythe-%02d.png'),'lantern':area(plain+'/lantern-%02d.png')}
for folder,layer,name,q in ((winter,'body','grim-turn-snow',80),(plain,'body','grim-turn',80),(plain,'scythe','grim-scythe',80),(plain,'lantern','grim-lantern',80)):
 w,h,x,y=boxes[layer]
 rich='' if layer=='body' else 'vibrance=.4,'
 run('ffmpeg','-loglevel','error','-y','-i',folder+'/'+layer+'-%02d.png','-vf','format=gbrap,%scrop=%d:%d:%d:%d,format=rgba,tile=%dx%d:color=black@0'%(rich,w,h,x,y,columns,rows),'-frames:v','1','/tmp/sheet.png')
 run('cwebp','-quiet','-q',str(q),'-alpha_q','88','-m','6','/tmp/sheet.png','-o','public/'+name+'.webp')
for folder,tail in ((winter,'-snow'),(plain,'')):
 m='-%02d.png'%(n//2)
 run('ffmpeg','-loglevel','error','-y','-i',folder+'/body'+m,'-i',plain+'/scythe'+m,'-i',plain+'/lantern'+m,'-filter_complex','[0]format=rgba[a];[1]format=gbrap,vibrance=.4,format=rgba[b];[2]format=rgba[c];[a][b]overlay=format=auto[d];[d][c]overlay=format=auto','-frames:v','1','/tmp/still.png')
 run('cwebp','-quiet','-q','82','/tmp/still.png','-o','public/grim'+tail+'.webp')
box=lambda k:[boxes[k][2],boxes[k][3],boxes[k][0],boxes[k][1]]
json.dump({'cell':cell,'columns':columns,'body':box('body'),'tool':box('scythe'),'lamp':box('lantern'),'marks':marks},open('src/grim.json','w'),separators=(',',':'))
print(boxes)
