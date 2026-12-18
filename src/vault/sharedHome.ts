import type { HomeChange, PetCareEntry, RoomPiece, SharedHome } from './types.ts'
import { isRealDate } from './web.ts'

export const EMPTY_HOME: SharedHome = { furniture: {}, care: [] }

function careKey(entry: Pick<PetCareEntry, 'date' | 'role' | 'action'>) {
  return `home/care/${entry.date}/${entry.role}/${entry.action}`
}

export function homePatch(home: SharedHome, change: HomeChange, now: number): SharedHome | null {
  const patch: SharedHome = { furniture: {}, care: [] }
  if (change.type === 'care') {
    if (!isRealDate(change.date) || !['girl', 'boy'].includes(change.role) ||
      !['feed', 'pet', 'play'].includes(change.action)) return null
    patch.care.push({ date: change.date, role: change.role, action: change.action, at: now })
  } else if (change.type === 'name') {
    const name = change.name.trim()
    if (!name || name.length > 40) return null
    patch.petName = { value: name, updatedAt: Math.max(now, (home.petName?.updatedAt ?? 0) + 1) }
  } else {
    if (change.outfit !== undefined) {
      if (!/^[a-z][a-z0-9-]{0,30}$/.test(change.outfit)) return null
      patch.outfit = { value: change.outfit, updatedAt: Math.max(now, (home.outfit?.updatedAt ?? 0) + 1) }
    }
    for (const [id, piece] of Object.entries(change.items)) {
      if (!/^[a-z][a-z0-9-]{0,50}$/.test(id) || id === 'constructor' || typeof piece.hidden !== 'boolean') return null
      const { x, y, hidden } = piece
      if (x !== undefined || y !== undefined) {
        if (![x, y].every(n => typeof n === 'number' && n >= 0 && n <= 100)) return null
      }
      const updatedAt = Math.max(now, (home.furniture[id]?.updatedAt ?? 0) + 1)
      patch.furniture[id] = { ...(x !== undefined ? { x, y } : {}), hidden, updatedAt }
    }
  }
  return patch
}

export function markHomeEdits(changes: Record<string, number>, patch: SharedHome) {
  const next = { ...changes }
  if (patch.petName) next['home/name'] = patch.petName.updatedAt
  if (patch.outfit) next['home/outfit'] = patch.outfit.updatedAt
  for (const [id, piece] of Object.entries(patch.furniture)) next['home/item/' + id] = piece.updatedAt
  for (const entry of patch.care) next[careKey(entry)] = entry.at
  return next
}

// A stale local snapshot must not reapply an unchanged room when a partner moves a piece.
export function editedHome(home: SharedHome | undefined, changes: Record<string, number>): SharedHome | undefined {
  if (!home) return
  const furniture = Object.fromEntries(Object.entries(home.furniture).filter(([id]) => changes['home/item/' + id] !== undefined))
  const petName = changes['home/name'] !== undefined ? home.petName : undefined
  const outfit = changes['home/outfit'] !== undefined ? home.outfit : undefined
  const care = home.care.filter(entry => changes[careKey(entry)] !== undefined)
  if (care.length || petName || outfit || Object.keys(furniture).length) return { furniture, petName, outfit, care }
}

// Reset is a dated piece with no coordinates. Concurrent care on two devices is
// a union by local day, partner and action. The earliest tap wins each slot.
export function mergeHome(base?: SharedHome, incoming?: SharedHome): SharedHome | undefined {
  if (!base && !incoming) return
  const furniture: Record<string, RoomPiece> = { ...base?.furniture }
  for (const [id, piece] of Object.entries(incoming?.furniture ?? {})) {
    if (!furniture[id] || piece.updatedAt > furniture[id].updatedAt) furniture[id] = { ...piece }
  }
  const petName = !base?.petName || (incoming?.petName && incoming.petName.updatedAt > base.petName.updatedAt)
    ? incoming?.petName : base.petName
  const outfit = !base?.outfit || (incoming?.outfit && incoming.outfit.updatedAt > base.outfit.updatedAt)
    ? incoming?.outfit : base.outfit
  const actions = new Map<string, PetCareEntry>()
  for (const entry of [...(base?.care ?? []), ...(incoming?.care ?? [])]) {
    const key = careKey(entry)
    if (!actions.has(key) || actions.get(key)!.at > entry.at) actions.set(key, entry)
  }
  const care = [...actions.values()].sort((a, b) => a.at - b.at || careKey(a).localeCompare(careKey(b)))
  return { furniture, ...(petName ? { petName } : {}), ...(outfit ? { outfit } : {}), care }
}
