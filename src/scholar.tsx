import {art} from './art'
import {winter} from './season'

// One render (art/grim.py --scholar) with live eyes. These are the centers of his
// lenses, in percent, as printed by the render.
const lenses=[[38.11,43.84],[53.43,42.61]]
export function Scholar(){
 return <div className="guide-grim"><img src={art('/grim-scholar'+(winter?'-snow':'')+'.webp')} width="680" height="680" alt="GRIM in reading glasses, holding a clipboard and a pencil"/>
 {lenses.map(([left,top])=><i key={left} style={{left:left+'%',top:top+'%'}}/>)}</div>
}
