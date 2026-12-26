import {expose} from 'comlink'
import FFT from 'fft.js'
import {env, InferenceSession, Tensor} from 'onnxruntime-web/wasm'
import {clamp} from '../ui/model'
import {asset} from './assets'

const hop=256, step=hop/16000
let session:InferenceSession
async function detector(){
  if(session)return session
  const [wasm,model]=await Promise.all([asset('ort.bin'),asset('swift-f0.onnx')])
  env.wasm.numThreads=1
  env.wasm.wasmBinary=await new Response(wasm.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  session=await InferenceSession.create(await model.arrayBuffer(),{executionProviders:['wasm']})
  env.wasm.wasmBinary=undefined
  return session
}
function quantile(data:ArrayLike<number>,q:number){
  const sorted=Float64Array.from(data).sort()
  const x=(sorted.length-1)*q, i=Math.floor(x)
  return sorted[i]+(sorted[Math.ceil(x)]-sorted[i])*(x-i)
}

type Detected={start:number,end:number,key:number,velocity:number,uncertain:boolean}
type Segment={start:number,end:number,pitch:number,level:number,conf:number}

// 按 SwiftF0 的帧间距处理。每段保留模型感受范围内的上下文，以免切断跨段的长音。
async function analyse(signal:Float32Array){
  const model=await detector()
  const n=Math.floor(signal.length/hop)
  const pitch=new Float64Array(n),confidence=new Float64Array(n),db=new Float64Array(n)
  let previous=0
  const size=900
  for(let start=0;start<n;start+=size){
    const end=Math.min(n,start+size),left=Math.max(0,start-11)
    const samples=signal.subarray(left*hop,end<n?(end+10)*hop:signal.length)
    const result=await model.run({
      audio:new Tensor('float32',samples,[1,samples.length]),
      fmin:new Tensor('float32',new Float32Array([60]),[]),
      fmax:new Tensor('float32',new Float32Array([1100]),[])
    })
    const hz=result.pitch.data as Float32Array, prob=result.confidence.data as Float32Array
    for(let i=start;i<end;i++){
      let power=0,peak=0
      for(let j=i*hop;j<(i+1)*hop;j++){
        power+=signal[j]*signal[j]
        peak=Math.max(peak,Math.abs(signal[j]))
      }
      db[i]=10*Math.log10(Math.max((power+previous)/512,1e-14))
      previous=power
      const f=hz[i-left]
      if(f>0&&peak>=.001){
        pitch[i]=69+12*Math.log2(f/440)
        confidence[i]=prob[i-left]
      }
    }
    for(const tensor of Object.values(result))tensor.dispose()
  }
  return {pitch,confidence,db}
}

// 分段代价依据 SwiftF0 的 segment_notes。候选音高精确到音分，换气、弱音和突然的音量变化会提高持续音的代价。
async function melody(signal:Float32Array,strength:number):Promise<Detected[]>{
  const {pitch,confidence,db}=await analyse(signal)
  const floor=Math.max(-60,quantile(db,.96)-33-(1-strength)*10)
  const candidates=new Set<number>()
  for(let i=0;i<pitch.length;i++){
    if(db[i]<floor)confidence[i]=0
    if(confidence[i]>0)candidates.add(Math.round(pitch[i]*100)/100)
  }
  const centers=Float64Array.from(candidates).sort()
  if(!centers.length)return []
  const cost=new Float64Array(centers.length).fill(Infinity)
  const starts=new Uint32Array(centers.length)
  const prev=new Uint32Array(pitch.length+1),kind=new Int32Array(pitch.length+1).fill(-1)
  const penalty=(54+strength*110)/16
  let best=0
  for(let i=0;i<pitch.length;i++){
    let left=db[i],right=db[i]
    for(let j=1;j<=4;j++){
      left=Math.max(left,db[Math.max(0,i-j)])
      right=Math.max(right,db[Math.min(db.length-1,i+j)])
    }
    const c=clamp(confidence[i],.01,.99)
    const quiet=Math.log((1-c)/c)+Math.max(0,Math.min(left,right)-db[i]-3.0103)
    const open=best+penalty
    let value=best, win=-1
    for(let j=0;j<centers.length;j++){
      if(open<cost[j]){starts[j]=i;cost[j]=open}
      cost[j]+=confidence[i]*Math.min(Math.abs(centers[j]-pitch[i]),2)+quiet
      if(cost[j]<value){value=cost[j];win=j}
    }
    best=value
    kind[i+1]=win
    prev[i+1]=win<0?i:starts[win]
  }
  const raw:Segment[]=[]
  for(let b=pitch.length;b>0;b=prev[b]){
    const a=prev[b]
    if(kind[b]<0||b-a<3+Math.round(strength*3))continue
    const conf=confidence.subarray(a,b).reduce((s,c)=>s+c,0)/(b-a)
    if(conf<.52+.15*strength)continue
    raw.push({start:a*step,end:b*step,pitch:centers[kind[b]],conf,level:quantile(db.subarray(a,b),.75)})
  }
  const parts:Segment[]=[]
  for(const n of raw.reverse()){
    const old=parts.at(-1)
    if(old && Math.abs(old.pitch-n.pitch)<.7 && n.start-old.end<.025+.115*strength){
      const gap=db.subarray(Math.max(0,Math.round(old.end/step)-1),Math.round(n.start/step)+1)
      const dip=Math.min(n.level,old.level)-Math.min(...gap)
      if(dip<12||n.start-old.end<=.013+.095*strength){
        const a=old.end-old.start,b=n.end-n.start
        old.pitch=(a*old.pitch+b*n.pitch)/(a+b)
        old.end=n.end
        old.level=Math.max(old.level,n.level)
        continue
      }
    }
    parts.push(n)
  }
  if(!parts.length)return []
  const reference=quantile(parts.map(n=>n.level),.85)
  return parts.map((n,i)=>{
    let re=0,im=0,sum=0
    for(let j=Math.max(0,i-5);j<Math.min(parts.length,i+6);j++){
      const p=parts[j],w=Math.min(1,p.end-p.start)*p.conf
      re+=Math.cos(p.pitch*2*Math.PI)*w
      im+=Math.sin(p.pitch*2*Math.PI)*w
      sum+=w
    }
    const drift=Math.atan2(im,re)/(2*Math.PI)*Math.min(1,1.6*Math.hypot(re,im)/sum)
    const corrected=n.pitch-clamp(drift,-.42,.42)*strength
    const key=Math.round(corrected)
    return {start:n.start,end:n.end,key,velocity:Math.floor(clamp(93+(n.level-reference)*1.55,52,108)),
      uncertain:Math.abs(corrected-key)>.36||n.conf<.8||Math.abs(n.pitch-Math.round(n.pitch))>.39}
  })
}

function percussion(signal:Float32Array):Detected[]{
  const stride=128,frame=512
  const fft=new FFT(frame)
  const window=Float64Array.from({length:frame},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(frame-1)))
  const energy=new Float64Array(1+Math.floor((signal.length-frame)/stride))
  for(let i=0;i<energy.length;i++){
    let power=0
    for(let j=i*stride;j<i*stride+frame;j++)power+=signal[j]*signal[j]
    energy[i]=Math.sqrt(power/frame)
  }
  const threshold=Math.max(.004,.04*quantile(energy,.98),2*quantile(energy,.2))
  const hits:Detected[]=[]
  let previous=-20
  for(let i=0;i<energy.length;i++){
    const loud=energy[i]
    if(i-previous<11||loud<threshold||loud<Math.max(...energy.subarray(Math.max(0,i-4),i+5)))continue
    if(i>4&&Math.min(...energy.subarray(Math.max(0,i-10),i))>loud*.55)continue
    let high=0,center=0
    const count=Math.min(5,energy.length-i)
    for(let k=0;k<count;k++){
      const data=window.map((w,j)=>w*signal[(i+k)*stride+j])
      const spectrum=fft.createComplexArray()
      fft.realTransform(spectrum,data)
      let sum=1e-12,h=0,weighted=0
      for(let j=0;j<=frame/2;j++){
        const power=spectrum[2*j]**2+spectrum[2*j+1]**2
        sum+=power
        if(j>=108)h+=power
        weighted+=power*j*16000/frame
      }
      high+=h/sum/count
      center+=weighted/sum/count
    }
    const start=i*stride/16000
    hits.push({start,end:start+.082,key:high>.43?42:center<255?36:38,
      velocity:Math.floor(clamp(58+140*loud,60,118)),uncertain:false})
    previous=i
  }
  return hits
}
function tempo(notes:Detected[]){
  if(notes.length<4)return 96
  let best=-Infinity,bpm=96
  for(let r=62;r<=160;r++){
    let score=0
    for(const n of notes){
      const b=(n.start-notes[0].start)*r/60,e=Math.abs(b-Math.round(b))
      score+=Math.exp(-((e/.135)**2))+.64*Math.exp(-(((.5-e)/.11)**2))
    }
    score=score/notes.length-.16*Math.abs(Math.log2(r/97))
    if(score>best){bpm=r;best=score}
  }
  return bpm
}
async function transcribe(signal:Float32Array,bpm:number,trim:boolean,drums:boolean,strength:number){
  if(signal.length<2880||signal.length>9600000)throw new Error('请使用 0.18 秒到 10 分钟的录音。')
  const avg=signal.reduce((total,v)=>total+v,0)/signal.length
  let peak=0
  for(let i=0;i<signal.length;i++)peak=Math.max(peak,Math.abs(signal[i]-=avg))
  if(!Number.isFinite(peak)||peak<.00012)throw new Error('没有听到声音，请检查麦克风或录音文件。')
  for(let i=0;i<signal.length;i++)signal[i]*=.86/peak
  const events=drums?percussion(signal):await melody(signal,strength/100)
  if(!events.length)throw new Error('没有识别出稳定的声音，请靠近麦克风，单独哼唱一个声部。')
  const rate=bpm||tempo(events), initial=trim?events[0].start:0
  return {bpm:rate,trimSeconds:initial,notes:events.map(n=>({
    beat:(n.start-initial)*rate/60,length:(n.end-n.start)*rate/60,key:n.key,velocity:n.velocity,uncertain:n.uncertain
  }))}
}
export type Listener=typeof transcribe
expose(transcribe)
