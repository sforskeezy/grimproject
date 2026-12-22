// Condenses the hourly archive into the daily closes shown on the homepage.
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {daily,span,daySec} from '../src/trend.ts'
const {stop,series}=JSON.parse(gunzipSync(readFileSync('training/solana-30d.json.gz')))
// Whole UTC days only.
const first=(Math.floor(stop/daySec)-span)*daySec,coins=[],seen=new Set()
for(const {symbol,mint,pair,candles} of series){
 // Skip pools that sat idle for more than a third of the month.
 const d=!seen.has(mint)&&candles.length>=480&&daily(candles,first)
 if(!d)continue
 seen.add(mint)
 coins.push({symbol,mint,pair,open:+d.open.toPrecision(6),closes:d.closes.map(c=>+c.toPrecision(6))})
}
writeFileSync('src/month.json',JSON.stringify({first,coins})+'\n')
console.log(new Date(first*1000).toISOString(),coins.length,coins.map(c=>c.symbol).join(' '))
