import { describe, expect, it } from 'vitest'
import { computeUnlockedRoomItems, ROOM_ITEMS } from './roomItems'

describe('computeUnlockedRoomItems', () => {
  it('unlocks starter items at 0 memories and unlocks all 18 collectibles with rich memories', () => {
    const empty = computeUnlockedRoomItems({ photos: 0, notes: 0, lists: 0, qnaCount: 0, citiesCount: 0 })
    expect(empty.length).toBe(18)
    expect(empty.filter((i) => i.unlocked).map((i) => i.id)).toEqual(['window', 'rug'])

    const rich = computeUnlockedRoomItems({
      photos: 15,
      notes: 4,
      lists: 2,
      qnaCount: 3,
      citiesCount: 3,
      backNotesCount: 1,
      voiceNotesCount: 1,
      capsuleNotesCount: 1,
      mutualQnaCount: 2,
    })
    expect(rich.every((i) => i.unlocked)).toBe(true)

    // Backward-compatible unlock path when only core 5 numeric stats are supplied
    const fallbackRich = computeUnlockedRoomItems({
      photos: 25,
      notes: 5,
      lists: 2,
      qnaCount: 2,
      citiesCount: 2,
    })
    expect(fallbackRich.length).toBe(ROOM_ITEMS.length)
    expect(fallbackRich.every((i) => i.unlocked)).toBe(true)
  })
})
