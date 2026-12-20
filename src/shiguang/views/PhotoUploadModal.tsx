import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { AddPhotoInput } from '../../vault/working'
import {
  detectPhotoMeta,
  preparePhotoUpload,
  todayLocalIso,
  type DetectedDateSource,
} from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'

interface PhotoUploadModalProps {
  open: boolean
  onClose: () => void
}

const MAX_BATCH_FILES = 12

interface UploadDraft {
  id: string
  file: File
  previewUrl: string
  date: string
  dateSource: DetectedDateSource | 'manual'
  detectingMeta: boolean
  userEditedDate: boolean
  location: string
  locationSource: 'gps' | 'manual' | 'none'
  userEditedLocation: boolean
  caption: string
}

function dateBadgeLabel(draft: UploadDraft): string | null {
  if (draft.detectingMeta) return '读取 EXIF…'
  if (draft.userEditedDate) return null
  if (draft.dateSource === 'exif') return 'EXIF 自动识别'
  if (draft.dateSource === 'filename') return '文件名识别'
  return null
}

function locationBadgeLabel(draft: UploadDraft): string | null {
  if (draft.detectingMeta || draft.userEditedLocation || !draft.location) return null
  if (draft.locationSource === 'gps') return 'GPS 自动识别'
  return null
}

function looksLikeImage(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true
  return /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name)
}

function revokeUrlSafe(url: string) {
  if (url && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url)
  }
}

export function PhotoUploadModal({ open, onClose }: PhotoUploadModalProps) {
  const { addPhotos } = useDarkroomVault()
  const { role, celebrate } = usePet()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const urlsRef = useRef<Set<string>>(new Set())
  const sessionRef = useRef(0)
  const draftSeqRef = useRef(0)

  const [drafts, setDrafts] = useState<UploadDraft[]>([])
  const [emptyDate, setEmptyDate] = useState(todayLocalIso)
  const [emptyLocation, setEmptyLocation] = useState('')
  const [emptyCaption, setEmptyCaption] = useState('')
  const [dragging, setDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [progressText, setProgressText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const revokeAll = () => {
    urlsRef.current.forEach((url) => revokeUrlSafe(url))
    urlsRef.current.clear()
  }

  useEffect(() => {
    sessionRef.current += 1
    if (!open) {
      revokeAll()
      setDrafts([])
      return
    }
    revokeAll()
    setDrafts([])
    setEmptyDate(todayLocalIso())
    setEmptyLocation('')
    setEmptyCaption('')
    setError(null)
    setSubmitting(false)
    setProgressText(null)
  }, [open])

  useEffect(() => {
    return () => {
      revokeAll()
    }
  }, [])

  if (!open || typeof document === 'undefined') return null

  const addFiles = (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0) return
    const incoming = Array.from(fileList)
    const imageFiles = incoming.filter(looksLikeImage)
    const ignoredCount = incoming.length - imageFiles.length

    if (imageFiles.length === 0) {
      setError('请选择图片文件（JPG / PNG / WebP 等）')
      return
    }

    const available = Math.max(0, MAX_BATCH_FILES - drafts.length)
    if (available === 0) {
      setError(`单次最多同时上传 ${MAX_BATCH_FILES} 张照片`)
      return
    }

    const accepted = imageFiles.slice(0, available)
    const truncated = imageFiles.length > available
    const session = sessionRef.current
    const seedCaption = drafts.length === 0 && accepted.length === 1 ? emptyCaption : ''
    const seedLocation = drafts.length === 0 && accepted.length === 1 ? emptyLocation : ''
    const fallbackDate = drafts.length === 0 && emptyDate ? emptyDate : todayLocalIso()

    const created: UploadDraft[] = accepted.map((file) => {
      const id = `draft-${++draftSeqRef.current}`
      const previewUrl =
        typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : ''
      if (previewUrl) urlsRef.current.add(previewUrl)
      return {
        id,
        file,
        previewUrl,
        date: fallbackDate,
        dateSource: 'today',
        detectingMeta: true,
        userEditedDate: false,
        location: seedLocation,
        locationSource: seedLocation.trim() ? 'manual' : 'none',
        userEditedLocation: Boolean(seedLocation.trim()),
        caption: seedCaption,
      }
    })

    setDrafts((prev) => [...prev, ...created])

    if (truncated || ignoredCount > 0) {
      const parts: string[] = []
      if (truncated) parts.push(`单次最多 ${MAX_BATCH_FILES} 张，已为你保留前 ${accepted.length} 张`)
      if (ignoredCount > 0) parts.push(`已跳过 ${ignoredCount} 个非图片文件`)
      setError(parts.join('；'))
    } else {
      setError(null)
    }

    created.forEach((item) => {
      void detectPhotoMeta(item.file).then((meta) => {
        if (sessionRef.current !== session) return
        setDrafts((prev) =>
          prev.map((d) => {
            if (d.id !== item.id) return d
            return {
              ...d,
              detectingMeta: false,
              ...(d.userEditedDate ? {} : { date: meta.date, dateSource: meta.dateSource }),
              ...(!d.userEditedLocation && meta.location
                ? { location: meta.location, locationSource: meta.locationSource }
                : {}),
            }
          }),
        )
      })
    })
  }

  const removeDraft = (id: string) => {
    setDrafts((prev) => {
      const target = prev.find((d) => d.id === id)
      if (target?.previewUrl) {
        revokeUrlSafe(target.previewUrl)
        urlsRef.current.delete(target.previewUrl)
      }
      return prev.filter((d) => d.id !== id)
    })
    setError(null)
  }

  const clearDrafts = () => {
    revokeAll()
    setDrafts([])
    setError(null)
  }

  const updateDraft = (id: string, patch: Partial<UploadDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)))
  }

  const triggerPicker = () => {
    if (submitting) return
    if (fileInputRef.current) fileInputRef.current.value = ''
    fileInputRef.current?.click()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    if (drafts.length === 0) {
      setError('先选一张照片呀')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const preparedList: AddPhotoInput[] = []
      for (let i = 0; i < drafts.length; i += 1) {
        const draft = drafts[i]
        setProgressText(
          drafts.length > 1
            ? `正在处理第 ${i + 1} / ${drafts.length} 张…`
            : '正在冲洗显影…',
        )
        const prepared = await preparePhotoUpload(draft.file)
        preparedList.push({
          author: role,
          caption: draft.caption.trim(),
          date: draft.date,
          location: draft.location.trim(),
          full: prepared.full,
          thumb: prepared.thumb,
          width: prepared.width,
          height: prepared.height,
        })
      }
      setProgressText('正在加密珍藏…')
      const res = await addPhotos(preparedList)
      if (!res.ok) {
        setError(
          res.reason === 'date'
            ? copy.darkroom.badDate
            : res.reason === 'locked'
              ? '正在同步或尚未校验，请稍等片刻'
              : copy.darkroom.saveFailed,
        )
        setSubmitting(false)
        setProgressText(null)
        return
      }
      celebrate(
        drafts.length > 1
          ? `一次珍藏了 ${drafts.length} 张发光的回忆 ✦`
          : '又多了一张发光的回忆 ✦',
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.darkroom.saveFailed)
      setSubmitting(false)
      setProgressText(null)
    }
  }

  const single = drafts.length === 1 ? drafts[0] : null
  const singleDateBadge = single ? dateBadgeLabel(single) : null
  const singleLocationBadge = single ? locationBadgeLabel(single) : null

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
            <h2 className="text-lg tracking-[0.12em] text-[var(--sg-ink)]">
              {drafts.length > 1 ? `收入 ${drafts.length} 张新照片` : '收入一张新照片'}
            </h2>
            <p className="mt-1 text-xs text-[var(--sg-ink-faint)]">
              自动识别拍摄日期与城市，压缩加密存入相册
            </p>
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
          multiple
          aria-label="选择照片文件"
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />

        {/* Dropzone / Batch List */}
        {drafts.length <= 1 ? (
          <div
            role="button"
            tabIndex={0}
            onClick={triggerPicker}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                triggerPicker()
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
              addFiles(e.dataTransfer.files)
            }}
            className={`mt-5 flex min-h-[176px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed p-4 text-center transition-colors ${
              dragging
                ? 'border-[var(--sg-rose)] bg-[var(--sg-rose-soft)]'
                : 'border-[var(--sg-line-strong)] bg-[var(--sg-bg-soft)]/70 hover:border-[var(--sg-rose)]'
            }`}
          >
            {single ? (
              <div className="w-full max-w-[260px] rounded-xl bg-[var(--sg-surface-solid)] p-2.5 shadow-sm ring-1 ring-[var(--sg-line)]">
                {single.previewUrl ? (
                  <img
                    src={single.previewUrl}
                    alt="照片预览"
                    className="max-h-40 w-full rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-24 items-center justify-center rounded-lg bg-[var(--sg-bg-soft)] text-xs text-[var(--sg-ink-soft)]">
                    已选中：{single.file.name}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between gap-2 px-1 text-[11px] text-[var(--sg-ink-soft)]">
                  <span className="truncate">{single.caption.trim() || single.file.name}</span>
                  <span className="shrink-0 font-[var(--font-mono)] text-[var(--sg-rose)]">
                    {single.location.trim() ? `${single.location.trim()} · ` : ''}
                    {single.date.replace(/-/g, '.')}
                  </span>
                </div>
                <div
                  className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--sg-line)] pt-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={triggerPicker}
                    disabled={submitting}
                    className="cursor-pointer rounded-full bg-[var(--sg-bg-soft)] px-2.5 py-1 text-[11px] text-[var(--sg-ink-soft)] transition-colors hover:text-[var(--sg-rose)]"
                  >
                    + 再加几张
                  </button>
                  <button
                    type="button"
                    onClick={() => removeDraft(single.id)}
                    disabled={submitting}
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] text-[var(--sg-ink-faint)] transition-colors hover:text-[var(--sg-rose)]"
                  >
                    移除
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sg-surface-solid)] text-lg text-[var(--sg-rose)] shadow-sm">
                  +
                </div>
                <p className="mt-2.5 text-sm text-[var(--sg-ink-soft)]">
                  点击选择，或把照片拖到这里
                </p>
                <p className="mt-1 text-[11px] text-[var(--sg-ink-faint)]">
                  支持多选批量上传 · 自动识别日期与城市
                </p>
              </>
            )}
          </div>
        ) : (
          <div
            data-testid="upload-batch-queue"
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              addFiles(e.dataTransfer.files)
            }}
            className={`mt-5 rounded-2xl border p-3 transition-colors ${
              dragging
                ? 'border-[var(--sg-rose)] bg-[var(--sg-rose-soft)]/40'
                : 'border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/50'
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <span className="text-xs font-medium tracking-wider text-[var(--sg-ink)]">
                已选 {drafts.length} 张照片
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={triggerPicker}
                  disabled={submitting || drafts.length >= MAX_BATCH_FILES}
                  className="cursor-pointer rounded-full border border-[var(--sg-line)] bg-[var(--sg-surface-solid)] px-3 py-1 text-[11px] text-[var(--sg-ink-soft)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)] disabled:opacity-45"
                >
                  + 继续添加
                </button>
                <button
                  type="button"
                  onClick={clearDrafts}
                  disabled={submitting}
                  className="cursor-pointer rounded-full px-2 py-1 text-[11px] text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
                >
                  清空
                </button>
              </div>
            </div>

            <div className="max-h-[42vh] space-y-2.5 overflow-y-auto pr-0.5">
              {drafts.map((item, idx) => {
                const dBadge = dateBadgeLabel(item)
                const lBadge = locationBadgeLabel(item)
                return (
                  <div
                    key={item.id}
                    data-testid="upload-batch-item"
                    className="rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-surface-solid)] p-3 shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-14 w-14 shrink-0 rounded-xl object-cover ring-1 ring-[var(--sg-line)]"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--sg-bg-soft)] text-[10px] text-[var(--sg-ink-faint)]">
                          照片
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-[var(--sg-ink-soft)]">
                            {idx + 1}. {item.file.name}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {dBadge && (
                              <span className="rounded-full bg-[var(--sg-gold-soft)] px-2 py-0.5 text-[10px] text-[var(--sg-gold)]">
                                {dBadge}
                              </span>
                            )}
                            {lBadge && (
                              <span className="rounded-full bg-[var(--sg-sage-soft)] px-2 py-0.5 text-[10px] text-[var(--sg-sage)]">
                                GPS
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => removeDraft(item.id)}
                              disabled={submitting}
                              aria-label={`移除 ${item.file.name}`}
                              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-xs text-[var(--sg-ink-faint)] hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-rose)]"
                            >
                              ×
                            </button>
                          </div>
                        </div>

                        <div className="sg-input flex w-full items-center overflow-hidden rounded-xl px-2.5 py-1.5">
                          <input
                            id={idx === 0 ? 'sg-photo-date' : undefined}
                            type="date"
                            aria-label={`第 ${idx + 1} 张拍摄日期`}
                            value={item.date}
                            disabled={submitting}
                            onChange={(e) =>
                              updateDraft(item.id, {
                                date: e.target.value,
                                userEditedDate: true,
                                dateSource: 'manual',
                              })
                            }
                            className="sg-date-native min-h-[1.35rem] text-xs leading-5"
                          />
                        </div>

                        <input
                          type="text"
                          maxLength={60}
                          value={item.location}
                          disabled={submitting}
                          onChange={(e) =>
                            updateDraft(item.id, {
                              location: e.target.value,
                              userEditedLocation: true,
                              locationSource: e.target.value.trim() ? 'manual' : 'none',
                            })
                          }
                          placeholder="拍摄地点（选填，如：深圳、大理）…"
                          aria-label={`第 ${idx + 1} 张拍摄地点`}
                          className="sg-input block w-full rounded-xl px-2.5 py-1.5 text-xs"
                        />

                        <input
                          type="text"
                          maxLength={300}
                          value={item.caption}
                          disabled={submitting}
                          onChange={(e) => updateDraft(item.id, { caption: e.target.value })}
                          placeholder="写一句配文（选填）…"
                          aria-label={`第 ${idx + 1} 张照片配文`}
                          className="sg-input block w-full rounded-xl px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Single-photo metadata controls */}
        {drafts.length <= 1 && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="sg-photo-date"
                    className="block text-xs tracking-wider text-[var(--sg-ink-soft)]"
                  >
                    拍摄日期
                  </label>
                  {singleDateBadge && (
                    <span
                      data-testid="upload-date-badge"
                      className="rounded-full bg-[var(--sg-gold-soft)] px-2 py-0.5 text-[10px] tracking-wide text-[var(--sg-gold)]"
                    >
                      {singleDateBadge}
                    </span>
                  )}
                </div>
                <div className="sg-input flex w-full items-center overflow-hidden rounded-xl px-3 py-2">
                  <input
                    id="sg-photo-date"
                    type="date"
                    value={single ? single.date : emptyDate}
                    disabled={submitting}
                    onChange={(e) => {
                      if (single) {
                        updateDraft(single.id, {
                          date: e.target.value,
                          userEditedDate: true,
                          dateSource: 'manual',
                        })
                      } else {
                        setEmptyDate(e.target.value)
                      }
                    }}
                    className="sg-date-native min-h-[1.5rem] text-sm leading-6"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="sg-photo-location"
                    className="block text-xs tracking-wider text-[var(--sg-ink-soft)]"
                  >
                    拍摄地点（选填）
                  </label>
                  {singleLocationBadge && (
                    <span
                      data-testid="upload-location-badge"
                      className="rounded-full bg-[var(--sg-sage-soft)] px-2 py-0.5 text-[10px] tracking-wide text-[var(--sg-sage)]"
                    >
                      {singleLocationBadge}
                    </span>
                  )}
                </div>
                <input
                  id="sg-photo-location"
                  type="text"
                  maxLength={60}
                  value={single ? single.location : emptyLocation}
                  disabled={submitting}
                  onChange={(e) => {
                    if (single) {
                      updateDraft(single.id, {
                        location: e.target.value,
                        userEditedLocation: true,
                        locationSource: e.target.value.trim() ? 'manual' : 'none',
                      })
                    } else {
                      setEmptyLocation(e.target.value)
                    }
                  }}
                  placeholder="如：深圳、大理、东京…"
                  className="sg-input block w-full rounded-xl px-3 py-2 text-sm leading-6"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sg-photo-caption"
                className="mb-1.5 block text-xs tracking-wider text-[var(--sg-ink-soft)]"
              >
                写一句当时的小心事（选填）
              </label>
              <textarea
                id="sg-photo-caption"
                maxLength={300}
                rows={2}
                value={single ? single.caption : emptyCaption}
                disabled={submitting}
                onChange={(e) => {
                  if (single) {
                    updateDraft(single.id, { caption: e.target.value })
                  } else {
                    setEmptyCaption(e.target.value)
                  }
                }}
                placeholder="那天的风、晚霞，或者一句悄悄话…"
                className="sg-input block w-full resize-none rounded-xl px-3 py-2 text-sm leading-relaxed"
              />
            </div>
          </div>
        )}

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
            {submitting
              ? progressText ?? '正在珍藏…'
              : drafts.length > 1
                ? `收进相册 (${drafts.length})`
                : '收进相册'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
