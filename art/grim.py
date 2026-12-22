# Builds and renders GRIM. Run with Blender:
#   blender -b -P art/grim.py -- <out folder> [--winter] [--size 760] [--frames 15] [--samples 96] [--still] [--save] [--resume]
# He is made from formulas, so every shape can be tuned here and rendered again.
import bpy,sys,json,os
import numpy as np
from math import *
from mathutils import Vector,Matrix,noise
from bpy_extras.object_utils import world_to_camera_view
args=sys.argv[sys.argv.index('--')+1:]
def opt(n,d):return type(d)(args[args.index('--'+n)+1]) if '--'+n in args else d
OUT=args[0];WINTER='--winter' in args;SIZE=opt('size',760);FRAMES=opt('frames',15);SAMPLES=opt('samples',96)
os.makedirs(OUT,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
smooth=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def srgb(h):
 c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
 return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]+[1]
def material(name,color,**k):
 m=bpy.data.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=srgb(color)
 for key,v in k.items():b.inputs[key.replace('_',' ')].default_value=v
 return m
def weave(m,scale,strength):
 # A fine cloth grain. Close up it reads as fabric, from afar it only softens the light.
 t=m.node_tree;n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=5
 c=t.nodes.new('ShaderNodeTexCoord');t.links.new(c.outputs['Object'],n.inputs['Vector'])
 b=t.nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=strength;b.inputs['Distance'].default_value=.01
 t.links.new(n.outputs[0],b.inputs['Height']);t.links.new(b.outputs[0],t.nodes['Principled BSDF'].inputs['Normal'])
cloth=material('cloth','1b1d27',Roughness=.8,Sheen_Weight=.42,Sheen_Roughness=.42,Sheen_Tint=srgb('86a9e0'));weave(cloth,95,.16)
lining=material('lining','f0691a',Roughness=.7,Sheen_Weight=.3)
void=material('void','030306',Roughness=.62,Specular_IOR_Level=.22)
glove=material('glove','15161c',Roughness=.42,Coat_Weight=.25)
bone=material('bone','efe6d8',Roughness=.38,Coat_Weight=.35)
blade=material('blade','ff7a14',Roughness=.36,Metallic=0.,Coat_Weight=.45,Coat_Roughness=.1)
edge=material('edge','f3efe8',Roughness=.32,Coat_Weight=.3)
steel=material('steel','dfe4ea',Roughness=.18,Metallic=1.)
snow=material('snow','f6faff',Roughness=.62,Subsurface_Weight=.35,Subsurface_Radius=(.09,.11,.14))
def grid(name,P,mat,closed=True,thick=0,sub=1,inner=None):
 # P is rows x columns x 3. Columns wrap around when closed.
 r,c=P.shape[:2];n=c if closed else c-1
 faces=[((i+1)*c+j,(i+1)*c+(j+1)%c,i*c+(j+1)%c,i*c+j) for i in range(r-1) for j in range(n)]
 me=bpy.data.meshes.new(name);me.from_pydata(P.reshape(-1,3).tolist(),[],faces);me.update()
 o=bpy.data.objects.new(name,me);S.collection.objects.link(o);me.materials.append(mat)
 if inner:me.materials.append(inner)
 for p in me.polygons:p.use_smooth=True
 if thick:
  s=o.modifiers.new('t','SOLIDIFY');s.thickness=thick;s.offset=-1
  if inner:s.material_offset=1
 if sub:
  m=o.modifiers.new('s','SUBSURF');m.levels=m.render_levels=sub
 return o
def ball(name,at,r,mat):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,location=at);o=bpy.context.object;o.name=name;o.scale=r
 o.data.materials.append(mat);bpy.ops.object.shade_smooth();return o
def tube(name,pts,radius,mat,rings=14):
 # Sweep a circle along points. The radius can change on the way.
 pts=[Vector(p) for p in pts];rows=[];up=Vector((0,1,.01))
 for i,p in enumerate(pts):
  d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized();a=d.cross(up).normalized();b=d.cross(a)
  rr=radius(i/(len(pts)-1)) if callable(radius) else radius
  rows.append([p+(a*cos(t)+b*sin(t))*rr for t in np.linspace(0,2*pi,rings,endpoint=False)])
 return grid(name,np.array([[list(v) for v in q] for q in rows]),mat)
def bez(a,b,c,d,n):
 a,b,c,d=map(Vector,(a,b,c,d));return [((1-t)**3)*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d for t in np.linspace(0,1,n).tolist()]

root=bpy.data.objects.new('root',None);S.collection.objects.link(root)
neck=bpy.data.objects.new('neck',None);S.collection.objects.link(neck);neck.parent=root;neck.location=(0,0,.98)
body,head,tool=[],[],[]

# Cloak: a bell of cloth, folds deepening toward a scalloped hem, trailing to one side as he floats.
th=np.linspace(0,2*pi,288,endpoint=False)
def robe(top,bottom,r0,r1,depth,lift,trail,flare,phase=0,rows=84):
 P=[]
 for t in np.linspace(0,1,rows):
  fold=np.sin(6*th+phase+.9*np.sin(2*th))+.45*np.sin(11*th+1.3+phase)
  sharp=np.sign(fold)*np.abs(fold)**.85
  r=r0+(r1-r0)*t**.8+flare*t**5+depth*sharp*t**1.35*(.35+.65*t)
  hem=lift*(np.sin(5*th+.6+phase)+.55*np.sin(9*th+2+phase))*t**6
  z=top+(bottom-top)*t+hem
  P.append(np.stack([r*np.cos(th)-trail*t**2.4,r*.9*np.sin(th)+trail*.35*t**2,z],1))
 return np.array(P)
body.append(grid('cloak',robe(1.02,-.24,.3,.6,.085,.1,.24,.16),cloth,thick=.028,inner=lining))
body.append(grid('mantle',robe(1.1,.56,.26,.6,.034,.045,.02,.07,1.7,40),cloth,thick=.03,inner=lining))

# Hood: a ball with an opening in front, a soft rolled edge and a bent tip.
def hood():
 n=240;t=np.linspace(0,2*pi,n,endpoint=False);C=np.array([0,.03,.5]);rad=np.array([.76,.69,.66])
 open_=.9+.09*np.cos(t)**2+.05*np.maximum(0,np.sin(t))**3-.1*np.maximum(0,-np.sin(t))
 def at(phi,scale):
  d=np.stack([np.sin(phi)*np.cos(t),-np.cos(phi),np.sin(phi)*np.sin(t)],1)
  axis=np.array([.1,.42,.9]);axis=axis/np.linalg.norm(axis)
  ang=np.arccos(np.clip(d@axis,-1,1));tip=np.exp(-(ang/.36)**2)+.42*np.exp(-(ang/.8)**2)
  low=np.maximum(0,-d[:,2])
  crease=.011*np.sin(7*t+2.2*phi)*smooth(.95,1.7,phi)*(1-tip)
  R=scale*(1-.13*low**2)+crease
  p=C+d*rad*R[:,None]+axis*(.36*tip*scale)[:,None]
  bend=np.exp(-(ang/.3)**2);p[:,0]+=.2*bend**1.5;p[:,2]-=.07*bend**2;p[:,1]+=.1*bend
  return p
 rows=[at(np.full(n,pi-1e-3)+0*t,1.)]
 for k in np.linspace(.02,1,58):rows.append(at(pi+(open_-pi)*k,1+.035*smooth(.82,1,k)))
 for a in np.linspace(.2,pi,9):rows.append(at(open_-.075*np.sin(a),1.035-.055*(1-np.cos(a))))
 for k in np.linspace(.1,1,10):rows.append(at(open_+.9*k,.925-.03*k))
 return np.array(rows)
H=hood();head.append(grid('hood',H,cloth))
face=ball('face',(0,.0,.47),(.66,.5,.56),void);head.append(face)
rim=ball('eyeglow',(0,-.25,.46),(.01,.01,.01),void);rim.hide_render=True

# One orange clasp holds the mantle, the only bright thing on him besides the blade.
body.append(ball('clasp',(0,-.43,.885),(.062,.04,.062),blade))

# Sleeves and hands.
R_HAND=(.74,-.4,.44);L_HAND=(-.72,-.34,.34)
def sleeve(a,b,c,d,name):
 pts=bez(a,b,c,d,22);return grid(name,None,cloth) if False else tube(name,pts,lambda t:.125+.085*t**1.6,cloth,40)
for o in (sleeve((.3,.02,.86),(.52,-.02,.78),(.66,-.18,.6),(.71,-.32,.47),'sleeve.R'),sleeve((-.3,.02,.86),(-.52,.0,.76),(-.65,-.14,.54),(-.71,-.27,.4),'sleeve.L')):
 s=o.modifiers.new('t','SOLIDIFY');s.thickness=.03;body.append(o)
body.append(ball('hand.R',R_HAND,(.118,.112,.108),glove));body.append(ball('hand.L',L_HAND,(.108,.108,.1),glove))
for i in range(3):body.append(ball('finger.%d'%i,(R_HAND[0]+.015*i-.01,R_HAND[1]-.088,R_HAND[2]+.06-.058*i),(.066,.05,.034),glove))
body.append(ball('thumb.L',(L_HAND[0]+.09,L_HAND[1]-.04,L_HAND[2]+.055),(.04,.04,.055),glove))

# Scythe: pale handle, orange blade with a ground steel edge.
base,top_=Vector((.62,-.47,-.5)),Vector((1.04,-.4,2.0))
shaft=bez(base,base.lerp(top_,.33)+Vector((.05,0,0)),base.lerp(top_,.66)+Vector((-.05,0,0)),top_,60)
tool.append(tube('shaft',shaft,lambda t:.034-.004*t,bone,24))
for t,r in ((0,.042),(.94,.046),(.985,.042)):
 i=int(t*59);a=shaft[max(0,i-1)];b=shaft[min(59,i+1)];tool.append(tube('ring',[a.lerp(b,k) for k in (0,.5,1)],r,steel,24))
def crescent():
 n=70;origin=top_-Vector((.02,0,.12));rows=[];Z=.8
 for s in np.linspace(0,1,n):
  a=1.78*s;outer=np.array([.05+1.0*sin(a),.98*(cos(a)-1)+.1*sin(a)])
  wide=.44*(1-s)**.62*(1-.5*(1-s)**7);tx=cos(a);tz=-.98*sin(a)+.1*cos(a)
  L=hypot(tx,tz) or 1;nrm=np.array([tz,-tx])/L
  row=[]
  for u,y in ((0,.0),(.04,.026),(.62,.02),(.7,.017),(1,0),(.7,-.017),(.62,-.02),(.04,-.026)):
   p=(outer+nrm*wide*u)*Z;row.append([origin.x+p[0],origin.y+y*(1-.6*s),origin.z+p[1]])
  rows.append(row)
 o=grid('blade',np.array(rows),blade,sub=0);o.data.materials.append(edge)
 for f in o.data.polygons:
  if f.index%8 in (3,4):f.material_index=1
 return o
tool.append(crescent())

if WINTER:
 # Fresh snow settles wherever a surface faces up.
 def settle(P,name,depth,low,high,seed):
  du=np.roll(P,-1,1)-np.roll(P,1,1);dv=np.gradient(P,axis=0);N=np.cross(du,dv);N/=np.linalg.norm(N,axis=2,keepdims=True)+1e-9
  mid=P.mean((0,1));flip=np.sign(((P-mid)*N).sum(2).mean());N*=flip
  wob=np.array([[noise.noise(Vector(p)*3.1+Vector((seed,0,0))) for p in row] for row in P])
  k=smooth(low,high,N[...,2]+.3*wob)**.7;Q=P+N*(k*depth)[...,None]+np.array([0,0,1])*(k*depth*.5)[...,None]-N*.012*(k<.02)[...,None]
  o=grid(name,Q,snow,sub=1);me=o.data;import bmesh;bm=bmesh.new();bm.from_mesh(me);bm.verts.ensure_lookup_table();kk=k.reshape(-1)
  bmesh.ops.delete(bm,geom=[f for f in bm.faces if max(kk[v.index] for v in f.verts)<.02],context='FACES');bm.to_mesh(me);bm.free();return o
 head.append(settle(H[:52],'snow.hood',.085,.66,.9,1.7))
 # A short string of the page's lights, wound round the shaft.
 wire=material('wire','1f4a33',Roughness=.5);turns=4.6;pts=[]
 for i in range(150):
  k=i/149;t=.52+.37*k;p=shaft[min(59,int(t*59))].lerp(shaft[min(59,int(t*59)+1)],t*59%1);a=k*turns*2*pi
  pts.append(p+Vector((cos(a)*.043,sin(a)*.043,0)))
 tool.append(tube('wire',pts,.008,wire,8))
 for i,c in enumerate(('ff4a30','ffae2b','2fbf71','3d8bff','ff7bb0','ffae2b','ff4a30')):
  m=material('bulb%d'%i,c,Roughness=.15,Emission_Color=srgb(c),Emission_Strength=.55)
  q=pts[8+i*21];side=Vector((q.x-shaft[40].x,-1,.0)).normalized();tool.append(ball('bulb',q+Vector((.03*(-1)**i,-.035,-.02)),(.026,.026,.038),m))

for o in body+tool:o.parent=root
for o in head+[rim]:o.parent=neck
# Eyes are drawn live on the page. Two empties mark where they sit on the face.
eyes=[]
for sx in (-1,1):
 e=bpy.data.objects.new('eye',None);S.collection.objects.link(e);x=.215*sx;z=-.01
 e.parent=neck;y=-.5*sqrt(max(0,1-(x/.66)**2-(z/.56)**2));e.location=(x,y,.47+z);eyes.append(e)

# Light him like the page: a high sun on the right, blue sky, bright cloud from below.
w=bpy.data.worlds.new('sky');S.world=w;w.use_nodes=True;t=w.node_tree;bg=t.nodes['Background']
co=t.nodes.new('ShaderNodeTexCoord');sp=t.nodes.new('ShaderNodeSeparateXYZ');mr=t.nodes.new('ShaderNodeMapRange');mr.inputs[1].default_value=-1;ramp=t.nodes.new('ShaderNodeValToRGB')
t.links.new(co.outputs['Generated'],sp.inputs[0]);t.links.new(sp.outputs[2],mr.inputs[0]);t.links.new(mr.outputs[0],ramp.inputs[0]);t.links.new(ramp.outputs[0],bg.inputs[0])
e=ramp.color_ramp.elements;e[0].position=0;e[0].color=srgb('fff1df');e[1].position=1;e[1].color=srgb('3f8fe8')
for p,c in ((.42,'fdf6ee'),(.6,'bfe0fb')):x=e.new(p);x.color=srgb(c)
bg.inputs[1].default_value=1.05
def area(at,to,size,power,color):
 l=bpy.data.lights.new('l','AREA');l.size=size;l.energy=power;l.color=srgb(color)[:3];o=bpy.data.objects.new('l',l);S.collection.objects.link(o);o.location=at
 o.rotation_euler=(Vector(to)-Vector(at)).to_track_quat('-Z','Y').to_euler();return o
area((3.6,-3.6,5),(0,0,.8),1.6,520,'fff0d8');area((-4.2,1.6,3.2),(0,0,1),2.2,420,'7fc0ff');area((3.2,3.4,2.6),(0,0,1),1.6,300,'ffe2bd');area((-2.6,-5,1.2),(0,0,.7),3,95,'e8f3ff')
g=bpy.data.lights.new('g','POINT');g.energy=3.2;g.color=srgb('ffd59a')[:3];g.shadow_soft_size=.2;g.specular_factor=0;go=bpy.data.objects.new('g',g);S.collection.objects.link(go);go.parent=neck;go.location=(0,-.62,.44)
cam=bpy.data.cameras.new('c');cam.lens=85;co_=bpy.data.objects.new('c',cam);S.collection.objects.link(co_);co_.location=(.27,-9.6,1.5);co_.rotation_euler=(Vector((.27,0,1.06))-co_.location).to_track_quat('-Z','Y').to_euler();S.camera=co_
cam.sensor_width=36;cam.lens=36*9.6/3.6
r=S.render;r.engine='CYCLES';r.film_transparent=True;r.resolution_x=r.resolution_y=SIZE;r.image_settings.file_format='PNG';r.image_settings.color_mode='RGBA'
C=S.cycles;C.samples=SAMPLES;C.use_denoising=True;C.max_bounces=6
try:
 pr=bpy.context.preferences.addons['cycles'].preferences;pr.compute_device_type='METAL';pr.get_devices()
 for d in pr.devices:d.use=True
 C.device='GPU'
except Exception as x:print('CPU render',x)
S.view_settings.view_transform='Khronos PBR Neutral';S.view_settings.exposure=-.25
if '--save' in args:bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'grim.blend'))
marks=[]
for i in ([FRAMES//2] if '--still' in args else range(FRAMES)):
 a=(i/(FRAMES-1)*2-1)*30
 root.rotation_euler=(0,0,radians(a*.42));neck.rotation_euler=(radians(3),radians(-4),radians(a*.62));bpy.context.view_layer.update()
 row=[]
 for e in eyes:
  p=world_to_camera_view(S,co_,e.matrix_world.translation);out=(e.matrix_world.to_quaternion()@Vector((0,-1,0)));nx=Vector((e.location.x/.66**2,e.location.y/.5**2,(e.location.z-.47)/.56**2)).normalized();nx=neck.matrix_world.to_quaternion()@nx
  row.append([round(p.x,4),round(1-p.y,4),round(max(.1,-nx.y),3)])
 at=lambda o:[round(k,4) for k in (lambda p:(p.x,1-p.y))(world_to_camera_view(S,co_,o.matrix_world.translation))]
 marks.append({'eyes':row,'hand':at(next(o for o in body if o.name=='hand.R')),'bulbs':[at(o) for o in tool if o.name.startswith('bulb')]})
 for layer in ('body','scythe'):
  for o in tool:o.visible_camera=layer=='scythe'
  for o in body+head:o.is_holdout=layer=='scythe'
  r.filepath=os.path.join(OUT,'%s-%02d.png'%(layer,i))
  if '--resume' in args and os.path.exists(r.filepath):continue
  bpy.ops.render.render(write_still=True)
json.dump(marks,open(os.path.join(OUT,'marks.json'),'w'));print('DONE',len(marks))
