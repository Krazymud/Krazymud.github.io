// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { encryptJson, generateDek } from './crypto'
import { hasNewActivity, wakeRecipients } from './push'
import type { VaultManifest } from './types'

const today = '2026-12-20'
const endpoint = 'https://web.push.apple.com/mock'
const base: VaultManifest = { photos: [], notes: [], lists: [], connection: { push: { girl: { at: 1, endpoint } } } }

it('only wakes the other identity on new public-to-both activity', async () => {
  const dek = await generateDek()
  const old = await encryptJson(dek, base)
  const api = vi.fn(async () => new Response(''))
  const next = { ...base, moods: { boy: { text: 'synthetic private text', updatedAt: 50 } } }
  expect(hasNewActivity(base, next, 'boy', today)).toBe(false)
  await wakeRecipients(api, 'https://issuer.test/', 'gate', dek, old, next, today)
  expect(api).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(api.mock.calls)).not.toContain('synthetic')
  expect(api).toHaveBeenCalledWith('https://issuer.test/', expect.objectContaining({
    body: JSON.stringify({ action: 'notify', gate: 'gate', endpoint }),
    redirect: 'error', credentials: 'omit',
  }))
  expect(hasNewActivity(next, next, 'girl', today)).toBe(false)
})

it('does not wake for favorites, receipts, withdrawn replies or a sealed note', () => {
  expect(hasNewActivity(base, { ...base,
    connection: { read: { test: 5 }, stars: { id: { at: 6, on: true } } },
    notes: [{ title:'secret',author:'boy',source:'test',date:today,hash:'token',blob:'b',unlockAt:'2999-04-02' }],
    photoReplies: [{role:'boy',id:'new',photoSource:'a',text:'gone',createdAt:3,updatedAt:5,deleted:true}],
  }, 'girl', today)).toBe(false)
})
