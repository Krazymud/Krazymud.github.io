import { useEffect, useRef, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'

export function PhotoReplies({ source, disabled, onOpen }: {
  source: string
  disabled: boolean
  onOpen: () => void
}) {
  const { photoReplies = [], sendPhotoReply, deletePhotoReply, canEdit } = useDarkroomVault()
  const { role, pendingReplySource, clearPendingReply } = usePet()
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const replies = photoReplies.filter(r => r.photoSource === source).sort((a, b) => b.createdAt - a.createdAt)

  useEffect(() => {
    if (pendingReplySource !== source || !dialog.current) return
    if (!dialog.current.open) dialog.current.showModal()
    clearPendingReply()
  }, [pendingReplySource, source, clearPendingReply])

  async function submit(action: 'send' | 'quick' | 'remove', value: string) {
    if (busy || !canEdit || !value.trim()) return
    setBusy(true)
    setFailed(false)
    try {
      const result = action === 'remove'
        ? await deletePhotoReply(value, role)
        : await sendPhotoReply(source, role, value.trim())
      if (!result.ok) setFailed(true)
      else if (action === 'send') setDraft('')
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button type="button" disabled={disabled} aria-haspopup="dialog"
      className="cursor-pointer rounded-full border border-white/25 bg-white/10 px-3 py-2 text-[#F4ECE4] disabled:opacity-50"
      onClick={() => { onOpen(); dialog.current?.showModal() }}>
      ♡ 照片回应 · {replies.length}
    </button>
    <dialog ref={dialog} aria-label="照片回应"
      onKeyDown={event => event.stopPropagation()}
      onTouchStart={event => event.stopPropagation()}
      onTouchEnd={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      className="m-auto max-h-[88dvh] w-[min(26rem,92vw)] overflow-y-auto overscroll-contain rounded-3xl bg-[var(--sg-bg)] p-5 text-left text-sm text-[var(--sg-ink)] backdrop:bg-black/55">
      <div className="flex items-center justify-between">
        <h3>照片回应 · {replies.length}</h3>
        <button type="button" className="sg-btn-ghost rounded-full px-3 py-2" onClick={() => dialog.current?.close()}>关闭回应</button>
      </div>
      {canEdit && <form onSubmit={event => { event.preventDefault(); void submit('send', draft) }}>
        <fieldset disabled={busy} className="my-3 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs">{role === 'girl' ? '女生' : '男生'} · 快速发送</span>
            {['❤️', '🥰', '✨'].map(value => <button key={value} type="button" aria-label={'发送' + value}
              className="sg-btn-ghost rounded-full p-2" onClick={() => void submit('quick', value)}>{value}</button>)}
          </div>
          <div className="flex gap-2">
            <input className="sg-input min-w-0 flex-1 rounded-xl px-3 py-2 text-base sm:text-sm" maxLength={200}
              aria-label="写下回应" placeholder="写下回应…" value={draft} onChange={event => setDraft(event.target.value)} />
            <button disabled={!draft.trim()} className="sg-btn-primary rounded-full px-4 disabled:opacity-50">发送</button>
          </div>
        </fieldset>
      </form>}
      {failed && <p role="alert">操作失败，请稍后重试</p>}
      <ol aria-live="polite" className="mt-3 max-h-[42dvh] overflow-auto">
        {replies.map(reply => <li key={reply.id} className="border-t border-[var(--sg-line)] py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--sg-ink-soft)]">
            {reply.role === 'girl' ? '女生' : '男生'}
            <time>{new Date(reply.createdAt).toLocaleString('zh-CN')}</time>
            {canEdit && reply.role === role && <button type="button" disabled={busy} className="ml-auto p-1 underline"
              onClick={() => void submit('remove', reply.id)}>撤回</button>}
          </div>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{reply.text}</p>
        </li>)}
      </ol>
      {!replies.length && <p className="py-4 text-center text-[var(--sg-ink-soft)]">还没有回应</p>}
    </dialog>
  </>
}
