// Measure the built game in a fresh browser context per run. File totals
// count unique response bodies, not transfer headers, cached hits or gzip.
import {once} from 'node:events'
import {existsSync,mkdirSync,readdirSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createTableServer} from '../mahjong-server/main.ts'
import {chooseDealer} from './lib/mahjong-draw.mjs'

const flag=name=>process.argv.includes('--'+name)
const build='dist/mahjong',cache='scripts/.cache/mahjong-performance'
const files=readdirSync(build,{recursive:true}).filter(k=>statSync(join(build,k)).isFile())
const bytes=keys=>[...keys].reduce((n,key)=>n+statSync(join(build,key)).size,0)
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const browser=await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:'chrome'})
const pct=(arr,q)=>[...arr].sort((a,b)=>a-b)[Math.floor((arr.length-1)*q)]
const label=flag('baseline')?'baseline':flag('check')?'check':'current'
const runs=flag('once')?1:3
const report={version:browser.version(),total:bytes(files),runs:[]}
mkdirSync(cache,{recursive:true})
try {
  for(let i=0;i<runs;i++){
    const p=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:3,isMobile:true,hasTouch:true})
    p.setDefaultTimeout(23000)
    const cdp=await p.context().newCDPSession(p)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
    const assets=new Set(['index.html']),errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('response',res=>{
      const url=new URL(res.url())
      if(url.pathname.startsWith('/mahjong/assets/'))assets.add(decodeURIComponent(url.pathname.slice('/mahjong/'.length)))
      if(res.status()>=400)errors.push(res.status())
    })
    await p.addInitScript(profile=>{
      Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
      Object.defineProperty(navigator,'deviceMemory',{value:4,configurable:true})
      Object.defineProperty(navigator,'hardwareConcurrency',{value:4,configurable:true})
      sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:'auto',pace:'immersive'}))
      sessionStorage.setItem('zhujian.mahjong.options.v1',JSON.stringify({music:false,nature:false}))
      window.bench={frames:[],beats:[],calls:[],long:[],triangles:[]}
      let triangles=0
      if(profile){
        // Instrument the physical canvas only. Keep timing runs free of
        // GL wrappers; use --profile --once to compare submitted geometry.
        const proto=WebGL2RenderingContext.prototype
        for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
          const draw=proto[key]
          proto[key]=function(...args){
            if(args[0]===this.TRIANGLES && this.canvas.classList?.contains('physical-table')){
              const count=key.startsWith('drawElements')?args[1]:args[2]
              triangles+=count/3*(key.endsWith('Instanced')?args.at(-1):1)
            }
            return draw.apply(this,args)
          }
        }
      }
      new PerformanceObserver(list=>{
        for(const e of list.getEntries())window.bench.long.push([e.startTime,e.duration])
      }).observe({type:'longtask',buffered:true})
      new MutationObserver(list=>{
        const b=window.bench
        for(const r of list){
          if(!r.target.matches('.physical-table')||!r.target.closest('.table[data-intro=true]'))continue
          const d=r.target.dataset
          if(r.attributeName==='data-frames'){
            b.frames.push(performance.now())
            b.calls.push(Number(d.calls))
            if(profile && triangles)b.triangles.push(triangles)
            triangles=0
          }else b.beats.push(Number(d.beat))
        }
      }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-beat','data-frames']})
    },flag('profile'))
    await p.goto(base)
    await p.locator('.innkeeper[data-host-act]').waitFor()
    await p.waitForTimeout(1000)
    const home=[...assets]
    assert(!home.some(n=>/\/(geometry-|stage-|teaRoom-|pavilion-|spirits-|gifts-|announcer-)/.test(n)),home.join(','))
    await p.locator('.solo').click()
    await chooseDealer(p)
    await p.locator('.table[data-rendered][data-intro=true]').waitFor()
    await p.locator('.table[data-rendered][data-intro=false]').waitFor()
    const info=await p.locator('.physical-table').evaluate(el=>({
      ...window.bench,quality:el.closest('.table').dataset.rendered,tiles:Number(el.dataset.tiles),
      buffer:[el.width,el.height],assets:[...performance.getEntriesByType('resource')].filter(r=>r.name.includes('/assets/')&&r.transferSize>0).map(r=>r.name.split('/').at(-1)),
    }))
    const {frames,beats,calls,triangles,long,quality,buffer,tiles}=info
    const gaps=frames.slice(1).map((f,j)=>f-frames[j])
    const slow=long.filter(([t])=>t>=frames[0] && t<=frames.at(-1))
    const row={homeBytes:bytes(home),totalThroughDeal:bytes(assets),quality,buffer,tiles,frames:frames.length,
      medianMs:Math.round(pct(gaps,.5)*10)/10,p95Ms:Math.round(pct(gaps,.95)*10)/10,
      over50ms:gaps.filter(n=>n>50).length,peakCalls:Math.max(...calls),medianCalls:pct(calls,.5),
      ...(triangles.length?{medianTriangles:pct(triangles,.5),peakTriangles:Math.max(...triangles)}:{}),
      longTasks:slow.length,beats:[...new Set(beats)]}
    console.log(JSON.stringify(row))
    assert.equal(tiles,136)
    assert.deepEqual(row.beats,[0,1,2,3,4,5,6,7])
    assert.deepEqual(errors,[])
    report.runs.push({...row,home,files:[...assets]})
    if(i===0 && !flag('profile'))await p.screenshot({path:cache+'/'+label+'.jpg',quality:94,scale:'css'})
    await p.close()
  }
  console.log('build',report.total,'bytes',label)
  writeFileSync(cache+'/'+label+(flag('profile')?'-gpu':'')+'.json',JSON.stringify(report,null,2))
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
