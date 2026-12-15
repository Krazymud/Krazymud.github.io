import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTheme } from '../theme'
import {
  COUPLE_DEFAULT_POS,
  computeUnlockedRoomItems,
  type RoomItemPosition,
  type RoomProgressStats,
} from './roomItems'
import { RoomItemSprite } from './roomSprites'
import { PixelBoySprite, PixelGirlSprite, PixelHeart, type PetOutfit } from './sprites'

interface PixelRoomModalProps {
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

export function PixelRoomModal({ open, stats, outfit = 'default', onClose }: PixelRoomModalProps) {
  const { theme } = useTheme()
  const isNight = theme === 'night'
  const [hiddenIds, setHiddenIds] = useState<string[]>(readHiddenIds)
  const [layout, setLayout] = useState<RoomLayoutMap>(readRoomLayout)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const dragStateRef = useRef<{
    id: string
    pointerId: number
    startClientX: number
    startClientY: number
    originX: number
    originY: number
    stageWidth: number
    stageHeight: number
  } | null>(null)

  const resolved = useMemo(() => computeUnlockedRoomItems(stats), [stats])
  const unlockedCount = resolved.filter((i) => i.unlocked).length
  const hasCustomLayout = Object.keys(layout).length > 0

  useEffect(() => {
    if (!draggingId) return

    const onMove = (e: PointerEvent) => {
      const d = dragStateRef.current
      if (!d || d.pointerId !== e.pointerId) return
      const dxPct = ((e.clientX - d.startClientX) / d.stageWidth) * 100
      const dyPct = ((e.clientY - d.startClientY) / d.stageHeight) * 100
      const nextPos = clampRoomPos(d.originX + dxPct, d.originY + dyPct)
      setLayout((prev) => {
        const next = { ...prev, [d.id]: nextPos }
        layoutRef.current = next
        return next
      })
    }

    const onEnd = (e: PointerEvent) => {
      const d = dragStateRef.current
      if (!d || d.pointerId !== e.pointerId) return
      saveRoomLayout(layoutRef.current)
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
  }, [draggingId])

  if (!open || typeof document === 'undefined') return null

  const togglePlaced = (id: string) => {
    setHiddenIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem(HIDDEN_ITEMS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const isPlaced = (id: string) => {
    const item = resolved.find((r) => r.id === id)
    return Boolean(item?.unlocked && !hiddenIds.includes(id))
  }

  const getItemPos = (id: string, fallback: RoomItemPosition): RoomItemPosition => layout[id] ?? fallback

  const startDrag = (id: string, currentPos: RoomItemPosition, e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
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
    layoutRef.current = {}
    saveRoomLayout({})
  }

  const couplePos = getItemPos('couple', COUPLE_DEFAULT_POS)
  const placedItems = resolved.filter((item) => item.unlocked && !hiddenIds.includes(item.id))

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
        className="sg-card sg-animate-in max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-[28px] p-4 sm:p-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-[var(--font-latin)] text-[10px] tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
              Our Little Room
            </p>
            <h2 className="mt-0.5 text-lg tracking-[0.14em] text-[var(--sg-ink)]">两人的像素小窝</h2>
            <p className="mt-1 text-xs text-[var(--sg-ink-soft)]">
              已用回忆解锁 <span className="font-[var(--font-mono)] text-[var(--sg-rose)]">{unlockedCount}</span> /{' '}
              {resolved.length} 件摆件 · 可直接拖动小屋里的摆件与小人儿摆放位置
            </p>
          </div>
          <div className="flex items-center gap-2">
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
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭小窝"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--sg-ink-faint)] hover:bg-[var(--sg-bg-soft)]"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Cozy Interactive Pixel Room Diorama */}
        <div
          ref={stageRef}
          data-testid="pixel-room-stage"
          className="relative mt-4 h-72 select-none overflow-hidden rounded-2xl border border-[var(--sg-line)] transition-colors duration-500 sm:h-80"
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
                aria-label={`拖动摆件：${item.name}`}
                data-testid={`room-placed-item-${item.id}`}
                onPointerDown={(e) => startDrag(item.id, p, e)}
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  zIndex,
                  transform: `translate(-50%, -50%) scale(${isDragging ? 1.08 : 1})`,
                }}
                title={`${item.name}（按住拖动位置）`}
                className={`group absolute touch-none rounded-xl transition-transform ${
                  isDragging
                    ? 'cursor-grabbing ring-2 ring-[var(--sg-rose)]/70 ring-offset-2 ring-offset-transparent'
                    : 'cursor-grab hover:scale-105'
                }`}
              >
                <RoomItemSprite
                  id={item.id}
                  isNight={isNight}
                  className={`${item.sizeClass} drop-shadow-[0_3px_4px_rgba(32,20,12,0.2)]`}
                />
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
            aria-label="拖动小人儿在小屋中的位置"
            data-testid="room-placed-couple"
            onPointerDown={(e) => startDrag('couple', couplePos, e)}
            style={{
              left: `${couplePos.x}%`,
              top: `${couplePos.y}%`,
              zIndex: draggingId === 'couple' ? 40 : 10 + Math.round(couplePos.y / 5),
              transform: `translate(-50%, -50%) scale(${draggingId === 'couple' ? 1.07 : 1})`,
            }}
            title="按住可拖动你们的小人儿"
            className={`absolute flex touch-none items-end gap-0.5 rounded-2xl px-1.5 py-1 transition-transform ${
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

        {/* Collectible Furniture Shelf */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--sg-ink-soft)]">
            <span>小屋家具图鉴（点按可摆放或收起）</span>
            <span className="font-[var(--font-mono)] text-[10px] text-[var(--sg-ink-faint)]">
              已摆放 {placedItems.length} 件
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {resolved.map((item) => {
              const hidden = hiddenIds.includes(item.id)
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
