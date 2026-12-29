// Synthetic layout stress test. No public seat or server. The separate moments suite checks legal tile sequences.
import {once} from 'node:events'
import {chromium,webkit} from 'playwright'
import {existsSync} from 'node:fs'
import {createTableServer} from '../mahjong-server/main.ts'
import assert from 'node:assert/strict'
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port
const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
try{
const p=await browser.newPage({viewport:{width:1366,height:768},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
p.setDefaultTimeout(8000)
const {deal}=await import('../mahjong/game.ts')
const {practice}=await import('../mahjong/protocol.ts')
const state=practice(deal('red'))
state.code='123456'
const t=state.table
state.members.forEach((m,i)=>{m.avatar=[48,55,8,13][i];m.name=['一把过','青山客','招财喵','夜猫子'][i];m.status='online'})
t.players.forEach((pl,i)=>{pl.river=Array.from({length:[8,7,6,7][i]},(_,j)=>(i*7+j*13)%34)})
t.players[0].hand=[0,1,2,3,4,5,12,12,18,20,21,23,24]
t.active=3;t.turn=0;t.drawn=false;t.remaining=55
t.players[3].river.push(31)
t.offer={tile:31,rob:false}
t.history.push({kind:'打',seat:3,tile:31})
t.choices=[{kind:'胡'},{kind:'碰'},{kind:'明杠'},{kind:'过'}]
state.seconds=13

await p.addInitScript(()=>sessionStorage.setItem('zhujian.mahjong.seat.v1',JSON.stringify({code:'123456',token:'a'.repeat(48)})))
await p.route('**/mahjong/api',route=>route.fulfill({json:{room:state}}))
await p.goto(base+'/mahjong')
await p.locator('.calls').waitFor()

state.members.forEach(m=>m.name='八个字的测试昵称')
const calls=t.choices,offer=t.offer
const fail=[]
const sizes=[[1024,768],[1280,720],[1280,800],[1440,900],[1920,1080],[1366,768],[1680,720],[800,640],[900,720],[1024,640],[844,390],[568,320],[667,375],[740,270],[1024,728],[812,303],[915,412],[1180,820],[760,620],[768,1024],[820,1180],[3840,2160]]
sizes.push([768,768],[1280,1024],[997,618],[912,640],[900,622],[744,620],[1380,638],[1620,910],[1600,649],[1024,610],[896,414],[820,430],[1000,480],[914,516],[982,580],[720,1280],[810,1080],[1024,1366],[640,360],[1080,1920],[1025,680],[1680,1050],[1920,1200],[2560,1440])
let index=0
for(const [turn,n] of [[1,4],[0,9],[1,10],[0,13],[1,18],[0,20]]){
 t.players.forEach((pl,i)=>{pl.river=Array.from({length:n},(_,j)=>(i*7+j*13)%34)})
 t.remaining=83-4*n;t.dice=[4,5]
 t.offer=turn?offer:null
 t.choices=turn?calls:[]
 t.history.push({kind:'打',seat:2,tile:7})
 await p.waitForFunction(n=>document.querySelectorAll('.river .piece').length===4*n,n)
 for(const [width,height] of sizes){
   await p.setViewportSize({width,height})
   await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
   const collisions=await p.evaluate(()=>{
    const nodes=[...document.querySelectorAll('.rack,.profile,.river .piece,.calls,.compass,.live-wall i:not([data-layers="0"]),.hand-tile,.options .discard,.listen')].map(n=>{
      const c=n.closest('.side')
      const name=n.closest('.bank')?.className||((c?c.className.slice(-1):'')+n.className.split(' ')[0])
      return [n,name,n.getBoundingClientRect()]
    }).filter(([n,_,r])=>r.width>0 && getComputedStyle(n).visibility!=='hidden')
    const d={}
    for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++) {
     const [,A,x]=nodes[i], [,B,y]=nodes[j]
     if(A===B)continue
     const w=Math.min(x.right,y.right)-Math.max(x.left,y.left),h=Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)
     if(w>1.2 && h>1.2)d[A+'+'+B]=Math.max(Math.round(Math.min(w,h)),d[A+'+'+B]??0)
    }
    return d
   })
   index++
   if(Object.keys(collisions).length)fail.push([width,height,turn,n,collisions])
 }
}
assert.deepEqual(fail,[])
console.log(engine.name(),sizes.length,'screen sizes,',index,'layout states passed')

}finally{await browser.close();server.closeAllConnections();server.close()}
