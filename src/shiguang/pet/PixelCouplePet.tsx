import { useEffect, useRef, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { useTheme } from '../theme'
import { usePet } from './PetContext'
import {
  PixelBoySprite,
  PixelCup,
  PixelFlower,
  PixelGirlSprite,
  PixelHeart,
  PixelLantern,
  PixelSparkle,
  type PetExpression,
  type PetOutfit,
  type PetPose,
} from './sprites'

type PetMood =
  | 'idle'
  | 'walk'
  | 'cuddle'
  | 'hug'
  | 'flower'
  | 'drink'
  | 'music'
  | 'sleep'
  | 'celebrate'
  | 'carried'

const PET_POS_KEY = 'shiguang.petPos'
const PET_OUTFIT_KEY = 'shiguang.petOutfit'
const OUTFITS: PetOutfit[] = ['default', 'cozy', 'flowers', 'starlight']
const OUTFIT_LABELS: Record<PetOutfit, string> = {
  default: '换回日常穿搭啦 ✦',
  cozy: '换上冬日暖围巾啦 🧣',
  flowers: '戴上春日小花啦 ❀',
  starlight: '点亮星夜小提灯啦 ✦',
}

interface PetPosition {
  x: number
  y: number
}

function clampPetPos(x: number, y: number): PetPosition {
  if (typeof window === 'undefined') return { x, y }
  const maxX = Math.max(12, (window.innerWidth || 1024) - 136)
  const maxY = Math.max(72, (window.innerHeight || 768) - 104)
  return {
    x: Math.round(Math.min(maxX, Math.max(12, x))),
    y: Math.round(Math.min(maxY, Math.max(72, y))),
  }
}

function readSavedPos(): PetPosition | null {
  try {
    const raw = localStorage.getItem(PET_POS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PetPosition>
    if (typeof parsed?.x !== 'number' || typeof parsed?.y !== 'number') return null
    return clampPetPos(parsed.x, parsed.y)
  } catch {
    return null
  }
}

function readSavedOutfit(): PetOutfit {
  try {
    const v = localStorage.getItem(PET_OUTFIT_KEY) as PetOutfit | null
    if (v && OUTFITS.includes(v)) return v
  } catch {
    /* ignore */
  }
  return 'default'
}

/** Static/blinking bespoke mini pixel couple used beside the unlock greeting card. */
export function MiniPixelCouple({ className = '' }: { className?: string }) {
  const [blink, setBlink] = useState(false)

  useEffect(() => {
    const id = window.setInterval(() => {
      setBlink(true)
      window.setTimeout(() => setBlink(false), 180)
    }, 3600)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className={`inline-flex items-end gap-0.5 select-none ${className}`} aria-hidden="true">
      <PixelGirlSprite expression={blink ? 'blink' : 'open'} className="h-14 w-12" />
      <PixelHeart className="mb-5 h-3 w-3.5 opacity-90" />
      <PixelBoySprite expression={blink ? 'blink' : 'open'} className="h-14 w-12" />
    </div>
  )
}

/** Interactive, dressable & draggable pixel couple companion. */
export function PixelCouplePet() {
  const { activeTab, musicPlaying, lightboxOpen, whisper, celebrating, celebrate, requestOpenPhoto } = usePet()
  const { theme } = useTheme()
  const { photos } = useDarkroomVault()

  const [collapsed, setCollapsed] = useState(false)
  const [trayOpen, setTrayOpen] = useState(false)
  const [blink, setBlink] = useState(false)
  const [step, setStep] = useState<0 | 1>(0)
  const [walkOffset, setWalkOffset] = useState(0)
  const [facingLeft, setFacingLeft] = useState(false)
  const [cycleMood, setCycleMood] = useState<'idle' | 'walk' | 'cuddle' | 'sleep'>('cuddle')
  const [outfit, setOutfit] = useState<PetOutfit>(readSavedOutfit)
  const [manualAction, setManualAction] = useState<{ mood: 'hug' | 'flower' | 'drink'; text: string } | null>(null)

  const [pos, setPos] = useState<PetPosition | null>(readSavedPos)
  const [tracking, setTracking] = useState(false)
  const [dragging, setDragging] = useState(false)

  const rootRef = useRef<HTMLDivElement | null>(null)
  const posRef = useRef(pos)
  posRef.current = pos
  const actionTimerRef = useRef<number | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
    target: HTMLElement | null
  } | null>(null)
  const suppressClickRef = useRef(false)

  // Clear action timer on unmount
  useEffect(() => {
    return () => {
      if (actionTimerRef.current !== null) window.clearTimeout(actionTimerRef.current)
    }
  }, [])

  // Periodic natural eye blink
  useEffect(() => {
    const id = window.setInterval(() => {
      setBlink(true)
      window.setTimeout(() => setBlink(false), 170)
    }, 3400)
    return () => window.clearInterval(id)
  }, [])

  // Keep custom position clamped inside viewport when resizing
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => (prev ? clampPetPos(prev.x, prev.y) : null))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Autonomous stroll / cuddle / sleep state machine
  useEffect(() => {
    if (collapsed || lightboxOpen || musicPlaying || celebrating || dragging || manualAction || trayOpen) return
    let stepTick: number | null = null

    const cycle = window.setInterval(() => {
      setCycleMood((prev) => {
        if (prev === 'walk') return 'cuddle'
        if (prev === 'cuddle') return activeTab === 'notes' ? 'sleep' : 'idle'
        if (prev === 'sleep') return 'idle'
        const nextPos = Math.round((Math.random() - 0.5) * 34)
        setFacingLeft(nextPos < walkOffset)
        setWalkOffset(nextPos)
        return 'walk'
      })
    }, 4400)

    if (cycleMood === 'walk') {
      stepTick = window.setInterval(() => setStep((s) => (s === 0 ? 1 : 0)), 220)
    } else {
      setStep(0)
    }

    return () => {
      window.clearInterval(cycle)
      if (stepTick !== null) window.clearInterval(stepTick)
    }
  }, [activeTab, collapsed, cycleMood, lightboxOpen, musicPlaying, celebrating, dragging, manualAction, trayOpen, walkOffset])

  // Close tray gently when tapping outside the pet area
  useEffect(() => {
    if (!trayOpen) return
    const onOutside = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setTrayOpen(false)
      }
    }
    window.addEventListener('pointerdown', onOutside)
    return () => window.removeEventListener('pointerdown', onOutside)
  }, [trayOpen])

  // Music rhythmic step & excited leg kick while carried
  useEffect(() => {
    if (!musicPlaying && !dragging) return
    const id = window.setInterval(() => setStep((s) => (s === 0 ? 1 : 0)), dragging ? 130 : 480)
    return () => window.clearInterval(id)
  }, [musicPlaying, dragging])

  // Global pointer move / up listeners during active pointer drag
  useEffect(() => {
    if (!tracking) return

    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || d.pointerId !== e.pointerId) return
      const dx = e.clientX - d.startX
      const dy = e.clientY - d.startY
      if (!d.moved && Math.hypot(dx, dy) > 6) {
        d.moved = true
        setDragging(true)
        setTrayOpen(false)
        setWalkOffset(0)
        try {
          d.target?.setPointerCapture?.(e.pointerId)
        } catch {
          /* unsupported in JSDOM */
        }
      }
      if (d.moved) {
        const clamped = clampPetPos(d.originX + dx, d.originY + dy)
        posRef.current = clamped
        setPos(clamped)
      }
    }

    const onEnd = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || d.pointerId !== e.pointerId) return
      if (d.moved) {
        suppressClickRef.current = true
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)
        if (posRef.current) {
          try {
            localStorage.setItem(PET_POS_KEY, JSON.stringify(posRef.current))
          } catch {
            /* ignore storage failure */
          }
        }
        celebrate('落脚这里啦 ✦')
      }
      dragRef.current = null
      setTracking(false)
      setDragging(false)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
    }
  }, [tracking, celebrate])

  const triggerManualPose = (nextMood: 'hug' | 'flower' | 'drink', text: string) => {
    if (actionTimerRef.current !== null) window.clearTimeout(actionTimerRef.current)
    setManualAction({ mood: nextMood, text })
    actionTimerRef.current = window.setTimeout(() => {
      setManualAction(null)
      actionTimerRef.current = null
    }, 4200)
  }

  const cycleOutfit = () => {
    const idx = OUTFITS.indexOf(outfit)
    const next = OUTFITS[(idx + 1) % OUTFITS.length]
    setOutfit(next)
    try {
      localStorage.setItem(PET_OUTFIT_KEY, next)
    } catch {
      /* ignore */
    }
    celebrate(OUTFIT_LABELS[next])
  }

  const resetPosition = () => {
    setPos(null)
    posRef.current = null
    setWalkOffset(0)
    try {
      localStorage.removeItem(PET_POS_KEY)
    } catch {
      /* ignore */
    }
    celebrate('回到熟悉的小角落啦 ✦')
  }

  const pickRandomPhoto = () => {
    setTrayOpen(false)
    if (photos.length === 0) {
      celebrate('相册还空着，先收入第一张照片吧')
      return
    }
    const idx = Math.floor(Math.random() * photos.length)
    requestOpenPhoto(idx)
  }

  const mood: PetMood = dragging
    ? 'carried'
    : manualAction
      ? manualAction.mood
      : celebrating
        ? 'celebrate'
        : musicPlaying
          ? 'music'
          : cycleMood

  const hidden = lightboxOpen

  if (collapsed) {
    return (
      <div
        className={`fixed bottom-[calc(82px+env(safe-area-inset-bottom))] right-4 z-30 transition-opacity duration-300 md:bottom-5 md:right-6 ${
          hidden ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="唤出像素小人儿"
          title="唤出小人儿"
          className="sg-glass flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs tracking-wider text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]"
        >
          <PixelHeart className="h-2.5 w-3" />
          <span>唤出小人儿</span>
        </button>
      </div>
    )
  }

  const expr: PetExpression =
    mood === 'carried'
      ? 'wide'
      : mood === 'sleep'
        ? 'sleep'
        : mood === 'hug' || mood === 'flower' || mood === 'celebrate' || mood === 'cuddle'
          ? 'happy'
          : blink
            ? 'blink'
            : 'open'

  const girlPose: PetPose =
    mood === 'carried'
      ? 'carried'
      : mood === 'hug' || mood === 'cuddle'
        ? 'hug'
        : mood === 'drink'
          ? 'drink'
          : mood === 'celebrate'
            ? 'celebrate'
            : mood === 'walk' || mood === 'music'
              ? 'walk'
              : 'stand'

  const boyPose: PetPose =
    mood === 'carried'
      ? 'carried'
      : mood === 'flower'
        ? 'flower'
        : mood === 'hug' || mood === 'cuddle'
          ? 'hug'
          : mood === 'drink'
            ? 'drink'
            : mood === 'celebrate'
              ? 'celebrate'
              : mood === 'walk' || mood === 'music'
                ? 'walk'
                : 'stand'

  const blush =
    mood === 'celebrate' ||
    mood === 'cuddle' ||
    mood === 'hug' ||
    mood === 'flower' ||
    mood === 'carried'

  const bubbleText = dragging ? '哇，飞起来啦~' : manualAction ? manualAction.text : whisper

  const dockClass = pos
    ? ''
    : 'bottom-[calc(82px+env(safe-area-inset-bottom))] right-4 md:bottom-5 md:right-6'

  const showLantern = outfit === 'starlight' || (theme === 'night' && outfit === 'default')
  const openBelow = Boolean(pos && pos.y < 150)
  const alignLeft = Boolean(pos && pos.x < 180)
  const overlayPlacement = `${openBelow ? 'top-full mt-2 flex-col-reverse' : 'bottom-full mb-2 flex-col'} ${
    alignLeft ? 'left-0 items-start' : 'right-0 items-end'
  }`

  return (
    <div
      ref={rootRef}
      data-testid="pixel-couple-pet"
      data-mood={mood}
      data-outfit={outfit}
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
      className={`fixed ${dockClass} z-30 transition-opacity duration-300 ${
        hidden ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Sprite stage (fixed footprint; bubbles/tray float absolutely so characters never shift) */}
      <div
        className="group relative flex items-end gap-1 select-none"
        style={{
          transform: pos ? 'none' : `translate3d(${walkOffset}px, 0, 0)`,
          transition: dragging || pos ? 'none' : 'transform 2.4s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Out-of-flow floating overlay for whisper bubble + action toolbar */}
        {(bubbleText || (trayOpen && !dragging)) && (
          <div
            data-testid="pet-floating-overlay"
            className={`pointer-events-none absolute z-10 flex gap-1.5 ${overlayPlacement}`}
          >
            {bubbleText && (
              <div
                role="status"
                className="sg-glass sg-animate-in w-max max-w-[220px] rounded-2xl rounded-br-sm px-3.5 py-2 text-xs leading-relaxed text-[var(--sg-ink)]"
              >
                {bubbleText}
              </div>
            )}

            {trayOpen && !dragging && (
              <div
                role="toolbar"
                aria-label="小人儿互动"
                className="sg-glass sg-animate-in pointer-events-auto flex w-max max-w-[260px] flex-wrap justify-end gap-1 rounded-2xl p-1.5 text-[11px] text-[var(--sg-ink)]"
              >
                <button
                  type="button"
                  onClick={() => triggerManualPose('hug', '抱紧一点，充电 100% ♥')}
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-rose-soft)] hover:text-[var(--sg-rose)]"
                >
                  ♥ 贴贴
                </button>
                <button
                  type="button"
                  onClick={() => triggerManualPose('flower', '路过花店，顺手买给你的 ❀')}
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-rose-soft)] hover:text-[var(--sg-rose)]"
                >
                  ❀ 送花
                </button>
                <button
                  type="button"
                  onClick={() => triggerManualPose('drink', '歇一歇，一起喝杯暖暖的~')}
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-gold-soft)] hover:text-[var(--sg-gold)]"
                >
                  ☕ 干杯
                </button>
                <button
                  type="button"
                  onClick={pickRandomPhoto}
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-gold-soft)] hover:text-[var(--sg-ink)]"
                >
                  ✦ 翻一张
                </button>
                <button
                  type="button"
                  onClick={cycleOutfit}
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-sage-soft)] hover:text-[var(--sg-sage)]"
                >
                  换装
                </button>
                <button
                  type="button"
                  onClick={resetPosition}
                  className="cursor-pointer rounded-xl px-2.5 py-1 text-[var(--sg-ink-soft)] hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]"
                >
                  ↺ 归位
                </button>
              </div>
            )}
          </div>
        )}
        {/* Left mini controls: Interactive tray toggle + collapse */}
        {!dragging && (
          <div className="mb-3 flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setCollapsed(true)
              }}
              aria-label="暂时收起像素小人儿"
              title="暂时收起"
              className="sg-glass flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[10px] text-[var(--sg-ink-faint)] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
            >
              ×
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setTrayOpen((v) => !v)
              }}
              aria-label={trayOpen ? '收起小人儿互动菜单' : '打开小人儿互动菜单'}
              aria-expanded={trayOpen}
              title="互动与换装"
              className={`sg-glass flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[11px] transition-all ${
                trayOpen
                  ? 'border-[var(--sg-rose)] text-[var(--sg-rose)]'
                  : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-rose)]'
              }`}
            >
              ✦
            </button>
          </div>
        )}

        <button
          type="button"
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return
            const rect = rootRef.current?.getBoundingClientRect()
            const fallbackX = Math.max(12, (window.innerWidth || 1024) - 140)
            const fallbackY = Math.max(72, (window.innerHeight || 768) - 120)
            const originX = pos ? pos.x : rect && rect.left > 0 ? rect.left : fallbackX
            const originY = pos ? pos.y : rect && rect.top > 0 ? rect.top : fallbackY
            dragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              originX,
              originY,
              moved: false,
              target: e.currentTarget,
            }
            setTracking(true)
          }}
          onClick={() => {
            if (suppressClickRef.current) return
            celebrate()
          }}
          aria-label="点一下像素小人儿，按住可拖动位置"
          title="点一下贴贴 · 按住可拖动位置"
          className={`relative flex touch-none items-end rounded-2xl px-1.5 pb-1 pt-5 transition-transform ${
            dragging ? 'scale-110 cursor-grabbing' : 'cursor-grab active:scale-95'
          }`}
          style={{
            animation:
              mood === 'celebrate'
                ? 'sg-pet-hop 0.55s ease-in-out infinite'
                : mood === 'music'
                  ? 'sg-pet-hop 1.1s ease-in-out infinite'
                  : undefined,
          }}
        >
          {/* Warm ambient glow underfoot during night, hug, or starlight */}
          {(showLantern || mood === 'hug' || mood === 'celebrate') && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-1 right-1 h-8 rounded-full blur-md"
              style={{
                background: 'radial-gradient(circle, rgba(226,178,120,0.34), transparent 72%)',
              }}
            />
          )}

          {/* Floating effect badges above heads */}
          {(mood === 'cuddle' || mood === 'hug' || mood === 'celebrate' || mood === 'carried') && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 flex -translate-x-1/2 items-center gap-1"
              style={{ animation: 'sg-float-up 1.6s ease-in-out infinite' }}
            >
              {(mood === 'hug' || mood === 'celebrate') && <PixelSparkle className="h-2.5 w-2.5" />}
              <PixelHeart className="h-3 w-3.5" />
              {mood === 'hug' && <PixelHeart className="h-2.5 w-3" tone="#E38474" />}
            </div>
          )}
          {mood === 'flower' && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2"
              style={{ animation: 'sg-float-up 1.6s ease-in-out infinite' }}
            >
              <PixelSparkle className="h-3 w-3" tone="#E38474" />
            </span>
          )}
          {mood === 'music' && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 font-mono text-xs text-[var(--sg-rose)]"
              style={{ animation: 'sg-float-up 1.8s ease-in-out infinite' }}
            >
              ♪ ♫
            </span>
          )}
          {mood === 'sleep' && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-0 font-mono text-[11px] text-[var(--sg-ink-faint)]"
              style={{ animation: 'sg-float-up 2.4s ease-in-out infinite' }}
            >
              zZz
            </span>
          )}

          {/* Soft ground shadow */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0.5 left-2 right-2 h-1.5 rounded-full bg-black/10 blur-[2px] transition-all dark:bg-black/40 ${
              dragging ? 'scale-75 opacity-40' : 'opacity-100'
            }`}
          />

          <div
            className={`relative flex items-end transition-all duration-300 ${
              mood === 'hug' || mood === 'cuddle' ? '-space-x-2' : 'gap-0.5'
            }`}
          >
            {mood === 'drink' && <PixelCup className="-mr-1 mb-4 h-4 w-3.5" />}

            <PixelGirlSprite
              expression={expr}
              pose={girlPose}
              stepFrame={step}
              blush={blush}
              facingLeft={facingLeft}
              outfit={outfit}
              className="h-[62px] w-[54px]"
            />

            {mood === 'flower' && (
              <PixelFlower className="-mx-2.5 mb-5 z-10 h-5 w-4" />
            )}

            <PixelBoySprite
              expression={expr}
              pose={boyPose}
              stepFrame={step === 0 ? 1 : 0}
              blush={blush}
              facingLeft={mood === 'hug' || mood === 'cuddle' || mood === 'flower' ? false : facingLeft}
              outfit={outfit}
              className="h-[62px] w-[54px]"
            />

            {mood === 'drink' && <PixelCup className="-ml-1 mb-4 h-4 w-3.5" />}
            {showLantern && mood !== 'drink' && mood !== 'flower' && (
              <PixelLantern className="-ml-1 mb-1 h-5 w-4 opacity-90" />
            )}
          </div>
        </button>
      </div>
    </div>
  )
}
