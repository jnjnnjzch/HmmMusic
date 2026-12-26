import {CSSProperties, PointerEvent, memo, useEffect, useMemo, useRef, useState} from 'react'
import {AudioLines, Drum, Guitar, Headphones, Mic, Minus, Music2, Piano, Plus, Volume2, VolumeX} from 'lucide-react'
import {Project, Track, Note, clamp, length, noteStart, palette, tone} from './model'

export function Instrument({program,size=19}:{program:number,size?:number}){
  const Icon=program===128?Drum:program>=24&&program<40?Guitar:program<16?Piano:program>=80?AudioLines:Music2
  return <Icon size={size} strokeWidth={1.85}/>
}
type Props={
  project:Project,selected:number, cursor:number, playing:boolean, select:(index:number)=>void,
  update:(i:number,update:Partial<Track>)=>void, seek:(b:number)=>void, add:()=>void
}

const Clip=memo(function Clip({t,colour,unit,quiet}:{t:Track,colour:string,unit:number,quiet:boolean}){
  const pitches=t.notes.map(n=>n.key)
  const top=Math.max(...pitches,0), bottom=Math.min(...pitches,127)
  const scale=Math.min(5,37/Math.max(1,top-bottom))
  return <div style={{'--track':colour,opacity:quiet?.32:1} as CSSProperties} className="clip">
    {t.notes.map((n,j)=><i key={j} style={{left:noteStart(t,n)*unit,width:Math.max(2,n.length*unit-1),top:27+((top+bottom)/2-n.key)*scale}}/>)}
  </div>
})
export function Timeline({project:p,selected,cursor,playing,select,update,seek,add}:Props){
  const [zoom,setZoom]=useState(1)
  const [width,setWidth]=useState(650)
  const canvas=useRef<HTMLDivElement>(null)
  const names=useRef<HTMLDivElement>(null)
  const bars=useMemo(()=>Math.max(4,Math.ceil((length(p)+0.05)/4)),[p])
  const unit=Math.max(6,width/Math.min(48,bars*4))*zoom
  const full=Math.ceil(Math.max(width,bars*unit*4))
  const gap=unit<10?4:unit<20?2:1
  useEffect(()=>{
    const box=canvas.current!
    const ro=new ResizeObserver(()=>setWidth(box.clientWidth))
    ro.observe(box)
    return ()=>ro.disconnect()
  },[])
  useEffect(()=>{
    const box=canvas.current!
    const x=cursor*unit
    if(playing && (x<box.scrollLeft || x>box.scrollLeft+width-10))box.scrollLeft=Math.max(0,x-width*.12)
  },[cursor,playing,unit,width])
  useEffect(()=>{
    const list=names.current!
    const bottom=34+(selected+1)*74
    if(bottom-list.scrollTop>list.clientHeight)canvas.current!.scrollTop=bottom-list.clientHeight
    if(bottom-74<list.scrollTop+34)canvas.current!.scrollTop=bottom-108
  },[selected])
  return <div className="timeline">
    <div className="names" ref={names} onWheel={e=>{canvas.current!.scrollTop+=e.deltaY}}>
      <div className="scale"><b>音轨 · {p.tracks.length}</b>
        <span className="grow"/><button title="缩小时间轴" disabled={zoom<=0.5} onClick={()=>setZoom(zoom/2)}><Minus/></button>
        <button title="放大时间轴" disabled={zoom>=4} onClick={()=>setZoom(zoom*2)}><Plus/></button></div>
      {p.tracks.map((t,i)=><div key={t.id} className={'laneTitle '+(i===selected?'selected':'')} style={{'--track':palette[i%6]} as CSSProperties} onClick={()=>select(i)}>
        <span className="instrument"><Instrument program={t.program}/></span>
        <div className="trackTitle"><b>{t.name}</b><small>{tone(t.program)}</small></div>
        <button title={t.mute?'取消静音':'静音'} className={t.mute?'active':''} onClick={()=>update(i,{mute:!t.mute})}>{t.mute?<VolumeX/>:<Volume2/>}</button>
        <button title={t.solo?'取消独奏':'独奏'} className={t.solo?'active':''} onClick={()=>update(i,{solo:!t.solo})}><Headphones/></button>
      </div>)}
      <button className="addLane" onClick={add}><Mic/> 哼唱新声部</button>
    </div>
    <div className="timelineScroll" ref={canvas} onScroll={e=>{names.current!.scrollTop=e.currentTarget.scrollTop}}>
      <div style={{width:full,'--step':unit+'px'} as CSSProperties} className="lanes"
        onClick={e=>seek(clamp((e.clientX-e.currentTarget.getBoundingClientRect().left)/unit,0,full/unit))}>
        <div className="scale barline">
          {Array.from({length:Math.ceil(full/4/unit/gap)},(_,i)=><span key={i} style={{left:i*gap*unit*4}}>{i*gap+1}</span>)}
          {p.sections.map(m=><b key={m.beat} style={{left:m.beat*unit+14}}>{m.name}</b>)}
        </div>
        {p.tracks.map((t,i)=><div key={t.id} className={'lane '+(selected===i?'selected':'')} onClick={()=>select(i)}>
          <Clip t={t} unit={unit} colour={palette[i%6]} quiet={t.mute||(!t.solo && p.tracks.some(x=>x.solo))}/>
        </div>)}
        <div className="laneSpacer"/><div className="needle" style={{left:cursor*unit}}/>
      </div>
    </div>
  </div>
}

type EditorProps={
  track:Track, colour:string, selected:number, cursor:number,
  pick:(i:number)=>void, edit:(notes:Note[])=>void, seek:(b:number)=>void,
  hear:(key:number)=>void
}
export function Editor({track:t,colour,selected,cursor,pick,edit,seek,hear}:EditorProps){
  const view=useRef<HTMLDivElement>(null)
  const [width,setWidth]=useState(480)
  const [drag,setDrag]=useState<{x:number,y:number,index:number,resize:boolean,copy:Note}|null>(null)
  const [preview,setPreview]=useState<Note|null>(null)
  const [low,high,extent]=useMemo(()=>[
    Math.min(...t.notes.map(n=>n.key),127),Math.max(...t.notes.map(n=>n.key),0),
    Math.max(7,...t.notes.map(n=>noteStart(t,n)+n.length))
  ],[t])
  const middle=t.notes.length ? Math.floor((high+low)/2):60
  const range=Math.max(14,high-low+4)
  const step=clamp(158/range,5,14)
  const top=middle+Math.ceil(range/2)
  const unit=Math.max(22,Math.min(70,width/(extent+2)))
  const full=Math.max(width,Math.ceil(unit*(extent+2)))
  const height=Math.max(156,Math.ceil(range*step))
  useEffect(()=>{
    const el=view.current!
    const observer=new ResizeObserver(()=>setWidth(el.clientWidth))
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    const el=view.current!
    const x=cursor*unit
    if(x<el.scrollLeft || x>el.scrollLeft+width-5) el.scrollLeft=Math.max(0,x-width*.15)
  },[cursor,t.id,unit,width])
  useEffect(()=>{
    view.current!.scrollTop=(height-view.current!.clientHeight)/2
  },[t.id,height])
  function begin(e:PointerEvent<HTMLButtonElement>,n:Note,i:number){
    e.stopPropagation()
    pick(i)
    const rect=e.currentTarget.getBoundingClientRect()
    const resize=rect.width>=18 && rect.right-e.clientX<8
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({index:i,x:e.clientX,y:e.clientY,resize,copy:n})
    setPreview(n)
  }
  function move(e:PointerEvent<HTMLButtonElement>){
    if(!drag)return
    const dx=Math.round((e.clientX-drag.x)/unit*16)/16
    const dy=Math.round((drag.y-e.clientY)/step)
    const n=drag.copy
    if(dx===0 && dy===0) return setPreview(n)
    setPreview(drag.resize ? {...n,length:Math.max(.0625,n.length+dx)} :
      {...n,beat:Math.max(0,n.beat+dx),key:clamp(n.key+dy,Math.max(0,-t.transpose),Math.min(127,127-t.transpose)),uncertain:false})
  }
  function end(){
    if(!drag||!preview)return
    if(preview!==drag.copy)edit(t.notes.map((n,i)=>i===drag.index?preview:n))
    hear(preview.key+t.transpose)
    setPreview(null)
    setDrag(null)
  }
  const controls=useRef({begin,move,end})
  controls.current={begin,move,end}
  const keys=useMemo(()=>t.notes.map((original,i)=>{
    const n=drag?.index===i&&preview?preview:original
    return <button key={i} aria-label={'音符 '+(i+1)} title={n.uncertain?'音高待确认，点击试听':'上下拖动改变音高，左右拖动改变位置'}
      className={'note'+(selected===i?' chosen':'')+(n.uncertain?' unsure':'')}
      style={{left:noteStart(t,n)*unit,top:(top-n.key)*step,width:Math.max(6,n.length*unit-1),height:Math.max(step-1,5)}}
      onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onPointerDown={e=>controls.current.begin(e,n,i)}
      onPointerMove={e=>controls.current.move(e)} onPointerUp={()=>controls.current.end()} onPointerCancel={()=>{setDrag(null);setPreview(null)}}/>
  }),[t,drag,preview,selected,unit,step,top])
  return <div ref={view} className="rollScroll">
    <div className="roll" style={{width:full,height,'--track':colour,'--step':unit+'px','--row':step+'px'} as CSSProperties}
      onClick={e=>seek(Math.max(0,(e.clientX-e.currentTarget.getBoundingClientRect().left)/unit))}
      onDoubleClick={e=>{
        const r=e.currentTarget.getBoundingClientRect()
        const beat=Math.max(0,Math.round(((e.clientX-r.left)/unit-t.offset)*4)/4)
        const key=clamp(top-Math.floor((e.clientY-r.top)/step),Math.max(0,-t.transpose),Math.min(127,127-t.transpose))
        edit([...t.notes,{beat,key,velocity:88,length:.5}])
        pick(t.notes.length)
        hear(key+t.transpose)
      }}>
      {keys}
      <div className="needle" style={{left:cursor*unit}}/>
    </div>
  </div>
}
