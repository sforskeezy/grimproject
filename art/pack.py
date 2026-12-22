# Packs Blender's frames into the sheets the page loads.
#   python3 art/pack.py <winter render folder> <everyday render folder>
import json,subprocess,sys,math
winter,plain=sys.argv[1:3]
marks=json.load(open(winter+'/marks.json'));n=len(marks);cell=760;columns=5;rows=math.ceil(n/columns);left,width=360,400
run=lambda *a:subprocess.run(a,check=True)
for folder,tail in ((winter,'-snow'),(plain,'')):
 for layer,name,crop,q in (('body','grim-turn','null',80),('scythe','grim-scythe','crop=%d:%d:%d:0'%(width,cell,left),78)):
  run('ffmpeg','-loglevel','error','-y','-i',folder+'/'+layer+'-%02d.png','-vf','format=gbrap,'+('vibrance=.55,' if layer=='scythe' else '')+crop+',format=rgba,tile=%dx%d:color=black@0'%(columns,rows),'-frames:v','1','/tmp/sheet.png')
  run('cwebp','-quiet','-q',str(q),'-alpha_q','88','-m','6','/tmp/sheet.png','-o','public/'+name+tail+'.webp')
 m='%02d.png'%(n//2)
 run('ffmpeg','-loglevel','error','-y','-i',folder+'/body-'+m,'-i',folder+'/scythe-'+m,'-filter_complex','[0]format=rgba[a];[1]format=gbrap,vibrance=.55,format=rgba[b];[a][b]overlay=format=auto','-frames:v','1','/tmp/still.png')
 run('cwebp','-quiet','-q','82','/tmp/still.png','-o','public/grim'+tail+'.webp')
json.dump({'cell':cell,'columns':columns,'tool':{'left':left,'width':width},'marks':marks},open('src/grim.json','w'),separators=(',',':'))
