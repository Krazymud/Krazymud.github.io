import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { decryptBytes, encryptBytes } from './crypto'
import { GARAGE_DB, GARAGE_DB_VERSION, upgradeGarageDb } from './db'
import { createWebStore } from './webStore'
import { createKeyStore } from './keyStore'

describe('createKeyStore', () => {
  it('is unavailable without IndexedDB', () => {
    expect(createKeyStore(null)).toBeNull()
  })

  it('retires legacy automatic unlock without removing pending edits', async () => {
    const factory = new IDBFactory()
    const store = createKeyStore(factory)!
    const web = createWebStore(factory)!
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(GARAGE_DB, GARAGE_DB_VERSION)
      request.onupgradeneeded = () => upgradeGarageDb(request.result)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction(['vault', 'vault-web'], 'readwrite')
        tx.objectStore('vault').put(key, 'dek')
        tx.objectStore('vault-web').put('test-legacy', 'token')
        tx.objectStore('vault-web').put('encrypted-pending', 'vaultPending')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => reject(tx.error)
      }
      request.onerror = () => reject(request.error)
    })
    expect(await store.load()).toBeNull()
    expect(await web.loadToken(key)).toBeNull()
    expect(await web.loadVaultPending()).toBe('encrypted-pending')
    await store.save(key, 'accepted')
    expect(await store.load('accepted')).toBeTruthy()
    expect(await store.load('revoked')).toBeNull()
    expect(await store.load('accepted')).toBeNull()
    expect(await web.loadVaultPending()).toBe('encrypted-pending')
  })

  it('saves, loads and clears a non-extractable key', async () => {
    const store = createKeyStore(new IDBFactory())!
    expect(await store.load()).toBeNull()

    const key = await crypto.subtle.importKey('raw', crypto.getRandomValues(new Uint8Array(32)), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ])
    await store.save(key)
    const loaded = await store.load()
    const sealed = await encryptBytes(key, new Uint8Array([7]))
    expect(await decryptBytes(loaded!, sealed)).toEqual(new Uint8Array([7]))

    await store.clear()
    expect(await store.load()).toBeNull()
  })
})
