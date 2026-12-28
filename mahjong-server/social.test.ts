// @vitest-environment node
import { expect, it } from 'vitest'
import { RoomService } from './rooms.ts'
import type { Session } from '../mahjong/protocol.ts'

function setup() {
  const api=new RoomService()
  const host=api.request({op:'create',name:'测试甲',mode:'classic'},1)
  if (!('session' in host)) throw Error('Missing session')
  const owner=host.session
  const sessions=[owner]
  for(const name of ['乙','丙','丁']) {
    const guest=api.request({op:'join',name,code:host.session.code},2)
    if (!('session' in guest)) throw Error('Missing guest')
    sessions.push(guest.session)
    api.request({...guest.session,op:'ready',ready:true},3)
  }
  function poll(session: Session, now: number, cursor?: string) {
    return api.request({...session,op:'poll',cursor},now).room!
  }
  function start() {
    const {version}=poll(owner,10)
    return api.request({...owner,op:'start',version},11).room!
  }
  return {api, sessions, start, poll}
}

it('定向动作仅双方可见，不能伪造发件人或将互动加入历史',()=>{
  const {api,sessions,start,poll}=setup()
  const [a,b,c,d]=sessions
  const first=start()
  const handId=first.table!.handId
  const msg={op:'react',kind:'tea',handId,to:1,from:3,...a}
  api.request(msg,12)
  const expected=[{id:1,kind:'tea',from:0,to:1}]
  expect(poll(a,13).signals).toEqual(expected)
  expect(poll(b,14).signals).toEqual(expected)
  expect(poll(c,15).signals).toBeUndefined()
  expect(poll(d,16).signals).toBeUndefined()
  expect(poll(a,18).version).toBe(first.version)
  expect(poll(a,19).table).toEqual(first.table)
  expect(()=>api.request(msg,2100)).toThrow('稍等')
  const all=api.request({...msg,to:null,kind:'smile'},2300).room!
  expect(all.version).toBe(first.version)
  expect(poll(d,2310).signals).toEqual([{id:2,kind:'smile',from:0,to:null}])
  expect(poll(a,7400).signals).toBeUndefined()
  const t=api.request({...a,op:'play',version:first.version,move:{kind:'打',index:0}},7500).room!
  expect(t.table?.history).toHaveLength(1)
})

it('不接受自由文本、错误牌局、自己的座位、空位和非本人凭证',()=>{
  const {api,sessions,start}=setup()
  const [a,b]=sessions
  const first=start()
  const cmd={...a,op:'react',kind:'clap',to:1,handId:first.table!.handId}
  for (const kind of ['bad','toString','__proto__',[],null]) {
    expect(()=>api.request({...cmd,kind},100)).toThrow('互动无效')
  }
  expect(()=>api.request({...cmd,handId:'old'},101)).toThrow('已经结束')
  expect(()=>api.request({...cmd,to:0},102)).toThrow('在线好友')
  expect(()=>api.request({...cmd,token:'wrong'},103)).toThrow('座位已失效')
  api.request({...b,op:'leave'},104)
  expect(()=>api.request(cmd,105)).toThrow('在线好友')
})

it('等待室的名片同步到四家，不能改别人的资料或混入会话凭证',()=>{
  const {api,sessions,start,poll}=setup()
  const [a,b]=sessions
  const edit={...b,op:'profile',avatar:3,name:' 小梅 ',seat:0}
  api.request(edit,8)
  const updated=poll(a,9)
  expect(updated.members[0].name).toBe('测试甲')
  expect(updated.members[1]).toMatchObject({name:'小梅',avatar:3})
  expect(JSON.stringify(updated)).not.toContain(b.token)
  start()
  expect(()=>api.request(edit,15)).toThrow('只能在等待')
})

it('下一局仍可补领本人缺失的牌谱，已领不重复，跨局不转发互动',()=>{
  const {api,sessions,start,poll}=setup()
  const [host,guest]=sessions
  let current=start()
  let now=11
  for(let n=0;n<350 && !current.table?.result;n++){
    expect(current.completed).toBeUndefined()
    now+=46000
    current=poll(host,now)
  }
  const record=current.completed![0]
  expect(record.id).toBe(current.table!.handId+'.0')
  expect(record.initial).toHaveLength(13)
  expect(record.steps.filter(s=>s.kind==='摸' && s.seat!==0).every(s=>s.tile===-1)).toBe(true)
  expect(poll(host,++now,record.id).completed).toBeUndefined()
  api.request({...host,op:'react',kind:'cheer',handId:current.table!.handId,to:null},++now)
  const next=api.request({...host,op:'next',version:current.version,cursor:record.id},++now).room!
  expect(next.completed).toBeUndefined()
  expect(next.signals).toBeUndefined()
  const returned=poll(guest,++now)
  const saved=returned.completed![0]
  expect(saved.you).toBe(1)
  expect(saved.steps.filter(s=>s.kind==='摸' && s.seat!==1).every(s=>s.tile===-1)).toBe(true)
  expect(saved.result).toEqual(record.result)
  expect(JSON.stringify(saved)).not.toMatch(/"token"|"code"|"wall"|"signals"|"members"|测试甲/)
  expect(poll(guest,++now,saved.id).completed).toBeUndefined()
})
