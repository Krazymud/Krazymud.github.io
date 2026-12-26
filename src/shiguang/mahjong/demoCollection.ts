import { sealedCollection, type TableStorage } from '../../vault/tableStorage'

// The standalone sample has no account. Keep its own non-extractable device
// key in IndexedDB, separate from the site's vault key and credentials.
async function openStorage(): Promise<TableStorage> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('shiguang-mahjong-demo', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('keys')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    const deviceKey = await new Promise<CryptoKey>((resolve, reject) => {
      const tx = db.transaction('keys', 'readwrite')
      const keys = tx.objectStore('keys')
      const lookup = keys.get('album')
      lookup.onsuccess = () => {
        if (!lookup.result) keys.add(key, 'album')
      }
      tx.oncomplete = () => resolve(lookup.result ?? key)
      tx.onabort = () => reject(tx.error)
    })
    return sealedCollection(deviceKey, 'demo')
  } finally {
    db.close()
  }
}

export function demoCollection(): TableStorage {
  let pending: Promise<TableStorage> | undefined
  function open() {
    return (pending ??= openStorage().catch((error) => {
      pending = undefined
      throw error
    }))
  }
  return {
    async loadLocal() {
      return (await open()).loadLocal()
    },
    async saveLocal(value) {
      return (await open()).saveLocal(value)
    },
  }
}
