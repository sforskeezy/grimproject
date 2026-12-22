import {art} from './art'
import {winter} from './season'

// One render (art/grim.py --scholar) with live eyes. These are where they
// sit on his face, in percent, as printed by the render.
const eyes=[[39.82,42.77],[53.5,41.66]]
export function Scholar(){
 return <div className="guide-grim"><img src={art('/grim-scholar'+(winter?'-snow':'')+'.webp')} width="680" height="680" alt="GRIM holding a clipboard and a pencil"/>
 {eyes.map(([left,top])=><i key={left} style={{left:left+'%',top:top+'%'}}/>)}</div>
}
