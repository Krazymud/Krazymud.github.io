import { useEffect, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { CareAction, HomeChange } from '../../vault/types'
import { todayLocalIso } from '../lib/imagePrep'
import { usePet } from './PetContext'

export function Kitten({ happy = false }: { happy?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 26 23" shapeRendering="crispEdges" className="h-full w-full drop-shadow-sm">
    <ellipse cx="13" cy="21" rx="12" ry="1.5" fill="#502f38" opacity=".22"/>
    <path fill="#533847" d="M5 2h3v2h2v1h6V4h2V2h3v5h1v6h-2v2h-2v2h3v-3h2v-2h3v6h-2v2h-5v1H5v-2H3v-4h2v-2H3V7h2z"/>
    <path fill="#d58a62" d="M6 3h1v2h2v1h8V5h2V3h1v5h1v4h-2v2H6v-2H4V8h2zM6 15h11v3h5v-3h2v3h-1v1H4v-3h2z"/>
    <path fill="#fff0d7" d="M11 7h3v3h2v2h3v1h-2v1H8v-1H6v-1h3v-2h2zM9 16h6v4H9zM6 19h2v1H6zM16 19h2v1h-2zM23 13h2v2h-2z"/>
    <path fill="#533847" d={happy ? 'M7 10V9h3v1zM15 10V9h3v1z' : 'M8 8h2v3H8zM15 8h2v3h-2z'}/>
    <path fill="#ae5361" d="M11 11h3v1h-1v1h-1v-1h-1zM5 11h2v1H5zM18 11h2v1h-2z"/>
    <path fill="#428783" d="M7 14h11v2H7z"/><path fill="#ffd478" d="M11 15h3v2h-3z"/>
  </svg>
}

const actions = { feed: '喂食', pet: '抚摸', play: '陪玩' }
const reactions = { feed: '舔了舔碗，又舔了舔爪子。', pet: '眯起眼睛，呼噜呼噜。', play: '追着毛线球跑了一大圈！' }
const roles = { girl: '女生', boy: '男生' }
const button = 'sg-btn-ghost min-h-9 rounded-xl px-2 disabled:opacity-55'

export function CatCare() {
  const { sharedHome, updateHome, canEdit } = useDarkroomVault()
  const { role, setRole } = usePet()
  const [date, setDate] = useState(todayLocalIso)
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [happy, setHappy] = useState(false)
  useEffect(() => {
    const refresh = () => setDate(todayLocalIso())
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  useEffect(() => {
    if (!happy) return
    const timer = window.setTimeout(() => setHappy(false), 1600)
    return () => clearTimeout(timer)
  }, [happy])
  const { care = [], petName } = sharedHome ?? {}
  const name = petName?.value || '奶糖'
  const today = care.filter(entry => entry.date === date)
  const recent = [...care].sort((a, b) => b.at - a.at).slice(0, 3)
  const level = Math.floor(care.length / 12) + 1
  async function save(change: Exclude<HomeChange, {type:'layout'}>) {
    if (!canEdit || busy) return
    setBusy(true)
    setMessage('')
    try {
      const result = await updateHome(change)
      if (!result.ok) { setMessage('没能保存，请稍后重试'); return }
      if (change.type === 'name') setDraft(null)
      setHappy(true)
      setMessage(change.type === 'name' ? '听见新名字，耳朵动了一下。' : reactions[change.action])
    } catch {
      setMessage('没能保存，请稍后重试')
    } finally { setBusy(false) }
  }

  return <section id="room-care" tabIndex={-1} aria-label="一起养猫" className="mt-3 rounded-2xl border border-[var(--sg-gold)]/35 bg-[var(--sg-gold-soft)]/30 p-3 text-xs text-[var(--sg-ink)] outline-none">
    <div className="flex flex-wrap items-center gap-2">
      <div className={`size-12 rounded-full bg-[var(--sg-surface)] p-1 ${happy ? 'motion-safe:animate-bounce' : ''}`}><Kitten happy={happy}/></div>
      <div className="min-w-0 flex-1">
        {draft === null ? <div className="flex flex-wrap items-center gap-2">
          <strong className="break-all text-base">{name}</strong>
          {canEdit && <button type="button" className="py-1 text-[var(--sg-rose)]" onClick={() => setDraft(name)}>改名</button>}
        </div> : <form className="flex flex-wrap gap-2" onSubmit={e => {
          e.preventDefault()
          if (draft.trim()) void save({ type:'name', name:draft.trim() })
        }}>
          <input autoFocus aria-label="小猫名字" maxLength={12} className="min-w-0 w-24 rounded-lg bg-[var(--sg-surface)] px-2" value={draft} onChange={e => setDraft(e.target.value)}/>
          <button className={button} disabled={busy || !draft.trim()}>确定</button>
          <button type="button" disabled={busy} onClick={() => setDraft(null)}>取消</button>
        </form>}
        <p className="mt-1 text-[var(--sg-ink-soft)]">Lv.{level} · 一起照顾了 {care.length} 次</p>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--sg-line)]"><div className="h-full bg-[var(--sg-rose)]" style={{width:`${care.length % 12 / 12 * 100}%`}}/></div>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-1">
      <span className="mr-1">今天我是</span>
      {(['girl','boy'] as const).map(side => <button key={side} type="button" aria-pressed={role === side} disabled={busy} onClick={() => {setRole(side); setMessage('')}}
        className={`min-h-9 rounded-full px-2 ${role === side ? 'bg-[var(--sg-rose)] text-white' : 'bg-[var(--sg-surface)]'}`}>
        {roles[side]} {today.filter(entry => entry.role === side).length}/3
      </button>)}
    </div>
    <div className="mt-2 grid grid-cols-3 gap-2">
      {(Object.keys(actions) as CareAction[]).map(action => {
        const done = today.some(entry => entry.role === role && entry.action === action)
        return <button key={action} type="button" disabled={done || busy || !canEdit} className={button}
          onClick={() => void save({type:'care', role, action, date:todayLocalIso()})}>{done ? '✓ ' : ''}{actions[action]}</button>
      })}
    </div>
    <p role="status" className="mt-2 leading-5 text-[var(--sg-ink-soft)]">{message || (canEdit ? '每人每天各一次，每 12 次升一级，休息也不会掉级。' : '当前只读，可以看看小猫的近况。')}</p>
    {recent.length > 0 && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-[var(--sg-line)] pt-2 text-[11px]">
      <span className="text-[var(--sg-rose)]">近况</span>
      {recent.map(entry => <span key={entry.date+entry.role+entry.action}>{entry.date === date ? '今天' : entry.date.slice(5)} · {roles[entry.role]}{actions[entry.action]}</span>)}
    </div>}
  </section>
}
