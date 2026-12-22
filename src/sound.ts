let audio:AudioContext|undefined
let sound=false
let gust:{gain:GainNode;filter:BiquadFilterNode}|undefined
export const audible=()=>sound
export function toggleSound(){
 audio??=new AudioContext();audio.resume();sound=!sound
 if(!sound)wind(0)
 ding()
 return sound
}
export function ding(f=272){
 if(!audio||!sound)return
 const ctx=audio
 ;[f,1.5*f,f*2].forEach((freq,i)=>{
  const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination)
  const t=ctx.currentTime+i*.042
  o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.043,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.49);o.start(t);o.stop(t+.51)
 })
}
// Filtered noise that swells with falling speed. Silent unless sound is on.
export function wind(speed:number){
 if(!audio||(!sound&&!gust))return
 const ctx=audio
 if(!gust){
  const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),data=buffer.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain()
  source.buffer=buffer;source.loop=true;filter.type='bandpass';filter.Q.value=.6;gain.gain.value=0
  source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);source.start()
  gust={gain,filter}
 }
 const level=sound?speed:0
 gust.gain.gain.setTargetAtTime(level*.09,ctx.currentTime,.12)
 gust.filter.frequency.setTargetAtTime(320+level*900,ctx.currentTime,.12)
}
