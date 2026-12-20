import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it, vi } from 'vitest'
import { decryptBytes, encryptBytes, generateDek } from './crypto'
import { createKeyStore } from './keyStore'
import { emptyWebDoc } from './web'
import { createWebStore, loadPendingDoc, loadSyncedDoc } from './webStore'

describe('createWebStore', () => {
  it('is unavailable without IndexedDB', () => {
    expect(createWebStore(null)).toBeNull()
  })

  it('keeps the token after the data key is cleared and keeps a version 1 key', async () => {
    const factory = new IDBFactory()
    await new Promise<void>((resolve, reject) => {
      const request = factory.open('midnight-garage', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('vault')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const key = crypto.subtle.importKey('raw', crypto.getRandomValues(new Uint8Array(32)), 'AES-GCM', false, [
          'encrypt',
          'decrypt',
        ])
        void key.then((value) => {
          const tx = db.transaction('vault', 'readwrite')
          tx.objectStore('vault').put(value, 'dek')
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        })
      }
    })

    const keys = createKeyStore(factory)!
    const webs = createWebStore(factory)!
    const saved = await keys.load()
    const sealed = await encryptBytes(saved!, new Uint8Array([7]))
    await webs.saveToken('github-token', saved!)
    await webs.savePending('{"version":1,"sealed":"abc"}')
    await webs.saveSynced('{"version":1,"sealed":"synced"}')
    await keys.clear()

    expect(await keys.load()).toBeNull()
    expect(await webs.loadToken(saved!)).toBe('github-token')
    expect(await webs.loadPending()).toBe('{"version":1,"sealed":"abc"}')
    expect(await webs.loadSynced()).toBe('{"version":1,"sealed":"synced"}')
    expect(await decryptBytes(saved!, sealed)).toEqual(new Uint8Array([7]))
    await webs.forgetToken()
    expect(await webs.loadToken(saved!)).toBeNull()
    expect(await webs.loadPending()).toBe('{"version":1,"sealed":"abc"}')
    expect(await webs.loadSynced()).toBe('{"version":1,"sealed":"synced"}')
  })

  it('seals legacy and new gates without affecting pending edits or accepting a different key', async () => {
    const factory = new IDBFactory()
    const web = createWebStore(factory)!
    const dek = await generateDek()
    await web.saveVaultPending('encrypted-edits')
    const db = await new Promise<IDBDatabase>(resolve => {
      const request = factory.open('midnight-garage')
      request.onsuccess = () => resolve(request.result)
    })
    const raw = () => new Promise<unknown>(resolve => {
      const request = db.transaction('vault-web').objectStore('vault-web').get('token')
      request.onsuccess = () => resolve(request.result)
    })
    db.transaction('vault-web', 'readwrite').objectStore('vault-web').put('legacy passphrase', 'token')
    expect(await Promise.all([web.loadToken(dek), web.loadToken(dek)])).toEqual(['legacy passphrase', 'legacy passphrase'])
    expect(await raw()).toEqual({ sealedGate: expect.any(String) })
    expect(JSON.stringify(await raw())).not.toContain('legacy passphrase')
    await web.saveToken('replacement secret', dek)
    expect(JSON.stringify(await raw())).not.toContain('replacement secret')
    expect(await web.loadToken(await generateDek())).toBeNull()
    expect(await web.loadToken(dek)).toBe('replacement secret')
    await web.forgetToken()
    expect(await raw()).toBeUndefined()
    expect(await web.loadVaultPending()).toBe('encrypted-edits')
    db.close()
  })

  it('drops a pending document it cannot open and does not upload it', async () => {
    const store = createWebStore(new IDBFactory())!
    await store.savePending('not-a-vault-file')
    const upload = vi.fn()
    const doc = await loadPendingDoc(store, async () => {
      throw new Error('bad')
    })
    if (doc) await upload(doc)
    expect(doc).toBeNull()
    expect(upload).not.toHaveBeenCalled()
    expect(await store.loadPending()).toBeNull()

    await store.savePending('sealed-text')
    const opened = await loadPendingDoc(store, async () => emptyWebDoc())
    expect(opened).toEqual(emptyWebDoc())
    expect(await store.loadPending()).toBe('sealed-text')
  })

  it('drops a synced document it cannot open and leaves the pending copy', async () => {
    const store = createWebStore(new IDBFactory())!
    await store.saveSynced('not-a-vault-file')
    await store.savePending('sealed-pending')
    const doc = await loadSyncedDoc(store, async () => {
      throw new Error('bad')
    })
    expect(doc).toBeNull()
    expect(await store.loadSynced()).toBeNull()
    expect(await store.loadPending()).toBe('sealed-pending')

    await store.saveSynced('sealed-text')
    const opened = await loadSyncedDoc(store, async () => emptyWebDoc())
    expect(opened).toEqual(emptyWebDoc())
    expect(await store.loadSynced()).toBe('sealed-text')
  })

  it('keeps the vault pending seal apart from the web document pending text', async () => {
    const store = createWebStore(new IDBFactory())!
    expect(await store.loadVaultPending()).toBeNull()
    await store.savePending('web-pending')
    await store.saveVaultPending('vault-pending')
    expect(await store.loadVaultPending()).toBe('vault-pending')
    expect(await store.loadPending()).toBe('web-pending')
    await store.clearVaultPending()
    expect(await store.loadVaultPending()).toBeNull()
    expect(await store.loadPending()).toBe('web-pending')
    await store.clearPending()
    await store.saveVaultPending('again')
    await store.forgetToken()
    expect(await store.loadVaultPending()).toBe('again')
  })
})
