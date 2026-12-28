import { it, expect } from 'vitest'
import { RoomService } from './rooms.ts'
import { decodeVoice, encodeVoice, frameSize, downsample, readBatch } from '../mahjong/voiceCodec.ts'
import { audioBody } from './http.ts'
import type { VoiceCommand, Session } from '../mahjong/protocol.ts'

it('独立音频帧保持振幅，任意起点可解码，非法长度拒收',()=>{
  const input=Float32Array.from({length:frameSize},(_,i)=>.3*Math.sin(i*.22))
  const packet=encodeVoice(input)
  expect(packet.length).toBe(1284)
  const output=decodeVoice(packet)
  const compact=encodeVoice(downsample(input))
  expect(decodeVoice(compact)).toHaveLength(1280)
  const batch={cursor:42,frames:[{from:1,id:41,packet},{from:3,id:42,packet:compact}]}
  const bytes=audioBody(batch)
  expect(readBatch(Uint8Array.from(bytes).buffer)).toEqual(batch)
  expect(()=>readBatch(Uint8Array.from(bytes.slice(0,-1)).buffer)).toThrow()
  expect(output.reduce((sum,n,i)=>sum+Math.abs(n-input[i]),0)/frameSize).toBeLessThan(.01)
  expect(()=>decodeVoice('AAAA')).toThrow()
  expect(()=>encodeVoice(input.slice(1))).toThrow()
})

it('语音仅转给已加入的在线座位，观察者、过期帧、重发、静音和普通快照隔离',()=>{
  const s=new RoomService()
  function create(input:object){
    const r=s.request(input,10)
    if (!('session' in r)) throw Error('seat')
    return r.session
  }
  const a=create({op:'create',mode:'classic'})
  const b=create({op:'join',code:a.code})
  const c=create({op:'join',code:a.code})
  s.request({...b,op:'ready',ready:true},12)
  const version=s.request({...c,op:'ready',ready:true},13).room!.version
  const game=s.request({...a,op:'start',version},14).room!
  const watch=create({op:'join',code:a.code,allowWatch:true})
  let seq=0
  const packet=encodeVoice(new Float32Array(frameSize))
  function request(user:Session,now:number,fields:Partial<VoiceCommand>={}) {
    return s.voice({...user,op:'voice',channel:'b'.repeat(24),action:'sync',seq:++seq,mic:false,after:0,...fields},now).batch
  }
  expect(()=>request(watch,20,{action:'join'})).toThrow()
  expect(()=>request(a,21)).toThrow()
  request(a,24,{action:'join'})
  request(b,25,{action:'join'})
  expect(()=>request(a,30,{packet})).toThrow()
  expect(()=>request(a,31,{packet:'x',mic:true})).toThrow()
  expect(request(a,40,{packet,mic:true}).frames).toEqual([])
  expect(request(b,44).frames).toEqual([{id:1,from:0,packet}])
  expect(request(b,45,{after:1}).frames).toEqual([])
  request(a,46,{mic:true,seq:1,packet})
  expect(request(b,47,{after:1}).frames).toEqual([])
  request(c,48,{action:'join'})
  expect(request(c,50).frames).toEqual([])
  const view=s.request({...a,op:'poll'},55).room!
  expect(view.members[0].voice).toBe('speaker')
  expect(JSON.stringify(view)).not.toContain(packet)
  expect(view.table).toEqual(game.table)
  expect(view.version).toBe(game.version)
  expect(request(b,690).frames).toEqual([])
  request(a,720,{packet,mic:true})
  request(a,740,{action:'leave'})
  expect(request(c,760).frames).toEqual([])
  expect(()=>request(a,780)).toThrow()
  expect(()=>request(c,5000)).toThrow()
})
