// Work only on the new manifest, using the same feature and outcome definitions as moments.mjs.
import {readFileSync} from 'node:fs'
import {fill, sights, alive, step, guess} from '../src/fate.ts'
const {coins,fit}=JSON.parse(readFileSync(0,'utf8'))
const evaluate=process.argv.includes('--grade')
const output=[]
for(const {mint,born,file} of coins){
 const r=JSON.parse(readFileSync(file,'utf8'))
 if(r.id!==mint||r.born!==born)throw Error('Chart identity changed')
 const bars=fill(r.bars,r.bars.length>=999?undefined:r.asked)
 if(bars.length<40)continue
 const inputs=sights(bars,r.supply,born)
 for(let i=0;i<bars.length;i++){
  const x=inputs[i],at=bars[i][0]+step
  if(at%(2*step)||!x||!alive(x))continue
  if(!evaluate){output.push(mint);break}
  const stop=Math.min(i+96,bars.length-1)
  let lost=0
  for(let j=i+1;j<=stop;j++)if(bars[j][4]<=bars[i][4]*.5){lost=1;break}
  if(!lost&&stop!==i+96)continue
  const row=x.map(Math.fround)
  output.push([mint,at,lost,row,guess(fit,row)])
 }
}
process.stdout.write(JSON.stringify(output))
