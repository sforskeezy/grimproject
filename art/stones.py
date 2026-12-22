# Builds and renders the Graveyard's three gravestones, lit like GRIM. Run with Blender:
#   blender -b -P art/stones.py -- <out folder> [--winter] [--size 460] [--samples 128]
# Then pack them:  python3 art/stones.py pack <winter folder> <everyday folder>
import sys,os,subprocess
if len(sys.argv)>1 and sys.argv[1]=='pack':
 for folder,tail in ((sys.argv[2],'-snow'),(sys.argv[3],'')):
  subprocess.run(['ffmpeg','-loglevel','error','-y']+[a for i in range(3) for a in ('-i','%s/stone%d.png'%(folder,i))]+['-filter_complex','hstack=3','-frames:v','1','/tmp/stones.png'],check=True)
  subprocess.run(['cwebp','-quiet','-q','74','-alpha_q','80','-m','6','/tmp/stones.png','-o','public/stones'+tail+'.webp'],check=True)
 sys.exit()
import bpy,bmesh
from math import *
from mathutils import Vector,noise
args=sys.argv[sys.argv.index('--')+1:]
def opt(n,d):return type(d)(args[args.index('--'+n)+1]) if '--'+n in args else d
OUT=args[0];WINTER='--winter' in args;SIZE=opt('size',460);SAMPLES=opt('samples',128)
os.makedirs(OUT,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
def srgb(h):
 c=[int(h[i:i+2],16)/255 for i in (0,2,4)];return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]+[1]
def material(name,a,b,scale,bump,**k):
 m=bpy.data.materials.new(name);m.use_nodes=True;t=m.node_tree;p=t.nodes['Principled BSDF']
 c=t.nodes.new('ShaderNodeTexCoord');n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=6;n.inputs['Roughness'].default_value=.62
 r=t.nodes.new('ShaderNodeValToRGB');e=r.color_ramp.elements;e[0].position=.36;e[0].color=srgb(a);e[1].position=.64;e[1].color=srgb(b)
 u=t.nodes.new('ShaderNodeBump');u.inputs['Strength'].default_value=bump;u.inputs['Distance'].default_value=.02
 t.links.new(c.outputs['Object'],n.inputs['Vector']);t.links.new(n.outputs[0],r.inputs[0]);t.links.new(r.outputs[0],p.inputs['Base Color']);t.links.new(n.outputs[0],u.inputs['Height']);t.links.new(u.outputs[0],p.inputs['Normal'])
 for key,v in k.items():p.inputs[key.replace('_',' ')].default_value=v
 return m
rock=material('rock','a9adba','c3c5cd',2.6,.28,Roughness=.82);foot=material('foot','9498a8','aeb1bd',3,.3,Roughness=.85)
snow=material('snow','f3f8ff','ffffff',4,.1,Roughness=.6,Subsurface_Weight=.35,Subsurface_Radius=(.09,.11,.14))
turf=material('turf','5f8b4a','7fa95c',9,.5,Roughness=.9);blades=material('blades','6d9a4f','93bb66',3,0,Roughness=.8)
arc=lambda cx,cz,rx,rz,a,b,n:[(cx+rx*cos(radians(a+(b-a)*i/n)),cz+rz*sin(radians(a+(b-a)*i/n))) for i in range(n+1)]
W=.8
shapes=[
 # A round top, a pointed top on shoulders, and a low square stone with cut corners.
 [(-W,0),(W,0)]+arc(0,1.2,W,.72,0,180,40),
 [(-W,0),(W,0),(W,1.3)]+arc(W,1.5,.17,.2,270,180,8)+arc(-.02,1.42,.68,.62,8,82,16)+[(0,2.1)]+arc(.02,1.42,.68,.62,98,172,16)+arc(-W,1.5,.17,.2,0,-90,8)+[(-W,1.3)],
 [(-W,0),(W,0),(W,1.42)]+arc(W,1.68,.26,.26,270,180,10)+[(.5,1.78),(-.5,1.78)]+arc(-W,1.68,.26,.26,0,-90,10),
]
def slab(name,pts,depth,mat,round_=.07,seed=0,wear=.018):
 me=bpy.data.meshes.new(name);bm=bmesh.new();f=bm.faces.new([bm.verts.new((x,-depth/2,z)) for x,z in pts])
 for v in bmesh.ops.extrude_face_region(bm,geom=[f])['geom']:
  if isinstance(v,bmesh.types.BMVert):v.co.y+=depth
 bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(me);bm.free()
 o=bpy.data.objects.new(name,me);S.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True)
 b=o.modifiers.new('b','BEVEL');b.width=round_;b.segments=4;b.limit_method='ANGLE';b.angle_limit=radians(50)
 r=o.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=.022
 s=o.modifiers.new('s','SMOOTH');s.iterations=6
 bpy.ops.object.convert(target='MESH');o.select_set(False)
 for v in o.data.vertices:
  # Old stone: soft dents, and more taken off the edges than the face.
  p=Vector(v.co);k=noise.noise(p*2.3+Vector((seed,3,1)))*.7+noise.noise(p*6+Vector((seed,0,9)))*.3
  v.co+=v.normal*wear*k*(1.6 if abs(v.normal.y)<.8 else .35)
 o.data.materials.append(mat)
 for p in o.data.polygons:p.use_smooth=True
 return o
def drift(o,low,thick,seed):
 # Snow keeps to whatever faces up, and hangs a little over the edge.
 me=o.data.copy();c=bpy.data.objects.new('snow',me);S.collection.objects.link(c);bm=bmesh.new();bm.from_mesh(me);bm.normal_update()
 bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.normal.z+.42*noise.noise(f.calc_center_median()*3.4+Vector((seed,0,0)))<low],context='FACES')
 for v in bm.verts:v.co+=Vector((0,0,thick*(.12+.55*noise.noise(v.co*2.7+Vector((seed,5,0))))))
 bm.to_mesh(me);bm.free();me.materials.clear();me.materials.append(snow)
 bpy.context.view_layer.objects.active=c;c.select_set(True)
 t=c.modifiers.new('t','SOLIDIFY');t.thickness=thick;t.offset=-.1
 r=c.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=.02
 s=c.modifiers.new('s','SMOOTH');s.iterations=14;s.factor=.6
 bpy.ops.object.convert(target='MESH');c.select_set(False)
 for p in c.data.polygons:p.use_smooth=True
 return c
def mound(mat,seed):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=160,ring_count=90,location=(0,0,0));o=bpy.context.object;o.scale=(1.16,.62,.2);bpy.ops.object.transform_apply(scale=True,location=True)
 for v in o.data.vertices:v.co.z=v.co.z*(1+.35*noise.noise(v.co*2.2+Vector((seed,0,0))))+.02*noise.noise(v.co*7);v.co.z=max(-.02,v.co.z)
 o.data.materials.append(mat);bpy.ops.object.shade_smooth();return o
def grass(seed):
 bm=bmesh.new();import random;R=random.Random(seed)
 for i in range(420):
  a=R.uniform(0,2*pi);k=sqrt(R.random());x,y=1.12*k*cos(a),.58*k*sin(a)-.06;h=R.uniform(.07,.17)*(1.25-k*.5);z=.19*sqrt(max(0,1-k*k))-.02;l=R.uniform(-.05,.05);w=.011
  q=[bm.verts.new((x-w,y,z)),bm.verts.new((x+w,y,z)),bm.verts.new((x+w*.7+l*.5,y,z+h*.6)),bm.verts.new((x+l,y-.01,z+h)),bm.verts.new((x-w*.7+l*.5,y,z+h*.6))];bm.faces.new(q)
 me=bpy.data.meshes.new('g');bm.to_mesh(me);bm.free();o=bpy.data.objects.new('g',me);S.collection.objects.link(o);me.materials.append(blades);return o
w=bpy.data.worlds.new('sky');S.world=w;w.use_nodes=True;bg=w.node_tree.nodes['Background'];bg.inputs[0].default_value=srgb('dcebfb' if WINTER else 'e6eefa');bg.inputs[1].default_value=.8
def area(at,size,power,color):
 l=bpy.data.lights.new('l','AREA');l.size=size;l.energy=power;l.color=srgb(color)[:3];o=bpy.data.objects.new('l',l);S.collection.objects.link(o);o.location=at;o.rotation_euler=(Vector((0,0,.9))-Vector(at)).to_track_quat('-Z','Y').to_euler()
area((3.4,-3.8,4.6),1.5,330,'fff0d8');area((-4.2,-.6,2.6),2.2,130,'8fc7ff');area((2.6,3.2,3),1.6,170,'ffe2bd')
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);S.collection.objects.link(co);co.location=(0,-9.5,2.0);co.rotation_euler=(Vector((0,0,1.08))-co.location).to_track_quat('-Z','Y').to_euler();S.camera=co
cam.sensor_width=36;cam.lens=36*9.5/2.62
r=S.render;r.engine='CYCLES';r.film_transparent=True;r.resolution_x=r.resolution_y=SIZE;r.image_settings.file_format='PNG';r.image_settings.color_mode='RGBA'
C=S.cycles;C.samples=SAMPLES;C.use_denoising=True;C.max_bounces=5
try:
 pr=bpy.context.preferences.addons['cycles'].preferences;pr.compute_device_type='METAL';pr.get_devices()
 for d in pr.devices:d.use=True
 C.device='GPU'
except Exception as x:print('CPU render',x)
S.view_settings.view_transform='Khronos PBR Neutral';S.view_settings.exposure=-.1
for i,pts in enumerate(shapes):
 a=slab('stone',pts,.36,rock,seed=i*7);a.rotation_euler=(radians(-2),0,radians((-7,6,-4)[i]));a.location.z=.13
 b=slab('plinth',[(-.95,0),(.95,0),(.95,.2),(-.95,.2)],.6,foot,.05,seed=i*7+3);b.rotation_euler.z=a.rotation_euler.z;b.location.z=.05
 made=[a,b,mound(snow if WINTER else turf,i*5)]
 if WINTER:
  for o,low,t in ((a,.42,.2),(b,.7,.13)):c=drift(o,low,t,i*4);c.location=o.location;c.rotation_euler=o.rotation_euler;made.append(c)
 else:made.append(grass(i))
 r.filepath=os.path.join(OUT,'stone%d.png'%i);bpy.ops.render.render(write_still=True)
 for o in made:bpy.data.objects.remove(o,do_unlink=True)
print('DONE')
