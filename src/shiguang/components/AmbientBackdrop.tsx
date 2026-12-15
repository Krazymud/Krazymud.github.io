import { useTheme } from '../theme'

const MOTES = [
  { left: '12%', top: '18%', size: 8, delay: '0s', dur: '11s' },
  { left: '24%', top: '62%', size: 6, delay: '-3s', dur: '13s' },
  { left: '38%', top: '26%', size: 10, delay: '-5s', dur: '15s' },
  { left: '54%', top: '14%', size: 7, delay: '-2s', dur: '12s' },
  { left: '68%', top: '34%', size: 12, delay: '-6s', dur: '14s' },
  { left: '82%', top: '22%', size: 9, delay: '-1s', dur: '10s' },
  { left: '76%', top: '68%', size: 8, delay: '-4s', dur: '16s' },
  { left: '19%', top: '82%', size: 7, delay: '-7s', dur: '13s' },
  { left: '48%', top: '76%', size: 6, delay: '-2.5s', dur: '12s' },
  { left: '89%', top: '52%', size: 7, delay: '-4.5s', dur: '14s' },
]

type SkySlot = 'morning' | 'noon' | 'dusk' | 'evening'

function detectSkySlot(): SkySlot {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 17) return 'noon'
  if (hour >= 17 && hour < 20) return 'dusk'
  return 'evening'
}

export function AmbientBackdrop() {
  const { theme } = useTheme()
  const isNight = theme === 'night'
  const sky = detectSkySlot()

  const primaryGlow = isNight
    ? sky === 'dusk'
      ? 'radial-gradient(circle, rgba(227,132,116,0.18) 0%, rgba(226,178,120,0.1) 46%, transparent 74%)'
      : 'radial-gradient(circle, rgba(226,178,120,0.16) 0%, rgba(227,132,116,0.08) 45%, transparent 74%)'
    : sky === 'morning'
      ? 'radial-gradient(circle, rgba(255,250,236,0.96) 0%, rgba(238,214,174,0.36) 44%, transparent 74%)'
      : sky === 'dusk'
        ? 'radial-gradient(circle, rgba(255,236,214,0.94) 0%, rgba(229,154,126,0.34) 44%, transparent 74%)'
        : 'radial-gradient(circle, rgba(255,244,224,0.95) 0%, rgba(235,202,158,0.34) 44%, transparent 74%)'

  return (
    <div
      aria-hidden="true"
      data-sky={sky}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none transition-opacity duration-700"
    >
      {/* Primary soft window glow */}
      <div
        className="absolute -right-[14%] -top-[18%] h-[78vh] w-[78vw] max-w-[920px] rounded-full blur-3xl transition-all duration-700"
        style={{ background: primaryGlow }}
      />

      {/* Secondary counterweight warmth */}
      <div
        className="absolute -bottom-[20%] -left-[12%] h-[64vh] w-[64vw] max-w-[760px] rounded-full blur-3xl transition-all duration-700"
        style={{
          background: isNight
            ? 'radial-gradient(circle, rgba(130,179,148,0.09) 0%, rgba(227,132,116,0.06) 45%, transparent 72%)'
            : 'radial-gradient(circle, rgba(227,160,145,0.18) 0%, rgba(201,151,91,0.12) 45%, transparent 74%)',
        }}
      />

      {/* Komorebi dappled leaf shadows in Day mode */}
      {!isNight && (
        <svg
          viewBox="0 0 800 600"
          className="sg-motion-loop absolute -right-10 -top-8 h-[72vh] w-[85vw] max-w-[960px] opacity-[0.075] blur-[14px]"
          style={{ animation: 'sg-leaf-sway 16s ease-in-out infinite', transformOrigin: '82% 10%' }}
        >
          <g fill="#4E3B2F">
            <ellipse cx="640" cy="95" rx="92" ry="34" transform="rotate(-24 640 95)" />
            <ellipse cx="520" cy="145" rx="76" ry="26" transform="rotate(-38 520 145)" />
            <ellipse cx="695" cy="215" rx="84" ry="28" transform="rotate(-12 695 215)" />
            <ellipse cx="575" cy="255" rx="68" ry="24" transform="rotate(-32 575 255)" />
            <ellipse cx="445" cy="195" rx="54" ry="19" transform="rotate(-48 445 195)" />
            <ellipse cx="620" cy="340" rx="62" ry="21" transform="rotate(-18 620 340)" />
          </g>
        </svg>
      )}

      {/* Drifting sunlit / candlelight motes */}
      {MOTES.map((m, idx) => (
        <span
          key={idx}
          className="sg-motion-loop absolute rounded-full"
          style={{
            left: m.left,
            top: m.top,
            width: `${m.size}px`,
            height: `${m.size}px`,
            background: isNight
              ? 'radial-gradient(circle, rgba(244,214,174,0.65) 0%, rgba(226,178,120,0) 72%)'
              : 'radial-gradient(circle, rgba(255,248,232,0.95) 0%, rgba(226,178,120,0.22) 50%, transparent 74%)',
            filter: isNight ? 'blur(0.5px)' : 'blur(1px)',
            animation: `sg-mote-drift ${m.dur} ease-in-out ${m.delay} infinite`,
          }}
        />
      ))}
    </div>
  )
}
