import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'

export function Favorite({ id, label }: { id: string; label: string }) {
  const { changeConnection, connection, canEdit } = useDarkroomVault()
  const { role, celebrate } = usePet()
  const on = !!connection?.stars?.[role + '/' + id]?.on
  const text = (on ? '取消收藏' : '收藏') + label
  async function toggle() {
    try {
      const result = await changeConnection(role, { type: 'star', id, on: !on })
      if (result.ok) return
    } catch { /* Retry from the same control. */ }
    celebrate('收藏未能保存，请稍后重试')
  }
  return <button type="button" aria-pressed={on} aria-label={text} title={text} disabled={!canEdit}
    onClick={() => void toggle()} className="inline-grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-current/10 disabled:opacity-50">
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden stroke="currentColor" strokeWidth="1.45"
      strokeLinejoin="round" fill={on ? '#e2a658' : 'none'}>
      <path d="M12 3l2.85 5.8 6.4.9-4.6 4.5 1.1 6.3L12 17.5l-5.75 3 1.1-6.3-4.6-4.5 6.4-.9z" />
    </svg>
  </button>
}
