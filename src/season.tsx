import {useEffect,useRef} from 'react'
import {Garland} from './lights'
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
   // The fall brings its own weather.
   if(document.documentElement.classList.contains('plunging'))return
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
 return <><canvas className="snowfall" ref={canvas} aria-hidden/><Garland/></>
}
