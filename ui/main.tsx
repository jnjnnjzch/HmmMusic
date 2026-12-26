import {useEffect, useMemo, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {QRCodeCanvas} from 'qrcode.react'
import {ArrowDown, ArrowUp, Check, CircleHelp, CirclePlus, Copy, Download, FileAudio2,
  FolderOpen, Headphones, LibraryBig, Link2, LoaderCircle, Mic, Minus, Music2, Pause, Pencil, Play, Plus,
  Repeat2, RotateCcw, SkipBack, SlidersHorizontal, Sparkles, Square, Trash2, Undo2, Redo2, Upload, X} from 'lucide-react'
import {autoOctave,blank,clamp,length,makeTrack,Note,noteStart,palette,Project,Result,styles,Summary,time,tone,Track,uid,Voice} from './model'
import {audio,beginRecording,decodeFile,hear,mix,play,quiet,Recording,voice,rawAudio} from './audio'
import {arrange as orchestrate} from '../src/score'
import {asset} from '../src/assets'
import {library as allWorks,save,load,remove,source as readSource} from '../src/library'
import {files,sound} from '../src/client'
import {Editor,Instrument,Timeline} from './Timeline'
import {Choice,formats,Gear,Help,Home,Library,Logo,Modal,Slider} from './Panels'
import './music.css'

type Panel='record'|'upload'|'arrange'|'library'|'help'|'export'|'completed'|'rename'|'delete'|'repair'|'track'|'punch'|'share'|'remove'
type Player={out:AudioBufferSourceNode,frame:number,original:boolean}
const site=new URL('./',document.baseURI).href
const sizeLabel=(n:number)=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB'
function download(result:Result){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(result.blob)
  link.download=result.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}

function Room(){
  const [p,show]=useState<Project>(blank)
  const [index,focus]=useState(0)
  const [selected,pick]=useState(-1)
  const [panel,setPanel]=useState<Panel|null>(null)
  const [library,setLibrary]=useState<Summary[]>([])
  const [status,setStatus]=useState('已自动保存')
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [history,setHistory]=useState<Project[]>([])
  const [future,setFuture]=useState<Project[]>([])
  const [pos,position]=useState(0)
  const [playing,setPlaying]=useState<'music'|'source'|null>(null)
  const [loop,setLoop]=useState(false)
  const [recording,setRecording]=useState(false)
  const [volume,setVolume]=useState(0)
  const [seconds,setSeconds]=useState(0)
  const [count,setCount]=useState(true)
  const [tick,setTick]=useState(false)
  const [backing,setBacking]=useState(true)
  const [insert,setInsert]=useState(0)
  const [trackProgram,setProgram]=useState(0)
  const [strength,setStrength]=useState(65)
  const [style,setStyle]=useState('folk')
  const [extend,setExtend]=useState(false)
  const [format,setFormat]=useState('wav')
  const [result,setResult]=useState<Result|null>(null)
  const [deleting,setDeleting]=useState<Summary|null>(null)
  const [copied,setCopied]=useState(false)
  const [tuning,setTuning]=useState(false)
  const [unread,setUnread]=useState<Result|null>(null)
  const [name,setName]=useState('')
  const [file,setFile]=useState<File|null>(null)
  const [skipSilence,setSkipSilence]=useState(true)
  const [dropping,setDropping]=useState(false)
  const [punchLength,punchSize]=useState(4)
  const [tap,setTap]=useState<number[]>([])
  const fileInput=useRef<HTMLInputElement>(null)
  const qr=useRef<HTMLCanvasElement>(null)
  const archiveInput=useRef<HTMLInputElement>(null)
  const player=useRef<Player|null>(null)
  const working=useRef(false)
  const record=useRef<Recording|null>(null)
  const recordFrame=useRef(0)
  const saveQueue=useRef(Promise.resolve())
  const revision=useRef(0)
  const t=p.tracks[index]
  const active=t?.notes[selected]
  const atFirst=!p.tracks.length
  const original=p.tracks.filter(x=>!x.generated)
  const duration=useMemo(()=>length(p),[p])
  const unit=60/p.bpm
  const punch=panel==='punch'
  const hasSolo=p.tracks.some(t=>t.solo)
  function report(e:unknown){
    if(e instanceof DOMException && ['NotAllowedError','NotFoundError','NotReadableError'].includes(e.name)){
      setError('麦克风无法使用，请检查输入设备和录音权限。也可以选择导入录音。')
    }else if(e instanceof DOMException&&e.name==='QuotaExceededError'){
      setError('浏览器可用空间不足，请导出工程备份，释放存储空间后再保存。')
    }else if(e instanceof DOMException&&e.name==='EncodingError'){
      setError('浏览器无法解码这段录音，请检查文件或使用 WAV 格式。')
    }else setError(e instanceof Error?e.message:String(e))
  }
  async function run(label:string,action:()=>Promise<void>){
    if(working.current)return
    working.current=true
    setBusy(label)
    setError('')
    try{await action()}catch(e){report(e)}
    finally{setBusy('');working.current=false}
  }
  function stop(){
    quiet()
    const active=player.current
    if(active){
      active.out.onended=null
      active.out.stop()
      cancelAnimationFrame(active.frame)
      player.current=null
    }
    setPlaying(null)
  }
  function choose(i:number){
    focus(i);pick(-1)
  }
  function activate(project:Project,preferred=index){
    stop()
    show(project)
    focus(clamp(preferred,0,Math.max(0,project.tracks.length-1)))
    const rev=++revision.current
    setStatus('保存中…')
    saveQueue.current=saveQueue.current.then(async()=>{
      await save(project)
      if(rev===revision.current)setStatus('已自动保存')
    }).catch(e=>{report(e);setStatus('保存失败')})
  }
  function change(next:Project, preferred=index){
    if(p.tracks.length)setHistory(h=>[...h.slice(-48),p])
    setFuture([])
    activate(next,preferred)
  }
  function update(i:number,delta:Partial<Track>){
    change({...p,tracks:p.tracks.map((x,j)=>i===j?{...x,...delta}:x)})
  }
  function undo(forward=false){
    const stack=forward?future:history
    if(!stack.length)return
    if(forward){setHistory([...history,p]);setFuture(stack.slice(0,-1))}
    else{setHistory(stack.slice(0,-1));setFuture([...future,p])}
    activate(stack.at(-1)!)
    pick(-1)
  }
  async function refresh(){
    await saveQueue.current
    setLibrary(await allWorks())
  }
  function newPage(project:Project){
    stop()
    show(project);choose(0);position(0);setHistory([]);setFuture([]);setPanel(null)
    setLoop(false)
    setExtend(false)
    setTap([])
    setResult(null);setUnread(null);setStatus('已自动保存')
    setStyle(project.style||'folk')
  }
  function newProject(){
    if(status==='保存失败')return setError('作品还未保存。请先导出工程备份。')
    newPage(blank())
    void refresh().catch(report)
  }
  function open(id:string){
    void run('正在打开作品',async()=>{await saveQueue.current;newPage(await load(id))})
  }
  function modal(which:Panel){
    stop()
    setError('')
    setCopied(false)
    setUnread(null)
    if(which==='library')void refresh().catch(report)
    if(which==='rename')setName(p.name)
    if(which==='track')setName(t.name)
    if(which==='repair')setStrength(t.strength??65)
    if(which==='upload')setSkipSilence(atFirst)
    if(which==='record'||which==='upload'||which==='punch'){
      if(which!=='punch' && p.tracks.length>=16)return setError('每首作品最多支持 16 条音轨。')
      setInsert(which==='punch'?pos:0)
      setProgram(which==='punch'?t.program:atFirst?0:48)
      setBacking(!atFirst)
      setFile(null)
      setCount(!atFirst)
      setTick(false)
    }
    setPanel(which)
  }
  function upload(){
    modal('upload')
    if(p.tracks.length<16)fileInput.current?.click()
  }
  function saveQR(){
    qr.current!.toBlob(blob=>{
      if(!blob)return setError('无法生成二维码图片，请复制网址。')
      download({name:'HmmMusic.png',kind:'png',blob})
    },'image/png')
  }
  function copyLink(){
    if(!navigator.clipboard)return setError('请选中网址并复制。')
    void navigator.clipboard.writeText(site).then(()=>setCopied(true)).catch(()=>setError('请选中网址并复制。'))
  }
  function useVoice(v:Voice,trim:boolean,program:number){
    if(punch){
      const end=insert+punchLength
      const keep=t.notes.flatMap(n=>{
        const start=noteStart(t,n), stop=start+n.length
        if(stop<=insert||start>=end)return [n]
        const fragments:Note[]=[]
        if(start<insert-.02)fragments.push({...n,length:insert-start})
        if(stop>end+.02)fragments.push({...n,beat:Math.max(0,end-t.offset),length:stop-end})
        return fragments
      })
      const added=v.notes.filter(n=>n.beat<=punchLength-.02).map(n=>({...n,
        beat:Math.max(0,n.beat+insert-t.offset), length:Math.min(n.length,punchLength-n.beat)}))
      if(!added.length)throw new Error('选定的范围内没有识别到音符，原来的音符已保留。')
      update(index,{generated:false,notes:[...keep,...added].sort((a,b)=>a.beat-b.beat),extraTakes:[...(t.extraTakes||[]),v.source]})
    }else{
      const track=makeTrack(v,atFirst?'主旋律':tone(program)+' '+(p.tracks.length+1),program,insert,trim)
      const title=file?.name.replace(/\.[^.]+$/,'').slice(0,56)||'旋律 '+new Date().toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
      const next={...p,name:atFirst&&p.name==='未命名作品'?title:p.name,bpm:v.bpm,
        tracks:[...p.tracks.map(x=>({...x,solo:false})),track]}
      change(next,p.tracks.length)
    }
    position(insert);pick(-1);setPanel(null)
  }
  function imported(){
    if(!file)return
    void run('正在识别旋律和节奏',async()=>{
      if(file.size>240*1024**2)throw new Error('请选择小于 240 MB 的录音。')
      const {body,rate}=await decodeFile(file)
      const v=await voice(body,atFirst?0:p.bpm,skipSilence,trackProgram===128,65,'',rate)
      useVoice(v,skipSilence,trackProgram)
    })
  }
  function demo(){
    void run('正在打开示例',async()=>{
      await audio()
      const {body,rate}=await decodeFile(await (await asset('example.wav')).blob())
      const melody=makeTrack(await voice(body,96,true,false,65,'',rate),'主旋律',0,0,true)
      const song=orchestrate({...blank(),name:'三个音的练习',tracks:[melody]},'folk',false)
      newPage(song)
      activate(song,0)
    })
  }
  function start(){
    void run('正在准备麦克风',async()=>{
      setUnread(null)
      const ctx=await audio()
      const accompaniment=punch?{...p,tracks:p.tracks.filter((_,i)=>i!==index)}:p
      const take=await beginRecording(accompaniment,insert,count,tick,backing,setVolume,()=>finish(false))
      record.current=take
      setRecording(true);setSeconds(ctx.currentTime-take.start)
      function monitor(){
        const elapsed=ctx.currentTime-take.start
        setSeconds(elapsed)
        if(elapsed>599||(punch&&elapsed>=punchLength*unit)){finish(false);return}
        recordFrame.current=requestAnimationFrame(monitor)
      }
      monitor()
    })
  }
  function finish(cancel:boolean){
    const take=record.current
    if(!take)return
    record.current=null
    cancelAnimationFrame(recordFrame.current)
    setRecording(false)
    setVolume(0)
    void run(cancel?'正在结束录音':'正在识别哼唱',async()=>{
      const body=await take.finish()
      if(cancel){setPanel(null);return}
      if(body.byteLength<take.rate*4*.18)throw new Error('录音时间太短，请在倒数结束后开始哼唱。')
      const trim=atFirst&&!tick
      const v=await voice(body,atFirst&&!tick?0:p.bpm,trim,trackProgram===128,65,'',take.rate).catch(async error=>{
        setUnread({name:'HmmMusic 录音.wav',kind:'wav',blob:await rawAudio(body,take.rate)})
        throw error
      })
      useVoice(v,trim,trackProgram)
    })
  }
  function listen(source=false,beat=pos,seeking=false){
    if(!seeking && playing && (source===(playing==='source'))){stop();return}
    stop()
    void run(source?'正在读取原始录音':'正在准备试听',async()=>{
      const ctx=await audio()
      const buffer=source?await ctx.decodeAudioData(await (await readSource(t.source!)).arrayBuffer()):await mix(p)
      if(seeking && beat*unit>=buffer.duration)return
      const from=source||beat*unit>=buffer.duration-.02?0:beat*unit
      const start=ctx.currentTime+.025
      const out=play(ctx,buffer,start,from)
      out.loop=loop&&!source
      if(out.loop)out.loopEnd=Math.min(buffer.duration,Math.max(1,Math.ceil((duration-.015)/4))*4*unit)
      const state={out,frame:0,original:source}
      player.current=state
      setPlaying(source?'source':'music')
      out.onended=()=>{if(player.current===state){stop();if(!source)position(0)}}
      function draw(){
        if(player.current!==state)return
        const elapsed=Math.max(0,ctx.currentTime-start)+from
        if(!source)position(Math.min(duration,(out.loop?elapsed%out.loopEnd:elapsed)/unit))
        state.frame=requestAnimationFrame(draw)
      }
      draw()
    })
  }
  function seek(beat:number){
    const live=playing==='music'
    stop();position(beat)
    if(live)listen(false,beat,true)
  }
  function rescan(){
    void run('正在重新分析录音',async()=>{
      const out=await voice(undefined,t.sourceBpm!,!!t.trim,t.program===128,strength,t.source)
      update(index,{notes:out.notes.map(n=>({...n,beat:n.beat+(t.insertAt||0)})),strength})
      pick(-1);setPanel(null)
    })
  }
  function arrange(){
    void run('正在编排各个声部',async()=>{
      const song=orchestrate(p,style,extend)
      if(extend){
        const next={...song,id:uid(),name:p.name.slice(0,62)+' · 完整版'}
        newPage(next)
        activate(next,0)
      }else change(song,0)
      pick(-1);setPanel(null);position(0)
    })
  }
  function saveAudio(){
    void run('正在生成音乐文件',async()=>{
      const output=format==='project'?await files(worker=>worker.backup(p)):await sound(worker=>worker.save(p,format))
      setResult(output)
      setPanel('completed')
      download(output)
    })
  }
  function restore(archive:File){
    stop()
    void run('正在打开工程备份',async()=>{
      await audio()
      const {project,takes}=await files(worker=>worker.restore(archive))
      for(const recording of takes.values())await decodeFile(recording)
      await save(project,takes)
      newPage(project)
    })
  }
  function discard(){
    if(!deleting)return
    void run('正在删除作品',async()=>{
      await saveQueue.current
      await remove(deleting.id)
      if(p.id===deleting.id)newPage(blank())
      await refresh()
      setDeleting(null)
      setPanel('library')
    })
  }
  function tempo(value:number){change({...p,bpm:clamp(Math.round(value),40,210)})}
  function beatTap(){
    const now=performance.now()
    const all=[...tap.filter(x=>now-x<5300),now].slice(-8)
    if(all.length>1&&now-all.at(-2)!>1600){setTap([now]);return}
    setTap(all)
    if(all.length>=3)tempo(60000*(all.length-1)/(now-all[0]))
  }
  function audition(key:number){void hear(t.program,key).catch(report)}
  function editNote(delta:Partial<Note>){
    const n={...active,...delta,uncertain:false}
    n.key=clamp(n.key,Math.max(0,-t.transpose),Math.min(127,127-t.transpose))
    update(index,{notes:t.notes.map((x,i)=>i===selected?n:x)})
    audition(n.key+t.transpose)
  }
  function dropNote(){
    if(!active)return
    update(index,{notes:t.notes.filter((_,j)=>j!==selected)})
    pick(-1)
  }
  useEffect(()=>{void refresh().catch(report)},[])
  useEffect(()=>{
    function beforeClose(e:BeforeUnloadEvent){
      if(record.current||working.current||status!=='已自动保存'){
        e.preventDefault()
        e.returnValue=true
      }
    }
    function key(e:KeyboardEvent){
      if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.repeat||working.current)return
      if(e.code==='Escape'&&!record.current){setPanel(null);setError('');stop();return}
      if(panel||atFirst)return
      if(e.code==='Space'){e.preventDefault();listen()}
      if(e.code==='KeyZ'&&e.ctrlKey){e.preventDefault();undo(e.shiftKey)}
      if(e.code==='KeyY'&&e.ctrlKey)undo(true)
      if(e.code==='Delete')dropNote()
      if(active && ['ArrowUp','ArrowDown'].includes(e.code)){
        e.preventDefault()
        editNote({key:clamp(active.key+(e.code==='ArrowUp'?1:-1),0,127)})
      }
    }
    window.addEventListener('keydown',key)
    window.addEventListener('beforeunload',beforeClose)
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('beforeunload',beforeClose)}
  })
  return <div className="app"
    onDragOver={e=>{e.preventDefault();if(!recording&&!busy&&!panel)setDropping(true)}}
    onDragLeave={e=>{if(!e.relatedTarget)setDropping(false)}}
    onDrop={e=>{
      e.preventDefault();setDropping(false)
      if(panel||busy||recording||!e.dataTransfer.files.length)return
      const item=e.dataTransfer.files[0]
      if(/\.hmm$/i.test(item.name))return restore(item)
      modal('upload');setFile(item)
    }}>
    <input ref={fileInput} type="file" accept=".wav,.flac,.mp3,.ogg,.m4a,.aac,.mp4" hidden onChange={e=>{
      const f=e.target.files?.[0]
      if(f)setFile(f)
      e.currentTarget.value=''
    }}/>
    <input ref={archiveInput} type="file" hidden accept=".hmm" onChange={e=>{
      const f=e.target.files?.[0]
      if(f)restore(f)
      e.currentTarget.value=''
    }}/>
    <header className={atFirst?'startHeader':'workHeader'}>
      <button className="homeLink" aria-label="返回首页" onClick={newProject}><Logo/></button>
      <div className="nav">
        <button onClick={()=>modal('library')}><LibraryBig/> 作品库</button>
        {!atFirst&&<button onClick={newProject}><CirclePlus/> 新建</button>}
      </div>
      {!atFirst&&<div className="projectName">
        <button title="修改作品名称" onClick={()=>modal('rename')}><strong>{p.name}</strong><Pencil/></button>
        <small className={status==='保存失败'?'failed':''}>{status==='已自动保存'&&<Check/>}{status}</small>
      </div>}
      <span className="grow"/>
      <button className="helpBtn" aria-label="使用说明" onClick={()=>modal('help')}><CircleHelp/>{atFirst&&<span>使用说明</span>}</button>
      <button className="shareBtn" aria-label="分享网页" onClick={()=>modal('share')}><Link2/><span>分享网页</span></button>
      {!atFirst&&<button className="primary" onClick={()=>modal('export')}><Download/> 导出音乐</button>}
    </header>
    {atFirst?<Home record={()=>modal('record')} upload={upload} example={demo} items={library} open={open} library={()=>modal('library')}/>:
    <main className="studio">
      <div className="transport">
        <div className="group">
          <button className="recButton" onClick={()=>modal('record')}><Mic/> 录制哼唱</button>
          <button className="plain" onClick={upload}><Upload/> 导入</button>
        </div>
        <div className="transportCenter">
          <button className="icon" title="返回开头" onClick={()=>{stop();position(0)}}><SkipBack fill="currentColor"/></button>
          <button className="play" title="播放或暂停（空格键）" onClick={()=>listen()}>
            {playing==='music'?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button>
          <button className={'icon '+(loop?'loopOn':'')} title="循环播放" onClick={()=>{stop();setLoop(!loop)}}><Repeat2/></button>
          <span className="timer">{time(pos*unit)}<small> / {time(duration*unit)}</small></span>
        </div>
        <div className="group end">
          <div className="tempo">
            <button aria-label="降低速度" onClick={()=>tempo(p.bpm-1)}><Minus/></button>
            <button title="按节奏连续点击三次设置速度" onClick={beatTap}>{p.bpm} <small>BPM</small></button>
            <button aria-label="提高速度" onClick={()=>tempo(p.bpm+1)}><Plus/></button>
          </div>
          <button className="dark" onClick={()=>modal('arrange')}><Sparkles/> 自动编曲</button>
        </div>
      </div>
      <Timeline project={p} selected={index} cursor={pos} playing={!!playing} select={choose} update={update} seek={seek} add={()=>modal('record')}/>
      <section className="inspector">
        <div className={'settings'+(tuning?' expanded':'')}>
          <div className="row"><button title="音轨名称和顺序" className="trackName" onClick={()=>modal('track')}><b>{t.name}</b> <Pencil/></button>
            <span className="grow"/><button className="icon" title={p.tracks.length===1?'保留最后一条音轨，可以新建作品':'移除音轨'} disabled={p.tracks.length===1} onClick={()=>modal('delete')}><Trash2/></button>
          </div>
          <Gear program={t.program} changing change={value=>{
            update(index,{program:value,transpose:autoOctave(t.notes,value)})
          }}/>
          <button className="toggleSettings" aria-label="音轨调节" aria-expanded={tuning} onClick={()=>setTuning(!tuning)}><SlidersHorizontal/></button>
          <Slider name="音量" value={t.volume} set={volume=>update(index,{volume})} max={120}/>
          <Slider name="左右位置" value={t.pan} set={pan=>update(index,{pan})} min={-100} suffix=""/>
          <Slider name="节奏修正" value={t.snap} set={snap=>update(index,{snap})}/>
          <div className="row smallControls">
            <label>音高 <select aria-label="音高" disabled={t.program===128} value={t.transpose} onChange={e=>update(index,{transpose:+e.target.value})}>
              {[-36,-24,-12,0,12,24,36].map(v=><option key={v} value={v} disabled={t.notes.some(n=>n.key+v<0||n.key+v>127)}>{v===0?'原调':(v>0?'+':'')+v/12+' 八度'}</option>)}
            </select></label>
            <label>时间 <input aria-label="时间偏移毫秒" type="number" min={-2000} max={2000} step={10}
              value={Math.round(t.offset*unit*1000)} onChange={e=>update(index,{offset:clamp(+e.target.value,-2000,2000)/1000/unit})}/> ms</label>
          </div>
        </div>
        <div className="editor">
          <div className="row editorTitle">
            <b>音符编辑</b>
            <small>{t.notes.length} 个音符</small>
            <span className="grow"/>
            {t.source&&<button onClick={()=>listen(true)}>{playing==='source'?<Pause/>:<Headphones/>} 原始录音</button>}
            {t.source&&!p.sections.length&&!t.extraTakes?.length&&<button onClick={()=>modal('repair')}><SlidersHorizontal/> 音准修正</button>}
            <button onClick={()=>modal('punch')}><Mic/> 局部补录</button>
            <span className="divider"/>
            <button className="icon" title="撤销" disabled={!history.length} onClick={()=>undo()}><Undo2/></button>
            <button className="icon" title="重做" disabled={!future.length} onClick={()=>undo(true)}><Redo2/></button>
          </div>
          <Editor track={t} colour={palette[index%6]} selected={selected} cursor={pos} pick={pick}
            edit={notes=>update(index,{notes})} seek={seek} hear={audition}/>
          <div className="editFoot row">
            {active?<><small>音符 {selected+1}</small>
              <button title="降低半音" onClick={()=>editNote({key:Math.max(0,active.key-1)})}><ArrowDown/> 降低</button>
              <button title="提高半音" onClick={()=>editNote({key:Math.min(127,active.key+1)})}><ArrowUp/> 提高</button>
              <button onClick={()=>editNote({length:Math.max(.0625,active.length-.125)})}><Minus/> 缩短</button>
              <button onClick={()=>editNote({length:active.length+.125})}><Plus/> 延长</button>
              <button onClick={dropNote}><Trash2/> 删除</button>
              <span className="grow"/><button className="icon" title="取消选择" onClick={()=>pick(-1)}><X/></button></>:
              <><small>点击试听 · 上下拖动改变音高<span> · 双击空白处添加音符</span></small>
                <span className="grow"/>{t.notes.some(n=>n.uncertain)&&<button className="uncertain" onClick={()=>{
                  const j=t.notes.findIndex(n=>n.uncertain);pick(j);seek(noteStart(t,t.notes[j]));audition(t.notes[j].key+t.transpose)
                }}>虚线音符待确认</button>}</>}
          </div>
        </div>
      </section>
    </main>}
    {panel==='help'&&<Modal title="HmmMusic 使用说明" close={()=>setPanel(null)} large><Help/></Modal>}
    {panel==='share'&&<Modal title="分享 HmmMusic" close={()=>setPanel(null)}>
      <div className="scan">
        <QRCodeCanvas ref={qr} size={740} marginSize={4} level="M" fgColor="#242621" value={site} title="HmmMusic 网页二维码"/>
        <b>用手机扫码，打开 HmmMusic</b>
        <small>链接只打开音乐工具，不包含你的录音和作品。</small>
      </div>
      <input className="nameField" readOnly aria-label="网页链接" value={site} onFocus={e=>e.target.select()}/>
      <div className="dialogFoot shareFoot">
        <button className="secondary" onClick={saveQR}><Download/> 保存二维码</button>
        <button className="primary" onClick={copyLink}>{copied?<Check/>:<Copy/>}{copied?'已复制链接':'复制链接'}</button>
      </div>
    </Modal>}
    {panel==='library'&&<Modal title="我的作品" close={()=>setPanel(null)} large>
      <p>作品保存在当前浏览器中。清理网站数据或更换设备前，请在「导出音乐」中下载工程备份。</p>
      <Library items={library} open={open} remove={item=>{setDeleting(item);setPanel('remove')}}/>
      <div className="dialogFoot">
        <button className="plain" onClick={()=>archiveInput.current?.click()}><FolderOpen/> 导入工程</button>
        <span className="grow"/><button className="primary" onClick={newProject}><Plus/> 新建作品</button>
      </div>
    </Modal>}
    {panel==='remove'&&deleting&&<Modal title="删除作品" close={()=>setPanel('library')}>
      <p>确定删除「{deleting.name}」及其独有的原始录音吗？删除后无法撤销。其他作品使用的录音会保留。</p>
      <div className="dialogFoot"><button className="plain" onClick={()=>setPanel('library')}>取消</button>
        <button className="primary" onClick={discard}><Trash2/> 确定删除</button></div>
    </Modal>}
    {(panel==='rename'||panel==='track')&&<Modal title={panel==='rename'?'作品名称':'音轨设置'} close={()=>setPanel(null)}>
      <form onSubmit={e=>{e.preventDefault()
        if(!name.trim())return
        if(panel==='rename')change({...p,name:name.trim()})
        else update(index,{name:name.trim()})
        setPanel(null)}}>
        <input autoFocus className="nameField" value={name} maxLength={48} onChange={e=>setName(e.target.value)}/>
        {panel==='track'&&<div className="dialogFoot">
          <button type="button" className="secondary" disabled={index===0} onClick={()=>{
            const tracks=p.tracks.slice();tracks.splice(index,1);tracks.splice(index-1,0,t);change({...p,tracks},index-1);setPanel(null)
          }}><ArrowUp/> 向上移动</button>
          <button type="button" className="secondary" disabled={index===p.tracks.length-1} onClick={()=>{
            const tracks=p.tracks.slice();tracks.splice(index,1);tracks.splice(index+1,0,t);change({...p,tracks},index+1);setPanel(null)
          }}><ArrowDown/> 向下移动</button></div>}
        <div className="dialogFoot"><span className="grow"/><button className="primary" disabled={!name.trim()}>保存名称</button></div>
      </form>
    </Modal>}
    {panel==='delete'&&<Modal title="移除音轨" close={()=>setPanel(null)}>
      <p>将「{t.name}」从作品中移除，原始录音仍会保留在本地。</p>
      <div className="dialogFoot"><button className="plain" onClick={()=>setPanel(null)}>取消</button>
        <button className="primary" onClick={()=>{
          change({...p,tracks:p.tracks.filter((_,i)=>i!==index)},Math.max(0,index-1))
          pick(-1);setPanel(null)
        }}>移除音轨</button></div>
    </Modal>}
    {panel==='repair'&&<Modal title="重新识别音准" close={()=>setPanel(null)}>
      <p>加强修正会平滑音高波动，连接短暂断音。旋律中有快速转音时，可以降低修正强度。</p>
      <Slider name="修正强度" value={strength} set={setStrength}/>
      <p className="muted">这会用重新识别的音符替换这条音轨的手动编辑。可以撤销。</p>
      <div className="dialogFoot"><button className="primary" onClick={rescan}><RotateCcw/> 重新识别</button></div>
    </Modal>}
    {(panel==='record'||panel==='upload'||punch)&&<Modal
      title={punch?'局部补录':panel==='record'?'录制哼唱':'导入录音'}
      close={recording?undefined:()=>setPanel(null)}>
      {recording?<div className="recording">
        <div className="live"><i/>{seconds<0?'准备开始':'正在录音'}</div>
        <strong>{seconds<0?Math.min(4,Math.ceil(-seconds/unit)):time(seconds)}</strong>
        <div className="level">{Array.from({length:34},(_,i)=><i key={i} style={{background:i/33<Math.sqrt(volume)?(i<30?'#418567':'#ef5e34'):undefined}}/>)}</div>
        <p>{seconds<0?'听完四拍后开始哼唱':volume>.95?'声音有些响，请远离麦克风一点':'请保持自然音量，哼唱一条旋律'}</p>
        <div className="row"><button className="secondary" onClick={()=>finish(true)}>取消录音</button>
        <button className="primary" onClick={()=>finish(false)}><Square fill="currentColor"/> 完成录音</button></div>
      </div>:<>
        {panel==='upload'&&<button className="filePick" onClick={()=>fileInput.current?.click()}>
          <FileAudio2/><span>{file?file.name:'选择录音文件'}</span><small>WAV、MP3、FLAC、M4A · 最长 10 分钟</small>
        </button>}
        {!punch&&<label className="field">用什么乐器演奏 <Gear program={trackProgram} change={setProgram}/></label>}
        {punch&&<><p>从播放指针 {time(insert*unit)} 开始，听完倒数后，重新哼唱「{t.name}」的一部分。</p>
          <label className="field">补录长度<select value={punchLength} onChange={e=>punchSize(+e.target.value)}>
            {[1,2,4,8,16,32].map(n=><option key={n} value={n}>{n} 拍 · {(unit*n).toFixed(1)} 秒</option>)}</select></label></>}
        {!atFirst&&!punch&&<label className="field">添加位置
          <select aria-label="添加位置" value={insert} onChange={e=>setInsert(+e.target.value)}>
            <option value={0}>作品开头</option>
            {pos>0&&<option value={pos}>播放指针 · {time(pos*unit)}</option>}
            <option value={Math.ceil(duration/4)*4}>接在作品结尾</option>
          </select>
        </label>}
        {panel==='upload'&&<label className="field">跳过开头的空白 <input type="checkbox" checked={skipSilence} onChange={e=>setSkipSilence(e.target.checked)}/></label>}
        {panel!=='upload'&&<>
          <label className="field">开始前倒数四拍 <input type="checkbox" checked={count} onChange={e=>setCount(e.target.checked)}/></label>
          <label className="field">录音时播放节拍器 · {p.bpm} BPM <input type="checkbox" checked={tick} onChange={e=>setTick(e.target.checked)}/></label>
          {!atFirst&&<label className="field">跟随已有声部录音 <input type="checkbox" checked={backing} onChange={e=>setBacking(e.target.checked)}/></label>}
        </>}
        <p className="muted">{trackProgram===128?'分开模仿“咚、啪、呲”，识别低鼓、军鼓和踩镲。':
          panel==='upload'?'建议使用清晰的单人哼唱录音，每次只导入一个声部。':
          atFirst?'使用当前设备的麦克风，每次哼唱一个声部。录音留在此浏览器。':'建议佩戴耳机，避免已有的伴奏被麦克风录进去。'}</p>
        {unread&&<button className="secondary wide" onClick={()=>download(unread)}><Download/> 保存刚才的录音</button>}
        <div className="dialogFoot">
          {panel==='upload'?<button className="primary wide" disabled={!file} onClick={imported}><Music2/> 识别旋律</button>:
          <button className="primary wide" onClick={start}><Mic/> 开始录音</button>}
        </div>
      </>}
    </Modal>}
    {panel==='arrange'&&<Modal title="自动编曲" close={()=>setPanel(null)} large>
      <p>以「{original.find(x=>x.program!==128&&!x.mute&&x.volume&&x.notes.length)?.name||'主旋律'}」为主旋律，参考你哼唱的其他声部选择和弦。重新编曲会替换自动生成的伴奏。</p>
      <div className="choices">
        {styles.map(([id,title,desc])=><Choice key={id} choose={()=>setStyle(id)} chosen={style===id}>
          <Instrument program={({piano:0,folk:24,lofi:89,pop:128} as Record<string,number>)[id]}/>
          <span><b>{title}</b><small>{desc}</small></span>
        </Choice>)}
      </div>
      <label className="field">扩展成曲，另存为新作品 <input type="checkbox" checked={extend} onChange={e=>setExtend(e.target.checked)}/></label>
      {extend&&<small>前奏 · 主题 · 间奏 · 主题再现 · 尾奏</small>}
      <div className="dialogFoot"><button className="primary wide" disabled={!original.length} onClick={arrange}><Sparkles/> {extend?'扩展成曲':'生成伴奏'}</button></div>
    </Modal>}
    {panel==='export'&&<Modal title="导出音乐" close={()=>setPanel(null)} large>
      <p>{format==='project'?'包含全部音轨和原始录音。可以通过「作品库」在其他设备继续编辑。':hasSolo?'当前只导出正在独奏的声部。':'导出当前可以听到的声部，静音音轨将被跳过。'}</p>
      <div className="choices">
        {formats.map(({id,label,description,Icon})=><Choice key={id} choose={()=>setFormat(id)} chosen={format===id}>
          <Icon/><span><b>{label}</b><small>{description}</small></span>
        </Choice>)}
      </div>
      {!['midi','project'].includes(format)&&<div className="space"><Slider name="混响" value={p.room} set={room=>change({...p,room})} /></div>}
      <div className="dialogFoot"><button className="secondary" onClick={()=>listen()}>{playing?<Pause/>:<Play/>} 试听</button>
        <button className="primary" onClick={()=>{stop();saveAudio()}}><Download/> 开始导出</button></div>
    </Modal>}
    {panel==='completed'&&result&&<Modal title="文件已生成" close={()=>{setPanel(null);setResult(null)}}>
      <p className="path">{result.name} · {sizeLabel(result.blob.size)}</p>
      <p>{result.kind==='reaper'?'解压下载的 ZIP 后，使用 REAPER 打开 HmmMusic.rpp。请保留同目录中的分轨文件。':
        result.kind==='project'?'这份工程包含原始录音。点击「作品库」中的「导入工程」可以重新打开。':'请在浏览器下载记录中查看文件。'}</p>
      <div className="dialogFoot">
        <button className="secondary" onClick={()=>download(result)}><Download/> 重新下载</button>
        <button className="primary" onClick={()=>{setPanel(null);setResult(null)}}>完成</button>
      </div>
    </Modal>}
    {busy&&<div className="busy" role="status"><div><LoaderCircle/><span>{busy}…
      {['正在打开示例','正在识别哼唱','正在识别旋律和节奏','正在准备试听','正在生成音乐文件'].includes(busy)&&<small>首次使用会下载音乐组件</small>}</span></div></div>}
    {dropping&&<div className="drop"><div><Upload/> 松开鼠标，导入一段录音</div></div>}
    {error&&<div className="toast" role="alert">{error}<button onClick={()=>setError('')}><X/></button></div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<Room/>)
