import http from 'node:http'
import {localDB} from './local-db.mjs'
import worker from './dist/server/index.js'
// Only newer Node releases ship this helper. Without a proxy it changes nothing.
http.setGlobalProxyFromEnv?.()
const env={DB:localDB()}
const port=Number(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:process.env.PORT||4173)
const base='http://127.0.0.1:'+port
http.createServer(async(req,res)=>{
 const response=await worker.fetch(new Request(new URL(req.url,base),{method:req.method,headers:req.headers}),env)
 res.writeHead(response.status,Object.fromEntries(response.headers))
 res.end(Buffer.from(await response.arrayBuffer()))
}).listen(port,'127.0.0.1',()=>console.log(base))
const initial=await worker.fetch(new Request(base+'/api/collect',{method:'POST',headers:{'X-Grim-Task':'collect'}}),env)
console.log('Local preview',await initial.text())
