import { expect,it } from 'vitest'
import { seatedFixture } from './fixture.ts'

it('开场宽限只计算一次。出牌后提前结束，等待与断线不会重置计时',()=>{
 const api=seatedFixture()
 const a=api.request({op:'create',mode:'classic'},0)
 if(!('session' in a))throw Error('Missing room')
 const start={...a.session,op:'start',version:a.room!.version}
 for(const leadIn of [1,8901,-10,'8900',999999])expect(()=>api.request({...start,leadIn},1)).toThrow('开局时长')
 const first=api.open([a.session],10,start.version,8900)
 expect(first.seconds).toBe(45)
 const poll={...a.session,op:'poll'}
 expect(api.request(poll,2310).room!.opening?.left).toBe(6600)
 expect(api.request(poll,5000).room!.seconds).toBe(45)
 const active=api.request({...a.session,op:'play',move:{kind:'打',index:5},version:first.version},5100).room!
 expect(active.opening).toBeUndefined()
 expect(active.table!.history.length).toBe(1)
})

it('托管也要等升牌结束再出牌',()=>{
 const api=seatedFixture()
 const a=api.request({op:'create',mode:'big'},0)
 if(!('session' in a))throw Error('Missing room')
 api.open([a.session],1,a.room!.version,3650)
 api.request({...a.session,op:'auto',enabled:true},30)
 expect(api.request({...a.session,op:'poll'},4000).room!.table!.history).toHaveLength(0)
 expect(api.request({...a.session,op:'poll'},4451).room!.table!.history.length).toBeGreaterThan(0)
})
