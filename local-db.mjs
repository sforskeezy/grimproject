import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
export function localDB() {
 const db=new DatabaseSync(':memory:')
 for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+file,'utf8'))
 return {async batch(statements){db.exec('BEGIN');try{const results=await Promise.all(statements.map(s=>s.run()));db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}},prepare(sql){
   const stmt=db.prepare(sql)
   return {bind(...params){return {
    async all(){return {results:stmt.all(...params)}},
    async run(){return {meta:stmt.run(...params)}}
   }}}
 }}
}
