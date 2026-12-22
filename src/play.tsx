import {useEffect,useRef,useState} from 'react'
import gsap from 'gsap'
import {reduced} from './dive'

// Small touches of motion shared by the whole page. None of them carry
// information, so all of them sit out when the visitor prefers less motion.

// Charts and bars grow the first time they come into view.
export const seen=(el:HTMLElement|null)=>{
 if(!el)return
 const io=new IntersectionObserver(([e])=>{if(e.isIntersecting){el.classList.add('seen');io.disconnect()}},{threshold:.12})
 io.observe(el)
 return ()=>io.disconnect()
}
export function Count({value,format=v=>Math.round(v).toLocaleString('en-US')}:{value:number;format?:(v:number)=>string}){
 const el=useRef<HTMLSpanElement>(null),from=useRef(0)
 useEffect(()=>{
  const node=el.current!.firstChild!,state={v:from.current}
  if(reduced())return
  const show=()=>{from.current=state.v;node.nodeValue=format(state.v)}
  show()
  let tween:gsap.core.Tween|undefined
  const io=new IntersectionObserver(([e])=>{
   if(!e.isIntersecting)return
   io.disconnect();tween=gsap.to(state,{v:value,duration:1.1,ease:'power3.out',onUpdate:show,onComplete:()=>{node.nodeValue=format(value)}})
  })
  io.observe(el.current!)
  return ()=>{io.disconnect();tween?.kill()}
 },[value])
 return <span ref={el}>{format(value)}</span>
}

// The main orange buttons throw a few sparks when pressed.
export function useSparks(){
 useEffect(()=>{
  const press=(e:PointerEvent)=>{
   if(reduced()||!(e.target as Element).closest?.('.btn-primary,.topscan'))return
   for(let i=0;i<10;i++){
    const s=document.createElement('i'),a=Math.PI*2*(i+Math.random()*.7)/10,r=34+Math.random()*38
    s.className='spark'+(i%3?'':' pale');s.style.left=e.clientX+'px';s.style.top=e.clientY+'px';document.body.append(s)
    s.animate([{transform:'translate(-50%,-50%) scale(1)',opacity:1},{transform:`translate(calc(-50% + ${Math.cos(a)*r}px),calc(-50% + ${Math.sin(a)*r+16}px)) scale(.2)`,opacity:0}],{duration:480+Math.random()*260,easing:'cubic-bezier(.1,.7,.3,1)'}).onfinish=()=>s.remove()
   }
  }
  addEventListener('pointerdown',press,{passive:true})
  return ()=>removeEventListener('pointerdown',press)
 },[])
}

// The title is set as one line, then measured and split so each letter can hop.
export function Title({poked}:{poked:number}){
 const svg=useRef<SVGSVGElement>(null),[spots,split]=useState<number[]|null>(null)
 useEffect(()=>{
  let live=true
  document.fonts.ready.then(()=>{
   const line=svg.current?.querySelector('text')
   if(!live||!line||reduced())return
   split([0,1,2,3].map(i=>line.getStartPositionOfChar(i).x).concat(line.getEndPositionOfChar(3).x))
  })
  return ()=>{live=false}
 },[])
 const hop=(el:Element,delay=0,lift=26)=>el.animate([
  {transform:'none'},{transform:'scale(1.05,.93)',offset:.14},{transform:`translateY(-${lift}px) scale(.97,1.05)`,offset:.42},{transform:'scale(1.04,.95)',offset:.7},{transform:'translateY(-4px)',offset:.85},{transform:'none'}
 ],{duration:620,delay,easing:'ease-out'})
 useEffect(()=>{if(poked&&!reduced())svg.current?.querySelectorAll('.letter').forEach((l,i)=>hop(l,Math.abs(i-1.5)*75,17))},[poked])
 const shared={fill:'url(#snowcap)',y:347,lengthAdjust:'spacingAndGlyphs' as const,fontSize:390}
 return <svg ref={svg} viewBox="0 0 1100 355" role="img" aria-label="GRIM"><defs>
 <linearGradient id="snowcap" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="0" y2="350"><stop stopColor="#fff"/><stop offset=".56" stopColor="#fff"/><stop offset="1" stopColor="#e6effa"/></linearGradient>
 </defs>{spots?[...'GRIM'].map((c,i)=><text {...shared} key={c} className="letter" x={spots[i]} textLength={spots[i+1]-spots[i]} onPointerEnter={e=>{if(e.pointerType==='mouse'&&!e.currentTarget.getAnimations().length)hop(e.currentTarget)}}>{c}</text>)
 :<text {...shared} x="550" textAnchor="middle" textLength="1080">GRIM</text>}</svg>
}
