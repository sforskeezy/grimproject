import {Clouds,useReflections} from './clouds'
import {winter} from './season'
import {useEffect,useRef,useState} from "react"
import {DocMark} from './mark'
import gsap from "gsap"
import {ScrollTrigger} from "gsap/ScrollTrigger"
import {Play,Volume2,VolumeX,Menu,X} from "lucide-react"
import {Button} from "./components/ui/button"
import {rng} from "./brain"
import {Reaper} from './reaper'
import {audible,ding,toggleSound,wind} from './sound'
import {createPlunge,supportsPlunge} from './plunge'
import {dive,reduced,toScanner} from './dive'
import {Title} from './play'
import {art} from './art'
gsap.registerPlugin(ScrollTrigger)
ScrollTrigger.config({ignoreMobileResize:true})
// A tap on Scan is a request to fall, not to skip the ride. Modified clicks stay links.
const fall=(e:React.MouseEvent)=>{
 if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
 e.preventDefault();toScanner()
}
const links=[['scan','Scan'],['graveyard','Graveyard'],['lab','Model'],['faq','FAQ']] as const
export function Header(){
 useReflections()
 const [on,set]=useState(false),[open,toggle]=useState(false),[current,active]=useState('home'),[slim,shrink]=useState(false)
 const nav=useRef<HTMLElement>(null),pill=useRef<HTMLElement>(null),[hover,point]=useState<string|null>(null)
 useEffect(()=>{
  const sections=['home',...links.map(l=>l[0])].map(id=>document.getElementById(id)!)
  const refresh=()=>{
   let id='home'
   for(const section of sections)if(section.getBoundingClientRect().top<innerHeight*.42)id=section.id
   active(scrollY+innerHeight>=document.documentElement.scrollHeight-4?'faq':id)
   shrink(scrollY>40)
  }
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')toggle(false)}
  const away=(e:PointerEvent)=>{if(!(e.target as Element).closest?.('.top'))toggle(false)}
  refresh();addEventListener('scroll',refresh,{passive:true});addEventListener('keydown',key);addEventListener('pointerdown',away)
  return ()=>{removeEventListener('scroll',refresh);removeEventListener('keydown',key);removeEventListener('pointerdown',away)}
 },[])
 // One highlight slides between links instead of each link lighting up on its own.
 useEffect(()=>{
  const place=()=>{
   const link=nav.current!.querySelector<HTMLElement>('[data-id="'+(hover??current)+'"]'),p=pill.current!
   p.style.opacity=link?'1':'0'
   if(link){p.style.width=link.offsetWidth+'px';p.style.transform='translateX('+link.offsetLeft+'px)'}
  }
  place();document.fonts?.ready.then(place)
 },[hover,current])
 const go=(id:string)=>(e:React.MouseEvent)=>{
  toggle(false)
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
  e.preventDefault();if(id==='scan')toScanner();else dive(id)
 }
 const items=links.map(([id,name])=><a key={id} data-id={id} href={'#'+id} aria-current={id===current?'location':undefined} onClick={go(id)} onPointerEnter={()=>point(id)}>{name}</a>)
 return <header className="top"><div className={'topbar'+(slim?' slim':'')}>
  <a className="logo" href="#home" aria-label="GRIM, back to top" onClick={go('home')}><img alt="" src={art('/hood.svg')}/>GRIM</a>
  <nav className="toplinks" ref={nav} aria-label="Main" onPointerLeave={()=>point(null)}><i className="toppill" ref={pill} aria-hidden/>{items}<a href="/docs" data-id="docs" onPointerEnter={()=>point('docs')}>Docs</a></nav>
  <div className="topactions">
  <button className="topicon" aria-label={on?'Mute sounds':'Enable sounds'} title={on?'Sound on':'Sound off'} aria-pressed={on} onClick={()=>set(toggleSound())}>{on?<Volume2/>:<VolumeX/>}</button>
  <a className="topscan" href="#scan" onClick={go('scan')}>Scan a coin</a>
  <button className="topicon topmenu" aria-expanded={open} aria-controls="menu" aria-label="Menu" onClick={()=>toggle(!open)}>{open?<X/>:<Menu/>}</button></div>
 </div>
 {open&&<nav className="topsheet" id="menu" aria-label="Menu">{items}<a href="/docs">Docs</a></nav>}
 </header>
}
// One scrubbed timeline clears the hero out of the way. The WebGL layer reads
// the same progress, so the clouds and the ground can never drift apart.
function plungeFrom(el:HTMLElement,rest:(on:boolean)=>void,fail:()=>void){
 const canvas=el.querySelector<HTMLCanvasElement>('.plunge')!
 const plunge=createPlunge(canvas,winter)
 if(!plunge){fail();return}
 // The hero's clouds open like curtains. Their drift already owns transform, so
 // this uses the separate translate and scale properties.
 const gap={k:0},curtains=gsap.utils.toArray<HTMLElement>('.vapor',el).map(v=>{
  const near=Number(v.parentElement!.className.slice(-1))
  return {v,far:(parseFloat(v.style.left)+parseFloat(v.style.width)/2<50?-1:1)*(52+near*24),grow:.25+near*.3}
 })
 const part=()=>{for(const {v,far,grow} of curtains){v.style.translate=far*gap.k+'vw '+gap.k*6+'vh';v.style.scale=String(1+grow*gap.k)}}
 const tl=gsap.timeline({defaults:{ease:'none'},scrollTrigger:{trigger:'#home',start:'top top',end:()=>'+='+el.clientHeight*.95,scrub:.3,invalidateOnRefresh:true}})
 tl.to('.pitch',{autoAlpha:0,y:-60,duration:.09},.005)
  .to('.titleword',{yPercent:-190,scale:1.25,duration:.13,ease:'power1.in'},0)
  .to('.character',{y:()=>-el.clientHeight,duration:.13,ease:'power1.in'},0)
  .to(gap,{k:1,duration:.24,ease:'power1.in',onUpdate:part},0)
  .to(el,{autoAlpha:0,duration:.12},.88)
  // The scanner is already in place underneath, so it appears as he lands.
  .fromTo('#scan>:not(.earth)',{opacity:0},{opacity:1,duration:.11},.79)
 // Measure every tween now, not on the first frame of the fall.
 if(scrollY<4)tl.progress(1,true).progress(0,true)
 const root=document.documentElement
 let last=tl.progress(),speed=0,drift=0,on=false,hidden=false,slow=0,quality=1,tick=0
 const hide=(now:boolean)=>{if(hidden!==now){hidden=now;el.classList.toggle('aloft',now)}}
 const frame=(_:number,ms:number)=>{
  const p=tl.progress(),dt=Math.min(ms,60)/1000||.016
  const rate=Math.abs(p-last)/dt;last=p
  speed+=(Math.min(1,rate*.8)-speed)*Math.min(1,dt*8)
  if(p<.004||p>.996){
   if(on){on=false;speed=0;plunge.clear();canvas.style.visibility='hidden';wind(0);root.classList.remove('plunging');rest(p>.5)}
   hide(p>.5);return
  }
  if(!on){on=true;canvas.style.visibility='visible';rest(true);root.classList.add('plunging')}
  // The hero is fully covered from here on, so stop painting it.
  hide(p>.2&&plunge.ready())
  drift+=dt*3.2
  // Trade sharpness for smoothness on devices that can't keep up.
  slow=Math.max(0,slow+(ms>30?1:-.5))
  if(slow>8&&quality>.55){quality*=.8;slow=0}
  // Clouds only drift while the visitor pauses. Half the frame rate is plenty.
  if(speed>.015||++tick%2)plunge.draw(p,speed,p*46+drift,quality)
  wind(p>.03&&p<.85?.25+speed*.75:0)
 }
 gsap.ticker.add(frame)
 const lost=(e:Event)=>{e.preventDefault();fail()}
 canvas.addEventListener('webglcontextlost',lost)
 return ()=>{gsap.ticker.remove(frame);wind(0);root.classList.remove('plunging');el.classList.remove('aloft');canvas.removeEventListener('webglcontextlost',lost);plunge.dispose()}
}
export function Hero({how}:{how:()=>void}){
 const ref=useRef<HTMLDivElement>(null),[greeting,say]=useState('')
 const [deep,drain]=useState(()=>!reduced()&&innerHeight>=540&&supportsPlunge())
 const [poked,poke]=useState(0),time=useRef(0)
 function pet(){
  const lines=[winter?'Naughty list.':'Boo!','Feed me a rug.','I have 256 weights.','Long live the dead.','Okay, that tickles.']
  say(lines[poked%lines.length]);poke(poked+1);clearTimeout(time.current);time.current=window.setTimeout(()=>say(''),2000)
  if(!reduced())gsap.fromTo('.character .pet',{rotate:-10,scale:.94,y:-18},{rotate:0,scale:1,y:0,duration:.9,ease:'elastic.out(1.1,.35)',overwrite:true})
  if(winter&&audible()){
   ding(880)
   window.setTimeout(()=>ding(1320),115)
  }else ding(320+poked%4*40)
 }
 useEffect(()=>{
  const el=ref.current!, canvas=el.querySelector<HTMLCanvasElement>('.embers')!,ctx=canvas.getContext('2d')!
  const rnd=rng(1471),particles=Array.from({length:winter?176:74},()=>({x:rnd(),y:rnd(),s:rnd()**4*2.1+.38,k:rnd(),a:rnd()*5}))
  let id=0,w=0,h=0,x=0,y=0,t=0,prev=performance.now(),visible=true,falling=false
  function resize(){w=el.clientWidth;h=el.clientHeight;let scale=Math.min(devicePixelRatio,1.6);canvas.width=w*scale;canvas.height=h*scale;ctx.scale(scale,scale)}
  function loop(now:number){
   if(!visible||falling)return; if(now-prev<28&&!reduced()){id=requestAnimationFrame(loop);return}
   t+=Math.min(50,now-prev)/1000;prev=now
   ctx.clearRect(0,0,w,h)
   ctx.save();ctx.globalCompositeOperation="lighter"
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
  const mm=gsap.matchMedia()
  mm.add('(prefers-reduced-motion: no-preference)',()=>{
   const tl=gsap.timeline()
   tl.from('.titleword',{clipPath:'inset(105% -6% -4% -6%)',clearProps:'clipPath',duration:.83,ease:'power4.out'}).from('.levitate',{opacity:0,y:85,scale:.85,duration:1.05,ease:'back.out(1.4)'},.12).from('.pitch>*',{opacity:0,y:20,stagger:.11,duration:.6},.35)
   gsap.to('.levitate',{y:-11,rotation:1.8,ease:'sine.inOut',repeat:-1,yoyo:true,duration:2.1,delay:1.18})
   if(!deep)gsap.timeline({scrollTrigger:{trigger:el,start:'top top',end:'bottom top',scrub:.6}})
    .to('.titleword',{yPercent:19,scale:.92,ease:'none'},0).to('.character',{rotation:-5,scale:.95,ease:'none'},0).to('.bank-0',{yPercent:16,ease:'none'},0).to('.bank-1',{yPercent:9,ease:'none'},0).to('.bank-2',{yPercent:-9,ease:'none'},0)
   const stopFall=deep?plungeFrom(el,on=>{falling=on;cancelAnimationFrame(id);if(on)ctx.clearRect(0,0,w,h);else if(visible)loop(performance.now())},()=>drain(false)):undefined
   gsap.utils.toArray<HTMLElement>('.reveal').forEach(a=>gsap.from(a,{scrollTrigger:{trigger:a,start:'top 96%',once:true},opacity:0,y:15,duration:.45,ease:'power3.out'}))
   const move=(e:PointerEvent)=>{
    if(!visible||e.pointerType!=='mouse')return
    x=e.clientX/w-.5;y=e.clientY/h-.5
    gsap.to('.tilt',{x:x*19,y:y*11,rotation:x*3,duration:.8,ease:'power3.out',overwrite:'auto'})
    gsap.to('.horizon',{x:-x*24,y:-y*15,duration:1.3,overwrite:'auto'})
    gsap.to('.bank',{x:i=>-x*(9+i*i*13),y:i=>-y*(4+i*i*6),duration:1.15,overwrite:'auto'})
   }
   el.addEventListener('pointermove',move)
   return ()=>{stopFall?.();if(deep&&reduced())drain(false);el.removeEventListener('pointermove',move)}
  })
  return ()=>{window.clearTimeout(time.current);io.disconnect();mm.revert();cancelAnimationFrame(id);window.removeEventListener('resize',resize)}
 },[deep])
 return <section id="home" className={deep?'deep':undefined}><div className={winter?"scene winter":"scene"} ref={ref}>
 <div className="sky" aria-hidden><div className="horizon"/><div className="sunlight"/><Clouds depth={0}/><Clouds depth={1}/></div>
 <h1 className="titleword"><Title poked={poked}/></h1>
 <Clouds depth={2}/><canvas className="embers" aria-hidden/>
 <div className="character"><div className="levitate"><div className="tilt">
 <button className="pet" aria-label="Pet GRIM" onClick={pet}>
  <Reaper eager poked={poked} alt={winter?'GRIM, a small hooded reaper with snow on his hood, a scythe and a glowing lantern':'GRIM, a small hooded reaper with a scythe and a glowing lantern'}/>
 </button>
 {greeting&&<div className="speech" key={greeting}>{greeting}</div>}
 </div></div></div>
 {deep&&<canvas className="plunge" aria-hidden/>}
 <div className="pitch">
 <p>Tracking Solana memecoins <em>from $20K to the grave.</em></p>
 <div className="actions"><Button asChild><a href="#scan" onClick={e=>{ding();fall(e)}}><Play fill="currentColor" size={17}/>Scan a coin</a></Button>
 <Button variant="outline" onClick={how}><DocMark/>How it works</Button></div></div>
 </div></section>
}
