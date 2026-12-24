/** Shown when the COS sync gate is wrong or STS/COS returns 401/403. */
export const GATE_DENIED = '云端同步校验失败'
export const SYNC_PENDING = '还没同步'

export class VaultSyncError extends Error {
  name = 'VaultSyncError'
}
