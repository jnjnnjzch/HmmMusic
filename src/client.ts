import {wrap,Remote} from 'comlink'
import type {Listener} from './listener'
import type {Sound} from './sound'
import type {Files} from './files'

// 按实际操作加载音频组件。每个工作线程独立运行，界面始终留在主线程。
function connect<T>(name:string){
  let worker:Worker|undefined
  let instance:Remote<T>
  const failures=new Set<(reason:Error)=>void>()
  return async function invoke<U>(call:(remote:Remote<T>)=>Promise<U>):Promise<U>{
    if(!worker){
      worker=new Worker(new URL('./'+name+'.js',import.meta.url),{type:'module',name:'HmmMusic '+name})
      worker.onerror=()=>{
        const error=new Error('无法加载音乐组件，请检查网络并使用支持 WebAssembly 的浏览器。')
        worker!.terminate()
        worker=undefined
        for(const reject of failures)reject(error)
      }
      instance=wrap<T>(worker)
    }
    let stop!:(reason:Error)=>void
    const fail=new Promise<never>((_,reject)=>{stop=reject;failures.add(stop)})
    try{return await Promise.race([call(instance),fail])}
    finally{failures.delete(stop)}
  }
}
export const listener=connect<Listener>('listener')
export const sound=connect<Sound>('sound')
export const files=connect<Files>('files')
