import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { todayLocalIso } from '../lib/imagePrep'
import { usePet } from './PetContext'
import { useCompanion } from '../components/Companion'
import { CatCare, Kitten } from './CatCare'
import { useTheme } from '../theme'
import {
  COUPLE_DEFAULT_POS,
  computeUnlockedRoomItems,
  type RoomItemPosition,
  type RoomProgressStats,
} from './roomItems'
import { RoomItemSprite } from './roomSprites'
import { PET_OUTFITS, PixelBoySprite, PixelGirlSprite, PixelHeart, type PetOutfit } from './sprites'

export type RoomDraft = Record<string, { x?: number; y?: number; hidden: boolean }>

interface PixelRoomModalProps {
  draft: RoomDraft
  setDraft: React.Dispatch<React.SetStateAction<RoomDraft>>
  open: boolean
  stats: RoomProgressStats
  outfit?: PetOutfit
  onChangeOutfit?: (outfit: PetOutfit) => void
  onClose: () => void
}

const HIDDEN_ITEMS_KEY = 'shiguang.roomHidden'
const ROOM_LAYOUT_KEY = 'shiguang.roomLayout'

type RoomLayoutMap = Record<string, RoomItemPosition>

function clampRoomPos(x: number, y: number): RoomItemPosition {
  return {
    x: Math.round(Math.min(94, Math.max(6, x)) * 10) / 10,
    y: Math.round(Math.min(90, Math.max(10, y)) * 10) / 10,
  }
}

function readHiddenIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_ITEMS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function readRoomLayout(): RoomLayoutMap {
  try {
    const raw = localStorage.getItem(ROOM_LAYOUT_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
    if (!parsed || typeof parsed !== 'object') return {}
    const out: RoomLayoutMap = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v === 'object' &&
        typeof (v as RoomItemPosition).x === 'number' &&
        typeof (v as RoomItemPosition).y === 'number'
      ) {
        out[k] = clampRoomPos((v as RoomItemPosition).x, (v as RoomItemPosition).y)
      }
    }
    return out
  } catch {
    return {}
  }
}

function saveRoomLayout(next: RoomLayoutMap) {
  try {
    if (Object.keys(next).length === 0) {
      localStorage.removeItem(ROOM_LAYOUT_KEY)
    } else {
      localStorage.setItem(ROOM_LAYOUT_KEY, JSON.stringify(next))
    }
  } catch {
    /* ignore */
  }
}

export function PixelRoomModal({ open, stats, outfit: localOutfit = 'default', onClose, onChangeOutfit, draft, setDraft }: PixelRoomModalProps) {
  const { setActiveTab, requestOpenNote, requestFootprint } = usePet()
  const together = useCompanion()?.peer?.room
  const { sharedHome, updateHome, notes, canEdit, unsynced, syncUnavailable } = useDarkroomVault()
  const [draftOutfit, setDraftOutfit] = useState<PetOutfit | null>(null)
  const outfit = draftOutfit ?? PET_OUTFITS.find(o => o.id === sharedHome?.outfit?.value)?.id ?? localOutfit
  const shared = sharedHome?.furniture ?? {}
  const { theme, toggleTheme, seasonal, season, sky } = useTheme()
  const isNight = theme === 'night'
  const [hiddenIds, setHiddenIds] = useState<string[]>(readHiddenIds)
  const [layout, setLayout] = useState<RoomLayoutMap>(readRoomLayout)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [glow, setGlow] = useState(false)
  const [preview, setPreview] = useState<RoomItemPosition | null>(null)
  const suppressClick = useRef(false)
  const piece = (id: string) => draft[id] ?? shared[id] ?? { ...layout[id], hidden: hiddenIds.includes(id) }
  const dirty = Object.keys(draft).length + Number(draftOutfit !== null)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    closeRef.current?.focus({ preventScroll: true })
    return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }) }
  }, [open])

  useEffect(() => {
    if (!open) return
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
      document.body.style.overflow = old
    }
  }, [open, onClose])

  function edit(id: string, value: RoomDraft[string]) {
    setDraft(prev => ({ ...prev, [id]: value }))
    setFeedback('')
    if (shared[id]) return
    const next = { ...layout }
    if (value.x != null && value.y != null) next[id] = { x: value.x, y: value.y }
    else delete next[id]
    setLayout(next)
    saveRoomLayout(next)
    const hidden = hiddenIds.filter(key => key !== id)
    if (value.hidden) hidden.push(id)
    setHiddenIds(hidden)
    try { localStorage.setItem(HIDDEN_ITEMS_KEY, JSON.stringify(hidden)) } catch { /* optional */ }
  }

  async function share() {
    if (!dirty || saving || !canEdit) return
    setSaving(true)
    try {
      const result = await updateHome({ type: 'layout', items: draft, ...(draftOutfit ? { outfit: draftOutfit } : {}) })
      if (!result.ok) { setFeedback('保存失败，改动仍在，请重试'); return }
      setDraft(current => Object.fromEntries(Object.entries(current).filter(([id, value]) => value !== draft[id])))
      setDraftOutfit(current => current === draftOutfit ? null : current)
      setFeedback('已保存到共同小屋')
    } catch { setFeedback('保存失败，改动仍在，请重试') }
    finally { setSaving(false) }
  }

  const showCat = () => {
    const panel = document.getElementById('room-care')
    panel?.focus({ preventScroll:true })
    panel?.scrollIntoView?.({ block:'nearest' })
  }
  function stageClick(id: string) {
    if (!suppressClick.current) interact(id)
    suppressClick.current = false
  }
  function interact(id: string) {
    const tabs = { 'gallery-wall':'gallery', bookshelf:'notes', sofa:'qna', 'qna-jar':'qna',
      clock:'timeline', projector:'story', 'tea-table':'story', telescope:'story' } as const
    if (id in tabs) {
      setActiveTab(tabs[id as keyof typeof tabs])
      onClose()
      return
    }
    switch (id) {
      case 'globe': requestFootprint(); onClose(); return
      case 'gramophone':
      case 'vinyl-tape': {
        const today = todayLocalIso()
        const latest = notes.filter(note => note.audioBlob && (!note.unlockAt || note.unlockAt <= today))
          .sort((a,b) => b.date.localeCompare(a.date))[0]
        if (!latest) { setFeedback('还没有可播放的语音信，等信件拆封再来听吧。'); return }
        requestOpenNote(latest.source)
        onClose()
        return
      }
      case 'window': toggleTheme(); setFeedback(isNight ? '拉开窗帘，切换到白天。' : '夜幕降临，切换到夜晚。'); return
      case 'cat': showCat(); return
      case 'couple': {
        const next = PET_OUTFITS[(PET_OUTFITS.findIndex(item => item.id === outfit) + 1) % PET_OUTFITS.length]
        setDraftOutfit(next.id)
        onChangeOutfit?.(next.id)
        setFeedback('换上了' + next.name)
        return
      }
      case 'lamp': case 'fairy-lights': case 'fireplace':
        setGlow(!glow)
        setFeedback(glow ? '灯火暗下来，留一点安静。' : '暖光照亮了整个房间。')
        return
      case 'plant': setFeedback('浇了点水，叶尖挂着一颗小水珠。'); return
      case 'rug': setFeedback('拍拍软毯，小猫伸了个懒腰。'); return
    }
  }

  const dragStateRef = useRef<{
    id: string
    pointerId: number
    startClientX: number
    startClientY: number
    originX: number
    originY: number
    moved?: RoomItemPosition
    stageWidth: number
    stageHeight: number
  } | null>(null)

  const resolved = useMemo(() => computeUnlockedRoomItems(stats), [stats])
  const unlockedCount = resolved.filter((i) => i.unlocked).length
  const movedIds = ['couple', ...resolved.map(item => item.id)].filter(id => piece(id).x != null)
  const hasCustomLayout = movedIds.length > 0

  useEffect(() => {
    if (!draggingId) return

    const onMove = (e: PointerEvent) => {
      const d = dragStateRef.current
      if (!d || d.pointerId !== e.pointerId) return
      if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) < 6) return
      d.moved = clampRoomPos(d.originX + (e.clientX - d.startClientX) / d.stageWidth * 100,
        d.originY + (e.clientY - d.startClientY) / d.stageHeight * 100)
      setPreview(d.moved)
    }

    const onEnd = (e: PointerEvent) => {
      const d = dragStateRef.current
      if (!d || d.pointerId !== e.pointerId) return
      suppressClick.current = Boolean(d.moved)
      if (d.moved && e.type === 'pointerup') edit(d.id, { ...d.moved, hidden:false })
      setPreview(null)
      dragStateRef.current = null
      setDraggingId(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
    }
  })

  if (!open || typeof document === 'undefined') return null

  const togglePlaced = (id: string) => {
    const { x, y, hidden } = piece(id)
    edit(id, { x, y, hidden: !hidden })
  }
  const isPlaced = (id: string) => resolved.some(item => item.id === id && item.unlocked && !piece(id).hidden)
  const getItemPos = (id: string, fallback: RoomItemPosition): RoomItemPosition => {
    if (draggingId === id && preview) return preview
    const { x, y } = piece(id)
    return x != null && y != null ? clampRoomPos(x, y) : fallback
  }

  const startDrag = (id: string, currentPos: RoomItemPosition, e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragStateRef.current) return
    suppressClick.current = false
    e.preventDefault()
    e.stopPropagation()
    const rect = stageRef.current?.getBoundingClientRect()
    const stageWidth = rect && rect.width > 40 ? rect.width : 520
    const stageHeight = rect && rect.height > 40 ? rect.height : 300
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      /* JSDOM */
    }
    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: currentPos.x,
      originY: currentPos.y,
      stageWidth,
      stageHeight,
    }
    setDraggingId(id)
  }

  const resetLayout = () => {
    setLayout({})
    const reset: RoomDraft = {}
    for (const id of movedIds) reset[id] = { hidden:piece(id).hidden }
    setDraft(prev => ({...prev, ...reset}))
    setFeedback('已恢复默认位置')
    saveRoomLayout({})
  }

  const activities: Record<string, string> = {
    'gallery-wall': '看相册', bookshelf: '读信', sofa: '一起问答', 'qna-jar': '打开问答',
    clock: '时间轴', projector: '回忆动画', 'tea-table': '回忆动画', telescope: '回忆动画',
    globe: '看足迹', gramophone: '听语音信', 'vinyl-tape': '听语音信', window: '切换昼夜',
    cat: '照顾小猫', plant: '浇水', rug: '拍毯子', fireplace: '拨火', lamp: '调灯光', 'fairy-lights': '调灯光',
  }
  const couplePos = getItemPos('couple', COUPLE_DEFAULT_POS)
  const placedItems = resolved.filter((item) => item.unlocked && !piece(item.id).hidden)
  const localPieces = ['couple', ...resolved.map(item => item.id)]
    .filter(id => !shared[id] && !draft[id] && (layout[id] || hiddenIds.includes(id)))

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="像素迷你小窝"
      data-testid="pixel-room-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-md sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sg-card sg-animate-in relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-[28px] p-4 sm:p-7"
      >
        <div className="pointer-events-none sticky top-0 z-50 flex h-0 justify-end">
          <button type="button" ref={closeRef} onClick={onClose} aria-label="关闭小窝"
            className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--sg-line)] bg-[var(--sg-surface-solid)] text-sm text-[var(--sg-ink-soft)] shadow-sm">
            ✕
          </button>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3 pr-3">
          <div className="min-w-0 pr-8">
            <p className="font-[var(--font-latin)] text-[10px] tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
              Our Little Room · {seasonal ? season : ''}{{morning:'清晨', noon:'午后', dusk:'黄昏', evening:'夜晚'}[sky]}
            </p>
            <h2 className="mt-0.5 text-lg tracking-[0.14em] text-[var(--sg-ink)]">两人的像素小窝</h2>
            {together && <div role="status" className="mt-1 flex items-center gap-2 text-xs text-[var(--sg-sage)]">
              <span aria-hidden className="inline-block h-5 w-3.5 bg-[#f2c37b]"><span className="sg-door block h-full origin-left border-2 border-[#573429] bg-[#b96f4c]" /></span>
              两个人都到家了
            </div>}
            <p className="mt-1 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
              已用回忆解锁 <span className="font-[var(--font-mono)] text-[var(--sg-rose)]">{unlockedCount}</span> /{' '}
              {resolved.length} 件摆件 · 轻点探索，拖动摆放，点小人换装
            </p>
          </div>
          <div className="flex items-center gap-2 empty:hidden">
            {hasCustomLayout && (
              <button
                type="button"
                data-testid="room-reset-layout"
                onClick={resetLayout}
                className="sg-btn-ghost cursor-pointer rounded-full px-3 py-1.5 text-[11px] text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]"
              >
                ↺ 恢复默认摆放
              </button>
            )}
          </div>
        </div>

        {/* Cozy Interactive Pixel Room Diorama */}
        <div
          ref={stageRef}
          data-testid="pixel-room-stage"
          className="@container relative mt-4 h-72 select-none overflow-hidden rounded-2xl border border-[var(--sg-line)] transition-colors duration-500 sm:h-80"
          style={{
            background: isNight
              ? 'linear-gradient(180deg, #1B1519 0%, #241C20 56%, #3A2922 56%, #2C1E18 100%)'
              : 'linear-gradient(180deg, #FDF5EA 0%, #F4E6D5 56%, #DFC6AA 56%, #CEAF8D 100%)',
          }}
        >
          {/* Architectural wainscoting, baseboard trim & hardwood plank floor lines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[44%] h-[12%] border-t border-black/5"
            style={{
              background: isNight ? 'rgba(255,245,236,0.03)' : 'rgba(130, 96, 68, 0.06)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[56%] h-1.5"
            style={{
              background: isNight ? '#4A372F' : '#B58D6E',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 top-[57.5%] opacity-25"
            style={{
              backgroundImage:
                'repeating-linear-gradient(180deg, transparent 0px, transparent 17px, rgba(64, 42, 28, 0.25) 17px, rgba(64, 42, 28, 0.25) 18px)',
            }}
          />

          {/* Sunlight beam from window during day, warm cozy lamp/candle ambient halo at night */}
          {isPlaced('window') && !isNight && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[10%] top-[18%] h-[68%] w-[36%] opacity-35"
              style={{
                background: 'linear-gradient(145deg, rgba(255,246,214,0.75) 0%, rgba(255,246,214,0) 72%)',
                clipPath: 'polygon(18% 0%, 62% 0%, 100% 100%, 0% 100%)',
              }}
            />
          )}
          {(isPlaced('lamp') || isPlaced('fireplace') || isNight) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: isNight
                  ? 'radial-gradient(circle at 50% 62%, rgba(242,188,114,0.16), transparent 68%)'
                  : 'radial-gradient(circle at 50% 60%, rgba(255,245,220,0.22), transparent 68%)',
              }}
            />
          )}

          <div aria-hidden="true" className="pointer-events-none absolute inset-0 transition-opacity duration-500"
            style={{background: 'radial-gradient(ellipse at 50% 55%, #ffd17e99, transparent 75%)', opacity: glow ? 1 : 0}} />
          {seasonal && <div aria-hidden="true" className="pointer-events-none absolute right-3 top-2 text-sm tracking-widest opacity-70"
            style={{color: isNight ? '#ffe3a1' : '#a86145'}}>{{春:'✿ ✧ ✿', 夏:'✧ ☼ ✧', 秋:'❧ ✧ ❧', 冬:'❅ ✧ ❅'}[season]}</div>}
          {!isPlaced('cat') && <button type="button" onClick={showCat} aria-label="照顾小猫"
            className="absolute bottom-[3%] left-[23%] z-30 size-11 transition-transform hover:-translate-y-1 sm:size-14">
            <Kitten />
          </button>}

          {/* Placed draggable collectibles */}
          {placedItems.map((item) => {
            const p = getItemPos(item.id, item.defaultPos)
            const isDragging = draggingId === item.id
            const zIndex = isDragging
              ? 40
              : item.zone === 'wall'
                ? 5
                : item.zone === 'rug'
                  ? 8
                  : 10 + Math.round(p.y / 5)

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                aria-label={`${item.name}，${activities[item.id]}，按住拖动`}
                data-testid={`room-placed-item-${item.id}`}
                onClick={() => stageClick(item.id)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); suppressClick.current = false; interact(item.id) }
                }}
                onPointerDown={(e) => startDrag(item.id, p, e)}
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  zIndex,
                  translate: '-50% -50%', transform: `scale(${isDragging ? 1.08 : 1})`,
                }}
                title={`${item.name} · ${activities[item.id]}（按住拖动位置）`}
                className={`group absolute touch-none @max-[400px]:scale-[.68] rounded-xl transition-transform ${
                  isDragging
                    ? 'cursor-grabbing ring-2 ring-[var(--sg-rose)]/70 ring-offset-2 ring-offset-transparent'
                    : 'cursor-grab hover:scale-105'
                }`}
              >
                {item.id === 'cat' ? <div className="size-14"><Kitten /></div> : <RoomItemSprite
                  id={item.id}
                  isNight={isNight}
                  className={`${item.sizeClass} drop-shadow-[0_3px_4px_rgba(32,20,12,0.2)]`}
                />}
                {isDragging && (
                  <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 px-2 py-0.5 text-[10px] text-[#fffaf5]">
                    {item.name}
                  </span>
                )}
              </div>
            )
          })}

          {/* Draggable couple sprites wearing active outfit */}
          <div
            role="button"
            tabIndex={0}
            aria-label="点小人儿换装，按住拖动位置"
            data-testid="room-placed-couple"
            data-outfit={outfit}
            onClick={() => stageClick('couple')}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); suppressClick.current = false; interact('couple') }
            }}
            onPointerDown={(e) => startDrag('couple', couplePos, e)}
            style={{
              left: `${couplePos.x}%`,
              top: `${couplePos.y}%`,
              zIndex: draggingId === 'couple' ? 40 : 10 + Math.round(couplePos.y / 5),
              translate: '-50% -50%', transform: `scale(${draggingId === 'couple' ? 1.07 : 1})`,
            }}
            title="按住可拖动你们的小人儿"
            className={`absolute flex touch-none @max-[400px]:scale-[.65] items-end gap-0.5 rounded-2xl px-1.5 py-1 transition-transform ${
              draggingId === 'couple'
                ? 'cursor-grabbing ring-2 ring-[var(--sg-rose)]/70'
                : 'cursor-grab hover:scale-[1.03]'
            }`}
          >
            <PixelGirlSprite expression="happy" pose="hug" blush outfit={outfit} className="h-[66px] w-[56px]" />
            <PixelHeart className="mb-10 h-3 w-3.5 drop-shadow-xs" />
            <PixelBoySprite expression="happy" pose="hug" blush outfit={outfit} className="h-[66px] w-[56px]" />
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button type="button" onClick={() => { setActiveTab('mahjong'); onClose() }} className="sg-btn-ghost rounded-full px-3 py-2">双人麻将</button>
          <button type="button" onClick={() => { setActiveTab('frame'); onClose() }} className="sg-btn-ghost rounded-full px-3 py-2">找不同</button>
          <button type="button" onClick={() => interact('tea-table')} className="sg-btn-ghost rounded-full px-3 py-2">播放回忆动画</button>
          {localPieces.length > 0 && <button type="button" disabled={saving} className="sg-btn-ghost rounded-full px-3 py-2"
            onClick={() => {
              const legacy = Object.fromEntries(localPieces.map(id => [id, piece(id)]))
              setDraft(current => ({ ...legacy, ...current }))
              setFeedback('已选中本机原有的摆放，点击保存后共享。已有的共同摆放保持不变。')
            }}>
            加入本机摆放
          </button>}
          <button type="button" disabled={!canEdit || !dirty || saving} onClick={share}
            className="rounded-full bg-[var(--sg-rose)] px-3 py-2 text-white disabled:opacity-55">
            {saving ? '保存中…' : '保存共享布局'}{dirty > 0 && ' · ' + dirty}
          </button>
        </div>
        <p role="status" className="mt-1 text-[11px] leading-5 text-[var(--sg-ink-soft)]">
          {unsynced ? '有本地改动待同步，联网后请确认保存状态。' : syncUnavailable ? '暂时无法连接，显示的是本机记录。'
            : feedback || (canEdit ? '点摆件互动，保存后与对方共享调整过的摆放和穿搭。' : '暂时不能保存，可以先试试摆放。')}
        </p>
        <details className="mt-2 text-[11px] text-[var(--sg-ink-soft)]">
          <summary className="cursor-pointer py-1">摆件互动 · 遮住时也能从这里打开</summary>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {placedItems.map(item => (
              <button key={item.id} type="button" onClick={() => interact(item.id)}
                className="sg-btn-ghost flex min-h-9 items-center gap-1 rounded-xl px-2">
                <RoomItemSprite id={item.id} isNight={isNight} className="size-6"/>
                {activities[item.id]}
              </button>
            ))}
          </div>
        </details>
        <CatCare />

        {/* Collectible Furniture Shelf */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--sg-ink-soft)]">
            <span>小屋家具图鉴（点按可摆放或收起）</span>
            <span className="font-[var(--font-mono)] text-[10px] text-[var(--sg-ink-faint)]">
              已摆放 {placedItems.length} 件
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3">
            {resolved.map((item) => {
              const hidden = piece(item.id).hidden
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`room-shelf-item-${item.id}`}
                  disabled={!item.unlocked}
                  onClick={() => togglePlaced(item.id)}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors ${
                    item.unlocked
                      ? hidden
                        ? 'cursor-pointer border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/50 text-[var(--sg-ink-faint)]'
                        : 'cursor-pointer border-[var(--sg-gold)]/45 bg-[var(--sg-gold-soft)]/45 text-[var(--sg-ink)]'
                      : 'cursor-not-allowed border-dashed border-[var(--sg-line)] bg-transparent text-[var(--sg-ink-faint)] opacity-70'
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--sg-surface)]/80 p-1">
                    <RoomItemSprite
                      id={item.id}
                      isNight={isNight}
                      className={`h-full w-full ${item.unlocked ? '' : 'opacity-45 grayscale'}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="truncate font-medium">{item.name}</p>
                      <span className="shrink-0 text-[10px]">
                        {item.unlocked ? (hidden ? '收起' : '已摆放') : item.progress || '未解锁'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-[var(--sg-ink-soft)]">{item.hint}</p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
