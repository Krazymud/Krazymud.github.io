import { useEffect, useState } from 'react'
import { TableSound } from './tableSound'

const key = 'zhujian.mahjong.options.v1'
export const switches = {
  assist: ['实战辅助', '选牌看听口、未见张数和同牌标记'],
  confirm: ['防误触', '再点同张取消，按「出牌」确认打出'],
  swipe: ['上滑出牌', '向牌桌中心上滑并松手直接打出。长按放大，左右拖动理牌'],
  vibrate: ['触感反馈', '选牌和理牌时轻震，需设备支持'],
  voice: ['普通话报牌', '读出弃牌和确认后的碰、杠、胡'],
  effects: ['牌桌音效', '摸牌、落牌和亮牌声'],
  social: ['好友互动', '关闭后不显示互动，也不能发送表情和动作'],
  motion: ['对局动效', '摸打、亮牌和胡牌特效，尊重系统减弱动态设置'],
}
export type Options = Record<keyof typeof switches, boolean>

function readOptions(): Options {
  const values: Options = { assist: true, confirm: true, swipe:false, vibrate:true, voice: true, effects: true, motion: true, social: true }
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    for (const name of Object.keys(values) as (keyof Options)[]) {
      if (typeof saved?.[name] === 'boolean') values[name] = saved[name]
    }
  } catch { /* Keep the defaults in private browsing. */ }
  return values
}

export function useTableOptions() {
  const [options, setOptions] = useState(readOptions)
  const [sound] = useState(() => new TableSound())
  useEffect(() => {
    function hide() { if (document.hidden) sound.silence() }
    const pause = () => sound.silence()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', pause)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', pause)
      sound.destroy()
    }
  }, [sound])

  function update(next: Options) {
    sound.configure(next)
    if (next.voice || next.effects) sound.unlock(next)
    setOptions(next)
    try { sessionStorage.setItem(key, JSON.stringify(next)) } catch { /* In-memory only. */ }
  }

  const toggle = (name: keyof Options) => update({ ...options, [name]: !options[name] })
  const toggleSound = () => {
    const enabled = !options.voice && !options.effects
    update({ ...options, voice: enabled, effects: enabled })
  }
  return { options, toggle, toggleSound, sound, unlock: () => sound.unlock(options) }
}
