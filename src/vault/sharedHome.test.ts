import { describe, expect, it } from 'vitest'
import { generateDek } from './crypto'
import { editedHome, mergeHome } from './sharedHome'
import { emptyWorking, mergeWorking, openWorking, sealWorking, updateHome, WorkingValidationError } from './working'
import type { HomeChange, VaultManifest } from './types'

const empty: VaultManifest = { photos: [], notes: [], lists: [] }
const feed: HomeChange = { type: 'care', date: '2026-12-18', role: 'girl', action: 'feed' }

describe('shared home', () => {
  it('keeps legacy vaults untouched until an explicit home edit', () => {
    const old = emptyWorking(empty)
    expect(mergeWorking(old, old).manifest).toEqual(empty)
    const changed = updateHome(old, feed, 10)
    expect(old.manifest.sharedHome).toBeUndefined()
    expect(updateHome(changed, feed, 20)).toBe(changed)
    expect(() => updateHome(old, { ...feed, date: '2026-02-30' }, 1)).toThrow(WorkingValidationError)
    expect(() => updateHome(old, { type: 'name', name: '   ' }, 2)).toThrow(WorkingValidationError)
    expect(() => updateHome(old, { type: 'layout', items: { sofa: { x: NaN, y: 12, hidden: false } } }, 3)).toThrow()
  })

  it('merges by furniture and de-duplicates care by day, action and partner', () => {
    let a = updateHome(emptyWorking(empty), feed, 10)
    let b = updateHome(emptyWorking(empty), feed, 20)
    a = updateHome(a, { type: 'layout', items: { lamp: { x: 25, y: 32, hidden: false } }, outfit: 'cozy' }, 31)
    b = updateHome(b, { type: 'care', date: feed.date, action: 'feed', role: 'boy' }, 28)
    b = updateHome(b, { type: 'layout', items: { bookshelf: { hidden: true } } }, 35)
    const first = mergeWorking(a, b).manifest.sharedHome!
    expect(first).toEqual(mergeWorking(b, a).manifest.sharedHome)
    expect(first.care.map(item => item.at)).toEqual([10, 28])
    expect(first.furniture.lamp.x).toBe(25)
    expect(first.furniture.bookshelf.hidden).toBe(true)
    expect(first.outfit?.value).toBe('cozy')
    const reset = updateHome(emptyWorking({ ...empty, sharedHome: first }), {
      type: 'layout', items: { lamp: { hidden: false } },
    }, 40)
    expect(mergeHome(first, editedHome(reset.manifest.sharedHome, reset.updatedAt))?.furniture.lamp.x).toBeUndefined()
  })

  it('seals only the local changes for retry without replaying someone else’s old layout', async () => {
    const key = await generateDek()
    const original = updateHome(emptyWorking(empty), { type: 'layout', items: { lamp: { hidden: true } } }, 1)
    const named = updateHome(emptyWorking(original.manifest), { type: 'name', name: '星星糖' }, 7)
    const local = updateHome(named, feed, 8)
    const sealed = await sealWorking(key, local)
    expect(sealed).not.toContain('星星糖')
    const pending = await openWorking(key, sealed)
    const patch = editedHome(pending.manifest.sharedHome, pending.updatedAt)!
    expect(patch.furniture).toEqual({})
    expect(patch.petName?.value).toBe('星星糖')
    expect(patch.care).toHaveLength(1)
    expect(editedHome(pending.manifest.sharedHome, {})).toBeUndefined()
  })
})
