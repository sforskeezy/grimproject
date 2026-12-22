import gsap from 'gsap'

export const reduced=()=>window.matchMedia('(prefers-reduced-motion:reduce)').matches
let stop=()=>{}
// Scroll to a section at falling speed. Any input from the visitor takes over.
export function dive(id:string,landed?:()=>void){
 stop()
 const el=document.getElementById(id)
 if(!el)return
 history.pushState(null,'','#'+id)
 const root=document.documentElement,pad=parseFloat(getComputedStyle(root).scrollPaddingTop)||0
 const goal=()=>Math.min(root.scrollHeight-innerHeight,Math.max(0,el.getBoundingClientRect().top+scrollY-pad))
 const from=scrollY,distance=Math.abs(goal()-from)
 if(reduced()||distance<innerHeight*.95){el.scrollIntoView();landed?.();return}
 root.style.scrollBehavior='auto'
 const state={k:0},events=['wheel','touchstart','pointerdown','keydown'] as const
 const finish=()=>{tween.kill();root.style.scrollBehavior='';for(const e of events)removeEventListener(e,finish);stop=()=>{}}
 const tween=gsap.to(state,{k:1,duration:Math.min(3,Math.max(1,distance/innerHeight*1.6)),ease:'sine.inOut',
  onUpdate:()=>scrollTo(0,from+(goal()-from)*state.k),onComplete:()=>{finish();landed?.()}})
 for(const e of events)addEventListener(e,finish,{passive:true})
 stop=finish
}
// Leave the box ready for a paste, without opening a phone keyboard.
export const toScanner=()=>dive('scan',()=>{
 if(matchMedia('(pointer:fine)').matches)document.querySelector<HTMLInputElement>('#scan form input')?.focus({preventScroll:true})
})
