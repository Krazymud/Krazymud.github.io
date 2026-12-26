import { decryptJson, encryptJson, type VaultKey } from './crypto'

export interface TableStorage {
  loadLocal(): Promise<unknown>
  saveLocal(data: unknown): Promise<void>
}

export const legacyCollectionKey = 'shiguang.mahjong.collection.v1'

// The old album was a single, unscoped plain JSON value. Never remove it until
// the encrypted replacement has actually survived a read and a decryption.
export function sealedCollection(key: VaultKey, scope: string): TableStorage {
  const path = 'shiguang.mahjong.collection.v2.' + scope
  let tail = Promise.resolve()
  function queue<T>(task: () => Promise<T>) {
    const result = tail.then(task)
    tail = result.then(
      () => {},
      () => {},
    )
    return result
  }
  async function save(data: unknown) {
    const value = await encryptJson(key, data)
    localStorage.setItem(path, value)
    if (localStorage.getItem(path) !== value) throw Error('收藏写入未确认')
  }
  return {
    loadLocal: () =>
      queue(async () => {
        const previous = localStorage.getItem(legacyCollectionKey)
        const encrypted = localStorage.getItem(path)
        const data = encrypted ? await decryptJson(key, encrypted) : null
        if (!previous) return data
        const old = JSON.parse(previous)
        if (old?.v !== 1 || !Array.isArray(old.moments) || !old.patterns) throw Error('旧收藏格式错误')
        // An older tab may have saved again since migration. Keep both copies
        // sealed until the album can reconcile them with its normal merge rules.
        const merged = data ? { imports: [data, old] } : old
        await save(merged)
        const proof = await decryptJson(key, localStorage.getItem(path)!)
        if (JSON.stringify(proof) !== JSON.stringify(merged)) throw Error('收藏迁移未确认')
        if (localStorage.getItem(legacyCollectionKey) === previous) localStorage.removeItem(legacyCollectionKey)
        return proof
      }),
    saveLocal: (data) => queue(() => save(data)),
  }
}
