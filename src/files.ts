import {expose} from 'comlink'
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate'
import {z} from 'zod'
import {Project,Result,instruments,uid,safeTitle} from '../ui/model'
import {source,takeIds} from './library'

const key=z.string().regex(/^[a-f\d]{32}$/)
const short=z.string().trim().min(1).max(80)
const midi=z.int().min(0).max(127)
const beat=z.number().min(0).max(8400)
const percent=z.number().min(0).max(100)
const bpm=z.int().min(40).max(210)
const note=z.object({key:midi,beat,length:z.number().min(.001).max(4200),
  velocity:z.int().min(1).max(127),uncertain:z.boolean().optional()})
const track=z.object({
  id:key,name:short,notes:z.array(note).max(30000),
  program:z.int().refine(n=>instruments.some(([code])=>code===n)),
  volume:z.int().min(0).max(120),pan:z.int().min(-100).max(100),snap:percent,
  offset:z.number().min(-4200).max(4200),transpose:z.int().min(-48).max(48),
  mute:z.boolean(),solo:z.boolean(),generated:z.boolean().optional(),
  source:key.optional(),strength:percent.optional(),sourceBpm:bpm.optional(),
  insertAt:beat.optional(),trim:z.boolean().optional(),extraTakes:z.array(key).max(512).optional()
})
const archive=z.object({version:z.literal(1),project:z.object({
  id:key,name:short,bpm,room:percent,tracks:z.array(track).min(1).max(16),
  sections:z.array(z.object({beat,name:short})).max(32),
  style:z.enum(['piano','folk','lofi','pop']).optional()
})})
const max=512*1024**2
async function backup(project:Project):Promise<Result>{
  const bytes=strToU8(JSON.stringify(archive.parse({version:1,project})))
  if(bytes.byteLength>32*1024**2)throw new Error('音符过多，无法保存工程文件。')
  const files:Record<string,Uint8Array>={'project.json':bytes}
  let size=bytes.length
  for(const id of takeIds(project)){
    const audio=await source(id)
    size+=audio.size
    if(size>max-1048576)throw new Error('工程文件会超过 512 MB，请分开备份各个声部。')
    files[id+'.wav']=new Uint8Array(await audio.arrayBuffer())
  }
  const payload=zipSync(files,{level:0})
  return {name:safeTitle(project.name)+'.hmm',kind:'project',
    blob:new Blob([payload as Uint8Array<ArrayBuffer>],{type:'application/octet-stream'})}
}
async function restore(file:File){
  if(file.size>max)throw new Error('请选择 512 MB 以内的 HmmMusic 工程。')
  const seen=new Set<string>()
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
    const manifest=entry.name==='project.json'
    if((!manifest&&!/^[0-9a-f]{32}\.wav$/.test(entry.name))||seen.has(entry.name)||
        entry.compression!==0||entry.size!==entry.originalSize||entry.size>(manifest?32:240)*1024**2){
      throw new Error('工程内容不符合 HmmMusic 格式。')
    }
    seen.add(entry.name)
    return true
  }})
  if(!files['project.json'])throw new Error('未找到 HmmMusic 工程信息。')
  const parsed=archive.safeParse(JSON.parse(strFromU8(files['project.json'])))
  if(!parsed.success)throw new Error('工程数据不完整或版本不兼容。')
  const p=parsed.data.project
  if(p.sections.some((s,i)=>i>0&&s.beat<p.sections[i-1].beat))throw new Error('工程的段落顺序有误。')
  const takes=new Map<string,Blob>(),ids=new Map<string,string>()
  for(const original of takeIds(p)){
    const data=files[original+'.wav']
    if(!data?.length)throw new Error('工程中缺少一段原始录音。')
    const id=uid()
    ids.set(original,id)
    takes.set(id,new Blob([data as Uint8Array<ArrayBuffer>],{type:'audio/wav'}))
  }
  for(const t of p.tracks){
    t.id=uid()
    if(t.source)t.source=ids.get(t.source)
    if(t.extraTakes)t.extraTakes=t.extraTakes.map(v=>ids.get(v)!)
  }
  return {project:{...p,id:uid()},takes}
}
const actions={backup,restore}
export type Files=typeof actions
expose(actions)
