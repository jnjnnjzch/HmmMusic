import {Note, Project, Track, noteStart, uid} from '../ui/model'

export function prepared(t:Track): Note[] {
  const out:Note[]=[]
  for(const n of t.notes){
    const start=noteStart(t,n), end=start+n.length, key=n.key+t.transpose
    if(end<=0)continue
    if(key<0 || key>127)throw new Error('移调以后有音符超出了音域。')
    const beat=Math.max(0,start)
    out.push({beat,key,length:Math.max(.02,end-beat),velocity:n.velocity})
  }
  out.sort((a,b)=>a.beat-b.beat)
  const last=new Map<number,Note>()
  for(const n of out){
    const previous=last.get(n.key)
    if(previous)previous.length=Math.min(previous.length,n.beat-previous.beat)
    last.set(n.key,n)
  }
  return out.filter(n=>n.length>=.005)
}

export function playable(p:Project){
  const solo=p.tracks.some(t=>t.solo)
  const active=p.tracks.filter(t=>!t.mute && t.volume && (!solo||t.solo))
    .map(t=>({...t,notes:prepared(t)})).filter(t=>t.notes.length)
  if(!active.length)throw new Error('没有能播放的音符，请检查音量、静音和独奏设置。')
  return active
}

export function endBeat(tracks:Track[]){
  return tracks.reduce((end,t)=>t.notes.reduce((max,n)=>Math.max(max,n.beat+n.length),end),0)
}
const maxIndex=(values:number[])=>values.indexOf(Math.max(...values))
function scale(notes:Note[]){
  const weights=new Float64Array(12)
  for(const n of notes)weights[n.key%12]+=Math.min(2,n.length)+.18
  weights[notes[0].key%12]+=.4
  weights[notes.at(-1)!.key%12]++
  let highest=-Infinity,best:number[]=[]
  for(let root=0;root<12;root++){
    for(const pattern of [[0,2,4,5,7,9,11],[0,2,3,5,7,8,10]]){
      const keys=pattern.map(n=>(n+root)%12)
      const score=keys.reduce((s,k)=>s+weights[k],0)+.32*weights[root]+.12*weights[keys[2]]+.2*weights[keys[4]]
      if(score>highest){highest=score;best=keys}
    }
  }
  return best
}
const isBass=(t:Track)=>t.program>=32 && t.program<=39
function harmony(voices:Track[],bars:number){
  const keys=scale(voices[0].notes)
  const chords=keys.map((_,i)=>[0,2,4].map(j=>keys[(i+j)%7]))
  const histogram=Array.from({length:bars},()=>new Float64Array(12))
  const roots=histogram.map(()=>new Float64Array(12))
  voices.forEach((t,index)=>{
    const bass=isBass(t), weight=index===0?1:bass?.8:.45
    for(const n of t.notes){
      const left=n.beat, right=left+n.length
      for(let b=Math.floor(left/4);b<Math.min(bars,Math.ceil(right/4));b++){
        const overlap=Math.min(right,b*4+4)-Math.max(left,b*4)
        histogram[b][n.key%12]+=(overlap+.15)*weight
        if(bass)roots[b][n.key%12]+=overlap*(left<=4*b+.15?1.5:.5)
      }
    }
  })
  // 每小节比较七个和弦，同时考虑前后和弦的连接以及用户哼出的贝斯。
  const back=histogram.map(()=>new Uint8Array(7))
  const movement=[-.54,.34,.1,.52,.25,.37,.1]
  let scores:number[]=[]
  for(let b=0;b<bars;b++){
    scores=chords.map((chord,i)=>{
      let value=chord.reduce((s,k)=>s+2.5*histogram[b][k],0)+roots[b][chord[0]]
      if((chord[2]-chord[0]+12)%12===6)value-=1.55
      if(!i && (!b||b===bars-1))value+=.96
      if(b){
        const possible=scores.map((s,j)=>s+movement[(i+7-j)%7])
        back[b][i]=maxIndex(possible)
        value+=possible[back[b][i]]
      }
      return value
    })
  }
  let i=maxIndex(scores)
  const path:number[][]=[]
  for(let b=bars-1;b>=0;b--){path.push(chords[i]);i=back[b][i]}
  return path.reverse()
}

const styles:Record<string,[string,number,number,number,boolean]>={
  piano:['柔和钢琴',0,42,49,false],
  folk:['木吉他',24,32,73,true],
  lofi:['电钢琴',4,33,89,true],
  pop:['流行钢琴',0,33,48,true]
}
function part(name:string,program:number,notes:Note[],volume:number,pan:number):Track{
  return {id:uid(),name,program,notes,volume,pan,offset:0,transpose:0,snap:0,mute:false,solo:false,generated:true}
}
const note=(beat:number,length:number,key:number,velocity:number):Note=>({beat,length,key,velocity})
export function arrange(project:Project,style:string,extend:boolean):Project{
  const [title,instrument,low,high,rhythm]=styles[style]
  let originals=project.tracks.filter(t=>!t.generated).map(t=>({...t,solo:false}))
  const live=playable({...project,tracks:originals})
  const pitched=live.filter(t=>t.program!==128)
  if(!pitched.length)throw new Error('请先添加一条有音高的主旋律。')
  const bars=Math.max(1,Math.ceil((endBeat(live)-.04)/4))
  if((extend?bars*2+6:bars)*240/project.bpm>1200)throw new Error('编曲后会超过 20 分钟，请缩短旋律或提高速度。')
  let chords=harmony(pitched,bars)
  let sections=project.sections
  if(extend){
    const first=8, second=(4+bars)*4
    sections=['前奏','主题','间奏','再现','尾奏'].map((name,i)=>({name,beat:[0,first,first+4*bars,second,second+4*bars][i]}))
    originals=originals.map(t=>({...t,notes:[first,second].flatMap(at=>t.notes.map(n=>({...n,beat:n.beat+at})))}))
    const a=chords[0],b=chords.at(-1)!
    chords=[a,b,...chords,a,b,...chords,b,a]
  }
  const line:Note[]=[],bass:Note[]=[],pad:Note[]=[],drums:Note[]=[]
  chords.forEach((chord,i)=>{
    const at=i*4
    const quiet=extend&&(i<2 || (i>=bars+2&&i<bars+4) || i>=chords.length-2)
    const lift=extend&&i>=bars+4&&i<chords.length-2
    const last=i===chords.length-1
    const root=36+chord[0]
    const voicing=chord.map(x=>49+(x+11)%12).sort((a,b)=>a-b)
    voicing.push(voicing[0]+12)
    const v=54+(lift?7:quiet?-6:0)
    if(last&&extend){
      voicing.forEach((pitch,j)=>line.push(note(at+j*.036,3.7-j*.04,pitch,v+3)))
    }else if(style==='piano'||style==='folk'){
      const pattern=i%2===0?[0,2,1,3,1,2,3,2]:[0,1,3,2,1,2,1,3]
      pattern.forEach((degree,j)=>line.push(note(at+.5*j+(j%2?.013:0),.84,voicing[degree],v+(j%4===0?6:-3))))
    }else{
      const pattern=style==='lofi'?[[0,1.28],[1.62,.74],[2.56,1.28]]:[[0,1.33],[1.5,.32],[2,1.35],[3.5,.36]]
      pattern.forEach(([beat,len],j)=>voicing.slice(0,3).forEach((pitch,k)=>line.push(note(at+beat+k*.012,len,pitch,v-j*2))))
    }
    bass.push(note(at,quiet||last?3.45:1.82,root,v+15))
    if(!quiet&&!last)bass.push(note(at+2,1.67,i%2?36+chord[2]:root,v+6))
    for(const k of [1,2])pad.push(note(at+k*.022,3.86,voicing[k]+(lift?12:0),43+k*3))
    if(rhythm&&!quiet){
      for(let j=0;j<8;j++)drums.push(note(at+j/2+(j%2&&style==='lofi'?.075:0),.12,42,(j%2?31:48)+(lift?4:0)))
      for(const k of (lift||i%2?[0,2,2.75]:[0,2.5]))drums.push(note(at+k,.18,36,k?65:78))
      for(const k of [1,3])drums.push(note(at+k+.015,.16,style==='folk'?37:38,64))
    }
  })
  const tracks:Track[]=[...originals,part(title,instrument,line,61,-20)]
  if(!live.some(isBass))tracks.push(part('低音',low,bass,64,0))
  tracks.push(part('和声',high,pad,38,23))
  if(drums.length&&!live.some(t=>t.program===128))tracks.push(part('节奏',128,drums,54,0))
  if(tracks.length>16)throw new Error('加入伴奏后超过 16 条音轨，请先减少音轨。')
  return {...project,tracks,sections,style}
}
