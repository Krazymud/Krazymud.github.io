import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Walls } from './Board'
import { LookPanel, Panorama } from './Scenery'
import { TileSymbols } from './Tiles'
import { byHour, initialStyle, styleKey, useTableStyle } from './tableStyle'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.removeItem(styleKey)
})

describe('local mahjong appearance', () => {
  it('maps local clock hours to the four advertised time ranges', () => {
    const hours=Array.from({length:24},(_,hour)=>byHour(hour))
    expect(hours).toEqual([...Array(6).fill('snow'),...Array(11).fill('tea'),'roof','roof',
      'river','river','river','river','snow'])
  })

  it('updates on a time boundary and on resume, preserves an independent back and stops on a fixed scene', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026,0,10,16,59,50))
    const {result,unmount}=renderHook(useTableStyle)
    expect(result.current.back).toBe('bamboo')
    act(()=>vi.advanceTimersByTime(30000))
    expect(result.current.scene.id).toBe('roof')
    expect(result.current.back).toBe('porcelain')
    act(()=>result.current.update({back:'amber'}))
    vi.setSystemTime(new Date(2026,0,10,20,11))
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current.scene.id).toBe('river')
    expect(result.current.back).toBe('amber')
    act(()=>result.current.update({scene:'tea'}))
    vi.setSystemTime(new Date(2026,0,10,23,18))
    act(()=>vi.advanceTimersByTime(30000))
    expect(result.current.scene.id).toBe('tea')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('restores two independent choices and the motion preference',()=>{
    function Test(){
      const look=useTableStyle()
      return <><TileSymbols back={look.back}/><LookPanel look={look}/>
        <Panorama scene={look.scene.id} motion={look.preferences.motion}/></>
    }
    const {unmount}=render(<Test/>)
    const choose=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
    choose('竹青')
    choose('雪夜围炉')
    expect(screen.getByRole('switch',{name:'跟随本机时间'})).toHaveAttribute('aria-checked','false')
    expect(screen.getByRole('switch',{name:'牌背随场景'})).toHaveAttribute('aria-checked','false')
    expect(document.querySelector('.mj-weather')).not.toBeNull()
    fireEvent.click(screen.getByRole('switch',{name:'环境动态'}))
    unmount()
    render(<Test/>)
    expect(screen.getByRole('button',{name:'竹青'})).toHaveAttribute('aria-pressed','true')
    expect(screen.getByRole('button',{name:'雪夜围炉'})).toHaveAttribute('aria-pressed','true')
    expect(document.querySelector('.mj-weather')).toBeNull()
    fireEvent.click(screen.getByRole('switch',{name:'牌背随场景'}))
    expect(screen.getByRole('button',{name:'琥珀'})).toHaveAttribute('aria-pressed','true')
    expect(JSON.parse(localStorage.getItem(styleKey)!)).toEqual({scene:'snow',back:'match',motion:false})
  })

  it('validates stored choices and tolerates private storage restrictions',()=>{
    localStorage.setItem(styleKey,JSON.stringify({scene:'constructor',back:'unknown',motion:'false'}))
    const {result}=renderHook(useTableStyle)
    expect(result.current.preferences).toEqual(initialStyle)
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('disabled')})
    act(()=>result.current.update({scene:'roof'}))
    expect(result.current.scene.id).toBe('roof')
    expect(result.current.back).toBe('porcelain')
  })
})

describe('rendered wall',()=>{
  it('uses both draw ends and never exposes tile identities, even with a last single or an empty wall',()=>{
    const deck=Array.from({length:136},(_,i)=>(i*73)%136)
    const {container,rerender}=render(<Walls deck={deck} wall={deck.slice(27)}/>)
    for(const [head,tail] of [[0,0],[1,0],[1,1],[28,2],[53,3],[84,9],[108,0],[99,9],[107,2]]){
      const wall=deck.slice(27+head,136-tail)
      rerender(<Walls deck={deck} wall={wall}/>)
      const stacks=[...container.querySelectorAll<HTMLElement>('[data-stack]')]
      expect(stacks.reduce((sum,el)=>sum+Number(el.dataset.height),0)).toBe(wall.length)
      const marked=(edge:string)=>stacks.find(el=>el.hasAttribute(edge))?.dataset.stack
      expect(marked('data-head')).toBe(wall.length?String(Math.floor(head/2)):undefined)
      expect(marked('data-tail')).toBe(wall.length?String(Math.floor((108-tail)/2)):undefined)
      expect(container.querySelector('[data-place],use')).toBeNull()
    }
  })
})
