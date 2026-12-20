import { Suspense, lazy, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PartnerRole } from '../../vault/types'
import { todayLocalIso } from '../lib/imagePrep'
import { useTheme } from '../theme'
import { useCompanion } from '../components/Companion'
import { detectFestival } from './festival'
import { usePet } from './PetContext'
import {
  PET_OUTFITS,
  PixelBoySprite,
  PixelCup,
  PixelFlower,
  PixelGirlSprite,
  PixelHeart,
  PixelLantern,
  PixelPetal,
  PixelSparkle,
  type PetExpression,
  type PetOutfit,
  type PetPose,
} from './sprites'

const PixelRoomModal = lazy(() =>
  import('./PixelRoomModal').then((m) => ({ default: m.PixelRoomModal })),
)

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

const MOOD_PRESETS = ['想你了', '刚下班', '在喝奶茶', '晚安', '超开心'] as const

const PET_POS_KEY = 'shiguang.petPos'
const PET_OUTFIT_KEY = 'shiguang.petOutfit'
const OUTFIT_IDS: PetOutfit[] = PET_OUTFITS.map((o) => o.id)
const OUTFIT_MAP = new Map(PET_OUTFITS.map((o) => [o.id, o]))

interface FireworkSpark {
  dx: string
  dy: string
  tone: string
  size: string
  delay: string
}

const FIREWORK_BURSTS: { posClass: string; delay: string; sparks: FireworkSpark[] }[] = [
  {
    posClass: 'left-[20%] top-4',
    delay: '0ms',
    sparks: [
      { dx: '0px', dy: '-24px', tone: '#E38474', size: 'h-2.5 w-2.5', delay: '0ms' },
      { dx: '18px', dy: '-16px', tone: '#E2B278', size: 'h-2 w-2', delay: '30ms' },
      { dx: '24px', dy: '2px', tone: '#FFF3C8', size: 'h-2 w-2', delay: '40ms' },
      { dx: '15px', dy: '18px', tone: '#F2B1A4', size: 'h-1.5 w-1.5', delay: '60ms' },
      { dx: '-15px', dy: '18px', tone: '#E2B278', size: 'h-1.5 w-1.5', delay: '60ms' },
      { dx: '-24px', dy: '2px', tone: '#E38474', size: 'h-2 w-2', delay: '40ms' },
      { dx: '-18px', dy: '-16px', tone: '#FFF3C8', size: 'h-2 w-2', delay: '30ms' },
    ],
  },
  {
    posClass: 'left-[52%] top-0',
    delay: '220ms',
    sparks: [
      { dx: '0px', dy: '-28px', tone: '#FFF3C8', size: 'h-2.5 w-2.5', delay: '220ms' },
      { dx: '20px', dy: '-20px', tone: '#E38474', size: 'h-2 w-2', delay: '250ms' },
      { dx: '28px', dy: '0px', tone: '#82B394', size: 'h-2 w-2', delay: '260ms' },
      { dx: '18px', dy: '20px', tone: '#E2B278', size: 'h-1.5 w-1.5', delay: '280ms' },
      { dx: '-18px', dy: '20px', tone: '#F2B1A4', size: 'h-1.5 w-1.5', delay: '280ms' },
      { dx: '-28px', dy: '0px', tone: '#E2B278', size: 'h-2 w-2', delay: '260ms' },
      { dx: '-20px', dy: '-20px', tone: '#82B394', size: 'h-2 w-2', delay: '250ms' },
    ],
  },
  {
    posClass: 'right-[16%] top-6',
    delay: '440ms',
    sparks: [
      { dx: '0px', dy: '-22px', tone: '#E2B278', size: 'h-2.5 w-2.5', delay: '440ms' },
      { dx: '16px', dy: '-14px', tone: '#F2B1A4', size: 'h-2 w-2', delay: '470ms' },
      { dx: '22px', dy: '4px', tone: '#E38474', size: 'h-1.5 w-1.5', delay: '480ms' },
      { dx: '-16px', dy: '-14px', tone: '#FFF3C8', size: 'h-2 w-2', delay: '470ms' },
      { dx: '-22px', dy: '4px', tone: '#82B394', size: 'h-1.5 w-1.5', delay: '480ms' },
      { dx: '0px', dy: '16px', tone: '#E2B278', size: 'h-1.5 w-1.5', delay: '500ms' },
    ],
  },
]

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
    if (v && OUTFIT_IDS.includes(v)) return v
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
  const peer = useCompanion()?.peer
  const { activeTab, musicPlaying, lightboxOpen, whisper, celebrating, celebrate, requestOpenPhoto,
    roomOpen, setRoomOpen, role: moodRole, setRole: setMoodRole } = usePet()
  const { theme } = useTheme()
  const { photos, notes, lists, qna, moods, setPartnerMood, canEdit } = useDarkroomVault()

  const [collapsed, setCollapsed] = useState(false)
  const [trayOpen, setTrayOpen] = useState(false)
  const [roomDraft, setRoomDraft] = useState<import('./PixelRoomModal').RoomDraft>({})
  const [moodEditorOpen, setMoodEditorOpen] = useState(false)
  const [wardrobeOpen, setWardrobeOpen] = useState(false)
  const [moodDraft, setMoodDraft] = useState('')
  const previousRole = useRef(moodRole)
  useEffect(() => {
    if (previousRole.current !== moodRole) {
      previousRole.current = moodRole
      setMoodDraft(moods?.[moodRole]?.text ?? '')
    }
  }, [moodRole, moods])
  const [savingMood, setSavingMood] = useState(false)
  const [fireworks, setFireworks] = useState(false)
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
  const [viewportW, setViewportW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024))

  const rootRef = useRef<HTMLDivElement | null>(null)
  const posRef = useRef(pos)
  posRef.current = pos
  const actionTimerRef = useRef<number | null>(null)
  const fireworkTimerRef = useRef<number | null>(null)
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

  useEffect(() => {
    return () => {
      if (actionTimerRef.current !== null) window.clearTimeout(actionTimerRef.current)
      if (fireworkTimerRef.current !== null) window.clearTimeout(fireworkTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      setBlink(true)
      window.setTimeout(() => setBlink(false), 170)
    }, 3400)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    const onResize = () => {
      setViewportW(window.innerWidth || 1024)
      setPos((prev) => (prev ? clampPetPos(prev.x, prev.y) : null))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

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

  useEffect(() => {
    if (!trayOpen) return
    const onOutside = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setTrayOpen(false)
        setMoodEditorOpen(false)
        setWardrobeOpen(false)
      }
    }
    window.addEventListener('pointerdown', onOutside)
    return () => window.removeEventListener('pointerdown', onOutside)
  }, [trayOpen])

  useEffect(() => {
    if (!musicPlaying && !dragging) return
    const id = window.setInterval(() => setStep((s) => (s === 0 ? 1 : 0)), dragging ? 130 : 480)
    return () => window.clearInterval(id)
  }, [musicPlaying, dragging])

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
        setMoodEditorOpen(false)
        setWardrobeOpen(false)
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

  const selectOutfit = (next: PetOutfit) => {
    setOutfit(next)
    try {
      localStorage.setItem(PET_OUTFIT_KEY, next)
    } catch {
      /* ignore */
    }
    celebrate(OUTFIT_MAP.get(next)?.whisper ?? '换上新穿搭啦 ✦')
  }

  const cycleOutfit = () => {
    const idx = OUTFIT_IDS.indexOf(outfit)
    const next = OUTFIT_IDS[(idx + 1) % OUTFIT_IDS.length]
    selectOutfit(next)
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
    setMoodEditorOpen(false)
    setWardrobeOpen(false)
    if (photos.length === 0) {
      celebrate('相册还空着，先收入第一张照片吧')
      return
    }
    const idx = Math.floor(Math.random() * photos.length)
    requestOpenPhoto(idx)
  }

  const festival = detectFestival(todayLocalIso())

  const launchFireworks = () => {
    if (fireworkTimerRef.current !== null) window.clearTimeout(fireworkTimerRef.current)
    setFireworks(true)
    fireworkTimerRef.current = window.setTimeout(() => {
      setFireworks(false)
      fireworkTimerRef.current = null
    }, 3600)
    celebrate(festival?.greeting ?? '砰！送你一束小像素烟花 ✦')
  }

  const openMoodEditor = () => {
    const initialRole: PartnerRole = moodRole
    setMoodDraft(moods?.[initialRole]?.text ?? '')
    setWardrobeOpen(false)
    setMoodEditorOpen((v) => !v)
  }

  const toggleWardrobe = () => {
    setMoodEditorOpen(false)
    setWardrobeOpen((v) => !v)
  }

  const handleSaveMood = async (nextText: string) => {
    if (!canEdit || savingMood) return
    setSavingMood(true)
    const res = await setPartnerMood(moodRole, { text: nextText })
    setSavingMood(false)
    if (res.ok) {
      setMoodDraft(nextText.trim())
      setMoodEditorOpen(false)
      celebrate(
        nextText.trim()
          ? `${moodRole === 'girl' ? '她' : '他'}的状态更新啦：${nextText.trim()} ♥`
          : '已擦掉小气泡 ✦',
      )
    }
  }

  const roomStats = useMemo(
    () => ({
      photos: photos.length,
      notes: notes.length,
      lists: lists.length,
      qnaCount: qna.length,
      citiesCount: new Set(photos.map((p) => p.location?.trim()).filter(Boolean)).size,
      backNotesCount: photos.filter((p) => Boolean(p.backNote?.trim())).length,
      voiceNotesCount: notes.filter((n) => Boolean(n.audioBlob)).length,
      capsuleNotesCount: notes.filter((n) => Boolean(n.unlockAt)).length,
      mutualQnaCount: qna.filter((q) => Boolean(q.girl && q.boy)).length,
    }),
    [photos, notes, lists, qna],
  )

  const mood: PetMood = dragging
    ? 'carried'
    : manualAction
      ? manualAction.mood
      : celebrating
        ? 'celebrate'
        : musicPlaying
          ? 'music'
          : peer && cycleMood === 'idle' ? 'cuddle' : cycleMood

  const hidden = lightboxOpen || activeTab === 'story' ||
    ((activeTab === 'qna' || activeTab === 'timeline') && viewportW < 1024)
  // On short phones the default fixed position covers the studio shortcuts.
  // Use the space reserved below Today; a manually dragged position stays fixed.
  const anchor = activeTab === 'home' && !pos ? 'fixed [@media(max-height:940px)_and_(max-width:1023px)]:absolute' : 'fixed'

  if (collapsed && !roomOpen) {
    return (
      <div
        inert={hidden}
        className={`${anchor} bottom-[calc(82px+env(safe-area-inset-bottom))] right-4 z-30 transition-opacity duration-300 md:bottom-5 md:right-6 ${
          hidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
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

  const girlMoodText = moods?.girl?.text?.trim() || ''
  const boyMoodText = moods?.boy?.text?.trim() || ''
  const hasMoodBubbles = Boolean(!dragging && (girlMoodText || boyMoodText))

  const dockClass = pos
    ? ''
    : 'bottom-[calc(82px+env(safe-area-inset-bottom))] right-4 md:bottom-5 md:right-6'

  const showLantern = outfit === 'starlight' || (theme === 'night' && outfit === 'default')

  // Compute side-dock placement for interactive tray so animations directly above heads remain unobstructed
  const petLeftApprox = pos ? pos.x : Math.max(12, viewportW - 156)
  const leftRoom = petLeftApprox
  const rightRoom = viewportW - petLeftApprox - 138
  const openBelow = Boolean(pos && pos.y < 140)
  const alignLeft = Boolean(pos && pos.x < 180)

  let overlayPlacement: string
  if (trayOpen && !dragging) {
    if (leftRoom >= 210) {
      overlayPlacement = openBelow
        ? 'right-full mr-3 top-0 flex-col items-end'
        : 'right-full mr-3 bottom-0 flex-col items-end'
    } else if (rightRoom >= 210) {
      overlayPlacement = openBelow
        ? 'left-full ml-3 top-0 flex-col items-start'
        : 'left-full ml-3 bottom-0 flex-col items-start'
    } else {
      overlayPlacement = `${openBelow ? 'top-[calc(100%+18px)] flex-col-reverse' : 'bottom-[calc(100%+76px)] flex-col'} ${
        alignLeft ? 'left-0 items-start' : 'right-0 items-end'
      }`
    }
  } else {
    const verticalLift = fireworks ? 'bottom-[calc(100%+46px)]' : 'bottom-full mb-2'
    overlayPlacement = `${openBelow ? 'top-full mt-2 flex-col-reverse' : `${verticalLift} flex-col`} ${
      alignLeft ? 'left-0 items-start' : 'right-0 items-end'
    }`
  }

  const hasSkyFx =
    fireworks ||
    mood === 'cuddle' ||
    mood === 'hug' ||
    mood === 'celebrate' ||
    mood === 'carried' ||
    mood === 'flower' ||
    mood === 'drink' ||
    mood === 'music' ||
    mood === 'sleep'

  return (
    <div
      ref={rootRef}
      inert={hidden}
      data-testid="pixel-couple-pet"
      data-mood={mood}
      data-outfit={outfit}
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
      className={`${anchor} ${dockClass} z-30 transition-opacity duration-300 ${
        hidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
      }`}
    >
      {/* Sprite stage (fixed footprint; bubbles/tray dock aside cleanly so sky FX & stance never clash) */}
      <div
        className="group relative flex items-end gap-1 select-none"
        style={{
          transform: pos ? 'none' : `translate3d(${walkOffset}px, 0, 0)`,
          transition: dragging || pos ? 'none' : 'transform 2.4s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Unobstructed sky FX stage positioned strictly ABOVE overlay panels (z-30 > z-20) */}
        {hasSkyFx && (
          <div
            data-testid="pet-fx-stage"
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-14 -right-14 z-30 h-28 overflow-visible"
          >
            {fireworks && (
              <div data-testid="pet-fireworks" className="relative h-full w-full">
                {FIREWORK_BURSTS.map((burst, bIdx) => (
                  <div key={bIdx} className={`absolute ${burst.posClass} h-8 w-8`}>
                    <span
                      className="sg-fw-flash absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFF8E2]"
                      style={{ animationDelay: burst.delay }}
                    />
                    {burst.sparks.map((sp, sIdx) => (
                      <span
                        key={sIdx}
                        style={
                          {
                            '--fw-x': sp.dx,
                            '--fw-y': sp.dy,
                            animationDelay: sp.delay,
                          } as CSSProperties
                        }
                        className={`sg-fw-spark absolute left-1/2 top-1/2 ${sp.size} -translate-x-1/2 -translate-y-1/2`}
                      >
                        <PixelSparkle className="h-full w-full" tone={sp.tone} />
                      </span>
                    ))}
                    <span
                      style={
                        {
                          '--fw-x': '0px',
                          '--fw-y': '-12px',
                          animationDelay: burst.delay,
                        } as CSSProperties
                      }
                      className="sg-fw-spark absolute left-1/2 top-1/2 h-3 w-3.5 -translate-x-1/2 -translate-y-1/2"
                    >
                      <PixelHeart className="h-full w-full" tone={bIdx === 1 ? '#C8685A' : '#E38474'} />
                    </span>
                  </div>
                ))}
              </div>
            )}

            {(mood === 'cuddle' || mood === 'hug' || mood === 'celebrate' || mood === 'carried') && (
              <div
                className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-1.5"
                style={{ animation: 'sg-float-up 1.6s ease-in-out infinite' }}
              >
                {(mood === 'hug' || mood === 'celebrate') && <PixelSparkle className="h-3 w-3" />}
                <PixelHeart className="h-3.5 w-4" />
                {mood === 'hug' && <PixelHeart className="h-3 w-3.5" tone="#E38474" />}
                {mood === 'celebrate' && <PixelSparkle className="h-2.5 w-2.5" tone="#E38474" />}
              </div>
            )}

            {mood === 'flower' && (
              <div className="absolute inset-x-10 bottom-0 h-20">
                <span
                  className="sg-petal-fall absolute left-3 top-2"
                  style={{ '--petal-x': '-8px', animationDelay: '0ms' } as CSSProperties}
                >
                  <PixelPetal className="h-2.5 w-2.5" tone="#F2B1A4" />
                </span>
                <span
                  className="sg-petal-fall absolute left-1/2 top-0 -translate-x-1/2"
                  style={{ '--petal-x': '6px', animationDelay: '220ms' } as CSSProperties}
                >
                  <PixelSparkle className="h-3 w-3" tone="#E38474" />
                </span>
                <span
                  className="sg-petal-fall absolute right-3 top-3"
                  style={{ '--petal-x': '10px', animationDelay: '450ms' } as CSSProperties}
                >
                  <PixelPetal className="h-2.5 w-2.5" tone="#E38474" />
                </span>
              </div>
            )}

            {mood === 'drink' && (
              <div
                className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-2 font-mono text-[11px] text-[var(--sg-gold)]"
                style={{ animation: 'sg-float-up 1.7s ease-in-out infinite' }}
              >
                <span>~</span>
                <PixelSparkle className="h-2.5 w-2.5" tone="#E2B278" />
                <span>~</span>
              </div>
            )}

            {mood === 'music' && (
              <span
                className="absolute bottom-1 left-1/2 -translate-x-1/2 font-mono text-xs text-[var(--sg-rose)]"
                style={{ animation: 'sg-float-up 1.8s ease-in-out infinite' }}
              >
                ♪ ♫
              </span>
            )}

            {mood === 'sleep' && (
              <span
                className="absolute bottom-1 right-16 font-mono text-[11px] text-[var(--sg-ink-faint)]"
                style={{ animation: 'sg-float-up 2.4s ease-in-out infinite' }}
              >
                zZz
              </span>
            )}
          </div>
        )}

        {/* Out-of-flow floating overlay (side-docked when menu open so sky animations stay crystal clear) */}
        {(bubbleText || hasMoodBubbles || (trayOpen && !dragging)) && (
          <div
            data-testid="pet-floating-overlay"
            className={`pointer-events-none absolute z-20 flex gap-1.5 ${overlayPlacement}`}
          >
            {hasMoodBubbles && (
              <div
                data-testid="pet-mood-bubbles"
                className={`sg-glass w-max max-w-[230px] flex-wrap items-center gap-1.5 rounded-2xl px-2.5 py-1 text-[11px] text-[var(--sg-ink)] [overflow-wrap:anywhere] ${
                  activeTab === 'home' && !trayOpen ? 'hidden' : 'flex'
                }`}
              >
                {girlMoodText && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sg-rose-soft)] px-2 py-0.5 text-[var(--sg-rose)]">
                    <span>她 · {girlMoodText}</span>
                  </span>
                )}
                {boyMoodText && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sg-gold-soft)] px-2 py-0.5 text-[var(--sg-gold)]">
                    <span>他 · {boyMoodText}</span>
                  </span>
                )}
              </div>
            )}

            {bubbleText && (
              <div
                role="status"
                className="sg-glass sg-animate-in w-max max-w-[216px] rounded-2xl rounded-br-sm px-3.5 py-2 text-xs leading-relaxed text-[var(--sg-ink)]"
              >
                {bubbleText}
              </div>
            )}

            {trayOpen && !dragging && moodEditorOpen && (
              <div
                data-testid="pet-mood-editor"
                className="sg-glass sg-animate-in pointer-events-auto w-[min(256px,calc(100vw-140px))] rounded-2xl p-2.5 text-[11px] text-[var(--sg-ink)]"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="inline-flex rounded-full bg-[var(--sg-bg-soft)] p-0.5">
                    {(['girl', 'boy'] as PartnerRole[]).map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          setMoodRole(role)
                          setMoodDraft(moods?.[role]?.text ?? '')
                        }}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                          moodRole === role
                            ? 'bg-[var(--sg-rose)] text-[#fffaf5]'
                            : 'text-[var(--sg-ink-soft)]'
                        }`}
                      >
                        {role === 'girl' ? '女生' : '男生'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMoodEditorOpen(false)}
                    className="cursor-pointer px-1 text-[var(--sg-ink-faint)] hover:text-[var(--sg-ink)]"
                  >
                    收起
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  {MOOD_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canEdit || savingMood}
                      onClick={() => void handleSaveMood(preset)}
                      className="cursor-pointer rounded-full border border-[var(--sg-line)] bg-[var(--sg-surface-solid)] px-2 py-0.5 text-[10px] text-[var(--sg-ink-soft)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)]"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void handleSaveMood(moodDraft)
                  }}
                  className="mt-2 flex items-center gap-1"
                >
                  <input
                    type="text"
                    maxLength={32}
                    value={moodDraft}
                    aria-label="此刻心情状态"
                    placeholder="写一句此刻状态…"
                    onChange={(e) => setMoodDraft(e.target.value)}
                    className="sg-input min-w-0 flex-1 rounded-xl px-2 py-1 text-[11px]"
                  />
                  <button
                    type="submit"
                    disabled={!canEdit || savingMood}
                    className="sg-btn-primary cursor-pointer rounded-xl px-2.5 py-1 text-[10px]"
                  >
                    挂上
                  </button>
                  {moods?.[moodRole]?.text && (
                    <button
                      type="button"
                      disabled={!canEdit || savingMood}
                      onClick={() => void handleSaveMood('')}
                      className="cursor-pointer rounded-xl px-1.5 py-1 text-[10px] text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
                    >
                      清空
                    </button>
                  )}
                </form>
              </div>
            )}

            {trayOpen && !dragging && wardrobeOpen && (
              <div
                data-testid="pet-wardrobe-picker"
                className="sg-glass sg-animate-in pointer-events-auto w-[min(264px,calc(100vw-140px))] rounded-2xl p-2.5 text-[11px] text-[var(--sg-ink)]"
              >
                <div className="mb-1.5 flex items-center justify-between px-0.5">
                  <span className="font-medium tracking-wider text-[var(--sg-ink)]">情侣双人衣橱</span>
                  <button
                    type="button"
                    onClick={() => setWardrobeOpen(false)}
                    className="cursor-pointer text-[10px] text-[var(--sg-ink-faint)] hover:text-[var(--sg-ink)]"
                  >
                    收起
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PET_OUTFITS.map((item) => {
                    const active = outfit === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectOutfit(item.id)}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left transition-colors ${
                          active
                            ? 'border-[var(--sg-rose)] bg-[var(--sg-rose-soft)] text-[var(--sg-rose)]'
                            : 'border-[var(--sg-line)] bg-[var(--sg-surface-solid)]/80 text-[var(--sg-ink-soft)] hover:border-[var(--sg-line-strong)] hover:text-[var(--sg-ink)]'
                        }`}
                      >
                        <span className="flex shrink-0 -space-x-1" aria-hidden="true">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: item.swatches[0] }}
                          />
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: item.swatches[1] }}
                          />
                        </span>
                        <span className="truncate text-[10px] font-medium">
                          {item.icon} {item.name}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {trayOpen && !dragging && (
              <div
                role="toolbar"
                aria-label="小人儿互动"
                className="sg-glass sg-animate-in pointer-events-auto flex w-max max-w-[min(268px,calc(100vw-138px))] flex-wrap justify-end gap-1 rounded-2xl p-1.5 text-[11px] text-[var(--sg-ink)]"
              >
                {festival && (
                  <span className="w-full px-2 pb-0.5 text-right text-[10px] font-medium text-[var(--sg-rose)]">
                    ✦ 今日 · {festival.label}
                  </span>
                )}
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
                  data-testid="pet-mood-toggle"
                  onClick={openMoodEditor}
                  className={`cursor-pointer rounded-xl px-2.5 py-1 transition-colors ${
                    moodEditorOpen
                      ? 'bg-[var(--sg-rose-soft)] text-[var(--sg-rose)]'
                      : 'hover:bg-[var(--sg-rose-soft)] hover:text-[var(--sg-rose)]'
                  }`}
                >
                  💬 心情
                </button>
                <button
                  type="button"
                  onClick={launchFireworks}
                  aria-label="放像素烟花"
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-gold-soft)] hover:text-[var(--sg-gold)]"
                >
                  ✦ 烟花
                </button>
                <button
                  type="button"
                  data-testid="pet-room-toggle"
                  onClick={() => {
                    setTrayOpen(false)
                    setMoodEditorOpen(false)
                    setWardrobeOpen(false)
                    setRoomOpen(true)
                  }}
                  className="cursor-pointer rounded-xl px-2.5 py-1 hover:bg-[var(--sg-sage-soft)] hover:text-[var(--sg-sage)]"
                >
                  🏠 小窝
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
                  data-testid="pet-wardrobe-toggle"
                  onClick={toggleWardrobe}
                  className={`cursor-pointer rounded-xl px-2.5 py-1 transition-colors ${
                    wardrobeOpen
                      ? 'bg-[var(--sg-sage-soft)] text-[var(--sg-sage)]'
                      : 'hover:bg-[var(--sg-sage-soft)] hover:text-[var(--sg-sage)]'
                  }`}
                >
                  👗 衣橱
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

          {/* Soft ground shadow */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0.5 left-2 right-2 h-1.5 rounded-full bg-black/10 blur-[2px] transition-all dark:bg-black/40 ${
              dragging ? 'scale-75 opacity-40' : 'opacity-100'
            }`}
          />

          <div
            className={`relative flex items-end transition-all duration-300 ${peer ? 'sg-pair-online' : ''} ${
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

      {roomOpen && (
        <Suspense fallback={null}>
          <PixelRoomModal
            open={roomOpen}
            draft={roomDraft}
            setDraft={setRoomDraft}
            outfit={outfit}
            onChangeOutfit={selectOutfit}
            stats={roomStats}
            onClose={() => setRoomOpen(false)}
          />
        </Suspense>
      )}
    </div>
  )
}
