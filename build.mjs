import {existsSync} from 'node:fs'
import * as esbuild from 'esbuild'
import {cp,rm,readdir,readFile,mkdir} from 'node:fs/promises'
import {extname} from 'node:path'
import {createHash} from 'node:crypto'
await rm("dist",{recursive:true,force:true})
await mkdir("dist/server",{recursive:true})
if (existsSync('.openai/hosting.json')) await cp('.openai/hosting.json','dist/.openai/hosting.json')
const mime={'.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css'}
const files={}
// Every embedded byte counts against the Worker size limit. These sources are kept but unused by the site.
const unused=new Set(['eclipse.webp','midwinter.webp','sky.webp','santa.webp','grim-reaper-winter.webp','grim-crescent.webp','grim-peppermint.webp'])
for(const name of await readdir('public',{recursive:true})){
 if(mime[extname(name)]&&!unused.has(name))files['/'+name]=[mime[extname(name)],(await readFile('public/'+name)).toString('base64')]
}
// Fingerprint the images. The page asks for them by content, so a new one is never confused with a cached one.
const art=Object.fromEntries(Object.entries(files).filter(([,[type]])=>type.startsWith('image/')).map(([name,[,data]])=>[name,createHash('sha256').update(data).digest('hex').slice(0,8)]))
const stamp=text=>text.replace(/(["'(])(\/[\w-]+\.(?:webp|svg|png))(?=["')])/g,(all,open,name)=>art[name]?open+name+'?v='+art[name]:all)
for(const page of ['/index.html','/docs.html'])files[page][1]=Buffer.from(stamp(Buffer.from(files[page][1],'base64').toString())).toString('base64')
files['/docs']=files['/docs/']=files['/docs.html']
const web=await esbuild.build({entryPoints:{grim:'src/main.tsx',docs:'src/docs.tsx'},external:['/cloud*.webp','/midwinter.webp','/eclipse.webp','/grain.svg'],bundle:true,minify:true,write:false,outdir:'client',loader:{'.woff2':'file'},assetNames:'[name]',target:'es2020',define:{'process.env.NODE_ENV':'"production"',ART:JSON.stringify(art)}})
const wallet=await esbuild.build({entryPoints:['src/solana.ts'],bundle:true,format:'esm',minify:true,write:false,outfile:'client/solana.js',inject:['src/polyfill.ts'],target:'es2020',define:{'process.env.NODE_ENV':'"production"'}})
web.outputFiles.push(...wallet.outputFiles)
for(const file of web.outputFiles){
 const name=file.path.split('/').pop()
 files['/'+name]=[mime[extname(name)],(extname(name)==='.css'?Buffer.from(stamp(file.text)):Buffer.from(file.contents)).toString('base64')]
}
await esbuild.build({entryPoints:['worker/index.ts'],minify:true,bundle:true,platform:'browser',format:'esm',outfile:'dist/server/index.js',target:'es2022',banner:{js:'const FILES='+JSON.stringify(files)+';'}})
