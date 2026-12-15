import type { PianoPlayer } from '../music'

export function MusicPill({ player }: { player: PianoPlayer }) {
  return (
    <div
      data-testid="music-pill"
      className="sg-glass flex items-center gap-1 rounded-full py-1 pl-1.5 pr-2 text-xs text-[var(--sg-ink)]"
    >
      <button
        type="button"
        onClick={player.toggle}
        aria-label={player.playing ? '暂停钢琴曲' : '播放钢琴曲'}
        aria-pressed={player.playing}
        className={`flex h-7 items-center gap-1.5 rounded-full px-2.5 transition-colors cursor-pointer ${
          player.playing
            ? 'bg-[var(--sg-rose-soft)] text-[var(--sg-rose)]'
            : 'text-[var(--sg-ink-soft)] hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]'
        }`}
      >
        {player.playing ? (
          <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
            <i className="sg-motion-loop block h-3 w-[2px] rounded-full bg-current" style={{ animation: 'sg-eq 0.9s ease-in-out infinite' }} />
            <i className="sg-motion-loop block h-3 w-[2px] rounded-full bg-current" style={{ animation: 'sg-eq 0.9s ease-in-out -0.35s infinite' }} />
            <i className="sg-motion-loop block h-3 w-[2px] rounded-full bg-current" style={{ animation: 'sg-eq 0.9s ease-in-out -0.65s infinite' }} />
          </span>
        ) : (
          <svg viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3" aria-hidden="true">
            <path d="M4.5 3.2v9.6l8-4.8-8-4.8Z" />
          </svg>
        )}
        <span className="max-w-[78px] truncate tracking-wide">{player.track.shortTitle}</span>
      </button>

      <button
        type="button"
        onClick={player.next}
        aria-label="下一首钢琴曲"
        title={`下一首 · ${player.track.title}`}
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--sg-ink-faint)] transition-colors hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]"
      >
        <svg viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3" aria-hidden="true">
          <path d="M3.5 3.5v9l6-4.5-6-4.5Zm7 0v9h1.5v-9H10.5Z" />
        </svg>
      </button>
    </div>
  )
}
