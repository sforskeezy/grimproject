import {useEffect,useRef} from 'react'
import {winter} from './season'

// Someone small behind a gravestone: across, up, and seconds into the loop.
const lurkers=winter?[[8.2,80.7,-3],[29.8,78.4,-11],[85.2,76.8,-16],[78.9,85.2,-7]]:[[8.2,81.4,-3],[29.8,78.8,-11],[85.2,78,-16],[78.9,86,-7]]
const hood='M32 1C33 7 36 11 39 16 43 22 43 29 42 34 43 39 45 42 47 47H1C3 42 5 39 6 34 5 25 7 17 14 11 19 7 26 5 32 1Z'

// Where the fall ends. The graveyard is clear on landing and at the foot of the
// page, and steps back into the mist while there is a table to read. Positions
// are read live because rows and charts change the page height after loading.
export function Ground(){
 const el=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const list=document.getElementById('graveyard')!,scan=document.getElementById('scan')!,foot=document.querySelector('footer')!
  let frame=0
  const paint=()=>{
   frame=0
   const h=innerHeight,away=Math.min(1,Math.max(0,(h*.85-list.getBoundingClientRect().top)/(h*.55)))
   const back=Math.min(1,Math.max(0,(h-foot.getBoundingClientRect().top)/Math.max(1,foot.offsetHeight)))
   const shown=1-.7*away*(1-back)
   el.current!.style.opacity=String(shown)
   // Nothing moves while the hero covers it or the mist hides it.
   el.current!.classList.toggle('rest',shown<.45||scan.getBoundingClientRect().top>h*.8)
  }
  const ask=()=>{frame||=requestAnimationFrame(paint)}
  const size=new ResizeObserver(ask);size.observe(document.body)
  paint();addEventListener('scroll',ask,{passive:true})
  return ()=>{cancelAnimationFrame(frame);size.disconnect();removeEventListener('scroll',ask)}
 },[])
 return <div className="ground rest" ref={el} aria-hidden><div className="plot" style={{backgroundImage:'url(/ground-mist'+(winter?'-snow':'')+'.webp)'}}>
 <i className="lamp" style={{left:'63.4%',top:'83.8%'}}/><i className="lamp" style={{left:'68.2%',top:'82.7%'}}/>
 <svg className="flock" viewBox="0 0 90 34" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 12q7-9 12 0q5-9 12 0"/><path d="M36 24q6-8 10 0q4-8 10 0"/><path d="M62 10q6-8 10 0q4-8 10 0"/></svg>
 {lurkers.map(([x,y,delay])=><span className="lurker" key={x} style={{left:x+'%',top:y+'%'}}><svg viewBox="0 0 48 48" style={{animationDelay:delay+'s'}}><path d={hood} fill="#343743"/><ellipse style={{animation:'none'}} cx="24" cy="27.5" rx="13.5" ry="11.5" fill="#0b0b10"/><ellipse cx="18.5" cy="27" rx="2.5" ry="5" fill="#ffe9c4"/><ellipse cx="29.5" cy="27" rx="2.5" ry="5" fill="#ffe9c4"/></svg></span>)}
 <svg className="crow" style={{left:'11.1%',top:'74.8%'}} viewBox="0 0 40 34" fill="currentColor"><path d="M2 25C9 23 11 13 20 11 21 5 30 3 33 8L39 11 33 12C33 21 27 27 18 27L3 30Z"/><path d="M18 26v8M23 26v8" stroke="currentColor" strokeWidth="1.6"/><circle cx="29" cy="8.6" r="1.2" fill="#ffd9a0"/></svg>
 <div className="mist far" style={{bottom:'14%'}}/><div className="mist" style={{bottom:'-6%'}}/>
 {!winter&&[[18,88],[41,90],[57,86],[72,91],[88,87]].map(([x,y],i)=><i className="fly" key={x} style={{left:x+'%',top:y+'%',animationDelay:-i*2.7+'s'}}/>)}
 </div></div>
}
