import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {resolve,extname,join,sep} from 'node:path'
import {readFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

export const root=fileURLToPath(new URL('../',import.meta.url))
export const demo=join(root,'docs/assets/example.wav')
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.wav':'audio/wav','.txt':'text/plain'}
async function serving(measure){
  const base=resolve(root,'docs')
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname
    const file=resolve(base,decodeURIComponent(path.slice('/HmmMusic/'.length))||'index.html')
    if(req.method!=='GET'||!path.startsWith('/HmmMusic/')||!file.startsWith(base+sep)){
      res.writeHead(403).end()
      return
    }
    const bytes=measure && path==='/HmmMusic/measure.js'?measure:await readFile(file).catch(()=>null)
    if(!bytes){res.writeHead(404).end();return}
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':bytes.length})
    res.end(bytes)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {server,url:'http://127.0.0.1:'+server.address().port+'/HmmMusic/'}
}
export async function session(task,external,measure){
  const {server,url}=external?{server:null,url:external}:await serving(measure)
  const folder=join(root,'.work',external?'online':'local')
  await mkdir(folder,{recursive:true})
  const browser=await chromium.launch({channel:'msedge',headless:true,downloadsPath:folder})
  const errors=[],requests=[]
  async function view(width=1366,height=824,mobile=false){
    const ctx=await browser.newContext({viewport:{width,height},locale:'zh-CN',isMobile:mobile,hasTouch:mobile,acceptDownloads:true})
    ctx.on('request',r=>{if(r.url().startsWith('http'))requests.push([r.method(),r.url()])})
    const page=await ctx.newPage()
    page.setDefaultTimeout(external?70000:17000)
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,560))}})
    page.on('response',r=>{if(r.status()>=400)console.error('HTTP',r.status(),r.url())})
    const button=name=>page.getByRole('button',{name,exact:true})
    const click=name=>button(name).click()
    const shot=(name,fullPage=false)=>page.screenshot({path:join(folder,name+'.png'),fullPage})
    const check=async()=>{
      await page.locator('.busy').waitFor({state:'hidden'})
      const message=await page.locator('[role="alert"]').allTextContents()
      assert.deepEqual(message,[])
    }
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await button('打开示例').waitFor()
    return {page,ctx,button,click,shot,check}
  }
  try{
    await task({view,folder,url,errors,requests})
    console.log('GET',Array.from(new Set(requests.map(r=>r[1]))))
    assert.ok(requests.every(([method,path])=>method==='GET'&&path.startsWith(url)&&!new URL(path).search))
    assert.deepEqual(errors,[])
  }finally{
    await browser.close()
    if(server)server.close()
  }
}
