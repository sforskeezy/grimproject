# Builds and renders GRIM. Run with Blender:
#   blender -b -P art/grim.py -- <out folder> [--winter] [--size 960] [--frames 15] [--samples 96] [--still] [--save] [--resume] [--scholar]
# --scholar renders the one picture on the docs page: reading glasses, a clipboard and a pencil.
# He is made from formulas, so every shape can be tuned here and rendered again.
import bpy,sys,json,os
import numpy as np
from math import *
from mathutils import Vector,Matrix,noise
from bpy_extras.object_utils import world_to_camera_view
args=sys.argv[sys.argv.index('--')+1:]
def opt(n,d):return type(d)(args[args.index('--'+n)+1]) if '--'+n in args else d
OUT=args[0];WINTER='--winter' in args;SCHOLAR='--scholar' in args;SIZE=opt('size',960);FRAMES=opt('frames',15);SAMPLES=opt('samples',96)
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
def wood():
 m=material('wood','5a3823',Roughness=.55,Coat_Weight=.12);t=m.node_tree;b=t.nodes['Principled BSDF']
 c=t.nodes.new('ShaderNodeTexCoord');q=t.nodes.new('ShaderNodeMapping');q.inputs['Scale'].default_value=(16,16,1.5)
 n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=1.7;n.inputs['Detail'].default_value=7;n.inputs['Distortion'].default_value=1.1
 k=t.nodes.new('ShaderNodeValToRGB');e=k.color_ramp.elements;e[0].position=.34;e[0].color=srgb('2c1911');e[1].position=.66;e[1].color=srgb('8d5b36')
 t.links.new(c.outputs['Object'],q.inputs[0]);t.links.new(q.outputs[0],n.inputs['Vector']);t.links.new(n.outputs[0],k.inputs[0]);t.links.new(k.outputs[0],b.inputs['Base Color'])
 u=t.nodes.new('ShaderNodeBump');u.inputs['Strength'].default_value=.5;u.inputs['Distance'].default_value=.012;t.links.new(n.outputs[0],u.inputs['Height']);t.links.new(u.outputs[0],b.inputs['Normal']);return m
oak=wood()
iron=material('iron','30333f',Roughness=.36,Metallic=.85)
forged=material('forged','6d7488',Roughness=.3,Metallic=.92)
hone=material('hone','eef3f8',Roughness=.2,Metallic=.7)
ember=material('ember','ff6a0e',Roughness=.4,Emission_Color=srgb('ff6a0e'),Emission_Strength=.55)
flame=material('flame','ff8a1a',Emission_Color=srgb('ff7d10'),Emission_Strength=1.0)
cord=material('cord','ee6a1c',Roughness=.75)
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
H=hood();o=grid('hood',H,cloth);o.data.materials.append(lining);head.append(o)
for f in o.data.polygons:
 if f.index//240>=65:f.material_index=1
# Piping around the opening frames his face.
head.append(tube('piping',[Vector(v) for v in H[61]]+[Vector(v) for v in H[61][:2]],.0145,cord,12))
face=ball('face',(0,.0,.47),(.66,.5,.56),void);head.append(face)
rim=ball('eyeglow',(0,-.25,.46),(.01,.01,.01),void);rim.hide_render=True

# A little skull holds the mantle shut.
K=(0,-.445,.875)
body.append(ball('skull',K,(.082,.05,.074),bone));body.append(ball('jaw',(K[0],K[1]-.004,K[2]-.066),(.047,.036,.034),bone))
for sx in (-1,1):body.append(ball('socket',(K[0]+.032*sx,K[1]-.043,K[2]-.006),(.021,.014,.024),void))
body.append(ball('nose',(K[0],K[1]-.047,K[2]-.04),(.008,.008,.011),void))

# Sleeves and hands.
R_HAND=(.74,-.4,.44);L_HAND=(-.8,-.42,.46)
def sleeve(a,b,c,d,name):
 pts=bez(a,b,c,d,22);return grid(name,None,cloth) if False else tube(name,pts,lambda t:.125+.085*t**1.6,cloth,40)
for o in (sleeve((.3,.02,.86),(.52,-.02,.78),(.66,-.18,.6),(.71,-.32,.47),'sleeve.R'),sleeve((-.3,.02,.86),(-.54,.0,.78),(-.7,-.18,.6),(-.77,-.34,.49),'sleeve.L')):
 s=o.modifiers.new('t','SOLIDIFY');s.thickness=.03;body.append(o)
body.append(ball('hand.R',R_HAND,(.118,.112,.108),glove));body.append(ball('hand.L',L_HAND,(.108,.108,.1),glove))
for i in range(3):body.append(ball('finger.%d'%i,(R_HAND[0]+.015*i-.01,R_HAND[1]-.088,R_HAND[2]+.06-.058*i),(.066,.05,.034),glove))
for i in range(3):body.append(ball('finger.L%d'%i,(L_HAND[0]-.058+.056*i,L_HAND[1]-.082,L_HAND[2]-.012),(.032,.05,.062),glove))

# Scythe: a bent oak handle, bound in cord, with a forged blade and a honed edge.
base,top_=Vector((.6,-.47,-.62)),Vector((.94,-.42,2.02))
shaft=bez(base,base.lerp(top_,.33)+Vector((.13,0,0)),base.lerp(top_,.66)+Vector((-.13,0,0)),top_,120)
knot=lambda t:.012*exp(-((t-.2)/.018)**2)+.014*exp(-((t-.63)/.02)**2)+.01*exp(-((t-.79)/.015)**2)
tool.append(tube('shaft',shaft,lambda t:.052-.008*t+knot(t)+.003*sin(t*47),oak,28))
def along(t):k=max(0,min(118.999,t*119));i=int(k);return Vector(shaft[i]).lerp(Vector(shaft[i+1]),k-i)
def sleeve_on(a,b,r,mat,n=9):tool.append(tube('band',[along(a+(b-a)*k/(n-1)) for k in range(n)],r,mat,32))
sleeve_on(.875,.975,lambda t:.066+.012*(abs(t-.5)*2)**3,iron);sleeve_on(.0,.045,lambda t:.03+.03*min(1,t*2.4),iron)
sleeve_on(.975,1.,lambda t:.07*(1-t)**.5+.004,iron)
for a,b,n in ((.8,.868,6),(.505,.545,4)):
 tool.append(tube('cord',[along(a+(b-a)*k/(n*20))+Vector((cos(k/20*2*pi)*.054,sin(k/20*2*pi)*.054,0)) for k in range(n*20+1)],.0115,cord,10))
def crescent(origin,turn,size,girth,flip=1,n=90):
 rows=[]
 U=((0,0),(.03,.034),(.15,.036),(.19,.026),(.55,.021),(.84,.013),(1,0),(.84,-.013),(.55,-.021),(.19,-.026),(.15,-.036),(.03,-.034))
 for s in np.linspace(0,1,n):
  a=turn*s;out=np.array([1.06*sin(a),.92*(cos(a)-1)+.2*sin(a*1.15)]);tx=1.06*cos(a);tz=-.92*sin(a)+.23*cos(a*1.15)
  # Broad behind the point, pinched where it meets the handle.
  wide=girth*(1-s)**.7*(.7+.5*smooth(-.05,.6,s));L=hypot(tx,tz);nrm=np.array([tz,-tx])/L
  rows.append([[origin.x+flip*size*(out[0]+nrm[0]*wide*u),origin.y+y*size*(1-.55*s),origin.z+size*(out[1]+nrm[1]*wide*u)] for u,y in U])
 o=grid('blade',np.array(rows),forged,sub=1)
 for m in (hone,ember):o.data.materials.append(m)
 for f in o.data.polygons:
  c=f.index%12
  if c in (5,6):f.material_index=1
  if c in (2,9):f.material_index=2
 return o
tool.append(crescent(along(.955)+Vector((.02,0,.05)),1.86,1.02,.46))
tool.append(crescent(along(.935)+Vector((-.03,0,.03)),1.2,.25,.55,-1,40))
for t in (.905,.945):tool.append(ball('rivet',along(t)+Vector((0,-.07,0)),(.017,.012,.017),bone))

# Lantern: a caught soul, hanging from the other hand.
lamp=[];Q=Vector((L_HAND[0]-.005,L_HAND[1]-.045,L_HAND[2]-.4));BIG=1.28
def turned(name,prof,mat,ring=40,sub=1):
 a=np.linspace(0,2*pi,ring,endpoint=False);lamp.append(grid(name,np.array([[[Q.x+BIG*r_*cos(x),Q.y+BIG*r_*sin(x),Q.z+BIG*z] for x in a] for r_,z in prof]),mat,sub=sub))
turned('roof',[(.004,.235),(.022,.225),(.03,.2),(.07,.178),(.135,.135),(.15,.118),(.145,.108),(.1,.108),(.004,.108)],iron)
turned('foot',[(.004,-.125),(.1,-.125),(.128,-.128),(.138,-.145),(.138,-.168),(.12,-.182),(.004,-.182)],iron)
for i in range(6):
 a=i*pi/3+.3;x,y=Q.x+.15*cos(a),Q.y+.15*sin(a);lamp.append(tube('post',[(x,y,Q.z-.166),(x+.013*cos(a),y+.013*sin(a),Q.z),(x,y,Q.z+.147)],.0105,iron,10))
turned('hoop',[(.122,-.006),(.13,-.006),(.13,.006),(.122,.006),(.122,-.006)],iron)
turned('soul',[(.003,-.115),(.05,-.1),(.068,-.055),(.058,0),(.034,.045),(.013,.08),(.003,.1)],flame,28)
lamp.append(tube('bail',[(Q.x+.085*cos(t),Q.y,Q.z+.255+.125*sin(t)) for t in np.linspace(0,pi,24).tolist()],.0095,iron,10))
g=bpy.data.lights.new('soul','POINT');g.energy=9;g.color=srgb('ff9a3a')[:3];g.shadow_soft_size=.1;so=bpy.data.objects.new('soul',g);S.collection.objects.link(so);so.location=Q+Vector((0,-.16,.0));so.parent=root

if SCHOLAR:
 # Put down the scythe and lantern, pick up the paperwork.
 for o in tool+lamp:bpy.data.objects.remove(o,do_unlink=True)
 tool,lamp=[],[];g.energy=0
 brass=material('brass','d99a3c',Roughness=.24,Metallic=.9);paper=material('paper','fffaf0',Roughness=.8);ink=material('ink','343a4c',Roughness=.7)
 board=material('board','8a5a35',Roughness=.5,Coat_Weight=.3);paint=material('paint','ff7a1e',Roughness=.35,Coat_Weight=.4);raw=material('raw','e9c493',Roughness=.7);rubber=material('rubber','ef9a94',Roughness=.6)
 for sx in (-1,1):
  c=Vector((.243*sx,-.6,.452));head.append(tube('lens',[c+Vector((.226*cos(t),.05*abs(cos(t))*(1 if cos(t)*sx>0 else 0),.226*sin(t))) for t in np.linspace(0,2*pi,73).tolist()],.0175,brass))
  head.append(tube('temple',bez((.466*sx,-.55,.49),(.53*sx,-.5,.5),(.57*sx,-.42,.51),(.6*sx,-.3,.52),12),.0145,brass))
 head.append(tube('bridge',bez((-.03,-.6,.49),(-.015,-.625,.525),(.015,-.625,.525),(.03,-.6,.49),12),.0155,brass))
 def slab(name,size,at,mat,round_=.03):
  bpy.ops.mesh.primitive_cube_add(size=1,location=at);o=bpy.context.object;o.name=name;o.scale=size;bpy.ops.object.transform_apply(location=False,scale=True)
  b=o.modifiers.new('b','BEVEL');b.width=min(round_,min(size)*.48);b.segments=4;o.data.materials.append(mat);bpy.ops.object.shade_smooth();return o
 clip=bpy.data.objects.new('clip',None);S.collection.objects.link(clip);clip.parent=root;clip.location=(-.6,-.62,.47);clip.rotation_euler=(radians(-14),radians(-9),radians(12))
 sheet=[slab('board',(.7,.035,.9),(0,0,0),board),slab('page',(.6,.014,.76),(0,-.026,-.035),paper,.006),slab('page2',(.6,.01,.76),(.012,-.018,-.047),paper,.004),
  slab('clamp',(.27,.05,.075),(0,-.035,.4),brass,.02),tube('ring',[(.055*cos(t),-.03,.445+.05*sin(t)) for t in np.linspace(0,pi,20).tolist()],.012,brass,10)]
 # A coin's life on paper: up, over, and down.
 sheet.append(tube('chart',[(x,-.038,z) for x,z in ((-.23,.05),(-.15,.12),(-.09,.09),(-.02,.24),(.04,.17),(.09,.19),(.15,.06),(.23,.02))],.0115,paint,10))
 for k in range(4):
  z=-.09-k*.082;sheet.append(slab('tick',(.034,.008,.034),(-.215,-.036,z),paint if k<2 else ink,.004));sheet.append(slab('line',((.33,.27,.35,.21)[k],.008,.017),(-.16+(.33,.27,.35,.21)[k]/2,-.036,z),ink,.004))
 for o in sheet:o.parent=clip
 tool+=sheet
 for i in range(3):tool.append(ball('grip.%d'%i,(-.925+.008*i,-.69,.44-.082*i),(.07,.05,.038),glove))
 a,b=Vector((.56,-.66,.16)),Vector((.9,-.42,.98));q=lambda t:a.lerp(b,t)
 tool+=[tube('pencil',[q(t) for t in np.linspace(.15,.87,8).tolist()],.036,paint,6),tube('cone',[q(t) for t in np.linspace(.0,.15,6).tolist()],lambda t:.006+.03*t,raw,20),tube('lead',[q(t) for t in np.linspace(-.005,.045,4).tolist()],lambda t:.004+.0115*t,ink,16),
  tube('ferrule',[q(t) for t in np.linspace(.86,.92,4).tolist()],.0385,brass,20),tube('eraser',[q(t) for t in np.linspace(.92,.985,6).tolist()],lambda t:.036*(1-t**4)+.003,rubber,20)]
 for i in range(3):tool.append(ball('hold.%d'%i,(R_HAND[0]-.03+.012*i,R_HAND[1]-.13,R_HAND[2]+.06-.058*i),(.07,.045,.034),glove))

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

for o in body+tool+lamp:
 if not o.parent:o.parent=root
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
cam=bpy.data.cameras.new('c');cam.lens=85;co_=bpy.data.objects.new('c',cam);S.collection.objects.link(co_);co_.location=(.33,-9.6,1.5);co_.rotation_euler=(Vector((.33,0,1.0))-co_.location).to_track_quat('-Z','Y').to_euler();S.camera=co_
if SCHOLAR:co_.location.x=-.06;co_.location.z=1.7;co_.rotation_euler=(Vector((-.06,0,1.09))-co_.location).to_track_quat('-Z','Y').to_euler()
cam.sensor_width=36;cam.lens=36*9.6/(3.2 if SCHOLAR else 3.86)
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
if SCHOLAR:
 root.rotation_euler=(0,0,radians(-5));neck.rotation_euler=(radians(9),radians(-5),radians(-9));bpy.context.view_layer.update()
 for sx in (-1,1):p=world_to_camera_view(S,co_,neck.matrix_world@Vector((.238*sx,-.59,.452)));marks.append([round(p.x*100,2),round(100-p.y*100,2)])
 r.filepath=os.path.join(OUT,'scholar.png');bpy.ops.render.render(write_still=True);print('EYES',marks,'DONE');sys.exit()
for i in ([FRAMES//2] if '--still' in args else range(FRAMES)):
 a=(i/(FRAMES-1)*2-1)*30
 root.rotation_euler=(0,0,radians(a*.42));neck.rotation_euler=(radians(3),radians(-4),radians(a*.62));bpy.context.view_layer.update()
 row=[]
 for e in eyes:
  p=world_to_camera_view(S,co_,e.matrix_world.translation);out=(e.matrix_world.to_quaternion()@Vector((0,-1,0)));nx=Vector((e.location.x/.66**2,e.location.y/.5**2,(e.location.z-.47)/.56**2)).normalized();nx=neck.matrix_world.to_quaternion()@nx
  row.append([round(p.x,4),round(1-p.y,4),round(max(.1,-nx.y),3)])
 at=lambda o:[round(k,4) for k in (lambda p:(p.x,1-p.y))(world_to_camera_view(S,co_,o.matrix_world.translation))]
 hand=lambda n:at(next(o for o in body if o.name==n))
 marks.append({'eyes':row,'hand':hand('hand.R'),'grip':hand('hand.L'),'soul':at(next(o for o in lamp if o.name=='hoop')) if False else at(so)})
 # Winter only changes his hood, so both seasons share one scythe and lantern.
 for layer in (('body',) if WINTER and '--still' not in args else ('body','scythe','lantern')):
  show={'body':body+head,'scythe':tool,'lantern':lamp}[layer]
  for o in body+head+tool+lamp:o.visible_camera=o in show or o in body+head;o.is_holdout=o not in show
  r.filepath=os.path.join(OUT,'%s-%02d.png'%(layer,i))
  if '--resume' in args and os.path.exists(r.filepath):continue
  bpy.ops.render.render(write_still=True)
json.dump(marks,open(os.path.join(OUT,'marks.json'),'w'));print('DONE',len(marks))
