import {session} from './runtime.mjs'
import assert from 'node:assert/strict'

await session(async({view})=>{
  const {page,click}=await view()
  await click('录制哼唱')
  const input=await page.evaluate(async()=>{
    const ctx=new AudioContext({sampleRate:48000})
    await ctx.resume()
    const source=ctx.createBufferSource()
    const file=await fetch('./assets/example.wav')
    source.buffer=await ctx.decodeAudioData(await file.arrayBuffer())
    const dest=ctx.createMediaStreamDestination()
    source.connect(dest)
    const stream=ctx.createMediaStreamSource(dest.stream)
    await ctx.audioWorklet.addModule('./capture.js')
    const at=ctx.currentTime+.22
    const recorder=new AudioWorkletNode(ctx,'hmm-capture',{channelCount:1,channelCountMode:'explicit',
      processorOptions:{start:Math.round(at*ctx.sampleRate)}})
    stream.connect(recorder).connect(ctx.destination)
    const blocks=[]
    const complete=new Promise(resolve=>{
      recorder.port.onmessage=({data})=>{if(data==='end')resolve();else blocks.push(data)}
    })
    source.onended=()=>recorder.port.postMessage('stop')
    source.start(at,0,1.9)
    await complete
    const samples=blocks.reduce((n,b)=>n+b.length,0)
    const peak=Math.max(...blocks.map(b=>b.reduce((m,x)=>Math.max(m,Math.abs(x)),0)))
    dest.stream.getTracks().forEach(track=>track.stop())
    await ctx.close()
    return {samples,peak,secure:window.isSecureContext,api:typeof navigator.mediaDevices.getUserMedia}
  })
  console.log('浏览器录音处理',input)
  assert.equal(input.api,'function')
  assert.ok(input.secure&&input.samples>90000&&input.samples<94000&&input.peak>.01)
},process.argv[2])
