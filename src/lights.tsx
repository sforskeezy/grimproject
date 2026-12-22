import {useEffect,useRef} from 'react'

// A garland of glass bulbs. At the top of the page it hangs from the nav bar. Once
// the page moves it draws back into the corners, outside the column of text, and
// drops behind the content.
// Everything is drawn from small prepared pictures on one short canvas, so the
// glow costs next to nothing while the page scrolls.
const colors=[['#ff4a30','#ffb3a0'],['#ffae2b','#fff0c2'],['#2fbf71','#c4ffdc'],['#3d8bff','#cfe3ff'],['#ff7bb0','#ffe0ee']]
const tall=170,bulb=26,halo=72

function art(paint:(c:CanvasRenderingContext2D)=>void,w:number,h:number,d:number){
 const el=document.createElement('canvas');el.width=w*d;el.height=h*d
 const c=el.getContext('2d')!;c.scale(d,d);paint(c);return el
}
const glow=(color:string,d:number)=>art(c=>{
 const g=c.createRadialGradient(halo/2,halo/2,1,halo/2,halo/2,halo/2)
 g.addColorStop(0,color+'b0');g.addColorStop(.28,color+'55');g.addColorStop(.62,color+'16');g.addColorStop(1,color+'00')
 c.fillStyle=g;c.fillRect(0,0,halo,halo)
},halo,halo,d)
// The bulb hangs from the top middle of its picture: cap, then pointed glass.
const glass=(color:string,light:string,lit:boolean,d:number)=>art(c=>{
 const x=bulb/2
 c.beginPath();c.moveTo(x-3.4,6);c.bezierCurveTo(x-8.6,11,x-6.6,20,x,25.4);c.bezierCurveTo(x+6.6,20,x+8.6,11,x+3.4,6);c.closePath()
 const g=c.createRadialGradient(x-.6,13,.5,x,14,12)
 if(lit){g.addColorStop(0,'#fffdf4');g.addColorStop(.28,light);g.addColorStop(.75,color);g.addColorStop(1,color)}
 else{g.addColorStop(0,color);g.addColorStop(1,color)}
 c.fillStyle=g;c.fill()
 if(!lit){c.fillStyle='#0b0a1259';c.fill()}
 c.fillStyle='#ffffffb8';c.beginPath();c.ellipse(x-2.7,11.6,1,3,.25,0,Math.PI*2);c.fill()
 const cap=c.createLinearGradient(x-4,0,x+4,0)
 cap.addColorStop(0,'#1d4a32');cap.addColorStop(.4,'#4f8b69');cap.addColorStop(1,'#12301f')
 c.fillStyle=cap;c.beginPath();c.roundRect(x-3.7,0,7.4,7,1.6);c.fill()
 c.fillStyle='#0003';c.fillRect(x-3.7,3,7.4,.9)
},bulb,bulb,d)

export function Garland(){
 const canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{
  const el=canvas.current!,ctx=el.getContext('2d')!,still=matchMedia('(prefers-reduced-motion: reduce)')
  let id=0,prev=0,w=0,sprites:{on:HTMLCanvasElement;off:HTMLCanvasElement;halo:HTMLCanvasElement}[]=[]
  let margin=0,back=false
  let open=scrollY<40?1:0,sway=0,push=0,scrolled=scrollY
  const resize=()=>{
   const d=Math.min(devicePixelRatio,2)
   margin=(document.querySelector('.block,.guide-grid')?.getBoundingClientRect().left??0)
   w=el.clientWidth;el.width=w*d;el.height=tall*d;ctx.setTransform(d,0,0,d,0,0)
   sprites=colors.map(([a,b])=>({on:glass(a,b,true,d),off:glass(a,b,false,d),halo:glow(a,d)}))
  }
  let px=-999,py=-999
  const near=(e:PointerEvent)=>{px=e.clientX;py=e.clientY}
  const strand=(x0:number,y0:number,x1:number,y1:number,sag:number,t:number,seed:number,alpha:number)=>{
   const cx=(x0+x1)/2,cy=(y0+y1)/2+sag*2,at=(k:number)=>[(1-k)**2*x0+2*(1-k)*k*cx+k*k*x1,(1-k)**2*y0+2*(1-k)*k*cy+k*k*y1]
   ctx.globalAlpha=alpha
   // Two twisted wires, then the bulbs.
   for(const [shift,color] of [[1.3,'#0d2418'],[0,'#2c5a40']] as const){
    ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(x0,y0+shift);ctx.quadraticCurveTo(cx,cy+shift,x1,y1+shift);ctx.stroke()
   }
   const count=Math.max(2,Math.round(Math.hypot(x1-x0,y1-y0)/33))
   for(let i=0;i<count;i++){
    const n=i+seed*3,[x,y]=at((i+.5)/count),s=sprites[n%sprites.length]
    // Light runs along the wire in a slow wave. Now and then a bulb winks.
    const wave=.72+.28*Math.sin(t*1.5-n*.85),wink=Math.sin(t*.9+n*12.9898)>.965?.12:1,power=wave*wink
    // Bulbs brighten and swing away from the pointer as it brushes past.
    const touch=Math.exp(-(((x-px)/46)**2)-((y+12-py)/34)**2)
    ctx.save();ctx.translate(x,y);ctx.rotate((px-x)/46*touch*1.1+Math.sin(t*1.1+n*1.7)*.07+sway*(.8+.3*Math.sin(n*2.1))+Math.sin(n*5.3)*.16)
    ctx.globalAlpha=alpha*power;ctx.drawImage(s.halo,-halo/2,14-halo/2,halo,halo)
    ctx.globalAlpha=alpha;ctx.drawImage(s.off,-bulb/2,-2,bulb,bulb)
    ctx.globalAlpha=alpha*power;ctx.drawImage(s.on,-bulb/2,-2,bulb,bulb)
    ctx.restore()
   }
   ctx.globalAlpha=1
  }
  const paint=(t:number)=>{
   // The hero paints its own sky, so the lights only go behind once it is gone.
   const now=!document.getElementById('home')||scrollY>innerHeight*.93
   if(now!==back){back=now;el.classList.toggle('behind',now)}
   const bar=document.querySelector('.topbar,.guide-bar')?.getBoundingClientRect()
   ctx.clearRect(0,0,w,tall)
   if(!bar)return
   const left=bar.left+16,right=bar.right-16,low=bar.bottom-4,mix=(a:number,b:number)=>a+(b-a)*open
   const show=margin>76?1:open
   if(bar.left>60&&show>.02){
    const reach=mix(margin-26,left),end=mix(-10,low),sag=mix(30,Math.min(46,bar.left*.2)),side=mix(58,20)
    strand(-14,side,reach,end,sag,t,0,show);strand(w-reach,end,w+14,side,sag,t,4,show)
   }
   if(open>.02){
    const swags=Math.max(2,Math.round((right-left)/235))
    for(let i=0;i<swags;i++)strand(left+(right-left)*i/swags,low-(1-open)*34,left+(right-left)*(i+1)/swags,low-(1-open)*34,17*open,t,7+i*3,open)
   }
  }
  const loop=(now:number)=>{
   id=requestAnimationFrame(loop)
   if(now-prev<32)return
   const dt=Math.min(.06,(now-prev)/1000);prev=now
   // Scrolling tugs the wire, and it swings back to rest.
   const y=scrollY;push+=(Math.max(-1,Math.min(1,(y-scrolled)/90))*9-sway*46-push*5)*dt;sway+=push*dt;scrolled=y
   open+=((y<40?1:0)-open)*Math.min(1,dt*7)
   paint(now/1000)
  }
  const once=()=>{open=scrollY<40?1:0;paint(2)}
  const start=()=>{
   cancelAnimationFrame(id);removeEventListener('scroll',once);resize()
   if(still.matches){once();addEventListener('scroll',once,{passive:true})}else id=requestAnimationFrame(loop)
  }
  start();addEventListener('pointermove',near,{passive:true});addEventListener('resize',start);still.addEventListener('change',start)
  return ()=>{cancelAnimationFrame(id);removeEventListener('pointermove',near);removeEventListener('resize',start);removeEventListener('scroll',once);still.removeEventListener('change',start)}
 },[])
 return <canvas className="garland" ref={canvas} aria-hidden/>
}
