import {useEffect,useRef} from 'react'
import {rng} from './brain'
import {reduced} from './dive'
import {groups} from './model'

type Live={w:Float32Array;vals:number[];off:number[];hot:number}
// One strand per weight: 224 from the inputs to 16 knots, then 16 on to the guess.
type Strand={i:number;j:number;g:number;c:number[];rest:[number,number];heft:number;hue:number;show:number;x:number;y:number;vx:number;vy:number;dx:number;dy:number;ux:number;uy:number;phase:number}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const paper=[248,246,242],buying=[255,112,28],quiet=[38,46,74]
const tint=(hue:number,strength:number)=>{
 const t=hue*.5+.5;return 'rgb('+paper.map((p,n)=>Math.round(mix(p,mix(buying[n],quiet[n],t),strength))).join()+')'
}

export function Tangle(props:Live){
 const el=useRef<HTMLCanvasElement>(null),live=useRef(props),wake=useRef(()=>{})
 live.current=props
 useEffect(()=>wake.current(),[props.w,props.vals,props.off,props.hot])
 useEffect(()=>{
  const canvas=el.current!,ctx=canvas.getContext('2d')!,still=reduced(),r=rng(77),spread=()=>(r()-.5)*2
  const knots=Array.from({length:16},(_,i)=>({u:.5+spread()*.44,v:(i+.5)/16+spread()*.03,x:0,y:0,vx:0,vy:0,size:4,hue:0}))
  const strands:Strand[]=[]
  const add=(i:number,j:number,g:number)=>strands.push({i,j,g,c:[.3+r()*.62,spread(),.3+r()*.62,spread()],rest:[r(),r()],heft:0,hue:0,show:0,x:NaN,y:0,vx:0,vy:0,dx:0,dy:0,ux:0,uy:0,phase:r()*7})
  for(let i=0;i<16;i++){groups.forEach((js,g)=>js.forEach(j=>add(i,j,g)));add(i,-1,-1)}
  let W=0,H=0,left=0,mid=[0,0],end=[0,0],narrow=false,id=0,visible=false,then=0,t=0,held=-1,first=true
  const mouse={x:-1e3,y:-1e3,vx:0,vy:0}
  const fit=()=>{
   W=canvas.clientWidth;H=canvas.clientHeight;if(!W)return
   const scale=Math.min(devicePixelRatio,2);canvas.width=W*scale;canvas.height=H*scale;ctx.setTransform(scale,0,0,scale,0,0)
   narrow=innerWidth<=820;left=narrow?118:158;mid=narrow?[W*.62,W*.97]:[W*.47,W*.63];end=narrow?[W*.5,H-2]:[W-292,H*.5]
   for(const s of strands)s.x=NaN
   for(const k of knots){k.x=mix(mid[0],mid[1],k.u);k.y=mix(H*.05,H*(narrow?.86:.95),k.v)}
   draw(0)
  }
  // Where a strand runs, as the four points of a curve.
  const curve=(s:Strand)=>{
   const k=knots[s.i],out=s.j<0,x0=out?k.x:s.x,y0=out?k.y:s.y,x1=out?end[0]:k.x,y1=out?end[1]:k.y,dx=x1-x0
   const loose=H*(out?.2:.48),sway=still?0:Math.sin(t*.7+s.phase)*5,keep=(y:number)=>Math.max(-H*.06,Math.min(H*1.06,y))
   return [x0,y0,x0+dx*s.c[0]+s.dx,keep(y0+s.c[1]*loose)+s.dy+sway,x1-dx*s.c[2]+s.dx,keep(y1+s.c[3]*loose)+s.dy-sway,x1,y1]
  }
  const on=(q:number[],k:number)=>{const m=1-k,a=m*m*m,b=3*m*m*k,c=3*m*k*k,d=k*k*k;return [a*q[0]+b*q[2]+c*q[4]+d*q[6],a*q[1]+b*q[3]+c*q[5]+d*q[7]]}
  const draw=(dt:number)=>{
   const {w,vals,off,hot}=live.current,jump=still||first;t+=dt
   const pull=strands.map(s=>s.j<0?0:w[15*s.i+s.j]*vals[s.j]),most=Math.max(...pull.map(Math.abs))||1
   const h=knots.map((_,i)=>Math.tanh(vals.reduce((a,v,j)=>a+w[15*i+j]*v,w[15*i+14]))),peak=Math.max(...h.map((v,i)=>Math.abs(v*w[240+i])))||1
   const ease=jump?1:1-Math.exp(-dt*7)
   knots.forEach((k,i)=>{
    const hx=mix(mid[0],mid[1],k.u),hy=mix(H*.05,H*(narrow?.86:.95),k.v),says=h[i]*w[240+i]
    if(held===i){k.x=mix(k.x,mouse.x,.4);k.y=mix(k.y,mouse.y,.4);k.vx=k.vy=0}
    else if(dt){k.vx+=((hx-k.x)*90-k.vx*5)*dt;k.vy+=((hy-k.y)*90-k.vy*5)*dt;k.x+=k.vx*dt;k.y+=k.vy*dt}
    k.size=mix(k.size,4+6*Math.sqrt(Math.abs(says)/peak),ease);k.hue=mix(k.hue,Math.sign(says),ease)
   })
   strands.forEach((s,n)=>{
    const out=s.j<0,gone=!out&&off.includes(s.g),v=out?h[s.i]*w[240+s.i]:pull[n]*w[240+s.i]
    s.heft=mix(s.heft,gone?.3:Math.sqrt(Math.abs(out?v/peak:pull[n]/most)),ease)
    s.hue=mix(s.hue,Math.sign(v),ease);s.show=mix(s.show,hot<0?1:out?.25:s.g===hot?1:.12,ease)
    if(out)return
    // Unplugged strands let go of the wall and pile up on the floor.
    const tx=gone?mix(left+20,mid[0],s.rest[0]):left,ty=gone?H-4-s.rest[1]*H*.05:H*(s.g+.5)/6+(groups[s.g].indexOf(s.j)-(groups[s.g].length-1)/2)*7
    if(jump||s.x!==s.x){s.x=tx;s.y=ty;s.ux=s.uy=0}
    else if(dt){s.ux+=((tx-s.x)*55-s.ux*9)*dt;s.uy+=((ty-s.y)*55-s.uy*9)*dt;s.x+=s.ux*dt;s.y+=s.uy*dt}
   })
   if(dt)for(const s of strands){
    if(mouse.vx||mouse.vy){
     const q=curve(s)
     for(let k=.15;k<.9;k+=.14){const [x,y]=on(q,k),d=Math.hypot(x-mouse.x,y-mouse.y);if(d<46){const f=(1-d/46)*.5;s.vx+=mouse.vx*f;s.vy+=mouse.vy*f;break}}
    }
    s.vx+=(-s.dx*130-s.vx*4.5)*dt;s.vy+=(-s.dy*130-s.vy*4.5)*dt;s.dx+=s.vx*dt;s.dy+=s.vy*dt
   }
   mouse.vx=mouse.vy=0;first=false
   ctx.clearRect(0,0,W,H);ctx.lineCap='round'
   const slim=narrow?.62:1
   for(const s of [...strands].sort((a,b)=>a.heft*a.show-b.heft*b.show)){
    const q=curve(s),wide=(1.1+s.heft**1.7*7.5)*slim,strength=(.13+.87*s.heft**1.25)*s.show
    ctx.beginPath();ctx.moveTo(q[0],q[1]);ctx.bezierCurveTo(q[2],q[3],q[4],q[5],q[6],q[7])
    // A gap of page color where strong strands cross keeps the tangle readable.
    if(s.heft*s.show>.42){ctx.strokeStyle='#f8f6f2';ctx.lineWidth=wide+3;ctx.stroke()}
    ctx.strokeStyle=tint(s.hue,strength);ctx.lineWidth=wide;ctx.stroke()
    if(!still&&s.heft*s.show>.5){
     const k=(t*.32+s.phase)%1.25
     if(k<1){const [x,y]=on(q,k);ctx.fillStyle='#fff';ctx.globalAlpha=Math.min(1,k*8,(1-k)*8);ctx.beginPath();ctx.arc(x,y,Math.max(1.8,wide*.36),0,7);ctx.fill();ctx.globalAlpha=1}
    }
   }
   for(const k of knots){ctx.beginPath();ctx.arc(k.x,k.y,k.size*(narrow?.8:1)+2.5,0,7);ctx.fillStyle='#f8f6f2';ctx.fill();ctx.beginPath();ctx.arc(k.x,k.y,k.size*(narrow?.8:1),0,7);ctx.fillStyle=tint(k.hue,1);ctx.fill()}
  }
  const loop=(ms:number)=>{id=requestAnimationFrame(loop);const dt=Math.min(.033,(ms-then)/1000);if(dt<.012)return;then=ms;draw(dt)}
  const near=()=>knots.findIndex(k=>Math.hypot(k.x-mouse.x,k.y-mouse.y)<(narrow?30:24))
  const move=(e:PointerEvent)=>{
   const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,cap=(v:number)=>Math.max(-40,Math.min(40,v))*22
   if(mouse.x>-900){mouse.vx=cap(x-mouse.x);mouse.vy=cap(y-mouse.y)}
   mouse.x=x;mouse.y=y;canvas.style.cursor=held>=0?'grabbing':near()>=0?'grab':''
  }
  const down=(e:PointerEvent)=>{mouse.x=-1e3;move(e);held=near();if(held>=0){canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing'}}
  const up=()=>{held=-1;canvas.style.cursor=''},leave=()=>{if(held<0)mouse.x=mouse.y=-1e3}
  wake.current=()=>{if(still&&W)draw(0)}
  const size=new ResizeObserver(fit),io=new IntersectionObserver(([e])=>{
   visible=e.isIntersecting;cancelAnimationFrame(id);if(visible&&!still){then=performance.now();id=requestAnimationFrame(loop)}
  })
  size.observe(canvas);io.observe(canvas)
  if(!still){canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('pointerleave',leave)}
  return ()=>{cancelAnimationFrame(id);size.disconnect();io.disconnect()}
 },[])
 return <canvas ref={el} role="img" aria-label="GRIM’s network: 240 strands run from six inputs through 16 knots to one guess. Thicker strands matter more."/>
}
