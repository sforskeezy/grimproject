import {useEffect,useRef} from 'react'
import {winter} from './season'
import {reduced} from './dive'
import pose from './grim.json'
import {art} from './art'

// GRIM is modeled in Blender (art/grim.py) and rendered at a row of angles. The
// page blends between them, so he turns in 3D without loading a 3D engine. His
// cloak, scythe and eyes move separately on top of that.
export type Mood=''|'busy'|'no'|'happy'
type Sheets={body:ImageBitmap;tool:ImageBitmap;lamp:ImageBitmap}
const tail=winter?'-snow.webp':'.webp',last=pose.marks.length-1,{cell,columns}=pose
const clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a:number,b:number,t:number)=>a+(b-a)*t

// The hero and the scanner share one copy of the pictures.
let sheets:Promise<Sheets>|undefined
const load=()=>sheets??=Promise.all(['/grim-turn'+tail,'/grim-scythe.webp','/grim-lantern.webp'].map(async name=>{
 const r=await fetch(art(name));if(!r.ok)throw Error(name)
 return createImageBitmap(await r.blob())
})).then(([body,tool,lamp])=>{
 // A picture that doesn't fit the layout would cut him to pieces. Keep the still one.
 for(const [sheet,box] of [[body,pose.body],[tool,pose.tool],[lamp,pose.lamp]] as const)if(sheet.width!==columns*box[2]||sheet.height!==Math.ceil((last+1)/columns)*box[3])throw Error('Stale artwork')
 return {body,tool,lamp}
}).catch(e=>{sheets=undefined;throw e})

function animate(host:HTMLElement,canvas:HTMLCanvasElement,{body,tool,lamp}:Sheets,now:{mood:Mood;poked:number}){
 const ctx=canvas.getContext('2d')!,cloth=document.createElement('canvas'),fabric=cloth.getContext('2d')!,metal=document.createElement('canvas'),shine=metal.getContext('2d')!
 const still=reduced(),scene=host.closest('.scene'),root=document.documentElement
 let size=0,box=host.getBoundingClientRect(),visible=true,id=0,then=0,t=Math.random()*9
 let yaw=0,spin=0,swing=0,sway=0,hang=0,push=0,gx=0,gy=0,lid=0,slant=0,joy=0,wide=0
 let mx=0,my=0,moved=-9,glance=[0,0],nextGlance=2,blink=2.4,glint=3,poked=now.poked,pokedAt=-9
 const sparks:{x:number;y:number;a:number;k:number}[]=[]
 const flakes:{x:number;y:number;vx:number;vy:number;r:number;a:number}[]=[]
 const fit=()=>{
  const css=canvas.clientWidth;if(!css)return
  const n=Math.min(cell,Math.round(css*Math.min(devicePixelRatio,2)))
  if(n!==size){size=n;for(const c of [canvas,cloth,metal])c.width=c.height=n}
  if(still)draw(0)
 }
 // Adding both neighbors at partial strength is a true blend, edges included.
 const blend=(g:CanvasRenderingContext2D,sheet:ImageBitmap,f:number,[left,up,width,tall]:number[])=>{
  const a=Math.floor(f),k=f-a
  g.globalCompositeOperation='lighter'
  for(const [i,alpha] of [[a,1-k],[a+1,k]]){
   if(alpha<.004||i>last)continue
   g.globalAlpha=alpha;g.drawImage(sheet,i%columns*width,Math.floor(i/columns)*tall,width,tall,left/cell*size,up/cell*size,width/cell*size,tall/cell*size)
  }
  g.globalAlpha=1;g.globalCompositeOperation='source-over'
 }
 const eye=(x:number,y:number,turn:number,side:number)=>{
  const w=size*.043*turn*(1+wide*.12),h=size*.1*(1+wide*.16)
  const glow=ctx.createRadialGradient(x,y,0,x,y,size*.105);glow.addColorStop(0,'#ffcf8a66');glow.addColorStop(.45,'#ff9d4526');glow.addColorStop(1,'#ff8a3000')
  ctx.fillStyle=glow;ctx.globalAlpha=1-clamp(lid)*.6;ctx.fillRect(x-size*.11,y-size*.11,size*.22,size*.22);ctx.globalAlpha=1
  ctx.save();ctx.translate(x,y);ctx.rotate(-.07)
  const fill=ctx.createLinearGradient(0,-h/2,0,h/2);fill.addColorStop(0,'#fffdf6');fill.addColorStop(1,'#ffe2b0')
  if(joy>.5){
   ctx.strokeStyle=fill;ctx.lineWidth=size*.021;ctx.lineCap='round';ctx.beginPath();ctx.arc(0,h*.17,w*.82,Math.PI*1.08,Math.PI*1.92);ctx.stroke()
  }else{
   const top=-h/2+h*clamp(lid,0,.94),lean=slant*side*h*.2
   ctx.beginPath();ctx.moveTo(-w,top-lean);ctx.lineTo(w,top+lean);ctx.lineTo(w,h);ctx.lineTo(-w,h);ctx.clip()
   ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,w/2);ctx.fill()
  }
  ctx.restore()
 }
 const draw=(dt:number)=>{
  if(!size)return
  t+=dt
  if(now.poked!==poked){
   poked=now.poked;pokedAt=t;swing+=.05;spin+=4.5;push+=5
   for(let i=0;i<22;i++)flakes.push({x:.4+(Math.random()-.5)*.26,y:.12+Math.random()*.1,vx:(Math.random()-.5)*.5,vy:-.1-Math.random()*.22,r:.003+Math.random()*.006,a:1})
  }
  const falling=!!scene&&root.classList.contains('plunging')
  // Look at the pointer. When it rests, look around instead.
  if(t>nextGlance){nextGlance=t+1.8+Math.random()*3.4;glance=Math.random()<.35?[0,0]:[(Math.random()-.5)*1.5,(Math.random()-.5)*.9]}
  const watching=t-moved<4,[lx,ly]=falling?[0,.8]:now.mood==='busy'?[Math.sin(t*5.2)*.85,.5]:watching?[mx,my]:glance
  if(!still){
   // Settle exactly on a rendered angle, where the picture is sharpest.
   const goal=Math.round(clamp(lx*.95,-1,1)*last/2)/(last/2)
   spin+=((goal-yaw)*38-spin*9)*dt;yaw=clamp(yaw+spin*dt,-1,1)
   sway+=(clamp(spin,-2.5,2.5)-sway)*Math.min(1,dt*5)
   swing+=(-sway*.03-swing)*Math.min(1,dt*3.2)
   // The lantern is a real pendulum, so it keeps swinging after he stops.
   push+=(-hang*34-push*1.5+sway*2.6)*dt;hang+=push*dt
   const ease=Math.min(1,dt*13);gx+=(lx-gx)*ease;gy+=(ly-gy)*ease
   const drowsy=!falling&&!now.mood&&t-moved>30&&t-pokedAt>30?.5:0
   if(t>blink+.15)blink=t+(Math.random()<.2?.12:2.2+Math.random()*3.6)
   const shut=t>blink?Math.sin((t-blink)/.15*Math.PI):0
   lid+=(Math.max(now.mood==='no'?.34:now.mood==='busy'?.26:drowsy,shut)-lid)*Math.min(1,dt*(shut?42:14))
   slant+=((now.mood==='no'?1:0)-slant)*ease;wide+=((falling?1:0)-wide)*ease
   joy=t-pokedAt<1.3||now.mood==='happy'?1:0
  }else{joy=now.mood==='happy'?1:0;slant=now.mood==='no'?1:0;lid=slant*.34}
  const f=(yaw*.5+.5)*last,a=Math.floor(f),b=Math.min(last,a+1),k=f-a,A=pose.marks[a],B=pose.marks[b]
  const at=(p:number[],q:number[])=>[mix(p[0],q[0],k)*size,mix(p[1],q[1],k)*size]
  fabric.clearRect(0,0,size,size);blend(fabric,body,f,pose.body)
  ctx.clearRect(0,0,size,size)
  // The hem and the tip of the hood lag behind in thin slices. The middle is solid.
  const slice=Math.max(2,Math.round(size/190)),tip=Math.round(size*.19),hem=Math.round(size*.72)
  ctx.drawImage(cloth,0,tip,size,hem-tip,0,tip,size,hem-tip)
  for(let y=hem;y<size;y+=slice){
   const v=(y-hem)/(size-hem),h=Math.min(slice,size-y)
   ctx.drawImage(cloth,0,y,size,h,size*v**1.4*(Math.sin(t*2.1-v*3.4)*.017-sway*.022),y,size,h)
  }
  for(let y=0;y<tip;y+=slice){
   const v=1-y/tip,h=Math.min(slice,tip-y)
   ctx.drawImage(cloth,0,y,size,h,size*v**1.7*(Math.sin(t*1.7+1-v*1.2)*.011-sway*.02),y,size,h)
  }
  const [hx,hy]=at(A.hand,B.hand)
  shine.clearRect(0,0,size,size);blend(shine,tool,f,pose.tool)
  // Now and then the light runs along the blade.
  if(t>glint+.9)glint=t+5+Math.random()*5
  if(t>glint){
   const x=mix(.6,1.1,(t-glint)/.9)*size,g=shine.createLinearGradient(x-size*.07,0,x+size*.07,size*.05)
   g.addColorStop(0,'#fff0');g.addColorStop(.5,'#ffffffc0');g.addColorStop(1,'#fff0')
   shine.globalCompositeOperation='source-atop';shine.fillStyle=g;shine.fillRect(size*.64,0,size,size*.56);shine.globalCompositeOperation='source-over'
  }
  ctx.save();ctx.translate(hx,hy);ctx.rotate(swing+Math.sin(t*1.45)*.013);ctx.translate(-hx,-hy);ctx.drawImage(metal,0,0)
  ctx.restore()
  // The lantern hangs from his other hand and its flame never holds still.
  const [gx0,gy0]=at(A.grip,B.grip),[sx,sy]=at(A.soul,B.soul)
  shine.clearRect(0,0,size,size);blend(shine,lamp,f,pose.lamp)
  ctx.save();ctx.translate(gx0,gy0);ctx.rotate(hang+Math.sin(t*1.25+.8)*.045);ctx.translate(-gx0,-gy0);ctx.drawImage(metal,0,0)
  const beat=.8+.1*Math.sin(t*9.1)+.07*Math.sin(t*14.7+1)+.06*Math.sin(t*23)
  ctx.globalCompositeOperation='lighter'
  for(const [r,color,alpha] of [[.15,'#ff8420',.42],[.05,'#ffc46a',.75]] as const){
   const g=ctx.createRadialGradient(sx,sy,0,sx,sy,size*r*beat);g.addColorStop(0,color);g.addColorStop(.4,color+'55');g.addColorStop(1,color+'00')
   ctx.globalAlpha=alpha*beat;ctx.fillStyle=g;ctx.fillRect(sx-size*r,sy-size*r,size*r*2,size*r*2)
  }
  if(!still&&Math.random()<dt*2.2)sparks.push({x:sx/size+(Math.random()-.5)*.03,y:sy/size-.03,a:1,k:Math.random()*7})
  for(let i=sparks.length;i--;){
   const p=sparks[i];p.y-=dt*.055;p.x+=Math.sin(t*3+p.k)*dt*.018;p.a-=dt*.6
   if(p.a<=0){sparks.splice(i,1);continue}
   ctx.globalAlpha=p.a;ctx.fillStyle='#ffab4d';ctx.beginPath();ctx.arc(p.x*size,p.y*size,size*.0034,0,7);ctx.fill()
  }
  ctx.restore()
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1
  A.eyes.forEach((p,i)=>{
   const [x,y]=at(p,B.eyes[i]);eye(x+gx*size*.021,y+gy*size*.024,clamp(mix(p[2],B.eyes[i][2],k)*1.04),i?-1:1)
  })
  for(let i=flakes.length;i--;){
   const p=flakes[i];p.vy+=dt*.75;p.x+=p.vx*dt;p.y+=p.vy*dt;p.a-=dt*.85
   if(p.a<=0){flakes.splice(i,1);continue}
   ctx.globalAlpha=p.a;ctx.fillStyle=winter?'#fff':'#ff8a3c';ctx.beginPath();ctx.arc(p.x*size,p.y*size,p.r*size,0,7);ctx.fill()
  }
  ctx.globalAlpha=1
 }
 let tick=0
 const loop=(ms:number)=>{
  id=requestAnimationFrame(loop)
  // Leave the frame budget to the fall while it runs.
  if(scene?.classList.contains('aloft')||(scene&&root.classList.contains('plunging')&&++tick%3))return
  const dt=Math.min(.05,(ms-then)/1000);then=ms;draw(dt)
 }
 const look=(e:PointerEvent)=>{
  if(!visible)return
  moved=t;mx=clamp((e.clientX-box.left-box.width*.42)/(innerWidth*.42),-1,1);my=clamp((e.clientY-box.top-box.height*.4)/(innerHeight*.5),-1,1)
 }
 const measure=()=>{box=host.getBoundingClientRect()}
 const rest=()=>{moved=-9}
 const grow=new ResizeObserver(()=>{fit();measure()}),io=new IntersectionObserver(([e])=>{
  visible=e.isIntersecting;cancelAnimationFrame(id);measure()
  if(visible&&!still){then=performance.now();id=requestAnimationFrame(loop)}
 })
 fit();draw(0);grow.observe(canvas);io.observe(host)
 if(!still){addEventListener('pointermove',look,{passive:true});addEventListener('scroll',measure,{passive:true});root.addEventListener('pointerleave',rest)}
 return ()=>{cancelAnimationFrame(id);grow.disconnect();io.disconnect();removeEventListener('pointermove',look);removeEventListener('scroll',measure);root.removeEventListener('pointerleave',rest)}
}

export function Reaper({eager=false,alt='',mood='',poked=0}:{eager?:boolean;alt?:string;mood?:Mood;poked?:number}){
 const host=useRef<HTMLSpanElement>(null),state=useRef({mood,poked})
 state.current.mood=mood;state.current.poked=poked
 useEffect(()=>{
  let stop=()=>{},gone=false
  const el=host.current!
  load().then(s=>{
   if(gone)return
   stop=animate(el,el.querySelector('canvas')!,s,state.current);el.classList.add('live')
  }).catch(()=>{})
  return ()=>{gone=true;stop()}
 // With less motion he is a still picture, redrawn when his mood changes.
 },[reduced()?mood:''])
 return <span className="reaper" ref={host}><img alt={alt} draggable={false} fetchPriority={eager?'high':'auto'} src={art('/grim'+tail)}/><canvas aria-hidden/></span>
}
