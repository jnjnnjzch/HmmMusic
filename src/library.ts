import {DBSchema,openDB} from 'idb'
import type {Project,Summary} from '../ui/model'

interface Library extends DBSchema{
  projects:{key:string,value:Project}
  summary:{key:string,value:Summary}
  takes:{key:string,value:Blob}
}
export const db=openDB<Library>('HmmMusic',1,{
  upgrade(store){
    store.createObjectStore('projects',{keyPath:'id'})
    store.createObjectStore('summary',{keyPath:'id'})
    store.createObjectStore('takes')
  }
})
export async function save(project:Project,takes:Map<string,Blob>=new Map()){
  const connection=await db
  const tx=connection.transaction(['projects','summary','takes'],'readwrite')
  const summary={id:project.id,name:project.name,bpm:project.bpm,count:project.tracks.length,modified:Date.now()}
  await Promise.all([tx.objectStore('projects').put(project),tx.objectStore('summary').put(summary),
    ...Array.from(takes,([id,audio])=>tx.objectStore('takes').add(audio,id)),tx.done])
}
export async function library(){
  return (await (await db).getAll('summary')).sort((a,b)=>b.modified-a.modified)
}
export async function load(id:string){
  const p=await (await db).get('projects',id)
  if(!p)throw new Error('此浏览器中找不到这份作品。')
  return p
}
export async function source(id:string){
  const take=await (await db).get('takes',id)
  if(!take)throw new Error('此浏览器中找不到这段原始录音。')
  return take
}
export function takeIds(p:Project){
  return new Set(p.tracks.flatMap(t=>[...(t.source?[t.source]:[]),...(t.extraTakes||[])]))
}
export async function remove(id:string){
  const tx=(await db).transaction(['projects','summary','takes'],'readwrite')
  const projects=tx.objectStore('projects'),takes=tx.objectStore('takes')
  const project=await projects.get(id)
  if(!project)throw new Error('此浏览器中找不到这份作品。')
  const ids=takeIds(project)
  await Promise.all([projects.delete(id),tx.objectStore('summary').delete(id)])
  for await(const row of projects){
    for(const source of takeIds(row.value))ids.delete(source)
  }
  await Promise.all([...Array.from(ids,key=>takes.delete(key)),tx.done])
}
