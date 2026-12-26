export type Note = {beat:number, length:number, key:number, velocity:number, uncertain?:boolean}
export type Voice = {bpm:number, notes:Note[], source:string, trimSeconds:number}
export type Track = {
  id:string, name:string, notes:Note[], program:number, volume:number, pan:number, snap:number, transpose:number,
  offset:number, mute:boolean, solo:boolean, generated?:boolean, source?:string, strength?:number,
  sourceBpm?:number, trim?:boolean, insertAt?:number, extraTakes?:string[]
}
export type Project = {id:string, name:string, bpm:number, room:number, tracks:Track[], sections:{beat:number,name:string}[], style?:string}
export type Summary = {id:string,name:string,count:number,bpm:number,modified:number}
export type Result = {name:string,blob:Blob,kind:string}
export const instruments = [
  [0,'三角钢琴'],[4,'电钢琴'],[10,'八音盒'],[11,'颤音琴'],[24,'尼龙吉他'],[25,'钢弦吉他'],[27,'清音电吉他'],
  [30,'失真吉他'],[32,'原声贝斯'],[33,'指弹贝斯'],[38,'合成贝斯'],[40,'小提琴'],[42,'大提琴'],[45,'拨弦'],
  [46,'竖琴'],[48,'弦乐合奏'],[49,'柔和弦乐'],[56,'小号'],[65,'萨克斯'],[71,'单簧管'],[73,'长笛'],
  [80,'方波合成器'],[81,'锯齿波合成器'],[89,'氛围铺底'],[107,'日本筝'],[128,'架子鼓']
] as const
export const styles = [
  ['piano','抒情钢琴','分解和弦 · 大提琴 · 弦乐'],
  ['folk','木吉他民谣','木吉他 · 原声贝斯 · 轻打击乐'],
  ['lofi','轻松节拍','电钢琴 · 氛围和声 · 摇摆鼓点'],
  ['pop','流行乐队','钢琴 · 贝斯 · 弦乐 · 架子鼓']
]
export const palette = ['#e35c33','#338678','#7761b1','#3979b9','#b37a24','#ae577a']
export const uid = () => crypto.randomUUID().replaceAll('-','')
export const blank = ():Project => ({id:uid(),name:'未命名作品',bpm:96,tracks:[],room:34,sections:[]})
export const tone = (id:number) => instruments.find(([program])=>program===id)![1]
export const clamp = (n:number,lo:number,hi:number) => Math.min(hi, Math.max(lo,n))
export function noteStart(t:Track,n:Note) {
  return n.beat + (Math.round(n.beat * 4) / 4 - n.beat) * t.snap / 100 + t.offset
}
export function length(p:Project) {
  return p.tracks.reduce((end,t)=>t.notes.reduce((v,n)=>Math.max(v, noteStart(t,n)+n.length),end),0)
}
export const time = (s:number) => {
  const sec=Math.max(0, Math.floor(s))
  return [Math.floor(sec/60),sec%60].map(v=>String(v).padStart(2,'0')).join(':')
}
export function autoOctave(notes:Note[],program:number) {
  if(!notes.length)return 0
  let transpose=0
  const avg=notes.reduce((s,n)=>s+n.key,0)/notes.length
  if(program >= 32 && program <= 39) transpose = clamp(Math.round((41-avg)/12),-3,1)*12
  if(program === 40 || program === 73) transpose = clamp(Math.round((72-avg)/12),0,2)*12
  const pitches=notes.map(n=>n.key)
  return clamp(transpose, -12*Math.floor(Math.min(...pitches)/12), 12*Math.floor((127-Math.max(...pitches))/12))
}
export function makeTrack(voice:Voice, name:string, program:number, pos:number, trim:boolean):Track {
  const transpose=autoOctave(voice.notes,program)
  return {id:uid(), name, program, volume:90, pan:0, snap:0, offset:0, transpose,
    mute:false,solo:false,source:voice.source,sourceBpm:voice.bpm,strength:65,trim,insertAt:pos,
    notes:voice.notes.map(n=>({...n,beat:n.beat+pos}))}
}

export const safeTitle=(name:string)=>name.replace(/[<>:"/\\|?*\x00-\x1f`]/g,'_').replace(/[. ]+$/,'').slice(0,70) || 'HmmMusic'
