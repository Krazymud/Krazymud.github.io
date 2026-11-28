import { useState } from 'react'
import { copy } from '../../config/copy'
import { DR_COLORS, DR_FONTS } from '../../darkroom/theme'

interface UnlockPanelProps {
  canRemember: boolean
  onUnlock: (passphrase: string, remember: boolean) => Promise<boolean>
}

export function UnlockPanel({ canRemember, onUnlock }: UnlockPanelProps) {
  const [passphrase, setPassphrase] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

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
      className="fixed inset-0 z-40 flex items-center justify-center px-6 pb-8 pt-16 sm:items-end sm:pb-14"
      style={{
        background:
          'radial-gradient(ellipse at 50% 60%, rgba(7,5,4,0.28) 0%, rgba(7,5,4,0.72) 100%)',
        backdropFilter: 'blur(2px)',
        WebkitBackdropFilter: 'blur(2px)',
      }}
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
        className={`dr-seal-card w-full max-w-[344px] px-7 py-7 ${shaking ? 'motion-safe:animate-vault-shake' : ''}`}
      >
        <div className="flex flex-col items-center text-center">
          <svg
            aria-hidden="true"
            viewBox="-14 -14 28 28"
            className="h-7 w-7 opacity-80"
            style={{ color: DR_COLORS.amber }}
          >
            <circle cx="0" cy="0" r="11.5" fill="none" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
            <circle cx="0" cy="0" r="4.2" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.85" />
            <g stroke="currentColor" strokeWidth="0.9" opacity="0.5">
              <line x1="-1.5" y1="-4.1" x2="6.8" y2="-9.2" />
              <line x1="2.8" y1="-3.2" x2="10.8" y2="1.6" />
              <line x1="4.1" y1="1.1" x2="4.1" y2="10.7" />
              <line x1="1.5" y1="4.1" x2="-6.8" y2="9.2" />
              <line x1="-2.8" y1="3.2" x2="-10.8" y2="-1.6" />
              <line x1="-4.1" y1="-1.1" x2="-4.1" y2="-10.7" />
            </g>
          </svg>
          <p
            className="mt-3 text-lg font-light tracking-[0.28em]"
            style={{ fontFamily: DR_FONTS.display, color: DR_COLORS.cream }}
          >
            暗 房
          </p>
          <p
            className="mt-1 text-[10px] tracking-[0.24em]"
            style={{ fontFamily: DR_FONTS.mono, color: DR_COLORS.creamFaint }}
          >
            A ROLL FOR TWO
          </p>
          <div className="mt-4 h-px w-12" style={{ background: DR_COLORS.border }} />
          <p
            id="unlock-title"
            className="mt-4 text-[13px] tracking-[0.12em]"
            style={{ fontFamily: DR_FONTS.body, color: DR_COLORS.creamSoft }}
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
            className="dr-seal-input block w-full border-0 bg-transparent px-7 py-2.5 text-center text-base tracking-[0.12em] outline-none"
            style={{
              color: DR_COLORS.cream,
              fontFamily: DR_FONTS.mono,
            }}
          />
          <button
            type="button"
            aria-label={revealed ? '隐藏口令' : '显示口令'}
            aria-pressed={revealed}
            onClick={() => setRevealed((v) => !v)}
            className="absolute right-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full opacity-55 transition-opacity hover:opacity-95"
            style={{ color: DR_COLORS.creamSoft }}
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
          className="dr-btn-vermilion mt-6 w-full py-2.5 text-sm tracking-[0.22em] disabled:opacity-60"
          style={{ fontFamily: DR_FONTS.body }}
        >
          {busy ? copy.darkroom.unsealing : '进入'}
        </button>

        {message && (
          <p
            role="alert"
            className="mt-3 text-center text-xs tracking-[0.06em]"
            style={{ fontFamily: DR_FONTS.body, color: DR_COLORS.vermilion }}
          >
            {message}
          </p>
        )}
      </form>
    </div>
  )
}
