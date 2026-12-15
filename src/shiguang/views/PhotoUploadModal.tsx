import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { preparePhotoUpload, todayLocalIso } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'

interface PhotoUploadModalProps {
  open: boolean
  onClose: () => void
}

export function PhotoUploadModal({ open, onClose }: PhotoUploadModalProps) {
  const { addPhoto } = useDarkroomVault()
  const { celebrate } = usePet()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [date, setDate] = useState(todayLocalIso)
  const [caption, setCaption] = useState('')
  const [dragging, setDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setDate(todayLocalIso())
    setCaption('')
    setFile(null)
    setError(null)
    setSubmitting(false)
    setPreviewUrl((prev) => {
      if (prev && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(prev)
      return ''
    })
  }, [open])

  useEffect(() => {
    return () => {
      if (previewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  if (!open || typeof document === 'undefined') return null

  const pickFile = (next: File | undefined) => {
    if (!next) return
    setFile(next)
    setError(null)
    if (previewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(previewUrl)
    if (typeof URL.createObjectURL === 'function') {
      setPreviewUrl(URL.createObjectURL(next))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) {
      setError('先选一张照片呀')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const prepared = await preparePhotoUpload(file)
      const res = await addPhoto({
        caption: caption.trim(),
        date,
        full: prepared.full,
        thumb: prepared.thumb,
        width: prepared.width,
        height: prepared.height,
      })
      if (!res.ok) {
        setError(
          res.reason === 'date'
            ? copy.darkroom.badDate
            : res.reason === 'locked'
              ? '正在同步或尚未校验，请稍等片刻'
              : copy.darkroom.saveFailed,
        )
        setSubmitting(false)
        return
      }
      celebrate('又多了一张发光的回忆 ✦')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.darkroom.saveFailed)
      setSubmitting(false)
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="收入新照片"
      data-testid="photo-upload-modal"
      onClick={() => !submitting && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
        className="sg-card sg-animate-in max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[26px] p-6 sm:p-7"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg tracking-[0.12em] text-[var(--sg-ink)]">收入一张新照片</h2>
            <p className="mt-1 text-xs text-[var(--sg-ink-faint)]">自动压缩后加密存入两人的相册</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="关闭上传弹窗"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--sg-ink-faint)] hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]"
          >
            ✕
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          aria-label="选择照片文件"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0])}
        />

        {/* Dropzone / Art Print Preview */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            pickFile(e.dataTransfer.files?.[0])
          }}
          className={`mt-5 flex min-h-[176px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed p-4 text-center transition-colors ${
            dragging
              ? 'border-[var(--sg-rose)] bg-[var(--sg-rose-soft)]'
              : 'border-[var(--sg-line-strong)] bg-[var(--sg-bg-soft)]/70 hover:border-[var(--sg-rose)]'
          }`}
        >
          {file ? (
            <div className="w-full max-w-[240px] rounded-xl bg-[var(--sg-surface-solid)] p-2.5 shadow-sm ring-1 ring-[var(--sg-line)]">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="照片预览"
                  className="max-h-40 w-full rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-24 items-center justify-center rounded-lg bg-[var(--sg-bg-soft)] text-xs text-[var(--sg-ink-soft)]">
                  已选中：{file.name}
                </div>
              )}
              <div className="mt-2 flex items-center justify-between gap-2 px-1 text-[11px] text-[var(--sg-ink-soft)]">
                <span className="truncate">{caption.trim() || file.name}</span>
                <span className="shrink-0 font-[var(--font-mono)] text-[var(--sg-rose)]">
                  {date.replace(/-/g, '.')}
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sg-surface-solid)] text-lg text-[var(--sg-rose)] shadow-sm">
                +
              </div>
              <p className="mt-2.5 text-sm text-[var(--sg-ink-soft)]">点击选择，或把照片拖到这里</p>
              <p className="mt-1 text-[11px] text-[var(--sg-ink-faint)]">支持 JPG / PNG / WebP · 自动保留光影与色彩</p>
            </>
          )}
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="sg-photo-date" className="mb-1.5 block text-xs tracking-wider text-[var(--sg-ink-soft)]">
              拍摄日期
            </label>
            <div className="sg-input flex w-full items-center overflow-hidden rounded-xl px-3 py-2">
              <input
                id="sg-photo-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="sg-date-native min-h-[1.5rem] text-sm leading-6"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sg-photo-caption" className="mb-1.5 block text-xs tracking-wider text-[var(--sg-ink-soft)]">
              写一句当时的小心事（选填）
            </label>
            <textarea
              id="sg-photo-caption"
              maxLength={300}
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="那天的风、晚霞，或者一句悄悄话…"
              className="sg-input block w-full resize-none rounded-xl px-3 py-2 text-sm leading-relaxed"
            />
          </div>
        </div>

        {error && <p role="alert" className="mt-3 text-xs text-[var(--sg-rose)]">{error}</p>}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="sg-btn-ghost cursor-pointer rounded-full px-5 py-2 text-xs tracking-widest"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="sg-btn-primary cursor-pointer rounded-full px-6 py-2 text-xs tracking-widest"
          >
            {submitting ? '正在珍藏…' : '收进相册'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
