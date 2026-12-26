import {MidiEvent,writeMidi} from 'midi-file'
import wav from '@audio/encode-wav'
import mp3 from '@audio/encode-mp3'
import flac from '@audio/encode-flac'
import {Zip,ZipPassThrough,strToU8} from 'fflate'
import ReaperBase from 'rppp/src/reaper-base'
import {Note,Track,Project,safeTitle} from '../ui/model'

export const rate=44100
export type Stereo=[Float32Array<ArrayBuffer>,Float32Array<ArrayBuffer>]

export function timeline(notes:Note[],units:number){
  const sequence=notes.flatMap(n=>{
    const start=Math.round(n.beat*units)
    const end=Math.max(start+1,Math.round((n.beat+n.length)*units))
    return [{frame:start,key:n.key,v:n.velocity},{frame:end,key:n.key,v:0}]
  })
  return sequence.sort((a,b)=>a.frame-b.frame || a.v-b.v || a.key-b.key)
}

export function midi(tracks:Track[],project:Project){
  if(tracks.filter(t=>t.program!==128).length>15)throw new Error('通用 MIDI 最多容纳 15 条旋律音轨和一个鼓组通道。')
  const text=(s:string)=>String.fromCharCode(...strToU8(s))
  const ticks=960
  const conductor:MidiEvent[]=[
    {deltaTime:0,type:'setTempo',microsecondsPerBeat:Math.round(60000000/project.bpm)},
    {deltaTime:0,type:'timeSignature',numerator:4,denominator:4,metronome:24,thirtyseconds:8}
  ]
  let at=0
  for(const section of project.sections){
    const next=Math.round(section.beat*ticks)
    conductor.push({deltaTime:next-at,type:'marker',text:text(section.name)})
    at=next
  }
  conductor.push({deltaTime:0,type:'endOfTrack'})
  const lanes=[conductor]
  let nextChannel=0
  for(const t of tracks){
    if(nextChannel===9)nextChannel++
    const channel=t.program===128?9:nextChannel++
    const events:MidiEvent[]=[
      {deltaTime:0,type:'trackName',text:text(t.name)},
      {deltaTime:0,type:'programChange',channel,programNumber:t.program%128},
      {deltaTime:0,type:'controller',channel,controllerType:7,value:t.volume},
      {deltaTime:0,type:'controller',channel,controllerType:10,value:Math.round(64+t.pan*.63)}
    ]
    let prev=0
    for(const {frame,v,key} of timeline(t.notes,ticks)){
      events.push({deltaTime:frame-prev,type:v?'noteOn':'noteOff',channel,noteNumber:key,velocity:v})
      prev=frame
    }
    events.push({deltaTime:0,type:'endOfTrack'})
    lanes.push(events)
  }
  const data=writeMidi({header:{format:1,numTracks:lanes.length,ticksPerBeat:ticks},tracks:lanes})
  return new Uint8Array(data)
}

export async function encode(channels:Stereo,kind:string){
  const opts={channels:2,sampleRate:rate,frames:channels[0].length,stream:true}
  const encoder=kind==='mp3'?await mp3({...opts,bitrate:320}):
    kind==='flac'?await flac({...opts,bitDepth:24}):await wav({...opts,bitDepth:24})
  const chunks:BlobPart[]=[]
  try{
    for(let i=0;i<opts.frames;i+=32768){
      const chunk=encoder.encode(channels.map(c=>c.subarray(i,i+32768)))
      if(chunk.length)chunks.push(chunk as Uint8Array<ArrayBuffer>)
    }
    chunks.push(encoder.flush() as Uint8Array<ArrayBuffer>)
    const type=kind==='mp3'?'audio/mpeg':'audio/'+kind
    const blob=new Blob(chunks,{type})
    const header=encoder.head?.()
    return header?new Blob([header as Uint8Array<ArrayBuffer>,blob.slice(header.length)],{type}):blob
  }finally{encoder.free()}
}

type Stem={name:string,filename:string,level:number}
function rpp(stems:Stem[],frames:number,bpm:number,gain:number){
  const tag=(token:string,...params:(string|number)[])=>({token,params})
  const doc=new ReaperBase({token:'REAPER_PROJECT',params:[.1,'7.86/win64',0],contents:[
    tag('TEMPO',bpm,4,4),tag('SAMPLERATE',rate,0,0),tag('RENDER_FILE','REAPER 成品'),tag('RENDER_PATTERN','HmmMusic-mix')
  ]})
  for(const {name,filename,level} of stems){
    const source=new ReaperBase({token:'SOURCE',params:['WAVE'],contents:[tag('FILE',filename)]})
    const item=new ReaperBase({token:'ITEM',contents:[
      tag('POSITION',0),tag('LENGTH',frames/rate),tag('LOOP',0),tag('NAME',name),source
    ]})
    doc.add(new ReaperBase({token:'TRACK',contents:[
      tag('NAME',name),tag('VOLPAN',level*gain,0,-1,-1,1),item
    ]}))
  }
  return strToU8(doc.dump()+'\n')
}
export class Stems {
  private chunks:Blob[]=[]
  private tracks:Stem[]=[]
  private archive=new Zip((err,data)=>{
    if(err)throw err
    this.chunks.push(new Blob([data as Uint8Array<ArrayBuffer>]))
  })
  private async add(name:string,source:Blob|Uint8Array){
    const file=new ZipPassThrough(name)
    this.archive.add(file)
    if(source instanceof Blob){
      for(let i=0;i<source.size;i+=1048576){
        file.push(new Uint8Array(await source.slice(i,i+1048576).arrayBuffer()))
      }
      file.push(new Uint8Array(),true)
    }else file.push(source,true)
  }
  async stem(title:string,channels:Stereo,level:number){
    const name=safeTitle(title)
    const filename=String(this.tracks.length+1).padStart(2,'0')+' '+name+'.wav'
    this.tracks.push({name,filename,level})
    await this.add(filename,await encode(channels,'wav'))
  }
  async finish(project:Project,mix:Stereo,score:Uint8Array,gain:number){
    await this.add('HmmMusic.rpp',rpp(this.tracks,mix[0].length,project.bpm,gain))
    await this.add('乐谱.mid',score)
    await this.add('成品.wav',await encode(mix,'wav'))
    this.archive.end()
    return new Blob(this.chunks,{type:'application/zip'})
  }
}
