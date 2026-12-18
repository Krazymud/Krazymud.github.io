import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { WishPlan } from '../../vault/types'
import { todayLocalIso } from '../lib/imagePrep'

interface Props {
  text: string
  initial?: WishPlan
  onSave: (plan?: WishPlan) => Promise<boolean>
  onClose: () => void
}

export function WishPlanEditor({ text, initial, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [date, setDate] = useState(initial?.date ?? todayLocalIso())
  const [time, setTime] = useState(initial?.time ?? '')
  const [place, setPlace] = useState(initial?.place ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    const dialog = ref.current!
    if (dialog.showModal) dialog.showModal()
    else dialog.open = true
    return () => dialog.close?.()
  }, [])

  async function apply(plan?: WishPlan) {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      if (await onSave(plan)) onClose()
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  const field = 'sg-input mt-2 block w-full min-w-0 rounded-xl px-3 py-2 text-base sm:text-sm'
  return createPortal(
    <dialog ref={ref} aria-labelledby="plan-title" onCancel={e => { e.preventDefault(); if (!busy) onClose() }}
      className="sg-card m-auto max-h-[90dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-[26px] p-5 text-[var(--sg-ink)] backdrop:bg-black/45 backdrop:backdrop-blur-sm sm:p-7">
      <form onSubmit={e => { e.preventDefault(); void apply({ date, time, place, note }) }}>
        <p className="text-xs tracking-widest text-[var(--sg-gold)]">两个人的约会</p>
        <h2 id="plan-title" className="mt-2 break-words text-xl">{text}</h2>
        <fieldset disabled={busy} className="mt-5 min-w-0 space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-[1.3fr_1fr]">
            <label className="min-w-0">约会日期<input required type="date" value={date} onChange={e => setDate(e.target.value)} className={field} /></label>
            <label className="min-w-0">时间（选填）<input type="time" value={time} onChange={e => setTime(e.target.value)} className={field} /></label>
          </div>
          <label className="block">见面地点<input value={place} maxLength={80} onChange={e => setPlace(e.target.value)}
            placeholder="在哪儿碰面？" className={field} /></label>
          <label className="block">约会备注<textarea rows={3} value={note} maxLength={240} onChange={e => setNote(e.target.value)}
            placeholder="带上相机，路上买两杯热茶…" className={field} /></label>
          {error && <p role="alert" className="text-[var(--sg-rose)]">清单有变化或暂时无法保存，请关闭后重新打开。</p>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {initial && <button type="button" className="mr-auto cursor-pointer py-2 text-[var(--sg-rose)]" onClick={() => void apply()}>取消约会</button>}
            <button type="button" className="sg-btn-ghost cursor-pointer rounded-full px-3 py-2" onClick={onClose}>返回</button>
            <button type="submit" className="sg-btn-primary cursor-pointer rounded-full px-4 py-2.5">{busy ? '保存中…' : '保存约会'}</button>
          </div>
        </fieldset>
      </form>
    </dialog>, document.body,
  )
}
