import {transfer} from 'comlink'
import wav from '@audio/encode-wav'
import {Project,uid,Voice} from './model'
import {listener,sound} from '../src/client'
import {db,source} from '../src/library'
import type {Stereo} from '../src/formats'

let context:AudioContext
let captureLoaded=false
let cache:{project:Project, buffer:AudioBuffer}|undefined
let sample:AudioBufferSourceNode|undefined
let sequence=0

export async function audio() {
  context ??= new AudioContext({latencyHint:'interactive'})
  await context.resume()
  if(context.state!=='running') throw new Error('无法启动音频设备，请确认系统声音输出可用。')
  return context
}
export async function mix(project:Project) {
  const ctx=await audio()
  if(cache?.project===project) return cache.buffer
  cache=undefined
  const buffer=toBuffer(ctx,await sound(worker=>worker.preview(project)))
  cache={project,buffer}
  return buffer
}
function toBuffer(ctx:AudioContext,channels:Stereo){
  const buffer=ctx.createBuffer(2,channels[0].length,44100)
  for(const [index,channel] of channels.entries())buffer.copyToChannel(channel,index)
  return buffer
}
export function quiet(){
  sequence++
  sample?.stop()
  sample=undefined
}
export async function hear(program:number,key:number){
  quiet()
  const version=sequence
  const ctx=await audio()
  const buffer=toBuffer(ctx,await sound(worker=>worker.audition(program,key)))
  if(sequence!==version) return
  sample=play(ctx,buffer,ctx.currentTime,0)
}
export function play(ctx:AudioContext,buffer:AudioBuffer,start:number,offset:number) {
  const out=ctx.createBufferSource()
  out.buffer=buffer
  out.connect(ctx.destination)
  out.start(start,offset)
  return out
}
export async function decodeFile(file:Blob){
  const ctx=await audio()
  const buf=await ctx.decodeAudioData(await file.arrayBuffer())
  if(buf.duration>600||buf.duration<.18)throw new Error('请导入 0.18 秒至 10 分钟的录音。')
  const data=new Float32Array(buf.length)
  for(let j=0;j<buf.numberOfChannels;j++) {
    const channel=buf.getChannelData(j)
    for(let i=0;i<buf.length;i++) data[i]+=channel[i]/buf.numberOfChannels
  }
  return {rate:buf.sampleRate,body:data.buffer}
}
export async function rawAudio(body:ArrayBuffer,rate:number){
  const encoder=await wav({sampleRate:rate,bitDepth:32})
  try{
    encoder.encode([new Float32Array(body)])
    return new Blob([encoder.flush() as Uint8Array<ArrayBuffer>],{type:'audio/wav'})
  }finally{encoder.free()}
}
export async function voice(body:ArrayBuffer|undefined,bpm:number,trim:boolean,drums:boolean,strength=65,id='',rate=0):Promise<Voice>{
  if(id)({body,rate}=await decodeFile(await source(id)))
  if(!body||!rate)throw new Error('没有找到可识别的声音。')
  const samples=new Float32Array(body)
  if(samples.length/rate<.18||samples.length/rate>600)throw new Error('请使用 0.18 秒到 10 分钟的录音。')
  const ctx=new OfflineAudioContext(1,Math.round(samples.length*16000/rate),16000)
  const node=ctx.createBufferSource()
  node.buffer=ctx.createBuffer(1,samples.length,rate)
  node.buffer.copyToChannel(samples,0)
  node.connect(ctx.destination)
  node.start()
  const signal=(await ctx.startRendering()).getChannelData(0).slice()
  const result=await listener(fn=>fn(transfer(signal,[signal.buffer]),bpm,trim,drums,strength))
  if(!id){
    id=uid()
    await (await db).add('takes',await rawAudio(body,rate),id)
  }
  return {...result,source:id}
}

function click(ctx:AudioContext, destination:AudioNode, time:number, accent:boolean) {
  const osc=ctx.createOscillator()
  const gain=ctx.createGain()
  osc.frequency.value=accent?1080:720
  gain.gain.setValueAtTime(0.001,time)
  gain.gain.exponentialRampToValueAtTime(0.12,time+0.003)
  gain.gain.exponentialRampToValueAtTime(0.001,time+0.058)
  osc.connect(gain).connect(destination)
  osc.start(time)
  osc.stop(time+0.06)
}

export type Recording={finish:()=>Promise<ArrayBuffer>,rate:number,start:number}

export async function beginRecording(
  project:Project, at:number, count:boolean, tick:boolean, backing:boolean,
  onVolume:(v:number)=>void, onLost:()=>void
):Promise<Recording> {
  if(!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode){
    throw new Error('这个浏览器无法使用麦克风。请在系统浏览器中打开 HmmMusic，或选择导入录音。')
  }
  const ctx=await audio()
  if(!captureLoaded) {
    await ctx.audioWorklet.addModule(new URL('./capture.js',document.baseURI))
    captureLoaded=true
  }
  const hasSolo=project.tracks.some(t=>t.solo)
  const audible=project.tracks.some(t=>!t.mute && t.volume && t.notes.length && (!hasSolo || t.solo))
  const buffer=backing && audible ? await mix(project) : null
  const stream=await navigator.mediaDevices.getUserMedia({audio:{
    channelCount:1,noiseSuppression:false,autoGainControl:false,echoCancellation:false
  }})
  let started=false
  try {
    const take=captureStream(ctx,stream,buffer,project.bpm,at,count,tick,onVolume,onLost)
    started=true
    return take
  } finally {
    if(!started)for(const track of stream.getTracks())track.stop()
  }
}

function captureStream(ctx:AudioContext,stream:MediaStream,buffer:AudioBuffer|null,bpm:number,at:number,
  count:boolean,tick:boolean,onVolume:(v:number)=>void,onLost:()=>void):Recording {
  const seconds=60/bpm
  const t0=ctx.currentTime+(count?.18:.035)
  const start=t0+(count?4*seconds:0)
  const output=ctx.createGain()
  output.connect(ctx.destination)
  const mic=ctx.createMediaStreamSource(stream)
  const latency=(buffer||count||tick) ? Math.min(.3,(ctx.baseLatency||0)+(ctx.outputLatency||0)) : 0
  const capture=new AudioWorkletNode(ctx,'hmm-capture',{numberOfInputs:1,numberOfOutputs:1,
      channelCount:1,channelCountMode:'explicit',processorOptions:{start:Math.round((start+latency)*ctx.sampleRate)}})
  const blocks:Float32Array[]=[]
  let done:(data:ArrayBuffer)=>void
  const result=new Promise<ArrayBuffer>(resolve=>{done=resolve})
  capture.port.onmessage=({data})=>{
    if(data==='end') {
      const full=new Float32Array(blocks.reduce((v,b)=>v+b.length,0))
      let off=0
      for(const block of blocks){full.set(block,off);off+=block.length}
      done(full.buffer)
    } else {
      blocks.push(data)
      let peak=0
      for(const x of data) peak=Math.max(peak,Math.abs(x))
      onVolume(peak)
    }
  }
  mic.connect(capture)
  // 处理器不把输入复制到输出，录音时耳机只播放已有声部和节拍器。
  capture.connect(ctx.destination)
  for(const track of stream.getTracks()) track.onended=onLost
  if(count) for(let i=0;i<4;i++) click(ctx,output,t0+i*seconds,i===0)
  const music=buffer&&at*seconds<buffer.duration?play(ctx,buffer,start,at*seconds):null
  let next=0
  const scheduler=window.setInterval(()=>{
    if(tick) while(start+next*seconds<ctx.currentTime+0.15) {
      click(ctx,output,start+next*seconds,next%4===0)
      next++
    }
  },60)
  return {rate:ctx.sampleRate,start:start+latency,finish:async()=>{
    clearInterval(scheduler)
    music?.stop()
    output.disconnect()
    capture.port.postMessage('stop')
    for(const track of stream.getTracks())track.stop()
    mic.disconnect()
    const data=await result
    capture.disconnect()
    capture.port.close()
    return data
  }}
}
