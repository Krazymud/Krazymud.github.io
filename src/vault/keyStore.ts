import type { VaultKey } from './crypto'
import { GARAGE_DB, GARAGE_DB_VERSION, upgradeGarageDb } from './db'

export interface KeyStore {
  load(version?: string): Promise<VaultKey | null>
  save(key: VaultKey, version?: string): Promise<void>
  clear(): Promise<void>
}

const STORE = 'vault'
const OLD = 'dek'
const KEY = 'remembered-key-v2'
type Remembered = { key: VaultKey; version: string }

export function createKeyStore(factory: IDBFactory | null): KeyStore | null {
  if (!factory) return null
  const idb = factory
  let database: Promise<IDBDatabase> | null = null

  function open(): Promise<IDBDatabase> {
    database ??= new Promise((resolve, reject) => {
      const request = idb.open(GARAGE_DB, GARAGE_DB_VERSION)
      request.onupgradeneeded = () => upgradeGarageDb(request.result)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return database
  }

  // Remove only old automatic login material. Synced and pending encrypted
  // edits share this database and must survive upgrades and locking.
  async function change<T>(action: (keys: IDBObjectStore, web: IDBObjectStore, done: (value: T) => void) => void) {
    const db = await open()
    const tx = db.transaction([STORE, 'vault-web'], 'readwrite')
    return new Promise<T>((resolve, reject) => {
      let result: T
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error ?? new Error('Key storage transaction aborted'))
      action(tx.objectStore(STORE), tx.objectStore('vault-web'), (value) => {
        result = value
      })
    })
  }

  return {
    load(version = 'initial') {
      return change<VaultKey | null>((keys, web, done) => {
        const legacy = keys.getKey(OLD)
        const saved = keys.get(KEY)
        saved.onsuccess = () => {
          const value = saved.result as Remembered | undefined
          if (legacy.result !== undefined || (value && value.version !== version)) {
            keys.delete(OLD)
            keys.delete(KEY)
            web.delete('token')
            done(null)
          } else {
            done(value?.key ?? null)
          }
        }
      })
    },
    save(key, version = 'initial') {
      return change<void>((keys, _web, done) => {
        keys.delete(OLD)
        keys.put({ key, version } satisfies Remembered, KEY)
        done()
      })
    },
    clear() {
      return change<void>((keys, web, done) => {
        keys.delete(KEY)
        keys.delete(OLD)
        web.delete('token')
        done()
      })
    },
  }
}

export function defaultKeyStore(): KeyStore | null {
  return createKeyStore(typeof indexedDB === 'undefined' ? null : indexedDB)
}
