import {useEffect,useRef} from 'react'
export const winter=new Date().getMonth()===11
export function Holiday(){
 const canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{
  if(!canvas.current)return
  const el=canvas.current,ctx=el.getContext('2d')!
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const snow=Array.from({length:80},()=>({x:Math.random(),y:Math.random(),r:Math.random()**2*1.7+.55,a:Math.random()*7}))
  let timer=0,prev=0,w=0,h=0
  const resize=()=>{
   const d=Math.min(devicePixelRatio,1.5)
   w=el.clientWidth;h=el.clientHeight;el.width=w*d;el.height=h*d;ctx.setTransform(d,0,0,d,0,0)
  }
  const draw=(now:number)=>{
   if(!reduce.matches)timer=requestAnimationFrame(draw)
   if(now-prev<40&&!reduce.matches)return
   prev=now
   ctx.clearRect(0,0,w,h)
   for(const p of snow.slice(0,Math.min(80,Math.round(w/15)))){
    const x=p.x*w+Math.cos(p.a+now*.0006)*18
    const y=(p.y*h+now*.016*p.r)%h
    ctx.globalAlpha=(.14+.15*p.r)*Math.min(1,Math.max(.28,Math.abs(x/w-.5)*3))
    ctx.fillStyle='#fff8e9';ctx.beginPath();ctx.arc(x,y,p.r,0,Math.PI*2);ctx.fill()
   }
  }
  const start=()=>{cancelAnimationFrame(timer);resize();draw(performance.now())}
  start();addEventListener('resize',start);reduce.addEventListener('change',start)
  return ()=>{cancelAnimationFrame(timer);removeEventListener('resize',start);reduce.removeEventListener('change',start)}
 },[])
 if(!winter)return null
 return <><canvas className="snowfall" ref={canvas} aria-hidden/>
 <div className="lights" aria-hidden>{[0,1].map(side=><svg key={side} viewBox="0 0 320 92" fill="none">
 <path d="M-10 16 Q156 139 330 -15" stroke="#313834" strokeWidth="2"/>
 {Array.from({length:11},(_,i)=>{
  const t=(i+.4)/11,x=-10*(1-t)**2+312*(1-t)*t+330*t*t,y=16*(1-t)**2+278*(1-t)*t-15*t*t
  return <g key={i} transform={'translate('+x+' '+y+') rotate('+Math.sin(i*2)*16+')'}>
   <path d="M0 0V6" stroke="#474943" strokeWidth="4"/>
   <ellipse cx="0" cy="10" rx="3.2" ry="6.1" style={{color:['#ff5c37','#ffc978','#83cea2','#ffe7b5'][i%4],animationDelay:-(i*1.87+side*3.32)+'s',animationDuration:(8+((i*7+side*5)%9)*.81)+'s'}} fill="currentColor"/>
  </g>
 })}</svg>)}</div></>
}
