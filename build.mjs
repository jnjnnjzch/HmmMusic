import {build} from 'esbuild'
import {readFile,writeFile,readdir,copyFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'

const config=JSON.parse(await readFile('package.json','utf8'))
const output='docs'
await build({
  entryPoints:['ui/main.tsx','src/listener.ts','src/sound.ts','src/files.ts'],
  bundle:true,format:'esm',target:'es2022',minify:true,charset:'utf8',
  legalComments:'linked',entryNames:'[name]',outdir:output,logLevel:'info'
})
const binary=await readFile('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')
await writeFile(output+'/assets/ort.bin',gzipSync(binary,{level:9}))
const packages=[...Object.keys(config.dependencies),'stb-vorbis','scheduler']
for(const name of packages){
  const dir='node_modules/'+name
  if(name==='onnxruntime-web')continue
  const names=await readdir(dir)
  const files=name==='fft.js'?['README.md']:names.filter(f=>/^licen[cs]e(\.|$)/i.test(f))
  if(!files.length)throw new Error('缺少许可文件 '+name)
  for(const file of files){
    const tag=name.replace('@','').replace('/','-')
    const suffix=files.length===1?'':'-'+file
    await copyFile(dir+'/'+file,output+'/licenses/'+tag+suffix+'.txt')
  }
}
