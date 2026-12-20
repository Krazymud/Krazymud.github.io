import { useEffect, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PartnerRole, QnaEntry } from '../../vault/types'
import { pickQuestionForDate, type DailyQuestion } from '../lib/dailyQuestions'
import { previousRounds, questionKey, roundId } from '../lib/qnaHistory'
import { formatDisplayDate, todayLocalIso } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'
import { Favorite } from '../connection/Favorite'

export function QnaView() {
  const { qna, saveQnaAnswer, canEdit } = useDarkroomVault()
  const { celebrate, role, setRole, pendingQuestionId, clearPendingQuestion } = usePet()

  const today = todayLocalIso()
  const [offset, setOffset] = useState(0)
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(pendingQuestionId)
  const [topic, setTopic] = useState<DailyQuestion | null>(null)
  const [custom, setCustom] = useState<string | null>(null)
  const [year, setYear] = useState('')
  const [limit, setLimit] = useState(12)
  const [draft, setDraft] = useState('')
  const [editingSelf, setEditingSelf] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const resetDraft = () => {
    setEditingSelf(false)
    setDraft('')
    setError(null)
  }

  useEffect(resetDraft, [role])
  useEffect(() => {
    if (!pendingQuestionId) return
    setSelectedQuestionId(pendingQuestionId)
    clearPendingQuestion()
    resetDraft()
  }, [pendingQuestionId, clearPendingQuestion])

  function choose(id: string | null, next: DailyQuestion | null = null) {
    resetDraft()
    setCustom(null)
    setSelectedQuestionId(id)
    setTopic(next)
  }

  const daily = topic ?? pickQuestionForDate(today, offset)
  const selectedFromHistory = selectedQuestionId
    ? qna.find((item) => item.id === selectedQuestionId)
    : undefined

  const activeQuestion = selectedFromHistory
    ? { id: selectedFromHistory.id, prompt: selectedFromHistory.question, category: '问答年鉴' }
    : { ...daily, id: roundId(qna, daily.id, today) }

  const activeEntry: QnaEntry | undefined = qna.find((item) => item.id === activeQuestion.id)
  const selfAnswer = activeEntry?.[role]?.text?.trim() || ''
  const otherRole: PartnerRole = role === 'girl' ? 'boy' : 'girl'
  const otherAnswer = activeEntry?.[otherRole]?.text?.trim() || ''
  const bothAnswered = Boolean(selfAnswer && otherAnswer)
  const earlier = previousRounds(qna, activeQuestion.id, activeEntry?.date ?? today)
  const todaysId = activeEntry && activeEntry.date < today ? roundId(qna, activeEntry.id, today) : null
  const years = [...new Set(qna.map(entry => entry.date.slice(0, 4)))].sort().reverse()
  const archive = year ? qna.filter(entry => entry.date.startsWith(year)) : qna
  const pendingFromPartner = qna.find((item) =>
    Boolean(item[otherRole]?.text?.trim() && !item[role]?.text?.trim()),
  )

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canEdit || saving) return
    if (!draft.trim()) {
      setError('先写下一句你想说的话呀')
      return
    }
    setSaving(true)
    setError(null)
    const res = await saveQnaAnswer({
      id: activeQuestion.id,
      question: activeQuestion.prompt,
      date: activeEntry?.date ?? today,
      role,
      text: draft,
    })
    setSaving(false)
    if (!res.ok) {
      setError(res.reason === 'locked' ? '正在同步或尚未校验，请稍等再试' : '保存失败，请稍后重试')
      return
    }
    setSelectedQuestionId(activeQuestion.id)
    setEditingSelf(false)
    setDraft('')
    if (otherAnswer) {
      celebrate('两人的回答同时揭晓啦 ♥')
    } else {
      celebrate('回答已悄悄封存，等另一半来拆封 ✦')
    }
  }

  const roleLabel = role === 'girl' ? '女生视角' : '男生视角'
  const otherLabel = otherRole === 'girl' ? '她' : '他'

  const revealedCount = qna.filter((e) => Boolean(e.girl?.text?.trim() && e.boy?.text?.trim())).length

  return (
    <section data-testid="qna-view" className="sg-animate-in mx-auto max-w-4xl px-4 pb-32 pt-6 [overflow-wrap:anywhere] sm:px-6 md:pb-16">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--sg-line)] pb-6">
        <div>
          <p className="font-[var(--font-latin)] text-xs tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
            Questions For Two
          </p>
          <h1 className="mt-1.5 text-2xl font-normal tracking-[0.12em] text-[var(--sg-ink)] sm:text-3xl">
            每日一问
          </h1>
          <p className="mt-1.5 text-sm text-[var(--sg-ink-soft)]">
            {revealedCount > 0
              ? `已一起解锁 ${revealedCount} 篇双人问答年鉴 · 双方写完同步揭晓`
              : '各自悄悄写下答案，两人写完后一同揭晓心意'}
          </p>
        </div>

        {/* Identity switcher */}
        <div
          role="group"
          aria-label="切换回答视角"
          className="inline-flex items-center rounded-full border border-[var(--sg-line)] bg-[var(--sg-surface)] p-1"
        >
          <button
            type="button"
            aria-pressed={role === 'girl'}
            onClick={() => setRole('girl')}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs tracking-wider transition-colors ${
              role === 'girl'
                ? 'bg-[var(--sg-rose)] text-[#fffaf5] shadow-xs'
                : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
            }`}
          >
            我是女生
          </button>
          <button
            type="button"
            aria-pressed={role === 'boy'}
            onClick={() => setRole('boy')}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs tracking-wider transition-colors ${
              role === 'boy'
                ? 'bg-[var(--sg-gold)] text-[#fffaf5] shadow-xs'
                : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
            }`}
          >
            我是男生
          </button>
        </div>
      </div>

      {/* Today's Question Card */}
      {pendingFromPartner && pendingFromPartner.id !== activeQuestion.id && (
        <div
          data-testid="qna-partner-pending-banner"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--sg-gold)]/35 bg-[var(--sg-gold-soft)]/60 px-4 py-2.5 text-xs text-[var(--sg-gold)]"
        >
          <span>✦ {otherLabel}已写下一道问答等你揭晓</span>
          <button
            type="button"
            onClick={() => choose(pendingFromPartner.id)}
            className="cursor-pointer rounded-full border border-[var(--sg-gold)]/45 bg-[var(--sg-surface-solid)] px-3 py-1 text-[11px] font-medium text-[var(--sg-gold)] transition-colors hover:bg-[var(--sg-gold)] hover:text-[#fffaf5]"
          >
            前往回应 →
          </button>
        </div>
      )}

      <div
        data-testid="qna-today-card"
        className="sg-card relative overflow-hidden rounded-[28px] p-6 sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-[var(--sg-rose-soft)] opacity-70 blur-3xl"
        />

        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--sg-rose-soft)] px-3 py-1 text-[11px] font-medium tracking-wider text-[var(--sg-rose)]">
              ✦ {activeQuestion.category}
            </span>
            <span className="font-[var(--font-mono)] text-[11px] tracking-wider text-[var(--sg-ink-faint)]">
              {formatDisplayDate(activeEntry?.date ?? today)} · {roleLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(selectedQuestionId || offset || topic) ? (
              <button
                type="button"
                onClick={() => {
                  choose(null)
                  setOffset(0)
                }}
                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] text-[var(--sg-ink-soft)] hover:text-[var(--sg-rose)]"
              >
                回到今日题目
              </button>
            ) : null}
            <button
              type="button"
              className="cursor-pointer rounded-full px-2 py-1 text-xs text-[var(--sg-rose)]"
              aria-expanded={custom !== null}
              onClick={() => setCustom(custom === null ? '' : null)}
            >
              自己出题
            </button>
            <button
              type="button"
              onClick={() => {
                choose(null)
                setOffset((n) => n + 1)
              }}
              className="sg-btn-ghost cursor-pointer rounded-full px-3.5 py-1 text-xs tracking-wider"
            >
              换一题
            </button>
          </div>
        </div>

        {custom !== null && (
          <form
              className="relative mt-4 flex flex-wrap gap-2"
            onSubmit={e => {
              e.preventDefault()
              if (custom.trim()) choose(null, { id: 'custom-' + crypto.randomUUID(), prompt: custom.trim(), category: '自选题' })
            }}
          >
            <input
              aria-label="我的问题"
                className="sg-input min-w-0 flex-1 rounded-xl px-3 py-2 text-base sm:text-sm"
              placeholder="想问对方什么？"
              value={custom}
              maxLength={120}
              onChange={e => setCustom(e.target.value)}
            />
            <button disabled={!custom.trim()} type="submit" className="sg-btn-primary rounded-full px-4 py-2 text-xs">用这道题</button>
          </form>
        )}
        <h2 className="relative mt-4 text-lg leading-relaxed tracking-wide text-[var(--sg-ink)] [overflow-wrap:anywhere] sm:text-xl">
          {activeQuestion.prompt}
        </h2>
        {activeEntry && activeEntry.date < today && (
          <button
            type="button"
            className="sg-btn-ghost mt-3 cursor-pointer rounded-full px-3 py-1.5 text-xs"
            onClick={() => choose(null, { id: questionKey(activeEntry.id), prompt: activeEntry.question, category: '同题再答' })}
          >
            {qna.some(e => e.id === todaysId) ? '查看今天的回答' : '今天再答一次'}
          </button>
        )}
        {earlier.length > 0 && !bothAnswered && (
          <p className="mt-2 text-xs text-[var(--sg-ink-soft)]">这道题曾一起答过。两人写完，就能对照从前的答案。</p>
        )}

        {/* Mutual reveal state or answer form */}
        {bothAnswered && !editingSelf ? (
          <div data-testid="qna-revealed" className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--sg-rose)]/25 bg-[var(--sg-rose-soft)]/45 p-4">
                <p className="text-[11px] font-medium tracking-wider text-[var(--sg-rose)]">女生的回答 ♥</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--sg-ink)]">
                  {activeEntry?.girl?.text}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--sg-gold)]/25 bg-[var(--sg-gold-soft)]/45 p-4">
                <p className="text-[11px] font-medium tracking-wider text-[var(--sg-gold)]">男生的回答 ✦</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--sg-ink)]">
                  {activeEntry?.boy?.text}
                </p>
              </div>
            </div>

            {earlier.length > 0 && (
              <details data-testid="qna-comparison" className="rounded-2xl bg-[var(--sg-bg-soft)] p-4 text-sm text-[var(--sg-ink-soft)]">
                <summary className="cursor-pointer text-[var(--sg-rose)]">同题回望 · 看看从前的我们（{earlier.length}）</summary>
                {earlier.map(entry => (
                  <div key={entry.id} className="mt-4 space-y-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                    <p className="text-xs text-[var(--sg-gold)]">{formatDisplayDate(entry.date)}</p>
                    <p>女生 · {entry.girl?.text}</p>
                    <p>男生 · {entry.boy?.text}</p>
                  </div>
                ))}
              </details>
            )}
            {canEdit && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(selfAnswer)
                    setEditingSelf(true)
                  }}
                  className="sg-btn-ghost cursor-pointer rounded-full px-4 py-1.5 text-xs tracking-wider"
                >
                  修改我的回答
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {selfAnswer && !editingSelf ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--sg-ink-soft)]">我的回答</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(selfAnswer)
                          setEditingSelf(true)
                        }}
                        className="cursor-pointer text-[11px] text-[var(--sg-rose)] hover:underline"
                      >
                        修改
                      </button>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--sg-ink)]">
                    {selfAnswer}
                  </p>
                </div>

                <div
                  data-testid="qna-waiting-partner"
                  className="rounded-2xl border border-dashed border-[var(--sg-line-strong)] bg-[var(--sg-surface)] px-4 py-4 text-center text-xs text-[var(--sg-ink-soft)]"
                >
                  等另一半（{otherLabel}）也写下回答，就会同时揭晓彼此的心意 ✦
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSave(e)} className="scroll-mt-24 scroll-mb-28 space-y-3">
                {otherAnswer && !selfAnswer && (
                  <p className="rounded-xl bg-[var(--sg-gold-soft)]/60 px-3.5 py-2 text-xs text-[var(--sg-gold)]">
                    ✦ {otherLabel}已经写好回答啦，写下你的回答就能立刻共同揭晓！
                  </p>
                )}

                <textarea
                  rows={3}
                  maxLength={600}
                  value={draft}
                  disabled={!canEdit || saving}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    setError(null)
                  }}
                  aria-label="我的问答回答"
                  placeholder={`以「${role === 'girl' ? '女生' : '男生'}」身份悄悄写下回答…`}
                  onFocus={e => e.currentTarget.closest('form')?.scrollIntoView?.({ block: 'nearest' })}
                  className="sg-input block w-full resize-none rounded-2xl px-4 py-3 text-base leading-relaxed sm:text-sm"
                />

                {error && <p role="alert" className="text-xs text-[var(--sg-rose)]">{error}</p>}

                <div className="flex items-center justify-end gap-2">
                  {editingSelf && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSelf(false)
                        setDraft('')
                      }}
                      className="sg-btn-ghost cursor-pointer rounded-full px-4 py-2 text-xs"
                    >
                      取消
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!canEdit || saving}
                    className="sg-btn-primary scroll-mb-28 cursor-pointer rounded-full px-5 py-2 text-xs tracking-[0.14em]"
                  >
                    {saving ? '正在封存…' : '封存我的回答'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Yearbook Archive */}
      {qna.length > 0 && (
        <div className="mt-10">
          <div className="mb-4 flex items-center gap-3">
            <span className="font-[var(--font-mono)] text-xs tracking-[0.2em] text-[var(--sg-ink-soft)]">
              问答年鉴
            </span>
            <span className="h-px flex-1 bg-[var(--sg-line)]" />
            <span className="font-[var(--font-mono)] text-[11px] text-[var(--sg-ink-faint)]">
              {archive.length} 篇
            </span>
            {years.length > 1 && (
              <select className="sg-input rounded-xl px-2 py-1 text-xs" aria-label="问答年份" value={year}
                onChange={e => { setYear(e.target.value); setLimit(12) }}>
                <option value="">全部年份</option>
                {years.map(y => <option key={y} value={y}>{y} 年</option>)}
              </select>
            )}
          </div>

          <div className="space-y-4">
            {archive.slice(0, limit).map((item) => {
              const girlText = item.girl?.text?.trim() || ''
              const boyText = item.boy?.text?.trim() || ''
              const unlocked = Boolean(girlText && boyText)
              return (
                <div key={item.id} className="sg-card rounded-2xl p-5 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-[var(--font-mono)] text-[11px] text-[var(--sg-gold)]">
                      {formatDisplayDate(item.date)}
                    </span>
                      {unlocked && <Favorite id={'qna/' + item.id} label="问答" />}
                    <button
                      type="button"
                      onClick={() => {
                        choose(item.id)
                        if (typeof window.scrollTo === 'function') {
                          window.scrollTo({ top: 0, behavior: 'smooth' })
                        }
                      }}
                      className="cursor-pointer text-[11px] text-[var(--sg-ink-soft)] hover:text-[var(--sg-rose)]"
                    >
                      {unlocked ? '重温 / 修改' : item[role]?.text ? '查看我的回答' : '去写回答 →'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-sm font-medium tracking-wide text-[var(--sg-ink)]">
                    {item.question}
                  </p>

                  {unlocked ? (
                    <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--sg-line)] pt-3 text-xs sm:grid-cols-2">
                      <div>
                        <span className="text-[11px] text-[var(--sg-rose)]">女生</span>
                        <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--sg-ink-soft)]">
                          {girlText}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-[var(--sg-gold)]">男生</span>
                        <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--sg-ink-soft)]">
                          {boyText}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--sg-ink-faint)]">
                      {girlText ? '女生已回答 · 等待男生写完一同揭晓 ✦' : '男生已回答 · 等待女生写完一同揭晓 ✦'}
                    </p>
                  )}
                </div>
              )
            })}
            {archive.length > limit && (
              <button className="sg-btn-ghost mx-auto block rounded-full px-4 py-2 text-xs" onClick={() => setLimit(n => n + 12)}>
                翻看更早的问答
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
