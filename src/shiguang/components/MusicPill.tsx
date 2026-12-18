import { useEffect, useRef, useState } from 'react'
import { useTheme } from '../theme'
import { AMBIENT_TRACKS, useAmbientMixer } from '../ambientAudio'
import { PLAYLIST, type PianoPlayer } from '../music'

export function MusicPill({ player }: { player: PianoPlayer }) {
  const { auto, setAuto, sky, seasonal, setSeasonal, season } = useTheme()
  const mixer = useAmbientMixer()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onOutside = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    window.addEventListener('pointerdown', onOutside)
    return () => window.removeEventListener('pointerdown', onOutside)
  }, [open])

  return (
    <div ref={rootRef} className="relative min-w-0">
      <div
        data-testid="music-pill"
        className="sg-glass flex min-w-0 max-w-full items-center gap-0.5 rounded-full px-1 py-0.5 text-[11px] text-[var(--sg-ink)] sm:gap-1 sm:py-1 sm:pl-1.5 sm:pr-1.5 sm:text-xs"
      >
        <button
          type="button"
          onClick={player.toggle}
          aria-label={player.playing ? '暂停钢琴曲' : '播放钢琴曲'}
          aria-pressed={player.playing}
          title={`${player.playing ? '暂停' : '播放'} · ${player.track.title}`}
          className={`flex h-6 w-6 min-w-0 cursor-pointer items-center justify-center gap-0 rounded-full px-0 transition-colors min-[360px]:h-7 min-[360px]:w-auto min-[360px]:gap-1 min-[360px]:px-1 min-[390px]:px-1.5 sm:gap-1.5 sm:px-2.5 ${
            player.playing
              ? 'bg-[var(--sg-rose-soft)] text-[var(--sg-rose)]'
              : 'text-[var(--sg-ink-soft)] hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]'
          }`}
        >
          {player.playing ? (
            <span className="inline-flex h-3 shrink-0 items-end gap-[2px]" aria-hidden="true">
              <i className="sg-motion-loop block h-3 w-[2px] rounded-full bg-current" style={{ animation: 'sg-eq 0.9s ease-in-out infinite' }} />
              <i className="sg-motion-loop block h-3 w-[2px] rounded-full bg-current" style={{ animation: 'sg-eq 0.9s ease-in-out -0.35s infinite' }} />
              <i className="sg-motion-loop block h-3 w-[2px] rounded-full bg-current" style={{ animation: 'sg-eq 0.9s ease-in-out -0.65s infinite' }} />
            </span>
          ) : (
            <svg viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3 shrink-0" aria-hidden="true">
              <path d="M4.5 3.2v9.6l8-4.8-8-4.8Z" />
            </svg>
          )}
          <span className="hidden min-w-0 max-w-[78px] truncate tracking-normal min-[360px]:block sm:tracking-wide">
            {player.track.shortTitle}
          </span>
        </button>

        <button
          type="button"
          onClick={player.next}
          aria-label="下一首钢琴曲"
          title={`下一首 · ${player.track.title}`}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--sg-ink-faint)] transition-colors hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3" aria-hidden="true">
            <path d="M3.5 3.5v9l6-4.5-6-4.5Zm7 0v9h1.5v-9H10.5Z" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="环境音混音台"
          aria-expanded={open}
          title="昼夜与四季背景 · 钢琴与环境音"
          className={`relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
            open || mixer.activeCount > 0
              ? 'bg-[var(--sg-gold-soft)] text-[var(--sg-gold)]'
              : 'text-[var(--sg-ink-faint)] hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]'
          }`}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-3.5 w-3.5" aria-hidden="true">
            <path d="M3 4.5h10M3 8h10M3 11.5h10" strokeLinecap="round" />
            <circle cx="6" cy="4.5" r="1.2" fill="currentColor" />
            <circle cx="10.5" cy="8" r="1.2" fill="currentColor" />
            <circle cx="7.5" cy="11.5" r="1.2" fill="currentColor" />
          </svg>
          {mixer.activeCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[var(--sg-rose)]"
            />
          )}
        </button>
      </div>

      {open && (
        <div
          data-testid="ambient-mixer-panel"
          style={{ background: 'var(--sg-surface-solid)' }}
          className="sg-glass sg-animate-in fixed max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain right-4 top-16 z-30 w-[calc(100vw-2rem)] max-w-[300px] rounded-2xl p-4 text-xs text-[var(--sg-ink)] sm:absolute sm:right-0 sm:top-full sm:mt-2.5 sm:w-[292px]"
        >
          <div className="mb-3 space-y-2 border-b border-[var(--sg-line)] pb-3">
            <p className="mb-2 font-medium tracking-wider">昼夜与四季</p>
            <label className="flex cursor-pointer items-center justify-between gap-2">
              跟随本机时间 · {{ morning: '清晨', noon: '晴昼', dusk: '黄昏', evening: '夜晚' }[sky]}
              <input type="checkbox" aria-label="跟随本机时间" checked={auto} onChange={e => setAuto(e.target.checked)} />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2">
              四季背景 · {season}季
              <input type="checkbox" aria-label="四季背景" checked={seasonal} onChange={e => setSeasonal(e.target.checked)} />
            </label>
            {auto && <p className="text-[var(--sg-ink-soft)]">手动切换昼夜会关闭自动跟随。</p>}
          </div>
          {/* Piano selector + volume */}
          <div className="border-b border-[var(--sg-line)] pb-3">
            <div className="flex items-center justify-between">
              <span className="font-medium tracking-wider text-[var(--sg-ink)]">钢琴背景乐</span>
              <span className="font-[var(--font-mono)] text-[10px] text-[var(--sg-ink-faint)]">
                {Math.round(player.volume * 100)}%
              </span>
            </div>

            <div className="mt-2 flex flex-wrap gap-1">
              {PLAYLIST.map((track, idx) => {
                const selected = idx === player.trackIndex
                return (
                  <button
                    key={track.src}
                    type="button"
                    onClick={() => player.select(idx)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                      selected
                        ? 'bg-[var(--sg-rose)] text-[#fffaf5]'
                        : 'bg-[var(--sg-bg-soft)] text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
                    }`}
                  >
                    {track.shortTitle}
                  </button>
                )
              })}
            </div>

            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={player.volume}
              aria-label="钢琴音量"
              onChange={(e) => player.setVolume(Number(e.target.value))}
              className="mt-2.5 h-1 w-full cursor-pointer accent-[var(--sg-rose)]"
            />
          </div>

          {/* Ambient soundscape mixer */}
          <div className="mt-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium tracking-wider text-[var(--sg-ink)]">环境声景叠加</span>
              {mixer.activeCount > 0 && (
                <button
                  type="button"
                  onClick={mixer.stopAll}
                  className="cursor-pointer text-[11px] text-[var(--sg-rose)] hover:underline"
                >
                  全部关闭
                </button>
              )}
            </div>

            {AMBIENT_TRACKS.map((track) => {
              const isOn = mixer.active[track.id]
              const vol = mixer.volumes[track.id]
              return (
                <div key={track.id} className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-pressed={isOn}
                    onClick={() => mixer.toggle(track.id)}
                    className={`flex min-w-[74px] cursor-pointer items-center justify-between rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                      isOn
                        ? 'border-[var(--sg-gold)] bg-[var(--sg-gold-soft)] text-[var(--sg-ink)]'
                        : 'border-[var(--sg-line)] bg-[var(--sg-surface-solid)] text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
                    }`}
                  >
                    <span>{track.label}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${isOn ? 'bg-[var(--sg-rose)]' : 'bg-[var(--sg-line-strong)]'}`} />
                  </button>

                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={vol}
                    aria-label={`${track.label}音量`}
                    onChange={(e) => mixer.setVolume(track.id, Number(e.target.value))}
                    className="h-1 flex-1 cursor-pointer accent-[var(--sg-gold)]"
                  />
                </div>
              )
            })}
          </div>

          {/* Presets */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--sg-line)] pt-2.5">
            <button
              type="button"
              onClick={() => {
                mixer.applyPreset('rainy-piano')
                if (!player.playing) player.toggle()
              }}
              className="cursor-pointer rounded-full bg-[var(--sg-bg-soft)] px-2.5 py-1 text-[11px] text-[var(--sg-ink-soft)] hover:text-[var(--sg-rose)]"
            >
              雨夜听琴
            </button>
            <button
              type="button"
              onClick={() => mixer.applyPreset('ocean-breeze')}
              className="cursor-pointer rounded-full bg-[var(--sg-bg-soft)] px-2.5 py-1 text-[11px] text-[var(--sg-ink-soft)] hover:text-[var(--sg-rose)]"
            >
              海边微风
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
