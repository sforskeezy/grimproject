import {Clouds,useReflections} from './clouds'
import {winter} from './season'
import {useEffect,useRef,useState} from "react"
import {DocMark} from './mark'
import gsap from "gsap"
import {ScrollTrigger} from "gsap/ScrollTrigger"
import {Play,Volume2,VolumeX,Menu,X} from "lucide-react"
import {Button} from "./components/ui/button"
import {rng} from "./brain"
gsap.registerPlugin(ScrollTrigger)
const reduced=()=>window.matchMedia('(prefers-reduced-motion:reduce)').matches
let audio:AudioContext|undefined
let sound=false
export function ding(f=272){
 if(!audio||!sound)return
 const ctx=audio
 ;[f,1.5*f,f*2].forEach((freq,i)=>{
  const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination)
  const t=ctx.currentTime+i*.042
  o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.043,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.49);o.start(t);o.stop(t+.51)
 })
}
const links=['Home','Scan CA','Graveyard','FAQ']
const targets=['home','scan','graveyard','faq']
export function Header({scan}:{scan:()=>void}){
 useReflections()
 const [on,set]=useState(false),[open,toggle]=useState(false), [current,active]=useState('home')
 useEffect(()=>{
  const sections=['home','scan','graveyard','lab','faq'].map(id=>document.getElementById(id)!)
  const refresh=()=>{
   let id='home'
   for(const section of sections)if(section.getBoundingClientRect().top<innerHeight*.42)id=section.id
   active(scrollY+innerHeight>=document.documentElement.scrollHeight-4?'faq':id)
   document.querySelector('header')?.classList.toggle('stuck',scrollY>22)
  }
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')toggle(false)}
  refresh();window.addEventListener('scroll',refresh);window.addEventListener('keydown',key)
  return ()=>{window.removeEventListener('scroll',refresh);window.removeEventListener('keydown',key)}
 },[])
 return <header className={open?'expanded':''}><div className="bar">
  <a className="logo" href="#home" onClick={()=>toggle(false)}><img alt="" src="/hood.svg"/>GRIM</a>
  <nav className={open?'open':''}>{links.map((l,i)=><a key={l} href={'#'+targets[i]} aria-current={targets[i]===current?'location':undefined} onClick={()=>toggle(false)}>{l}</a>)}<button className="mobile-lab" aria-current={current==='lab'?'location':undefined} onClick={()=>{toggle(false);scan()}}>Model</button></nav>
  <div className="utilities"><a className="docs-link" href="/docs"><DocMark/>Docs</a><Button size="icon" variant="outline" aria-label={on?'Mute sounds':'Enable sounds'} title={on?'Sound on':'Sound off'} aria-pressed={on} onClick={()=>{audio??=new AudioContext();audio.resume();sound=!on;set(!on);ding()}}>{on?<Volume2/>:<VolumeX/>}</Button>
  <Button variant="secondary" size="sm" aria-current={current==='lab'?'location':undefined} onClick={()=>{toggle(false);scan()}}>Model</Button>
  <Button className="hamburger" variant="ghost" size="icon" aria-expanded={open} aria-label="Navigation" onClick={()=>toggle(!open)}>{open?<X/>:<Menu/>}</Button></div>
 </div></header>
}
export function Hero({how}:{how:()=>void}){
 const ref=useRef<HTMLDivElement>(null),[greeting,say]=useState('')
 const count=useRef(0),time=useRef(0)
 function pet(){
  const lines=[winter?'Naughty list.':'Boo!','Feed me a rug.','I have 256 weights.','Long live the dead.','Okay, that tickles.']
  say(lines[count.current++%lines.length]);clearTimeout(time.current);time.current=window.setTimeout(()=>say(''),2000)
  if(!reduced())gsap.fromTo('.pet',{rotate:-10,scale:.94,y:-18},{rotate:0,scale:1,y:0,duration:.9,ease:'elastic.out(1.1,.35)',overwrite:true})
  if(winter&&sound){
   ding(880)
   window.setTimeout(()=>ding(1320),115)
  }else ding(320+count.current%4*40)
 }
 useEffect(()=>{
  const el=ref.current!, canvas=el.querySelector('canvas')!,ctx=canvas.getContext('2d')!
  const rnd=rng(1471),particles=Array.from({length:winter?176:74},()=>({x:rnd(),y:rnd(),s:rnd()**4*2.1+.38,k:rnd(),a:rnd()*5}))
  let id=0,w=0,h=0,x=0,y=0,t=0,prev=performance.now(),visible=true
  function resize(){w=el.clientWidth;h=el.clientHeight;let scale=Math.min(devicePixelRatio,1.6);canvas.width=w*scale;canvas.height=h*scale;ctx.scale(scale,scale)}
  function loop(now:number){
   if(!visible)return; if(now-prev<28&&!reduced()){id=requestAnimationFrame(loop);return}
   t+=Math.min(50,now-prev)/1000;prev=now
   ctx.clearRect(0,0,w,h);ctx.save();ctx.globalCompositeOperation="lighter"
   for(const p of particles){
    if(winter){
     const v=(p.y+t*(.024+p.s*.024+p.k*.025))%1
     const u=p.x*w+Math.sin(t*.65+p.a)*25+Math.sin(t*.26+p.a*3)*32+x*p.s*8
     ctx.fillStyle='#edf7ff';ctx.shadowColor='#e1f1ff';ctx.shadowBlur=p.s>1.6?4:0
     ctx.globalAlpha=Math.min(1,v*9,(1-v)*6)*(.23+p.k*.56)
     ctx.beginPath();ctx.arc(u,v*h,p.s*1.17,0,Math.PI*2);ctx.fill()
     continue
    }
    const v=1-((p.y+t*(.019+p.s*.015))%1),u=p.x*w+Math.sin(p.a+t*.7)*18+x*p.s*11
    ctx.globalAlpha=Math.min(.95,Math.sin(Math.PI*v)*(.5+.42*Math.sin(p.a+t*2))*(.38+p.k))
    ctx.fillStyle='#fff';ctx.shadowColor='#e0f4ff';ctx.shadowBlur=p.s>1?4*p.s:0
    ctx.beginPath();ctx.ellipse(u,v*h+y*p.s*9,p.s,p.s*(1.1+p.k),.55,0,Math.PI*2);ctx.fill()
   }
   ctx.restore();if(!reduced())id=requestAnimationFrame(loop)
  }
  resize();window.addEventListener('resize',resize)
  const io=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;cancelAnimationFrame(id);if(visible)loop(performance.now())});io.observe(el)
  const eyes=Array.from(el.querySelectorAll<HTMLElement>('.eye'))
  const look=(e:PointerEvent)=>{
    if(!visible)return
    for(const eye of eyes){
      const rect=eye.getBoundingClientRect()
      const dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2
      const distance=Math.hypot(dx,dy,50)
      eye.style.setProperty('--gx',((dx*.98-dy*.2)/distance*25)+'%')
      eye.style.setProperty('--gy',((dy*.98+dx*.2)/distance*31)+'%')
    }
  }
  const relax=()=>eyes.forEach(eye=>{eye.style.removeProperty('--gx');eye.style.removeProperty('--gy')})
  window.addEventListener('pointermove',look,{passive:true})
  window.addEventListener('pointerdown',look,{passive:true})
  document.documentElement.addEventListener('pointerleave',relax)
  window.addEventListener('blur',relax)
  const mm=gsap.matchMedia()
  mm.add('(prefers-reduced-motion: no-preference)',()=>{
   const tl=gsap.timeline()
   tl.from('.titleword',{clipPath:'inset(105% -6% -4% -6%)',clearProps:'clipPath',duration:.83,ease:'power4.out'}).from('.levitate',{opacity:0,y:85,scale:.85,duration:1.05,ease:'back.out(1.4)'},.12).from('.pitch>*',{opacity:0,y:20,stagger:.11,duration:.6},.35)
   gsap.to('.levitate',{y:-11,rotation:1.8,ease:'sine.inOut',repeat:-1,yoyo:true,duration:2.1,delay:1.18})
   gsap.timeline({scrollTrigger:{trigger:el,start:'top top',end:'bottom top',scrub:.6}})
    .to('.titleword',{yPercent:19,scale:.92,ease:'none'},0).to('.character',{rotation:-5,scale:.95,ease:'none'},0).to('.bank-0',{yPercent:16,ease:'none'},0).to('.bank-1',{yPercent:9,ease:'none'},0).to('.bank-2',{yPercent:-9,ease:'none'},0)
   gsap.utils.toArray<HTMLElement>('.reveal').forEach(a=>gsap.from(a,{scrollTrigger:{trigger:a,start:'top 96%',once:true},opacity:0,y:15,duration:.45,ease:'power3.out'}))
   const move=(e:PointerEvent)=>{
    if(!visible||e.pointerType!=='mouse')return
    x=e.clientX/w-.5;y=e.clientY/h-.5
    gsap.to('.tilt',{x:x*19,y:y*11,rotation:x*5,rotationY:x*12,rotationX:y*-8,transformPerspective:1000,duration:.8,ease:'power3.out',overwrite:'auto'})
    gsap.to('.horizon',{x:-x*24,y:-y*15,duration:1.3,overwrite:'auto'})
    gsap.to('.bank',{x:i=>-x*(9+i*i*13),y:i=>-y*(4+i*i*6),duration:1.15,overwrite:'auto'})
   }
   el.addEventListener('pointermove',move)
   return ()=>el.removeEventListener('pointermove',move)
  })
  return ()=>{window.removeEventListener('pointermove',look);window.removeEventListener('pointerdown',look);document.documentElement.removeEventListener('pointerleave',relax);window.removeEventListener('blur',relax);window.clearTimeout(time.current);io.disconnect();mm.revert();cancelAnimationFrame(id);window.removeEventListener('resize',resize)}
 },[])
 return <section id="home"><div className={winter?"scene winter":"scene"} ref={ref}>
 <div className="sky" aria-hidden><div className="horizon"/><div className="sunlight"/><Clouds depth={0}/><Clouds depth={1}/></div>
 <h1 className="titleword"><svg viewBox="0 0 1100 355" role="img" aria-label="GRIM"><defs>
 <linearGradient id="snowcap" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset=".56" stopColor="#fff"/><stop offset="1" stopColor="#eef4fc"/></linearGradient>
 </defs><text fill="url(#snowcap)" x="550" y="347" textAnchor="middle" textLength="1080" lengthAdjust="spacingAndGlyphs" fontSize="390">GRIM</text></svg></h1>
 <Clouds depth={2}/><canvas className="embers" aria-hidden/>
 <div className="character"><div className="levitate"><div className="tilt">
 <button className="pet" aria-label="Pet GRIM" onClick={pet}>
  <img alt={winter?'GRIM in a Santa hat carrying a candy-cane scythe':'GRIM in a black hood and orange scarf holding a scythe'} draggable={false} fetchPriority="high" src={winter?'/grim-reaper-winter.webp':'/grim.webp'}/>
  <i className="eye left" aria-hidden><i/></i><i className="eye right" aria-hidden><i/></i>
 </button>
 {greeting&&<div className="speech" key={greeting}>{greeting}</div>}
 </div></div></div>
 <div className="pitch">
 <p>Tracking Solana memecoins <em>from $20K to the grave.</em></p>
 <div className="actions"><Button asChild><a href="#scan" onClick={()=>ding()}><Play fill="currentColor" size={17}/>Scan a coin</a></Button>
 <Button variant="outline" onClick={how}><DocMark/>How it works</Button></div></div>
 </div></section>
}
