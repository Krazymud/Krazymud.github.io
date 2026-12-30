import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { portraitStrip, type PortraitMood } from './cast'
import './portraitMotion.css'

type Frame = 0 | 1 | 2 | 3
type Phase = 'rest' | 'quirk' | 'pop' | 'hold'
type PreviewStep = 'quirk' | 'call' | 'win' | 'loss'
type Persona = 'duck' | 'boss' | 'shiba' | 'panda' | 'puffer' | 'chili' | 'dice' | 'granny'

interface Profile {
  persona: Persona
  idleDelay: number
  idlePeriod: number
  quirkMs: number
  callMs: number
  previewDelay: number
  previewRest: number
  previewBeat: number
  previewCycle: readonly PreviewStep[]
}

const PROFILES: Record<number, Profile> = {
  // 4 · 熬夜鸭
  4: {
    persona: 'duck',
    idleDelay: 1700,
    idlePeriod: 4800,
    quirkMs: 900,
    callMs: 840,
    previewDelay: 420,
    previewRest: 3100,
    previewBeat: 1350,
    previewCycle: ['quirk', 'loss', 'win', 'call'],
  },
  // 5 · 豚总
  5: {
    persona: 'boss',
    idleDelay: 2900,
    idlePeriod: 5300,
    quirkMs: 940,
    callMs: 860,
    previewDelay: 4300,
    previewRest: 3650,
    previewBeat: 1480,
    previewCycle: ['quirk', 'win', 'call', 'loss'],
  },
  // 6 · 柴不服
  6: {
    persona: 'shiba',
    idleDelay: 2150,
    idlePeriod: 3900,
    quirkMs: 680,
    callMs: 820,
    previewDelay: 5080,
    previewRest: 3050,
    previewBeat: 1350,
    previewCycle: ['loss', 'call', 'win', 'quirk'],
  },
  // 7 · 笑到打滚 (熊猫)
  7: {
    persona: 'panda',
    idleDelay: 1350,
    idlePeriod: 3600,
    quirkMs: 820,
    callMs: 860,
    previewDelay: 1180,
    previewRest: 2750,
    previewBeat: 1440,
    previewCycle: ['win', 'quirk', 'call', 'loss'],
  },
  // 9 · 一碰就炸 (河豚)
  9: {
    persona: 'puffer',
    idleDelay: 2550,
    idlePeriod: 3500,
    quirkMs: 640,
    callMs: 800,
    previewDelay: 2740,
    previewRest: 2900,
    previewBeat: 1380,
    previewCycle: ['loss', 'quirk', 'call', 'win'],
  },
  // 23 · 辣翻天
  23: {
    persona: 'chili',
    idleDelay: 1950,
    idlePeriod: 3800,
    quirkMs: 660,
    callMs: 820,
    previewDelay: 1960,
    previewRest: 3300,
    previewBeat: 1320,
    previewCycle: ['call', 'win', 'quirk', 'loss'],
  },
  // 32 · 骰子大王
  32: {
    persona: 'dice',
    idleDelay: 3350,
    idlePeriod: 4100,
    quirkMs: 740,
    callMs: 860,
    previewDelay: 3520,
    previewRest: 3450,
    previewBeat: 1360,
    previewCycle: ['win', 'call', 'quirk', 'loss'],
  },
  // 36 · 卷王奶奶
  36: {
    persona: 'granny',
    idleDelay: 3900,
    idlePeriod: 4500,
    quirkMs: 780,
    callMs: 840,
    previewDelay: 5860,
    previewRest: 3250,
    previewBeat: 1400,
    previewCycle: ['call', 'quirk', 'win', 'loss'],
  },
}

const PERSONA_ORDER: readonly Persona[] = ['duck', 'boss', 'shiba', 'panda', 'puffer', 'chili', 'dice', 'granny']

function profileFor(id: number): Profile {
  const known = PROFILES[id]
  if (known) return known
  const slot = Math.abs(id) % PERSONA_ORDER.length
  return {
    persona: PERSONA_ORDER[slot],
    idleDelay: 1600 + slot * 370,
    idlePeriod: 3800 + slot * 230,
    quirkMs: 740,
    callMs: 840,
    previewDelay: 500 + slot * 760,
    previewRest: 2950 + slot * 140,
    previewBeat: 1360,
    previewCycle: ['quirk', 'win', 'call', 'loss'],
  }
}

/* ---------- Shared document visibility store (lazy listeners, zero leaks) ---------- */
const visibilityListeners = new Set<() => void>()
let pageVisible = typeof document === 'undefined' ? true : !document.hidden

function updateVisibility(next: boolean) {
  if (pageVisible === next) return
  pageVisible = next
  for (const listener of visibilityListeners) listener()
}

function onVisibilityChange() {
  updateVisibility(!document.hidden)
}

function onPageHide() {
  updateVisibility(false)
}

function onPageShow() {
  updateVisibility(!document.hidden)
}

function subscribePageVisible(listener: () => void) {
  if (typeof document === 'undefined') return () => {}
  if (visibilityListeners.size === 0) {
    pageVisible = !document.hidden
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
  }
  visibilityListeners.add(listener)
  return () => {
    visibilityListeners.delete(listener)
    if (visibilityListeners.size === 0) {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
    }
  }
}

function getPageVisible() {
  return pageVisible
}

function usePageVisible() {
  return useSyncExternalStore(subscribePageVisible, getPageVisible, () => true)
}

/* ---------- Shared IntersectionObserver (singleton, disconnects when empty) ---------- */
const observedTargets = new Map<Element, (inView: boolean) => void>()
let sharedObserver: IntersectionObserver | null = null

function observeViewport(el: Element, cb: (inView: boolean) => void) {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true)
    return () => {}
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const notify = observedTargets.get(entry.target)
          if (notify) notify(entry.isIntersecting)
        }
      },
      { threshold: 0.01 },
    )
  }
  observedTargets.set(el, cb)
  sharedObserver.observe(el)
  return () => {
    observedTargets.delete(el)
    sharedObserver?.unobserve(el)
    if (observedTargets.size === 0) {
      sharedObserver?.disconnect()
      sharedObserver = null
    }
  }
}

/* ---------- Shared strip preload & decode cache ---------- */
const readyStrips = new Set<string>()
const inflightStrips = new Map<string, Set<(ok: boolean) => void>>()

function loadStrip(src: string, onDone: (ok: boolean) => void): () => void {
  if (readyStrips.has(src)) {
    onDone(true)
    return () => {}
  }
  let waiters = inflightStrips.get(src)
  if (waiters) {
    waiters.add(onDone)
    return () => {
      waiters?.delete(onDone)
    }
  }
  waiters = new Set([onDone])
  inflightStrips.set(src, waiters)

  const img = new Image()
  img.decoding = 'async'
  let settled = false

  const finish = (ok: boolean) => {
    if (settled) return
    settled = true
    img.onload = null
    img.onerror = null
    if (ok) readyStrips.add(src)
    const pending = inflightStrips.get(src)
    inflightStrips.delete(src)
    if (pending) {
      for (const notify of pending) notify(ok)
    }
  }

  img.onerror = () => finish(false)
  img.onload = () => {
    if (typeof img.decode === 'function') {
      void img.decode().then(
        () => finish(true),
        () => finish(false),
      )
    } else {
      finish(true)
    }
  }
  img.src = src

  return () => {
    waiters?.delete(onDone)
  }
}

/* ---------- Timeline state machine (sparse setTimeout only, zero RAF) ---------- */
interface BeatState {
  frame: Frame
  visualMood: PortraitMood
  phase: Phase
  pulse: number
}

const REST_BEAT: BeatState = { frame: 0, visualMood: 'idle', phase: 'rest', pulse: 0 }

function stepToBeat(step: PreviewStep, pulse: number): BeatState {
  switch (step) {
    case 'quirk':
      return { frame: 1, visualMood: 'idle', phase: 'quirk', pulse }
    case 'call':
      return { frame: 1, visualMood: 'call', phase: 'pop', pulse }
    case 'win':
      return { frame: 2, visualMood: 'win', phase: 'hold', pulse }
    case 'loss':
      return { frame: 3, visualMood: 'loss', phase: 'hold', pulse }
  }
}

function rhythmJitter(index: number) {
  const mod = index % 3
  if (mod === 1) return 460
  if (mod === 2) return -310
  return 0
}

/* ---------- Reusable SVG accent styles ---------- */
function fxStyle(delayMs: number, tx?: number, ty?: number): CSSProperties {
  const style: Record<string, string> = { '--d': `${delayMs}ms` }
  if (tx !== undefined) style['--tx'] = `${tx}px`
  if (ty !== undefined) style['--ty'] = `${ty}px`
  return style as CSSProperties
}

function CallStars() {
  return (
    <g className="pm-call-layer">
      <path
        className="pm-call-ring"
        d="M 18 22 A 44 44 0 0 1 82 22"
        fill="none"
        stroke="#ffe58c"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="24 64"
      />
      <g transform="translate(20 20)">
        <g className="pm-call-star" style={fxStyle(0, -3.5, -3.5)}>
          <path d="M0 -8.5 Q1.3 -1.3 8.5 0 Q1.3 1.3 0 8.5 Q-1.3 1.3 -8.5 0 Q-1.3 -1.3 0 -8.5 Z" fill="#ffe98a" stroke="#a65b08" strokeWidth="1.2" />
        </g>
      </g>
      <g transform="translate(80 19)">
        <g className="pm-call-star" style={fxStyle(70, 3.5, -3.5)}>
          <path d="M0 -7.5 Q1.1 -1.1 7.5 0 Q1.1 1.1 0 7.5 Q-1.1 1.1 -7.5 0 Q-1.1 -1.1 0 -7.5 Z" fill="#fff1a8" stroke="#a65b08" strokeWidth="1.1" />
        </g>
      </g>
      <g transform="translate(85 57)" className="pm-minor">
        <g className="pm-call-star" style={fxStyle(130, 3.5, 1)}>
          <path d="M0 -5.5 Q0.9 -0.9 5.5 0 Q0.9 0.9 0 5.5 Q-0.9 0.9 -5.5 0 Q-0.9 -0.9 0 -5.5 Z" fill="#ffe070" stroke="#9e5308" strokeWidth="1" />
        </g>
      </g>
      <g transform="translate(15 61)" className="pm-minor">
        <g className="pm-call-star" style={fxStyle(170, -3.5, 1.5)}>
          <path d="M0 -5 Q0.8 -0.8 5 0 Q0.8 0.8 0 5 Q-0.8 0.8 -5 0 Q-0.8 -0.8 0 -5 Z" fill="#fff2b4" stroke="#9e5308" strokeWidth="1" />
        </g>
      </g>
    </g>
  )
}

function DuckFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const won = mood === 'win'
  const lost = mood === 'loss'
  return (
    <>
      <g transform="translate(79 20)">
        <g className="pm-duck-moon">
          <path
            d="M3 -7.2 A7.2 7.2 0 1 0 3 7.2 A5.2 5.2 0 1 1 3 -7.2 Z"
            fill={won ? '#ffea94' : '#cfe8ff'}
            stroke={won ? '#965c0b' : '#182b4d'}
            strokeWidth="1.3"
          />
        </g>
      </g>
      <g transform="translate(68 13)" className="pm-minor">
        <g className="pm-duck-star" style={fxStyle(300)}>
          <path d="M0 -4.2 L1.1 -1.1 L4.2 0 L1.1 1.1 L0 4.2 L-1.1 1.1 L-4.2 0 L-1.1 -1.1 Z" fill={won ? '#fff5be' : '#d8c8ff'} />
        </g>
      </g>
      {won && (
        <g transform="translate(21 21)">
          <g className="pm-duck-star" style={fxStyle(0)}>
            <path d="M0 -6.5 L1.5 -1.5 L6.5 0 L1.5 1.5 L0 6.5 L-1.5 1.5 L-6.5 0 L-1.5 -1.5 Z" fill="#ffef9e" stroke="#9c610d" strokeWidth="1" />
          </g>
        </g>
      )}
      {phase === 'quirk' && !lost && (
        <g key={`dq-${pulse}`} transform="translate(15 52)">
          <g className="pm-duck-drop pm-duck-drop-quirk">
            <path d="M0 -6.5 C3 -1.5 4.8 1.2 4.8 3.6 A4.8 4.8 0 1 1 -4.8 3.6 C-4.8 1.2 -3 -1.5 0 -6.5 Z" fill="#9cdbff" stroke="#183056" strokeWidth="1.2" />
            <circle cx="-1.5" cy="2.5" r="1.1" fill="#ffffff" />
          </g>
        </g>
      )}
      {lost && (
        <>
          <g transform="translate(15 47)">
            <g className="pm-duck-drop-loss" style={fxStyle(0)}>
              <path d="M0 -6.8 C3.2 -1.6 5 1.2 5 3.8 A5 5 0 1 1 -5 3.8 C-5 1.2 -3.2 -1.6 0 -6.8 Z" fill="#8ad4ff" stroke="#162d52" strokeWidth="1.2" />
              <circle cx="-1.5" cy="2.6" r="1.2" fill="#ffffff" />
            </g>
          </g>
          <g transform="translate(85 50)" className="pm-minor">
            <g className="pm-duck-drop-loss" style={fxStyle(620)}>
              <path d="M0 -5.6 C2.6 -1.3 4.2 1 4.2 3.1 A4.2 4.2 0 1 1 -4.2 3.1 C-4.2 1 -2.6 -1.3 0 -5.6 Z" fill="#a2e0ff" stroke="#162d52" strokeWidth="1.1" />
            </g>
          </g>
        </>
      )}
    </>
  )
}

function BossFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const won = mood === 'win'
  const lost = mood === 'loss'
  const steamColor = won ? '#ffe399' : '#fff1d4'
  return (
    <>
      {!lost && (
        <>
          <g transform="translate(20 26)">
            <g className="pm-boss-steam" style={fxStyle(0)}>
              <path d="M0 8.5 C-4 3.5 4 -2 0 -8.5" fill="none" stroke="#4a260a" strokeWidth="4.2" strokeLinecap="round" opacity="0.35" />
              <path d="M0 8.5 C-4 3.5 4 -2 0 -8.5" fill="none" stroke={steamColor} strokeWidth="2.3" strokeLinecap="round" />
            </g>
          </g>
          <g transform="translate(80 27)" className="pm-minor">
            <g className="pm-boss-steam" style={fxStyle(1500)}>
              <path d="M0 8 C3.5 3.2 -3.5 -2 0 -8" fill="none" stroke="#4a260a" strokeWidth="4" strokeLinecap="round" opacity="0.35" />
              <path d="M0 8 C3.5 3.2 -3.5 -2 0 -8" fill="none" stroke={steamColor} strokeWidth="2.2" strokeLinecap="round" />
            </g>
          </g>
        </>
      )}
      {(phase === 'quirk' || won) && (
        <g key={won ? 'bh-w' : `bh-${pulse}`} transform="translate(50 11)">
          <g className="pm-boss-halo" style={fxStyle(0)}>
            <path d="M-13 4 Q0 -5 13 4" fill="none" stroke="#ffcf6b" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          {won && (
            <g className="pm-boss-halo pm-minor" style={fxStyle(520)}>
              <path d="M-18 7 Q0 -4 18 7" fill="none" stroke="#ffa83d" strokeWidth="1.7" strokeLinecap="round" />
            </g>
          )}
        </g>
      )}
      {mood === 'call' && (
        <g key={`bg-${pulse}`} transform="translate(22 24)" className="pm-minor">
          <g className="pm-boss-glint" style={fxStyle(90)}>
            <path d="M0 -6 L1.4 -1.4 L6 0 L1.4 1.4 L0 6 L-1.4 1.4 L-6 0 L-1.4 -1.4 Z" fill="#fff7cc" stroke="#8a4c09" strokeWidth="1" />
          </g>
        </g>
      )}
      {lost && (
        <>
          <g transform="translate(80 26)">
            <g className="pm-boss-steam-loss" style={fxStyle(0)}>
              <path d="M0 -6 C3.5 -1 1 3 5 6" fill="none" stroke="#bfd4e0" strokeWidth="2.4" strokeLinecap="round" />
            </g>
          </g>
          <g transform="translate(17 30)">
            <g className="pm-duck-drop-loss" style={fxStyle(220)}>
              <path d="M0 -5.5 C2.5 -1.2 4 1 4 3 A4 4 0 1 1 -4 3 C-4 1 -2.5 -1.2 0 -5.5 Z" fill="#9cdbff" stroke="#243a4d" strokeWidth="1.1" />
            </g>
          </g>
        </>
      )}
    </>
  )
}

function ShibaFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const won = mood === 'win'
  const lost = mood === 'loss'
  const puffStroke = won ? '#ffe38c' : '#f4fbff'
  const puffKey = phase === 'quirk' || mood === 'call' ? `sp-${pulse}` : `sp-${mood}`
  return (
    <>
      <g key={puffKey}>
        <g transform="translate(84 48)">
          <g className="pm-shiba-puff pm-shiba-puff-main" style={fxStyle(0)}>
            <path d="M-5 2 Q1.5 2 3.5 -2 Q5 -6 1 -6.8 Q-2 -6.8 -1 -4" fill="none" stroke="#11383c" strokeWidth="4.2" strokeLinecap="round" opacity="0.55" />
            <path d="M-5 2 Q1.5 2 3.5 -2 Q5 -6 1 -6.8 Q-2 -6.8 -1 -4" fill="none" stroke={puffStroke} strokeWidth="2.2" strokeLinecap="round" />
          </g>
        </g>
        <g transform="translate(86 59)" className="pm-minor">
          <g className="pm-shiba-puff" style={fxStyle(130)}>
            <path d="M-4 -1 Q1 -1 2.8 2 Q4 5 0.8 5.5" fill="none" stroke="#11383c" strokeWidth="3.6" strokeLinecap="round" opacity="0.5" />
            <path d="M-4 -1 Q1 -1 2.8 2 Q4 5 0.8 5.5" fill="none" stroke={puffStroke} strokeWidth="1.9" strokeLinecap="round" />
          </g>
        </g>
      </g>
      {lost && (
        <g transform="translate(78 21)">
          <g className="pm-shiba-anger">
            <path
              d="M-7 -2.2 Q-2.2 -2.2 -2.2 -7 M2.2 -7 Q2.2 -2.2 7 -2.2 M7 2.2 Q2.2 2.2 2.2 7 M-2.2 7 Q-2.2 2.2 -7 2.2"
              fill="none"
              stroke="#fff4de"
              strokeWidth="4.4"
              strokeLinecap="round"
            />
            <path
              d="M-7 -2.2 Q-2.2 -2.2 -2.2 -7 M2.2 -7 Q2.2 -2.2 7 -2.2 M7 2.2 Q2.2 2.2 2.2 7 M-2.2 7 Q-2.2 2.2 -7 2.2"
              fill="none"
              stroke="#ff362e"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </g>
        </g>
      )}
      {won && (
        <g transform="translate(20 21)">
          <g className="pm-shiba-smug">
            <path d="M0 -7.5 L1.8 -1.8 L7.5 0 L1.8 1.8 L0 7.5 L-1.8 1.8 L-7.5 0 L-1.8 -1.8 Z" fill="#ffe47a" stroke="#8f4a07" strokeWidth="1.1" />
          </g>
        </g>
      )}
    </>
  )
}

function PandaFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const won = mood === 'win'
  const lost = mood === 'loss'
  const tearKey = phase === 'quirk' ? `pt-${pulse}` : `pt-${mood}`
  return (
    <>
      {!lost && (
        <>
          <g transform="translate(80 21)">
            <g className="pm-panda-leaf" style={fxStyle(0)}>
              <path d="M-8 3 Q-1 -6.5 9 -3 Q2 6.5 -8 3 Z" fill="#5ad666" stroke="#1b4d22" strokeWidth="1.3" />
              <path d="M-5.5 2 Q1 -1 6.5 -2" fill="none" stroke="#c8ff9e" strokeWidth="1.1" strokeLinecap="round" />
            </g>
          </g>
          <g transform="translate(18 72)" className="pm-minor">
            <g className="pm-panda-leaf" style={fxStyle(850)}>
              <path d="M-7 -2.5 Q1 -5 7 3 Q-1 5 -7 -2.5 Z" fill="#6ae072" stroke="#1b4d22" strokeWidth="1.2" />
            </g>
          </g>
          {won && (
            <g transform="translate(21 20)">
              <g className="pm-panda-leaf" style={fxStyle(420)}>
                <path d="M-7.5 2.5 Q-1 -5.5 8 -2.5 Q1.5 5.5 -7.5 2.5 Z" fill="#a2f068" stroke="#1f5422" strokeWidth="1.2" />
              </g>
            </g>
          )}
        </>
      )}
      {(phase === 'quirk' || won) && (
        <g key={tearKey}>
          <g transform="translate(14 46)">
            <g className="pm-panda-tear" style={fxStyle(0, -4.5)}>
              <path d="M2 -5 C-2 -2 -4.5 0.5 -4.5 3 A4.3 4.3 0 0 0 3.8 4.2 C4.6 2 4 -1.5 2 -5 Z" fill="#7ce8ff" stroke="#145673" strokeWidth="1.2" />
              <circle cx="-1" cy="2.2" r="1.1" fill="#ffffff" />
            </g>
          </g>
          <g transform="translate(86 46)" className="pm-minor">
            <g className="pm-panda-tear" style={fxStyle(140, 4.5)}>
              <path d="M-2 -5 C2 -2 4.5 0.5 4.5 3 A4.3 4.3 0 0 1 -3.8 4.2 C-4.6 2 -4 -1.5 -2 -5 Z" fill="#7ce8ff" stroke="#145673" strokeWidth="1.2" />
              <circle cx="1" cy="2.2" r="1.1" fill="#ffffff" />
            </g>
          </g>
        </g>
      )}
      {lost && (
        <>
          <g transform="translate(81 48)">
            <g className="pm-panda-leaf-fall">
              <path d="M-7.5 2.5 Q-1 -5.5 8 -2.5 Q1.5 5.5 -7.5 2.5 Z" fill="#9db878" stroke="#364728" strokeWidth="1.2" />
            </g>
          </g>
          <g transform="translate(18 25)">
            <g className="pm-duck-drop-loss" style={fxStyle(120)}>
              <path d="M0 -5.5 C2.5 -1.2 4 1 4 3 A4 4 0 1 1 -4 3 C-4 1 -2.5 -1.2 0 -5.5 Z" fill="#9cdbff" stroke="#183d59" strokeWidth="1.1" />
            </g>
          </g>
        </>
      )}
    </>
  )
}

function PufferFx({ mood, pulse }: { mood: PortraitMood; pulse: number }) {
  const shocked = mood === 'call' || mood === 'loss'
  const bubbleStroke = mood === 'win' ? '#fff3b8' : '#d2fcff'
  const bubbleFill = mood === 'win' ? '#ffe07a' : '#7ef2ff'
  const shockColor = mood === 'loss' ? '#ff5943' : '#ffcf5c'
  return (
    <>
      <g transform="translate(79 23)">
        <g className="pm-puffer-bubble" style={fxStyle(0)}>
          <circle cx="0" cy="0" r="5.4" fill={bubbleFill} fillOpacity="0.28" stroke={bubbleStroke} strokeWidth="1.6" />
          <circle cx="-1.8" cy="-1.8" r="1.4" fill="#ffffff" />
        </g>
      </g>
      <g transform="translate(86 40)" className="pm-minor">
        <g className="pm-puffer-bubble" style={fxStyle(880)}>
          <circle cx="0" cy="0" r="3.8" fill={bubbleFill} fillOpacity="0.28" stroke={bubbleStroke} strokeWidth="1.4" />
          <circle cx="-1.2" cy="-1.2" r="1" fill="#ffffff" />
        </g>
      </g>
      <g transform="translate(19 29)" className="pm-minor">
        <g className="pm-puffer-bubble" style={fxStyle(1650)}>
          <circle cx="0" cy="0" r="4.4" fill={bubbleFill} fillOpacity="0.28" stroke={bubbleStroke} strokeWidth="1.5" />
          <circle cx="-1.4" cy="-1.4" r="1.1" fill="#ffffff" />
        </g>
      </g>
      {shocked && (
        <g key={mood === 'call' ? `ps-${pulse}` : 'ps-loss'} transform="translate(50 50)">
          <g className="pm-puffer-shock">
            <path
              d="M-33 -24 L-39 -29 M-19 -36 L-22 -42 M19 -36 L22 -42 M33 -24 L39 -29 M37 16 L43 19 M-37 16 L-43 19"
              fill="none"
              stroke="#3b160b"
              strokeWidth="4.2"
              strokeLinecap="round"
              opacity="0.55"
            />
            <path
              d="M-33 -24 L-39 -29 M-19 -36 L-22 -42 M19 -36 L22 -42 M33 -24 L39 -29 M37 16 L43 19 M-37 16 L-43 19"
              fill="none"
              stroke={shockColor}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </g>
        </g>
      )}
    </>
  )
}

function ChiliFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const lost = mood === 'loss'
  const emberKey = phase === 'quirk' || mood === 'call' ? `ce-${pulse}` : `ce-${mood}`
  return (
    <>
      {!lost && (
        <g key={emberKey}>
          <g transform="translate(83 48)">
            <g className="pm-chili-ember" style={fxStyle(0, 3)}>
              <path d="M0 -6.5 C3.2 -2 4.2 1.2 0 5.5 C-4.2 1.2 -3.2 -2 0 -6.5 Z" fill="#ffe054" stroke="#d93b14" strokeWidth="1.4" />
            </g>
          </g>
          <g transform="translate(79 26)" className="pm-minor">
            <g className="pm-chili-ember" style={fxStyle(650, 2)}>
              <path d="M0 -5 C2.4 -1.4 3.2 1 0 4.2 C-3.2 1 -2.4 -1.4 0 -5 Z" fill="#ff9a2e" stroke="#a6240c" strokeWidth="1.2" />
            </g>
          </g>
          <g transform="translate(19 32)" className="pm-minor">
            <g className="pm-chili-ember" style={fxStyle(1320, -2)}>
              <path d="M0 -5.2 C2.6 -1.5 3.4 1 0 4.4 C-3.4 1 -2.6 -1.5 0 -5.2 Z" fill="#ffe970" stroke="#c93612" strokeWidth="1.2" />
            </g>
          </g>
        </g>
      )}
      {lost && (
        <>
          <g transform="translate(22 24)">
            <g className="pm-chili-smoke" style={fxStyle(0)}>
              <path d="M-5 2 A4.5 4.5 0 0 1 -1 -5 A5 5 0 0 1 6 -2 A4 4 0 0 1 4 4 L-4 4 Z" fill="#ddd7d2" fillOpacity="0.86" stroke="#5c534f" strokeWidth="1.2" />
            </g>
          </g>
          <g transform="translate(78 22)" className="pm-minor">
            <g className="pm-chili-smoke" style={fxStyle(760)}>
              <path d="M-4.5 2 A4 4 0 0 1 0 -4.5 A4.5 4.5 0 0 1 5.5 -1.5 A3.5 3.5 0 0 1 3.5 3.5 L-3.5 3.5 Z" fill="#cbc4be" fillOpacity="0.82" stroke="#5c534f" strokeWidth="1.2" />
            </g>
          </g>
        </>
      )}
    </>
  )
}

function DiceFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const won = mood === 'win'
  const lost = mood === 'loss'
  return (
    <>
      {!lost && (
        <>
          <g key={phase === 'quirk' || mood === 'call' ? `dc-${pulse}` : `dc-${mood}`} transform="translate(21 19)">
            <g className="pm-dice-glint pm-dice-crown" style={fxStyle(0)}>
              <path d="M0 -8.5 L2 -2 L8.5 0 L2 2 L0 8.5 L-2 2 L-8.5 0 L-2 -2 Z" fill="#fff4ad" stroke="#a66408" strokeWidth="1.2" />
            </g>
          </g>
          <g transform="translate(80 24)" className="pm-minor">
            <g className="pm-dice-glint" style={fxStyle(920)}>
              <path d="M0 -6.2 L1.5 -1.5 L6.2 0 L1.5 1.5 L0 6.2 L-1.5 1.5 L-6.2 0 L-1.5 -1.5 Z" fill={won ? '#b8fbff' : '#ffe682'} stroke="#6c5a18" strokeWidth="1" />
            </g>
          </g>
          {won && (
            <g transform="translate(84 68)" className="pm-minor">
              <g className="pm-dice-glint" style={fxStyle(460)}>
                <path d="M0 -6 L1.4 -1.4 L6 0 L1.4 1.4 L0 6 L-1.4 1.4 L-6 0 L-1.4 -1.4 Z" fill="#fff5b8" stroke="#965c08" strokeWidth="1" />
              </g>
            </g>
          )}
          {(phase === 'quirk' || won) && (
            <path
              key={won ? 'da-w' : `da-${pulse}`}
              className="pm-dice-arc"
              d="M 19 21 A 44 44 0 0 1 81 21"
              fill="none"
              stroke={won ? '#fff3a6' : '#d2fcff'}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          )}
        </>
      )}
      {lost && (
        <>
          <g transform="translate(20 23)">
            <g className="pm-dice-dizzy" style={fxStyle(0)}>
              <path d="M0 -5.2 L1.4 -1.4 L5.2 0 L1.4 1.4 L0 5.2 L-1.4 1.4 L-5.2 0 L-1.4 -1.4 Z" fill="#dce4eb" stroke="#455361" strokeWidth="1.1" />
            </g>
          </g>
          <g transform="translate(80 24)" className="pm-minor">
            <g className="pm-dice-dizzy" style={fxStyle(760)}>
              <path d="M0 -4.8 L1.3 -1.3 L4.8 0 L1.3 1.3 L0 4.8 L-1.3 1.3 L-4.8 0 L-1.3 -1.3 Z" fill="#e6d7a8" stroke="#594a2a" strokeWidth="1.1" />
            </g>
          </g>
        </>
      )}
    </>
  )
}

function GrannyFx({ mood, phase, pulse }: { mood: PortraitMood; phase: Phase; pulse: number }) {
  const won = mood === 'win'
  const lost = mood === 'loss'
  const lensKey = phase === 'quirk' || mood === 'call' ? `gl-${pulse}` : `gl-${mood}`
  return (
    <>
      {!lost && (
        <>
          <g key={lensKey}>
            <g transform="translate(79 23)">
              <g className="pm-granny-lens pm-granny-lens-main" style={fxStyle(0)}>
                <path d="M0 -8.5 L1.5 -1.5 L9.5 0 L1.5 1.5 L0 8.5 L-1.5 1.5 L-9.5 0 L-1.5 -1.5 Z" fill="#fff8d4" stroke="#a66910" strokeWidth="1.1" />
              </g>
            </g>
            {(mood === 'call' || won) && (
              <g transform="translate(21 23)" className="pm-minor">
                <g className="pm-granny-lens" style={fxStyle(140)}>
                  <path d="M0 -6.5 L1.2 -1.2 L7.5 0 L1.2 1.2 L0 6.5 L-1.2 1.2 L-7.5 0 L-1.2 -1.2 Z" fill="#fff8d4" stroke="#a66910" strokeWidth="1" />
                </g>
              </g>
            )}
          </g>
          <g transform="translate(81 74)" className="pm-minor">
            <g className="pm-granny-petal" style={fxStyle(0)}>
              <path d="M0 -4.8 C3.4 -1.8 3.6 2.8 0 4.8 C-3.6 2.8 -3.4 -1.8 0 -4.8 Z" fill="#ff9ac0" stroke="#7d2042" strokeWidth="1.1" />
            </g>
          </g>
          <g transform="translate(17 68)" className="pm-minor">
            <g className="pm-granny-petal" style={fxStyle(1450)}>
              <circle cx="0" cy="0" r="3.4" fill="#6ae6ab" stroke="#18573b" strokeWidth="1.1" />
            </g>
          </g>
        </>
      )}
      {lost && (
        <>
          <g transform="translate(79 21)">
            <g className="pm-shiba-anger">
              <path
                d="M-6 -1.8 Q-1.8 -1.8 -1.8 -6 M1.8 -6 Q1.8 -1.8 6 -1.8 M6 1.8 Q1.8 1.8 1.8 6 M-1.8 6 Q-1.8 1.8 -6 1.8"
                fill="none"
                stroke="#fff4de"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
              <path
                d="M-6 -1.8 Q-1.8 -1.8 -1.8 -6 M1.8 -6 Q1.8 -1.8 6 -1.8 M6 1.8 Q1.8 1.8 1.8 6 M-1.8 6 Q-1.8 1.8 -6 1.8"
                fill="none"
                stroke="#e84359"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
          </g>
          <g transform="translate(17 48)">
            <g className="pm-granny-petal-loss">
              <path d="M0 -5 C3.6 -1.8 3.8 2.8 0 5 C-3.8 2.8 -3.6 -1.8 0 -5 Z" fill="#f08eb4" stroke="#6e213e" strokeWidth="1.1" />
            </g>
          </g>
        </>
      )}
    </>
  )
}

function PersonaFx({
  persona,
  mood,
  phase,
  pulse,
}: {
  persona: Persona
  mood: PortraitMood
  phase: Phase
  pulse: number
}) {
  return (
    <svg className="pm-fx" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {mood === 'call' && <CallStars key={`call-${pulse}`} />}
      {persona === 'duck' && <DuckFx mood={mood} phase={phase} pulse={pulse} />}
      {persona === 'boss' && <BossFx mood={mood} phase={phase} pulse={pulse} />}
      {persona === 'shiba' && <ShibaFx mood={mood} phase={phase} pulse={pulse} />}
      {persona === 'panda' && <PandaFx mood={mood} phase={phase} pulse={pulse} />}
      {persona === 'puffer' && <PufferFx mood={mood} pulse={pulse} />}
      {persona === 'chili' && <ChiliFx mood={mood} phase={phase} pulse={pulse} />}
      {persona === 'dice' && <DiceFx mood={mood} phase={phase} pulse={pulse} />}
      {persona === 'granny' && <GrannyFx mood={mood} phase={phase} pulse={pulse} />}
    </svg>
  )
}

export function PortraitMotion({
  id,
  mood,
  preview,
}: {
  id: number
  mood: PortraitMood
  preview: boolean
}) {
  const src = portraitStrip(id)
  const profile = profileFor(id)
  const rootRef = useRef<HTMLSpanElement>(null)
  const pageIsVisible = usePageVisible()

  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')
  const [loaded, setLoaded] = useState<{ src: string; status: 'ready' | 'error'; instant: boolean } | null>(() =>
    src && readyStrips.has(src) ? { src, status: 'ready', instant: true } : null,
  )
  const [beat, setBeat] = useState<BeatState>(REST_BEAT)
  const [callSettled, setCallSettled] = useState(false)

  const pulseRef = useRef(0)
  const stepRef = useRef(0)
  const idleCountRef = useRef(0)

  // Track viewport visibility lazily via shared IntersectionObserver.
  useEffect(() => {
    const el = rootRef.current
    if (!src || !el) return
    return observeViewport(el, setInView)
  }, [src])

  // Load & decode strip only once the avatar enters the viewport.
  const cachedReady = Boolean(src && readyStrips.has(src))
  const ready = Boolean(src && (cachedReady || (loaded?.src === src && loaded.status === 'ready')))
  const failed = Boolean(src && loaded?.src === src && loaded.status === 'error')
  const instantReady = cachedReady && !(loaded && loaded.src === src && !loaded.instant)

  useEffect(() => {
    if (!src || !inView || ready || failed) return
    return loadStrip(src, (ok) => {
      setLoaded({ src, status: ok ? 'ready' : 'error', instant: false })
    })
  }, [src, inView, ready, failed])

  // Reset call-settled flag whenever mood leaves 'call' or id changes.
  useEffect(() => {
    setCallSettled(false)
  }, [mood, id])

  const active = ready && inView && pageIsVisible

  // Drive sparse, staggered frame transitions without persistent RAF.
  useEffect(() => {
    if (!src || !active) {
      setBeat(REST_BEAT)
      return
    }

    if (mood === 'win' || mood === 'loss') {
      return
    }

    let timer: ReturnType<typeof setTimeout> | undefined

    if (mood === 'call') {
      pulseRef.current += 1
      setCallSettled(false)
      setBeat({ frame: 1, visualMood: 'call', phase: 'pop', pulse: pulseRef.current })
      timer = setTimeout(() => {
        setCallSettled(true)
        setBeat((prev) => ({ frame: 0, visualMood: 'call', phase: 'rest', pulse: prev.pulse }))
      }, profile.callMs)
      return () => {
        if (timer !== undefined) clearTimeout(timer)
      }
    }

    // mood === 'idle'
    if (preview) {
      let first = true
      const scheduleRest = () => {
        setBeat(REST_BEAT)
        const wait = first ? profile.previewDelay : profile.previewRest
        first = false
        timer = setTimeout(runStep, wait)
      }
      const runStep = () => {
        const step = profile.previewCycle[stepRef.current % profile.previewCycle.length]
        stepRef.current += 1
        pulseRef.current += 1
        setBeat(stepToBeat(step, pulseRef.current))
        const hold =
          step === 'quirk'
            ? profile.quirkMs + 220
            : step === 'call'
              ? profile.callMs + 140
              : profile.previewBeat
        timer = setTimeout(scheduleRest, hold)
      }
      scheduleRest()
      return () => {
        if (timer !== undefined) clearTimeout(timer)
      }
    }

    // Standard in-game idle: occasional 0 -> 1 -> 0 micro-action.
    let firstIdle = true
    const scheduleIdle = () => {
      setBeat(REST_BEAT)
      const wait = firstIdle
        ? profile.idleDelay
        : Math.max(1800, profile.idlePeriod + rhythmJitter(idleCountRef.current))
      firstIdle = false
      timer = setTimeout(runQuirk, wait)
    }
    const runQuirk = () => {
      idleCountRef.current += 1
      pulseRef.current += 1
      setBeat({ frame: 1, visualMood: 'idle', phase: 'quirk', pulse: pulseRef.current })
      timer = setTimeout(scheduleIdle, profile.quirkMs)
    }
    scheduleIdle()
    return () => {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [src, active, mood, preview, profile])

  if (!src) return null

  // Compute synchronous frame/mood for win, loss, and immediate call pop so there is zero 1-frame lag.
  let frame: Frame = beat.frame
  let visualMood: PortraitMood = beat.visualMood
  let phase: Phase = beat.phase

  if (mood === 'win') {
    frame = 2
    visualMood = 'win'
    phase = 'hold'
  } else if (mood === 'loss') {
    frame = 3
    visualMood = 'loss'
    phase = 'hold'
  } else if (mood === 'call') {
    frame = callSettled ? 0 : 1
    visualMood = 'call'
    phase = callSettled ? 'rest' : 'pop'
  }

  const safeBgUrl = `url("${src.replace(/["\\]/g, '\\$&')}")`

  return (
    <span
      ref={rootRef}
      className="pm"
      aria-hidden="true"
      data-persona={profile.persona}
      data-frame={frame}
      data-mood={visualMood}
      data-phase={phase}
      data-ready={ready ? 'true' : 'false'}
      data-active={active ? 'true' : 'false'}
      data-preview={preview ? 'true' : 'false'}
    >
      {ready && (
        <>
          <span
            className="pm-art"
            data-instant={instantReady ? 'true' : 'false'}
            style={{ backgroundImage: safeBgUrl }}
          />
          <PersonaFx persona={profile.persona} mood={visualMood} phase={phase} pulse={beat.pulse} />
        </>
      )}
    </span>
  )
}
