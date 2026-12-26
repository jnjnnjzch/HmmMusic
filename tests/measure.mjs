import {build} from 'esbuild'
import {session} from './runtime.mjs'
import assert from 'node:assert/strict'
const code=await build({entryPoints:['tests/measure.ts'],bundle:true,write:false,format:'esm',target:'es2022'})
await session(async({view})=>{
  const {page}=await view()
  const results=await page.evaluate(async()=>await (await import('./measure.js')).measure())
  console.log(results)
  assert.deepEqual(results.keys,[51,55,58])
  assert.deepEqual(results.capture.keys,[51])
  assert.ok(Math.abs(results.capture.seconds-1.9)<.07)
  assert.deepEqual(results.sustained,[51,55,58,51,55,58,51,55,58])
  assert.equal(results.repaired.length,2)
  assert.equal(results.repaired[0].key,results.repaired[1].key)
  assert.ok(results.repaired[0].length>1.2)
  assert.ok(results.tests.every(t=>t.peak>.3&&t.peak<1&&t.tracks===5))
  assert.equal(results.tones.length,26)
  assert.ok(results.tones.every(([,peak])=>peak>.001&&peak<1))
  assert.deepEqual(results.hits,[36,38,42])
  assert.match(results.mute,/没有听到声音/)
},null,code.outputFiles[0].contents)
