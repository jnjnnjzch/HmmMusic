import {expose,transfer} from 'comlink'
import {BasicSoundBank,SoundBankLoader,SpessaLog,SpessaSynthProcessor} from 'spessasynth_core'
import {Note,Project,Result,safeTitle} from '../ui/model'
import {asset} from './assets'
import {encode,midi,rate,Stems,Stereo,timeline} from './formats'
import {endBeat,playable} from './score'

SpessaLog.setLogLevel(false,false,false)
let bank:BasicSoundBank
async function instruments(){
  if(bank)return bank
  const file=await (await asset('instruments.sf3')).arrayBuffer()
  await BasicSoundBank.ready
  bank=SoundBankLoader.fromArrayBuffer(file)
  return bank
}
const stereo=(frames:number):Stereo=>[new Float32Array(frames),new Float32Array(frames)]
const send=(channels:Stereo)=>transfer(channels,[channels[0].buffer,channels[1].buffer])

async function synthesize(program:number,notes:Note[],bpm:number,output:Stereo){
  const synth=new SpessaSynthProcessor(rate,{effectsEnabled:false,eventsEnabled:false})
  synth.soundBankManager.addSoundBank(await instruments(),'HmmMusic')
  await synth.ready
  const ch=program===128?9:0
  synth.programChange(ch,program%128)
  const events=timeline(notes,rate*60/bpm)
  const first=events[0].frame
  const end=Math.min(output[0].length,events.at(-1)!.frame+rate*2)
  let cursor=first
  for(const event of [...events,{frame:end,v:0,key:-1}]){
    while(cursor<event.frame){
      const frames=Math.min(128,event.frame-cursor)
      synth.process(output[0],output[1],cursor,frames)
      cursor+=frames
    }
    if(event.key<0)break
    if(event.v)synth.noteOn(ch,event.key,event.v)
    else synth.noteOff(ch,event.key)
  }
  synth.stopAll(true)
  return {first,end}
}
function master([l,r]:Stereo,room:number){
  // 四条交叉反馈的延迟线添加短混响，左右声道共用压缩增益。
  const lines=[1307,1601,1877,2069].map(n=>new Float32Array(n))
  const [a,b,c,d]=lines
  let y0=0,y1=0,y2=0,y3=0,dcL=0,dcR=0,env=0,peak=0
  const wet=room*.0015
  const tail=.21*rate
  for(let i=0;i<l.length;i++){
    dcL+=.0039*(l[i]-dcL)
    dcR+=.0039*(r[i]-dcR)
    let left=l[i]-dcL,right=r[i]-dcR
    if(wet){
      const ia=i%a.length, ib=i%b.length, ic=i%c.length, id=i%d.length
      y0+=.58*(a[ia]-y0);y1+=.58*(b[ib]-y1)
      y2+=.58*(c[ic]-y2);y3+=.58*(d[id]-y3)
      a[ia]=left+.335*(y0+y1+y2+y3)
      b[ib]=right+.325*(y0-y1+y2-y3)
      c[ic]=right+.34*(y0+y1-y2-y3)
      d[id]=left+.33*(y0-y1-y2+y3)
      left+=wet*(y0+y2)
      right+=wet*(y1-y3)
    }
    const pressure=Math.max(Math.abs(left),Math.abs(right))
    env+=(pressure-env)*(pressure>env?.00151:.000134)
    const reduction=(env>.14?Math.sqrt(.14/env):1)*Math.min(1,(l.length-1-i)/tail)
    l[i]=left*reduction
    r[i]=right*reduction
    peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
  }
  if(!Number.isFinite(peak)||peak<.000001)throw new Error('没有合成出声音，请检查音轨中的音符和所选乐器。')
  const gain=Math.min(12,.87/peak)
  for(let i=0;i<l.length;i++){l[i]*=gain;r[i]*=gain}
}
async function render(project:Project,stems?:Stems){
  const voices=playable(project)
  const seconds=endBeat(voices)*60/project.bpm
  if(seconds>1200)throw new Error('请将作品控制在 20 分钟以内。')
  const total=Math.round(seconds*rate)+rate*2
  if(stems && total*6*(voices.length+1)>4050000000)throw new Error('分轨文件会超过 ZIP 的容量，请缩短作品或减少同时导出的声部。')
  const mix=stereo(total),dry=stereo(total)
  for(const t of voices){
    const {first,end}=await synthesize(t.program,t.notes,project.bpm,dry)
    const theta=(100+t.pan)*Math.PI/400, volume=t.volume*Math.SQRT2/100
    const left=volume*Math.cos(theta),right=volume*Math.sin(theta)
    let peak=0
    for(let i=first;i<end;i++){
      const fade=Math.min(1,(end-i-1)/2205)
      mix[0][i]+=(dry[0][i]*=left*fade)
      mix[1][i]+=(dry[1][i]*=right*fade)
      peak=Math.max(peak,Math.abs(dry[0][i]),Math.abs(dry[1][i]))
    }
    if(!Number.isFinite(peak)||peak<1e-7)throw new Error('「'+t.name+'」没有声音，请检查音符和乐器音域。')
    if(stems){
      const level=Math.max(.01,peak/.75)
      for(let i=first;i<end;i++){dry[0][i]/=level;dry[1][i]/=level}
      await stems.stem(t.name,dry,level)
    }
    dry[0].fill(0,first,end);dry[1].fill(0,first,end)
  }
  let peak=0
  if(stems)for(let i=0;i<total;i++)peak=Math.max(peak,Math.abs(mix[0][i]),Math.abs(mix[1][i]))
  master(mix,project.room)
  return {mix,gain:Math.min(8,.7/Math.max(peak,1e-6))}
}
async function save(project:Project,kind:string):Promise<Result>{
  const title=safeTitle(project.name)
  if(kind==='midi'){
    const blob=new Blob([midi(playable(project),project)],{type:'audio/midi'})
    return {kind,name:title+'.mid',blob}
  }
  if(kind==='reaper'){
    const score=midi(playable(project),project),stems=new Stems()
    const {mix,gain}=await render(project,stems)
    return {kind,name:title+' - REAPER.zip',blob:await stems.finish(project,mix,score,gain)}
  }
  const {mix}=await render(project)
  return {kind,name:title+'.'+kind,blob:await encode(mix,kind)}
}
const actions={
  preview:async(project:Project)=>send((await render(project)).mix),
  audition:async(program:number,key:number)=>{
    const out=stereo(Math.floor(rate*1.75))
    await synthesize(program,[{beat:0,length:.64,key,velocity:92}],110,out)
    master(out,12)
    for(const side of out)for(let i=0;i<side.length;i++)side[i]*=.55
    return send(out)
  },save
}
export type Sound=typeof actions
expose(actions)
