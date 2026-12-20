import { GARAGE_DB, GARAGE_DB_VERSION, upgradeGarageDb } from './db'
import { decryptJson, encryptJson, type VaultKey } from './crypto'
import type { WebDoc } from './web'

export interface WebStore {
  /** The sync gate stays sealed on disk, including on devices with automatic unlock. */
  loadToken(dek: VaultKey): Promise<string | null>
  saveToken(token: string, dek: VaultKey): Promise<void>
  forgetToken(): Promise<void>
  loadPending(): Promise<string | null>
  savePending(text: string): Promise<void>
  clearPending(): Promise<void>
  loadSynced(): Promise<string | null>
  saveSynced(text: string): Promise<void>
  clearSynced(): Promise<void>
  loadVaultPending(): Promise<string | null>
  saveVaultPending(text: string): Promise<void>
  clearVaultPending(): Promise<void>
}

const STORE = 'vault-web'
const TOKEN = 'token'
const PENDING = 'pending'
const SYNCED = 'synced'
const VAULT_PENDING = 'vaultPending'

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function createWebStore(factory: IDBFactory | null): WebStore | null {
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

  async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open()
    const transaction = db.transaction(STORE, mode)
    const request = action(transaction.objectStore(STORE))
    if (mode === 'readonly') return settle(request)
    // A request can succeed before its transaction commits (for example, during reload).
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error ?? new Error('Local transaction aborted'))
    })
  }

  async function get(key: string): Promise<string | null> {
    const value = await run('readonly', (store) => store.get(key))
    return typeof value === 'string' ? value : null
  }

  async function sealGate(gate: string, dek: VaultKey) {
    return { sealedGate: await encryptJson(dek, { gate }) }
  }

  return {
    async loadToken(dek) {
      const value = await run<unknown>('readonly', store => store.get(TOKEN))
      if (typeof value === 'string' && value) {
        // Upgrade legacy records only if another tab hasn't locked or replaced the gate.
        const sealed = await sealGate(value, dek)
        const current = await run('readwrite', store => {
          const check = store.get(TOKEN)
          check.onsuccess = () => {
            if (check.result === value) store.put(sealed, TOKEN)
          }
          return check
        })
        if (current === value) return value
        // A simultaneous unlock may already have upgraded this record.
        return readGate(current, dek)
      }
      return readGate(value, dek)
    },
    async saveToken(token, dek) {
      const sealed = await sealGate(token, dek)
      await run('readwrite', store => store.put(sealed, TOKEN))
    },
    forgetToken: () => run('readwrite', (store) => store.delete(TOKEN)).then(() => undefined),
    loadPending: () => get(PENDING),
    savePending: (text) => run('readwrite', (store) => store.put(text, PENDING)).then(() => undefined),
    clearPending: () => run('readwrite', (store) => store.delete(PENDING)).then(() => undefined),
    loadSynced: () => get(SYNCED),
    saveSynced: (text) => run('readwrite', (store) => store.put(text, SYNCED)).then(() => undefined),
    clearSynced: () => run('readwrite', (store) => store.delete(SYNCED)).then(() => undefined),
    loadVaultPending: () => get(VAULT_PENDING),
    saveVaultPending: (text) => run('readwrite', (store) => store.put(text, VAULT_PENDING)).then(() => undefined),
    clearVaultPending: () => run('readwrite', (store) => store.delete(VAULT_PENDING)).then(() => undefined),
  }
}

async function readGate(value: unknown, dek: VaultKey): Promise<string | null> {
  if (!value || typeof value !== 'object' || !('sealedGate' in value) || typeof value.sealedGate !== 'string') return null
  const data = await decryptJson<{ gate: string }>(dek, value.sealedGate).catch(() => null)
  return typeof data?.gate === 'string' ? data.gate : null
}

export function defaultWebStore(): WebStore | null {
  return createWebStore(typeof indexedDB === 'undefined' ? null : indexedDB)
}

async function loadStoredDoc(
  load: () => Promise<string | null>,
  clear: () => Promise<void>,
  open: (text: string) => Promise<WebDoc>,
): Promise<WebDoc | null> {
  const text = await load()
  if (text === null) return null
  try {
    return await open(text)
  } catch {
    await clear()
    return null
  }
}

export function loadPendingDoc(store: WebStore, open: (text: string) => Promise<WebDoc>): Promise<WebDoc | null> {
  return loadStoredDoc(() => store.loadPending(), () => store.clearPending(), open)
}

export function loadSyncedDoc(store: WebStore, open: (text: string) => Promise<WebDoc>): Promise<WebDoc | null> {
  return loadStoredDoc(() => store.loadSynced(), () => store.clearSynced(), open)
}
