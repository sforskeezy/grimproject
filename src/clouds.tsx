import {useEffect} from 'react'
import {art} from './art'

// The three banks are transparent renders of separate cloud volumes.
// Place the nearest clouds in front of the title but behind the character.
const layers=[
 [[4,-9,19,26],[3,78,29,32],[7,12,57,40],[4,43,60,46],[7,50,65,34]],
 [[3,-18,31,59],[4,64,33,59],[7,-9,61,59],[3,42,62,55]],
 [[7,-28,34,62],[3,71,43,61],[4,-27,64,75],[7,51,65,76],[4,7,78,84]]
]
export function Clouds({depth}:{depth:number}){
 return <div className={'bank bank-'+depth} aria-hidden>
 {layers[depth].map(([n,left,top,width],i)=>
 <div key={i} className="vapor" style={{left:left+'%',top:top+'%',width:width+'%',animationDuration:(36-depth*10+i*2)+'s',animationDelay:(-4-i*6)+'s'}}>
 <img src={art('/cloud'+n+'.webp')} alt="" draggable="false" style={{transform:(left>42?'scaleX(-1) ':'')+(depth===0?'scaleY(.52)':'')}}/>
 </div>)}
 </div>
}

// Light follows the pointer along the polished rims without React rerenders.
export function useReflections(){
 useEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: no-preference) and (any-pointer: fine)')
  let surface:HTMLElement|null=null
  const clear=()=>{surface?.style.removeProperty('--shine');surface=null}
  function move(e:PointerEvent){
   const el=media.matches&&e.pointerType==='mouse'&&e.target instanceof Element?
    e.target.closest<HTMLElement>('.bar,.guide-bar,.actions .btn,.watcher form,.market-report,.records'):null
   if(surface!==el)clear()
   if(!el)return
   surface=el
   const {left,width}=el.getBoundingClientRect()
   el.style.setProperty('--shine',100*(e.clientX-left)/width+'%')
  }
  document.addEventListener('pointermove',move,{passive:true})
  document.documentElement.addEventListener('pointerleave',clear)
  return ()=>{document.removeEventListener('pointermove',move);document.documentElement.removeEventListener('pointerleave',clear);clear()}
 },[])
}
