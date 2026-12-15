import { useEffect, useState } from 'react'
import { copy } from '../../config/copy'
import { MiniPixelCouple } from '../../shiguang/pet/PixelCouplePet'

interface UnlockPanelProps {
  canRemember: boolean
  notice?: string
  onUnlock: (passphrase: string, remember: boolean) => Promise<boolean>
}

export function UnlockPanel({ canRemember, notice, onUnlock }: UnlockPanelProps) {
  const [passphrase, setPassphrase] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [message, setMessage] = useState<string | null>(() => notice ?? null)

  useEffect(() => {
    if (notice) setMessage(notice)
  }, [notice])

  async function submit() {
    if (busy) return
    if (passphrase.trim() === '') {
      setMessage('先输入口令')
      return
    }
    setBusy(true)
    setMessage(null)
    let ok: boolean
    try {
      ok = await onUnlock(passphrase, canRemember)
    } catch {
      setBusy(false)
      setMessage('出了点问题，请再试一次')
      return
    }
    if (ok) return
    setBusy(false)
    setMessage('口令不对')
    setShaking(true)
  }

  return (
    <div
      data-testid="shiguang-unlock"
      className="relative z-10 flex min-h-dvh flex-col items-center justify-center px-5 py-10"
    >
      <form
        role="dialog"
        aria-labelledby="unlock-title"
        data-testid="unlock-panel"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        onAnimationEnd={() => setShaking(false)}
        className={`sg-glass sg-animate-in relative w-full max-w-[384px] rounded-[28px] px-7 pb-8 pt-9 ${
          shaking ? 'motion-safe:animate-vault-shake' : ''
        }`}
      >
        <div className="flex flex-col items-center text-center">
          {/* Warm sunlit botanical halo emblem */}
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sg-gold-soft)] text-[var(--sg-rose)]">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.35" className="h-6 w-6" aria-hidden="true">
              <circle cx="16" cy="16" r="5.5" fill="currentColor" fillOpacity="0.16" />
              <path d="M16 4v3.2M16 24.8V28M4 16h3.2M24.8 16H28M7.5 7.5l2.2 2.2M22.3 22.3l2.2 2.2M24.5 7.5l-2.2 2.2M9.7 22.3l-2.2 2.2" strokeLinecap="round" />
            </svg>
          </div>

          <h1 className="mt-4 text-2xl font-normal tracking-[0.34em] text-[var(--sg-ink)]">
            拾 光
          </h1>
          <p className="mt-1 font-[var(--font-latin)] text-[11px] tracking-[0.26em] text-[var(--sg-ink-faint)] uppercase">
            Shiguang · For Two
          </p>

          <p className="mt-2.5 text-xs tracking-[0.12em] text-[var(--sg-ink-soft)]">
            {copy.darkroom.tagline}
          </p>

          <div className="my-5 h-px w-12 bg-[var(--sg-line-strong)]" />

          <p
            id="unlock-title"
            className="text-[13px] tracking-[0.14em] text-[var(--sg-ink-soft)]"
          >
            请输入口令
          </p>
        </div>

        <div className="relative mt-4">
          <input
            type={revealed ? 'text' : 'password'}
            aria-label={copy.darkroom.passphraseLabel}
            autoComplete="off"
            value={passphrase}
            disabled={busy}
            onChange={(event) => {
              setPassphrase(event.target.value)
              setMessage(null)
            }}
            placeholder="······"
            className="sg-input block w-full rounded-2xl px-10 py-3 text-center font-[var(--font-mono)] text-base tracking-[0.14em]"
          />
          <button
            type="button"
            aria-label={revealed ? '隐藏口令' : '显示口令'}
            aria-pressed={revealed}
            onClick={() => setRevealed((v) => !v)}
            className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--sg-ink-faint)] transition-colors hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]"
          >
            {revealed ? (
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-4 w-4">
                <path d="M3 3l14 14" strokeLinecap="round" />
                <path d="M8.5 8.7a2 2 0 0 0 2.8 2.8" strokeLinecap="round" />
                <path d="M5.4 6.6C3.9 7.7 2.8 9.1 2.2 10c1.4 2.4 4.3 4.5 7.8 4.5 1.3 0 2.6-.3 3.7-.8" strokeLinecap="round" />
                <path d="M12.2 5.8c2.4.7 4.4 2.3 5.6 4.2-.6 1-1.4 1.9-2.4 2.7" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-4 w-4">
                <path d="M2.2 10c1.4-2.6 4.3-4.6 7.8-4.6s6.4 2 7.8 4.6c-1.4 2.6-4.3 4.6-7.8 4.6S3.6 12.6 2.2 10Z" />
                <circle cx="10" cy="10" r="2.1" />
              </svg>
            )}
          </button>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="sg-btn-primary mt-5 w-full cursor-pointer rounded-full py-3 text-sm tracking-[0.26em]"
        >
          {busy ? copy.darkroom.unsealing : copy.darkroom.unseal}
        </button>

        {message && (
          <p
            role="alert"
            className="mt-3 text-center text-xs tracking-[0.06em] text-[var(--sg-rose)]"
          >
            {message}
          </p>
        )}

        <div className="mt-6 flex justify-center">
          <MiniPixelCouple className="opacity-90" />
        </div>
      </form>
    </div>
  )
}
