import { useEffect, useState } from 'react'
import type { Match } from './engine'
import { other, type Pair, type Seat } from './rules'
import type { PetOutfit } from '../pet/sprites'
import {
  deriveCatReaction,
  deriveSeatPresence,
  PET_OUTFIT_STORAGE_KEY,
  readCoupleOutfit,
  resolveCoupleOutfit,
  type CatState,
  type CharacterKind,
  type SeatMood,
  type SeatPresence,
} from './tablePresence'
import './tableCompanions.css'

type Names = Pair<string>
type SeatedEyeMode = 'open' | 'blink' | 'look' | 'happy' | 'wide'
type ArmPose = 'rest' | 'think' | 'draw' | 'discard' | 'call' | 'win'

interface SleevePalette {
  sleeve: string
  cuff?: string
}

const GIRL_SLEEVES: Record<PetOutfit, SleevePalette> = {
  default: { sleeve: '#1D1B1F', cuff: '#2D2932' },
  cozy: { sleeve: '#B88655', cuff: '#FAF1E4' },
  flowers: { sleeve: '#FFF8F0', cuff: '#F0DFD3' },
  starlight: { sleeve: '#202C4A', cuff: '#E2B278' },
  sailor: { sleeve: '#FAF5EB', cuff: '#253D63' },
  hanfu: { sleeve: '#FAF7F0', cuff: '#82AE99' },
  pajamas: { sleeve: '#F5C4C4', cuff: '#FFF8F5' },
  street: { sleeve: '#4B6E94', cuff: '#7094B8' },
}

const BOY_SLEEVES: Record<PetOutfit, SleevePalette> = {
  default: { sleeve: '#2D3A4F', cuff: '#3D4E69' },
  cozy: { sleeve: '#634A3D', cuff: '#EAE0D2' },
  flowers: { sleeve: '#FAF7F0', cuff: '#638B72' },
  starlight: { sleeve: '#1D2233', cuff: '#FFFDF9' },
  sailor: { sleeve: '#F7F2E8', cuff: '#253D63' },
  hanfu: { sleeve: '#F4F7FA', cuff: '#354D73' },
  pajamas: { sleeve: '#96BEDE', cuff: '#FFFDF9' },
  street: { sleeve: '#F5EFE6', cuff: '#C8685A' },
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    onChange()
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    return undefined
  }, [])
  return reduced
}

function useCoupleOutfit(sharedOutfit?: string | null): PetOutfit {
  const [localOutfit, setLocalOutfit] = useState<PetOutfit>(readCoupleOutfit)
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === null || e.key === PET_OUTFIT_STORAGE_KEY) {
        setLocalOutfit(readCoupleOutfit())
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return resolveCoupleOutfit(sharedOutfit, localOutfit)
}

function usePeriodicBlink(disabled: boolean, offsetMs: number): boolean {
  const [blinking, setBlinking] = useState(false)
  useEffect(() => {
    if (disabled) {
      setBlinking(false)
      return
    }
    let blinkTimer: number | null = null
    let intervalId: number | null = null
    const trigger = () => {
      setBlinking(true)
      blinkTimer = window.setTimeout(() => setBlinking(false), 160)
    }
    const startTimer = window.setTimeout(() => {
      trigger()
      intervalId = window.setInterval(trigger, 4400)
    }, offsetMs)
    return () => {
      window.clearTimeout(startTimer)
      if (blinkTimer !== null) window.clearTimeout(blinkTimer)
      if (intervalId !== null) window.clearInterval(intervalId)
    }
  }, [disabled, offsetMs])
  return blinking
}

/**
 * Allows short one-shot action moods ('discard', 'draw', 'pong', 'kong', 'chase')
 * to settle organically into a calm seated follow-up pose ('watch' or 'think').
 */
function useSettledMood(matchId: string, presence: SeatPresence, reducedMotion: boolean): SeatMood {
  const key = `${matchId}:${presence.mood}:${presence.actionKey}`
  const [settled, setSettled] = useState<{ key: string; mood: SeatMood } | null>(null)
  useEffect(() => {
    if (reducedMotion) return
    const calm: SeatMood = presence.active ? 'think' : presence.guarding ? 'ready' : 'watch'
    const nextMap: Partial<Record<SeatMood, { to: SeatMood; ms: number }>> = {
      discard: { to: calm, ms: 850 },
      draw: { to: 'think', ms: 780 },
      pong: { to: calm, ms: 1050 },
      kong: { to: calm, ms: 1150 },
      chase: { to: calm, ms: 1000 },
    }
    const rule = nextMap[presence.mood]
    if (!rule) return
    const id = window.setTimeout(() => setSettled({ key, mood: rule.to }), rule.ms)
    return () => window.clearTimeout(id)
  }, [key, presence.active, presence.guarding, presence.mood, reducedMotion])
  if (reducedMotion) return presence.mood
  return settled?.key === key ? settled.mood : presence.mood
}

function armPoseForMood(mood: SeatMood): ArmPose {
  switch (mood) {
    case 'win':
      return 'win'
    case 'think':
    case 'decide':
      return 'think'
    case 'draw':
      return 'draw'
    case 'discard':
      return 'discard'
    case 'pong':
    case 'kong':
    case 'chase':
      return 'call'
    default:
      return 'rest'
  }
}

function eyeModeForMood(mood: SeatMood, blinking: boolean): SeatedEyeMode {
  if (mood === 'win' || mood === 'pong' || mood === 'kong') return 'happy'
  if (blinking) return 'blink'
  if (mood === 'think' || mood === 'draw') return 'look'
  if (mood === 'decide' || mood === 'chase') return 'wide'
  return 'open'
}

function SeatedEyes({ mode }: { mode: SeatedEyeMode }) {
  if (mode === 'blink') {
    return (
      <>
        <rect x="18" y="10" width="2" height="1" fill="#1E1715" />
        <rect x="24" y="10" width="2" height="1" fill="#1E1715" />
      </>
    )
  }
  if (mode === 'happy') {
    return (
      <>
        <rect x="17" y="10" width="1" height="1" fill="#1E1715" />
        <rect x="18" y="9" width="1" height="1" fill="#1E1715" />
        <rect x="19" y="10" width="1" height="1" fill="#1E1715" />
        <rect x="24" y="10" width="1" height="1" fill="#1E1715" />
        <rect x="25" y="9" width="1" height="1" fill="#1E1715" />
        <rect x="26" y="10" width="1" height="1" fill="#1E1715" />
      </>
    )
  }
  if (mode === 'look') {
    return (
      <>
        <rect x="18" y="10" width="2" height="2" fill="#1E1715" />
        <rect x="18" y="10" width="1" height="1" fill="#FFFDF9" />
        <rect x="24" y="10" width="2" height="2" fill="#1E1715" />
        <rect x="24" y="10" width="1" height="1" fill="#FFFDF9" />
      </>
    )
  }
  if (mode === 'wide') {
    return (
      <>
        <rect x="18" y="9" width="2" height="2" fill="#1E1715" />
        <rect x="18" y="9" width="1" height="1" fill="#FFFDF9" />
        <rect x="19" y="10" width="1" height="1" fill="#FFE6A8" fillOpacity="0.45" />
        <rect x="24" y="9" width="2" height="2" fill="#1E1715" />
        <rect x="24" y="9" width="1" height="1" fill="#FFFDF9" />
        <rect x="25" y="10" width="1" height="1" fill="#FFE6A8" fillOpacity="0.45" />
      </>
    )
  }
  return (
    <>
      <rect x="18" y="9" width="2" height="2" fill="#1E1715" />
      <rect x="18" y="9" width="1" height="1" fill="#FFFDF9" />
      <rect x="24" y="9" width="2" height="2" fill="#1E1715" />
      <rect x="24" y="9" width="1" height="1" fill="#FFFDF9" />
    </>
  )
}

function ChairBack({ kind, active }: { kind: CharacterKind; active: boolean }) {
  const cushion = kind === 'girl' ? '#703437' : '#1A4E43'
  const cushionHi = kind === 'girl' ? '#8A4448' : '#266658'
  const trim = active ? '#F5D68E' : '#C9A05C'
  return (
    <g className="mj-chair">
      {/* Carved mahogany parlor chair top rail & side posts */}
      <rect x="10" y="10" width="24" height="2" fill="#592E1C" />
      <rect x="11" y="10" width="22" height="1" fill="#824A2E" />
      <rect x="9" y="11" width="2" height="18" fill="#4A2516" />
      <rect x="33" y="11" width="2" height="18" fill="#4A2516" />
      <rect x="10" y="12" width="1" height="17" fill="#703D25" />
      <rect x="33" y="12" width="1" height="17" fill="#703D25" />
      {/* Brass corner studs */}
      <rect x="10" y="11" width="1" height="1" fill={trim} />
      <rect x="33" y="11" width="1" height="1" fill={trim} />
      {/* Cushioned brocade backrest */}
      <rect x="11" y="12" width="22" height="17" fill={cushion} />
      <rect x="12" y="13" width="20" height="2" fill={cushionHi} />
      <rect x="11" y="12" width="22" height="1" fill={trim} fillOpacity="0.55" />
    </g>
  )
}

function GirlTorso({ outfit }: { outfit: PetOutfit }) {
  switch (outfit) {
    case 'cozy':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#B88655" />
          <rect x="20" y="16" width="4" height="3" fill="#F8EEE2" />
          <rect x="21" y="19" width="2" height="10" fill="#A07043" />
          <rect x="18" y="20" width="1" height="1" fill="#463326" />
          <rect x="25" y="20" width="1" height="1" fill="#463326" />
          <rect x="18" y="24" width="1" height="1" fill="#463326" />
          <rect x="25" y="24" width="1" height="1" fill="#463326" />
          <rect x="17" y="15" width="10" height="2" fill="#C8685A" />
          <rect x="23" y="17" width="2" height="4" fill="#B55447" />
        </>
      )
    case 'flowers':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#FFF8F0" />
          <rect x="17" y="16" width="2" height="13" fill="#D97A73" />
          <rect x="25" y="16" width="2" height="13" fill="#D97A73" />
          <rect x="17" y="20" width="10" height="9" fill="#D97A73" />
          <rect x="19" y="23" width="1" height="1" fill="#FFFDF9" />
          <rect x="23" y="22" width="1" height="1" fill="#FFF3C8" />
          <rect x="21" y="26" width="1" height="1" fill="#FFFDF9" />
        </>
      )
    case 'starlight':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#202C4A" />
          <rect x="19" y="16" width="6" height="2" fill="#FBE2CF" />
          <rect x="16" y="22" width="12" height="1" fill="#E2B278" />
          <rect x="18" y="25" width="1" height="1" fill="#FFF3C8" />
          <rect x="24" y="26" width="1" height="1" fill="#E2B278" />
        </>
      )
    case 'sailor':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#FAF5EB" />
          <rect x="15" y="16" width="5" height="3" fill="#253D63" />
          <rect x="24" y="16" width="5" height="3" fill="#253D63" />
          <rect x="16" y="17" width="3" height="1" fill="#FFFDF9" />
          <rect x="25" y="17" width="3" height="1" fill="#FFFDF9" />
          <rect x="21" y="18" width="2" height="2" fill="#C84640" />
          <rect x="20" y="20" width="4" height="2" fill="#A6342F" />
          <rect x="16" y="26" width="12" height="3" fill="#253D63" />
        </>
      )
    case 'hanfu':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#FAF7F0" />
          <rect x="18" y="16" width="7" height="1" fill="#82AE99" />
          <rect x="19" y="17" width="5" height="2" fill="#82AE99" />
          <rect x="15" y="22" width="14" height="2" fill="#C8685A" />
          <rect x="15" y="24" width="14" height="5" fill="#7BA692" />
          <rect x="19" y="24" width="6" height="5" fill="#A3CBB8" />
          <rect x="21" y="24" width="2" height="5" fill="#F2CFC7" />
        </>
      )
    case 'pajamas':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#F5C4C4" />
          <rect x="18" y="16" width="8" height="2" fill="#FFFDF9" />
          <rect x="21" y="18" width="2" height="11" fill="#FCE2E2" />
          <rect x="21" y="20" width="1" height="1" fill="#D98686" />
          <rect x="21" y="24" width="1" height="1" fill="#D98686" />
          <rect x="17" y="21" width="1" height="1" fill="#FFFDF9" />
          <rect x="26" y="22" width="1" height="1" fill="#FFFDF9" />
        </>
      )
    case 'street':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#4B6E94" />
          <rect x="19" y="16" width="6" height="13" fill="#FFFDF9" />
          <rect x="20" y="20" width="4" height="2" fill="#C8685A" />
          <rect x="16" y="18" width="2" height="3" fill="#7094B8" />
          <rect x="26" y="18" width="2" height="3" fill="#7094B8" />
        </>
      )
    default:
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#1D1B1F" />
          <rect x="16" y="16" width="12" height="2" fill="#2C2830" />
          <rect x="19" y="17" width="1" height="1" fill="#CFC7BE" />
          <rect x="24" y="17" width="1" height="1" fill="#CFC7BE" />
          <rect x="20" y="18" width="4" height="1" fill="#EFE8DF" />
          <rect x="16" y="26" width="12" height="3" fill="#EAE1D5" />
          <rect x="19" y="26" width="1" height="3" fill="#D4C5B4" />
          <rect x="24" y="26" width="1" height="3" fill="#D4C5B4" />
        </>
      )
  }
}

function BoyTorso({ outfit }: { outfit: PetOutfit }) {
  switch (outfit) {
    case 'cozy':
      return (
        <>
          <rect x="14" y="16" width="16" height="13" fill="#634A3D" />
          <rect x="19" y="16" width="6" height="13" fill="#F2E8DA" />
          <rect x="17" y="15" width="10" height="2" fill="#C9975B" />
          <rect x="18" y="17" width="2" height="5" fill="#B58246" />
        </>
      )
    case 'flowers':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#FAF7F0" />
          <rect x="16" y="18" width="12" height="11" fill="#638B72" />
          <rect x="19" y="16" width="6" height="3" fill="#FAF7F0" />
          <rect x="21" y="19" width="2" height="2" fill="#FAF7F0" />
          <rect x="24" y="21" width="2" height="2" fill="#E2B278" />
        </>
      )
    case 'starlight':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#1D2233" />
          <rect x="19" y="16" width="6" height="7" fill="#FFFDF9" />
          <rect x="20" y="17" width="4" height="1" fill="#C8685A" />
          <rect x="24" y="20" width="2" height="1" fill="#E2B278" />
        </>
      )
    case 'sailor':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#F7F2E8" />
          <rect x="15" y="19" width="14" height="1" fill="#253D63" />
          <rect x="15" y="22" width="14" height="1" fill="#253D63" />
          <rect x="15" y="25" width="14" height="1" fill="#253D63" />
          <rect x="18" y="15" width="8" height="2" fill="#253D63" />
          <rect x="21" y="17" width="2" height="3" fill="#253D63" />
        </>
      )
    case 'hanfu':
      return (
        <>
          <rect x="14" y="16" width="16" height="13" fill="#354D73" />
          <rect x="18" y="16" width="8" height="4" fill="#F4F7FA" />
          <rect x="19" y="17" width="6" height="2" fill="#7BA692" />
          <rect x="14" y="22" width="16" height="2" fill="#9FD1BA" />
          <rect x="23" y="24" width="2" height="3" fill="#E2B278" />
        </>
      )
    case 'pajamas':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#96BEDE" />
          <rect x="18" y="16" width="8" height="2" fill="#FFFDF9" />
          <rect x="21" y="18" width="2" height="11" fill="#B6D6EF" />
          <rect x="21" y="20" width="1" height="1" fill="#5D89B3" />
          <rect x="21" y="24" width="1" height="1" fill="#5D89B3" />
        </>
      )
    case 'street':
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#C8685A" />
          <rect x="19" y="16" width="6" height="13" fill="#F5EFE6" />
          <rect x="21" y="20" width="2" height="3" fill="#2D3A4F" />
          <rect x="15" y="26" width="14" height="1" fill="#EAE1D5" />
        </>
      )
    default:
      return (
        <>
          <rect x="15" y="16" width="14" height="13" fill="#2D3A4F" />
          <rect x="16" y="15" width="4" height="3" fill="#3D4E69" />
          <rect x="24" y="15" width="4" height="3" fill="#3D4E69" />
          <rect x="21" y="18" width="2" height="9" fill="#1E2839" />
          <rect x="21" y="20" width="1" height="1" fill="#111722" />
          <rect x="21" y="24" width="1" height="1" fill="#111722" />
        </>
      )
  }
}

function SeatedArms({
  armPose,
  skin,
  palette,
}: {
  armPose: ArmPose
  skin: string
  palette: SleevePalette
}) {
  const { sleeve, cuff } = palette

  if (armPose === 'win') {
    return (
      <>
        <g className="mj-arm-l">
          <rect x="12" y="14" width="3" height="6" fill={sleeve} />
          <rect x="10" y="11" width="3" height="4" fill={sleeve} />
          {cuff && <rect x="10" y="11" width="3" height="1" fill={cuff} />}
          <rect x="10" y="9" width="3" height="2" fill={skin} />
        </g>
        <g className="mj-arm-r">
          <rect x="29" y="14" width="3" height="6" fill={sleeve} />
          <rect x="31" y="11" width="3" height="4" fill={sleeve} />
          {cuff && <rect x="31" y="11" width="3" height="1" fill={cuff} />}
          <rect x="31" y="9" width="3" height="2" fill={skin} />
        </g>
      </>
    )
  }

  if (armPose === 'think') {
    return (
      <>
        {/* Left arm resting calmly on the mahogany edge */}
        <g className="mj-arm-l">
          <rect x="12" y="17" width="3" height="9" fill={sleeve} />
          <rect x="13" y="25" width="5" height="3" fill={sleeve} />
          {cuff && <rect x="17" y="25" width="1" height="3" fill={cuff} />}
          <rect x="18" y="26" width="3" height="3" fill={skin} />
        </g>
        {/* Right arm bent upward with pixel hand resting near chin */}
        <g className="mj-arm-r">
          <rect x="29" y="17" width="3" height="7" fill={sleeve} />
          <rect x="28" y="16" width="3" height="5" fill={sleeve} />
          {cuff && <rect x="27" y="16" width="2" height="1" fill={cuff} />}
          <rect x="25" y="13" width="3" height="3" fill={skin} />
        </g>
      </>
    )
  }

  if (armPose === 'draw') {
    return (
      <>
        <g className="mj-arm-l">
          <rect x="12" y="17" width="3" height="9" fill={sleeve} />
          <rect x="13" y="25" width="5" height="3" fill={sleeve} />
          {cuff && <rect x="17" y="25" width="1" height="3" fill={cuff} />}
          <rect x="18" y="26" width="3" height="3" fill={skin} />
        </g>
        {/* Right arm extending to draw a back-facing generic mini tile */}
        <g className="mj-arm-r">
          <rect x="29" y="17" width="3" height="8" fill={sleeve} />
          <rect x="30" y="23" width="4" height="4" fill={sleeve} />
          {cuff && <rect x="33" y="24" width="1" height="3" fill={cuff} />}
          <rect x="34" y="25" width="3" height="3" fill={skin} />
          {/* Generic tile back (never reveals face) */}
          <rect x="36" y="24" width="3" height="4" fill="#185C4E" />
          <rect x="36" y="24" width="3" height="1" fill="#F2E4C4" />
        </g>
      </>
    )
  }

  if (armPose === 'discard') {
    return (
      <>
        <g className="mj-arm-l">
          <rect x="12" y="17" width="3" height="9" fill={sleeve} />
          <rect x="13" y="25" width="5" height="3" fill={sleeve} />
          {cuff && <rect x="17" y="25" width="1" height="3" fill={cuff} />}
          <rect x="18" y="26" width="3" height="3" fill={skin} />
        </g>
        {/* Dominant arm reaching forward to place a tile on the baize */}
        <g className="mj-arm-r">
          <rect x="29" y="17" width="3" height="9" fill={sleeve} />
          <rect x="28" y="25" width="5" height="4" fill={sleeve} />
          {cuff && <rect x="28" y="28" width="4" height="1" fill={cuff} />}
          <rect x="28" y="29" width="4" height="3" fill={skin} />
        </g>
      </>
    )
  }

  if (armPose === 'call') {
    return (
      <>
        {/* Confident forward table stance on pong / kong / chase */}
        <g className="mj-arm-l">
          <rect x="11" y="17" width="4" height="8" fill={sleeve} />
          <rect x="10" y="24" width="6" height="4" fill={sleeve} />
          {cuff && <rect x="11" y="27" width="4" height="1" fill={cuff} />}
          <rect x="12" y="28" width="4" height="3" fill={skin} />
        </g>
        <g className="mj-arm-r">
          <rect x="29" y="17" width="4" height="8" fill={sleeve} />
          <rect x="28" y="24" width="6" height="4" fill={sleeve} />
          {cuff && <rect x="29" y="27" width="4" height="1" fill={cuff} />}
          <rect x="28" y="28" width="4" height="3" fill={skin} />
        </g>
      </>
    )
  }

  // Calm seated resting pose on the table edge
  return (
    <>
      <g className="mj-arm-l">
        <rect x="12" y="17" width="3" height="9" fill={sleeve} />
        <rect x="13" y="25" width="5" height="3" fill={sleeve} />
        {cuff && <rect x="17" y="25" width="1" height="3" fill={cuff} />}
        <rect x="18" y="26" width="3" height="3" fill={skin} />
      </g>
      <g className="mj-arm-r">
        <rect x="29" y="17" width="3" height="9" fill={sleeve} />
        <rect x="26" y="25" width="5" height="3" fill={sleeve} />
        {cuff && <rect x="26" y="25" width="1" height="3" fill={cuff} />}
        <rect x="23" y="26" width="3" height="3" fill={skin} />
      </g>
    </>
  )
}

function TableRimBar({ active }: { active: boolean }) {
  return (
    <g className="mj-table-rim">
      <rect x="5" y="29" width="34" height="1" fill={active ? '#E8C57B' : '#B78C4F'} />
      <rect x="4" y="30" width="36" height="2" fill="#6B3922" />
      <rect x="6" y="30" width="32" height="1" fill="#8C5131" />
      <rect x="4" y="32" width="36" height="1" fill="#3B1D10" />
    </g>
  )
}

function MoodAccents({ mood }: { mood: SeatMood }) {
  if (mood === 'win') {
    return (
      <g className="mj-sitter-accents">
        {/* Golden pixel sparkles + tiny coral heart */}
        <rect x="6" y="4" width="1" height="3" fill="#FFE694" />
        <rect x="5" y="5" width="3" height="1" fill="#FFE694" />
        <rect x="37" y="3" width="1" height="3" fill="#FFF3C8" />
        <rect x="36" y="4" width="3" height="1" fill="#FFF3C8" />
        <rect x="34" y="9" width="1" height="1" fill="#E67A6E" />
        <rect x="36" y="9" width="1" height="1" fill="#E67A6E" />
        <rect x="34" y="10" width="3" height="1" fill="#E67A6E" />
        <rect x="35" y="11" width="1" height="1" fill="#E67A6E" />
      </g>
    )
  }
  if (mood === 'pong' || mood === 'kong' || mood === 'chase') {
    const tone = mood === 'kong' ? '#FFE18C' : mood === 'chase' ? '#F5A56E' : '#96E4BE'
    return (
      <g className="mj-sitter-accents">
        <rect x="7" y="7" width="1" height="3" fill={tone} />
        <rect x="6" y="8" width="3" height="1" fill={tone} />
        <rect x="36" y="7" width="1" height="3" fill={tone} />
        <rect x="35" y="8" width="3" height="1" fill={tone} />
      </g>
    )
  }
  return null
}

function SeatedPixelCharacter({
  kind,
  outfit,
  mood,
  active,
  blinking,
  practicePartner,
}: {
  kind: CharacterKind
  outfit: PetOutfit
  mood: SeatMood
  active: boolean
  blinking: boolean
  practicePartner: boolean
}) {
  const isGirl = kind === 'girl'
  const skin = isGirl ? '#FBE2CF' : '#F7D9C2'
  const neck = isGirl ? '#ECC5AA' : '#E6BD9F'
  const sleevePalette = isGirl ? GIRL_SLEEVES[outfit] : BOY_SLEEVES[outfit]
  const eyeMode = eyeModeForMood(mood, blinking)
  const armPose = armPoseForMood(mood)
  const rosy = mood === 'win' || mood === 'kong' || mood === 'pong'

  return (
    <svg viewBox="0 0 44 34" shapeRendering="crispEdges" aria-hidden="true" className="mj-sitter-svg">
      <ChairBack kind={kind} active={active} />

      <g className="mj-sitter-body">
        {/* === Headwear behind crown (Girl) === */}
        {isGirl && outfit === 'cozy' && (
          <>
            <rect x="18" y="0" width="8" height="1" fill="#E8D8C6" />
            <rect x="16" y="1" width="12" height="2" fill="#F8EEE2" />
            <rect x="21" y="0" width="2" height="1" fill="#C9975B" />
          </>
        )}
        {isGirl && outfit === 'pajamas' && (
          <>
            <rect x="17" y="0" width="2" height="3" fill="#F7C6CA" />
            <rect x="25" y="0" width="2" height="3" fill="#F7C6CA" />
            <rect x="17" y="1" width="1" height="1" fill="#FFFDF9" />
            <rect x="26" y="1" width="1" height="1" fill="#FFFDF9" />
          </>
        )}

        {/* === Hair base === */}
        {isGirl ? (
          <>
            <rect x="17" y="2" width="10" height="1" fill="#171417" />
            <rect x="15" y="3" width="14" height="2" fill="#171417" />
            <rect x="18" y="3" width="8" height="1" fill="#2C2730" />
            <rect x="14" y="5" width="16" height="9" fill="#171417" />
            <rect x="14" y="14" width="3" height="5" fill="#171417" />
            <rect x="27" y="14" width="3" height="5" fill="#171417" />
            <rect x="15" y="19" width="2" height="1" fill="#0F0D10" />
            <rect x="27" y="19" width="2" height="1" fill="#0F0D10" />
          </>
        ) : (
          <>
            <rect x="21" y="0" width="2" height="1" fill="#312C2E" />
            <rect x="20" y="1" width="3" height="1" fill="#1B1819" />
            <rect x="17" y="2" width="10" height="1" fill="#1B1819" />
            <rect x="15" y="3" width="14" height="3" fill="#1B1819" />
            <rect x="18" y="3" width="7" height="1" fill="#312C2E" />
            <rect x="20" y="4" width="3" height="1" fill="#433D40" />
            <rect x="15" y="6" width="2" height="3" fill="#1B1819" />
            <rect x="27" y="6" width="2" height="3" fill="#1B1819" />
            <rect x="15" y="9" width="2" height="2" fill="#ECC5AA" />
            <rect x="27" y="9" width="2" height="2" fill="#ECC5AA" />
          </>
        )}

        {/* === Face & neck === */}
        <rect x="17" y={isGirl ? 5 : 6} width="10" height={isGirl ? 8 : 7} fill={skin} />
        <rect x="18" y="13" width="8" height="2" fill={skin} />
        <rect x="19" y="14" width="6" height="1" fill={neck} />
        <rect x="20" y="15" width="4" height="1" fill={neck} />

        {/* === Bangs & brows === */}
        {isGirl ? (
          <>
            <rect x="17" y="5" width="2" height="3" fill="#171417" />
            <rect x="20" y="5" width="1" height="3" fill="#171417" />
            <rect x="22" y="5" width="2" height="3" fill="#171417" />
            <rect x="25" y="5" width="2" height="3" fill="#171417" />
            <rect x="18" y="8" width="2" height="1" fill="#3A2D2A" fillOpacity="0.65" />
            <rect x="24" y="8" width="2" height="1" fill="#3A2D2A" fillOpacity="0.65" />
          </>
        ) : (
          <>
            <rect x="17" y="6" width="2" height="1" fill="#1B1819" />
            <rect x="20" y="6" width="2" height="1" fill="#1B1819" />
            <rect x="23" y="6" width="2" height="1" fill="#1B1819" />
            <rect x="26" y="6" width="1" height="1" fill="#1B1819" />
            <rect x="17" y="7" width="3" height="1" fill="#1F1918" />
            <rect x="24" y="7" width="3" height="1" fill="#1F1918" />
          </>
        )}

        {/* === Eyes, cheeks, mouth === */}
        <SeatedEyes mode={eyeMode} />
        <rect
          x="17"
          y="11"
          width="2"
          height="1"
          fill={rosy ? '#E6766E' : isGirl ? '#F1A19A' : '#EEAA9F'}
        />
        <rect
          x="25"
          y="11"
          width="2"
          height="1"
          fill={rosy ? '#E6766E' : isGirl ? '#F1A19A' : '#EEAA9F'}
        />
        {mood === 'win' || mood === 'kong' || mood === 'pong' ? (
          <>
            <rect x="20" y="12" width="4" height="1" fill={isGirl ? '#D97B73' : '#C97E70'} />
            <rect x="21" y="13" width="2" height="1" fill={isGirl ? '#E8948C' : '#DF9588'} />
          </>
        ) : mood === 'think' || mood === 'decide' ? (
          <rect x="21" y="13" width="1" height="1" fill={isGirl ? '#C97B73' : '#BA7A6C'} />
        ) : (
          <rect x="21" y="13" width="2" height="1" fill={isGirl ? '#D9867E' : '#C98474'} />
        )}

        {/* === Outfit headwear overlays === */}
        {isGirl && outfit === 'flowers' && (
          <>
            <rect x="17" y="3" width="10" height="1" fill="#638B72" />
            <rect x="24" y="2" width="3" height="2" fill="#FFFDF9" />
            <rect x="25" y="3" width="1" height="1" fill="#C8685A" />
            <rect x="18" y="2" width="2" height="2" fill="#F2B1A4" />
          </>
        )}
        {isGirl && outfit === 'starlight' && (
          <>
            <rect x="19" y="2" width="6" height="1" fill="#E2B278" />
            <rect x="21" y="1" width="2" height="2" fill="#FFF3C8" />
          </>
        )}
        {isGirl && outfit === 'sailor' && (
          <>
            <rect x="25" y="4" width="3" height="1" fill="#253D63" />
            <rect x="26" y="3" width="1" height="3" fill="#C8685A" />
          </>
        )}
        {isGirl && outfit === 'hanfu' && (
          <>
            <rect x="15" y="3" width="2" height="2" fill="#9FD1BA" />
            <rect x="27" y="3" width="2" height="2" fill="#9FD1BA" />
            <rect x="15" y="4" width="1" height="1" fill="#FFFDF9" />
            <rect x="28" y="4" width="1" height="1" fill="#FFFDF9" />
          </>
        )}
        {isGirl && outfit === 'street' && (
          <>
            <rect x="17" y="1" width="10" height="1" fill="#3B3D47" />
            <rect x="14" y="6" width="2" height="4" fill="#C8685A" />
            <rect x="28" y="6" width="2" height="4" fill="#C8685A" />
            <rect x="14" y="7" width="1" height="2" fill="#EAE1D5" />
            <rect x="29" y="7" width="1" height="2" fill="#EAE1D5" />
          </>
        )}
        {!isGirl && outfit === 'cozy' && (
          <>
            <rect x="16" y="1" width="12" height="2" fill="#463C37" />
            <rect x="15" y="3" width="14" height="2" fill="#63554E" />
          </>
        )}
        {!isGirl && outfit === 'hanfu' && (
          <>
            <rect x="19" y="1" width="6" height="2" fill="#354D73" />
            <rect x="21" y="0" width="2" height="1" fill="#9FD1BA" />
          </>
        )}
        {!isGirl && outfit === 'pajamas' && (
          <>
            <rect x="17" y="4" width="10" height="2" fill="#5D89B3" />
            <rect x="18" y="4" width="3" height="1" fill="#FFFDF9" />
            <rect x="23" y="4" width="3" height="1" fill="#FFFDF9" />
          </>
        )}
        {!isGirl && outfit === 'street' && (
          <>
            <rect x="16" y="1" width="12" height="3" fill="#C8685A" />
            <rect x="15" y="4" width="14" height="1" fill="#A84C40" />
            <rect x="19" y="4" width="10" height="1" fill="#8C3D33" />
          </>
        )}

        {/* === Seated upper torso === */}
        {isGirl ? <GirlTorso outfit={outfit} /> : <BoyTorso outfit={outfit} />}

        {/* Subtle jade bamboo lapel pin when practicing with 阿竹 */}
        {practicePartner && (
          <>
            <rect x="25" y="19" width="2" height="1" fill="#6DC098" />
            <rect x="26" y="18" width="1" height="1" fill="#B5EDD0" />
          </>
        )}

        {/* === Tabletop rim beneath forearms (arms overlap rim naturally) === */}
        <TableRimBar active={active} />

        {/* === Articulated seated arms & hands === */}
        <SeatedArms armPose={armPose} skin={skin} palette={sleevePalette} />
      </g>

      <MoodAccents mood={mood} />
    </svg>
  )
}

function KittenSprite({ state, blinking }: { state: CatState; blinking: boolean }) {
  if (state === 'nap') {
    return (
      <svg viewBox="0 0 34 26" shapeRendering="crispEdges" aria-hidden="true" className="mj-cat-svg">
        {/* Subtle floating sleepy pixel z */}
        <g className="mj-cat-zzz">
          <rect x="21" y="4" width="3" height="1" fill="#FFE9B5" fillOpacity="0.85" />
          <rect x="22" y="5" width="1" height="1" fill="#FFE9B5" fillOpacity="0.85" />
          <rect x="21" y="6" width="3" height="1" fill="#FFE9B5" fillOpacity="0.85" />
          <rect x="26" y="1" width="2" height="1" fill="#FFE9B5" fillOpacity="0.6" />
          <rect x="26" y="2" width="2" height="1" fill="#FFE9B5" fillOpacity="0.6" />
        </g>
        {/* Rail ledge */}
        <rect x="2" y="22" width="30" height="2" fill="#6D3A22" />
        <rect x="3" y="22" width="28" height="1" fill="#A66D3F" />
        <rect x="2" y="24" width="30" height="1" fill="#3B1D10" />
        {/* Curled tail */}
        <g className="mj-cat-tail">
          <rect x="23" y="18" width="5" height="3" fill="#533847" />
          <rect x="24" y="19" width="4" height="2" fill="#E2955E" />
          <rect x="27" y="17" width="3" height="3" fill="#533847" />
          <rect x="28" y="18" width="2" height="2" fill="#FFF0D7" />
        </g>
        {/* Cozy curled tabby loaf */}
        <g className="mj-cat-body">
          <rect x="6" y="12" width="18" height="10" fill="#533847" />
          <rect x="7" y="13" width="16" height="8" fill="#E2955E" />
          <rect x="13" y="13" width="2" height="3" fill="#B86A3D" />
          <rect x="17" y="14" width="2" height="3" fill="#B86A3D" />
          {/* Tucked sleeping head & ears */}
          <rect x="6" y="10" width="3" height="3" fill="#533847" />
          <rect x="12" y="10" width="3" height="3" fill="#533847" />
          <rect x="7" y="11" width="1" height="2" fill="#E2955E" />
          <rect x="13" y="11" width="1" height="2" fill="#E2955E" />
          <rect x="7" y="13" width="8" height="7" fill="#F2B47E" />
          <rect x="8" y="17" width="6" height="3" fill="#FFF0D7" />
          {/* Closed eyes & tiny pink nose */}
          <rect x="8" y="16" width="2" height="1" fill="#533847" />
          <rect x="12" y="16" width="2" height="1" fill="#533847" />
          <rect x="10" y="17" width="1" height="1" fill="#C96A76" />
          {/* Teal collar peek + gold bell */}
          <rect x="15" y="19" width="4" height="2" fill="#428783" />
          <rect x="15" y="20" width="2" height="1" fill="#FFD478" />
        </g>
      </svg>
    )
  }

  if (state === 'peek') {
    return (
      <svg viewBox="0 0 34 26" shapeRendering="crispEdges" aria-hidden="true" className="mj-cat-svg">
        {/* Tail peeking playfully on the right */}
        <g className="mj-cat-tail">
          <rect x="24" y="14" width="4" height="8" fill="#533847" />
          <rect x="25" y="15" width="2" height="7" fill="#E2955E" />
          <rect x="25" y="11" width="4" height="4" fill="#533847" />
          <rect x="26" y="12" width="2" height="3" fill="#FFF0D7" />
        </g>
        {/* Head peeking up above rail */}
        <g className="mj-cat-body">
          <rect x="8" y="8" width="4" height="4" fill="#533847" />
          <rect x="19" y="8" width="4" height="4" fill="#533847" />
          <rect x="9" y="9" width="2" height="3" fill="#E2955E" />
          <rect x="20" y="9" width="2" height="3" fill="#E2955E" />
          <rect x="10" y="10" width="1" height="1" fill="#C96A76" />
          <rect x="20" y="10" width="1" height="1" fill="#C96A76" />
          <rect x="7" y="11" width="17" height="11" fill="#533847" />
          <rect x="8" y="12" width="15" height="9" fill="#E2955E" />
          {/* Cream muzzle */}
          <rect x="12" y="15" width="7" height="6" fill="#FFF0D7" />
          <rect x="11" y="17" width="9" height="4" fill="#FFF0D7" />
          {/* Curious eyes */}
          {blinking ? (
            <>
              <rect x="10" y="16" width="2" height="1" fill="#533847" />
              <rect x="19" y="16" width="2" height="1" fill="#533847" />
            </>
          ) : (
            <>
              <rect x="10" y="14" width="2" height="3" fill="#533847" />
              <rect x="10" y="14" width="1" height="1" fill="#FFFDF9" />
              <rect x="19" y="14" width="2" height="3" fill="#533847" />
              <rect x="19" y="14" width="1" height="1" fill="#FFFDF9" />
            </>
          )}
          <rect x="15" y="17" width="1" height="1" fill="#C96A76" />
          <rect x="9" y="18" width="1" height="1" fill="#C96A76" fillOpacity="0.6" />
          <rect x="21" y="18" width="1" height="1" fill="#C96A76" fillOpacity="0.6" />
          {/* Teal collar + bell */}
          <rect x="11" y="20" width="9" height="2" fill="#428783" />
          <rect x="14" y="21" width="3" height="1" fill="#FFD478" />
        </g>
        {/* Rail ledge with little cream paws gripping the rim */}
        <rect x="2" y="22" width="30" height="2" fill="#6D3A22" />
        <rect x="3" y="22" width="28" height="1" fill="#A66D3F" />
        <rect x="2" y="24" width="30" height="1" fill="#3B1D10" />
        <rect x="9" y="20" width="4" height="3" fill="#533847" />
        <rect x="10" y="21" width="2" height="2" fill="#FFF0D7" />
        <rect x="18" y="20" width="4" height="3" fill="#533847" />
        <rect x="19" y="21" width="2" height="2" fill="#FFF0D7" />
      </svg>
    )
  }

  if (state === 'cheer') {
    return (
      <svg viewBox="0 0 34 26" shapeRendering="crispEdges" aria-hidden="true" className="mj-cat-svg">
        {/* Sparkle */}
        <rect x="5" y="3" width="1" height="3" fill="#FFE694" />
        <rect x="4" y="4" width="3" height="1" fill="#FFE694" />
        {/* Rail ledge */}
        <rect x="2" y="22" width="30" height="2" fill="#6D3A22" />
        <rect x="3" y="22" width="28" height="1" fill="#A66D3F" />
        <rect x="2" y="24" width="30" height="1" fill="#3B1D10" />
        {/* Happy raised tail */}
        <g className="mj-cat-tail">
          <rect x="23" y="13" width="4" height="8" fill="#533847" />
          <rect x="24" y="14" width="2" height="6" fill="#E2955E" />
          <rect x="25" y="9" width="4" height="5" fill="#533847" />
          <rect x="26" y="10" width="2" height="3" fill="#FFF0D7" />
        </g>
        <g className="mj-cat-body">
          {/* Ears & head */}
          <rect x="8" y="5" width="3" height="3" fill="#533847" />
          <rect x="18" y="5" width="3" height="3" fill="#533847" />
          <rect x="9" y="6" width="1" height="2" fill="#E2955E" />
          <rect x="19" y="6" width="1" height="2" fill="#E2955E" />
          <rect x="7" y="7" width="15" height="9" fill="#533847" />
          <rect x="8" y="8" width="13" height="7" fill="#E2955E" />
          <rect x="11" y="11" width="7" height="4" fill="#FFF0D7" />
          {/* Happy curved ^ ^ eyes */}
          <rect x="9" y="11" width="1" height="1" fill="#533847" />
          <rect x="10" y="10" width="1" height="1" fill="#533847" />
          <rect x="11" y="11" width="1" height="1" fill="#533847" />
          <rect x="17" y="11" width="1" height="1" fill="#533847" />
          <rect x="18" y="10" width="1" height="1" fill="#533847" />
          <rect x="19" y="11" width="1" height="1" fill="#533847" />
          <rect x="14" y="12" width="1" height="1" fill="#C96A76" />
          <rect x="8" y="12" width="2" height="1" fill="#E67A6E" />
          <rect x="19" y="12" width="2" height="1" fill="#E67A6E" />
          {/* Sitting body + teal collar + gold bell */}
          <rect x="8" y="16" width="15" height="6" fill="#533847" />
          <rect x="9" y="16" width="13" height="5" fill="#E2955E" />
          <rect x="11" y="17" width="6" height="4" fill="#FFF0D7" />
          <rect x="9" y="15" width="11" height="2" fill="#428783" />
          <rect x="13" y="16" width="3" height="2" fill="#FFD478" />
          {/* Playful raised paw */}
          <rect x="5" y="14" width="4" height="3" fill="#533847" />
          <rect x="6" y="15" width="2" height="2" fill="#FFF0D7" />
        </g>
      </svg>
    )
  }

  // Default: 'rest' (趴边 — lounging on the table rail with cream paws draped over the edge)
  return (
    <svg viewBox="0 0 34 26" shapeRendering="crispEdges" aria-hidden="true" className="mj-cat-svg">
      {/* Gentle swaying ginger tail with cream tip */}
      <g className="mj-cat-tail">
        <rect x="24" y="14" width="4" height="7" fill="#533847" />
        <rect x="25" y="15" width="2" height="5" fill="#E2955E" />
        <rect x="26" y="10" width="4" height="5" fill="#533847" />
        <rect x="27" y="11" width="2" height="3" fill="#FFF0D7" />
      </g>
      {/* Lounging tabby body */}
      <g className="mj-cat-body">
        <rect x="7" y="13" width="18" height="9" fill="#533847" />
        <rect x="8" y="14" width="16" height="7" fill="#E2955E" />
        <rect x="16" y="14" width="2" height="3" fill="#B86A3D" />
        <rect x="20" y="15" width="2" height="2" fill="#B86A3D" />
        {/* Head resting forward */}
        <rect x="5" y="7" width="3" height="3" fill="#533847" />
        <rect x="13" y="7" width="3" height="3" fill="#533847" />
        <rect x="6" y="8" width="1" height="2" fill="#E2955E" />
        <rect x="14" y="8" width="1" height="2" fill="#E2955E" />
        <rect x="4" y="9" width="13" height="9" fill="#533847" />
        <rect x="5" y="10" width="11" height="7" fill="#F2B47E" />
        <rect x="7" y="14" width="7" height="3" fill="#FFF0D7" />
        {blinking ? (
          <>
            <rect x="6" y="13" width="2" height="1" fill="#533847" />
            <rect x="12" y="13" width="2" height="1" fill="#533847" />
          </>
        ) : (
          <>
            <rect x="6" y="12" width="2" height="2" fill="#533847" />
            <rect x="6" y="12" width="1" height="1" fill="#FFFDF9" />
            <rect x="12" y="12" width="2" height="2" fill="#533847" />
            <rect x="12" y="12" width="1" height="1" fill="#FFFDF9" />
          </>
        )}
        <rect x="10" y="14" width="1" height="1" fill="#C96A76" />
        <rect x="5" y="14" width="1" height="1" fill="#C96A76" fillOpacity="0.6" />
        <rect x="14" y="14" width="1" height="1" fill="#C96A76" fillOpacity="0.6" />
        {/* Teal collar + golden bell */}
        <rect x="12" y="17" width="6" height="2" fill="#428783" />
        <rect x="13" y="18" width="2" height="2" fill="#FFD478" />
      </g>
      {/* Mahogany rail ledge */}
      <rect x="2" y="21" width="30" height="2" fill="#6D3A22" />
      <rect x="3" y="21" width="28" height="1" fill="#A66D3F" />
      <rect x="2" y="23" width="30" height="1" fill="#3B1D10" />
      {/* Little cream paws draped comfortably over the rail edge */}
      <rect x="6" y="20" width="4" height="4" fill="#533847" />
      <rect x="7" y="21" width="2" height="2" fill="#FFF0D7" />
      <rect x="11" y="20" width="4" height="4" fill="#533847" />
      <rect x="12" y="21" width="2" height="2" fill="#FFF0D7" />
    </svg>
  )
}

function TableKitten({ g, reducedMotion }: { g: Match; reducedMotion: boolean }) {
  const reaction = deriveCatReaction(g)
  const [ambient, setAmbient] = useState<CatState>('rest')
  const [expiredKey, setExpiredKey] = useState<string | null>(null)
  const blinking = usePeriodicBlink(reducedMotion, 2900)

  // Gentle ambient cycle: rest -> peek -> rest -> nap (disabled under reduced motion).
  useEffect(() => {
    if (reducedMotion) {
      setAmbient('rest')
      return
    }
    const sequence: { state: CatState; ms: number }[] = [
      { state: 'rest', ms: 9500 },
      { state: 'peek', ms: 4200 },
      { state: 'rest', ms: 8500 },
      { state: 'nap', ms: 10500 },
    ]
    let index = 0
    let timerId = 0
    const step = () => {
      const current = sequence[index % sequence.length]
      setAmbient(current.state)
      index += 1
      timerId = window.setTimeout(step, current.ms)
    }
    step()
    return () => window.clearTimeout(timerId)
  }, [reducedMotion])

  const reactionKey = `${g.id}:${reaction.burstKey}`

  // Public table event reactions (pong / confirmed kong / chase / hu).
  // Key-matched expiry guarantees zero stale transition frames across moves.
  useEffect(() => {
    if (!reaction.state || reducedMotion) return
    const ms = reaction.state === 'cheer' ? 3200 : 2400
    const timer = window.setTimeout(() => setExpiredKey(reactionKey), ms)
    return () => window.clearTimeout(timer)
  }, [reactionKey, reaction.state, reducedMotion])

  const activeBurst =
    reaction.state && (reducedMotion || expiredKey !== reactionKey) ? reaction.state : null
  const state: CatState = activeBurst ?? (reducedMotion ? 'rest' : ambient)

  return (
    <div
      className="mj-cat-perch"
      data-testid="mj-table-cat"
      data-cat-state={state}
      aria-hidden="true"
    >
      <KittenSprite state={state} blinking={blinking} />
    </div>
  )
}

/**
 * Far-end seated opponent + rail-side kitten, layered cleanly behind `.mj-rack.far`.
 */
export function FarTableStage({
  g,
  seat,
  names,
  sharedOutfit,
}: {
  g: Match
  seat: Seat
  names: Names
  sharedOutfit?: string | null
}) {
  const enemy = other(seat)
  const outfit = useCoupleOutfit(sharedOutfit)
  const reducedMotion = useReducedMotion()
  const presence = deriveSeatPresence(g, seat, enemy, names[enemy], 0)
  const mood = useSettledMood(g.id, presence, reducedMotion)
  const blinking = usePeriodicBlink(reducedMotion, 1800)

  return (
    <div className="mj-far-stage" aria-hidden="true">
      <div
        key={presence.actionKey}
        className={`mj-sitter mj-sitter-far${presence.active ? ' is-turn' : ''}`}
        data-testid="mj-sitter-far"
        data-character={presence.kind}
        data-outfit={outfit}
        data-mood={mood}
        aria-hidden="true"
      >
        <SeatedPixelCharacter
          kind={presence.kind}
          outfit={outfit}
          mood={mood}
          active={presence.active}
          blinking={blinking}
          practicePartner={presence.practicePartner}
        />
      </div>
      <TableKitten g={g} reducedMotion={reducedMotion} />
    </div>
  )
}

/**
 * Near-end seated local player, docked right beside the local PlayerLine.
 */
export function NearTableSitter({
  g,
  seat,
  names,
  selectedCount,
  sharedOutfit,
}: {
  g: Match
  seat: Seat
  names: Names
  selectedCount: number
  sharedOutfit?: string | null
}) {
  const outfit = useCoupleOutfit(sharedOutfit)
  const reducedMotion = useReducedMotion()
  const presence = deriveSeatPresence(g, seat, seat, names[seat], selectedCount)
  const mood = useSettledMood(g.id, presence, reducedMotion)
  const blinking = usePeriodicBlink(reducedMotion, 3300)

  return (
    <div
      key={presence.actionKey}
      className={`mj-sitter mj-sitter-near${presence.active ? ' is-turn' : ''}`}
      data-testid="mj-sitter-near"
      data-character={presence.kind}
      data-outfit={outfit}
      data-mood={mood}
      aria-hidden="true"
    >
      <SeatedPixelCharacter
        kind={presence.kind}
        outfit={outfit}
        mood={mood}
        active={presence.active}
        blinking={blinking}
        practicePartner={false}
      />
    </div>
  )
}
