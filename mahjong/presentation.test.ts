import { expect, it, vi } from 'vitest'
import { buildWall } from './LiveWall'
import { seats } from './rules'
import { spiritFor } from './Ceremony'
import { panFor, TableSound } from './tableSound'
import { Soundtrack, type Mixer } from './soundtrack'
import { readOptions } from './useTableOptions'

it('四家按照同一对骰子观察同一座牌墙，牌少一张时恰好减去一层',()=>{
  for(const sum of [2,3,5,6,8,12]){
    const a=Math.floor(sum/2)
    const t={dice:[a,sum-a] as [number,number],dealer:sum%4}
    for(let remaining=83;remaining>=0;remaining--){
      const wall=buildWall({...t,remaining},0)
      expect(wall.flat().reduce((n,i)=>n+i.layers,0)).toBe(remaining)
      expect(wall.flat().filter(s=>s.draw).length).toBe(remaining?1:0)
      for(const seat of seats) {
        const own=buildWall({...t,remaining},seat)
        expect(JSON.stringify(own[0])).toEqual(JSON.stringify(wall[seat]))
      }
      if(remaining){
        const previous=wall.flat()
        const next=buildWall({...t,remaining:remaining-1},0).flat()
        expect(next.every((n,i)=>n.layers===previous[i].layers-Number(previous[i].draw))).toBe(true)
      }
    }
  }
})

it('和牌画卷跟随番型，也能独立固定主题；声像跟随本人朝向',()=>{
  expect(spiritFor('清一色','automatic')).toBe('dragon')
  expect(spiritFor('九莲宝灯','automatic')).toBe('phoenix')
  expect(spiritFor('蓝一色','automatic')).toBe('crane')
  expect(spiritFor('十三幺','dragon')).toBe('dragon')
  for (const i of seats) {
    expect(panFor(i,i)).toBe(0)
    expect(panFor((i+1)%4,i)).toBeGreaterThan(0)
    expect(panFor((i+2)%4,i)).toBe(0)
    expect(panFor((i+3)%4,i)).toBeLessThan(0)
  }
})

it('旧版静音偏好不会被配乐打破，音量有边界',()=>{
  const key='zhujian.mahjong.options.v1'
  vi.stubGlobal('AudioContext',class {})
  sessionStorage.setItem(key,JSON.stringify({effects:false,voice:false,levels:{music:114,effects:-10,voice:'0'}}))
  try{
    const o=readOptions()
    expect(o.nature||o.music||o.voice||o.effects).toBe(false)
    expect(o.levels).toMatchObject({music:100,effects:0,voice:95})
  }finally{sessionStorage.removeItem(key);vi.unstubAllGlobals()}
})

it('大厅只准备按钮音效，入座才加载牌桌音效和报牌，每组只请求一次',async()=>{
  const requests:string[]=[]
  vi.stubGlobal('AudioContext',class {
    state='running'
    decodeAudioData=async()=>({})
    close=async()=>{}
  })
  vi.stubGlobal('fetch',async (url:string)=>{
    requests.push(url)
    return new Response(new Uint8Array(1))
  })
  const sound=new TableSound()
  const mix:Mixer={music:false,nature:false,voice:true,effects:true,levels:{music:0,nature:0,voice:90,effects:80}}
  try{
    sound.unlock(mix)
    expect(requests).toHaveLength(1)
    expect(requests[0]).toContain('teaware')
    sound.setAtTable(true)
    sound.unlock(mix)
    expect(requests).toHaveLength(3)
    expect(requests[1]).toContain('mechanism')
    expect(requests[2]).toContain('announcer')
  }finally{sound.destroy();vi.unstubAllGlobals()}
})

it('曲目先解锁后播放，压低报牌和语音背景，切景释放旧曲，页面退后台静音',()=>{
  vi.useFakeTimers()
  class Player {
    paused=true
    src=''
    volume=0
    dataset:Record<string,string>={}
    play=async()=>{this.paused=false}
    pause=()=>{this.paused=true}
    removeAttribute=()=>{this.src=''}
    load=()=>{}
    constructor(){players.push(this)}
  }
  const players:Player[]=[]
  vi.stubGlobal('Audio',Player)
  const player=new Soundtrack()
  const m:Mixer={music:true,voice:true,nature:false,effects:true,levels:{music:27,voice:90,nature:22,effects:84}}
  try{
    player.configure(m)
    expect(players).toHaveLength(0)
    player.start(m)
    const music=players[0]
    const volume=music.volume
    expect(volume).toBeGreaterThan(0)
    player.duck(1000)
    expect(music.volume).toBeLessThan(volume*.5)
    player.conversation(true)
    vi.advanceTimersByTime(1100)
    expect(music.volume).toBeLessThan(volume*.3)
    player.conversation(false)
    expect(music.volume).toEqual(volume)
    player.configure({...m,nature:true})
    expect(players).toHaveLength(2)
    player.setScene('snow')
    vi.advanceTimersByTime(500)
    expect(players).toHaveLength(3)
    expect(music.src).toBe('')
    expect(players[1].dataset.group).toBe('nature')
    expect(players[2].dataset.group).toBe('music')
    player.pause()
    expect(players.every(s=>s.paused)).toBe(true)
    player.resume()
    expect(players.slice(1).every(s=>!s.paused)).toBe(true)
  }finally{player.destroy();vi.unstubAllGlobals();vi.useRealTimers()}
})
