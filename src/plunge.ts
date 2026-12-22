import {rng} from './brain'
import {art} from './art'

// The fall between the hero and the scanner. The camera looks straight down.
// Everything is a function of scroll progress and distance, so it also runs
// backwards when the visitor scrolls up.

const depth=26,deckAt=.11,perProgress=46
type Puff={x:number;y:number;z:number;size:number;cos:number;sin:number;flip:number;art:number;deck:boolean}
export type Plunge={ready:()=>boolean;draw:(p:number,speed:number,distance:number,quality:number)=>void;clear:()=>void;dispose:()=>void}

const clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x))
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}

export const supportsPlunge=()=>{
 try{
  const gl=document.createElement('canvas').getContext('webgl2')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return !!gl
 }catch{return false}
}

const screenVertex=`#version 300 es
in vec2 a;out vec2 at;void main(){at=a;gl_Position=vec4(a,0.,1.);}`
// The close-up is nested inside the wide view at its true scale and position,
// so the zoom is continuous and never cuts between pictures.
const landFragment=`#version 300 es
precision highp float;
in vec2 at;out vec4 color;
uniform sampler2D wide,near;uniform vec2 span;uniform float zoom,blur,haze,show,turn;uniform int taps;
const vec2 center=vec2(.4969,.4770);
vec3 land(vec2 g){
 vec2 l=(g-vec2(.4990,.4761))*4.95+vec2(.5020,.4785);
 vec2 edge=min(l,1.-l);
 return mix(texture(wide,g).rgb,texture(near,l).rgb,smoothstep(0.,.17,min(edge.x,edge.y)));
}
void main(){
 vec2 q=at*span*vec2(.5,-.5);
 float r=length(q);
 q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q;
 float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
 vec3 sum=vec3(0.);
 for(int i=0;i<taps;i++)sum+=land(center+q*(1.-blur*(float(i)+grain)/float(taps))/zoom);
 vec3 c=sum/float(taps);
 c=mix(c,vec3(.62,.79,.95),clamp(haze+r*r*(.35+haze),0.,.9));
 color=vec4(c+(grain-.5)*.018,1.)*show;
}`
const coverFragment=`#version 300 es
precision mediump float;in vec2 at;out vec4 color;uniform vec4 tint;void main(){color=tint;}`
const puffVertex=`#version 300 es
in vec2 a;out vec2 uv;
uniform vec4 pos,spin;uniform vec2 lens;uniform float smear;
void main(){
 vec2 q=a*vec2(1.,.6)*pos.w;
 q=mat2(spin.x,spin.y,-spin.y,spin.x)*q;
 vec2 axis=normalize(pos.xy+vec2(.001));
 vec2 n=(pos.xy+q)/pos.z;
 // Pull the outer side of each cloud outwards, the way a fast shutter would.
 n+=axis*smear*(dot(axis,q)/pos.w*.5+.5)*length(n);
 uv=vec2(a.x*spin.z,-a.y)*.5+.5;
 gl_Position=vec4(n*lens,0.,1.);
}`
const puffFragment=`#version 300 es
precision mediump float;
in vec2 uv;out vec4 color;uniform sampler2D art;uniform float alpha;
void main(){color=texture(art,uv)*alpha;}`
const streakVertex=`#version 300 es
in vec4 seed;in vec2 a;out float fade;
uniform float distance,speed,depth;uniform vec2 lens,range;
void main(){
 float z=mod(seed.z-distance*1.35,depth)+.12;
 float tail=z+.15+speed*3.6;
 vec2 dir=normalize(seed.xy);
 vec2 n=seed.xy/mix(z,tail,a.x)+vec2(-dir.y,dir.x)*a.y*(.0035+seed.w*.004)/z;
 float inside=step(range.x,z)*step(z,range.y);
 fade=inside*(1.-a.x)*smoothstep(depth,depth*.5,z)*(.25+seed.w*.6);
 gl_Position=vec4(n*lens,0.,1.);
}`
const streakFragment=`#version 300 es
precision mediump float;in float fade;out vec4 color;uniform float alpha;
void main(){color=vec4(fade*alpha);}`

function program(gl:WebGL2RenderingContext,vertex:string,fragment:string){
 const made=gl.createProgram()!
 for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
  const shader=gl.createShader(type)!
  gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(made,shader);gl.deleteShader(shader)
 }
 gl.linkProgram(made)
 if(!gl.getProgramParameter(made,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(made)||'Shader failed')
 const known=new Map<string,WebGLUniformLocation|null>()
 return {made,at:(name:string)=>{
  if(!known.has(name))known.set(name,gl.getUniformLocation(made,name))
  return known.get(name)!
 }}
}

function stage(canvas:HTMLCanvasElement,puffs:Puff[],sources:string[]){
 const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:'high-performance'})
 if(!gl)throw Error('No WebGL')
 const puff=program(gl,puffVertex,puffFragment),streak=program(gl,streakVertex,streakFragment)
 const land=program(gl,screenVertex,landFragment),cover=program(gl,screenVertex,coverFragment)
 const quad=gl.createVertexArray(),lines=gl.createVertexArray()
 // The land and the clouds share one quad.
 const corners=(vao:WebGLVertexArrayObject|null,slots:number[])=>{
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW)
  for(const slot of new Set(slots)){gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,2,gl.FLOAT,false,0,0)}
 }
 corners(quad,[puff,land,cover].map(x=>gl.getAttribLocation(x.made,'a')))
 const random=rng(77),count=96,data:number[]=[]
 for(let i=0;i<count;i++){
  const angle=random()*Math.PI*2,r=.35+random()*3.4,seed=[Math.cos(angle)*r,Math.sin(angle)*r,random()*depth,random()]
  for(const [x,y] of [[0,-1],[1,-1],[0,1],[0,1],[1,-1],[1,1]])data.push(...seed,x,y)
 }
 gl.bindVertexArray(lines);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW)
 for(const [name,size,offset] of [['seed',4,0],['a',2,16]] as const){
  const slot=gl.getAttribLocation(streak.made,name)
  gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,size,gl.FLOAT,false,24,offset)
 }
 const textures:(WebGLTexture|null)[]=sources.map(()=>null)
 let gone=false
 const upload=(image:ImageBitmap,i:number)=>{
  const texture=gl.createTexture()
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.generateMipmap(gl.TEXTURE_2D);image.close()
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  // From the very top the frame is slightly wider than the picture. Mirror past its edge.
  const wrap=i===3?gl.MIRRORED_REPEAT:gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap)
  textures[i]=texture
 }
 // Decode off the main thread and hand over one picture at a time, so nothing
 // big is left to do on the first frame of the fall.
 const prepare=async()=>{
  for(const [i,src] of sources.entries()){
   const image=await createImageBitmap(await (await fetch(src)).blob(),{premultiplyAlpha:'premultiply'})
   await new Promise(done=>setTimeout(done,30))
   if(gone||gl.isContextLost())return
   upload(image,i)
  }
  if(!busy){for(const p of [.1,.3,.7])draw(p,.5,p*46,1);clear()}
 }
 let busy=false
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)

 function draw(p:number,speed:number,distance:number,quality:number){
  // A fixed pixel budget keeps a 4K monitor as cheap as a laptop. Clouds are soft, so it doesn't show.
  const area=canvas.clientWidth*canvas.clientHeight
  if(!area)return
  const scale=Math.min(devicePixelRatio,1.25,Math.sqrt(1.5e6/area))*quality,w=Math.round(canvas.clientWidth*scale),h=Math.round(canvas.clientHeight*scale)
  if(!w||!h||gl!.isContextLost())return
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const g=gl!
  g.viewport(0,0,w,h)
  const deck=.1*Math.exp(-(((p-deckAt)/.045)**2)),mist=smooth(.68,.86,p),veil=Math.max(deck,mist)
  const [r,gr,b]=mist>deck?[.969,.965,.953]:[.93,.96,1]
  g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT)
  // A wider lens at speed. Portrait screens use a tighter one to keep clouds in frame.
  const focal=1.3-speed*.34,aspect=w/h,lens=aspect>1?[focal/aspect*1.25,focal*1.25]:[focal*1.35,focal*aspect*1.35]
  if(textures[3]&&textures[4]){
   const k=clamp(p/.88),long=Math.max(w,h)
   g.bindVertexArray(quad);g.useProgram(land.made)
   for(const [slot,name] of [[3,'wide'],[4,'near']] as const){
    g.activeTexture(g.TEXTURE0+slot);g.bindTexture(g.TEXTURE_2D,textures[slot]);g.uniform1i(land.at(name),slot)
   }
   g.uniform2f(land.at('span'),w/long,h/long)
   g.uniform1f(land.at('zoom'),1.75*Math.exp(k**1.3*Math.log(6.5)))
   g.uniform1i(land.at('taps'),speed<.04?1:speed<.3?4:6)
   g.uniform1f(land.at('blur'),.004+speed*.19)
   g.uniform1f(land.at('haze'),.3*(1-smooth(.05,.5,k)))
   g.uniform1f(land.at('turn'),(1-k)*.22-.04)
   g.uniform1f(land.at('show'),smooth(.075,.16,p))
   g.drawArrays(g.TRIANGLE_STRIP,0,4)
  }
  const wind=smooth(.02,.1,p)*(1-smooth(.66,.8,p))
  g.useProgram(streak.made);g.bindVertexArray(lines)
  g.uniform1f(streak.at('distance'),distance);g.uniform1f(streak.at('speed'),speed);g.uniform1f(streak.at('depth'),depth)
  g.uniform2f(streak.at('lens'),lens[0],lens[1]);g.uniform2f(streak.at('range'),0,depth+1)
  g.uniform1f(streak.at('alpha'),wind*(.3+speed*.6));g.drawArrays(g.TRIANGLES,0,count*6)

  // Thick air up high, thinning out so the graveyard reads clearly near the end.
  const air=smooth(.01,.08,p)*(1-.35*smooth(.2,.4,p)-.45*smooth(.45,.7,p))
  const list:[number,number,Puff][]=[]
  for(const c of puffs){
   const z=c.deck?(deckAt-p)*perProgress+c.z:((c.z-distance)%depth+depth)%depth+.1
   if(z<.14||z>depth+1)continue
   const alpha=smooth(.5,2.6,z)*(1-smooth(depth*.62,depth,z))*(c.deck?1:air)
    // Fade by where the inner edge lands on screen, so none cross the middle.
    *smooth(.06,.34,(Math.abs(c.x)-c.size*.62)/z*lens[0])
   if(alpha>.012)list.push([z,alpha,c])
  }
  list.sort((a,b)=>b[0]-a[0])
  g.useProgram(puff.made);g.bindVertexArray(quad);g.activeTexture(g.TEXTURE0);g.uniform1i(puff.at('art'),0)
  g.uniform2f(puff.at('lens'),lens[0],lens[1]);g.uniform1f(puff.at('smear'),speed*.5)
  let bound=-1
  for(const [z,alpha,c] of list){
   if(!textures[c.art])continue
   if(bound!==c.art){g.bindTexture(g.TEXTURE_2D,textures[c.art]);bound=c.art}
   g.uniform4f(puff.at('pos'),c.x,c.y,z,c.size);g.uniform4f(puff.at('spin'),c.cos,c.sin,c.flip,0)
   g.uniform1f(puff.at('alpha'),alpha);g.drawArrays(g.TRIANGLE_STRIP,0,4)
  }
  if(veil>.004){
   g.bindVertexArray(quad);g.useProgram(cover.made);g.uniform4f(cover.at('tint'),r*veil,gr*veil,b*veil,veil);g.drawArrays(g.TRIANGLE_STRIP,0,4)
  }
 }
 const clear=()=>{busy=false;if(!gl.isContextLost()){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)}}
 prepare().catch(()=>{})
 return {ready:()=>!!textures[3]&&!!textures[4],draw:(...a:Parameters<typeof draw>)=>{busy=true;draw(...a)},clear,
  // The canvas can be reused by a remount, so free the memory but keep the context.
  dispose:()=>{gone=true;textures.forEach(t=>gl.deleteTexture(t));for(const x of [puff,streak,land,cover])gl.deleteProgram(x.made)}}
}

export function createPlunge(canvas:HTMLCanvasElement,snow:boolean):Plunge|null{
 const random=rng(4021),puffs:Puff[]=[]
 const add=(r:number,z:number,size:number,deck:boolean)=>{
  const side=puffs.length%2?1:-1,turn=(random()-.5)*1.1
  puffs.push({x:side*r,y:(random()-.55)*2.6,z,size,cos:Math.cos(turn),sin:Math.sin(turn),flip:random()>.5?1:-1,art:Math.floor(random()*3),deck})
 }
 // Clouds line both sides, continuing the hero's own banks. The way down is clear.
 for(let i=0;i<34;i++)add(1.35+random()*2.1,(i+random())/34*depth,.8+random()*1.2,false)
 for(let i=0;i<8;i++)add(1.7+random()*1.5,.6+random()*4,1.3+random()*1.1,true)
 const suffix=snow?'-snow.webp':'.webp'
 try{return stage(canvas,puffs,['/cloud3.webp','/cloud4.webp','/cloud7.webp','/land-high'+suffix,'/land-low'+suffix].map(art))}
 catch(e){console.warn('Fall unavailable',e instanceof Error?e.message:'');return null}
}
