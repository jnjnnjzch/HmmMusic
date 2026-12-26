import {session} from './runtime.mjs'
import assert from 'node:assert/strict'
await session(async({view})=>{
  for(const [width,height] of [[390,844],[320,667],[768,1024],[900,700],[1366,824]]){
    const {page,ctx,button,click,shot,check}=await view(width,height,width<800)
    async function inspect(name){
      await shot(name+'-'+width,true)
      const info=await page.evaluate(()=>({
        width:document.documentElement.clientWidth,
        content:document.documentElement.scrollWidth,
        overflow:Array.from(document.querySelectorAll('button,header,.inspector,.transport,.dialog,.field,.hero,.settings,.timer,.editorTitle,.editFoot'))
          .filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.scrollWidth-el.clientWidth])
      }))
      console.log(name,info)
      assert.ok(info.width===info.content)
    }
    await inspect('home')
    await click('录制哼唱')
    await inspect('mic')
    await click('关闭')
    await click('打开示例')
    await check()
    await page.locator('.editor').waitFor()
    await inspect('studio')
    if(width<700){
      await click('音轨调节')
      await inspect('settings')
      await click('音轨调节')
    }
    await click('自动编曲')
    await inspect('arrange')
    await click('关闭')
    await click('导出音乐')
    await inspect('export')
    await click('关闭')
    await click('作品库')
    await inspect('library')
    await button('关闭').click()
    await ctx.close()
  }
},process.argv[2])
