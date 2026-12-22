// Read the candidate from stdin. Compare with Python before writing any site weights.
import {readFileSync} from 'node:fs'
import {guess} from '../src/fate.ts'
const fit=JSON.parse(readFileSync(0,'utf8'))
const {meta,names}=JSON.parse(readFileSync('.harvest/moments.json','utf8'))
const bytes=readFileSync('.harvest/moments.bin')
const X=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
if(X.length!==names.length*meta.length)throw Error('Moment table has changed')
const odds=new Float64Array(meta.length)
for(let i=0;i<odds.length;i++)odds[i]=guess(fit,X.subarray(i*names.length,i*names.length+24))
process.stdout.write(Buffer.from(odds.buffer))
