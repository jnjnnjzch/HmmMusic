import {listener,sound} from '../src/client'
import {arrange} from '../src/score'
import {blank,instruments,makeTrack} from '../ui/model'
import {audio,decodeFile,voice} from '../ui/audio'

async function captured(ctx:AudioContext,sample:AudioBuffer){
  await ctx.audioWorklet.addModule('./capture.js')
  const input=ctx.createBufferSource()
  input.buffer=sample
  const start=ctx.currentTime+.15
  const mic=new AudioWorkletNode(ctx,'hmm-capture',{channelCount:1,channelCountMode:'explicit',
    processorOptions:{start:Math.round(start*ctx.sampleRate)}})
  input.connect(mic).connect(ctx.destination)
  const blocks:Float32Array[]=[]
  const done=new Promise<void>(resolve=>{
    mic.port.onmessage=({data})=>{if(data==='end')resolve();else blocks.push(data)}
  })
  input.onended=()=>mic.port.postMessage('stop')
  input.start(start,0,1.9)
  await done
  mic.disconnect()
  const pcm=new Float32Array(blocks.reduce((n,b)=>n+b.length,0))
  let p=0
  for(const block of blocks){pcm.set(block,p);p+=block.length}
  const take=await voice(pcm.buffer,96,false,false,65,'',ctx.sampleRate)
  return {seconds:pcm.length/ctx.sampleRate,keys:take.notes.map(n=>n.key)}
}
const volume=(data:Float32Array)=>data.reduce((p,v)=>Math.max(p,Math.abs(v)),0)
export async function measure(){
  const ctx=await audio()
  const input=await (await fetch('./assets/example.wav')).blob()
  const {body,rate}=await decodeFile(input)
  const t0=performance.now()
  const first=await voice(body,96,true,false,65,'',rate)
  const cold=performance.now()-t0
  const start=performance.now()
  const warmed=await voice(body,96,true,false,65,'',rate)
  const warm=performance.now()-start
  const track=makeTrack(first,'主旋律',0,0,true)
  const sample=await ctx.decodeAudioData(await input.arrayBuffer())
  const capture=await captured(ctx,sample)
  const tests=[]
  for(const copies of [1,6]){
    const project={...blank(),tracks:[{...track,notes:Array.from({length:copies},(_,i)=>
      track.notes.map(n=>({...n,beat:n.beat+i*16}))).flat()}]}
    const song=arrange(project,'folk',false)
    const now=performance.now()
    const preview=await sound(worker=>worker.preview(song))
    const ms=performance.now()-now
    const timings:number[]=[]
    let count=0
    for(let i=0;i<7;i++){
      const start=performance.now()
      for(let k=0;k<60;k++)count+=arrange(project,'folk',false).tracks[1].notes.length
      timings.push((performance.now()-start)/60)
    }
    tests.push({seconds:copies*10,tracks:song.tracks.length,arrangeMs:timings.sort((a,b)=>a-b)[3],
      previewMs:ms,peak:volume(preview[0]),frames:preview[0].length,count})
  }
  const source=new Float32Array(body)
  const middle=source.slice(Math.floor(4.3*rate),Math.floor(5.24*rate))
  const drop=middle.slice()
  drop.fill(0,Math.floor(rate*.4),Math.floor(rate*.449))
  const spaced=new Float32Array(drop.length*2+Math.floor(.25*rate))
  spaced.set(drop)
  spaced.set(middle,spaced.length-middle.length)
  const repaired=await voice(spaced.buffer,96,true,false,65,'',rate)
  const tones=[]
  for(const [code] of instruments){
    const data=await sound(worker=>worker.audition(code,code===128?36:60))
    tones.push([code,volume(data[0])])
  }
  const drums=await sound(worker=>worker.preview({...blank(),bpm:106,room:0,tracks:[{
    ...track,program:128,notes:[36,38,42].map((key,i)=>({key,beat:i,length:.14,velocity:98}))
  }]}))
  const hits=await voice(drums[0].buffer,106,false,true,65,'',44100)
  const longer=new Float32Array(source.length*3)
  for(let i=0;i<3;i++)longer.set(source,i*source.length)
  const sustained=await voice(longer.buffer,96,true,false,65,'',rate)
  const mute=await listener(fn=>fn(new Float32Array(16000),96,true,false,65)).then(()=>false,e=>e.message)
  return {cold,warm,keys:warmed.notes.map(n=>n.key),capture,tests,repaired:repaired.notes,
    tones,hits:hits.notes.map(n=>n.key),sustained:sustained.notes.map(n=>n.key),mute}
}
