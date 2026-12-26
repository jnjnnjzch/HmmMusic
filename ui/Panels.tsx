import {ReactNode} from 'react'
import {Archive, ArrowRight, AudioLines, Check, ChevronRight, CirclePlay, Disc3, FileAudio2, FolderOpen,
  Headphones, Layers3, LockKeyhole, Mic, Music2, Piano, Sparkles, Trash2, Upload, X} from 'lucide-react'
import {instruments, palette, Summary} from './model'
import {Artwork} from './Artwork'

export function Logo(){
  return <span className="logo"><img src="./icon.svg" width="35" height="35" alt=""/><strong>HmmMusic</strong></span>
}
export function Modal({title,children,close,large=false}:{title:string,children:ReactNode,close?:()=>void,large?:boolean}){
  return <div className="veil" onMouseDown={e=>{if(e.target===e.currentTarget)close?.()}}>
    <section role="dialog" aria-label={title} className={'dialog'+(large?' large':'')}>
      <div className="dialogHead"><h2>{title}</h2>{close&&<button aria-label="关闭" className="icon" onClick={close}><X/></button>}</div>
      {children}
    </section>
  </div>
}
export function Gear({program,change,changing=false}:{program:number,change:(program:number)=>void,changing?:boolean}){
  return <select value={program} onChange={e=>change(+e.target.value)} aria-label="乐器音色" disabled={changing&&program===128}>
    {instruments.filter(([code])=>!changing||code!==128||program===128).map(([code,name])=><option key={code} value={code}>{name}</option>)}
  </select>
}
export function Slider({name,value,set,min=0,max=100,suffix='%'}:{name:string,value:number,set:(v:number)=>void,min?:number,max?:number,suffix?:string}){
  return <label className="slider"><span>{name}</span>
    <input type="range" aria-label={name} min={min} max={max} value={value} onChange={e=>set(+e.target.value)}
      style={{background:'linear-gradient(to right, var(--control) '+100*(value-min)/(max-min)+'%, #e3e2dd 0)'}}/>
    <output>{value}{suffix}</output></label>
}
export function Library({items,open,remove}:{items:Summary[],open:(id:string)=>void,remove?:(item:Summary)=>void}){
  return <div className="library">{items.length===0&&<p>录制或导入第一段旋律后，作品会自动保存在这里。</p>}
    {items.map((item,i)=><div key={item.id} className="saved"><button className="recent" onClick={()=>open(item.id)}>
      <span className="recordIcon" style={{color:palette[i%6]}}><Disc3/></span>
      <span className="recentInfo"><strong>{item.name||'未命名作品'}</strong><small>{item.count} 条音轨 · {item.bpm} BPM</small></span>
      <small>{new Date(item.modified).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</small><ChevronRight/>
    </button>{remove&&<button className="icon" title={'删除作品 '+item.name} onClick={()=>remove(item)}><Trash2/></button>}</div>)}
  </div>
}
type HomeProps={
  record:()=>void,upload:()=>void,example:()=>void,items:Summary[],open:(id:string)=>void,library:()=>void
}
export function Home({record,upload,example,items,open,library}:HomeProps){
  return <main className="home">
    <section className="hero">
      <div className="intro">
        <div className="eyebrow"><span/> HUM TO MUSIC</div>
        <h1>从一段哼唱开始</h1>
        <p>哼出脑海里的旋律，选一件喜欢的乐器。<br/>自己哼唱伴奏，也可以交给 HmmMusic 编曲。</p>
        <div className="actions">
          <button className="primary big" onClick={record}><Mic/> 录制哼唱</button>
          <button className="secondary big" onClick={upload}><Upload/> 导入录音</button>
        </div>
        <small>支持 WAV、MP3、FLAC 和 M4A 录音</small>
      </div>
      <Artwork/>
    </section>
    <section className="start">
      <div className="subhead"><h2>{items.length?'最近作品':'体验自动编曲'}</h2>
        {items.length>0&&<button className="link" onClick={library}>全部作品 <ArrowRight/></button>}</div>
      {items.length>0&&<Library items={items.slice(0,4)} open={open}/>}
      <button className="example" aria-label="打开示例" onClick={example}>
        <span className="cover"><span/><span/><span/><span/><span/><span/><span/></span>
        <span className="exampleWords"><strong>三个音的练习</strong><small>打开示例，听听哼唱变成钢琴和木吉他的效果</small></span>
        <span className="openSample"><CirclePlay/> 打开示例</span>
      </button>
    </section>
    <div className="homeFoot"><LockKeyhole/> 录音和作品保存在此浏览器，处理过程无需上传。</div>
  </main>
}
export function Help(){
  return <div className="help">
    <section><Mic/><div><h3>每次只哼一个声部</h3><p>录一段主旋律或导入录音。音符越高，听起来越尖。虚线音符的音高有些不确定，可以点击试听。</p></div></section>
    <section><Piano/><div><h3>用耳朵修改旋律</h3><p>在下面的音符区上下拖动改变音高，左右拖动改变时间，拖动右侧改变长短。双击空白处添加音符。用“原始录音”比较效果。</p></div></section>
    <section><Layers3/><div><h3>戴上耳机，再哼一条伴奏</h3><p>选择“哼唱新声部”，选择贝斯或弦乐。倒数四拍后，跟随已有音乐哼唱。选择架子鼓时，试着用“咚、啪、呲”分别模仿低鼓、军鼓和踩镲。</p></div></section>
    <section><Sparkles/><div><h3>给整首作品编曲</h3><p>选择“自动编曲”可以加入伴奏。“扩展成曲”会另存一份有前奏、间奏、主题再现和尾奏的作品。原来的工程可以从作品库重新打开。</p></div></section>
    <section><FileAudio2/><div><h3>导出可以播放的音乐</h3><p>WAV 适合保留成品，MP3 方便分享。MIDI 记录乐器和音符。选择 REAPER 工程可以在专业软件里调整每个声部。</p></div></section>
    <section><Archive/><div><h3>保存工程备份</h3><p>作品仅在当前浏览器保存。清理网站数据前，请导出 .hmm 工程。需要换设备时，在作品库中选择「导入工程」。原始哼唱保留在备份里。</p></div></section>
  </div>
}
export const formats = [
  {id:'wav',label:'WAV 无损音频',description:'24 位 · 44.1 kHz · 双声道，适合保留成品',Icon:AudioLines},
  {id:'mp3',label:'MP3 音频',description:'320 kbps，方便手机播放和分享',Icon:Headphones},
  {id:'flac',label:'FLAC 无损音频',description:'24 位无损压缩，节省存储空间',Icon:Disc3},
  {id:'midi',label:'MIDI 乐谱',description:'保存音符和乐器信息，方便继续编曲',Icon:Music2},
  {id:'reaper',label:'REAPER 工程与分轨',description:'包含成品、独立 WAV 音轨、MIDI 和 RPP 工程',Icon:FolderOpen},
  {id:'project',label:'HmmMusic 工程备份',description:'保存 .hmm 文件，包含原始录音、音符和设置',Icon:Archive}
]
export function Choice({chosen,choose,children}:{chosen:boolean,choose:()=>void,children:ReactNode}){
  return <button className={'choice'+(chosen?' chosen':'')} onClick={choose}>
    {children}<span className="grow"/><span className="checkmark">{chosen&&<Check/>}</span>
  </button>
}
